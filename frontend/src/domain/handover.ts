import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'handover'
export const ENTITY = '班次交接'
export const NAME = '班次交接'
export const OPERATION_TERM = "确认交接"
export const FIELDS = ["交出人员","接班人员","未完成项","交接地点","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["交出人员","接班人员"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认交接": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：交接未完成项 ──
export async function getHandoverUnfinished(handoverId: number): Promise<string[]> {
  const handovers = await listRows("handover")
  const handover = handovers.find(r => Number(r.id) === handoverId)
  if (!handover) return []
  return String(handover["未完成项"] ?? "").split(",").filter(Boolean).map(s => s.trim())
}

// ── 交接汇总 ──
export async function getHandoverSummary(): Promise<{ total: number; today: number; openItems: string[] }> {
  const handovers = await listRows("handover")
  const today = new Date().toISOString().slice(0, 10)
  const openItems: string[] = []
  for (const h of handovers) {
    const items = String(h["未完成项"] ?? "").split(",").filter(Boolean).map(s => s.trim())
    openItems.push(...items)
  }
  return { total: handovers.length, today: handovers.filter(h => String(h["交接地点"] ?? "").includes(today)).length, openItems: [...new Set(openItems)] }
}

// ── 交接记录日志 ──
export async function getHandoverLog(limit: number = 10): Promise<EntryRow[]> {
  const handovers = await listRows("handover")
  return handovers.slice(-limit)
}
