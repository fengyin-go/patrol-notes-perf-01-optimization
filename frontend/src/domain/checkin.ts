import type { EntryRow } from '@/data/types'
import { listRows, saveRows } from '@/data/local-store'

export const MODULE = 'checkin'
export const ENTITY = '签到记录'
export const NAME = '签到记录'
export const OPERATION_TERM = "登记签到"
export const FIELDS = ["签到时间", "签到位点", "巡检人员", "设备编号", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["签到时间", "签到位点", "巡检人员"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记签到": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：签到关联路线 ──
export async function getCheckinRoute(checkinId: number): Promise<EntryRow | null> {
  const checkins = await listRows('checkin')
  const checkin = checkins.find(r => Number(r.id) === checkinId)
  if (!checkin) return null
  const location = String(checkin['签到位点'] ?? '')
  const routes = await listRows('route')
  return routes.find(r => {
    const start = String(r['起始点位'] ?? '')
    const end = String(r['终点点位'] ?? '')
    return location.includes(start.slice(0, 2)) || location.includes(end.slice(0, 2))
  }) ?? null
}

// ── 跨模块：签到统计 ──
export async function getCheckinStats(): Promise<{ total: number; today: number; pending: number; byRoute: Record<string, number> }> {
  const checkins = await listRows('checkin')
  const today = new Date().toISOString().slice(0, 10)
  const todayCheckins = checkins.filter(c => String(c['签到时间'] ?? '').startsWith(today))
  const byRoute: Record<string, number> = {}
  for (const c of checkins) {
    const location = String(c['签到位点'] ?? '').slice(0, 3) || '未知'
    byRoute[location] = (byRoute[location] || 0) + 1
  }
  return { total: checkins.length, today: todayCheckins.length, pending: checkins.filter(c => c.pending).length, byRoute }
}

// ── 签到记录最近列表 ──
export async function getRecentCheckins(limit: number = 10): Promise<EntryRow[]> {
  const checkins = await listRows('checkin')
  return checkins.sort((a, b) => String(b['签到时间'] ?? '').localeCompare(String(a['签到时间'] ?? ''))).slice(0, limit)
}
