import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'equipment'
export const ENTITY = '设备'
export const NAME = '设备清册'
export const OPERATION_TERM = "确认设备"
export const FIELDS = ["设备编号", "设备名称", "型号规格", "所属区域", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["设备编号", "设备名称", "型号规格"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认设备": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：设备读数记录 ──
export async function getEquipmentReadings(equipmentId: number): Promise<EntryRow[]> {
  const equipments = await listRows('equipment')
  const equipment = equipments.find(r => Number(r.id) === equipmentId)
  if (!equipment) return []
  const equipCode = String(equipment['设备编号'] ?? '')
  const readings = await listRows('reading')
  return readings.filter(r => String(r['仪表编号'] ?? '').startsWith(equipCode.slice(0, 4)))
}

// ── 跨模块：设备缺陷记录 ──
export async function getEquipmentDefects(equipmentId: number): Promise<EntryRow[]> {
  const equipments = await listRows('equipment')
  const equipment = equipments.find(r => Number(r.id) === equipmentId)
  if (!equipment) return []
  const equipName = String(equipment['设备名称'] ?? '')
  const defects = await listRows('defect')
  return defects.filter(d => String(d['缺陷部位'] ?? '').includes(equipName.slice(0, 2)))
}

// ── 跨模块：设备备件清单 ──
export async function getEquipmentSpares(equipmentId: number): Promise<EntryRow[]> {
  const equipments = await listRows('equipment')
  const equipment = equipments.find(r => Number(r.id) === equipmentId)
  if (!equipment) return []
  const equipCode = String(equipment['设备编号'] ?? '')
  const spares = await listRows('spare')
  return spares.filter(s => String(s['附注'] ?? '').includes(equipCode))
}

// ── 设备维护历史 ──
export async function getEquipmentMaintenanceHistory(equipmentId: number): Promise<{ readings: number; defects: number; lubrications: number; cleans: number }> {
  const readings = await getEquipmentReadings(equipmentId)
  const defects = await getEquipmentDefects(equipmentId)
  const lubrications = await listRows('lubrication')
  const cleans = await listRows('clean')
  return { readings: readings.length, defects: defects.length, lubrications: lubrications.length, cleans: cleans.length }
}
