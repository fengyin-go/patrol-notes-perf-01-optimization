import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'vibration'
export const ENTITY = '振动检测'
export const NAME = '振动检测'
export const OPERATION_TERM = "记录振动"
export const FIELDS = ["检测时间","测点编号","振动值","转速档","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["检测时间","测点编号","振动值"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录振动": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：振动关联设备 ──
export async function getVibrationEquipment(vibId: number): Promise<EntryRow | null> {
  const vibs = await listRows("vibration")
  const vib = vibs.find(r => Number(r.id) === vibId)
  if (!vib) return null
  const pointCode = String(vib["测点编号"] ?? "")
  const equipments = await listRows("equipment")
  return equipments.find(e => String(e["设备编号"] ?? "").startsWith(pointCode.slice(0, 4))) ?? null
}

// ── 振动值检查 ──
export async function checkVibrationThreshold(vibId: number): Promise<{ danger: boolean; value: number; level: string }> {
  const vibs = await listRows("vibration")
  const vib = vibs.find(r => Number(r.id) === vibId)
  if (!vib) return { danger: false, value: 0, level: "正常" }
  const value = parseFloat(String(vib["振动值"] ?? "0"))
  if (value > 10) return { danger: true, value, level: "严重" }
  if (value > 7) return { danger: true, value, level: "注意" }
  return { danger: false, value, level: "正常" }
}

// ── 振动历史 ──
export async function getVibrationHistory(limit: number = 10): Promise<EntryRow[]> {
  const vibs = await listRows("vibration")
  return vibs.sort((a, b) => String(b["检测时间"] ?? "").localeCompare(String(a["检测时间"] ?? ""))).slice(0, limit)
}
