/**
 * 运营概览卡片/模块统计的纯计算，主线程服务与首屏 Worker 共用同一口径。
 */
import { MODULE_BY_KEY } from '@/data/modules'
import type { EntryRow, OverviewResult } from '@/data/types'

export function buildOverview(all: Record<string, EntryRow[]>): OverviewResult {
  const modules = [...MODULE_BY_KEY.values()].map(meta => {
    const entries = all[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter(r => r.pending).length,
      abnormal: entries.filter(r => r.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((s, m) => s + m.created, 0) },
    { label: '待处理', value: modules.reduce((s, m) => s + m.pending, 0) },
    { label: '异常量', value: modules.reduce((s, m) => s + m.abnormal, 0) },
  ]
  return { cards, modules }
}
