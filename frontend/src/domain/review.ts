import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'review'
export const ENTITY = '日志复核'
export const NAME = '日志复核'
export const OPERATION_TERM = "提交复核"
export const FIELDS = ["记录编号","复核人员","复核意见","修订标志","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["记录编号","复核人员"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交复核": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：复核关联模块 ──
export async function getReviewModule(reviewId: number): Promise<{ moduleKey: string; moduleName: string } | null> {
  const reviews = await listRows("review")
  const review = reviews.find(r => Number(r.id) === reviewId)
  if (!review) return null
  const recordNo = String(review["记录编号"] ?? "")
  const { MODULE_BY_KEY } = await import("../data/modules")
  for (const [key, meta] of MODULE_BY_KEY) {
    if (key === "review" || key === "bundle") continue
    if (recordNo.startsWith(key.toUpperCase().slice(0, 4))) {
      return { moduleKey: key, moduleName: meta.name }
    }
  }
  return null
}

// ── 复核状态统计 ──
export async function getReviewStatus(): Promise<{ total: number; pending: number; completed: number; revised: number }> {
  const reviews = await listRows("review")
  return {
    total: reviews.length,
    pending: reviews.filter(r => r.pending).length,
    completed: reviews.filter(r => r.status === "已确认").length,
    revised: reviews.filter(r => String(r["修订标志"] ?? "").includes("修订")).length,
  }
}

// ── 批量复核 ──
export async function batchReview(reviewIds: number[]): Promise<number> {
  const reviews = await listRows("review")
  let count = 0
  for (const id of reviewIds) {
    const idx = reviews.findIndex(r => Number(r.id) === id)
    if (idx >= 0 && reviews[idx].pending) {
      reviews[idx] = { ...reviews[idx], status: "已确认", pending: false }
      count++
    }
  }
  if (count > 0) {
    const { saveRows } = await import("../data/local-store")
    await saveRows("review", reviews)
  }
  return count
}
