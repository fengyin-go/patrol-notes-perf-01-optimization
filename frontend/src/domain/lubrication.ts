import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'lubrication'
export const ENTITY = '润滑记录'
export const NAME = '润滑记录'
export const OPERATION_TERM = "确认润滑"
export const FIELDS = ["润滑时间","润滑点号","油脂型号","加注量克","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["润滑时间","润滑点号","油脂型号"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认润滑": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：润滑关联设备 ──
export async function getLubeEquipment(lubeId: number): Promise<EntryRow | null> {
  const lubes = await listRows("lubrication")
  const lube = lubes.find(r => Number(r.id) === lubeId)
  if (!lube) return null
  const pointNo = String(lube["润滑点号"] ?? "")
  const equipments = await listRows("equipment")
  return equipments.find(e => String(e["附注"] ?? "").includes(pointNo.slice(0, 3))) ?? null
}

// ── 润滑计划 ──
export async function getLubeSchedule(): Promise<{ total: number; completed: number; overdue: number }> {
  const lubes = await listRows("lubrication")
  const completed = lubes.filter(l => l.status === "已确认").length
  return { total: lubes.length, completed, overdue: lubes.filter(l => l.pending && String(l["润滑时间"] ?? "") < new Date().toISOString().slice(0, 10)).length }
}

// ── 润滑历史 ──
export async function getLubeHistory(limit: number = 10): Promise<EntryRow[]> {
  const lubes = await listRows("lubrication")
  return lubes.sort((a, b) => String(b["润滑时间"] ?? "").localeCompare(String(a["润滑时间"] ?? ""))).slice(0, limit)
}
