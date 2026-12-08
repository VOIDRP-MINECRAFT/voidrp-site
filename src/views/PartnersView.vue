<script setup>
// «Партнёрам»: зачем подключать свой сервер к VoidRP, как это сделать, кто уже подключён
// (с живым статусом), наши плагины с последними версиями и лента сборок.
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { apiRequest } from '../services/apiBase'
import { serverState, fetchServers } from '../stores/serverStore'
import { siteConfig } from '../config.site'

const { t, tm, rt, locale } = useI18n()
const releases = ref([])
const statuses = ref({})
const openLog = ref(null)

const API = (import.meta.env.VITE_API_BASE_URL || 'https://api.void-rp.ru/api/v1').replace(/\/$/, '')
const rssUrl = `${API.startsWith('http') ? API : 'https://api.void-rp.ru/api/v1'}/integration/releases.rss`

const partners = computed(() => serverState.list.filter((s) => s.is_external))
// Lucide-style strokes: players, key, panel, chart, shield, refresh.
const ICONS = [
  'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  'M15.5 7.5 19 4m2-2-9.6 9.6M7.5 21a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11',
  'M3 4h18v12H3zM8 20h8M12 16v4',
  'M3 3v18h18M7 14l4-4 3 3 5-6',
  'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10',
  'M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5',
]

const plugins = computed(() => {
  const seen = new Map()
  for (const r of releases.value) if (!seen.has(r.plugin)) seen.set(r.plugin, r)
  return [...seen.values()]
})

onMounted(async () => {
  try {
    const d = await apiRequest('/integration/releases', { serverScope: false, toast: false })
    releases.value = d.releases || []
  } catch { releases.value = [] }
  await fetchServers()
  for (const s of partners.value) {
    apiRequest(`/status/${s.slug}`, { serverScope: false, toast: false })
      .then((d) => { statuses.value = { ...statuses.value, [s.slug]: d } })
      .catch(() => {})
  }
})

const fmtDate = (iso) => new Date(iso).toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
const pct = (v) => (v == null ? '—' : `${v >= 99.995 ? '100' : v.toFixed(1)}%`)
const barKind = (u) => (u == null ? 'empty' : u >= 99.5 ? 'good' : u >= 95 ? 'partial' : 'bad')
</script>

<template>
  <section class="pt">
    <div class="container-shell">
      <header class="pt-hero">
        <div class="pt-kicker">{{ t('partners.kicker') }}</div>
        <h1 class="pt-title">{{ t('partners.title') }}</h1>
        <p class="pt-sub">{{ t('partners.subtitle') }}</p>
        <div class="pt-cta">
          <a :href="siteConfig.telegramUrl" target="_blank" rel="noreferrer" class="pt-btn pt-btn--primary">{{ t('partners.cta') }} · Telegram</a>
          <a :href="siteConfig.discordUrl" target="_blank" rel="noreferrer" class="pt-btn">Discord</a>
        </div>
        <p class="pt-hint">{{ t('partners.ctaHint') }}</p>
      </header>

      <h2 class="pt-h2">{{ t('partners.whyTitle') }}</h2>
      <div class="pt-why">
        <article v-for="(w, i) in tm('partners.why')" :key="i" class="pt-card">
          <div class="pt-card__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="ICONS[i]" /></svg></div>
          <h3>{{ rt(w[0]) }}</h3>
          <p>{{ rt(w[1]) }}</p>
        </article>
      </div>

      <h2 class="pt-h2">{{ t('partners.howTitle') }}</h2>
      <ol class="pt-how">
        <li v-for="(h, i) in tm('partners.how')" :key="i" class="pt-step">
          <span class="pt-step__n">{{ i + 1 }}</span>
          <div><h3>{{ rt(h[0]) }}</h3><p>{{ rt(h[1]) }}</p></div>
        </li>
      </ol>
      <div class="pt-term" aria-hidden="true">
        <div class="pt-term__bar"><i /><i /><i /></div>
        <pre><span class="pt-dim">$</span> curl -fsSL https://api.void-rp.ru/api/v1/i/<span class="pt-acc">••••</span> | bash
<span class="pt-ok">✔</span> Java 21
<span class="pt-ok">✔</span> связь с https://api.void-rp.ru/api/v1 есть
<span class="pt-ok">✔</span> VoidRpAuth: VoidRpAuth-1.4.0.jar
<span class="pt-ok">✔</span> VoidRpPerms: VoidRpPerms-0.7.0.jar
<span class="pt-ok">✔</span> конфиг plugins/VoidRpPerms/config.yml (с секретом сервера)

Готово. Перезапустите сервер — меньше чем через минуту в «Интеграции» загорятся «Вход» и «Мониторинг».</pre>
      </div>

      <h2 class="pt-h2">{{ t('partners.serversTitle') }}</h2>
      <div v-if="!partners.length" class="pt-empty">{{ t('partners.serversEmpty') }}</div>
      <div v-else class="pt-servers">
        <article v-for="s in partners" :key="s.slug" class="pt-srv">
          <img v-if="s.icon_url" :src="s.icon_url" alt="" class="pt-srv__icon" />
          <div class="pt-srv__main">
            <div class="pt-srv__name">{{ s.name }}</div>
            <div class="pt-srv__line">
              <span class="pt-dot" :class="s.status?.online ? 'pt-dot--up' : 'pt-dot--down'" />
              <span v-if="s.status?.online">{{ s.status.players_online }}/{{ s.status.players_max }}</span>
              <span v-if="statuses[s.slug]" class="pt-muted">· {{ pct(statuses[s.slug].uptime_30d) }} {{ t('partners.uptime') }}</span>
            </div>
            <div v-if="statuses[s.slug]" class="pt-bars">
              <i v-for="b in statuses[s.slug].bars_30d" :key="b.day" :class="`pt-bar--${barKind(b.uptime)}`" />
            </div>
          </div>
          <RouterLink v-if="statuses[s.slug]" :to="`/status/${s.slug}`" class="pt-btn pt-btn--sm">{{ t('partners.status') }}</RouterLink>
        </article>
      </div>

      <h2 class="pt-h2">{{ t('partners.pluginsTitle') }}</h2>
      <p class="pt-muted">{{ t('partners.pluginsHint') }} <a :href="rssUrl" target="_blank" rel="noopener" class="pt-link">{{ t('partners.rss') }}</a></p>
      <div v-if="!plugins.length" class="pt-empty">{{ t('partners.loading') }}</div>
      <div v-else class="pt-plugins">
        <article v-for="p in plugins" :key="p.plugin" class="pt-plugin">
          <div class="pt-plugin__head">
            <div>
              <div class="pt-plugin__name">{{ p.name }}</div>
              <div class="pt-muted">{{ t('partners.latest') }} <b class="pt-strong">{{ p.version }}</b> · {{ fmtDate(p.published_at) }}</div>
            </div>
            <a v-if="p.url" :href="p.url" target="_blank" rel="noopener" class="pt-btn pt-btn--sm">GitHub</a>
          </div>
          <div class="pt-tags">
            <span v-for="c in p.platforms" :key="c" class="pt-tag">{{ c }}</span>
            <span v-for="m in p.mc_versions" :key="m" class="pt-tag pt-tag--mc">{{ m }}</span>
          </div>
          <button v-if="p.changelog" class="pt-link pt-log-btn" @click="openLog = openLog === p.plugin ? null : p.plugin">{{ t('partners.changelog') }} {{ openLog === p.plugin ? '▴' : '▾' }}</button>
          <pre v-if="openLog === p.plugin" class="pt-log">{{ p.changelog }}</pre>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pt { padding: 2.5rem 0 4.5rem; color: var(--site-text); }
.pt-hero { text-align: center; max-width: 48rem; margin: 0 auto 2.5rem; }
.pt-kicker { font-family: var(--font-mono); font-size: 0.72rem; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--acc-pale); }
.pt-title { margin: 0.55rem 0 0; font-family: var(--font-display); font-size: clamp(1.7rem, 3.6vw, 2.55rem); font-weight: 800; color: #fff; line-height: 1.14; letter-spacing: -0.028em; }
.pt-sub { margin: 0.85rem auto 0; color: var(--site-text-muted); font-size: 0.98rem; line-height: 1.65; max-width: 38rem; }
.pt-cta { display: flex; gap: 0.65rem; justify-content: center; flex-wrap: wrap; margin-top: 1.5rem; }
.pt-hint { margin-top: 0.75rem; color: var(--site-text-dim); font-size: 0.84rem; }
.pt-btn { display: inline-flex; align-items: center; justify-content: center; padding: 0.72rem 1.25rem; border-radius: 13px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(12, 13, 19, 0.9); color: #f3f4f8; font-weight: 700; text-decoration: none; transition: border-color 0.16s, transform 0.16s, filter 0.16s; white-space: nowrap; }
.pt-btn:hover { border-color: rgba(var(--acc-rgb), 0.55); transform: translateY(-1px); }
.pt-btn--primary { background: linear-gradient(180deg, var(--acc-soft), var(--acc) 50%, var(--acc-deep)); border-color: rgba(255, 255, 255, 0.2); color: var(--acc-contrast); box-shadow: 0 10px 26px -8px rgba(var(--acc-rgb), 0.65); }
.pt-btn--sm { padding: 0.42rem 0.78rem; font-size: 0.8rem; border-radius: 10px; }
.pt-h2 { font-family: var(--font-display); font-size: 1.25rem; font-weight: 800; margin: 2.8rem 0 1.1rem; color: #fff; }
.pt-muted { color: var(--site-text-muted); font-size: 0.88rem; }
.pt-strong { color: #fff; }
.pt-link { color: var(--acc-pale); font-weight: 700; text-decoration: none; background: none; border: 0; padding: 0; cursor: pointer; font-size: inherit; }
.pt-link:hover { text-decoration: underline; }
.pt-empty { color: var(--site-text-muted); padding: 1rem 0; }

.pt-why { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 0.95rem; }
.pt-card { padding: 1.25rem; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.085); background: #0b0c12; box-shadow: 0 18px 46px rgba(0, 0, 0, 0.45); }
.pt-card__icon { width: 2.5rem; height: 2.5rem; border-radius: 12px; display: grid; place-items: center; font-size: 1.2rem; background: rgba(var(--acc-rgb), 0.14); border: 1px solid rgba(var(--acc-rgb), 0.32); color: var(--acc-pale); }
.pt-card h3 { margin: 0.8rem 0 0.35rem; font-family: var(--font-display); font-size: 0.96rem; font-weight: 700; color: #fff; }
.pt-card p { margin: 0; color: var(--site-text-muted); font-size: 0.88rem; line-height: 1.58; }

.pt-how { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 0.95rem; counter-reset: s; }
.pt-step { display: flex; gap: 0.85rem; padding: 1.15rem; border-radius: 18px; border: 1px solid rgba(255, 255, 255, 0.085); background: #0b0c12; }
.pt-step__n { flex: none; width: 2.05rem; height: 2.05rem; border-radius: 10px; display: grid; place-items: center; font-family: var(--font-mono); font-weight: 800; background: rgba(var(--acc-rgb), 0.22); border: 1px solid rgba(var(--acc-rgb), 0.4); color: var(--acc-pale); }
.pt-step h3 { margin: 0.1rem 0 0.25rem; font-size: 0.95rem; font-weight: 800; color: #fff; }
.pt-step p { margin: 0; color: var(--site-text-muted); font-size: 0.85rem; line-height: 1.5; }
.pt-term { margin-top: 1.1rem; border-radius: 16px; overflow: hidden; border: 1px solid rgba(255, 255, 255, 0.1); background: #07080d; }
.pt-term__bar { display: flex; gap: 6px; padding: 0.58rem 0.85rem; background: rgba(255, 255, 255, 0.035); border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.pt-term__bar i { width: 10px; height: 10px; border-radius: 50%; background: rgba(255, 255, 255, 0.18); }
.pt-term pre { margin: 0; padding: 0.95rem 1.05rem 1.15rem; font-family: var(--font-mono); font-size: 0.78rem; line-height: 1.65; color: #d8dce8; overflow-x: auto; white-space: pre; }
.pt-dim { color: var(--site-text-dim); }
.pt-acc { color: var(--acc-pale); }
.pt-ok { color: #34d399; }

.pt-servers { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 0.85rem; }
.pt-srv { display: flex; align-items: center; gap: 0.85rem; padding: 0.95rem 1.05rem; border-radius: 18px; border: 1px solid rgba(255, 255, 255, 0.085); background: #0b0c12; }
.pt-srv__icon { width: 48px; height: 48px; border-radius: 12px; object-fit: cover; }
.pt-srv__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.25rem; }
.pt-srv__name { font-weight: 800; color: #fff; }
.pt-srv__line { display: flex; gap: 0.4rem; align-items: center; font-size: 0.82rem; flex-wrap: wrap; }
.pt-dot { width: 8px; height: 8px; border-radius: 50%; }
.pt-dot--up { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.7); }
.pt-dot--down { background: #ef4444; }
.pt-bars { display: flex; gap: 2px; height: 12px; }
.pt-bars i { flex: 1; border-radius: 2px; background: rgba(255, 255, 255, 0.12); }
.pt-bars .pt-bar--good { background: #34d399; }
.pt-bars .pt-bar--partial { background: #eab308; }
.pt-bars .pt-bar--bad { background: #ef4444; }

.pt-plugins { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 0.85rem; margin-top: 0.85rem; }
.pt-plugin { padding: 1rem 1.1rem; border-radius: 18px; border: 1px solid rgba(255, 255, 255, 0.085); background: #0b0c12; display: flex; flex-direction: column; gap: 0.55rem; }
.pt-plugin__head { display: flex; justify-content: space-between; gap: 0.6rem; align-items: flex-start; }
.pt-plugin__name { font-weight: 800; color: #fff; }
.pt-tags { display: flex; gap: 0.35rem; flex-wrap: wrap; }
.pt-tag { font-family: var(--font-mono); font-size: 0.68rem; font-weight: 700; padding: 0.16rem 0.48rem; border-radius: 6px; background: rgba(var(--acc-rgb), 0.16); color: var(--acc-pale); }
.pt-tag--mc { background: rgba(52, 211, 153, 0.14); color: #6ee7b7; }
.pt-log-btn { align-self: flex-start; font-size: 0.82rem; }
.pt-log { margin: 0; padding: 0.65rem 0.75rem; border-radius: 11px; background: #07080d; color: #d8dce8; font-family: var(--font-mono); font-size: 0.75rem; white-space: pre-wrap; max-height: 260px; overflow: auto; }
</style>
