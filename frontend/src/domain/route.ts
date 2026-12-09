import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'
import { attributeCheckin, buildRouteIndex, routeKeyFor } from './route-progress'

export const MODULE = 'route'
export const ENTITY = '巡检路线'
export const NAME = '巡检路线'
export const OPERATION_TERM = "确认路线"
export const FIELDS = ["路线名称", "起始点位", "终点点位", "预计耗时", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["路线名称", "起始点位", "终点点位"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认路线": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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

// ── 跨模块：路线签到点（按完整路线编码/名称精确归属，同前缀不串号） ──
export async function getRouteCheckpoints(routeId: number): Promise<{ route: EntryRow | null; checkpoints: EntryRow[] }> {
  const routes = await listRows('route')
  const checkins = await listRows('checkin')
  const route = routes.find(r => Number(r.id) === routeId)
  if (!route) return { route: null, checkpoints: [] }
  const index = buildRouteIndex(routes)
  const key = routeKeyFor(route, index)
  return { route, checkpoints: checkins.filter(c => attributeCheckin(c, index).routeKey === key) }
}

// ── 跨模块：路线关联设备 ──
export async function getRouteEquipment(routeId: number): Promise<EntryRow[]> {
  const routes = await listRows('route')
  const route = routes.find(r => Number(r.id) === routeId)
  if (!route) return []
  const startPoint = String(route['起始点位'] ?? '')
  const equipments = await listRows('equipment')
  return equipments.filter(e => String(e['所属区域'] ?? '').includes(startPoint.slice(0, 2)))
}

// ── 路线进度详情 ──
export async function getRouteProgressDetail(routeId: number): Promise<{ total: number; completed: number; percent: number }> {
  const { checkpoints } = await getRouteCheckpoints(routeId)
  const total = Math.max(checkpoints.length, 1)
  const completed = checkpoints.filter(c => c.status === '已确认').length
  return { total, completed, percent: Math.round((completed / total) * 100) }
}
