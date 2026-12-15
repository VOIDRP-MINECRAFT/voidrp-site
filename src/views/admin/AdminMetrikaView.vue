<script setup>
import { computed, onMounted, onUnmounted, ref, watch, nextTick } from 'vue'
import { Chart, registerables } from 'chart.js'
import { authState } from '../../stores/authStore'
import { getMetrikaFull } from '../../services/adminApi'

Chart.register(...registerables)

const token = () => authState.accessToken

const days = ref(30)
const loading = ref(true)
const error = ref(null)
const data = ref(null)
const chartMetric = ref('all') // 'all' | 'visits' | 'users' | 'pageviews'

let lineChart = null
let devicesChart = null
const lineCanvas = ref(null)
const devicesCanvas = ref(null)

async function load() {
  loading.value = true
  error.value = null
  try {
    data.value = await getMetrikaFull(token(), days.value)
  } catch (e) {
    error.value = 'Не удалось загрузить данные Метрики'
  } finally {
    loading.value = false
  }
  if (data.value) await nextTick(() => renderCharts())
}

const kpis = computed(() => {
  if (!data.value) return null
  const t = data.value.totals || {}
  const byDay = data.value.by_day || []
  const nDays = Math.max(byDay.length, 1)
  const visits = t.visits || 0
  const users = t.users || 0
  const pageviews = t.pageviews || 0
  const bounce = t.bounce_rate ?? 0

  const avgVisitsDay = (visits / nDays).toFixed(1)
  const visitsPerUser = users > 0 ? (visits / users).toFixed(2) : '0'
  const depth = visits > 0 ? (pageviews / visits).toFixed(2) : '0'

  let peak = null
  for (const d of byDay) {
    if (!peak || d.visits > peak.visits) peak = d
  }
  const peakLabel = peak
    ? `${peak.date.split('-').reverse().slice(0, 2).join('.')}`
    : '—'

  return {
    visits,
    users,
    pageviews,
    bounce,
    avgVisitsDay,
    visitsPerUser,
    depth,
    peakVisits: peak ? peak.visits : 0,
    peakLabel,
  }
})

const totalSourceVisits = computed(() => {
  if (!data.value?.sources?.length) return 0
  return data.value.sources.reduce((s, x) => s + (x.visits || 0), 0)
})

const totalDeviceVisits = computed(() => {
  if (!data.value?.devices?.length) return 0
  return data.value.devices.reduce((s, x) => s + (x.visits || 0), 0)
})

const maxPageviews = computed(() => {
  if (!data.value?.top_pages?.length) return 1
  return Math.max(...data.value.top_pages.map(p => p.pageviews || 0), 1)
})

const insights = computed(() => {
  if (!data.value || !kpis.value) return []
  const list = []
  const { bounce, depth, visits } = kpis.value

  if (visits === 0) {
    list.push({
      level: 'info',
      title: 'Нет трафика за выбранный период',
      text: 'Проверь, что счётчик Метрики установлен на всех страницах и не блокируется.',
    })
    return list
  }

  if (bounce > 45) {
    list.push({
      level: 'high',
      title: `Высокий показатель отказов (${bounce}%)`,
      text: 'Почти половина посетителей уходит после первого экрана. Проверь скорость загрузки и первый экран главной.',
    })
  } else if (bounce < 25) {
    list.push({
      level: 'ok',
      title: `Отличная вовлечённость (отказы ${bounce}%)`,
      text: 'Посетители остаются на сайте и изучают контент.',
    })
  }

  const mobile = (data.value.devices || []).find(d =>
    /смартфон|mobile|телефон/i.test(d.name || d.key || '')
  )
  if (mobile && totalDeviceVisits.value > 0) {
    const pct = Math.round((mobile.visits / totalDeviceVisits.value) * 100)
    if (pct >= 40) {
      list.push({
        level: 'med',
        title: `${pct}% трафика приходит со смартфонов`,
        text: 'Убедись, что кнопка «Скачать лаунчер» и гайды удобно читаются на мобильных экранах.',
      })
    }
  }

  const topSrc = data.value.sources?.[0]
  if (topSrc && totalSourceVisits.value > 0) {
    const pct = Math.round((topSrc.visits / totalSourceVisits.value) * 100)
    list.push({
      level: 'info',
      title: `Главный канал: ${topSrc.name} (${pct}%)`,
      text: `За период принесло ${topSrc.visits.toLocaleString('ru')} визитов. Глубина просмотра — ${depth} стр./визит.`,
    })
  }

  const badPage = (data.value.top_pages || []).find(p => p.pageviews >= 10 && p.bounce_rate >= 60)
  if (badPage) {
    list.push({
      level: 'high',
      title: `Проблемная страница: ${badPage.path}`,
      text: `Отказы ${badPage.bounce_rate}% при ${badPage.pageviews} просмотрах — стоит проверить контент и CTA на этой странице.`,
    })
  }

  return list.slice(0, 4)
})

function destroyCharts() {
  if (lineChart) { lineChart.destroy(); lineChart = null }
  if (devicesChart) { devicesChart.destroy(); devicesChart = null }
}

function renderCharts() {
  destroyCharts()
  if (!data.value) return
  renderLine()
  renderDevices()
}

function accColor() {
  const shell = document.querySelector('.adm-shell')
  const v = shell ? getComputedStyle(shell).getPropertyValue('--adm-acc').trim() : ''
  return v || '#7c3aed'
}

function colorWithAlpha(color, alpha) {
  const c = (color || '').trim()
  const mHex = /^#([0-9a-f]{6})$/i.exec(c)
  if (mHex) {
    const n = parseInt(mHex[1], 16)
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
  }
  const mRgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c)
  if (mRgb) {
    return `rgba(${mRgb[1]}, ${mRgb[2]}, ${mRgb[3]}, ${alpha})`
  }
  return `rgba(124, 58, 237, ${alpha})`
}

function makeGradient(ctx, color, alphaTop = 0.28) {
  const g = ctx.createLinearGradient(0, 0, 0, 260)
  g.addColorStop(0, colorWithAlpha(color, alphaTop))
  g.addColorStop(1, colorWithAlpha(color, 0))
  return g
}

function renderLine() {
  if (!lineCanvas.value || !data.value) return
  if (lineChart) { lineChart.destroy(); lineChart = null }
  const acc = accColor()
  const byDay = data.value.by_day || []
  const labels = byDay.map(d => {
    const [, m, day] = d.date.split('-')
    return `${day}.${m}`
  })
  const ctx = lineCanvas.value.getContext('2d')

  const allSets = [
    {
      key: 'visits',
      label: 'Визиты',
      data: byDay.map(d => d.visits),
      borderColor: acc,
      backgroundColor: makeGradient(ctx, acc, 0.25),
      borderWidth: 2.5,
      pointRadius: byDay.length > 45 ? 0 : 3,
      pointHoverRadius: 5,
      tension: 0.35,
      fill: true,
    },
    {
      key: 'users',
      label: 'Посетители',
      data: byDay.map(d => d.users),
      borderColor: '#06b6d4',
      backgroundColor: makeGradient(ctx, '#06b6d4', 0.16),
      borderWidth: 2,
      pointRadius: byDay.length > 45 ? 0 : 3,
      pointHoverRadius: 5,
      tension: 0.35,
      fill: true,
    },
    {
      key: 'pageviews',
      label: 'Просмотры',
      data: byDay.map(d => d.pageviews),
      borderColor: '#22c55e',
      backgroundColor: makeGradient(ctx, '#22c55e', 0.12),
      borderWidth: 2,
      pointRadius: byDay.length > 45 ? 0 : 3,
      pointHoverRadius: 5,
      tension: 0.35,
      fill: true,
    },
  ]

  const datasets = chartMetric.value === 'all'
    ? allSets
    : allSets.filter(s => s.key === chartMetric.value)

  lineChart = new Chart(lineCanvas.value, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          labels: { color: '#94a3b8', font: { size: 12, weight: '700' }, boxWidth: 12, padding: 18 },
        },
        tooltip: {
          backgroundColor: '#0d1422',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          titleColor: '#f1f5f9',
          bodyColor: '#cbd5e1',
          padding: 12,
        },
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', font: { size: 11 }, maxTicksLimit: 15 },
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', font: { size: 11 } },
          beginAtZero: true,
        },
      },
    },
  })
}

function renderDevices() {
  if (!devicesCanvas.value || !data.value?.devices?.length) return
  const COLORS = [accColor(), '#06b6d4', '#22c55e', '#f97316']
  devicesChart = new Chart(devicesCanvas.value, {
    type: 'doughnut',
    data: {
      labels: data.value.devices.map(d => d.name),
      datasets: [{
        data: data.value.devices.map(d => d.visits),
        backgroundColor: COLORS,
        borderColor: '#0b101d',
        borderWidth: 3,
        hoverOffset: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0d1422',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          titleColor: '#f1f5f9',
          bodyColor: '#cbd5e1',
          padding: 10,
          callbacks: {
            label: ctx => ` ${ctx.label}: ${ctx.parsed.toLocaleString('ru')} визитов`,
          },
        },
      },
    },
  })
}

function formatDuration(secs) {
  if (!secs) return '0:00'
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function pctOf(val, total) {
  if (!total) return '0%'
  return Math.round((val / total) * 100) + '%'
}

function sourceIcon(key) {
  const icons = {
    organic: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
    direct: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
    referral: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
    social: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    ad: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`,
  }
  return icons[key] || icons.referral
}

const SOURCE_COLORS = {
  organic: '#22c55e',
  get direct() { return accColor() },
  referral: '#06b6d4',
  social: '#f97316',
  ad: '#ec4899',
  email: '#eab308',
  internal: '#64748b',
  messenger: '#a78bfa',
}

watch(days, load)
watch(chartMetric, () => nextTick(renderLine))
onMounted(load)
onUnmounted(destroyCharts)
</script>

<template>
  <div class="adm-page">
    <!-- Header -->
    <div class="adm-page__head">
      <div>
        <h1 class="adm-title">Яндекс.Метрика</h1>
        <p class="adm-sub" v-if="data">Период: {{ data.period.date1 }} — {{ data.period.date2 }}</p>
      </div>
      <div class="adm-head-actions">
        <div class="adm-tabs">
          <button v-for="d in [7,30,90]" :key="d" class="adm-tab" :class="{ 'adm-tab--active': days === d }" @click="days = d">
            {{ d }}д
          </button>
        </div>
        <button class="adm-btn adm-btn--icon" :disabled="loading" @click="load" title="Обновить">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" :class="{ spin: loading }"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
        </button>
      </div>
    </div>

    <!-- Error -->
    <div v-if="error" class="mk-error">{{ error }}</div>

    <!-- Loading -->
    <template v-if="loading">
      <div class="adm-skel skel--totals" />
      <div class="adm-skel skel--chart" />
      <div class="adm-skel skel--bottom" />
    </template>

    <template v-else-if="data && kpis">
      <!-- KPI strip -->
      <div class="totals">
        <div class="total-card">
          <div class="total-card__label">Визиты</div>
          <div class="total-card__value">{{ kpis.visits.toLocaleString('ru') }}</div>
          <div class="total-card__sub">≈ {{ kpis.avgVisitsDay }} в день</div>
          <div class="total-card__icon total-card__icon--violet">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
          </div>
        </div>
        <div class="total-card">
          <div class="total-card__label">Посетители</div>
          <div class="total-card__value">{{ kpis.users.toLocaleString('ru') }}</div>
          <div class="total-card__sub">{{ kpis.visitsPerUser }} визита / чел.</div>
          <div class="total-card__icon total-card__icon--cyan">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
          </div>
        </div>
        <div class="total-card">
          <div class="total-card__label">Просмотры</div>
          <div class="total-card__value">{{ kpis.pageviews.toLocaleString('ru') }}</div>
          <div class="total-card__sub">глубина {{ kpis.depth }} стр.</div>
          <div class="total-card__icon total-card__icon--green">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
          </div>
        </div>
        <div class="total-card">
          <div class="total-card__label">Отказы</div>
          <div class="total-card__value" :class="kpis.bounce > 50 ? 'val--bad' : kpis.bounce < 25 ? 'val--good' : ''">
            {{ kpis.bounce }}%
          </div>
          <div class="total-card__sub">{{ kpis.bounce > 50 ? 'выше нормы' : kpis.bounce < 25 ? 'отлично' : 'в норме' }}</div>
          <div class="total-card__icon total-card__icon--orange">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg>
          </div>
        </div>
        <div class="total-card">
          <div class="total-card__label">Пиковый день</div>
          <div class="total-card__value">{{ kpis.peakVisits.toLocaleString('ru') }}</div>
          <div class="total-card__sub">дата: {{ kpis.peakLabel }}</div>
          <div class="total-card__icon total-card__icon--pink">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          </div>
        </div>
      </div>

      <!-- Line chart -->
      <div class="panel">
        <div class="panel__head panel__head--between">
          <span class="panel__title">Динамика посещаемости</span>
          <div class="adm-tabs adm-tabs--sm">
            <button class="adm-tab" :class="{ 'adm-tab--active': chartMetric === 'all' }" @click="chartMetric = 'all'">Все</button>
            <button class="adm-tab" :class="{ 'adm-tab--active': chartMetric === 'visits' }" @click="chartMetric = 'visits'">Визиты</button>
            <button class="adm-tab" :class="{ 'adm-tab--active': chartMetric === 'users' }" @click="chartMetric = 'users'">Посетители</button>
            <button class="adm-tab" :class="{ 'adm-tab--active': chartMetric === 'pageviews' }" @click="chartMetric = 'pageviews'">Просмотры</button>
          </div>
        </div>
        <div class="chart-wrap">
          <canvas ref="lineCanvas" />
        </div>
      </div>

      <!-- Sources + Devices -->
      <div class="two-col">
        <!-- Sources -->
        <div class="panel">
          <div class="panel__head">
            <span class="panel__title">Источники трафика</span>
            <span class="panel__badge" v-if="totalSourceVisits">{{ totalSourceVisits.toLocaleString('ru') }}</span>
          </div>
          <div class="sources">
            <div v-for="src in data.sources" :key="src.key" class="source-row">
              <div class="source-row__icon" :style="{ color: SOURCE_COLORS[src.key] || '#64748b' }" v-html="sourceIcon(src.key)" />
              <div class="source-row__name">{{ src.name }}</div>
              <div class="source-row__bar-wrap">
                <div
                  class="source-row__bar"
                  :style="{
                    width: data.sources[0]?.visits ? (src.visits / data.sources[0].visits * 100) + '%' : '0%',
                    background: SOURCE_COLORS[src.key] || '#334155',
                  }"
                />
              </div>
              <div class="source-row__pct">{{ pctOf(src.visits, totalSourceVisits) }}</div>
              <div class="source-row__visits">{{ src.visits.toLocaleString('ru') }}</div>
            </div>
            <div v-if="!data.sources.length" class="no-data">Нет данных</div>
          </div>
        </div>

        <!-- Devices -->
        <div class="panel">
          <div class="panel__head">
            <span class="panel__title">Устройства</span>
          </div>
          <div class="devices-wrap">
            <div class="devices-chart">
              <canvas ref="devicesCanvas" />
              <div class="devices-chart__center" v-if="totalDeviceVisits">
                <div class="devices-chart__num">{{ totalDeviceVisits.toLocaleString('ru') }}</div>
                <div class="devices-chart__lbl">визитов</div>
              </div>
            </div>
            <div class="devices-list">
              <div v-for="(dev, i) in data.devices" :key="dev.key" class="devices-list__row">
                <span class="devices-list__dot" :style="{ background: [accColor(),'#06b6d4','#22c55e','#f97316'][i] }" />
                <span class="devices-list__name">{{ dev.name }}</span>
                <span class="devices-list__pct">{{ pctOf(dev.visits, totalDeviceVisits) }}</span>
                <span class="devices-list__val">{{ dev.visits.toLocaleString('ru') }}</span>
              </div>
              <div v-if="!data.devices.length" class="no-data">Нет данных</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Insights -->
      <div class="panel" v-if="insights.length">
        <div class="panel__head">
          <span class="panel__title">Выводы и рекомендации</span>
        </div>
        <div class="insights-grid">
          <div v-for="(ins, idx) in insights" :key="idx" class="insight-card" :class="'insight-card--' + ins.level">
            <div class="insight-card__title">{{ ins.title }}</div>
            <div class="insight-card__text">{{ ins.text }}</div>
          </div>
        </div>
      </div>

      <!-- Top pages -->
      <div class="panel">
        <div class="panel__head">
          <span class="panel__title">Топ страниц</span>
          <span class="panel__badge">{{ data.top_pages.length }} страниц</span>
        </div>
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Страница</th>
                <th>Просмотры</th>
                <th>Ср. время</th>
                <th>Отказы</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(page, i) in data.top_pages" :key="page.path">
                <td class="tbl__num">{{ i + 1 }}</td>
                <td class="tbl__path" :title="page.path">{{ page.path }}</td>
                <td class="tbl__views">
                  <div class="views-cell">
                    <span>{{ page.pageviews.toLocaleString('ru') }}</span>
                    <div class="views-bar"><div class="views-bar__fill" :style="{ width: (page.pageviews / maxPageviews * 100) + '%' }" /></div>
                  </div>
                </td>
                <td class="tbl__dur">{{ formatDuration(page.avg_duration) }}</td>
                <td>
                  <span class="adm-badge" :class="page.bounce_rate > 60 ? 'adm-badge--err' : page.bounce_rate > 35 ? 'adm-badge--warn' : 'adm-badge--ok'">
                    {{ page.bounce_rate }}%
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
          <div v-if="!data.top_pages.length" class="no-data no-data--pad">Нет данных</div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
*, *::before, *::after { box-sizing: border-box; }

@keyframes spin { to { transform: rotate(360deg); } }
.spin { animation: spin 0.8s linear infinite; }

/* Error */
.mk-error {
  background: rgba(248, 113, 113, 0.07);
  border: 1px solid rgba(248, 113, 113, 0.25);
  border-radius: var(--adm-r);
  color: #fca5a5;
  padding: 1rem 1.2rem;
  font-size: 0.85rem;
}

/* Totals */
.totals {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.75rem;
}
@media (max-width: 1100px) { .totals { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 680px) { .totals { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

.total-card {
  background: linear-gradient(180deg, rgba(22, 26, 42, 0.84), rgba(13, 16, 26, 0.92));
  border: 1px solid var(--adm-line);
  border-radius: var(--adm-r);
  box-shadow: var(--adm-highlight), 0 10px 26px rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(14px);
  padding: 1.15rem 1.15rem 0.95rem;
  position: relative;
  overflow: hidden;
  transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
}
.total-card:hover { transform: translateY(-2px); border-color: var(--adm-acc-line); }

.total-card__label {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--adm-dim);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin-bottom: 0.45rem;
}
.total-card__value {
  font-family: var(--adm-mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  font-size: 1.65rem;
  font-weight: 700;
  color: var(--adm-text);
  line-height: 1.05;
}
.val--good { color: #86efac; }
.val--bad { color: #fca5a5; }
.total-card__sub {
  margin-top: 0.35rem;
  font-size: 0.73rem;
  color: var(--adm-faint);
}

.total-card__icon {
  position: absolute;
  top: 0.95rem;
  right: 0.95rem;
  width: 2.1rem;
  height: 2.1rem;
  border-radius: var(--adm-r-sm);
  display: flex;
  align-items: center;
  justify-content: center;
}
.total-card__icon--violet { background: var(--adm-acc-soft); color: var(--adm-acc-text); }
.total-card__icon--cyan { background: rgba(6,182,212,0.12); color: #67e8f9; }
.total-card__icon--green { background: rgba(34,197,94,0.12); color: #86efac; }
.total-card__icon--orange { background: rgba(249,115,22,0.12); color: #fdba74; }
.total-card__icon--pink { background: rgba(236,72,153,0.12); color: #f9a8d4; }

/* Panel */
.panel {
  background: linear-gradient(180deg, rgba(22, 26, 42, 0.84), rgba(13, 16, 26, 0.92));
  border: 1px solid var(--adm-line);
  border-radius: var(--adm-r);
  box-shadow: var(--adm-highlight), 0 12px 32px rgba(0, 0, 0, 0.3);
  backdrop-filter: blur(14px);
  overflow: hidden;
}

.panel__head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.9rem 1.25rem;
  border-bottom: 1px solid var(--adm-line);
}
.panel__head--between { justify-content: space-between; flex-wrap: wrap; }
.panel__title { font-size: 0.85rem; font-weight: 800; color: var(--adm-mut); }
.panel__badge {
  font-size: 0.7rem;
  font-weight: 700;
  background: var(--adm-acc-soft);
  color: var(--adm-acc-text);
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
}

/* Line chart */
.chart-wrap { padding: 1.1rem 1rem 0.9rem; height: 290px; }

/* Two col */
.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
}
@media (max-width: 820px) { .two-col { grid-template-columns: 1fr; } }

/* Sources */
.sources { padding: 0.9rem 1.25rem 1.1rem; display: flex; flex-direction: column; gap: 0.65rem; }

.source-row {
  display: grid;
  grid-template-columns: 18px 1fr 110px 42px 54px;
  align-items: center;
  gap: 0.55rem;
}
.source-row__icon { display: flex; align-items: center; justify-content: center; }
.source-row__name { font-size: 0.82rem; font-weight: 600; color: var(--adm-mut); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.source-row__bar-wrap {
  height: 6px;
  background: var(--adm-line);
  border-radius: 999px;
  overflow: hidden;
}
.source-row__bar { height: 100%; border-radius: 999px; transition: width 0.4s ease; opacity: 0.85; }
.source-row__pct { font-family: var(--adm-mono); font-size: 0.75rem; color: var(--adm-faint); text-align: right; }
.source-row__visits { font-family: var(--adm-mono); font-size: 0.82rem; font-weight: 800; color: var(--adm-text); text-align: right; }

/* Devices */
.devices-wrap {
  padding: 1.1rem 1.25rem;
  display: flex;
  align-items: center;
  gap: 1.5rem;
}
@media (max-width: 520px) { .devices-wrap { flex-direction: column; } }

.devices-chart { width: 164px; height: 164px; flex-shrink: 0; position: relative; }
.devices-chart__center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.devices-chart__num { font-family: var(--adm-mono); font-size: 1.25rem; font-weight: 800; color: var(--adm-text); line-height: 1.1; }
.devices-chart__lbl { font-size: 0.68rem; color: var(--adm-faint); text-transform: uppercase; letter-spacing: 0.05em; }

.devices-list { flex: 1; width: 100%; display: flex; flex-direction: column; gap: 0.6rem; }
.devices-list__row { display: flex; align-items: center; gap: 0.6rem; }
.devices-list__dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.devices-list__name { font-size: 0.82rem; color: var(--adm-mut); flex: 1; }
.devices-list__pct { font-family: var(--adm-mono); font-size: 0.75rem; color: var(--adm-faint); }
.devices-list__val { font-family: var(--adm-mono); font-size: 0.82rem; font-weight: 700; color: var(--adm-text); min-width: 3rem; text-align: right; }

/* Insights */
.insights-grid {
  padding: 1rem 1.25rem;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}
@media (max-width: 780px) { .insights-grid { grid-template-columns: 1fr; } }

.insight-card {
  border-radius: var(--adm-r-sm);
  padding: 0.85rem 1rem;
  border: 1px solid var(--adm-line);
  background: rgba(255,255,255,0.02);
}
.insight-card--high { border-color: rgba(248,113,113,0.3); background: rgba(248,113,113,0.05); }
.insight-card--med { border-color: rgba(251,191,36,0.28); background: rgba(251,191,36,0.04); }
.insight-card--ok { border-color: rgba(34,197,94,0.28); background: rgba(34,197,94,0.05); }
.insight-card--info { border-color: var(--adm-acc-line); background: var(--adm-acc-soft); }
.insight-card__title { font-size: 0.82rem; font-weight: 700; color: var(--adm-text); margin-bottom: 0.25rem; }
.insight-card__text { font-size: 0.78rem; color: var(--adm-dim); line-height: 1.45; }

/* Table */
.table-wrap { overflow-x: auto; }
.tbl { width: 100%; border-collapse: collapse; font-size: 0.8rem; white-space: nowrap; }
.tbl thead th {
  padding: 0.55rem 1rem;
  text-align: left;
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--adm-faint);
  background: rgba(0,0,0,0.2);
  border-bottom: 1px solid var(--adm-line);
}
.tbl tbody tr { border-bottom: 1px solid rgba(148,163,184,0.05); transition: background 0.1s; }
.tbl tbody tr:last-child { border-bottom: none; }
.tbl tbody tr:hover { background: rgba(148,163,184,0.045); }
.tbl td { padding: 0.6rem 1rem; color: var(--adm-dim); vertical-align: middle; }

.tbl__num { color: var(--adm-faint) !important; font-weight: 700; width: 2.5rem; }
.tbl__path { font-family: var(--adm-mono); font-size: 0.78rem; color: var(--adm-acc-text) !important; max-width: 320px; overflow: hidden; text-overflow: ellipsis; }
.tbl__views { font-family: var(--adm-mono); font-weight: 800; color: var(--adm-mut) !important; }
.tbl__dur { font-family: var(--adm-mono); color: var(--adm-dim) !important; }

.views-cell { display: flex; align-items: center; gap: 0.6rem; }
.views-bar { width: 72px; height: 5px; background: var(--adm-line); border-radius: 999px; overflow: hidden; }
.views-bar__fill { height: 100%; background: var(--adm-acc); border-radius: 999px; opacity: 0.8; }

.skel--totals { height: 96px; }
.skel--chart { height: 340px; }
.skel--bottom { height: 260px; }

.no-data { color: var(--adm-faint); font-size: 0.82rem; padding: 1rem 0; text-align: center; }
.no-data--pad { padding: 1.5rem; }
</style>
