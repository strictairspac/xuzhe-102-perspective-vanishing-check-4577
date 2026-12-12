import { meta } from './workspace'
import type { State } from './types'

const key = meta.slug + ':workspace:v1'
const lockKey = meta.slug + ':workspace:lock:v1'
/** 测试辅助：回退锁在存储中的键名，用于构造窗口中断后的过期锁。 */
export const lockTestKey = lockKey
/** 同站点只允许一张图处于“上台”分组，投影员据此直接找到本节课要放的图。 */
export const STAGE_GROUP = '上台'
/** 抢占上台失败时，记录回落到的备用分组。 */
export const HOLD_GROUP = '候场'
/** 回退锁的租约时长，持有者中断后锁会在此时长后自动失效。 */
const LOCK_TTL_MS = 4000

export type StorageLike = {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
}

export type StorageEventLike = { key: string | null; tab?: string }

export type StorageAdapter = {
  /** 窗口标识；用于在内存测试环境区分写入来源，浏览器适配器可省略。 */
  tabId?: string
  storage: StorageLike
  /** 跨标签页互斥；拿不到锁时等待，直到获得锁或超时。 */
  withLock<T>(task: () => T | Promise<T>): Promise<T>
  /** 订阅其他窗口写入后的存储变更，本窗口自己的写入不会触发。 */
  subscribe(listener: (event: StorageEventLike) => void): () => void
}

declare global {
  // Web Locks API（Chromium / Firefox / Safari 16.4+），旧环境下回退到存储锁。
  interface LockManager {
    request<T>(name: string, options: { mode?: 'exclusive' | 'shared' }, callback: () => T | Promise<T>): Promise<T>
  }
  interface Navigator { locks?: LockManager }
}

function hasValidShape(data: unknown): data is State {
  if (!data || typeof data !== 'object') return false
  const state = data as Record<string, unknown>
  return Array.isArray(state.items) && Array.isArray(state.runs) &&
    Array.isArray(state.handoffs) && ['operator', 'reviewer', 'reader'].includes(state.role as string)
}

/** 读取并校验整份工作区状态；数据缺失或损坏时返回 undefined，由调用方装载样例。 */
export function readState(storage: StorageLike): State | undefined {
  try {
    const data = JSON.parse(storage.getItem(key) ?? 'null')
    return hasValidShape(data) ? (data as State) : undefined
  } catch {
    return undefined
  }
}

/** 一次性写入整份状态。localStorage 的单次 setItem 由浏览器保证原子，写入即落盘。 */
export function writeState(state: State, storage: StorageLike): string {
  try {
    storage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}

type LockRecord = { owner: string; expires: number }

/**
 * 基于 localStorage 的跨窗口互斥锁回退实现。
 * 与 Web Locks 语义对齐：同名锁独占；持锁期间定期续约，
 * 持有者标签页中断后无法续约，租约到期自动释放，其他窗口可接管。
 */
function storageWithLock<T>(storage: StorageLike, task: () => T | Promise<T>): Promise<T> {
  const owner = globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random()
  const started = Date.now()
  const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
  const readLock = (): LockRecord | undefined => {
    try {
      return JSON.parse(storage.getItem(lockKey) ?? 'null') as LockRecord | undefined
    } catch {
      return undefined
    }
  }
  const writeLock = (expires: number) => storage.setItem(lockKey, JSON.stringify({ owner, expires } satisfies LockRecord))

  async function acquire(): Promise<void> {
    const now = Date.now()
    if (now - started > LOCK_TTL_MS * 5) throw new Error('保存繁忙，请稍后重试。')
    const held = readLock()
    if (!held || held.expires <= now || held.owner === owner) {
      writeLock(now + LOCK_TTL_MS)
      // 双检：确认没有窗口在同一刻抢到锁。
      if (readLock()?.owner === owner) return
    }
    await wait(12)
    return acquire()
  }

  async function run(): Promise<T> {
    await acquire()
    // 每 TTL 的三分之一续约一次，只要本窗口存活租约就不会过期。
    const heartbeat = setInterval(() => {
      if (readLock()?.owner === owner) writeLock(Date.now() + LOCK_TTL_MS)
    }, LOCK_TTL_MS / 3)
    try {
      return await task()
    } finally {
      clearInterval(heartbeat)
      try {
        if (readLock()?.owner === owner) storage.removeItem(lockKey)
      } catch {
        storage.removeItem(lockKey)
      }
    }
  }
  return run()
}

/** 浏览器默认适配器：优先 Web Locks，不支持时回退到带租约的 localStorage 锁。 */
export function createBrowserAdapter(): StorageAdapter {
  const storage = localStorage
  const listeners = new Set<(event: StorageEventLike) => void>()
  const handler = (event: StorageEvent) => {
    // storage 事件只在“其他”窗口写入时触发，本窗口写入天然收不到。
    if (event.key === key) for (const listener of listeners) listener(event)
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', handler)

  return {
    tabId: 'browser',
    storage,
    async withLock(task) {
      if (navigator.locks) return navigator.locks.request(lockKey, { mode: 'exclusive' }, task)
      return storageWithLock(storage, task)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/**
 * 供测试模拟多个录入窗口：各窗口独立适配器，共享同一份底层存储。
 * 写入时通知其他适配器，等价于浏览器的 storage 事件投递。
 */
export class SharedMemoryStorage implements StorageLike {
  private data = new Map<string, string>()
  private adapters = new Set<MemoryAdapter>()
  /** 最近一次写入的窗口标识，用于把 storage 事件只投递给其他窗口。 */
  private writer = ''

  register(adapter: MemoryAdapter) {
    this.adapters.add(adapter)
  }

  getItem(k: string) {
    return this.data.has(k) ? this.data.get(k)! : null
  }

  setItem(k: string, value: string) {
    this.data.set(k, value)
    if (k === key) {
      const origin = this.writer
      for (const adapter of this.adapters) adapter.notify({ key: k, tab: origin })
    }
  }

  removeItem(k: string) {
    this.data.delete(k)
  }

  beginWrite(tabId: string) {
    this.writer = tabId
  }
}

export type MemoryAdapter = StorageAdapter & { notify(event: StorageEventLike): void }

export function createMemoryAdapter(shared: SharedMemoryStorage, tabId: string): MemoryAdapter {
  const listeners = new Set<(event: StorageEventLike) => void>()
  const adapter: MemoryAdapter = {
    tabId,
    storage: shared,
    async withLock(task) {
      shared.beginWrite(tabId)
      try {
        return await storageWithLock(shared, task)
      } finally {
        shared.beginWrite('')
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    notify(event) {
      // 只向“其他”窗口投递，与浏览器 storage 事件语义一致。
      if (event.tab !== tabId) for (const listener of listeners) listener(event)
    },
  }
  shared.register(adapter)
  return adapter
}
