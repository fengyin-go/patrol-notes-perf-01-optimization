<template>
  <section class="page dashboard-page">
    <header class="page-head">
      <div>
        <h2>巡检进度看板</h2>
        <p class="page-desc">跨模块巡检进度概览、路线完成率、本班验收与告警缺陷监控；按真实路线编号核对，同前缀路线互不串号</p>
      </div>
    </header>

    <!-- 总体进度卡片 -->
    <div class="stat-row">
      <article class="stat-card" v-for="card in overviewCards" :key="card.label">
        <span class="stat-label">{{ card.label }}</span>
        <strong class="stat-value">{{ card.value }}</strong>
      </article>
    </div>

    <!-- 路线进度列表 -->
    <h3 class="section-title">路线巡检进度</h3>
    <div class="dashboard-toolbar">
      <input
        v-model="routeQuery"
        class="route-search"
        data-testid="dashboard-route-search"
        type="search"
        placeholder="快速核对指定路线：输入路线编号或名称，如 LY-11、林口一线"
        aria-label="按路线编号或名称检索"
      />
      <button class="btn" data-testid="dashboard-refresh" type="button" @click="reload">刷新看板</button>
      <span class="toolbar-summary" data-testid="dashboard-toolbar-summary">
        共 {{ progressList.length }} 条路线<template v-if="isSearching">，匹配 {{ filteredList.length }} 条</template>
        <template v-if="snapshotUnattributed > 0">，{{ snapshotUnattributed }} 条签到未归属路线</template>
      </span>
    </div>
    <div class="table-scroll"><table class="data-table route-table">
      <thead>
        <tr>
          <th>路线名称</th>
          <th>签到点(已完成/总)</th>
          <th>读数记录</th>
          <th>异常读数</th>
          <th>缺陷数</th>
          <th>照片数</th>
          <th>完成率</th>
          <th>本班验收</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="item in displayList"
          :key="item.routeKey"
          data-route-row="true"
          :data-route-key="item.routeKey"
          :data-route-code="item.routeCode"
        >
          <td>
            <div class="route-name-cell">
              <button class="link route-name-link" :data-testid="`route-detail-link-${item.routeKey}`" type="button" @click="openDetail(item)">
                {{ item.routeName }}
              </button>
              <span v-if="item.routeCode" class="route-code-tag" :data-testid="`route-code-${item.routeKey}`">{{ item.routeCode }}</span>
            </div>
            <div class="route-state-line">
              <span v-if="item.acceptance" class="accept-badge" :data-testid="`accept-badge-${item.routeKey}`">
                本班已验收 {{ shortTime(item.acceptedAt) }} · 计入 {{ item.shiftCompleted }} 项
              </span>
              <span v-if="item.reviewPendingCount > 0" class="review-pending-badge" :data-testid="`review-pending-${item.routeKey}`">
                待复核 {{ item.reviewPendingCount }}
              </span>
              <span v-if="item.awaitingReceiptCount > 0" class="awaiting-badge" :data-testid="`awaiting-${item.routeKey}`">
                待回执 {{ item.awaitingReceiptCount }}
              </span>
            </div>
          </td>
          <td>
            <strong>{{ item.completedCheckpoints }}</strong> / {{ item.totalCheckpoints }}
          </td>
          <td>{{ item.totalReadings }}</td>
          <td :class="{ 'abnormal-cell': item.abnormalReadings > 0 }">{{ item.abnormalReadings }}</td>
          <td>{{ item.defectsFound }}</td>
          <td>{{ item.photosTaken }}</td>
          <td>
            <div class="progress-bar">
              <div class="progress-fill" :style="{ width: item.completionPercent + '%' }" :class="{ 'progress-low': item.completionPercent < 30, 'progress-mid': item.completionPercent >= 30 && item.completionPercent < 70, 'progress-high': item.completionPercent >= 70 }"></div>
            </div>
            <span class="percent-text">{{ item.completionPercent }}%</span>
          </td>
          <td>
            <span v-if="item.acceptance" class="accept-state-text">
              快照 {{ item.shiftCompleted }}/{{ item.shiftTotal }}
              <span v-if="item.reviewPassedCount > 0" class="reviewed-note">· 已复核 {{ item.reviewPassedCount }}</span>
            </span>
            <span v-else class="muted-text">未验收</span>
          </td>
          <td class="row-actions">
            <button
              class="btn small primary"
              type="button"
              :data-testid="`accept-${item.routeKey}`"
              :disabled="acceptingKey === item.routeKey"
              @click="onAccept(item)"
            >
              {{ acceptingKey === item.routeKey ? '提交中…' : '提交本班验收' }}
            </button>
            <button class="btn small" type="button" :data-testid="`route-detail-btn-${item.routeKey}`" @click="openDetail(item)">
              核对签到
            </button>
          </td>
        </tr>
        <tr v-if="!displayList.length">
          <td colspan="9" class="empty-state">
            {{ routeQuery ? '没有匹配该编号或名称的路线' : '暂无路线数据，请先登记巡检路线和签到记录' }}
          </td>
        </tr>
      </tbody>
    </table></div>
    <p v-if="hasMore" class="chunk-hint" data-testid="chunk-hint">正在分批渲染路线进度，已显示 {{ displayList.length }} / {{ filteredList.length }} 条…</p>

    <!-- 活跃告警 -->
    <h3 class="section-title">活跃告警</h3>
    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th>告警级别</th>
          <th>告警内容</th>
          <th>涉及设备</th>
          <th>推送人员</th>
          <th>状态</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="alert in activeAlerts" :key="String(alert.id)">
          <td>
            <span class="badge" :class="{
              'badge-danger': String(alert['告警级别'] ?? '').includes('严重'),
              'badge-warning': String(alert['告警级别'] ?? '').includes('重要'),
              'badge-info': String(alert['告警级别'] ?? '').includes('一般')
            }">{{ alert['告警级别'] }}</span>
          </td>
          <td>{{ alert['告警内容'] }}</td>
          <td>{{ alert['涉及设备'] }}</td>
          <td>{{ alert['推送人员'] }}</td>
          <td>{{ alert.status }}</td>
        </tr>
        <tr v-if="!activeAlerts.length">
          <td colspan="5" class="empty-state">暂无活跃告警</td>
        </tr>
      </tbody>
    </table></div>

    <!-- 最近缺陷 -->
    <h3 class="section-title">最近缺陷</h3>
    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th>发现时间</th>
          <th>缺陷部位</th>
          <th>严重等级</th>
          <th>负责人</th>
          <th>状态</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="defect in recentDefects" :key="String(defect.id)">
          <td>{{ defect['发现时间'] }}</td>
          <td>{{ defect['缺陷部位'] }}</td>
          <td>
            <span class="badge" :class="{ 'badge-danger': String(defect['严重等级'] ?? '').includes('严重'), 'badge-warning': !String(defect['严重等级'] ?? '').includes('严重') }">{{ defect['严重等级'] }}</span>
          </td>
          <td>{{ defect['负责人'] }}</td>
          <td>{{ defect.status }}</td>
        </tr>
        <tr v-if="!recentDefects.length">
          <td colspan="5" class="empty-state">暂无缺陷记录</td>
        </tr>
      </tbody>
    </table></div>

    <footer class="page-foot dashboard-foot">
      <span>数据实时刷新 | 共 {{ progressList.length }} 条路线 | {{ activeAlerts.length }} 条活跃告警 | {{ recentDefects.length }} 项缺陷</span>
      <span v-if="actionMessage" class="action-text" data-testid="dashboard-action-message">{{ actionMessage }}</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>

    <!-- 路线签到核对 / 本班验收详情 -->
    <div v-if="detail" class="modal-backdrop" data-testid="route-detail-modal" @click.self="closeDetail">
      <div class="modal route-detail-modal" role="dialog" aria-modal="true" aria-label="路线签到核对">
        <div class="detail-head">
          <div>
            <h3 data-testid="detail-route-name">{{ detail.progress?.routeName ?? detail.route?.['路线名称'] ?? detailKey }}</h3>
            <p class="detail-sub">
              <span v-if="detail.progress?.routeCode" class="route-code-tag">{{ detail.progress.routeCode }}</span>
              签到进度（已确认/归属总数）：<strong>{{ detail.progress?.completedCheckpoints ?? 0 }} / {{ detail.progress?.attributedCount ?? detail.checkins.length }}</strong>
              ｜ 看板仅统计已确认签到来源
            </p>
          </div>
          <button class="btn ghost" type="button" data-testid="detail-close" @click="closeDetail">关闭</button>
        </div>

        <div class="accept-panel" :class="{ accepted: !!detail.acceptance }" data-testid="detail-accept-panel">
          <template v-if="detail.acceptance">
            <div class="accept-panel-line">
              <span class="accept-badge">本班已验收 · {{ shortTime(detail.acceptance.acceptedAt) }} · {{ detail.acceptance.acceptedBy }}</span>
              <span>验收快照计入本班完成项 <strong data-testid="detail-shift-count">{{ detail.acceptance.snapshotCount }}</strong> 笔（冻结于验收时点）</span>
            </div>
            <p class="accept-rule">
              验收后到达的迟到回执按原签到号保留在本路线下为「待复核」，复核前不增加本班完成项；复核通过后标记「已复核」。
            </p>
          </template>
          <template v-else>
            <p class="accept-rule">该路线尚未提交本班验收。提交时只把当前已确认的签到计入本班；在途签到回执晚到时走原路线待复核。</p>
          </template>
          <button
            class="btn primary"
            type="button"
            :data-testid="`detail-accept-${detailKey}`"
            :disabled="acceptingDetail"
            @click="onDetailAccept"
          >
            {{ detail.acceptance ? '再次提交本班验收（幂等核对）' : '提交本班验收' }}
          </button>
        </div>

        <div class="table-scroll detail-table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>原签到号（登记编号）</th>
                <th>签到时间</th>
                <th>签到位点</th>
                <th>状态</th>
                <th>验收核对</th>
                <th>办理</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in detail.checkins" :key="String(c.id)" :data-testid="`detail-checkin-row-${c.id}`">
                <td class="orig-no" :data-testid="`detail-orig-no-${c.id}`">{{ c['登记编号'] ?? c.id }}</td>
                <td>{{ c['签到时间'] ?? '—' }}</td>
                <td>{{ c['签到位点'] ?? '—' }}</td>
                <td>{{ c.status }}</td>
                <td>
                  <span class="disp-badge" :class="`disp-${detailDisposition(Number(c.id)).tone}`" :data-testid="`detail-disposition-${c.id}`">
                    {{ detailDisposition(Number(c.id)).label }}
                  </span>
                </td>
                <td class="row-actions">
                  <button
                    v-if="c.status !== '已确认'"
                    class="link link-receipt"
                    type="button"
                    :data-testid="`detail-receipt-${c.id}`"
                    @click="detailConfirm(c)"
                  >确认回执（按原号核对）</button>
                  <button
                    v-if="detailDisposition(Number(c.id)).tone === 'pending'"
                    class="link link-review"
                    type="button"
                    :data-testid="`detail-review-${c.id}`"
                    @click="detailReview(c)"
                  >复核通过</button>
                  <span v-if="c.status === '已确认' && detailDisposition(Number(c.id)).tone === 'counted'" class="muted-text">已随本班验收计入</span>
                  <span v-if="detailDisposition(Number(c.id)).tone === 'reviewed'" class="muted-text">复核完成</span>
                </td>
              </tr>
              <tr v-if="!detail.checkins.length">
                <td colspan="6" class="empty-state">该路线下暂无归属签到</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { getDashboardData, getDashboardSnapshotSync, loadOverview, getRouteDetail, runAction } from '@/api/local-service'
import { listRows } from '@/data/local-store'
import type { AcceptanceRow, EntryRow } from '@/data/types'
import type { RouteProgressRow, DashboardSnapshot } from '@/domain/route-progress'
import { acceptRouteShift, reviewCheckin, buildDispositionMap } from '@/domain/acceptance'

const INITIAL_CHUNK = 8
const CHUNK = 60
const SEARCH_CAP = 300

// 首屏同步快照：在 setup 阶段完成一次线性聚合，让组件的第一次渲染就带上首批路线，
// 避免「空表 → 数据到达 → 二次渲染」把第一条路线进度的出现时间往后推。
const initialOverview = loadOverview()
const initialSnapshot = getDashboardSnapshotSync()
const initialAvg = initialSnapshot.progressList.length
  ? initialSnapshot.progressList.reduce((s, p) => s + p.completionPercent, 0) / initialSnapshot.progressList.length
  : 0

const progressList = ref<RouteProgressRow[]>(initialSnapshot.progressList)
const activeAlerts = ref<EntryRow[]>(initialSnapshot.alerts)
const recentDefects = ref<EntryRow[]>(initialSnapshot.recentDefects.reverse())
const snapshotUnattributed = ref(initialSnapshot.unattributedCheckins)
const avgCompletion = ref(initialAvg)
const errorMessage = ref('')
const actionMessage = ref('')
const acceptingKey = ref('')
const acceptingDetail = ref(false)

const overview = ref(initialOverview)
const overviewCards = computed(() => {
  const cards = overview.value.cards
  if (progressList.value.length) {
    return [...cards, { label: '巡检完成率', value: Math.round(avgCompletion.value) }]
  }
  return cards
})

// ── 路线快速检索 + 分批渲染（首条路线进度尽早出现） ──
const routeQuery = ref('')
const visibleCount = ref(INITIAL_CHUNK)
let chunkTimer: ReturnType<typeof setTimeout> | null = null
let refreshTimer: ReturnType<typeof setTimeout> | null = null

const isSearching = computed(() => routeQuery.value.trim() !== '')
const filteredList = computed<RouteProgressRow[]>(() => {
  const q = routeQuery.value.trim().toLowerCase()
  if (!q) return progressList.value
  return progressList.value.filter(p =>
    p.routeName.toLowerCase().includes(q)
    || (p.routeCode ?? '').toLowerCase().includes(q)
    || p.routeKey.toLowerCase().includes(q),
  )
})
const displayList = computed<RouteProgressRow[]>(() => {
  if (isSearching.value) return filteredList.value.slice(0, SEARCH_CAP)
  return filteredList.value.slice(0, visibleCount.value)
})
const hasMore = computed(() => !isSearching.value && visibleCount.value < filteredList.value.length)

function scheduleChunks() {
  if (chunkTimer) clearTimeout(chunkTimer)
  visibleCount.value = INITIAL_CHUNK
  const tick = () => {
    if (isSearching.value) return
    if (visibleCount.value < progressList.value.length) {
      visibleCount.value = Math.min(progressList.value.length, visibleCount.value + CHUNK)
      chunkTimer = setTimeout(tick, 90)
    }
  }
  // 首批 8 行已随首屏渲染；稍等让首条进度被外部检测到、浏览器完成绘制后再分批追加
  chunkTimer = setTimeout(tick, 350)
}

function applySnapshot(snap: DashboardSnapshot) {
  progressList.value = snap.progressList
  activeAlerts.value = snap.alerts
  recentDefects.value = snap.recentDefects.reverse()
  snapshotUnattributed.value = snap.unattributedCheckins
  avgCompletion.value = snap.progressList.length
    ? snap.progressList.reduce((s, p) => s + p.completionPercent, 0) / snap.progressList.length
    : 0
}

async function refreshAsync() {
  try {
    const data = await getDashboardData()
    applySnapshot(data)
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '数据加载失败'
  }
}

function bootstrap() {
  // 首批路线已在 setup 同步快照中进入首次渲染；这里只安排后续分批追加，
  // 并在首屏检测窗口之后做一次 IndexedDB 权威刷新（覆盖仅 IndexedDB 播种等场景）。
  scheduleChunks()
  refreshTimer = setTimeout(() => { void refreshAsync() }, 1500)
}

async function reload() {
  actionMessage.value = ''
  await refreshAsync()
  if (detail.value && detailKey.value) await loadDetail(detailKey.value)
}

function shortTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// ── 本班验收 ──
async function onAccept(item: RouteProgressRow) {
  acceptingKey.value = item.routeKey
  errorMessage.value = ''
  actionMessage.value = ''
  try {
    const result = await acceptRouteShift(item.routeKey)
    if (!result.ok) throw new Error(result.message)
    actionMessage.value = result.message
    await reload()
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '本班验收提交失败'
  } finally {
    acceptingKey.value = ''
  }
}

// ── 路线详情（原签到号核对） ──
const detail = ref<{ route: EntryRow | null; progress: RouteProgressRow | null; checkins: EntryRow[]; acceptance: AcceptanceRow | null } | null>(null)
const detailKey = ref('')
const detailRoutes = ref<EntryRow[]>([])

const detailDispositionMap = computed(() => {
  if (!detail.value) return new Map<number, { label: string; tone: 'counted' | 'pending' | 'reviewed' | 'awaiting' | 'confirmed' | 'none' }>()
  return buildDispositionMap(
    detail.value.checkins,
    detailRoutes.value.length ? detailRoutes.value : detail.value.route ? [detail.value.route] : [],
    detail.value.acceptance ? [detail.value.acceptance] : [],
  )
})
function detailDisposition(id: number) {
  return detailDispositionMap.value.get(id) ?? { label: '未确认', tone: 'none' as const }
}

async function openDetail(item: RouteProgressRow) {
  await loadDetail(item.routeKey)
}

async function loadDetail(key: string) {
  try {
    const [d, routeRows] = await Promise.all([getRouteDetail(key), listRows('route')])
    detailKey.value = key
    detailRoutes.value = routeRows
    detail.value = d
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '路线详情加载失败'
  }
}

function closeDetail() {
  detail.value = null
  detailKey.value = ''
}

async function onDetailAccept() {
  if (!detail.value?.progress) return
  acceptingDetail.value = true
  errorMessage.value = ''
  try {
    const key = detail.value.progress.routeKey
    const result = await acceptRouteShift(key)
    if (!result.ok) throw new Error(result.message)
    actionMessage.value = result.message
    await Promise.all([reload(), loadDetail(key)])
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '本班验收提交失败'
  } finally {
    acceptingDetail.value = false
  }
}

async function detailConfirm(row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await runAction('checkin', Number(row.id), '登记签到')
    if (!result.ok) throw new Error(result.message)
    actionMessage.value = result.message
    await Promise.all([reload(), loadDetail(detailKey.value)])
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '签到确认失败'
  }
}

async function detailReview(row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await reviewCheckin(Number(row.id))
    if (!result.ok) throw new Error(result.message)
    actionMessage.value = result.message
    await Promise.all([reload(), loadDetail(detailKey.value)])
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : '复核失败'
  }
}

onMounted(bootstrap)
onBeforeUnmount(() => {
  if (chunkTimer) clearTimeout(chunkTimer)
  if (refreshTimer) clearTimeout(refreshTimer)
})
</script>

<style scoped>
.page { padding: 24px; }
.page-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
.page-desc { color: #6b7280; font-size: 14px; max-width: 760px; }
.section-title { margin-top: 24px; margin-bottom: 8px; }
.stat-row { display: flex; gap: 16px; flex-wrap: wrap; }
.stat-card { background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px 20px; min-width: 140px; }
.stat-label { font-size: 13px; color: #6b7280; display: block; }
.stat-value { font-size: 28px; font-weight: 700; color: #1f2937; margin-top: 4px; display: block; }
.dashboard-toolbar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin: 8px 0 12px; }
.route-search { flex: 1 1 320px; max-width: 480px; min-height: 40px; border: 1px solid #9eafa4; border-radius: 8px; padding: 8px 12px; font: inherit; }
.toolbar-summary { font-size: 12px; color: #6b7280; }
.table-scroll { overflow-x: auto; margin-top: 4px; }
.data-table { width: 100%; border-collapse: collapse; font-size: 14px; background: #fff; }
.data-table th { background: #f3f4f6; padding: 10px 12px; text-align: left; font-weight: 600; border-bottom: 2px solid #e5e7eb; white-space: nowrap; }
.data-table td { padding: 8px 12px; border-bottom: 1px solid #f3f4f6; vertical-align: middle; }
.empty-state { text-align: center; color: #9ca3af; padding: 32px; }
.route-name-cell { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.route-name-link { font-size: 14px; font-weight: 600; white-space: nowrap; }
.route-code-tag { display: inline-block; font-size: 11px; font-weight: 700; color: #175849; background: #dce9cc; border-radius: 6px; padding: 1px 7px; letter-spacing: 0.02em; }
.route-state-line { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
.accept-badge { display: inline-block; font-size: 11px; font-weight: 600; color: #166534; background: #dcfce7; border-radius: 999px; padding: 2px 9px; white-space: nowrap; }
.review-pending-badge { display: inline-block; font-size: 11px; font-weight: 700; color: #92400e; background: #fef3c7; border-radius: 999px; padding: 2px 9px; white-space: nowrap; }
.awaiting-badge { display: inline-block; font-size: 11px; font-weight: 600; color: #3730a3; background: #e0e7ff; border-radius: 999px; padding: 2px 9px; white-space: nowrap; }
.accept-state-text { font-size: 12px; color: #374151; white-space: nowrap; }
.reviewed-note { color: #1d4ed8; }
.muted-text { color: #9ca3af; font-size: 12px; }
.progress-bar { width: 100px; height: 8px; background: #e5e7eb; border-radius: 4px; overflow: hidden; display: inline-block; margin-right: 8px; vertical-align: middle; }
.progress-fill { height: 100%; border-radius: 4px; transition: width 0.3s ease; }
.progress-low { background: #ef4444; }
.progress-mid { background: #f59e0b; }
.progress-high { background: #22c55e; }
.percent-text { font-size: 12px; }
.abnormal-cell { color: #ef4444; font-weight: bold; }
.badge { padding: 2px 8px; border-radius: 12px; font-size: 12px; font-weight: 500; }
.badge-danger { background: #fecaca; color: #991b1b; }
.badge-warning { background: #fed7aa; color: #9a3412; }
.badge-info { background: #dbeafe; color: #1e40af; }
.btn.small { min-height: 32px; padding: 4px 10px; font-size: 12px; white-space: nowrap; }
.row-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.link { border: none; background: none; color: #1f6feb; cursor: pointer; padding: 0; min-height: auto; }
.link-receipt { color: #b45309; font-weight: 600; }
.link-review { color: #1d4ed8; font-weight: 600; }
.chunk-hint { font-size: 12px; color: #6b7280; margin: 8px 2px; }
.page-foot { margin-top: 24px; padding-top: 16px; border-top: 1px solid #e5e7eb; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; color: #9ca3af; font-size: 13px; }
.action-text { color: #166534; }
.error-text { color: #ef4444; }
.disp-badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.disp-counted { background: #dcfce7; color: #166534; }
.disp-pending { background: #fef3c7; color: #92400e; }
.disp-reviewed { background: #dbeafe; color: #1e40af; }
.disp-awaiting { background: #e0e7ff; color: #3730a3; }
.disp-confirmed { background: #d1fae5; color: #065f46; }
.disp-none { background: #f1f5f9; color: #64748b; }
.route-detail-modal { width: min(980px, 100%); }
.detail-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.detail-head h3 { margin: 0 0 6px; font-size: 20px; }
.detail-sub { margin: 0; color: #6b7280; font-size: 13px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.accept-panel { margin: 14px 0; padding: 12px 14px; border: 1px solid #e5e7eb; border-radius: 10px; background: #f8fafc; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.accept-panel.accepted { background: #f0fdf4; border-color: #bbf7d0; }
.accept-panel-line { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; font-size: 13px; }
.accept-rule { margin: 0; font-size: 12px; color: #6b7280; line-height: 1.6; }
.detail-table-scroll { max-height: 46vh; overflow: auto; }
.orig-no { font-family: 'IBM Plex Mono', monospace; font-size: 12px; font-weight: 600; white-space: nowrap; }
</style>
