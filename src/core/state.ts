import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import {
  createBrowserAdapter,
  HOLD_GROUP,
  readState,
  STAGE_GROUP,
  writeState,
  type StorageAdapter,
} from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { Item, Parameters, Role, Snapshot, State } from './types'

type SaveOutcome = { error: string; warning: string }

/**
 * 每个录入窗口持有一个工作区。所有写入都在跨窗口互斥锁内完成
 * “读取最新状态 → 应用本次修改 → 整份原子写回”，杜绝整份快照覆写导致的丢失更新。
 */
export function createWorkspace(adapter: StorageAdapter = createBrowserAdapter()) {
  const seeded: State = readState(adapter.storage) ?? {
    items: structuredClone(seedRecords),
    runs: [],
    handoffs: [],
    role: 'operator' as Role,
  }
  let current: State = seeded
  const observers = new Set<() => void>()

  function refreshFromStorage() {
    const latest = readState(adapter.storage)
    if (latest) {
      current = latest
      for (const refresh of observers) refresh()
    }
  }

  // 另一个窗口保存后，浏览器投递 storage 事件；本窗口立即与投影页保持一致。
  adapter.subscribe(refreshFromStorage)

  /** 锁内事务：始终基于磁盘上的最新状态计算，写回后再更新本窗口缓存。 */
  async function transact(apply: (latest: State) => { next: State; warning?: string }): Promise<SaveOutcome> {
    try {
      return await adapter.withLock(() => {
        const latest = readState(adapter.storage) ?? current
        const { next, warning = '' } = apply(latest)
        const error = writeState(next, adapter.storage)
        if (!error) {
          current = next
          for (const refresh of observers) refresh()
        }
        return { error, warning }
      })
    } catch {
      return { error: '保存繁忙，请稍后重试。', warning: '' }
    }
  }

  return {
    state: () => current,
    /** 测试辅助：装载一份完整状态（生产流程不使用）。 */
    __loadForTest(next: State) {
      current = next
    },
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    async role(role: Role) {
      const { error } = await transact(latest => ({ next: { ...latest, role } }))
      return error
    },
    async save(source: Item) {
      if (current.role !== 'operator') return { error: '当前身份仅可查看原始记录。', warning: '' }
      const draft: Item = {
        ...source,
        name: source.name.trim(),
        group: source.group.trim(),
        // 备注按原话保留，不做 trim，下节课备课仍能逐字找到。
        note: source.note,
        values: { ...source.values },
      }
      if (!draft.name || !draft.group) return { error: '请填写记录名称和分组。', warning: '' }
      const invalid = validateFields(fields, draft.values)
      if (invalid) return { error: invalid, warning: '' }

      return transact(latest => {
        let warning = ''
        const incoming = { ...draft }
        // “上台”组全场至多一条：已有别的图占位时，本次的字段与备注照常保存，只调整分组。
        if (incoming.group === STAGE_GROUP) {
          const occupied = latest.items.some(item => item.group === STAGE_GROUP && item.id !== incoming.id)
          if (occupied) {
            const previous = latest.items.find(item => item.id === incoming.id)
            // 已有记录保留原分组，不把它从原组挪走；新记录没有原组，落到“候场”。
            incoming.group = previous && previous.group !== STAGE_GROUP ? previous.group : HOLD_GROUP
            warning = `「${STAGE_GROUP}」已有一张图，本记录保留在「${incoming.group}」；备注与其他修改已保存。`
          }
        }
        const next: State = incoming.id
          ? { ...latest, items: latest.items.map(existing => existing.id === incoming.id ? incoming : existing) }
          : { ...latest, items: [...latest.items, { ...incoming, id: crypto.randomUUID() }] }
        return { next, warning }
      })
    },
    async remove(id: string) {
      if (current.role !== 'operator') return { error: '当前身份仅可查看原始记录。', warning: '' }
      return transact(latest => ({ next: { ...latest, items: latest.items.filter(item => item.id !== id) } }))
    },
    async run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return { error: '访客仅可查看已有结论。', warning: '' }
      const invalid = validateFields(controls, parameters)
      return transact(latest => {
        if (invalid) return { next: latest, warning: invalid }
        const items = latest.items.filter(item => selected.includes(item.id))
        if (!items.length) return { next: latest, warning: '请至少选择一条记录。' }
        try {
          const run: Snapshot = {
            id: crypto.randomUUID(),
            at: new Date().toISOString(),
            scenario,
            parameters: { ...parameters },
            inputs: items.map(item => item.name + ' · ' + item.id),
            result: evaluate(items, parameters),
          }
          return { next: { ...latest, runs: [run, ...latest.runs] } }
        } catch {
          return { next: latest, warning: '演算未完成，请检查当前输入和参数。' }
        }
      })
    },
    async sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return { error: '请切换到复核员后签发。', warning: '' }
      if (!note.trim()) return { error: '请填写交接说明。', warning: '' }
      return transact(latest => {
        if (!latest.runs.some(run => run.id === runId)) return { next: latest, warning: '这份演算记录已经不存在。' }
        if (latest.handoffs.some(handoff => handoff.runId === runId)) return { next: latest, warning: '这份记录已签发。' }
        const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...latest.handoffs]
        return { next: { ...latest, handoffs } }
      })
    },
  }
}

export const workspace = createWorkspace()
