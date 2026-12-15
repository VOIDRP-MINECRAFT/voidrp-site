<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { apiRequest } from '../services/apiBase'
import { setLocale } from '../i18n'
import { worldIconUrl } from '../data/worldVisuals'

const { locale } = useI18n()
const isEn = computed(() => String(locale.value || '').startsWith('en'))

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
    const list = Array.isArray(srvs) ? srvs : (srvs?.items || [])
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
    loading: en ? 'Checking systems…' : 'Проверяем состояние серверов…',
    all_ok: en ? 'All Systems Operational' : 'Все серверы работают стабильно',
    maintenance: en ? 'Scheduled Maintenance' : 'На части серверов идут техработы',
    partial_outage: en ? 'Partial System Disruption' : 'Частичные перебои на серверах',
    major_outage: en ? 'Major Service Outage' : 'Серьёзный сбой сети',
  }[overallState.value]
})

const overallSub = computed(() => {
  const en = isEn.value
  if (loading.value && !items.value.length) return ''
  if (overallState.value === 'all_ok') {
    return en
      ? `${onlineCount.value} of ${items.value.length} game worlds online · ${totalPlayers.value} players playing now`
      : `${onlineCount.value} из ${items.value.length} игровых миров онлайн · сейчас играют ${totalPlayers.value} чел.`
  }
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

function fmtDay(d) {
  return new Date(`${d}T12:00:00`).toLocaleDateString(isEn.value ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short' })
}

function fmtDateTime(iso) {
  return new Date(iso).toLocaleString(isEn.value ? 'en-GB' : 'ru-RU', {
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
            <div class="st-brand__sub">{{ isEn ? 'Real-time network health' : 'Мониторинг серверов в реальном времени' }}</div>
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
          <div v-if="items.length" class="st-hero__online">
            <span class="st-hero__online-num">{{ totalPlayers }}</span>
            <span class="st-hero__online-max">/ {{ totalMax }} {{ isEn ? 'players' : 'игроков' }}</span>
          </div>
          <div v-if="updatedLabel" class="st-hero__time">{{ updatedLabel }}</div>
        </div>
      </section>

      <!-- Error / Loading -->
      <div v-if="loading && !items.length" class="st-skels">
        <div v-for="i in 3" :key="i" class="st-skel" />
      </div>

      <div v-else-if="error && !items.length" class="st-empty">
        <b>{{ isEn ? 'Failed to load server statuses' : 'Не удалось загрузить статус серверов' }}</b>
        <button type="button" class="st-pill-btn st-pill-btn--acc" @click="load">{{ isEn ? 'Retry' : 'Повторить' }}</button>
      </div>

      <!-- Servers Grid -->
      <section v-else class="st-list">
        <article
          v-for="s in items"
          :key="s.slug"
          class="st-card"
          :style="s.accent_color ? { '--srv-acc': s.accent_color } : null"
        >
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
                    <span>{{ copiedSlug === s.slug ? (isEn ? 'Copied ✓' : 'Скопировано ✓') : s.address }}</span>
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
                {{ s.maintenance ? (isEn ? 'Maintenance' : 'Техработы') : s.online ? (isEn ? 'Operational' : 'Онлайн') : (isEn ? 'Offline' : 'Офлайн') }}
              </span>
              <div v-if="s.online && !s.maintenance" class="st-players">
                <b>{{ s.players ?? 0 }}</b> / {{ s.max_players ?? 100 }}
              </div>
            </div>
          </div>

          <!-- 30d Uptime Bars -->
          <div class="st-bars-wrap">
            <div class="st-bars">
              <div
                v-for="(bar, idx) in (s.bars_30d || [])"
                :key="bar.date || idx"
                class="st-bar"
                :class="'is-' + barKind(bar.uptime)"
                @mouseenter="hoverTip = { slug: s.slug, idx }"
                @mouseleave="hoverTip = null"
              >
                <div v-if="hoverTip && hoverTip.slug === s.slug && hoverTip.idx === idx" class="st-tip">
                  <b>{{ fmtDay(bar.date) }}</b>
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

          <!-- Card Footer -->
          <div class="st-card__foot">
            <div class="st-uptimes">
              <span>24ч: <b>{{ fmtPct(s.uptime_24h) }}</b></span>
              <span>7д: <b>{{ fmtPct(s.uptime_7d) }}</b></span>
              <span v-if="s.peak_24h != null">{{ isEn ? 'Peak 24h' : 'Пик 24ч' }}: <b>{{ s.peak_24h }}</b></span>
            </div>
            <RouterLink :to="`/status/${s.slug}`" class="st-more">
              {{ isEn ? 'Details & 24h chart' : 'График 24ч и инциденты' }} →
            </RouterLink>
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
          <div v-for="(inc, idx) in recentIncidents" :key="idx" class="st-inc">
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
            <RouterLink :to="`/status/${inc.serverSlug}`" class="st-more">→</RouterLink>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.st-all {
  min-height: 100vh;
  background:
    radial-gradient(960px 440px at 50% -10%, rgba(124, 58, 237, 0.16), transparent 64%),
    radial-gradient(700px 400px at 90% 25%, rgba(16, 185, 129, 0.08), transparent 62%),
    #05070e;
  color: #f1f5f9;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
  padding: 1.5rem 1rem 4rem;
}

.st-all__wrap {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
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
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 11px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.st-brand__name { font-size: 1.05rem; font-weight: 850; letter-spacing: -0.02em; }
.st-brand__sub { font-size: 0.75rem; color: #8896b3; }
.st-top__actions { display: flex; align-items: center; gap: 0.5rem; }

.st-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.48rem 0.9rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: #e2e8f0;
  font-size: 0.8rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.15s, border-color 0.15s;
}
.st-pill-btn:hover { background: rgba(255, 255, 255, 0.1); border-color: rgba(255, 255, 255, 0.22); }
.st-pill-btn--acc {
  background: rgba(124, 58, 237, 0.16);
  border-color: rgba(124, 58, 237, 0.42);
  color: #fff;
}

/* Global Health Hero */
.st-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1.35rem 1.5rem;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: linear-gradient(180deg, rgba(24, 29, 46, 0.86), rgba(13, 16, 28, 0.94));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 16px 40px rgba(0, 0, 0, 0.4);
}
.st-hero.is-all_ok {
  border-color: rgba(52, 211, 153, 0.35);
  background: radial-gradient(420px 140px at 0% 0%, rgba(52, 211, 153, 0.18), transparent 72%), linear-gradient(180deg, rgba(22, 28, 44, 0.88), rgba(13, 16, 28, 0.95));
}
.st-hero.is-maintenance, .st-hero.is-partial_outage {
  border-color: rgba(251, 191, 36, 0.38);
  background: radial-gradient(420px 140px at 0% 0%, rgba(251, 191, 36, 0.16), transparent 72%), linear-gradient(180deg, rgba(22, 28, 44, 0.88), rgba(13, 16, 28, 0.95));
}
.st-hero.is-major_outage {
  border-color: rgba(248, 113, 113, 0.4);
  background: radial-gradient(420px 140px at 0% 0%, rgba(248, 113, 113, 0.18), transparent 72%), linear-gradient(180deg, rgba(22, 28, 44, 0.88), rgba(13, 16, 28, 0.95));
}

.st-hero__left { display: flex; align-items: center; gap: 0.95rem; }
.st-pulse {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  flex-shrink: 0;
  background: #64748b;
}
.st-pulse.is-all_ok { background: #34d399; box-shadow: 0 0 0 5px rgba(52, 211, 153, 0.2), 0 0 18px rgba(52, 211, 153, 0.7); }
.st-pulse.is-maintenance, .st-pulse.is-partial_outage { background: #fbbf24; box-shadow: 0 0 0 5px rgba(251, 191, 36, 0.2); }
.st-pulse.is-major_outage { background: #f87171; box-shadow: 0 0 0 5px rgba(248, 113, 113, 0.22); }

.st-hero__title { margin: 0; font-size: 1.32rem; font-weight: 850; letter-spacing: -0.02em; }
.st-hero__sub { margin: 0.22rem 0 0; font-size: 0.83rem; color: #94a3b8; }

.st-hero__right { text-align: right; }
.st-hero__online { font-family: ui-monospace, monospace; font-size: 1.05rem; }
.st-hero__online-num { font-size: 1.35rem; font-weight: 800; color: #34d399; }
.st-hero__online-max { font-size: 0.8rem; color: #8896b3; margin-left: 0.25rem; }
.st-hero__time { font-size: 0.72rem; color: #64748b; margin-top: 0.2rem; }

/* Servers list */
.st-list { display: flex; flex-direction: column; gap: 1rem; }
.st-card {
  --srv-acc: #7c3aed;
  padding: 1.2rem 1.35rem;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: linear-gradient(180deg, rgba(24, 29, 46, 0.82), rgba(13, 16, 28, 0.92));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.09), 0 12px 32px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.st-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}
.st-card__who { display: flex; align-items: center; gap: 0.8rem; min-width: 0; }
.st-card__icon {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 12px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.12);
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
.st-card__name { margin: 0; font-size: 1.04rem; font-weight: 800; }
.st-ver {
  font-family: ui-monospace, monospace;
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.12rem 0.48rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  color: #cbd5e1;
}
.st-card__meta-row { display: flex; align-items: center; gap: 0.6rem; margin-top: 0.25rem; flex-wrap: wrap; }
.st-ip {
  border: none;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 6px;
  padding: 0.15rem 0.48rem;
  font-family: ui-monospace, monospace;
  font-size: 0.72rem;
  color: #94a3b8;
  cursor: pointer;
}
.st-ip:hover { color: #fff; background: rgba(255, 255, 255, 0.1); }
.st-tps { font-family: ui-monospace, monospace; font-size: 0.72rem; font-weight: 700; }
.st-tps.is-ok { color: #34d399; }
.st-tps.is-warn { color: #fbbf24; }
.st-tps.is-bad { color: #f87171; }

.st-card__status { display: flex; align-items: center; gap: 0.75rem; margin-left: auto; }
.st-players { font-family: ui-monospace, monospace; font-size: 0.82rem; color: #94a3b8; }
.st-players b { color: #f8fafc; font-size: 0.95rem; }

.st-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.26rem 0.7rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
  border: 1px solid transparent;
}
.st-badge__dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.st-badge.is-up { background: rgba(52, 211, 153, 0.12); border-color: rgba(52, 211, 153, 0.34); color: #6ee7b7; }
.st-badge.is-maint { background: rgba(251, 191, 36, 0.12); border-color: rgba(251, 191, 36, 0.34); color: #fcd34d; }
.st-badge.is-down { background: rgba(248, 113, 113, 0.12); border-color: rgba(248, 113, 113, 0.34); color: #fca5a5; }

/* 30d Uptime Bars */
.st-bars-wrap { display: flex; flex-direction: column; gap: 0.35rem; }
.st-bars { display: grid; grid-template-columns: repeat(30, minmax(0, 1fr)); gap: 3px; height: 30px; }
.st-bar {
  position: relative;
  border-radius: 3px;
  background: rgba(148, 163, 184, 0.16);
  transition: transform 0.12s, filter 0.12s;
  cursor: pointer;
}
.st-bar:hover { transform: scaleY(1.12); filter: brightness(1.18); }
.st-bar.is-good { background: #10b981; }
.st-bar.is-partial { background: #f59e0b; }
.st-bar.is-bad { background: #ef4444; }
.st-bar.is-empty { background: rgba(148, 163, 184, 0.14); }

.st-tip {
  position: absolute;
  bottom: calc(100% + 7px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  padding: 0.32rem 0.55rem;
  border-radius: 8px;
  background: #0d1322;
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.6);
  white-space: nowrap;
  display: flex;
  flex-direction: column;
  font-size: 0.7rem;
  pointer-events: none;
}
.st-tip b { color: #fff; }
.st-tip span { color: #94a3b8; }

.st-bars__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.7rem;
  color: #64748b;
}
.st-bars__mid b { color: #cbd5e1; }

.st-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.65rem;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
}
.st-uptimes { display: flex; align-items: center; gap: 0.9rem; font-size: 0.76rem; color: #8896b3; font-family: ui-monospace, monospace; }
.st-uptimes b { color: #e2e8f0; }

.st-more {
  font-size: 0.78rem;
  font-weight: 700;
  color: #a78bfa;
  text-decoration: none;
}
.st-more:hover { color: #c4b5fd; text-decoration: underline; }

/* Incidents */
.st-incidents { display: flex; flex-direction: column; gap: 0.75rem; margin-top: 0.4rem; }
.st-sec-title { margin: 0; font-size: 1rem; font-weight: 800; color: #e2e8f0; }
.st-calm {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 1.2rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.84rem;
  color: #94a3b8;
}
.st-calm__ok {
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(52, 211, 153, 0.14);
  color: #34d399;
  font-weight: 900;
}
.st-inc-list { display: flex; flex-direction: column; gap: 0.5rem; }
.st-inc {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.8rem 1rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(20, 24, 39, 0.85);
}
.st-inc__dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.st-inc__dot.is-down { background: #ef4444; }
.st-inc__dot.is-lag { background: #f59e0b; }
.st-inc__body { flex: 1; min-width: 0; }
.st-inc__top { display: flex; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; font-size: 0.84rem; }
.st-inc__kind { color: #cbd5e1; font-size: 0.8rem; }
.st-inc__meta { font-size: 0.74rem; color: #64748b; margin-top: 0.15rem; }
.st-inc__meta .is-live { color: #f87171; font-weight: 700; }

.st-skels { display: flex; flex-direction: column; gap: 0.85rem; }
.st-skel {
  height: 138px;
  border-radius: 18px;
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
  .st-hero { padding: 1.05rem 1.1rem; }
  .st-hero__title { font-size: 1.12rem; }
  .st-hero__right { width: 100%; display: flex; align-items: center; justify-content: space-between; text-align: left; }
  .st-card { padding: 1rem; }
  .st-card__status { width: 100%; justify-content: space-between; margin-left: 0; }
  .st-bars { gap: 2px; height: 24px; }
}
</style>
