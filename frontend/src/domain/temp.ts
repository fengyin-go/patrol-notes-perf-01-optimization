import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'temp'
export const ENTITY = '温度记录'
export const NAME = '温度记录'
export const OPERATION_TERM = "记录温度"
export const FIELDS = ["测量时间","测点位置","温度数值","报警阈值","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["测量时间","测点位置","温度数值"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录温度": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：温度关联设备 ──
export async function getTempEquipment(tempId: number): Promise<EntryRow | null> {
  const temps = await listRows("temp")
  const temp = temps.find(r => Number(r.id) === tempId)
  if (!temp) return null
  const location = String(temp["测点位置"] ?? "")
  const equipments = await listRows("equipment")
  return equipments.find(e => String(e["所属区域"] ?? "").includes(location.slice(0, 2))) ?? null
}

// ── 温度阈值检查 ──
export async function checkTempThreshold(tempId: number): Promise<{ exceeded: boolean; value: number; threshold: number }> {
  const temps = await listRows("temp")
  const temp = temps.find(r => Number(r.id) === tempId)
  if (!temp) return { exceeded: false, value: 0, threshold: 0 }
  const value = parseFloat(String(temp["温度数值"] ?? "0"))
  const threshold = parseFloat(String(temp["报警阈值"] ?? "80"))
  return { exceeded: value > threshold, value, threshold }
}

// ── 温度历史趋势 ──
export async function getTempHistory(limit: number = 10): Promise<EntryRow[]> {
  const temps = await listRows("temp")
  return temps.sort((a, b) => String(b["测量时间"] ?? "").localeCompare(String(a["测量时间"] ?? ""))).slice(0, limit)
}
