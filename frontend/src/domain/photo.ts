import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'photo'
export const ENTITY = '照片索引'
export const NAME = '现场拍照'
export const OPERATION_TERM = "确认照片"
export const FIELDS = ["拍摄时间","拍摄对象","所在区域","编号照片","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["拍摄时间","拍摄对象","所在区域"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认照片": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：照片关联缺陷 ──
export async function getPhotoDefect(photoId: number): Promise<EntryRow | null> {
  const photos = await listRows("photo")
  const photo = photos.find(r => Number(r.id) === photoId)
  if (!photo) return null
  const photoRef = String(photo["编号照片"] ?? "")
  if (!photoRef || photoRef.startsWith("PHOT")) return null
  const defects = await listRows("defect")
  return defects.find(d => String(d["登记编号"] ?? "") === photoRef) ?? null
}

// ── 跨模块：按区域查照片 ──
export async function getPhotosByArea(areaName: string): Promise<EntryRow[]> {
  const photos = await listRows("photo")
  return photos.filter(p => String(p["所在区域"] ?? "").includes(areaName.slice(0, 2)))
}

// ── 批量关联照片到缺陷 ──
export async function batchLinkPhotosToDefect(photoIds: number[], defectId: number): Promise<number> {
  const defects = await listRows("defect")
  const defect = defects.find(r => Number(r.id) === defectId)
  if (!defect) return 0
  const defectCode = String(defect["登记编号"] ?? "")
  const photos = await listRows("photo")
  let linkedCount = 0
  for (const photoId of photoIds) {
    const idx = photos.findIndex(r => Number(r.id) === photoId)
    if (idx >= 0) {
      photos[idx] = { ...photos[idx], ["编号照片"]: defectCode, ["附注"]: `已关联缺陷:${defectCode}` }
      linkedCount++
    }
  }
  if (linkedCount > 0) {
    const { saveRows } = await import("../data/local-store")
    await saveRows("photo", photos)
  }
  return linkedCount
}
