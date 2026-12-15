<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { apiRequest } from '../services/apiBase'
import { setLocale } from '../i18n'
import { worldBannerUrl, worldIconUrl, isTechService } from '../data/worldVisuals'
import { usePageMeta } from '../composables/usePageMeta'

const { locale } = useI18n()
const isEn = computed(() => String(locale.value || '').startsWith('en'))

usePageMeta({
  title: isEn.value ? 'Server Status' : 'Статус серверов',
  description: isEn.value
    ? 'Live status, 30-day uptime, 24h online activity and incidents across all VoidRP Minecraft worlds.'
    : 'Мониторинг серверов VoidRP в реальном времени: статус миров, аптайм за 30 дней, онлайн за 24 часа и хроника инцидентов.',
  url: 'https://void-rp.ru/status',
  breadcrumbs: [
    { name: isEn.value ? 'Home' : 'Главная', url: '/' },
    { name: isEn.value ? 'Status' : 'Статус серверов' },
  ],
})

const loading = ref(true)
const error = ref(false)
const items = ref([])
const lastUpdated = ref(null)
const now = ref(Date.now())
const copiedSlug = ref('')
const hoverTip = ref(null) // { slug, idx }

let pollTimer = null
let clockTimer = null

async function load() {
  try {
    const srvs = await apiRequest('/servers', { serverScope: false, toast: false })
    const list = (Array.isArray(srvs) ? srvs : (srvs?.items || [])).filter((s) => !isTechService(s))
    const sorted = [...list].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))

    const results = await Promise.allSettled(
      sorted.map((s) => apiRequest(`/status/${encodeURIComponent(s.slug)}`, { serverScope: false, toast: false })),
    )

    const merged = []
    results.forEach((res, i) => {
      if (res.status === 'fulfilled' && res.value) {
        merged.push({ ...res.value, _meta: sorted[i] })
      }
    })
    items.value = merged
    lastUpdated.value = Date.now()
    error.value = false
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load()
  pollTimer = setInterval(load, 30000)
  clockTimer = setInterval(() => { now.value = Date.now() }, 1000)
})

onBeforeUnmount(() => {
  clearInterval(pollTimer)
  clearInterval(clockTimer)
})

const onlineCount = computed(() => items.value.filter((s) => s.online && !s.maintenance).length)
const maintCount = computed(() => items.value.filter((s) => s.maintenance).length)
const downCount = computed(() => items.value.filter((s) => !s.online && !s.maintenance).length)
const totalPlayers = computed(() => items.value.reduce((acc, s) => acc + (s.online && !s.maintenance ? Number(s.players || 0) : 0), 0))
const totalMax = computed(() => items.value.reduce((acc, s) => acc + Number(s.max_players || 0), 0))

const avgUptime30d = computed(() => {
  const vals = items.value.map((s) => s.uptime_30d).filter((v) => v != null)
  if (!vals.length) return null
  return vals.reduce((a, b) => a + b, 0) / vals.length
})

const overallState = computed(() => {
  if (!items.value.length) return 'loading'
  if (downCount.value === 0 && maintCount.value === 0) return 'all_ok'
  if (downCount.value > 0 && onlineCount.value === 0) return 'major_outage'
  if (downCount.value > 0) return 'partial_outage'
  return 'maintenance'
})

const overallTitle = computed(() => {
  const en = isEn.value
  return {
    loading: en ? 'Checking network health…' : 'Проверяем состояние сети…',
    all_ok: en ? 'All Systems Operational' : 'Все серверы работают стабильно',
    maintenance: en ? 'Scheduled Maintenance' : 'На части серверов идут техработы',
    partial_outage: en ? 'Partial System Disruption' : 'Частичные перебои на серверах',
    major_outage: en ? 'Major Service Outage' : 'Серьёзный сбой сети',
  }[overallState.value]
})

const overallSub = computed(() => {
  const en = isEn.value
  if (loading.value && !items.value.length) return ''
  const parts = []
  if (onlineCount.value) parts.push(en ? `${onlineCount.value} online` : `${onlineCount.value} онлайн`)
  if (maintCount.value) parts.push(en ? `${maintCount.value} maintenance` : `${maintCount.value} техработы`)
  if (downCount.value) parts.push(en ? `${downCount.value} offline` : `${downCount.value} офлайн`)
  return parts.join(' · ')
})

const updatedLabel = computed(() => {
  if (!lastUpdated.value) return ''
  const sec = Math.max(0, Math.round((now.value - lastUpdated.value) / 1000))
  if (isEn.value) return sec < 5 ? 'Updated just now' : `Updated ${sec}s ago`
  return sec < 5 ? 'Обновлено только что' : `Обновлено ${sec} сек назад`
})

const recentIncidents = computed(() => {
  const all = []
  for (const s of items.value) {
    for (const inc of (s.incidents || [])) {
      all.push({
        serverName: s.name,
        serverSlug: s.slug,
        accent: s.accent_color,
        ...inc,
      })
    }
  }
  return all.sort((a, b) => new Date(b.started_at) - new Date(a.started_at)).slice(0, 12)
})

function barKind(u) {
  if (u == null) return 'empty'
  if (u >= 99.5) return 'good'
  if (u >= 95) return 'partial'
  return 'bad'
}

function fmtPct(v) {
  if (v == null) return '—'
  return `${v >= 99.995 ? '100' : v.toFixed(v >= 99 ? 2 : 1)}%`
}

function fmtDay(raw) {
  if (!raw) return '—'
  const str = String(raw).slice(0, 10)
  const dt = new Date(`${str}T12:00:00`)
  if (Number.isNaN(dt.getTime())) return str
  return dt.toLocaleDateString(isEn.value ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short' })
}

function fmtDateTime(iso) {
  if (!iso) return '—'
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return String(iso)
  return dt.toLocaleString(isEn.value ? 'en-GB' : 'ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

function fmtDur(m) {
  if (m == null) return ''
  if (isEn.value) return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`
  return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${m % 60} мин`
}

function iconOf(s) {
  return s.icon_url || worldIconUrl(s._meta || s) || ''
}

function bannerOf(s) {
  return s.banner_url || worldBannerUrl(s._meta || s) || ''
}

function sparkPath(series) {
  if (!Array.isArray(series) || series.length < 2) return ''
  const vals = series.map((p) => (p.online == null ? 0 : Number(p.online)))
  const max = Math.max(1, ...vals)
  const w = 240
  const h = 34
  return vals
    .map((v, i) => {
      const x = (i / (vals.length - 1)) * w
      const y = h - 3 - (v / max) * (h - 6)
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

function tipAlign(idx) {
  if (idx <= 5) return 'is-left'
  if (idx >= 24) return 'is-right'
  return ''
}

async function copyAddress(s) {
  if (!s.address) return
  try {
    await navigator.clipboard.writeText(s.address)
    copiedSlug.value = s.slug
    setTimeout(() => { if (copiedSlug.value === s.slug) copiedSlug.value = '' }, 1600)
  } catch { /* ignore */ }
}

function toggleLang() {
  setLocale(isEn.value ? 'ru' : 'en')
}
</script>

<template>
  <div class="st-all">
    <div class="st-all__wrap">
      <!-- Topbar -->
      <header class="st-top">
        <RouterLink to="/" class="st-brand">
          <img src="/logo.jpg" alt="VoidRP" class="st-brand__logo" />
          <div>
            <div class="st-brand__name">VoidRP Status</div>
            <div class="st-brand__sub">{{ isEn ? 'Live infrastructure & game servers' : 'Мониторинг игровых миров в реальном времени' }}</div>
          </div>
        </RouterLink>

        <div class="st-top__actions">
          <button type="button" class="st-pill-btn" @click="toggleLang">{{ isEn ? 'RU' : 'EN' }}</button>
          <RouterLink to="/" class="st-pill-btn st-pill-btn--acc">
            ← {{ isEn ? 'Back to site' : 'На сайт' }}
          </RouterLink>
        </div>
      </header>

      <!-- Global Health Hero -->
      <section class="st-hero" :class="'is-' + overallState">
        <div class="st-hero__left">
          <span class="st-pulse" :class="'is-' + overallState" />
          <div>
            <h1 class="st-hero__title">{{ overallTitle }}</h1>
            <p class="st-hero__sub">{{ overallSub || updatedLabel }}</p>
          </div>
        </div>
        <div class="st-hero__right">
          <span class="st-live-pill">
            <i /> {{ updatedLabel || (isEn ? 'Live' : 'В эфире') }}
          </span>
        </div>
      </section>

      <!-- 4 KPI Strip -->
      <section v-if="items.length" class="st-kpis">
        <div class="st-kpi">
          <span class="st-kpi__label">{{ isEn ? 'Worlds online' : 'Миров онлайн' }}</span>
          <div class="st-kpi__val">
            <b>{{ onlineCount }}</b><span> / {{ items.length }}</span>
          </div>
        </div>
        <div class="st-kpi">
          <span class="st-kpi__label">{{ isEn ? 'Players right now' : 'Игроков сейчас' }}</span>
          <div class="st-kpi__val is-ok">
            <b>{{ totalPlayers }}</b><span> / {{ totalMax }}</span>
          </div>
        </div>
        <div class="st-kpi">
          <span class="st-kpi__label">{{ isEn ? '30d network uptime' : 'Аптайм сети (30д)' }}</span>
          <div class="st-kpi__val">
            <b>{{ fmtPct(avgUptime30d) }}</b>
          </div>
        </div>
        <div class="st-kpi">
          <span class="st-kpi__label">{{ isEn ? 'Incidents (30d)' : 'Инциденты (30д)' }}</span>
          <div class="st-kpi__val" :class="recentIncidents.length ? 'is-warn' : 'is-ok'">
            <b>{{ recentIncidents.length }}</b>
          </div>
        </div>
      </section>

      <!-- Loading / Error -->
      <div v-if="loading && !items.length" class="st-grid">
        <div v-for="i in 2" :key="i" class="st-skel" />
      </div>

      <div v-else-if="error && !items.length" class="st-empty">
        <b>{{ isEn ? 'Failed to load server statuses' : 'Не удалось загрузить статус серверов' }}</b>
        <button type="button" class="st-pill-btn st-pill-btn--acc" @click="load">{{ isEn ? 'Retry' : 'Повторить' }}</button>
      </div>

      <!-- Servers 2-col Bento Grid -->
      <section v-else class="st-grid">
        <article
          v-for="s in items"
          :key="s.slug"
          class="st-card"
          :style="s.accent_color ? { '--srv-acc': s.accent_color } : null"
        >
          <!-- Banner Header -->
          <div class="st-card__banner" :style="bannerOf(s) ? { backgroundImage: `url(${bannerOf(s)})` } : null">
            <div class="st-card__veil" />
            <div class="st-card__head">
              <div class="st-card__who">
                <img v-if="iconOf(s)" :src="iconOf(s)" :alt="s.name" class="st-card__icon" />
                <div v-else class="st-card__icon st-card__icon--ph">{{ (s.name || '?')[0] }}</div>

                <div class="st-card__titles">
                  <div class="st-card__name-row">
                    <h2 class="st-card__name">{{ s.name }}</h2>
                    <span v-if="s.mc_version" class="st-ver">MC {{ s.mc_version }}</span>
                  </div>
                  <div class="st-card__meta-row">
                    <button v-if="s.address" type="button" class="st-ip" @click="copyAddress(s)">
                      {{ copiedSlug === s.slug ? (isEn ? 'Copied ✓' : 'Скопировано ✓') : s.address }}
                    </button>
                    <span v-if="s.tps != null && s.online && !s.maintenance" class="st-tps" :class="s.tps >= 19 ? 'is-ok' : s.tps >= 16 ? 'is-warn' : 'is-bad'">
                      TPS {{ s.tps }}
                    </span>
                  </div>
                </div>
              </div>

              <div class="st-card__status">
                <span class="st-badge" :class="s.maintenance ? 'is-maint' : s.online ? 'is-up' : 'is-down'">
                  <i class="st-badge__dot" />
                  {{ s.maintenance ? (isEn ? 'Maintenance' : 'Техработы') : s.online ? (isEn ? 'Online' : 'Онлайн') : (isEn ? 'Offline' : 'Офлайн') }}
                </span>
                <div v-if="s.online && !s.maintenance" class="st-players">
                  <b>{{ s.players ?? 0 }}</b> / {{ s.max_players ?? 100 }}
                </div>
              </div>
            </div>
          </div>

          <div class="st-card__body">
            <!-- 30d Uptime Bars -->
            <div class="st-bars-wrap">
              <div class="st-bars">
                <div
                  v-for="(bar, idx) in (s.bars_30d || [])"
                  :key="bar.day || bar.date || idx"
                  class="st-bar"
                  :class="'is-' + barKind(bar.uptime)"
                  @mouseenter="hoverTip = { slug: s.slug, idx }"
                  @mouseleave="hoverTip = null"
                >
                  <div
                    v-if="hoverTip && hoverTip.slug === s.slug && hoverTip.idx === idx"
                    class="st-tip"
                    :class="tipAlign(idx)"
                  >
                    <b>{{ fmtDay(bar.day || bar.date) }}</b>
                    <span>{{ bar.uptime == null ? (isEn ? 'No data' : 'Нет данных') : `${fmtPct(bar.uptime)} uptime` }}</span>
                  </div>
                </div>
              </div>
              <div class="st-bars__foot">
                <span>{{ isEn ? '30 days ago' : '30 дней назад' }}</span>
                <span class="st-bars__mid">{{ isEn ? 'Uptime:' : 'Аптайм:' }} <b>{{ fmtPct(s.uptime_30d) }}</b></span>
                <span>{{ isEn ? 'Today' : 'Сегодня' }}</span>
              </div>
            </div>

            <!-- Mini 24h Sparkline -->
            <div v-if="s.series_24h?.length > 1" class="st-spark">
              <div class="st-spark__meta">
                <span>{{ isEn ? '24h online activity' : 'Активность за 24ч' }}</span>
                <span v-if="s.peak_24h != null">{{ isEn ? 'Peak' : 'Пик' }}: <b>{{ s.peak_24h }}</b></span>
              </div>
              <svg viewBox="0 0 240 34" preserveAspectRatio="none" class="st-spark__svg">
                <path :d="sparkPath(s.series_24h)" fill="none" stroke="var(--srv-acc, #7c3aed)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </div>

            <!-- Card Footer -->
            <div class="st-card__foot">
              <div class="st-uptimes">
                <span>24ч: <b>{{ fmtPct(s.uptime_24h) }}</b></span>
                <span>7д: <b>{{ fmtPct(s.uptime_7d) }}</b></span>
              </div>
              <RouterLink :to="`/status/${s.slug}`" class="st-more">
                {{ isEn ? 'Details & 24h chart' : 'График 24ч и инциденты' }} →
              </RouterLink>
            </div>
          </div>
        </article>
      </section>

      <!-- Recent Incidents -->
      <section v-if="items.length" class="st-incidents">
        <h2 class="st-sec-title">{{ isEn ? 'Past Incidents (30 days)' : 'Хроника инцидентов за 30 дней' }}</h2>
        <div v-if="!recentIncidents.length" class="st-calm">
          <span class="st-calm__ok">✓</span>
          <span>{{ isEn ? 'No incidents reported in the past 30 days.' : 'За последние 30 дней сбоев и просадок не зафиксировано.' }}</span>
        </div>
        <div v-else class="st-inc-list">
          <RouterLink v-for="(inc, idx) in recentIncidents" :key="idx" :to="`/status/${inc.serverSlug}`" class="st-inc">
            <span class="st-inc__dot" :class="inc.kind === 'down' ? 'is-down' : 'is-lag'" />
            <div class="st-inc__body">
              <div class="st-inc__top">
                <b>{{ inc.serverName }}</b>
                <span class="st-inc__kind">{{ inc.kind === 'down' ? (isEn ? 'Downtime' : 'Сервер был недоступен') : (isEn ? 'Performance drop' : 'Просадка TPS') }}</span>
              </div>
              <div class="st-inc__meta">
                {{ fmtDateTime(inc.started_at) }}
                <template v-if="inc.ended_at"> · {{ isEn ? 'Duration' : 'Длительность' }}: {{ fmtDur(inc.minutes) }}</template>
                <template v-else> · <span class="is-live">{{ isEn ? 'Ongoing' : 'Идёт сейчас' }}</span></template>
              </div>
            </div>
            <span class="st-more">→</span>
          </RouterLink>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.st-all {
  min-height: 100vh;
  background:
    radial-gradient(1200px 480px at 50% -10%, rgba(124, 58, 237, 0.2), transparent 64%),
    radial-gradient(760px 420px at 95% 20%, rgba(16, 185, 129, 0.1), transparent 62%),
    #040509;
  color: #f8fafc;
  font-family: var(--font-sans);
  padding: 1.5rem 1.25rem 4rem;
}

.st-all__wrap {
  max-width: 1240px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.st-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.st-brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  text-decoration: none;
  color: inherit;
}
.st-brand__logo {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 12px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.15);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}
.st-brand__name { font-family: var(--font-display); font-size: 1.05rem; font-weight: 800; letter-spacing: -0.02em; }
.st-brand__sub { font-size: 0.76rem; color: #8896b3; }
.st-top__actions { display: flex; align-items: center; gap: 0.5rem; }

.st-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.95rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: #e2e8f0;
  font-size: 0.8rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.15s, border-color 0.15s;
}
.st-pill-btn:hover { background: rgba(255, 255, 255, 0.11); border-color: rgba(255, 255, 255, 0.24); }
.st-pill-btn--acc {
  background: rgba(124, 58, 237, 0.18);
  border-color: rgba(124, 58, 237, 0.45);
  color: #fff;
}

/* Global Health Hero */
.st-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1.35rem 1.55rem;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: linear-gradient(180deg, rgba(28, 33, 52, 0.88), rgba(15, 18, 31, 0.95));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 18px 46px rgba(0, 0, 0, 0.45);
}
.st-hero.is-all_ok {
  border-color: rgba(52, 211, 153, 0.38);
  background: radial-gradient(480px 150px at 0% 0%, rgba(52, 211, 153, 0.2), transparent 72%), linear-gradient(180deg, rgba(26, 32, 50, 0.9), rgba(14, 17, 29, 0.96));
}
.st-hero.is-maintenance, .st-hero.is-partial_outage {
  border-color: rgba(251, 191, 36, 0.4);
  background: radial-gradient(480px 150px at 0% 0%, rgba(251, 191, 36, 0.18), transparent 72%), linear-gradient(180deg, rgba(26, 32, 50, 0.9), rgba(14, 17, 29, 0.96));
}
.st-hero.is-major_outage {
  border-color: rgba(248, 113, 113, 0.42);
  background: radial-gradient(480px 150px at 0% 0%, rgba(248, 113, 113, 0.2), transparent 72%), linear-gradient(180deg, rgba(26, 32, 50, 0.9), rgba(14, 17, 29, 0.96));
}

.st-hero__left { display: flex; align-items: center; gap: 1rem; }
.st-pulse {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  flex-shrink: 0;
  background: #64748b;
}
.st-pulse.is-all_ok { background: #34d399; box-shadow: 0 0 0 6px rgba(52, 211, 153, 0.2), 0 0 20px rgba(52, 211, 153, 0.75); }
.st-pulse.is-maintenance, .st-pulse.is-partial_outage { background: #fbbf24; box-shadow: 0 0 0 6px rgba(251, 191, 36, 0.2); }
.st-pulse.is-major_outage { background: #f87171; box-shadow: 0 0 0 6px rgba(248, 113, 113, 0.24); }

.st-hero__title { margin: 0; font-family: var(--font-display); font-size: 1.3rem; font-weight: 800; letter-spacing: -0.025em; }
.st-hero__sub { margin: 0.22rem 0 0; font-size: 0.85rem; color: #94a3b8; }

.st-live-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.36rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(255, 255, 255, 0.05);
  font-size: 0.75rem;
  font-weight: 600;
  color: #cbd5e1;
}
.st-live-pill i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px #34d399;
}

/* 4 KPI Strip */
.st-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.85rem;
}
@media (max-width: 820px) { .st-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

.st-kpi {
  padding: 1rem 1.2rem;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: linear-gradient(180deg, rgba(26, 31, 49, 0.82), rgba(14, 17, 29, 0.92));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.09);
}
.st-kpi__label {
  display: block;
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  color: #8896b3;
  margin-bottom: 0.38rem;
}
.st-kpi__val {
  font-family: var(--font-mono);
  font-size: 1.48rem;
  font-weight: 800;
  color: #f8fafc;
  line-height: 1.1;
}
.st-kpi__val span { font-size: 0.88rem; color: #64748b; font-weight: 600; }
.st-kpi__val.is-ok b { color: #34d399; }
.st-kpi__val.is-warn b { color: #fbbf24; }

/* Servers 2-col Bento Grid */
.st-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.1rem;
}
@media (max-width: 900px) { .st-grid { grid-template-columns: 1fr; } }

.st-card {
  --srv-acc: #7c3aed;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: linear-gradient(180deg, rgba(24, 29, 46, 0.86), rgba(13, 16, 28, 0.95));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 16px 40px rgba(0, 0, 0, 0.42);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: border-color 0.2s, transform 0.2s;
}
.st-card:hover {
  border-color: color-mix(in srgb, var(--srv-acc) 55%, rgba(255, 255, 255, 0.16));
  transform: translateY(-2px);
}

.st-card__banner {
  position: relative;
  padding: 1.25rem 1.35rem 1.1rem;
  background-size: cover;
  background-position: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.st-card__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(10, 13, 24, 0.62) 0%, rgba(14, 17, 29, 0.92) 100%);
  pointer-events: none;
}

.st-card__head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}
.st-card__who { display: flex; align-items: center; gap: 0.85rem; min-width: 0; }
.st-card__icon {
  width: 2.9rem;
  height: 2.9rem;
  border-radius: 13px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.5);
  flex-shrink: 0;
}
.st-card__icon--ph {
  display: grid;
  place-items: center;
  font-weight: 900;
  background: var(--srv-acc);
  color: #fff;
}
.st-card__titles { min-width: 0; }
.st-card__name-row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.st-card__name { margin: 0; font-family: var(--font-display); font-size: 1.02rem; font-weight: 800; letter-spacing: -0.015em; }
.st-ver {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  color: #e2e8f0;
}
.st-card__meta-row { display: flex; align-items: center; gap: 0.55rem; margin-top: 0.3rem; flex-wrap: wrap; }
.st-ip {
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(9, 11, 20, 0.65);
  border-radius: 7px;
  padding: 0.16rem 0.52rem;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: #cbd5e1;
  cursor: pointer;
}
.st-ip:hover { color: #fff; border-color: var(--srv-acc); }
.st-tps { font-family: var(--font-mono); font-size: 0.72rem; font-weight: 700; }
.st-tps.is-ok { color: #34d399; }
.st-tps.is-warn { color: #fbbf24; }
.st-tps.is-bad { color: #f87171; }

.st-card__status { display: flex; flex-direction: column; align-items: flex-end; gap: 0.3rem; margin-left: auto; }
.st-players { font-family: var(--font-mono); font-size: 0.78rem; color: #94a3b8; }
.st-players b { color: #fff; font-size: 0.92rem; }

.st-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.28rem 0.72rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
  border: 1px solid transparent;
  backdrop-filter: blur(8px);
}
.st-badge__dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.st-badge.is-up { background: rgba(52, 211, 153, 0.16); border-color: rgba(52, 211, 153, 0.4); color: #6ee7b7; }
.st-badge.is-maint { background: rgba(251, 191, 36, 0.16); border-color: rgba(251, 191, 36, 0.4); color: #fcd34d; }
.st-badge.is-down { background: rgba(248, 113, 113, 0.16); border-color: rgba(248, 113, 113, 0.4); color: #fca5a5; }

.st-card__body {
  padding: 1.15rem 1.35rem 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  flex: 1;
}

/* 30d Uptime Bars */
.st-bars-wrap { display: flex; flex-direction: column; gap: 0.38rem; position: relative; z-index: 5; }
.st-bars { display: grid; grid-template-columns: repeat(30, minmax(0, 1fr)); gap: 3px; height: 32px; }
.st-bar {
  position: relative;
  cursor: pointer;
}
.st-bar::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 4px;
  background: rgba(148, 163, 184, 0.16);
  transition: transform 0.12s, filter 0.12s;
}
.st-bar:hover::after { transform: scaleY(1.14); filter: brightness(1.18); }
.st-bar.is-good::after { background: #10b981; }
.st-bar.is-partial::after { background: #f59e0b; }
.st-bar.is-bad::after { background: #ef4444; }
.st-bar.is-empty::after { background: rgba(148, 163, 184, 0.15); }

.st-tip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  padding: 0.36rem 0.62rem;
  border-radius: 9px;
  background: #0d1322;
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.7);
  white-space: nowrap;
  display: flex;
  flex-direction: column;
  font-size: 0.72rem;
  pointer-events: none;
}
.st-tip.is-left { left: 0; transform: none; }
.st-tip.is-right { left: auto; right: 0; transform: none; }
.st-tip b { color: #fff; }
.st-tip span { color: #94a3b8; }

.st-bars__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.71rem;
  color: #64748b;
}
.st-bars__mid b { color: #e2e8f0; }

/* Sparkline */
.st-spark {
  padding: 0.65rem 0.85rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.st-spark__meta {
  display: flex;
  justify-content: space-between;
  font-size: 0.7rem;
  color: #8896b3;
  margin-bottom: 0.35rem;
}
.st-spark__meta b { color: #e2e8f0; font-family: var(--font-mono); }
.st-spark__svg { width: 100%; height: 34px; display: block; }

.st-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.7rem;
  margin-top: auto;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.st-uptimes { display: flex; align-items: center; gap: 0.9rem; font-size: 0.76rem; color: #8896b3; font-family: var(--font-mono); }
.st-uptimes b { color: #f1f5f9; }

.st-more {
  font-size: 0.78rem;
  font-weight: 700;
  color: #c4b5fd;
  text-decoration: none;
}
.st-more:hover { color: #fff; text-decoration: underline; }

/* Incidents */
.st-incidents { display: flex; flex-direction: column; gap: 0.75rem; margin-top: 0.4rem; }
.st-sec-title { margin: 0; font-family: var(--font-display); font-size: 0.98rem; font-weight: 800; color: #f1f5f9; letter-spacing: -0.015em; }
.st-calm {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 1.25rem;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.85rem;
  color: #94a3b8;
}
.st-calm__ok {
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(52, 211, 153, 0.16);
  color: #34d399;
  font-weight: 900;
}
.st-inc-list { display: flex; flex-direction: column; gap: 0.55rem; }
.st-inc {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.9rem 1.15rem;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: linear-gradient(180deg, rgba(24, 29, 46, 0.82), rgba(14, 17, 29, 0.92));
  text-decoration: none;
  color: inherit;
  transition: border-color 0.15s;
}
.st-inc:hover { border-color: rgba(167, 139, 250, 0.4); }
.st-inc__dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.st-inc__dot.is-down { background: #ef4444; box-shadow: 0 0 8px rgba(239, 68, 68, 0.6); }
.st-inc__dot.is-lag { background: #f59e0b; box-shadow: 0 0 8px rgba(245, 158, 11, 0.6); }
.st-inc__body { flex: 1; min-width: 0; }
.st-inc__top { display: flex; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; font-size: 0.86rem; }
.st-inc__kind { color: #cbd5e1; font-size: 0.8rem; }
.st-inc__meta { font-size: 0.74rem; color: #64748b; margin-top: 0.15rem; }
.st-inc__meta .is-live { color: #f87171; font-weight: 700; }

.st-skel {
  height: 240px;
  border-radius: 20px;
  background: linear-gradient(100deg, rgba(148,163,184,0.06) 40%, rgba(148,163,184,0.14) 50%, rgba(148,163,184,0.06) 60%);
  background-size: 200% 100%;
  animation: st-shimmer 1.4s infinite;
}
@keyframes st-shimmer { from { background-position: 130% 0; } to { background-position: -30% 0; } }

.st-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  padding: 2.5rem 1rem;
  border-radius: 18px;
  border: 1px dashed rgba(255, 255, 255, 0.14);
  text-align: center;
}

@media (max-width: 600px) {
  .st-all { padding: 1rem 0.85rem 3rem; }
  .st-hero { padding: 1.05rem 1.1rem; }
  .st-hero__title { font-size: 1.15rem; }
  .st-card__banner { padding: 1rem; }
  .st-card__body { padding: 0.95rem 1rem 1rem; }
  .st-card__status { flex-direction: row; width: 100%; justify-content: space-between; align-items: center; margin-left: 0; }
  .st-bars { gap: 2px; height: 26px; }
}
</style>
