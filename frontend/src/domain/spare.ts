import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'spare'
export const ENTITY = '备件核对'
export const NAME = '备件核对'
export const OPERATION_TERM = "确认备件"
export const FIELDS = ["核对时间","备件编号","账面数量","实物数量","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["核对时间","备件编号"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认备件": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：备件关联设备 ──
export async function getSpareEquipment(spareId: number): Promise<EntryRow | null> {
  const spares = await listRows("spare")
  const spare = spares.find(r => Number(r.id) === spareId)
  if (!spare) return null
  const note = String(spare["附注"] ?? "")
  const equipCode = note.includes("关联设备:") ? note.split("关联设备:")[1].trim() : ""
  if (!equipCode) return null
  const equipments = await listRows("equipment")
  return equipments.find(e => String(e["设备编号"] ?? "") === equipCode) ?? null
}

// ── 备件余量差异 ──
export async function getSpareDiscrepancy(): Promise<{ total: number; matched: number; mismatched: { id: number; diff: number }[] }> {
  const spares = await listRows("spare")
  const mismatched = spares.filter(s => Number(s["账面数量"]) !== Number(s["实物数量"])).map(s => ({ id: Number(s.id), diff: Number(s["账面数量"]) - Number(s["实物数量"]) }))
  return { total: spares.length, matched: spares.length - mismatched.length, mismatched }
}

// ── 备件核对历史 ──
export async function getSpareHistory(limit: number = 10): Promise<EntryRow[]> {
  const spares = await listRows("spare")
  return spares.sort((a, b) => String(b["核对时间"] ?? "").localeCompare(String(a["核对时间"] ?? ""))).slice(0, limit)
}
