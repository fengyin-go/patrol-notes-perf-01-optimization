<template>
  <section class="page checkin-workbench" data-module="checkin">
    <header class="page-head">
      <div>
        <h2>签到记录</h2>
        <p class="page-desc">
          按实际路线编号核对与办理签到：每条签到只归它发起时的路线；原签到号（登记编号）在确认中断、重试与复核中保持不变。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记签到
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出签到清单
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <!-- 原编号 / 路线快速核对 -->
    <div class="checkin-toolbar">
      <label class="keyword-box">
        <span>原签到号 / 关键字</span>
        <input
          v-model="keyword"
          data-testid="checkin-keyword"
          type="search"
          placeholder="输入登记编号（原签到号）、路线编号或位点关键字，如 CHK-LY11-ORIG-01 / LY-11"
        />
      </label>
      <label class="route-filter-box">
        <span>按实际路线编号核对</span>
        <select v-model="routeFilter" data-testid="checkin-route-filter">
          <option value="">全部路线</option>
          <option v-for="entry in routeIndex.entries" :key="entry.routeKey" :value="entry.routeKey">
            {{ entry.code ? `${entry.code} ` : '' }}{{ entry.route['路线名称'] ?? entry.routeKey }}
          </option>
        </select>
      </label>
      <span v-if="routeFilter" class="route-bound-hint" data-testid="route-bound-hint">
        当前仅显示归属「{{ routeFilterLabel }}」的签到，同前缀其它路线独立
      </span>
    </div>

    <div class="table-scroll"><table class="data-table checkin-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>路线归属</th>
          <th>当前状态</th>
          <th>验收核对</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in renderedRows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>
            <span class="route-owner" :data-testid="`owner-${row.id}`">{{ ownerLabel(row) }}</span>
          </td>
          <td>{{ row.status }}</td>
          <td>
            <span
              class="disp-badge"
              :class="`disp-${dispositionOf(Number(row.id)).tone}`"
              :data-testid="`disposition-${row.id}`"
            >{{ dispositionOf(Number(row.id)).label }}</span>
          </td>
          <td class="row-actions">
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="runAction(action, row)"
            >
              {{ action }}
            </button>
            <button
              v-if="row.status !== '已确认'"
              class="link link-receipt"
              type="button"
              :data-testid="`receipt-${row.id}`"
              @click="confirmReceipt(row)"
            >
              确认回执
            </button>
            <button
              v-if="dispositionOf(Number(row.id)).tone === 'pending'"
              class="link link-review"
              type="button"
              :data-testid="`review-${row.id}`"
              @click="review(row)"
            >
              复核通过
            </button>
          </td>
        </tr>
        <tr v-if="!renderedRows.length">
          <td :colspan="meta.fields.length + 4" class="empty-state">
            没有匹配的签到记录；可输入原签到号继续核对，或先登记当前路线的真实签到
          </td>
        </tr>
      </tbody>
    </table></div>

    <p v-if="displayRows.length > RENDER_CAP" class="render-hint" data-testid="render-cap-hint">
      匹配 {{ displayRows.length }} 条，当前仅渲染前 {{ RENDER_CAP }} 条；请输入原签到号或路线编号精确检索。
    </p>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记签到</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input
            v-model="createValues[field]"
            :data-testid="`create-${field}`"
            :required="REQUIRED_FIELDS.includes(field)"
          />
        </label>
        <label class="create-field">
          <span>路线编号（发起时绑定，决定签到归属；可留空按签到位点识别）</span>
          <select v-model="createValues['路线编号']" data-testid="create-route-binding">
            <option value="">不指定（按签到位点中的路线编号/名称识别）</option>
            <option v-for="entry in routeIndex.entries" :key="entry.routeKey" :value="entry.code">
              {{ entry.code || entry.routeKey }} — {{ entry.route['路线名称'] ?? '' }}
            </option>
          </select>
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <footer class="page-foot">
      <span>共 {{ total }} 条签到记录{{ keyword || routeFilter ? `，当前匹配 ${displayRows.length} 条` : '' }}</span>
      <span v-if="actionMessage" class="action-message" data-testid="checkin-action-message">{{ actionMessage }}</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import { listRows } from '@/data/local-store'
import type { AcceptanceRow, EntryRow } from '@/data/types'
import { REQUIRED_FIELDS } from '@/domain/checkin'
import { buildRouteIndex, attributeCheckin } from '@/domain/route-progress'
import { ACCEPTANCE_MODULE, buildDispositionMap, reviewCheckin } from '@/domain/acceptance'

const RENDER_CAP = 200

const meta = moduleMeta('checkin')
const route = useRoute()

const rows = ref<EntryRow[]>([])
const routes = ref<EntryRow[]>([])
const acceptances = ref<AcceptanceRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const actionMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const keyword = ref('')
const routeFilter = ref(String(route.query.route ?? ''))
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})

const routeIndex = computed(() => buildRouteIndex(routes.value))

const dispositionMap = computed(() => buildDispositionMap(rows.value, routes.value, acceptances.value))

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  { label: meta.metrics[2], value: rows.value.filter((row) => row.status === '已确认').length },
])

const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

const routeFilterLabel = computed(() => {
  const entry = routeIndex.value.byKey.get(routeFilter.value)
  return entry ? `${entry.code ? entry.code + ' ' : ''}${String(entry.route['路线名称'] ?? routeFilter.value)}` : routeFilter.value
})

function dispositionOf(id: number) {
  return dispositionMap.value.get(id) ?? { label: '未确认', tone: 'none' as const }
}

function ownerLabel(row: EntryRow): string {
  const explicit = String(row['路线编号'] ?? '').trim()
  if (explicit) return explicit
  const attribution = attributeCheckin(row, routeIndex.value)
  if (attribution.route) return attribution.code || routeKeyFallback(attribution.route)
  return '未归属'
}

function routeKeyFallback(r: EntryRow): string {
  return `route-${Number(r.id) || String(r.id)}`
}

const displayRows = computed<EntryRow[]>(() => {
  const kw = keyword.value.trim().toLowerCase()
  const filterKey = routeFilter.value
  return rows.value.filter((row) => {
    if (filterKey) {
      const attribution = attributeCheckin(row, routeIndex.value)
      if (attribution.routeKey !== filterKey) return false
    }
    if (!kw) return true
    const haystack = Object.values(row).map(v => String(v ?? '').toLowerCase()).join(' ')
    if (haystack.includes(kw)) return true
    const disp = dispositionMap.value.get(Number(row.id))
    return !!disp && disp.label.toLowerCase().includes(kw)
  })
})

const renderedRows = computed(() => displayRows.value.slice(0, RENDER_CAP))

function resetFilters() {
  filters.value = {}
  keyword.value = ''
  routeFilter.value = ''
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries([...meta.fields.map((field) => [field, '']), ['路线编号', routeFilter.value && !routeFilter.value.startsWith('route-') ? routeFilter.value : '']])
  errorMessage.value = ''
  actionMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    actionMessage.value = result.message
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  actionMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    actionMessage.value = result.message
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

async function confirmReceipt(row: EntryRow) {
  await runAction('登记签到', row)
}

async function review(row: EntryRow) {
  errorMessage.value = ''
  actionMessage.value = ''
  try {
    const result = await reviewCheckin(Number(row.id))
    if (!result.ok) throw new Error(result.message)
    actionMessage.value = result.message
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '复核失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const [payload, routeRows, acceptanceRows] = await Promise.all([
      listEntries(meta.key, filters.value),
      listRows('route'),
      listRows(ACCEPTANCE_MODULE) as Promise<AcceptanceRow[]>,
    ])
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    routes.value = routeRows
    acceptances.value = acceptanceRows
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

onMounted(reload)
</script>

<style scoped>
.checkin-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-end;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
  margin: 0 0 12px;
}
.keyword-box { flex: 1 1 320px; display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.keyword-box input,
.route-filter-box select {
  font: inherit;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px 10px;
  min-height: 40px;
}
.keyword-box input { width: 100%; }
.route-filter-box { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.route-filter-box select { min-width: 260px; max-width: 420px; }
.route-bound-hint { font-size: 12px; color: #163e32; background: #dce9cc; border-radius: 999px; padding: 4px 12px; }
.route-owner { font-weight: 600; color: #175849; white-space: nowrap; }
.disp-badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.disp-counted { background: #dcfce7; color: #166534; }
.disp-pending { background: #fef3c7; color: #92400e; }
.disp-reviewed { background: #dbeafe; color: #1e40af; }
.disp-awaiting { background: #e0e7ff; color: #3730a3; }
.disp-confirmed { background: #d1fae5; color: #065f46; }
.disp-none { background: #f1f5f9; color: #64748b; }
.link-receipt { color: #b45309; font-weight: 600; }
.link-review { color: #1d4ed8; font-weight: 600; }
.render-hint { font-size: 12px; color: var(--muted); margin: 8px 2px; }
.action-message { color: #166534; font-size: 12px; }
.page-actions { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
