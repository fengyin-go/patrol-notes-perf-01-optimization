/**
 * 路线身份解析与巡检进度单遍聚合。
 *
 * 关键约定（修复同前缀路线串号）：
 * 1. 每条签到按「发起时绑定的路线编号」或文本中出现的**完整路线编码**
 *    （如 LY-11 / LY-12）归属到唯一路线；
 * 2. 不再使用「路线名称前两个字」做 includes 匹配 —— 林口一线 LY-11 与
 *    林口二线 LY-12 的前两字都是「林口」，旧逻辑会让两条路线拿到同一份签到；
 * 3. 编码无法识别时，依次回退到「完整路线名称」「唯一中文核心名」精确包含，
 *    仍然匹配不上的签到计入 unattributed，绝不硬塞给某条路线；
 * 4. 900 路线 × 24000 签到只做一次线性扫描 + Map 索引（O(R + C)），
 *    替代旧的 O(R × C) 嵌套过滤。
 */
import type { AcceptanceRow, EntryRow, PatrolProgress } from '@/data/types'

/** 路线编码：1~8 位字母 + 可选分隔符 + 1~5 位数字，数字后不能再跟数字（避免 LY-11 误匹配 LY-110 的前缀） */
export const ROUTE_CODE_RE = /[A-Za-z]{1,8}[-_]?\d{1,5}(?!\d)/g

/** 签到行上可能显式记录「发起路线」的字段 */
const BINDING_FIELDS = ['路线编号', '路线代码', '线路编号', '关联路线编号', 'routeCode', 'RouteCode']

/** 签到文本里可能携带路线线索的字段 */
const LOCATION_FIELDS = ['签到位点', '签到地点', '点位位置', '所在点位', '路线名称', '所在路线', '关联路线', '路线']

export type RouteIndexEntry = {
  route: EntryRow
  /** 路线稳定键：编码（LY-11）或 route-<id> */
  routeKey: string
  /** 规范化展示编码，如 LY-11；没有编码时为 '' */
  code: string
  /** 编码的无分隔符大写键，如 LY11 */
  codeKey: string
  /** 去空白后的完整路线名称 */
  nameKey: string
  /** 去掉编码与空白后的中文核心名，如 林口一线 */
  core: string
  coreKey: string
}

export type RouteIndex = {
  entries: RouteIndexEntry[]
  /** routeKey（code 或 route-<id>）→ 索引项 */
  byKey: Map<string, RouteIndexEntry>
  /** codeKey → 索引项 */
  byCodeKey: Map<string, RouteIndexEntry>
  /** 规范化完整名称 → 索引项 */
  byName: Map<string, RouteIndexEntry>
  /** 按名称长度降序，保证长名称优先匹配 */
  nameEntriesSorted: RouteIndexEntry[]
  /** 仅在全局唯一的中文核心名 → 索引项（同名核心多路线时不做模糊回退） */
  uniqueCores: Map<string, RouteIndexEntry>
}

/** 规范化路线编码：大写、下划线/空白转连字符，并整理成 字母-数字 形态 */
export function formatRouteCode(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  const s = String(raw).trim().toUpperCase().replace(/[_\s]+/g, '-').replace(/-+/g, '-')
  const m = s.match(/^([A-Z]{1,8})-?(\d{1,5})$/)
  return m ? `${m[1]}-${m[2]}` : s
}

export function codeKeyOf(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function normalizeName(raw: unknown): string {
  return String(raw ?? '').trim().replace(/\s+/g, '')
}

/** 从文本中抽取所有路线编码（保持出现顺序、去重） */
export function extractRouteCodes(text: unknown): string[] {
  const s = String(text ?? '')
  const found: string[] = []
  ROUTE_CODE_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ROUTE_CODE_RE.exec(s)) !== null) {
    const code = formatRouteCode(m[0])
    if (code && !found.includes(code)) found.push(code)
  }
  return found
}

/** 路线的稳定键：优先路线编码（LY-11），否则 route-<id> */
export function routeKeyFor(route: EntryRow, index?: RouteIndex): string {
  if (index) {
    const hit = index.entries.find(e => e.route === route || Number(e.route.id) === Number(route.id))
    if (hit?.code) return hit.code
  }
  const explicit = BINDING_FIELDS.map(f => route[f]).find(v => v !== undefined && v !== null && String(v).trim() !== '')
  const code = explicit ? formatRouteCode(explicit) : extractRouteCodes(route['路线名称']).slice(-1)[0] ?? ''
  return code || `route-${Number(route.id) || String(route.id)}`
}

function routeCodeOfRow(route: EntryRow): string {
  const explicit = BINDING_FIELDS.map(f => route[f]).find(v => v !== undefined && v !== null && String(v).trim() !== '')
  if (explicit) {
    const code = formatRouteCode(explicit)
    if (code && /[A-Z]/i.test(code)) return code
  }
  const codes = extractRouteCodes(route['路线名称'])
  return codes[codes.length - 1] ?? ''
}

export function buildRouteIndex(routes: EntryRow[]): RouteIndex {
  const entries: RouteIndexEntry[] = routes.map((route) => {
    const code = routeCodeOfRow(route)
    const routeKey = code || `route-${Number(route.id) || String(route.id)}`
    const nameKey = normalizeName(route['路线名称'])
    let core = nameKey
    if (code) {
      core = core.split(codeKeyOf(code)).join('')
      // 同时去掉带连字符的展示编码形态
      core = core.split(code).join('')
    }
    core = core.replace(/[·•\-_/]/g, '').trim()
    return {
      route,
      routeKey,
      code,
      codeKey: code ? codeKeyOf(code) : '',
      nameKey,
      core,
      coreKey: core,
    }
  })

  const byKey = new Map<string, RouteIndexEntry>()
  const byCodeKey = new Map<string, RouteIndexEntry>()
  const byName = new Map<string, RouteIndexEntry>()
  const coreCounts = new Map<string, number>()

  for (const e of entries) {
    byKey.set(e.routeKey, e)
    if (e.codeKey) byCodeKey.set(e.codeKey, e)
    if (e.nameKey) byName.set(e.nameKey, e)
    if (e.coreKey) coreCounts.set(e.coreKey, (coreCounts.get(e.coreKey) ?? 0) + 1)
  }

  const uniqueCores = new Map<string, RouteIndexEntry>()
  for (const e of entries) {
    if (e.coreKey && (coreCounts.get(e.coreKey) ?? 0) === 1) uniqueCores.set(e.coreKey, e)
  }

  const nameEntriesSorted = [...entries].filter(e => e.nameKey).sort((a, b) => b.nameKey.length - a.nameKey.length)

  return { entries, byKey, byCodeKey, byName, nameEntriesSorted, uniqueCores }
}

function findCodeEntry(text: string, index: RouteIndex): RouteIndexEntry | null {
  for (const code of extractRouteCodes(text)) {
    const hit = index.byCodeKey.get(codeKeyOf(code))
    if (hit) return hit
  }
  return null
}

/** 热路径：扫描文本中的编码，命中索引中存在的第一个即返回（不分配编码数组） */
function findKnownCodeInText(text: string, index: RouteIndex): RouteIndexEntry | null {
  ROUTE_CODE_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ROUTE_CODE_RE.exec(text)) !== null) {
    const key = codeKeyOf(formatRouteCode(m[0]))
    const hit = index.byCodeKey.get(key)
    if (hit) return hit
    if (m.index === ROUTE_CODE_RE.lastIndex) ROUTE_CODE_RE.lastIndex += 1
  }
  return null
}

export type Attribution = { route: EntryRow | null; routeKey: string; code: string }

/**
 * 把一条签到归属到唯一路线。永远不会因为共享前缀而串到其它路线。
 * 热路径按「显式绑定 → 签到位点中的完整编码 → 完整名称 → 唯一中文核心」顺序短路。
 */
export function attributeCheckin(checkin: EntryRow, index: RouteIndex): Attribution {
  const empty: Attribution = { route: null, routeKey: '', code: '' }

  // 1) 签到发起时显式写入的路线绑定（最高优先级，保证「每条签到只归发起时的路线」）
  const explicit = checkin['路线编号'] ?? checkin['路线代码'] ?? checkin['线路编号'] ?? checkin['关联路线编号'] ?? checkin.routeCode
  if (explicit !== undefined && explicit !== null && String(explicit).trim() !== '') {
    const text = String(explicit)
    const byCode = findKnownCodeInText(text, index)
    if (byCode) return { route: byCode.route, routeKey: byCode.routeKey, code: byCode.code }
    const byName = index.byName.get(normalizeName(text))
    if (byName) return { route: byName.route, routeKey: byName.routeKey, code: byName.code }
  }

  // 2) 签到位点（最常见线索）中出现的、且在路线清册里存在的完整编码
  const location = String(checkin['签到位点'] ?? '')
  if (location) {
    const byCode = findKnownCodeInText(location, index)
    if (byCode) return { route: byCode.route, routeKey: byCode.routeKey, code: byCode.code }
  }

  // 2b) 其它路线/位点文本字段（数据形态不规范时的补充）
  let hay = location
  for (const field of ['签到地点', '点位位置', '所在点位', '路线名称', '所在路线', '关联路线', '路线']) {
    const v = checkin[field]
    if (v !== undefined && v !== null && String(v) !== '') hay += ` ${String(v)}`
  }
  if (hay !== location) {
    const byCode = findKnownCodeInText(hay, index)
    if (byCode) return { route: byCode.route, routeKey: byCode.routeKey, code: byCode.code }
  }

  // 3) 完整路线名称包含匹配（长名称优先，避免短名称成为长名称子串）
  const hayNorm = normalizeName(hay)
  for (const e of index.nameEntriesSorted) {
    if (e.nameKey && hayNorm.includes(e.nameKey)) {
      return { route: e.route, routeKey: e.routeKey, code: e.code }
    }
  }

  // 4) 唯一中文核心名包含（林口一线 / 林口二线 各自唯一）
  for (const [coreKey, e] of index.uniqueCores) {
    if (coreKey && hayNorm.includes(coreKey)) {
      return { route: e.route, routeKey: e.routeKey, code: e.code }
    }
  }

  return empty
}

export type RouteProgressRow = PatrolProgress & {
  routeId: number
  /** 归属到该路线的全部签到行 id */
  checkinIds: number[]
  /** 已确认签到 id */
  confirmedIds: number[]
  /** 未确认签到 id */
  pendingIds: number[]
  /** 实际归属签到数（不经 max(1) 兜底） */
  attributedCount: number
  /** 验收记录（若有） */
  acceptance: AcceptanceRow | null
  /** 验收快照计入的本班完成项 */
  shiftCompleted: number
  /** 验收时签到点总数（快照） */
  shiftTotal: number
  /** 验收后已确认但尚未复核的数量 */
  reviewPendingCount: number
  /** 已复核通过数量 */
  reviewPassedCount: number
  /** 验收时未回执、至今仍未确认的数量 */
  awaitingReceiptCount: number
}

export type DashboardSnapshot = {
  progressList: RouteProgressRow[]
  alerts: EntryRow[]
  recentDefects: EntryRow[]
  unattributedCheckins: number
  generatedAt: number
}

export function parseIdList(raw: unknown): number[] {
  if (Array.isArray(raw)) return raw.map(Number).filter(n => Number.isFinite(n))
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map(Number).filter(n => Number.isFinite(n)) : []
  } catch {
    return []
  }
}

/**
 * 单遍构建整个看板快照：所有列表只扫描常数次，路线-签到归类为线性。
 */
export function buildDashboardSnapshot(
  all: Record<string, EntryRow[]>,
  acceptances: AcceptanceRow[] = [],
): DashboardSnapshot {
  const routes = all.route ?? []
  const checkins = all.checkin ?? []
  const readings = all.reading ?? []
  const defects = all.defect ?? []
  const photos = all.photo ?? []
  const alerts = all.alert ?? []

  const index = buildRouteIndex(routes)
  const acceptanceByKey = new Map<string, AcceptanceRow>()
  for (const acc of acceptances) {
    const key = String(acc.routeKey ?? '')
    if (key && acc.status === '已验收') acceptanceByKey.set(key, acc)
  }

  type Acc = { ids: number[]; confirmed: number[]; pending: number[] }
  const stats = new Map<number, Acc>()
  for (const r of routes) stats.set(Number(r.id), { ids: [], confirmed: [], pending: [] })

  let unattributedCheckins = 0
  for (const c of checkins) {
    const attribution = attributeCheckin(c, index)
    if (!attribution.route) {
      unattributedCheckins += 1
      continue
    }
    const rid = Number(attribution.route.id)
    const bucket = stats.get(rid)
    if (!bucket) continue
    const cid = Number(c.id)
    bucket.ids.push(cid)
    if (c.status === '已确认') bucket.confirmed.push(cid)
    else bucket.pending.push(cid)
  }

  const totalReadings = readings.length
  const abnormalReadings = readings.filter(r => r.abnormal).length
  const defectsFound = defects.length
  const photosTaken = photos.filter(p => p.status === '已确认').length

  const checkinById = new Map<number, EntryRow>()
  for (const c of checkins) checkinById.set(Number(c.id), c)

  const entryById = new Map<number, RouteIndexEntry>()
  for (const e of index.entries) entryById.set(Number(e.route.id), e)

  const progressList: RouteProgressRow[] = routes.map((route) => {
    const rid = Number(route.id)
    const entry = entryById.get(rid) ?? null
    const routeKey = entry?.routeKey || `route-${rid}`
    const bucket = stats.get(rid) ?? { ids: [], confirmed: [], pending: [] }
    const attributed = bucket.ids.length
    const completed = bucket.confirmed.length
    const totalCheckpoints = Math.max(attributed, 1)
    const completionPercent = attributed === 0 ? 0 : Math.round((completed / attributed) * 100)

    const acc = acceptanceByKey.get(routeKey) ?? null
    const snapshotIds = acc ? parseIdList(acc.snapshotConfirmedIds) : []
    const reviewedIds = acc ? parseIdList(acc.reviewedIds) : []

    let reviewPendingCount = 0
    let reviewPassedCount = 0
    let awaitingReceiptCount = 0
    if (acc) {
      for (const cid of bucket.ids) {
        const row = checkinById.get(cid)
        const isConfirmed = row?.status === '已确认'
        if (reviewedIds.includes(cid) || String(row?.['复核状态'] ?? '') === '已复核') {
          reviewPassedCount += 1
        } else if (snapshotIds.includes(cid)) {
          // 验收时已计入本班
        } else if (isConfirmed) {
          reviewPendingCount += 1
        } else {
          awaitingReceiptCount += 1
        }
      }
    }

    return {
      routeKey,
      routeCode: entry?.code ?? '',
      routeName: String(route['路线名称'] ?? ''),
      routeId: rid,
      totalCheckpoints,
      completedCheckpoints: completed,
      pendingCheckpoints: bucket.pending.length,
      checkinIds: bucket.ids,
      confirmedIds: bucket.confirmed,
      pendingIds: bucket.pending,
      attributedCount: attributed,
      totalReadings,
      abnormalReadings,
      defectsFound,
      photosTaken,
      completionPercent,
      acceptance: acc,
      shiftCompleted: acc ? Number(acc.snapshotCount) || snapshotIds.length : 0,
      shiftTotal: acc ? Number(acc.totalCheckpoints) || totalCheckpoints : 0,
      reviewPendingCount,
      reviewPassedCount,
      awaitingReceiptCount,
      acceptedAt: acc ? String(acc.acceptedAt ?? '') : undefined,
      acceptedBy: acc ? String(acc.acceptedBy ?? '') : undefined,
    }
  })

  return {
    progressList,
    alerts: alerts.filter(a => a.pending),
    recentDefects: defects.slice(-5),
    unattributedCheckins,
    generatedAt: Date.now(),
  }
}

/** 供详情面板使用：取单条路线及其归属签到 */
export function buildRouteDetail(
  all: Record<string, EntryRow[]>,
  routeKey: string,
  acceptances: AcceptanceRow[] = [],
): { route: EntryRow | null; progress: RouteProgressRow | null; checkins: EntryRow[]; acceptance: AcceptanceRow | null } {
  const snapshot = buildDashboardSnapshot(all, acceptances)
  const progress = snapshot.progressList.find(p => p.routeKey === routeKey) ?? null
  const routes = all.route ?? []
  const index = buildRouteIndex(routes)
  const entry = index.byKey.get(routeKey)
  const route = progress ? routes.find(r => Number(r.id) === progress.routeId) ?? entry?.route ?? null : entry?.route ?? null
  const checkins = (all.checkin ?? []).filter((c) => {
    const attribution = attributeCheckin(c, index)
    return attribution.routeKey === routeKey
  })
  const acceptance = acceptances.find(a => String(a.routeKey) === routeKey && a.status === '已验收') ?? null
  return { route, progress, checkins, acceptance }
}
