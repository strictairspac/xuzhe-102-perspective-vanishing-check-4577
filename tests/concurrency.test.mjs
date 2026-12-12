import assert from 'node:assert/strict'
import { test, before, after } from 'node:test'

// Node 下没有浏览器全局；模块级单例会创建浏览器适配器，先注入内存版 localStorage。
if (!globalThis.localStorage) {
  const backing = new Map()
  globalThis.localStorage = {
    getItem: k => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
    removeItem: k => backing.delete(k),
  }
}

// 配合 tests/ts-loader.mjs：每次 import 都带唯一查询串，得到独立模块求值域，
// 等价于同一台电脑上各自打开的录入窗口；窗口之间共享同一个内存存储。
const root = new URL('../src/', import.meta.url)
const storageUrl = new URL('core/storage.ts', root).href
const stateUrl = new URL('core/state.ts', root).href
const recordsUrl = new URL('domain/records.ts', root).href

async function openWindow(shared, tabId) {
  const suffix = '?tab=' + encodeURIComponent(tabId) + '&t=' + Math.random()
  const storageModule = await import(storageUrl + suffix)
  const stateModule = await import(stateUrl + suffix)
  const domainModule = await import(recordsUrl + suffix)
  const adapter = storageModule.createMemoryAdapter(shared, tabId)
  const workspace = stateModule.createWorkspace(adapter)
  return { workspace, adapter, seedRecords: domainModule.seedRecords, storageModule }
}

const storageConstants = await import(storageUrl + '?constants')
const { STAGE_GROUP, HOLD_GROUP, SharedMemoryStorage } = storageConstants

function staged(workspace) {
  return workspace.state().items.filter(item => item.group === STAGE_GROUP)
}
function findItem(workspace, id) {
  return workspace.state().items.find(item => item.id === id)
}
function edit(workspace, id, patch) {
  const base = findItem(workspace, id)
  return workspace.save({ ...base, values: { ...base.values }, ...patch })
}
function bulkState(seed, count) {
  return {
    items: Array.from({ length: count }, (_, index) => ({
      ...seed,
      id: 'line-' + index,
      name: '延线标记 ' + index,
      group: '临街立面',
      note: '初始备注 ' + index,
      values: { ...seed.values },
    })),
    runs: [],
    handoffs: [],
    role: 'operator',
  }
}

let shared
let winA
let winB

before(async () => {
  shared = new SharedMemoryStorage()
  winA = await openWindow(shared, 'window-A')
  winB = await openWindow(shared, 'window-B')
})

test('两个窗口同时保存：上台组恰好一条，另一条留候场，两条备注逐字保留', async () => {
  const leftEave = winA.seedRecords.find(item => item.name === '左檐上缘')
  const windowLine = winA.seedRecords.find(item => item.name === '首层窗线')
  const noteA = '印在讲义上的范例'
  const noteB = '现场点名要看的窗框'

  // 两位助教同一刻按下保存（两个互斥事务并发提交，由锁串行化）。
  const [resultA, resultB] = await Promise.all([
    edit(winA.workspace, leftEave.id, { group: STAGE_GROUP, note: noteA }),
    // 窗线作为新增记录（不带 id）参与抢占，模拟“候场里的另一张图”。
    winB.workspace.save({ ...windowLine, id: '', name: '首层窗线（候场）', group: STAGE_GROUP, note: noteB, values: { ...windowLine.values } }),
  ])

  const warnings = [resultA, resultB].filter(result => result.warning)
  const errors = [resultA, resultB].filter(result => result.error)
  assert.equal(errors.length, 0, '两次保存都不应报错')
  assert.equal(warnings.length, 1, '恰好一条记录因上台位被占而收到回落提示')

  assert.equal(staged(winA.workspace).length, 1, '上台组恰好一条')
  assert.equal(staged(winB.workspace).length, 1, '两个窗口看到的上台组一致')

  // 未抢到上台位的新增记录落到候场，而不是和赢家一起上台。
  const heldBack = winA.workspace.state().items.find(item => item.name === '首层窗线（候场）')
  assert.ok(heldBack, '新增记录已保存')
  assert.equal(heldBack.group, HOLD_GROUP, '未抢到上台位的新记录留在候场')

  // 两处备注都按原话可查，没有发生丢失更新。
  assert.equal(findItem(winA.workspace, leftEave.id).note, noteA)
  assert.equal(heldBack.note, noteB)
  assert.equal(findItem(winB.workspace, leftEave.id).note, noteA)
  assert.equal(findItem(winB.workspace, heldBack.id).note, noteB)
})

test('已有记录抢台失败时保留原分组与备注，不被挪进候场', async () => {
  // 当前上台位被左檐占用；窗线原本属于“临街立面”，抢台失败后应留在原组。
  const windowLine = winA.seedRecords.find(item => item.name === '首层窗线')
  const originalGroup = findItem(winA.workspace, windowLine.id).group
  const result = await edit(winB.workspace, windowLine.id, { group: STAGE_GROUP, note: '抢台但留在原组' })

  assert.equal(result.error, '')
  assert.ok(result.warning, '应收到回落提示')
  assert.equal(findItem(winA.workspace, windowLine.id).group, originalGroup, '已有记录保留原分组')
  assert.equal(findItem(winA.workspace, windowLine.id).note, '抢台但留在原组', '备注仍按原话保存')
  assert.equal(staged(winA.workspace).length, 1, '上台位仍只有一条')
})

test('第二个窗口等第一张存好再操作：备注仍各自保留，上台位依旧只有一条', async () => {
  const leftEave = winA.seedRecords.find(item => item.name === '左檐上缘')
  const windowLine = winA.seedRecords.find(item => item.name === '首层窗线')

  await edit(winA.workspace, leftEave.id, { group: HOLD_GROUP, note: '顺序保存-左檐备注' })
  const second = await edit(winB.workspace, windowLine.id, { group: STAGE_GROUP, note: '顺序保存-窗线备注' })

  assert.equal(second.error, '')
  assert.equal(staged(winA.workspace).length, 1)
  assert.equal(staged(winA.workspace)[0].id, windowLine.id)
  assert.equal(findItem(winA.workspace, leftEave.id).note, '顺序保存-左檐备注')
  assert.equal(findItem(winB.workspace, windowLine.id).note, '顺序保存-窗线备注')
})

test('跨窗口实时同步：一个窗口保存后，一直开着的投影页立即反映最新分组与备注', async () => {
  const leftEave = winA.seedRecords.find(item => item.name === '左檐上缘')
  const windowLine = winA.seedRecords.find(item => item.name === '首层窗线')
  // 先腾空上一个用例占用的上台位，再让左檐上台。
  await edit(winA.workspace, windowLine.id, { group: HOLD_GROUP, note: '顺序保存-窗线备注' })
  await edit(winA.workspace, leftEave.id, { group: STAGE_GROUP, note: '投影页同步检查' })

  // winB 没有刷新页面，仅靠 storage 事件同步内存状态。
  assert.equal(findItem(winB.workspace, leftEave.id).group, STAGE_GROUP)
  assert.equal(findItem(winB.workspace, leftEave.id).note, '投影页同步检查')
  assert.equal(staged(winB.workspace).length, 1)
})

test('录入窗口中断后重新打开：恢复出的分组、备注与投影页完全一致', async () => {
  const reopened = await openWindow(shared, 'window-C')
  const live = winA.workspace.state().items
  const recovered = reopened.workspace.state().items
  assert.deepEqual(
    new Set(recovered.map(item => item.id)),
    new Set(live.map(item => item.id)),
    '记录条数与编号集合一致',
  )
  for (const row of live) {
    const copy = recovered.find(item => item.id === row.id)
    assert.equal(copy.group, row.group, `记录 ${row.id} 分组一致`)
    assert.equal(copy.note, row.note, `记录 ${row.id} 备注一致`)
  }
  assert.equal(staged(reopened.workspace).length, 1, '恢复后上台组仍只有一条')
})

test('300 条记录规模下，每次保存从发起到编辑框收起不超过 200 毫秒', async () => {
  const heavy = await openWindow(new SharedMemoryStorage(), 'heavy')
  heavy.workspace.__loadForTest(bulkState(heavy.seedRecords[0], 300))
  assert.equal(heavy.workspace.state().items.length, 300)

  const timings = []
  for (let round = 0; round < 5; round++) {
    const target = heavy.workspace.state().items[round * 37]
    const started = performance.now()
    const result = await heavy.workspace.save({
      ...target,
      values: { ...target.values },
      group: round === 0 ? STAGE_GROUP : target.group,
      note: '三百条规模备注 ' + round,
    })
    timings.push(performance.now() - started)
    assert.equal(result.error, '')
  }
  for (const [round, elapsed] of timings.entries()) {
    assert.ok(elapsed <= 200, `第 ${round} 次保存耗时 ${elapsed.toFixed(1)}ms 超过 200ms`)
  }
  assert.equal(heavy.workspace.state().items.length, 300)
  assert.equal(staged(heavy.workspace).length, 1)
})

test('并发抢占后其余 298 条记录仍在原组，两条备注都保留', async () => {
  const heavy = await openWindow(new SharedMemoryStorage(), 'heavy-298')
  heavy.workspace.__loadForTest(bulkState(heavy.seedRecords[0], 300))
  const first = heavy.workspace.state().items[10]
  const second = heavy.workspace.state().items[20]

  const [r1, r2] = await Promise.all([
    heavy.workspace.save({ ...first, values: { ...first.values }, group: STAGE_GROUP, note: '抢台甲' }),
    heavy.workspace.save({ ...second, values: { ...second.values }, group: STAGE_GROUP, note: '抢台乙' }),
  ])
  assert.equal(r1.error || r2.error, '')
  assert.equal(staged(heavy.workspace).length, 1)
  assert.equal(findItem(heavy.workspace, 'line-10').note, '抢台甲')
  assert.equal(findItem(heavy.workspace, 'line-20').note, '抢台乙')

  const untouched = heavy.workspace.state().items.filter(item => !['line-10', 'line-20'].includes(item.id))
  assert.equal(untouched.length, 298)
  assert.ok(untouched.every(item => item.group === '临街立面'), '其余 298 条仍在原组')
})

test('持锁窗口中断、锁记录过期后，另一窗口能接管并完成保存', async () => {
  const crashStorage = new SharedMemoryStorage()
  const victim = await openWindow(crashStorage, 'victim')
  const survivor = await openWindow(crashStorage, 'survivor')

  // 模拟受害者标签页在持锁期间被关闭：写入一份已过期、且无人续约的锁记录。
  const lockKey = victim.storageModule.lockTestKey
  crashStorage.setItem(lockKey, JSON.stringify({ owner: 'dead-tab', expires: Date.now() - 1000 }))

  // 幸存者拿到锁（过期记录会被接管），正常完成一次上台保存。
  const target = survivor.workspace.state().items[0]
  const result = await survivor.workspace.save({
    ...target,
    values: { ...target.values },
    group: STAGE_GROUP,
    note: '接管后保存',
  })
  assert.equal(result.error, '')
  assert.equal(staged(survivor.workspace).length, 1)
  assert.equal(findItem(survivor.workspace, target.id).note, '接管后保存')

  // 过期锁已被替换并在事务结束后释放，后续保存不再等待。
  const again = await survivor.workspace.save({
    ...target,
    values: { ...target.values },
    group: survivor.workspace.state().items[1].group,
    note: '第二次保存',
  })
  assert.equal(again.error, '')
})

test('两个窗口并发演算与签发：演算历史和签发凭证都不丢失', async () => {
  const flowStorage = new SharedMemoryStorage()
  const w1 = await openWindow(flowStorage, 'flow-1')
  const w2 = await openWindow(flowStorage, 'flow-2')
  const parameters = { limit: 40, minimum: 10 }
  const ids = w1.workspace.state().items.slice(0, 3).map(item => item.id)

  // 两个窗口同时演算，再由复核员并发签发各自的最新演算。
  const [run1, run2] = await Promise.all([
    w1.workspace.run(parameters, '课堂讲评', ids),
    w2.workspace.run(parameters, '印刷校稿', ids),
  ])
  assert.equal(run1.error || run2.error, '')
  assert.equal(w1.workspace.state().runs.length, 2, '两次演算都保留')
  assert.equal(w2.workspace.state().runs.length, 2, '跨窗口看到一致的演算历史')

  await w1.workspace.role('reviewer')
  const [runIdA, runIdB] = w1.workspace.state().runs.map(run => run.id)
  const [signA, signB] = await Promise.all([
    w1.workspace.sign(runIdA, '签发说明甲'),
    w2.workspace.sign(runIdB, '签发说明乙'),
  ])
  assert.equal(signA.error || signB.error, '')
  const notes = w1.workspace.state().handoffs.map(h => h.note).sort()
  assert.deepEqual(notes, ['签发说明乙', '签发说明甲'], '两张签发凭证及原话备注都在')
  assert.equal(w1.workspace.state().handoffs.length, 2)
})

after(() => {})
