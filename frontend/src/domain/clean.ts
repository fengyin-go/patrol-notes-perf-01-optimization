import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'clean'
export const ENTITY = '清洁记录'
export const NAME = '清洁记录'
export const OPERATION_TERM = "确认清洁"
export const FIELDS = ["清洁时间","清洁对象","清洁方式","操作人员","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["清洁时间","清洁对象","清洁方式"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认清洁": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：清洁关联设备 ──
export async function getCleanEquipment(cleanId: number): Promise<EntryRow | null> {
  const cleans = await listRows("clean")
  const clean = cleans.find(r => Number(r.id) === cleanId)
  if (!clean) return null
  const target = String(clean["清洁对象"] ?? "")
  const equipments = await listRows("equipment")
  return equipments.find(e => String(e["设备名称"] ?? "").includes(target.slice(0, 2))) ?? null
}

// ── 清洁记录统计 ──
export async function getCleanStats(): Promise<{ total: number; byMethod: Record<string, number> }> {
  const cleans = await listRows("clean")
  const byMethod: Record<string, number> = {}
  for (const c of cleans) {
    const method = String(c["清洁方式"] ?? "其他")
    byMethod[method] = (byMethod[method] || 0) + 1
  }
  return { total: cleans.length, byMethod }
}

// ── 清洁历史 ──
export async function getCleanHistory(limit: number = 10): Promise<EntryRow[]> {
  const cleans = await listRows("clean")
  return cleans.sort((a, b) => String(b["清洁时间"] ?? "").localeCompare(String(a["清洁时间"] ?? ""))).slice(0, limit)
}
