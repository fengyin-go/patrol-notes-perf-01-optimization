import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'area'
export const ENTITY = '巡检区域'
export const NAME = '巡检区域'
export const OPERATION_TERM = "确认区域"
export const FIELDS = ["区域编号", "区域名称", "所属厂区", "巡检周期日", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["区域编号", "区域名称", "所属厂区"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认区域": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：区域关联设备 ──
export async function getEquipmentInArea(areaId: number): Promise<EntryRow[]> {
  const areas = await listRows('area')
  const area = areas.find(r => Number(r.id) === areaId)
  if (!area) return []
  const areaName = String(area['区域名称'] ?? '')
  const equipments = await listRows('equipment')
  return equipments.filter(e => String(e['所属区域'] ?? '').includes(areaName.slice(0, 2)))
}

// ── 跨模块：区域签到列表 ──
export async function getCheckinsInArea(areaId: number): Promise<EntryRow[]> {
  const areas = await listRows('area')
  const area = areas.find(r => Number(r.id) === areaId)
  if (!area) return []
  const areaCode = String(area['区域编号'] ?? '')
  const checkins = await listRows('checkin')
  return checkins.filter(c => String(c['签到位点'] ?? '').includes(areaCode.slice(-4)))
}

// ── 区域综合概览 ──
export async function getAreaSummary(areaId: number): Promise<{
  area: EntryRow | null; equipmentCount: number; checkinCount: number; defectCount: number
}> {
  const areas = await listRows('area')
  const area = areas.find(r => Number(r.id) === areaId) ?? null
  const equip = await getEquipmentInArea(areaId)
  const checkins = await getCheckinsInArea(areaId)
  const defects = await listRows('defect')
  const areaCode = area ? String(area['区域编号'] ?? '') : ''
  const areaDefects = defects.filter(d => String(d['缺陷部位'] ?? '').includes(areaCode.slice(-4)))
  return { area, equipmentCount: equip.length, checkinCount: checkins.length, defectCount: areaDefects.length }
}
