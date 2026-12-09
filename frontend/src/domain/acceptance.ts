/**
 * 路线本班验收与迟到签到回执的核对规则。
 *
 * 业务不变量（对应验收场景 LY-11 / LY-12）：
 * - 每条签到只归它发起时绑定（或文本中完整编码指向）的路线，两条同前缀路线不串号；
 * - 看板与验收只认「已确认」的签到来源；
 * - 提交本班验收时，验收快照冻结当时已确认的签到；验收时仍在途（未返回确认）的
 *   签到不进入本班完成项；
 * - 迟到回执随后到达并把原签到号确认为「已确认」时，若该号不在验收快照内，
 *   则在**原路线**下保留为「待复核」，复核前不增加本班完成项；
 * - 负责人按原编号复核通过后，该签到标记「已复核」，全程 id / 登记编号不变；
 * - 若签到在验收前已经确认并纳入快照，则其状态为「已计入本班」，重开看板即可按
 *   当前合格结果继续办理。
 */
import type { AcceptanceRow, ActionResult, EntryRow } from '@/data/types'
import { listRows, saveRows } from '@/data/local-store'
import {
  attributeCheckin,
  buildRouteIndex,
  parseIdList,
  routeKeyFor,
} from './route-progress'

export const ACCEPTANCE_MODULE = 'routeAcceptance'
export const SHIFT_LABEL = '本班'
export const REVIEW_PENDING = '待复核'
export const REVIEW_PASSED = '已复核'
export const COUNTED_IN_SHIFT = '已计入本班'
export const AWAITING_RECEIPT = '待回执'

export type CheckinDisposition = {
  label: string
  tone: 'counted' | 'pending' | 'reviewed' | 'awaiting' | 'confirmed' | 'none'
}

async function loadAcceptances(): Promise<AcceptanceRow[]> {
  return (await listRows(ACCEPTANCE_MODULE)) as AcceptanceRow[]
}

/** 提交（或幂等取回）某条路线的本班验收 */
export async function acceptRouteShift(target: number | string): Promise<ActionResult & { record?: AcceptanceRow }> {
  const routes = await listRows('route')
  const checkins = await listRows('checkin')
  const acceptanceRows = await loadAcceptances()
  const index = buildRouteIndex(routes)

  const route = typeof target === 'number'
    ? routes.find(r => Number(r.id) === target)
    : index.byKey.get(String(target))?.route ?? routes.find(r => routeKeyFor(r, index) === String(target))

  if (!route) return { ok: false, message: '没有找到指定路线，无法提交本班验收' }

  const key = routeKeyFor(route, index)
  const routeName = String(route['路线名称'] ?? key)

  const existing = acceptanceRows.find(a => String(a.routeKey) === key && a.status === '已验收')
  if (existing) {
    const snapshotIds = parseIdList(existing.snapshotConfirmedIds)
    const reviewedIds = parseIdList(existing.reviewedIds)
    const existingMine = checkins.filter(c => attributeCheckin(c, index).route === route)
    const reviewPending = existingMine.filter((c) => {
      const cid = Number(c.id)
      return c.status === '已确认' && !snapshotIds.includes(cid) && !reviewedIds.includes(cid)
    }).length
    return {
      ok: true,
      message: `${routeName} 已完成本班验收：计入 ${existing.snapshotCount} 项合格签到；验收后待复核 ${reviewPending} 项（复核前不增加本班完成项）`,
      record: existing,
    }
  }

  const mine = checkins.filter(c => attributeCheckin(c, index).route === route)
  const confirmedIds = mine.filter(c => c.status === '已确认').map(c => Number(c.id))
  const pendingIds = mine.filter(c => c.status !== '已确认').map(c => Number(c.id))

  const id = Math.max(0, ...acceptanceRows.map(a => Number(a.id) || 0)) + 1
  const acceptedAt = new Date().toISOString()
  const record: AcceptanceRow = {
    id,
    status: '已验收',
    pending: false,
    abnormal: false,
    routeKey: key,
    routeCode: index.byKey.get(key)?.code ?? '',
    routeName,
    shiftLabel: SHIFT_LABEL,
    acceptedAt,
    acceptedBy: '巡检负责人',
    snapshotConfirmedIds: JSON.stringify(confirmedIds),
    pendingAtAcceptanceIds: JSON.stringify(pendingIds),
    reviewedIds: '[]',
    snapshotCount: confirmedIds.length,
    totalCheckpoints: Math.max(mine.length, 1),
    登记编号: `ACC-${String(id).padStart(6, '0')}`,
    负责人: '巡检负责人',
    生效版本: 'v1.0',
    附注: `本班验收：计入已确认签到 ${confirmedIds.length} 项；验收时未回执 ${pendingIds.length} 项，回执到达后按原编号待复核`,
  }

  await saveRows(ACCEPTANCE_MODULE, [...acceptanceRows, record])
  return {
    ok: true,
    record,
    message: `已提交 ${routeName} 本班验收：${confirmedIds.length} 笔已确认签到计入本班；${pendingIds.length} 笔在途签到保留在原路线，回执到达后转为待复核，复核前不增加本班完成项`,
  }
}

/**
 * 签到状态流转为「已确认」后的核对钩子（由 local-service.runAction 调用）。
 * 若该路线已有本班验收且此签到不在验收快照内，就在原签到行上落「待复核」标记，
 * 保证直接检查 localStorage 里的原签到号也能说明归属与处置。
 */
export async function reconcileCheckinAfterConfirm(checkinId: number): Promise<void> {
  const checkins = await listRows('checkin')
  const checkin = checkins.find(r => Number(r.id) === checkinId)
  if (!checkin) return

  const routes = await listRows('route')
  const acceptanceRows = await loadAcceptances()
  const index = buildRouteIndex(routes)
  const attribution = attributeCheckin(checkin, index)
  if (!attribution.route) return

  const acceptance = acceptanceRows.find(a => String(a.routeKey) === attribution.routeKey && a.status === '已验收')
  if (!acceptance) return

  const snapshotIds = parseIdList(acceptance.snapshotConfirmedIds)
  const reviewedIds = parseIdList(acceptance.reviewedIds)
  let changed = false

  if (reviewedIds.includes(checkinId) || String(checkin['复核状态'] ?? '') === REVIEW_PASSED) {
    // 已复核，保持
  } else if (snapshotIds.includes(checkinId)) {
    if (checkin['复核状态'] !== COUNTED_IN_SHIFT) {
      checkin['复核状态'] = COUNTED_IN_SHIFT
      checkin['验收编号'] = String(acceptance['登记编号'] ?? acceptance.id)
      changed = true
    }
  } else {
    if (checkin['复核状态'] !== REVIEW_PENDING) {
      checkin['复核状态'] = REVIEW_PENDING
      checkin['验收结论'] = '验收后迟到回执：归属原路线，待负责人复核'
      checkin['验收编号'] = String(acceptance['登记编号'] ?? acceptance.id)
      changed = true
    }
  }

  if (changed) await saveRows('checkin', checkins)
}

/** 负责人按原签到编号复核一笔待复核签到 */
export async function reviewCheckin(
  checkinId: number,
  reviewer = '巡检负责人',
  opinion = '按原编号核对实际办理结果无误，复核通过',
): Promise<ActionResult> {
  const checkins = await listRows('checkin')
  const checkin = checkins.find(r => Number(r.id) === checkinId)
  if (!checkin) return { ok: false, message: `没有找到编号为 ${checkinId} 的签到记录` }
  if (checkin.status !== '已确认') {
    return { ok: false, message: '签到确认回执尚未到达，请先在签到工作台按原编号核对办理结果' }
  }

  const routes = await listRows('route')
  const acceptanceRows = await loadAcceptances()
  const index = buildRouteIndex(routes)
  const attribution = attributeCheckin(checkin, index)
  const acceptance = acceptanceRows.find(a => String(a.routeKey) === attribution.routeKey && a.status === '已验收')
  if (!acceptance) {
    return { ok: false, message: '该路线尚未提交本班验收，无需走验收后复核流程' }
  }

  const reviewedIds = parseIdList(acceptance.reviewedIds)
  if (!reviewedIds.includes(checkinId)) {
    reviewedIds.push(checkinId)
    acceptance.reviewedIds = JSON.stringify(reviewedIds)
    await saveRows(ACCEPTANCE_MODULE, acceptanceRows)
  }

  checkin['复核状态'] = REVIEW_PASSED
  checkin['复核人'] = reviewer
  checkin['复核时间'] = new Date().toISOString()
  checkin['复核意见'] = opinion
  await saveRows('checkin', checkins)

  const originalNo = String(checkin['登记编号'] ?? checkinId)
  return {
    ok: true,
    message: `原签到号 ${originalNo} 已复核通过，仍归属「${acceptance.routeName}」，未串到其它路线`,
  }
}

/** 计算每个签到行当前的处置状态（供看板详情与签到工作台展示同一口径） */
export function buildDispositionMap(
  checkins: EntryRow[],
  routes: EntryRow[],
  acceptances: AcceptanceRow[],
): Map<number, CheckinDisposition> {
  const index = buildRouteIndex(routes)
  const accByKey = new Map<string, AcceptanceRow>()
  for (const a of acceptances) {
    if (a.status === '已验收') accByKey.set(String(a.routeKey), a)
  }

  const map = new Map<number, CheckinDisposition>()
  for (const c of checkins) {
    const id = Number(c.id)
    const explicit = String(c['复核状态'] ?? '')
    if (explicit === REVIEW_PASSED) {
      map.set(id, { label: REVIEW_PASSED, tone: 'reviewed' })
      continue
    }
    const attribution = attributeCheckin(c, index)
    const acc = attribution.routeKey ? accByKey.get(attribution.routeKey) : undefined
    if (acc) {
      const snapshotIds = parseIdList(acc.snapshotConfirmedIds)
      const reviewedIds = parseIdList(acc.reviewedIds)
      if (reviewedIds.includes(id)) {
        map.set(id, { label: REVIEW_PASSED, tone: 'reviewed' })
      } else if (snapshotIds.includes(id)) {
        map.set(id, { label: COUNTED_IN_SHIFT, tone: 'counted' })
      } else if (c.status === '已确认') {
        map.set(id, { label: REVIEW_PENDING, tone: 'pending' })
      } else if (c.status === '待确认') {
        // 签到已发起、确认回执尚未返回
        map.set(id, { label: AWAITING_RECEIPT, tone: 'awaiting' })
      } else {
        map.set(id, { label: String(c.status || '未确认'), tone: 'none' })
      }
      continue
    }
    if (explicit === REVIEW_PENDING) map.set(id, { label: REVIEW_PENDING, tone: 'pending' })
    else if (c.status === '已确认') map.set(id, { label: '已确认', tone: 'confirmed' })
    else if (c.status === '待确认') map.set(id, { label: AWAITING_RECEIPT, tone: 'awaiting' })
    else map.set(id, { label: String(c.status || '未确认'), tone: 'none' })
  }
  return map
}
