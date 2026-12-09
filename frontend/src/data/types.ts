/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 离线队列条目 */
export type OfflineQueueItem = {
  id: string
  action: 'create' | 'update' | 'action'
  moduleKey: string
  payload: Record<string, unknown>
  createdAt: number
  retryCount: number
  lastError?: string
}

/** 跨模块关联 */
export type CrossModuleLink = {
  id: string
  sourceModule: string
  sourceId: number
  targetModule: string
  targetId: number
  linkType: string
  createdAt: number
}

/** 巡检进度摘要 */
export type PatrolProgress = {
  routeKey: string
  routeName: string
  totalCheckpoints: number
  completedCheckpoints: number
  totalReadings: number
  abnormalReadings: number
  defectsFound: number
  photosTaken: number
  completionPercent: number
  /** 稳定路线编号，如 LY-11；无法从数据识别时为空 */
  routeCode?: string
  /** 未确认（待回执）签到数 */
  pendingCheckpoints?: number
  /** 验收后迟到回执、保留在原路线下待复核的数量 */
  reviewPendingCount?: number
  /** 已复核通过的数量 */
  reviewPassedCount?: number
  /** 本班验收快照计入的完成项（验收时点的已确认签到数，后续迟到回执不回溯增加） */
  shiftCompleted?: number
  shiftTotal?: number
  acceptedAt?: string
  acceptedBy?: string
}

/**
 * 路线本班验收记录。以扁平行形态保存在 entries 表的 routeAcceptance 键下，
 * 与其它模块一样走 localStorage / IndexedDB 持久化。
 * 各类 id 列表用 JSON 字符串存放，保持 EntryRow 的扁平结构。
 */
export type AcceptanceRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  routeKey: string
  routeCode: string
  routeName: string
  shiftLabel: string
  acceptedAt: string
  acceptedBy: string
  /** 验收时点已确认、计入本班的签到行 id（JSON number[]） */
  snapshotConfirmedIds: string
  /** 验收时点尚未返回确认的签到行 id（JSON number[]） */
  pendingAtAcceptanceIds: string
  /** 验收后已复核通过的签到行 id（JSON number[]） */
  reviewedIds: string
  snapshotCount: number
  totalCheckpoints: number
  [field: string]: string | number | boolean
}

/** 网络状态 */
export type NetworkStatus = 'online' | 'offline' | 'reconnecting'