import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'alert'
export const ENTITY = '告警推送'
export const NAME = '告警推送'
export const OPERATION_TERM = "确认告警"
export const FIELDS = ["告警级别","告警内容","涉及设备","推送人员","登记编号","负责人","生效版本","附注"]
export const REQUIRED_FIELDS = ["告警级别","告警内容"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认告警": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：告警关联设备 ──
export async function getAlertEquipment(alertId: number): Promise<EntryRow | null> {
  const alerts = await listRows("alert")
  const alert = alerts.find(r => Number(r.id) === alertId)
  if (!alert) return null
  const equipRef = String(alert["涉及设备"] ?? "")
  const equipments = await listRows("equipment")
  return equipments.find(e => String(e["登记编号"] ?? "").includes(equipRef)) ?? equipments.find(e => String(e["设备编号"] ?? "").includes(equipRef.slice(0, 4))) ?? null
}

// ── 活跃告警 ──
export async function getActiveAlerts(): Promise<EntryRow[]> {
  const alerts = await listRows("alert")
  return alerts.filter(a => a.pending || a.status !== "已确认").sort((a, b) => {
    const order: Record<string, number> = { "严重": 0, "重要": 1, "一般": 2 }
    return (order[String(a["告警级别"] ?? "")] ?? 9) - (order[String(b["告警级别"] ?? "")] ?? 9)
  })
}

// ── 告警统计 ──
export async function getAlertStats(): Promise<{ total: number; serious: number; major: number; minor: number; resolved: number }> {
  const alerts = await listRows("alert")
  return {
    total: alerts.length,
    serious: alerts.filter(a => String(a["告警级别"] ?? "").includes("严重")).length,
    major: alerts.filter(a => String(a["告警级别"] ?? "").includes("重要")).length,
    minor: alerts.filter(a => String(a["告警级别"] ?? "").includes("一般")).length,
    resolved: alerts.filter(a => a.status === "已确认").length,
  }
}
