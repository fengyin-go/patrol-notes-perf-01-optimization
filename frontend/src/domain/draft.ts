import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'draft'
export const ENTITY = '离线草稿'
export const NAME = '离线草稿'
export const OPERATION_TERM = "确认草稿"
export const FIELDS = ["草稿标题","创建时间","关联区域","同步状态","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["草稿标题","创建时间"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认草稿": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：草稿目标模块识别 ──
export async function getDraftTargetModule(draftId: number): Promise<{ moduleKey: string; moduleName: string } | null> {
  const drafts = await listRows("draft")
  const draft = drafts.find(r => Number(r.id) === draftId)
  if (!draft) return null
  const area = String(draft["关联区域"] ?? "")
  const { MODULE_BY_KEY } = await import("../data/modules")
  for (const [key, meta] of MODULE_BY_KEY) {
    if (key === "draft" || key === "bundle") continue
    if (area.includes(meta.name.slice(0, 2)) || meta.name.includes(area.slice(0, 2))) {
      return { moduleKey: key, moduleName: meta.name }
    }
  }
  return null
}

// ── 待同步草稿 ──
export async function getPendingDrafts(): Promise<EntryRow[]> {
  const drafts = await listRows("draft")
  return drafts.filter(d => String(d["同步状态"] ?? "").includes("待同步") || d.pending)
}

// ── 同步草稿到目标模块 ──
export async function syncDraftToTarget(draftId: number, targetKey: string): Promise<boolean> {
  const drafts = await listRows("draft")
  const draft = drafts.find(r => Number(r.id) === draftId)
  if (!draft) return false
  const dIdx = drafts.findIndex(r => Number(r.id) === draftId)
  drafts[dIdx] = { ...draft, ["同步状态"]: "已同步", pending: false, status: "已确认" }
  const { saveRows } = await import("../data/local-store")
  await saveRows("draft", drafts)
  return true
}
