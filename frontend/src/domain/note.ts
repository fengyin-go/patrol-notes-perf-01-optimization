import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'note'
export const ENTITY = '随手笔记'
export const NAME = '随手笔记'
export const OPERATION_TERM = "保存笔记"
export const FIELDS = ["记录时间","记录地点","简要描述","待办标记","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["记录时间","记录地点","简要描述"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"保存笔记": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：笔记关联缺陷 ──
export async function linkNoteToDefect(noteId: number, defectId: number): Promise<boolean> {
  const notes = await listRows("note")
  const note = notes.find(r => Number(r.id) === noteId)
  const defects = await listRows("defect")
  const defect = defects.find(r => Number(r.id) === defectId)
  if (!note || !defect) return false
  const defectCode = String(defect["登记编号"] ?? "")
  const idx = notes.findIndex(r => Number(r.id) === noteId)
  notes[idx] = { ...note, ["待办标记"]: "已关联", ["附注"]: `关联缺陷:${defectCode}` }
  const { saveRows } = await import("../data/local-store")
  await saveRows("note", notes)
  return true
}

// ── 跨模块：笔记关联设备 ──
export async function linkNoteToEquipment(noteId: number, equipmentId: number): Promise<boolean> {
  const notes = await listRows("note")
  const note = notes.find(r => Number(r.id) === noteId)
  const equipments = await listRows("equipment")
  const equipment = equipments.find(r => Number(r.id) === equipmentId)
  if (!note || !equipment) return false
  const equipCode = String(equipment["设备编号"] ?? "")
  const idx = notes.findIndex(r => Number(r.id) === noteId)
  notes[idx] = { ...note, ["待办标记"]: "已关联", ["附注"]: `关联设备:${equipCode}` }
  const { saveRows } = await import("../data/local-store")
  await saveRows("note", notes)
  return true
}

// ── 搜索笔记 ──
export async function searchNotes(keyword: string): Promise<EntryRow[]> {
  const notes = await listRows("note")
  return notes.filter(n => JSON.stringify(n).includes(keyword))
}
