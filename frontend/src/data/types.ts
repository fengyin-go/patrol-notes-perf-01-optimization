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
}

/** 网络状态 */
export type NetworkStatus = 'online' | 'offline' | 'reconnecting'