import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'bundle'
export const ENTITY = '巡检汇总'
export const NAME = '巡检汇总'
export const OPERATION_TERM = "确认汇总"
export const FIELDS = ["汇总日期","覆盖区域","完成率","未检项","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["汇总日期","覆盖区域"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认汇总": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

// ── 跨模块：汇总详情 ──
export async function getBundleDetails(bundleId: number): Promise<{ bundle: EntryRow | null; modules: { name: string; created: number; completed: number }[] }> {
  const bundles = await listRows("bundle")
  const bundle = bundles.find(r => Number(r.id) === bundleId) ?? null
  if (!bundle) return { bundle: null, modules: [] }
  const { MODULE_BY_KEY } = await import("../data/modules")
  const modules: { name: string; created: number; completed: number }[] = []
  for (const [key, meta] of MODULE_BY_KEY) {
    if (key === "bundle") continue
    const rows = await listRows(key)
    modules.push({ name: meta.name, created: rows.length, completed: rows.filter(r => r.status === "已确认").length })
  }
  return { bundle, modules }
}

// ── 汇总趋势 ──
export async function getBundleTrend(): Promise<{ date: string; completion: string }[]> {
  const bundles = await listRows("bundle")
  return bundles.map(b => ({ date: String(b["汇总日期"] ?? ""), completion: String(b["完成率"] ?? "0%") })).sort((a, b) => a.date.localeCompare(b.date))
}

// ── 跨模块数据聚合 ──
export async function getCrossModuleAggregation(dateStr: string): Promise<Record<string, number>> {
  const { MODULE_BY_KEY } = await import("../data/modules")
  const result: Record<string, number> = {}
  for (const [key] of MODULE_BY_KEY) {
    if (key === "bundle") continue
    const rows = await listRows(key)
    result[key] = rows.length
  }
  return result
}
