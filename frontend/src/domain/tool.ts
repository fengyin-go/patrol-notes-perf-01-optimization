import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'tool'
export const ENTITY = '工具借还'
export const NAME = '工具借还'
export const OPERATION_TERM = "确认借还"
export const FIELDS = ["工具编号","借出时间","借出人员","归还时间","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["工具编号","借出时间","借出人员"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认借还": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：工具借还状态 ──
export async function getToolStatus(): Promise<{ total: number; borrowed: number; returned: number; overdue: number }> {
  const tools = await listRows("tool")
  const today = new Date().toISOString().slice(0, 10)
  const borrowed = tools.filter(t => t.status === "草稿" || !t["归还时间"])
  const returned = tools.filter(t => t.status === "已确认")
  const overdue = tools.filter(t => String(t["归还时间"] ?? "") < today && t.status !== "已确认")
  return { total: tools.length, borrowed: borrowed.length, returned: returned.length, overdue: overdue.length }
}

// ── 跨模块：工具借还历史 ──
export async function getToolBorrowHistory(toolCode: string): Promise<EntryRow[]> {
  const tools = await listRows("tool")
  return tools.filter(t => String(t["工具编号"] ?? "").includes(toolCode)).sort((a, b) => String(b["借出时间"] ?? "").localeCompare(String(a["借出时间"] ?? "")))
}

// ── 逾期工具列表 ──
export async function getOverdueTools(): Promise<EntryRow[]> {
  const tools = await listRows("tool")
  const today = new Date().toISOString().slice(0, 10)
  return tools.filter(t => String(t["归还时间"] ?? "") < today && t.status !== "已确认")
}
