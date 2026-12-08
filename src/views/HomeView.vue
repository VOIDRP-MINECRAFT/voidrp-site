<script setup>
import { trackLauncherDownload } from '../services/downloadTrack'
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { siteConfig } from '../config.site.js'
import { useReveal } from '../composables/useReveal.js'
import { usePageMeta } from '../composables/usePageMeta.js'
import { getServerStats, getNationRankings } from '../services/nationStatsApi.js'
import { getPlayersTop } from '../services/playerStatsApi.js'
import { getDonateProducts, getTopDonors } from '../services/donateApi.js'
import { getNews } from '../services/newsApi.js'
import { apiRequest, API_BASE_URL } from '../services/apiBase.js'
import { useAuthStore } from '../stores/authStore'
import { serverState, activeServer, fetchServers, setActiveServer } from '../stores/serverStore'
import { parseHexRgb } from '../composables/usePageAccent.js'
import { worldBannerUrl, worldIconUrl, worldHeroUrl, worldTag, resolveServerAccent } from '../data/worldVisuals.js'

function getLandingScreenshots() { return apiRequest('/landing/screenshots') }

const { t, locale } = useI18n()
const auth = useAuthStore()
const isEn = computed(() => String(locale.value || '').startsWith('en'))
const isAuthenticated = computed(() => auth.isAuthenticated.value)

useReveal()
usePageMeta({
  title: t('meta.homeTitle'),
  description: t('meta.homeDesc'),
})

// ── Multi-server ───────────────────────────────────────────────────────────
const servers = computed(() =>
  [...serverState.list].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
)

const totalOnline = computed(() => {
  let any = false
  let sum = 0
  for (const s of serverState.list) {
    if (s.status?.online) {
      any = true
      sum += s.status.players_online ?? 0
    }
  }
  return any ? sum : null
})

const ONLINE_THRESHOLD = 20
const showLiveOnline = computed(() => totalOnline.value !== null && totalOnline.value >= ONLINE_THRESHOLD)

const activeShot = ref(null)
const latestNews = ref(null)

const serverAddress = computed(() => {
  const s = activeServer.value
  if (!s) return siteConfig.serverIp
  return s.port && s.port !== 25565 ? `${s.host}:${s.port}` : s.host
})

const mapUrl = computed(() => activeServer.value?.map_url || siteConfig.bluemapUrl)

// Hero banner crossfade using bespoke text-free world artwork
const bannerLayers = ref([])
let bannerLayerKey = 0

watch(
  () => worldBannerUrl(activeServer.value),
  (url, old) => {
    if (!bannerLayers.value.length || url !== old) {
      bannerLayers.value = [{ key: ++bannerLayerKey, url: url || null }]
    }
  },
  { immediate: true },
)

let scopedWatcherReady = false

async function loadLatestNews() {
  if (!feat('news')) { latestNews.value = null; return }
  try {
    const res = await getNews({ limit: 1 })
    latestNews.value = res?.items?.[0] || null
  } catch {
    latestNews.value = null
  }
}

async function refetchScoped() {
  const [stats, rankings, tp] = await Promise.allSettled([
    getServerStats(), getNationRankings(), getPlayersTop(),
  ])
  if (stats.status === 'fulfilled') {
    statsData.value = stats.value
    if (statsAnimated) {
      if (statPlayersEl.value) countUp(statPlayersEl.value, stats.value.total_players, 900)
      if (statNationsEl.value) countUp(statNationsEl.value, stats.value.total_nations, 900)
    }
  }
  topNations.value =
    rankings.status === 'fulfilled' ? (rankings.value.items || []).slice(0, 3) : []
  nationsLoading.value = false
  applyPulse(tp)
  loadShop()
  loadDonors()
  loadLatestNews()
  await nextTick()
  refreshEmberAccent()
}

watch(
  () => serverState.activeSlug,
  () => {
    if (scopedWatcherReady) refetchScoped()
  },
)

function feat(key) {
  const f = activeServer.value?.features
  if (!f) return true
  return f[key] !== false
}

function statusMeta(s) {
  if (s.maintenance) return { label: t('servers.maintenance'), cls: 'is-maint' }
  return s.status?.online
    ? { label: t('servers.online'), cls: 'is-online' }
    : { label: t('servers.offline'), cls: 'is-offline' }
}

function worldStatusShort(s) {
  if (s.maintenance) return t('servers.maintenance')
  if (!s.status?.online) return t('servers.offline')
  if (s.status.players_online > 0) return `${s.status.players_online} ${t('hero.online')}`
  return t('servers.online')
}

function worldAddress(s) {
  return s.port && s.port !== 25565 ? `${s.host}:${s.port}` : s.host
}

function fillPct(s) {
  if (!s.status?.online) return 0
  if (!s.status.players_online && s.status.online) return 8
  if (!s.status.players_max) return 12
  return Math.max(8, Math.min(100, Math.round((s.status.players_online / s.status.players_max) * 100)))
}

function chooseWorld(s) {
  if (s.slug !== serverState.activeSlug) setActiveServer(s.slug)
}

const ipCopied = ref(false)
const copiedWorldSlug = ref('')
function copyIp() {
  navigator.clipboard?.writeText(serverAddress.value).then(() => {
    ipCopied.value = true
    setTimeout(() => { ipCopied.value = false }, 2000)
  })
}
function copyWorldIp(s) {
  navigator.clipboard?.writeText(worldAddress(s)).then(() => {
    copiedWorldSlug.value = s.slug
    setTimeout(() => { if (copiedWorldSlug.value === s.slug) copiedWorldSlug.value = '' }, 1800)
  })
}

// ── Interactive Launcher Mockup state ──────────────────────────────────────
const launcherOs = ref('win')

// ── Interactive Battle Pass Preview tiers ──────────────────────────────────
const activeBpTier = ref(2)
const bpPreviewTiers = computed(() => [
  {
    lvl: '05',
    tag: 'FREE',
    icon: '🪙',
    name: isEn.value ? 'VoidCoin Pouch' : 'Мешочек VoidCoin',
    sub: isEn.value ? 'In-game currency boost' : 'Стартовый бонус валюты',
  },
  {
    lvl: '15',
    tag: 'FREE',
    icon: '⚡',
    name: isEn.value ? 'Arcane Trail' : 'Аркановый след',
    sub: isEn.value ? 'Particle aura in hub & world' : 'Эффект частиц при движении',
  },
  {
    lvl: '30',
    tag: 'PREMIUM',
    icon: '🦇',
    name: isEn.value ? 'Abyssal Wings (CPM)' : 'Крылья Бездны (CPM)',
    sub: isEn.value ? '3D animated back cosmetic' : 'Анимированная 3D-косметика',
  },
  {
    lvl: '50',
    tag: 'PREMIUM',
    icon: '👑',
    name: isEn.value ? 'Title «Archon of Void»' : 'Титул «Архонт Бездны»',
    sub: isEn.value ? 'Golden emblem & profile crest' : 'Золотой префикс и герб профиля',
  },
])

// ── Stats counter ──────────────────────────────────────────────────────────
const statPlayersEl = ref(null)
const statNationsEl = ref(null)
const statsData = ref(null)
let statsAnimated = false
let statsObserver = null

function countUp(el, target, duration = 1400) {
  const start = performance.now()
  const step = (now) => {
    const p = Math.min((now - start) / duration, 1)
    const ease = 1 - Math.pow(1 - p, 4)
    el.textContent = Math.round(ease * target).toLocaleString('ru')
    if (p < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

function triggerCountUp() {
  if (statsAnimated || !statsData.value) return
  statsAnimated = true
  if (statPlayersEl.value) countUp(statPlayersEl.value, statsData.value.total_players)
  if (statNationsEl.value) countUp(statNationsEl.value, statsData.value.total_nations)
}

// ── Screenshots mosaic ─────────────────────────────────────────────────────
const screenshots = ref([])
const GALLERY_CELLS = 7
const galleryCells = ref([])
let galleryTimer = null
let galleryFlipPtr = 0

function currentShotUrl(cell) {
  return cell.showBack ? cell.back : cell.front
}

function buildGalleryCells() {
  stopGalleryRotation()
  const shots = screenshots.value
  const n = shots.length
  const count = Math.min(GALLERY_CELLS, n)
  galleryCells.value = Array.from({ length: count }, (_, i) => ({
    front: shots[i].url,
    back: shots[i].url,
    showBack: false,
    seq: 1,
  }))
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (n > count && !reduce) startGalleryRotation()
}

function startGalleryRotation() {
  galleryFlipPtr = 0
  galleryTimer = setInterval(() => {
    const cells = galleryCells.value
    if (!cells.length) return
    const i = galleryFlipPtr % cells.length
    galleryFlipPtr = (galleryFlipPtr + 1) % cells.length
    advanceGalleryCell(i, cells.length)
  }, 4200)
}

function advanceGalleryCell(i, count) {
  const shots = screenshots.value
  const n = shots.length
  const cell = galleryCells.value[i]
  const nextUrl = shots[(i + cell.seq * count) % n].url
  cell.seq += 1
  if (cell.showBack) cell.front = nextUrl
  else cell.back = nextUrl
  cell.showBack = !cell.showBack
}

function stopGalleryRotation() {
  if (galleryTimer) { clearInterval(galleryTimer); galleryTimer = null }
}

// ── Top nations ────────────────────────────────────────────────────────────
const topNations = ref([])
const nationsLoading = ref(true)

// ── Server pulse: top players ──────────────────────────────────────────────
const pulseLoading = ref(true)
const CAT_ORDER = ['balance', 'playtime', 'mob_kills', 'completed_quests']
const CAT_FEATURE = {
  balance: 'economy',
  completed_quests: 'quests',
}
const topCats = ref([])
const activeCatKey = ref(null)
const activeCat = computed(() =>
  topCats.value.find((c) => c.key === activeCatKey.value) || topCats.value[0] || null,
)
const showTopPlayers = computed(() => feat('leaderboards') && topCats.value.length > 0)
const soloTop = computed(() => showTopPlayers.value)
const topEntries = computed(() =>
  (activeCat.value?.entries || []).slice(0, soloTop.value ? 8 : 5),
)
const podium = computed(() => {
  const e = topEntries.value
  return [e[1], e[0], e[2]].filter(Boolean)
})
const podiumRest = computed(() => topEntries.value.slice(3))

// ── FAQ accordion ──────────────────────────────────────────────────────────
const FAQ_COUNT = 6
const faqOpen = ref(1)
function toggleFaq(i) { faqOpen.value = faqOpen.value === i ? -1 : i }

// ── Shop showcase ──────────────────────────────────────────────────────────
const shopProducts = ref([])
async function loadShop() {
  try {
    const list = await getDonateProducts()
    shopProducts.value = (Array.isArray(list) ? list : [])
      .filter((p) => !p.is_hidden)
      .sort((a, b) => (a.sort_index ?? 0) - (b.sort_index ?? 0))
      .slice(0, 4)
  } catch {
    shopProducts.value = []
  }
}
function discountPct(p) {
  const oldP = Number(p.old_price)
  const cur = Number(p.price)
  if (!oldP || oldP <= cur) return 0
  return Math.round((1 - cur / oldP) * 100)
}
function cleanDesc(html) {
  if (!html) return ''
  const text = String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[♦▎►◆■●▸•✦]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 96 ? text.slice(0, 96).trim() + '…' : text
}

// ── Thanks board & Player heads ────────────────────────────────────────────
const HELPERS = [
  { key: 'stoshok', nickname: 'Stoshok', profileSlug: 'stoshok', icon: '💾' },
]
const playerHead = (nick) => `${API_BASE_URL}/public/player-head/${encodeURIComponent(nick)}`
function onHeadError(e, nick) {
  if (!e.target.dataset.fb) {
    e.target.dataset.fb = '1'
    e.target.src = `https://mc-heads.net/avatar/${encodeURIComponent(nick)}/64`
  } else {
    e.target.style.visibility = 'hidden'
  }
}

// ── Top donors wall ────────────────────────────────────────────────────────
const topDonors = ref([])
async function loadDonors() {
  try {
    const list = await getTopDonors()
    topDonors.value = Array.isArray(list) ? list : []
  } catch {
    topDonors.value = []
  }
}

function fmtStatValue(entry, cat) {
  const v = Math.round(entry.value)
  return cat?.unit ? `${v.toLocaleString('ru')} ${cat.unit}` : v.toLocaleString('ru')
}

function applyPulse(tpRes) {
  if (tpRes.status === 'fulfilled') {
    const byKey = new Map((tpRes.value.categories || []).map((c) => [c.key, c]))
    topCats.value = CAT_ORDER
      .filter((k) => !CAT_FEATURE[k] || feat(CAT_FEATURE[k]))
      .map((k) => byKey.get(k))
      .filter((c) => c && c.entries && c.entries.length)
    if (!topCats.value.some((c) => c.key === activeCatKey.value)) {
      activeCatKey.value = topCats.value[0]?.key || null
    }
  } else {
    topCats.value = []
    activeCatKey.value = null
  }
  pulseLoading.value = false
}

function nationAccent(nation) {
  return nation.accent_color || resolveServerAccent(activeServer.value)
}

// ── Atmospheric embers + subtle Hero 3D mouse parallax ─────────────────────
const heroEl = ref(null)
const fxCanvas = ref(null)
const FX_ENABLED =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(pointer: fine)').matches &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

let fxCleanups = []
let emberRgb = '139, 92, 246'

function refreshEmberAccent() {
  emberRgb = parseHexRgb(resolveServerAccent(activeServer.value)).join(', ')
}

function initParallax() {
  const hero = heroEl.value
  if (!hero) return
  let tx = 0
  let ty = 0
  let cx = 0
  let cy = 0
  let raf = 0

  function tick() {
    cx += (tx - cx) * 0.08
    cy += (ty - cy) * 0.08
    hero.style.setProperty('--px', cx.toFixed(3))
    hero.style.setProperty('--py', cy.toFixed(3))
    if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) {
      raf = requestAnimationFrame(tick)
    } else {
      raf = 0
    }
  }

  function onMove(e) {
    const r = hero.getBoundingClientRect()
    if (r.bottom < 0) return
    tx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2
    ty = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2
    if (!raf) raf = requestAnimationFrame(tick)
  }

  window.addEventListener('mousemove', onMove, { passive: true })
  fxCleanups.push(() => {
    if (raf) cancelAnimationFrame(raf)
    window.removeEventListener('mousemove', onMove)
  })
}

function initAtmosphere() {
  const canvas = fxCanvas.value
  const hero = heroEl.value
  if (!canvas || !hero) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  let w = 0
  let h = 0
  let raf = 0
  let inView = true
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  const particles = Array.from({ length: 46 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.9 + Math.random() * 2.0,
    vy: 0.00018 + Math.random() * 0.0004,
    vx: (Math.random() - 0.5) * 0.00015,
    phase: Math.random() * Math.PI * 2,
    gold: Math.random() < 0.35,
  }))

  function resize() {
    const rect = hero.getBoundingClientRect()
    w = Math.max(1, rect.width)
    h = Math.max(1, rect.height)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  function frame(ts) {
    if (!inView || document.hidden) {
      raf = 0
      return
    }
    ctx.clearRect(0, 0, w, h)
    for (const p of particles) {
      p.y -= p.vy
      p.x += p.vx + Math.sin(ts * 0.0006 + p.phase) * 0.00008
      if (p.y < -0.04) {
        p.y = 1.04
        p.x = Math.random()
      }
      if (p.x < -0.02) p.x = 1.02
      if (p.x > 1.02) p.x = -0.02

      const alpha = 0.24 + 0.38 * (0.5 + 0.5 * Math.sin(ts * 0.0014 + p.phase))
      const px = p.x * w
      const py = p.y * h
      const color = p.gold ? `245, 185, 66` : emberRgb

      const grad = ctx.createRadialGradient(px, py, 0, px, py, p.r * 4.4)
      grad.addColorStop(0, `rgba(${color}, ${alpha})`)
      grad.addColorStop(1, `rgba(${color}, 0)`)
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(px, py, p.r * 4.4, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.88})`
      ctx.beginPath()
      ctx.arc(px, py, p.r * 0.55, 0, Math.PI * 2)
      ctx.fill()
    }
    raf = requestAnimationFrame(frame)
  }

  function start() {
    if (!raf && inView && !document.hidden) raf = requestAnimationFrame(frame)
  }

  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(hero)
  const io = new IntersectionObserver((entries) => {
    inView = Boolean(entries[0]?.isIntersecting)
    if (inView) start()
  }, { threshold: 0.05 })
  io.observe(hero)
  const onVis = () => { if (!document.hidden) start() }
  document.addEventListener('visibilitychange', onVis)
  start()

  fxCleanups.push(() => {
    if (raf) cancelAnimationFrame(raf)
    ro.disconnect()
    io.disconnect()
    document.removeEventListener('visibilitychange', onVis)
  })
}

function onKeyDown(e) {
  if (e.key === 'Escape' && activeShot.value) activeShot.value = null
}

onMounted(async () => {
  refreshEmberAccent()
  if (FX_ENABLED) {
    initAtmosphere()
    initParallax()
  }
  window.addEventListener('keydown', onKeyDown)

  const slugAtStart = serverState.activeSlug

  const [stats, rankings, shots, , tp] = await Promise.allSettled([
    getServerStats(),
    getNationRankings(),
    getLandingScreenshots(),
    fetchServers(),
    getPlayersTop(),
  ])

  if (shots.status === 'fulfilled') {
    screenshots.value = shots.value || []
    buildGalleryCells()
  }
  applyPulse(tp)
  loadShop()
  loadDonors()
  loadLatestNews()

  if (stats.status === 'fulfilled') {
    statsData.value = stats.value
    const statsBar = document.querySelector('.h-stats-bar')
    if (statsBar) {
      statsObserver = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) {
            triggerCountUp()
            statsObserver.disconnect()
          }
        },
        { threshold: 0.25 },
      )
      statsObserver.observe(statsBar)
    }
  }

  if (rankings.status === 'fulfilled') {
    topNations.value = (rankings.value.items || []).slice(0, 3)
  }
  nationsLoading.value = false

  scopedWatcherReady = true
  refreshEmberAccent()
  if (serverState.activeSlug !== slugAtStart) refetchScoped()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown)
  fxCleanups.forEach((fn) => fn())
  fxCleanups = []
  statsObserver?.disconnect()
  stopGalleryRotation()
})
</script>

<template>
  <div class="h-root">
    <!-- ═══════════════════════ 1. HERO (WORLD-FIRST CINEMA COVER) ═══════════════════════ -->
    <section ref="heroEl" class="h-hero">
      <div class="h-hero__bg" aria-hidden="true">
        <TransitionGroup name="h-banner">
          <div
            v-for="layer in bannerLayers"
            :key="layer.key"
            class="h-hero__banner"
            :style="layer.url ? { backgroundImage: `url(${layer.url})` } : {}"
          />
        </TransitionGroup>
        <div class="h-hero__grade" />
        <div class="h-hero__rays" />
        <div class="h-hero__vignette" />
        <div class="h-hero__grid" />
        <canvas ref="fxCanvas" class="h-hero__canvas" />
      </div>

      <!-- Floating Season / Event Portal Badge (Genshin-style corner bobbing emblem) -->
      <RouterLink
        v-if="feat('battlepass')"
        to="/battlepass"
        class="h-hero__portal"
        :title="isEn ? 'Season Battle Pass' : 'Сезонный Battle Pass'"
      >
        <span class="h-hero__portal-ring" aria-hidden="true" />
        <span class="h-hero__portal-core">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="22" height="22">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        </span>
        <span class="h-hero__portal-lbl">{{ isEn ? 'Season Pass' : 'Боевой пропуск' }}</span>
      </RouterLink>

      <div class="container-shell h-hero__inner">
        <div class="h-hero__content">
          <!-- Eyebrow + Quiet Secondary News Link -->
          <div class="h-hero__top-strip h-in h-in-0">
            <div class="h-hero__eyebrow">
              <span class="h-live-dot" />
              <Transition name="h-swap" mode="out-in">
                <span :key="activeServer?.slug || 'default'">
                  <template v-if="activeServer">
                    {{ /^voidrp/i.test(activeServer.name || '') ? '' : 'VoidRP · ' }}{{ activeServer.name }} · {{ worldTag(activeServer, locale) }} · MC {{ activeServer.mc_version }}
                  </template>
                  <template v-else>VoidRP · Minecraft Roleplay · {{ siteConfig.serverVersion }}</template>
                </span>
              </Transition>
            </div>

            <RouterLink
              v-if="latestNews"
              :to="`/news/${latestNews.slug}`"
              class="h-news-flash"
            >
              <span class="h-news-flash__tag">{{ isEn ? 'Update' : 'Новое' }}</span>
              <span class="h-news-flash__title">{{ latestNews.title }}</span>
              <span class="h-news-flash__arr" aria-hidden="true">→</span>
            </RouterLink>
          </div>

          <h1 class="h-hero__title h-in h-in-1">
            {{ t('hero.title1') }}
            <span class="h-hero__title-accent">{{ t('hero.title2') }}</span>
          </h1>

          <p class="h-hero__desc h-in h-in-2">{{ t('hero.desc') }}</p>

          <!-- Smart Auth-Aware Hero Actions -->
          <div class="h-hero__cta h-in h-in-3">
            <template v-if="!isAuthenticated">
              <RouterLink to="/register" class="h-btn-primary">
                <span>{{ t('hero.createAccount') }}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="16" height="16"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-6-6 6 6-6 6"/></svg>
              </RouterLink>
              <a
                :href="siteConfig.launcherPortableUrl"
                target="_blank"
                rel="noreferrer"
                class="h-btn-secondary"
                @click="trackLauncherDownload"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16"><path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
                <span>{{ t('hero.downloadLauncher') }}</span>
              </a>
            </template>
            <template v-else>
              <a
                :href="siteConfig.launcherPortableUrl"
                target="_blank"
                rel="noreferrer"
                class="h-btn-primary"
                @click="trackLauncherDownload"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16"><path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
                <span>{{ t('hero.downloadLauncher') }}</span>
              </a>
              <RouterLink to="/profile" class="h-btn-secondary">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path stroke-linecap="round" stroke-linejoin="round" d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                <span>{{ t('auth.profile') }}</span>
              </RouterLink>
            </template>

            <a :href="siteConfig.discordUrl" target="_blank" rel="noreferrer" class="h-btn-ghost">
              Discord ↗
            </a>
          </div>

          <div class="h-hero__meta h-in h-in-4">
            <button type="button" class="h-ip-pill" @click="copyIp">
              <svg v-if="!ipCopied" viewBox="0 0 20 20" fill="currentColor" width="13" height="13"><path d="M8 3a1 1 0 011-1h2a1 1 0 110 2H9a1 1 0 01-1-1z"/><path d="M6 3a2 2 0 00-2 2v11a2 2 0 002 2h8a2 2 0 002-2V5a2 2 0 00-2-2 3 3 0 01-3 3H9a3 3 0 01-3-3z"/></svg>
              <svg v-else viewBox="0 0 20 20" fill="currentColor" width="13" height="13" class="is-ok"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>
              <span>{{ ipCopied ? t('hero.copied') : serverAddress }}</span>
            </button>

            <span class="h-meta-sep" aria-hidden="true" />

            <span class="h-meta-pill">
              <span class="h-live-dot" />
              <template v-if="showLiveOnline">{{ totalOnline }} {{ servers.length > 1 ? t('hero.onlineTotal') : t('hero.online') }}</template>
              <template v-else-if="statsData && statsData.total_players">
                {{ statsData.total_players }} {{ t('hero.playersShort') }}<template v-if="statsData.total_nations"> · {{ statsData.total_nations }} {{ t('hero.nationsShort') }}</template>
              </template>
              <template v-else>{{ t('hero.serverOnline') }}</template>
            </span>

            <span class="h-meta-sep" aria-hidden="true" />

            <!-- Note: hero.chooseWorld ALREADY contains ↓ in i18n -->
            <a href="#worlds" class="h-meta-link">{{ t('hero.chooseWorld') }}</a>
          </div>
        </div>

        <!-- World switcher dock (each world has its own icon & signature accent) -->
        <div v-if="servers.length > 1" class="h-dock h-in h-in-4">
          <button
            v-for="s in servers"
            :key="s.slug"
            type="button"
            class="h-dock__item"
            :class="{ 'is-active': activeServer?.slug === s.slug }"
            :style="{ '--w-acc': resolveServerAccent(s) }"
            @click="chooseWorld(s)"
          >
            <span class="h-dock__icon">
              <img v-if="worldIconUrl(s)" :src="worldIconUrl(s)" :alt="s.name" />
              <span v-else>{{ s.name.charAt(0) }}</span>
            </span>
            <span class="h-dock__info">
              <span class="h-dock__name">{{ s.name }}</span>
              <span class="h-dock__status" :class="statusMeta(s).cls">
                <span class="h-dock__dot" />
                {{ worldStatusShort(s) }}
              </span>
            </span>
          </button>
        </div>
      </div>

      <!-- Cascading 3-chevron scroll indicator -->
      <a href="#worlds" class="h-hero__scroll" aria-label="Scroll down">
        <span class="h-chev h-chev--1" />
        <span class="h-chev h-chev--2" />
        <span class="h-chev h-chev--3" />
      </a>
    </section>

    <!-- ═══════════════════════ 2. WORLDS (FULL-WIDTH CINEMA STRIPS) ═══════════════════════ -->
    <section id="worlds" class="h-sec h-sec--worlds">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('homeWorlds.kicker') }}</span>
          <h2 class="h-h2 h-h2--ornate">{{ t('homeWorlds.title') }}</h2>
          <p class="h-sub">{{ t('homeWorlds.sub') }}</p>
        </header>
      </div>

      <div v-if="serverState.loading && !servers.length" class="container-shell">
        <div class="skeleton h-strip-skel" />
      </div>

      <div v-else-if="servers.length" class="h-strips" :class="{ 'is-single': servers.length === 1 }">
        <article
          v-for="s in servers"
          :key="s.slug"
          class="h-strip"
          :class="{ 'is-active': activeServer?.slug === s.slug }"
          :style="{ '--w-acc': resolveServerAccent(s) }"
          @click="chooseWorld(s)"
        >
          <div class="h-strip__media" aria-hidden="true">
            <div
              class="h-strip__bg"
              :style="{ backgroundImage: `url(${worldBannerUrl(s)})` }"
            />
            <div class="h-strip__veil" />
            <div class="h-strip__tint" />
          </div>

          <div class="h-strip__frame" aria-hidden="true" />

          <!-- Pop-out Voxel Guardian Hero (slides in cleanly from the right on hover) -->
          <div class="h-strip__hero-wrap" aria-hidden="true">
            <img
              :src="worldHeroUrl(s)"
              alt=""
              class="h-strip__hero"
              loading="lazy"
              decoding="async"
            />
          </div>

          <div class="container-shell h-strip__inner">
            <div class="h-strip__left">
              <div class="h-strip__icon">
                <img v-if="worldIconUrl(s)" :src="worldIconUrl(s)" :alt="s.name" />
                <span v-else>{{ s.name.charAt(0) }}</span>
              </div>
              <div class="h-strip__tags">
                <span class="h-status h-status--inline" :class="statusMeta(s).cls">
                  <span class="h-status__dot" />
                  <template v-if="s.status?.online && s.status.players_online > 0">
                    {{ s.status.players_online }}/{{ s.status.players_max }}
                  </template>
                  <template v-else>{{ statusMeta(s).label }}</template>
                </span>
                <span class="h-chip h-chip--acc">{{ worldTag(s, locale) }}</span>
                <span class="h-chip">MC {{ s.mc_version }}</span>
              </div>
            </div>

            <div class="h-strip__center">
              <span class="h-strip__diamond" aria-hidden="true" />
              <h3 class="h-strip__name">{{ s.name }}</h3>
              <span class="h-strip__underline" aria-hidden="true" />
              <p class="h-strip__desc">{{ s.description || worldTag(s, locale) }}</p>
            </div>

            <div class="h-strip__actions" @click.stop>
              <button type="button" class="h-strip__ip" @click="copyWorldIp(s)">
                {{ copiedWorldSlug === s.slug ? t('hero.copied') : worldAddress(s) }}
              </button>
              <button
                type="button"
                class="h-strip__btn"
                :class="{ 'is-active': activeServer?.slug === s.slug }"
                @click="chooseWorld(s)"
              >
                {{ activeServer?.slug === s.slug ? t('homeWorlds.current') : t('homeWorlds.choose') }}
              </button>
            </div>
          </div>
        </article>

        <!-- Atmospheric "Coming Soon" strip when upcoming worlds are not public yet -->
        <div v-if="servers.length < 4" class="h-strip h-strip--soon" aria-label="Upcoming worlds">
          <div class="h-strip__media" aria-hidden="true">
            <div class="h-strip__bg h-strip__bg--soon" />
            <div class="h-strip__veil h-strip__veil--soon" />
          </div>
          <div class="container-shell h-strip__inner h-strip__inner--soon">
            <div class="h-strip__center">
              <span class="h-strip__diamond h-strip__diamond--soon" aria-hidden="true" />
              <p class="h-strip__soon-title">{{ isEn ? 'Coming Soon…' : 'Скоро…' }}</p>
              <p class="h-strip__soon-sub">
                {{ isEn ? 'New VoidRP realms in development — VexVol, Void Royale & Build Arena' : 'Новые миры VoidRP в разработке — VexVol, Void Royale и Турнир Строителей' }}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div class="container-shell">
        <div class="h-sec-foot" data-reveal>
          <!-- homeWorlds.details already ends with → -->
          <RouterLink to="/servers" class="h-link-arrow">
            {{ t('homeWorlds.details') }}
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 3. GALLERY ═══════════════════════ -->
    <section v-if="screenshots.length" class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('gallery.kicker') }}</span>
          <h2 class="h-h2">{{ t('gallery.title') }}</h2>
          <p class="h-sub">{{ t('gallery.sub') }}</p>
        </header>

        <div class="h-gallery" data-reveal>
          <button
            v-for="(cell, i) in galleryCells"
            :key="i"
            type="button"
            class="h-gcell"
            :class="`h-gcell--${i}`"
            @click="activeShot = currentShotUrl(cell)"
          >
            <div class="h-gstack">
              <div class="h-glayer" :class="{ 'is-active': !cell.showBack }">
                <img :src="cell.front" alt="" loading="lazy" decoding="async" />
              </div>
              <div class="h-glayer" :class="{ 'is-active': cell.showBack }">
                <img :src="cell.back" alt="" loading="lazy" decoding="async" />
              </div>
            </div>
            <span class="h-gzoom" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="19" height="19"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="M21 21l-4.3-4.3M11 8v6M8 11h6"/></svg>
            </span>
          </button>
        </div>
      </div>
    </section>

    <!-- Lightbox -->
    <Transition name="h-lb">
      <div v-if="activeShot" class="h-lightbox" @click="activeShot = null">
        <img :src="activeShot" alt="" class="h-lightbox__img" @click.stop />
        <button type="button" class="h-lightbox__close" aria-label="Close" @click="activeShot = null">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="22" height="22"><path stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
    </Transition>

    <!-- ═══════════════════════ 4. STEPS ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('steps.kicker') }}</span>
          <h2 class="h-h2">{{ t('steps.title') }}</h2>
        </header>

        <div class="h-steps" data-reveal>
          <div class="h-step void-glare void-corners">
            <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
            <span class="h-step__wm" aria-hidden="true">01</span>
            <span class="h-step__badge">01</span>
            <h3 class="h-step__title">{{ t('steps.s1title') }}</h3>
            <p class="h-step__desc">{{ t('steps.s1desc') }}</p>
            <RouterLink to="/register" class="h-step__link">{{ t('steps.s1link') }}</RouterLink>
          </div>

          <div class="h-step h-step--accent void-glare void-corners">
            <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
            <span class="h-step__wm" aria-hidden="true">02</span>
            <span class="h-step__badge">02</span>
            <h3 class="h-step__title">{{ t('steps.s2title') }}</h3>
            <p class="h-step__desc">{{ t('steps.s2desc') }}</p>
            <a
              :href="siteConfig.launcherPortableUrl"
              target="_blank"
              rel="noreferrer"
              class="h-step__link"
              @click="trackLauncherDownload"
            >{{ t('steps.s2link') }}</a>
          </div>

          <div class="h-step void-glare void-corners">
            <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
            <span class="h-step__wm" aria-hidden="true">03</span>
            <span class="h-step__badge">03</span>
            <h3 class="h-step__title">{{ t('steps.s3title') }}</h3>
            <p class="h-step__desc">{{ t('steps.s3desc') }}</p>
            <button type="button" class="h-step__ip" @click="copyIp">
              IP: {{ ipCopied ? t('hero.copied') : serverAddress }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 5. STATS TELEMETRY ═══════════════════════ -->
    <section class="h-sec h-sec--tight">
      <div class="container-shell">
        <div class="h-stats-bar void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div v-if="showLiveOnline" class="h-stat h-stat--live">
            <span class="h-stat__val"><span class="h-live-dot" aria-hidden="true" />{{ totalOnline }}</span>
            <span class="h-stat__lbl">{{ t('stats.online') }}</span>
          </div>
          <div class="h-stat">
            <span class="h-stat__val">{{ servers.length || '—' }}</span>
            <span class="h-stat__lbl">{{ t('stats.servers') }}</span>
          </div>
          <div class="h-stat">
            <span ref="statPlayersEl" class="h-stat__val">—</span>
            <span class="h-stat__lbl">{{ t('stats.players') }}</span>
          </div>
          <div class="h-stat">
            <span ref="statNationsEl" class="h-stat__val">—</span>
            <span class="h-stat__lbl">{{ t('stats.nations') }}</span>
          </div>
          <div class="h-stat">
            <span class="h-stat__val">320+</span>
            <span class="h-stat__lbl">{{ t('stats.mods') }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 6. INTERACTIVE LAUNCHER SHOWCASE ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell">
        <div class="h-launcher void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div class="h-launcher__glow" aria-hidden="true" />

          <div class="h-launcher__left">
            <span class="section-kicker section-kicker--light">{{ t('launcher.kicker') }}</span>
            <h2 class="h-launcher__title">{{ t('launcher.title') }}</h2>
            <p class="h-launcher__desc">{{ t('launcher.desc') }}</p>
            <ul class="h-launcher__list">
              <li v-for="k in ['f1', 'f2', 'f3', 'f4']" :key="k">
                <span class="h-launcher__check" aria-hidden="true">
                  <svg viewBox="0 0 20 20" fill="currentColor" width="13" height="13"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>
                </span>
                <span>{{ t(`launcher.${k}`) }}</span>
              </li>
            </ul>
          </div>

          <!-- Interactive Desktop Launcher Window Mockup -->
          <div class="h-launcher__right">
            <div class="h-lwin">
              <div class="h-lwin__bar">
                <div class="h-lwin__dots" aria-hidden="true">
                  <span /><span /><span />
                </div>
                <span class="h-lwin__caption">VoidRP Launcher · CoreHost</span>
                <div class="h-lwin__os">
                  <button
                    type="button"
                    class="h-lwin__os-btn"
                    :class="{ 'is-on': launcherOs === 'win' }"
                    @click="launcherOs = 'win'"
                  >Win x64</button>
                  <button
                    type="button"
                    class="h-lwin__os-btn"
                    :class="{ 'is-on': launcherOs === 'linux' }"
                    @click="launcherOs = 'linux'"
                  >Linux</button>
                </div>
              </div>

              <!-- Interactive world selector inside the launcher mockup -->
              <div v-if="servers.length > 1" class="h-lwin__tabs">
                <button
                  v-for="s in servers"
                  :key="s.slug"
                  type="button"
                  class="h-lwin__tab"
                  :class="{ 'is-on': activeServer?.slug === s.slug }"
                  @click="chooseWorld(s)"
                >
                  <img v-if="worldIconUrl(s)" :src="worldIconUrl(s)" alt="" />
                  <span>{{ s.name.replace(/^VoidRP:\s*/i, '') }}</span>
                </button>
              </div>

              <div
                class="h-lwin__preview"
                :style="{ backgroundImage: `url(${worldBannerUrl(activeServer)})` }"
              >
                <div class="h-lwin__preview-veil" />
                <div class="h-lwin__preview-info">
                  <span class="h-lwin__srv-tag">
                    MC {{ activeServer?.mc_version || '1.21.1' }} · {{ (activeServer?.loader || 'NeoForge').toUpperCase() }} · Java {{ activeServer?.java_version || 21 }}
                  </span>
                  <div class="h-lwin__srv-name">{{ activeServer?.name || 'VoidRP: Evolution' }}</div>
                </div>
              </div>

              <div class="h-lwin__body">
                <div class="h-lwin__sync">
                  <div class="h-lwin__sync-row">
                    <span>{{ launcherOs === 'win' ? 'Windows 10/11 · Portable / Setup' : 'Linux AppImage / .deb · CoreHost .NET 8' }}</span>
                    <span class="h-lwin__ready-pill">{{ t('launcher.ready') }}</span>
                  </div>
                  <div class="h-lwin__track"><div class="h-lwin__track-fill" /></div>
                </div>

                <a
                  :href="siteConfig.launcherPortableUrl"
                  target="_blank"
                  rel="noreferrer"
                  class="h-btn-primary h-launcher__btn"
                  @click="trackLauncherDownload"
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" width="17" height="17"><path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
                  <span>{{ t('launcher.download') }}</span>
                </a>

                <p v-if="!isAuthenticated" class="h-launcher__note">
                  {{ t('launcher.needAccount') }}
                  <RouterLink to="/register">{{ t('launcher.registerFree') }}</RouterLink>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 7. TOP NATIONS ═══════════════════════ -->
    <section v-if="feat('nations')" class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker section-kicker--gold">{{ t('topNations.kicker') }}</span>
          <h2 class="h-h2">{{ t('topNations.title') }}</h2>
          <p v-if="activeServer && servers.length > 1" class="h-srv-note">
            {{ t('topNations.onServer', { name: activeServer.name }) }}
          </p>
        </header>

        <div v-if="nationsLoading" class="h-nations-grid">
          <div v-for="i in 3" :key="i" class="h-nation h-nation--skel">
            <div class="skeleton h-skel-line h-skel-line--short" />
            <div class="skeleton h-skel-line" />
          </div>
        </div>

        <div v-else-if="topNations.length" class="h-nations-grid">
          <article
            v-for="(nation, i) in topNations"
            :key="nation.slug"
            class="h-nation void-glare"
            :style="{ '--nc': nationAccent(nation) }"
          >
            <div class="h-nation__top">
              <span class="h-rank" :class="`h-rank--${i + 1}`">#{{ i + 1 }}</span>
              <span class="h-nation__tag">[{{ nation.tag }}]</span>
            </div>
            <RouterLink :to="`/nation/${nation.slug}`" class="h-nation__title">
              {{ nation.title }}
            </RouterLink>
            <div class="h-nation__meta">
              <span>{{ t('topNations.members', { n: nation.members_count }) }}</span>
              <span class="h-dot">·</span>
              <span>{{ t('topNations.score', { n: Math.round(nation.score) }) }}</span>
            </div>
            <div class="h-nation__bar">
              <div
                class="h-nation__bar-fill"
                :style="{ width: i === 0 ? '100%' : i === 1 ? '72%' : '48%' }"
              />
            </div>
          </article>
        </div>

        <p v-else class="h-empty">{{ t('topNations.noData') }}</p>

        <div class="h-sec-foot">
          <!-- topNations.allRankings already ends with → -->
          <RouterLink to="/nations/rankings" class="h-link-arrow">
            {{ t('topNations.allRankings') }}
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 8. SERVER PULSE (TOP PLAYERS) ═══════════════════════ -->
    <section v-if="!pulseLoading && showTopPlayers" class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker section-kicker--gold">{{ t('pulse.kicker') }}</span>
          <h2 class="h-h2">{{ t('pulse.title') }}</h2>
          <p v-if="activeServer && servers.length > 1" class="h-srv-note">
            {{ t('topNations.onServer', { name: activeServer.name }) }}
          </p>
        </header>

        <div class="h-pulse void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div class="h-pulse__head">
            <span class="h-pulse__title">{{ t('pulse.topPlayers') }}</span>
            <div class="h-pulse__tabs">
              <button
                v-for="c in topCats"
                :key="c.key"
                type="button"
                class="h-ptab"
                :class="{ 'is-active': c.key === activeCat?.key }"
                @click="activeCatKey = c.key"
              >
                {{ c.label }}
              </button>
            </div>
            <RouterLink to="/players/top" class="h-link-arrow h-link-arrow--sm">
              {{ t('pulse.all') }} →
            </RouterLink>
          </div>

          <template v-if="soloTop && topEntries.length >= 3">
            <div class="h-podium">
              <RouterLink
                v-for="p in podium"
                :key="p.rank"
                :to="`/u/${p.minecraft_nickname}`"
                class="h-pod"
                :class="`h-pod--${p.rank}`"
              >
                <span class="h-pod__crown">{{ p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : '🥉' }}</span>
                <img
                  :src="playerHead(p.minecraft_nickname)"
                  :alt="p.minecraft_nickname"
                  class="h-pod__ava"
                  loading="lazy"
                  @error="onHeadError($event, p.minecraft_nickname)"
                />
                <span class="h-pod__nick">{{ p.minecraft_nickname }}</span>
                <span class="h-pod__val">{{ fmtStatValue(p, activeCat) }}</span>
                <span class="h-pod__pedestal">#{{ p.rank }}</span>
              </RouterLink>
            </div>

            <ul v-if="podiumRest.length" class="h-plist">
              <li v-for="p in podiumRest" :key="p.rank" class="h-prow">
                <span class="h-prow__rank">{{ p.rank }}</span>
                <img
                  :src="playerHead(p.minecraft_nickname)"
                  :alt="p.minecraft_nickname"
                  class="h-prow__ava"
                  loading="lazy"
                  @error="onHeadError($event, p.minecraft_nickname)"
                />
                <RouterLink :to="`/u/${p.minecraft_nickname}`" class="h-prow__nick">{{ p.minecraft_nickname }}</RouterLink>
                <span class="h-prow__val">{{ fmtStatValue(p, activeCat) }}</span>
              </li>
            </ul>
          </template>

          <ul v-else class="h-plist">
            <li v-for="p in topEntries" :key="p.rank" class="h-prow">
              <span class="h-prow__rank">{{ p.rank }}</span>
              <img
                :src="playerHead(p.minecraft_nickname)"
                :alt="p.minecraft_nickname"
                class="h-prow__ava"
                loading="lazy"
                @error="onHeadError($event, p.minecraft_nickname)"
              />
              <RouterLink :to="`/u/${p.minecraft_nickname}`" class="h-prow__nick">{{ p.minecraft_nickname }}</RouterLink>
              <span class="h-prow__val">{{ fmtStatValue(p, activeCat) }}</span>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 9. FEATURES BENTO ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('features.kicker') }}</span>
          <h2 class="h-h2">{{ t('features.title') }}</h2>
        </header>

        <div class="h-feat-grid">
          <article class="h-feat void-glare" data-reveal data-delay="0">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--violet">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 01</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.nations') }}</h3>
            <p class="h-feat__desc">{{ t('features.nationsDesc') }}</p>
          </article>

          <article class="h-feat void-glare" data-reveal data-delay="50">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--sky">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 02</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.alliances') }}</h3>
            <p class="h-feat__desc">{{ t('features.alliancesDesc') }}</p>
          </article>

          <article class="h-feat void-glare" data-reveal data-delay="100">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 03</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.economy') }}</h3>
            <p class="h-feat__desc">{{ t('features.economyDesc') }}</p>
          </article>

          <article class="h-feat void-glare" data-reveal data-delay="150">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--amber">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 04</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.map') }}</h3>
            <p class="h-feat__desc">{{ t('features.mapDesc') }}</p>
          </article>

          <article class="h-feat void-glare" data-reveal data-delay="200">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--rose">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 05</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.profiles') }}</h3>
            <p class="h-feat__desc">{{ t('features.profilesDesc') }}</p>
          </article>

          <article class="h-feat void-glare" data-reveal data-delay="250">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--indigo">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 06</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.design') }}</h3>
            <p class="h-feat__desc">{{ t('features.designDesc') }}</p>
          </article>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 10. GAMEPLAY PATHS ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('gameplay.kicker') }}</span>
          <h2 class="h-h2">{{ t('gameplay.title') }}</h2>
        </header>

        <div class="h-gp-grid">
          <article class="h-gp h-gp--red void-glare" data-reveal data-delay="0">
            <span class="h-gp__roman" aria-hidden="true">I</span>
            <div class="h-gp__ic">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 1 0-4.243-4.243 3 3 0 0 0 4.243 4.243zm9.9-9.9a3 3 0 1 0-4.243-4.243 3 3 0 0 0 4.243 4.243z"/></svg>
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.war') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.warDesc') }}</p>
          </article>

          <article class="h-gp h-gp--amber void-glare" data-reveal data-delay="60">
            <span class="h-gp__roman" aria-hidden="true">II</span>
            <div class="h-gp__ic">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.build') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.buildDesc') }}</p>
          </article>

          <article class="h-gp h-gp--cyan void-glare" data-reveal data-delay="120">
            <span class="h-gp__roman" aria-hidden="true">III</span>
            <div class="h-gp__ic">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/></svg>
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.explore') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.exploreDesc') }}</p>
          </article>

          <article class="h-gp h-gp--violet void-glare" data-reveal data-delay="180">
            <span class="h-gp__roman" aria-hidden="true">IV</span>
            <div class="h-gp__ic">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="22" height="22"><path stroke-linecap="round" stroke-linejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.role') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.roleDesc') }}</p>
          </article>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 11. INTERACTIVE BATTLE PASS TRACK ═══════════════════════ -->
    <section v-if="feat('battlepass')" class="h-sec">
      <div class="container-shell">
        <div class="h-bp void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div class="h-bp__glow" aria-hidden="true" />

          <div class="h-bp__body">
            <span class="section-kicker section-kicker--gold">{{ t('battlepassTeaser.kicker') }}</span>
            <h2 class="h-bp__title">{{ t('battlepassTeaser.title') }}</h2>
            <p class="h-bp__desc">{{ t('battlepassTeaser.desc') }}</p>
            <!-- battlepassTeaser.link already contains → -->
            <RouterLink to="/battlepass" class="h-bp__btn">
              {{ t('battlepassTeaser.link') }}
            </RouterLink>
          </div>

          <!-- Interactive Seasonal Tier Track Preview -->
          <div class="h-bp__track">
            <div class="h-bp__track-head">
              <span>SEASON REWARD TRACK</span>
              <span class="h-bp__track-xp">{{ bpPreviewTiers[activeBpTier].name }}</span>
            </div>

            <div class="h-bp__tiers">
              <button
                v-for="(tier, idx) in bpPreviewTiers"
                :key="tier.lvl"
                type="button"
                class="h-bp__tier"
                :class="[{ 'is-on': activeBpTier === idx }, tier.tag === 'PREMIUM' ? 'is-prem' : 'is-free']"
                @mouseenter="activeBpTier = idx"
                @click="activeBpTier = idx"
              >
                <span class="h-bp__tier-tag">{{ tier.tag }}</span>
                <span class="h-bp__tier-ic">{{ tier.icon }}</span>
                <span class="h-bp__tier-lvl">LVL {{ tier.lvl }}</span>
              </button>
            </div>

            <div class="h-bp__spotlight">
              <span class="h-bp__spotlight-ic">{{ bpPreviewTiers[activeBpTier].icon }}</span>
              <div class="h-bp__spotlight-txt">
                <strong>{{ bpPreviewTiers[activeBpTier].name }}</strong>
                <span>{{ bpPreviewTiers[activeBpTier].sub }}</span>
              </div>
              <span class="h-bp__spotlight-lvl">LVL {{ bpPreviewTiers[activeBpTier].lvl }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 12. SHOP SHOWCASE ═══════════════════════ -->
    <section v-if="feat('shop') && shopProducts.length" class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker section-kicker--gold">{{ t('shopTeaser.kicker') }}</span>
          <h2 class="h-h2">{{ t('shopTeaser.title') }}</h2>
          <p class="h-sub">{{ t('shopTeaser.sub') }}</p>
        </header>

        <div class="h-shop-perks" data-reveal>
          <span class="h-perk"><span>⚡</span>{{ t('shopTeaser.perk1') }}</span>
          <span class="h-perk"><span>🔒</span>{{ t('shopTeaser.perk2') }}</span>
          <span class="h-perk"><span>💜</span>{{ t('shopTeaser.perk3') }}</span>
        </div>

        <div class="h-shop-grid" data-reveal>
          <RouterLink v-for="p in shopProducts" :key="p.id" to="/shop" class="h-shop-card void-glare">
            <div class="h-shop-card__media">
              <img v-if="p.image" :src="p.image" :alt="p.name" loading="lazy" decoding="async" />
              <div v-else class="h-shop-card__ph">★</div>
              <span v-if="discountPct(p) > 0" class="h-shop-card__disc">−{{ discountPct(p) }}%</span>
            </div>
            <div class="h-shop-card__body">
              <p class="h-shop-card__name">{{ p.name }}</p>
              <p v-if="cleanDesc(p.description)" class="h-shop-card__desc">{{ cleanDesc(p.description) }}</p>
              <div class="h-shop-card__foot">
                <div class="h-shop-card__price">
                  <span class="h-shop-card__cur">{{ Number(p.price).toLocaleString('ru') }} ₽</span>
                  <span v-if="discountPct(p) > 0" class="h-shop-card__old">{{ Number(p.old_price).toLocaleString('ru') }} ₽</span>
                </div>
                <span class="h-shop-card__buy">
                  {{ t('shopTeaser.buy') }} →
                </span>
              </div>
            </div>
          </RouterLink>
        </div>

        <div class="h-sec-foot">
          <RouterLink to="/shop" class="h-link-arrow">
            {{ t('shopTeaser.all') }} →
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 13. TOP DONORS ═══════════════════════ -->
    <section v-if="feat('shop') && topDonors.length" class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker section-kicker--gold">{{ t('donors.kicker') }}</span>
          <h2 class="h-h2">{{ t('donors.title') }}</h2>
          <p class="h-sub">{{ t('donors.sub') }}</p>
        </header>

        <div class="h-donors" data-reveal>
          <div
            v-for="(d, i) in topDonors"
            :key="d.nickname"
            class="h-donor"
            :class="`h-donor--${i + 1}`"
          >
            <span class="h-donor__rank">{{ i + 1 }}</span>
            <img
              :src="playerHead(d.nickname)"
              :alt="d.nickname"
              class="h-donor__ava"
              loading="lazy"
              @error="onHeadError($event, d.nickname)"
            />
            <span class="h-donor__nick">{{ d.nickname }}</span>
            <span class="h-donor__sum">{{ d.total.toLocaleString('ru') }} ₽</span>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 14. THANKS BOARD ═══════════════════════ -->
    <section id="helpers" class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('helpers.kicker') }}</span>
          <h2 class="h-h2">{{ t('helpers.title') }}</h2>
          <p class="h-sub">{{ t('helpers.sub') }}</p>
        </header>

        <div class="h-helpers" data-reveal>
          <article v-for="h in HELPERS" :key="h.key" class="h-helper void-glare void-corners">
            <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
            <RouterLink :to="`/u/${h.profileSlug}`" class="h-helper__head" :title="t('helpers.openProfile')">
              <img :src="playerHead(h.nickname)" :alt="h.nickname" loading="lazy" @error="onHeadError($event, h.nickname)" />
              <span class="h-helper__badge" aria-hidden="true">{{ h.icon }}</span>
            </RouterLink>
            <div class="h-helper__body">
              <RouterLink :to="`/u/${h.profileSlug}`" class="h-helper__nick">{{ h.nickname }}</RouterLink>
              <p class="h-helper__what">{{ t(`helpers.items.${h.key}.what`) }}</p>
              <p class="h-helper__detail">{{ t(`helpers.items.${h.key}.detail`) }}</p>
            </div>
          </article>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 15. FAQ ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell h-narrow">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('faq.kicker') }}</span>
          <h2 class="h-h2">{{ t('faq.title') }}</h2>
        </header>

        <div class="h-faq" data-reveal>
          <div
            v-for="i in FAQ_COUNT"
            :key="i"
            class="h-faq__item"
            :class="{ 'is-open': faqOpen === i }"
          >
            <button type="button" class="h-faq__q" :aria-expanded="faqOpen === i" @click="toggleFaq(i)">
              <span>{{ t(`faq.q${i}`) }}</span>
              <svg class="h-faq__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <div class="h-faq__a-wrap">
              <p class="h-faq__a">{{ t(`faq.a${i}`) }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 16. FINAL CTA ═══════════════════════ -->
    <section class="h-sec h-sec--cta">
      <div class="container-shell">
        <div class="h-cta void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div class="h-cta__glow" aria-hidden="true" />
          <div class="h-cta__inner">
            <span class="section-kicker section-kicker--light">{{ t('cta.kicker') }}</span>
            <h2 class="h-cta__title">{{ t('cta.title') }}</h2>
            <p class="h-cta__desc">{{ t('cta.desc') }}</p>
            <div class="h-cta__actions">
              <RouterLink v-if="!isAuthenticated" to="/register" class="h-btn-primary">{{ t('cta.createAccount') }}</RouterLink>
              <a
                :href="siteConfig.launcherPortableUrl"
                target="_blank"
                rel="noreferrer"
                :class="isAuthenticated ? 'h-btn-primary' : 'h-btn-secondary'"
                @click="trackLauncherDownload"
              >{{ t('cta.downloadLauncher') }}</a>
              <RouterLink v-if="isAuthenticated" to="/profile" class="h-btn-secondary">{{ t('auth.profile') }}</RouterLink>
              <a :href="siteConfig.discordUrl" target="_blank" rel="noreferrer" class="h-btn-ghost">Discord ↗</a>
            </div>
            <div class="h-cta__links">
              <RouterLink to="/servers">{{ t('nav.servers') }}</RouterLink>
              <template v-if="feat('nations')">
                <span>·</span>
                <RouterLink to="/nations">{{ t('cta.nations') }}</RouterLink>
              </template>
              <template v-if="feat('map')">
                <span>·</span>
                <a :href="mapUrl" target="_blank" rel="noreferrer">{{ t('cta.worldMap') }}</a>
              </template>
              <template v-if="feat('nations')">
                <span>·</span>
                <RouterLink to="/nations/rankings">{{ t('cta.ranking') }}</RouterLink>
              </template>
              <span>·</span>
              <RouterLink to="/guide">{{ t('cta.guide') }}</RouterLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* ══════════════════════════════════════════════════════════════════════════
   HomeView v2 — Signature Atmospheric Gaming / World-First
   ══════════════════════════════════════════════════════════════════════════ */

.h-root { position: relative; }

@keyframes h-up {
  from { opacity: 0; transform: translateY(22px); }
  to   { opacity: 1; transform: translateY(0); }
}
.h-in { opacity: 0; animation: h-up 0.78s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
.h-in-0 { animation-delay: 0.04s; }
.h-in-1 { animation-delay: 0.14s; }
.h-in-2 { animation-delay: 0.24s; }
.h-in-3 { animation-delay: 0.34s; }
.h-in-4 { animation-delay: 0.46s; }

[data-reveal] {
  opacity: 0;
  transform: translateY(24px);
  transition: opacity 0.65s cubic-bezier(0.16, 1, 0.3, 1), transform 0.65s cubic-bezier(0.16, 1, 0.3, 1);
}
[data-reveal].is-revealed { opacity: 1; transform: translateY(0); }

.h-swap-enter-active, .h-swap-leave-active { transition: opacity 0.22s ease, transform 0.22s ease; }
.h-swap-enter-from { opacity: 0; transform: translateY(5px); }
.h-swap-leave-to   { opacity: 0; transform: translateY(-5px); }

/* ── Shared section anatomy ── */
.h-sec { position: relative; padding: 4.5rem 0; }
.h-sec--tight { padding: 2rem 0; }
.h-sec--cta { padding: 3.5rem 0 2rem; }
.h-narrow { max-width: 820px; }

.h-head { text-align: center; margin-bottom: 2.5rem; }
.h-h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.55rem, 3.1vw, 2.38rem);
  font-weight: 800;
  letter-spacing: -0.028em;
  line-height: 1.15;
  color: #f8f9fc;
}
.h-h2--ornate {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 1.15rem;
}
.h-h2--ornate::before,
.h-h2--ornate::after {
  content: '';
  display: none;
  width: clamp(3rem, 7vw, 6.5rem);
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(var(--acc-rgb), 0.7));
}
.h-h2--ornate::after {
  background: linear-gradient(270deg, transparent, rgba(var(--acc-rgb), 0.7));
}
@media (min-width: 720px) {
  .h-h2--ornate::before,
  .h-h2--ornate::after {
    display: inline-block;
  }
}
.h-sub {
  margin: 0.72rem auto 0;
  max-width: 38rem;
  font-size: 0.96rem;
  line-height: 1.65;
  color: var(--site-text-muted);
}
.h-srv-note {
  margin: 0.55rem auto 0;
  font-family: var(--font-mono);
  font-size: 0.76rem;
  color: var(--acc-pale);
}

.h-sec-foot { margin-top: 1.9rem; display: flex; justify-content: center; }
.h-link-arrow {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--acc-pale);
  padding: 0.52rem 1.08rem;
  border-radius: 999px;
  border: 1px solid rgba(var(--acc-rgb), 0.32);
  background: rgba(var(--acc-rgb), 0.09);
  transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.18s ease;
}
.h-link-arrow:hover {
  background: rgba(var(--acc-rgb), 0.2);
  border-color: rgba(var(--acc-rgb), 0.55);
  color: #fff;
  transform: translateY(-1px);
}
.h-link-arrow--sm { font-size: 0.8rem; padding: 0.36rem 0.82rem; }

.h-empty {
  text-align: center; color: var(--site-text-muted);
  padding: 2.5rem 1rem; border-radius: 18px;
  border: 1px dashed rgba(255, 255, 255, 0.12);
}

/* ── Hero buttons ── */
.h-btn-primary {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.55rem;
  padding: 0.88rem 1.68rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: linear-gradient(180deg, var(--acc-soft) 0%, var(--acc) 46%, var(--acc-deep) 100%);
  color: var(--acc-contrast);
  font-weight: 800; font-size: 0.94rem;
  box-shadow: 0 14px 38px -6px rgba(var(--acc-rgb), 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.34);
  transition: transform 0.16s ease, filter 0.16s ease, box-shadow 0.2s ease;
}
.h-btn-primary:hover {
  filter: brightness(1.08);
  transform: translateY(-2px);
  box-shadow: 0 20px 46px -6px rgba(var(--acc-rgb), 0.82), inset 0 1px 0 rgba(255, 255, 255, 0.42);
}

.h-btn-secondary {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
  padding: 0.88rem 1.52rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(12, 13, 20, 0.78);
  backdrop-filter: blur(12px);
  color: #f4f5f9;
  font-weight: 700; font-size: 0.94rem;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  transition: border-color 0.18s ease, background 0.18s ease, transform 0.16s ease;
}
.h-btn-secondary:hover {
  border-color: rgba(var(--acc-rgb), 0.55);
  background: rgba(var(--acc-rgb), 0.18);
  transform: translateY(-2px);
}

.h-btn-ghost {
  display: inline-flex; align-items: center;
  padding: 0.88rem 1.12rem;
  border-radius: 14px;
  color: rgba(255, 255, 255, 0.72);
  font-weight: 700; font-size: 0.92rem;
  transition: color 0.16s ease, background 0.16s ease;
}
.h-btn-ghost:hover { color: #fff; background: rgba(255, 255, 255, 0.07); }

/* ═══════════════════════ 1. HERO ═══════════════════════ */
.h-hero {
  --px: 0;
  --py: 0;
  position: relative;
  min-height: 100svh;
  display: flex;
  align-items: center;
  padding: 7.4rem 0 4.5rem;
  overflow: hidden;
}

.h-hero__bg { position: absolute; inset: 0; z-index: 0; pointer-events: none; }

.h-hero__banner {
  position: absolute;
  inset: -28px;
  background-color: #08090f;
  background-size: cover;
  background-position: center;
  transform: translate3d(calc(var(--px) * -12px), calc(var(--py) * -9px), 0) scale(1.04);
  filter: saturate(1.1) contrast(1.05);
  will-change: transform;
  animation: h-kenburns 26s ease-in-out infinite alternate;
}
@keyframes h-kenburns {
  0% { background-position: 50% 48%; filter: saturate(1.08) contrast(1.04) brightness(0.98); }
  100% { background-position: 50% 53%; filter: saturate(1.16) contrast(1.07) brightness(1.04); }
}
.h-banner-enter-active, .h-banner-leave-active { transition: opacity 0.9s ease; }
.h-banner-enter-from, .h-banner-leave-to { opacity: 0; }

.h-hero__grade {
  position: absolute; inset: 0;
  background:
    radial-gradient(ellipse 75% 55% at 50% 24%, rgba(var(--acc-rgb), 0.24), transparent 68%),
    radial-gradient(ellipse 50% 45% at 85% 80%, rgba(var(--site-gold-rgb), 0.1), transparent 65%);
  mix-blend-mode: screen;
}

.h-hero__rays {
  position: absolute;
  inset: -10% -15%;
  background:
    linear-gradient(122deg, transparent 20%, rgba(var(--acc-pale-rgb), 0.08) 32%, transparent 45%),
    linear-gradient(118deg, transparent 54%, rgba(255, 224, 155, 0.06) 63%, transparent 74%);
  mix-blend-mode: screen;
  opacity: 0.75;
  animation: h-rays-drift 14s ease-in-out infinite alternate;
}
@keyframes h-rays-drift {
  0% { transform: translate3d(-2%, -1%, 0) rotate(-1deg); opacity: 0.55; }
  100% { transform: translate3d(2.5%, 1.5%, 0) rotate(1.2deg); opacity: 0.92; }
}

/* Floating corner portal emblem (Battle Pass / Season) */
.h-hero__portal {
  display: none;
}
@media (min-width: 1180px) {
  .h-hero__portal {
    position: absolute;
    top: 6.2rem;
    right: max(1.6rem, calc((100vw - 1560px) / 2 + 1rem));
    z-index: 4;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    padding: 0.55rem 0.65rem 0.45rem;
    border-radius: 16px;
    border: 1px solid rgba(var(--site-gold-rgb), 0.36);
    background: rgba(10, 11, 18, 0.78);
    backdrop-filter: blur(14px);
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55), 0 0 24px rgba(var(--site-gold-rgb), 0.16);
    animation: h-portal-bob 4.4s ease-in-out infinite;
    transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
  }
  .h-hero__portal:hover {
    border-color: rgba(var(--site-gold-rgb), 0.75);
    box-shadow: 0 18px 42px rgba(0, 0, 0, 0.65), 0 0 32px rgba(var(--site-gold-rgb), 0.32);
  }
}
@keyframes h-portal-bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}
.h-hero__portal-ring {
  position: absolute;
  inset: -1px;
  border-radius: 16px;
  background: linear-gradient(135deg, rgba(245, 185, 66, 0.3), transparent 55%, rgba(var(--acc-rgb), 0.35));
  opacity: 0.45;
  pointer-events: none;
}
.h-hero__portal-core {
  position: relative;
  display: grid;
  place-items: center;
  width: 2.55rem;
  height: 2.55rem;
  border-radius: 12px;
  background: radial-gradient(circle at 30% 25%, rgba(253, 224, 71, 0.32), rgba(245, 185, 66, 0.12));
  border: 1px solid rgba(253, 224, 71, 0.38);
  color: #fde68a;
}
.h-hero__portal-lbl {
  position: relative;
  font-family: var(--font-mono);
  font-size: 0.6rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #f3e4b4;
  white-space: nowrap;
}

.h-hero__vignette {
  position: absolute; inset: 0;
  background:
    linear-gradient(180deg, rgba(5, 6, 9, 0.68) 0%, rgba(5, 6, 9, 0.34) 40%, rgba(5, 6, 9, 0.78) 78%, #050609 100%),
    radial-gradient(ellipse 92% 80% at 50% 45%, rgba(5, 6, 9, 0.18) 0%, rgba(5, 6, 9, 0.72) 100%);
}

.h-hero__grid {
  position: absolute; inset: 0; opacity: 0.08;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.15) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.15) 1px, transparent 1px);
  background-size: 64px 64px;
  mask-image: radial-gradient(ellipse 68% 52% at 50% 44%, #000 0%, transparent 78%);
}

.h-hero__canvas { position: absolute; inset: 0; width: 100%; height: 100%; }

.h-hero__inner {
  position: relative; z-index: 2;
  display: flex; flex-direction: column; align-items: center; text-align: center;
  gap: 2.35rem;
}

.h-hero__content { max-width: 54rem; display: flex; flex-direction: column; align-items: center; }

.h-hero__top-strip {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.5rem;
}

.h-hero__eyebrow {
  display: inline-flex; align-items: center; gap: 0.55rem;
  padding: 0.42rem 0.98rem;
  border-radius: 999px;
  border: 1px solid rgba(var(--acc-rgb), 0.42);
  background: rgba(9, 10, 15, 0.8);
  backdrop-filter: blur(12px);
  font-family: var(--font-mono);
  font-size: 0.72rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
  color: var(--acc-pale);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.h-news-flash {
  display: inline-flex; align-items: center; gap: 0.45rem;
  padding: 0.2rem 0.72rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(9, 10, 15, 0.48);
  backdrop-filter: blur(8px);
  font-size: 0.74rem; font-weight: 500; color: rgba(215, 220, 235, 0.78);
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;
}
.h-news-flash:hover {
  border-color: rgba(var(--acc-rgb), 0.35);
  background: rgba(var(--acc-rgb), 0.1);
  color: #fff;
}
.h-news-flash__tag {
  font-family: var(--font-mono);
  font-size: 0.66rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
  color: var(--acc-pale);
  opacity: 0.9;
}
.h-news-flash__tag::after {
  content: '·';
  margin-left: 0.42rem;
  opacity: 0.45;
}
.h-news-flash__title {
  max-width: 19rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.h-news-flash__arr {
  opacity: 0.55;
  transition: transform 0.16s ease, opacity 0.16s ease;
}
.h-news-flash:hover .h-news-flash__arr {
  opacity: 1;
  transform: translateX(2px);
}

.h-live-dot {
  width: 8px; height: 8px; border-radius: 50%;
  background: #34d399; box-shadow: 0 0 10px rgba(52, 211, 153, 0.85);
  flex-shrink: 0; display: inline-block;
  animation: h-pulse 2.2s ease-in-out infinite;
}
@keyframes h-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.6; transform: scale(0.9); }
}

.h-hero__title {
  margin: 1.35rem 0 0;
  font-family: var(--font-display);
  font-size: clamp(2.15rem, 5.1vw, 4.15rem);
  font-weight: 900;
  line-height: 1.07;
  letter-spacing: -0.035em;
  color: #fff;
  text-shadow: 0 14px 48px rgba(0, 0, 0, 0.78);
}

.h-hero__title-accent {
  display: block;
  margin-top: 0.16rem;
  background: linear-gradient(95deg, #ffffff 0%, var(--acc-pale) 48%, #fde68a 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.h-hero__desc {
  margin: 1.25rem 0 0;
  max-width: 39rem;
  font-size: clamp(0.98rem, 1.3vw, 1.12rem);
  line-height: 1.72;
  color: rgba(238, 240, 248, 0.86);
  text-shadow: 0 4px 20px rgba(0, 0, 0, 0.8);
}

.h-hero__cta {
  margin-top: 2rem;
  display: flex; flex-wrap: wrap; justify-content: center; gap: 0.75rem;
}

.h-hero__meta {
  margin-top: 1.55rem;
  display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center;
  gap: 0.55rem 0.85rem;
  padding: 0.38rem 0.95rem 0.38rem 0.42rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(8, 9, 14, 0.62);
  backdrop-filter: blur(14px);
  font-size: 0.8rem; color: var(--site-text-2);
}

.h-meta-sep {
  width: 1px;
  height: 0.95rem;
  background: rgba(255, 255, 255, 0.12);
  flex-shrink: 0;
}

.h-ip-pill {
  display: inline-flex; align-items: center; gap: 0.42rem;
  padding: 0.32rem 0.75rem; border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background: rgba(255, 255, 255, 0.05);
  color: #f3f4f8; font-family: var(--font-mono); font-size: 0.77rem; font-weight: 600;
  cursor: pointer; transition: border-color 0.18s ease, background 0.18s ease;
}
.h-ip-pill:hover { border-color: rgba(var(--acc-rgb), 0.55); background: rgba(var(--acc-rgb), 0.18); }
.h-ip-pill .is-ok { color: #34d399; }

.h-meta-pill {
  display: inline-flex; align-items: center; gap: 0.45rem;
  font-family: var(--font-mono); font-size: 0.76rem; color: #dde1ef;
}
.h-meta-link {
  font-size: 0.78rem; font-weight: 600; color: #a7aec4;
  transition: color 0.15s ease;
}
.h-meta-link:hover { color: var(--acc-pale); }

/* World switcher dock */
.h-dock {
  display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6rem;
  padding: 0.5rem;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(8, 9, 14, 0.78);
  backdrop-filter: blur(20px);
  box-shadow: 0 22px 56px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.07);
}

.h-dock__item {
  display: inline-flex; align-items: center; gap: 0.68rem;
  padding: 0.5rem 0.92rem 0.5rem 0.54rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.03);
  cursor: pointer; text-align: left;
  transition: border-color 0.18s ease, background 0.18s ease, transform 0.16s ease, box-shadow 0.18s ease;
}
.h-dock__item:hover {
  border-color: color-mix(in srgb, var(--w-acc, var(--acc)) 48%, transparent);
  background: rgba(255, 255, 255, 0.07);
  transform: translateY(-2px);
}
.h-dock__item.is-active {
  border-color: color-mix(in srgb, var(--w-acc, var(--acc)) 70%, #fff 15%);
  background: color-mix(in srgb, var(--w-acc, var(--acc)) 22%, rgba(12, 13, 20, 0.9));
  box-shadow: 0 8px 28px -6px color-mix(in srgb, var(--w-acc, var(--acc)) 55%, transparent);
}

.h-dock__icon {
  width: 2.35rem; height: 2.35rem; border-radius: 11px; overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #12141e;
  display: flex; align-items: center; justify-content: center;
  font-weight: 800; color: var(--acc-pale); flex-shrink: 0;
}
.h-dock__icon img { width: 100%; height: 100%; object-fit: cover; }
.h-dock__info { display: flex; flex-direction: column; }
.h-dock__name { font-size: 0.85rem; font-weight: 700; color: #fff; line-height: 1.15; }
.h-dock__status {
  margin-top: 0.18rem; display: inline-flex; align-items: center; gap: 0.35rem;
  font-family: var(--font-mono); font-size: 0.69rem; color: var(--site-text-muted);
}
.h-dock__dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.is-online { color: #6ee7b7; }
.is-offline { color: #f87171; }
.is-maint { color: #fde047; }

/* Cascading 3-chevron scroll indicator */
.h-hero__scroll {
  position: absolute;
  bottom: 1.15rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 0.4rem 0.9rem;
}
.h-chev {
  display: block;
  width: 11px;
  height: 11px;
  border-right: 1.8px solid rgba(255, 255, 255, 0.78);
  border-bottom: 1.8px solid rgba(255, 255, 255, 0.78);
  transform: rotate(45deg);
  opacity: 0.18;
  animation: h-chev-wave 1.5s ease-in-out infinite;
}
.h-chev--1 { animation-delay: 0s; }
.h-chev--2 { animation-delay: 0.22s; }
.h-chev--3 { animation-delay: 0.44s; }
@keyframes h-chev-wave {
  0%, 100% { opacity: 0.16; transform: rotate(45deg) translate(0, 0); }
  45% { opacity: 0.95; border-color: var(--acc-pale); transform: rotate(45deg) translate(2px, 2px); }
}

/* ═══════════════════════ 2. WORLDS (GENSHIN-INSPIRED CINEMA STRIPS) ═══════════════════════ */
.h-sec--worlds {
  padding-bottom: 3.5rem;
}

.h-strip-skel {
  height: 220px;
  border-radius: 20px;
}

.h-strips {
  display: flex;
  flex-direction: column;
  width: 100%;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.h-strip {
  position: relative;
  width: 100%;
  min-height: 245px;
  display: flex;
  align-items: center;
  cursor: pointer;
  overflow: visible;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  background: #07080d;
  transition: z-index 0s;
}
.h-strip:last-child { border-bottom: 0; }
.h-strip:hover { z-index: 6; }

.h-strip__media {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.h-strip__bg {
  position: absolute;
  inset: -4px;
  background-size: cover;
  background-position: center;
  filter: saturate(0.75) brightness(0.62);
  transform: scale(1);
  transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), filter 0.45s ease;
}
.h-strip:hover .h-strip__bg,
.h-strips.is-single .h-strip.is-active .h-strip__bg {
  filter: saturate(1.12) brightness(0.92);
}
.h-strip:hover .h-strip__bg {
  transform: scale(1.06);
  filter: saturate(1.18) brightness(1.02);
}

.h-strip__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(6, 7, 12, 0.86) 0%, rgba(6, 7, 12, 0.56) 45%, rgba(6, 7, 12, 0.42) 72%, rgba(6, 7, 12, 0.78) 100%);
  transition: opacity 0.4s ease;
}
.h-strip:hover .h-strip__veil {
  opacity: 0.78;
}

.h-strip__tint {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse 60% 100% at 72% 50%, color-mix(in srgb, var(--w-acc, var(--acc)) 34%, transparent), transparent 72%);
  opacity: 0.35;
  transition: opacity 0.45s ease;
}
.h-strip:hover .h-strip__tint {
  opacity: 0.95;
}

/* Signature Genshin-style illuminated inner border frame on hover */
.h-strip__frame {
  position: absolute;
  inset: 10px 14px;
  border-radius: 6px;
  border: 1.5px solid color-mix(in srgb, var(--w-acc, var(--acc)) 78%, #ffffff 35%);
  box-shadow: inset 0 0 28px color-mix(in srgb, var(--w-acc, var(--acc)) 22%, transparent);
  opacity: 0;
  transform: scale(0.992);
  pointer-events: none;
  z-index: 3;
  transition: opacity 0.34s ease, transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}
.h-strip:hover .h-strip__frame {
  opacity: 1;
  transform: scale(1);
}

/* Pop-out Voxel Guardian Hero (slides in from right & pops slightly above top edge!) */
.h-strip__hero-wrap {
  position: absolute;
  right: max(3%, calc((100vw - 1480px) / 2 + 1rem));
  bottom: 0;
  height: 295px;
  width: 270px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  pointer-events: none;
  z-index: 4;
  overflow: visible;
}

.h-strip__hero {
  max-height: 295px;
  width: auto;
  object-fit: contain;
  filter: drop-shadow(0 18px 34px rgba(0, 0, 0, 0.78)) drop-shadow(0 0 24px color-mix(in srgb, var(--w-acc, var(--acc)) 38%, transparent));
  opacity: 0;
  transform: translate3d(38px, 10px, 0) scale(0.95);
  transition: opacity 0.42s cubic-bezier(0.22, 1, 0.36, 1), transform 0.48s cubic-bezier(0.16, 1, 0.3, 1), filter 0.4s ease;
}

/* When only 1 world is public, hero gently peeks at rest and surges forward vividly on hover */
.h-strips.is-single .h-strip__hero {
  opacity: 0.78;
  transform: translate3d(14px, 4px, 0) scale(0.98);
}

.h-strip:hover .h-strip__hero {
  opacity: 1;
  transform: translate3d(0, -6px, 0) scale(1.03);
  filter: drop-shadow(0 24px 40px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 34px color-mix(in srgb, var(--w-acc, var(--acc)) 58%, transparent));
}

.h-strip__inner {
  position: relative;
  z-index: 5;
  display: grid;
  grid-template-columns: minmax(0, 270px) minmax(0, 1fr) minmax(0, 230px);
  align-items: center;
  gap: 1.5rem;
  padding-top: 1.85rem;
  padding-bottom: 1.85rem;
  padding-right: clamp(1rem, 16vw, 17rem);
}

.h-strip__left {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
}

.h-strip__icon {
  width: 3.35rem;
  height: 3.35rem;
  border-radius: 14px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--w-acc, var(--acc)) 45%, rgba(255, 255, 255, 0.16));
  background: rgba(12, 13, 20, 0.85);
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-size: 1.2rem;
  font-weight: 800;
  color: var(--w-acc, var(--acc-pale));
  flex-shrink: 0;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.55);
}
.h-strip__icon img { width: 100%; height: 100%; object-fit: cover; }

.h-strip__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  align-items: center;
}

.h-status--inline {
  position: static;
  padding: 0.2rem 0.58rem;
}

.h-strip__center {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  min-width: 0;
}

/* Subtle architectural diamond crest behind the world title */
.h-strip__diamond {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 5.4rem;
  height: 5.4rem;
  border: 1px solid color-mix(in srgb, var(--w-acc, var(--acc)) 45%, rgba(255, 255, 255, 0.2));
  transform: translate(-50%, -50%) rotate(45deg) scale(0.92);
  opacity: 0.32;
  pointer-events: none;
  transition: transform 0.5s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.4s ease;
}
.h-strip:hover .h-strip__diamond {
  opacity: 0.72;
  transform: translate(-50%, -50%) rotate(45deg) scale(1.06);
}

.h-strip__name {
  position: relative;
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.35rem, 2.5vw, 2.05rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #fff;
  text-shadow: 0 8px 28px rgba(0, 0, 0, 0.75);
}

.h-strip__underline {
  position: relative;
  display: block;
  width: 9rem;
  height: 2px;
  margin-top: 0.45rem;
  border-radius: 999px;
  background: linear-gradient(90deg, transparent, var(--w-acc, var(--acc)), #fde68a, var(--w-acc, var(--acc)), transparent);
  transform: scaleX(0.32);
  opacity: 0.55;
  transition: transform 0.42s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s ease;
}
.h-strip:hover .h-strip__underline {
  transform: scaleX(1.2);
  opacity: 1;
}

.h-strip__desc {
  position: relative;
  margin: 0.5rem 0 0;
  max-width: 30rem;
  font-size: 0.86rem;
  line-height: 1.55;
  color: rgba(232, 236, 248, 0.78);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.h-strip__actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.45rem;
}

.h-strip__ip {
  padding: 0.28rem 0.68rem;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(8, 9, 15, 0.72);
  backdrop-filter: blur(8px);
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: #dce0ec;
  cursor: pointer;
  transition: border-color 0.16s ease, color 0.16s ease;
}
.h-strip__ip:hover {
  border-color: color-mix(in srgb, var(--w-acc, var(--acc)) 65%, transparent);
  color: #fff;
}

.h-strip__btn {
  padding: 0.48rem 1.05rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(12, 13, 22, 0.78);
  backdrop-filter: blur(8px);
  font-size: 0.8rem;
  font-weight: 700;
  color: #f3f4f8;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.18s ease, border-color 0.18s ease, transform 0.15s ease;
}
.h-strip__btn:hover,
.h-strip__btn.is-active {
  border-color: color-mix(in srgb, var(--w-acc, var(--acc)) 72%, #fff 12%);
  background: color-mix(in srgb, var(--w-acc, var(--acc)) 28%, rgba(10, 11, 18, 0.9));
  color: #fff;
}

/* Coming Soon atmospheric strip */
.h-strip--soon {
  min-height: 150px;
  cursor: default;
}
.h-strip__bg--soon {
  background:
    radial-gradient(ellipse 65% 80% at 50% 50%, rgba(var(--acc-rgb), 0.12), transparent 70%),
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.015) 0 18px, transparent 18px 36px),
    #06070c;
  filter: none !important;
  transform: none !important;
}
.h-strip__veil--soon {
  background: linear-gradient(90deg, rgba(5, 6, 9, 0.85), rgba(5, 6, 9, 0.25), rgba(5, 6, 9, 0.85));
}
.h-strip__inner--soon {
  grid-template-columns: 1fr;
  padding-right: 1rem;
  padding-top: 2rem;
  padding-bottom: 2rem;
}
.h-strip__diamond--soon {
  width: 3.4rem;
  height: 3.4rem;
  border-color: rgba(255, 255, 255, 0.14);
}
.h-strip__soon-title {
  position: relative;
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.15rem, 1.8vw, 1.45rem);
  font-weight: 700;
  letter-spacing: 0.04em;
  color: rgba(255, 255, 255, 0.42);
}
.h-strip__soon-sub {
  position: relative;
  margin: 0.42rem 0 0;
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: rgba(255, 255, 255, 0.34);
}

@media (max-width: 1100px) {
  .h-strip__hero-wrap { display: none; }
  .h-strip__inner {
    grid-template-columns: 1fr;
    text-align: center;
    padding-right: 1rem;
    gap: 0.9rem;
  }
  .h-strip__left { justify-content: center; }
  .h-strip__actions { flex-direction: row; justify-content: center; align-items: center; }
}

.h-status {
  position: absolute; top: 0.9rem; right: 0.9rem; z-index: 2;
  display: inline-flex; align-items: center; gap: 0.38rem;
  padding: 0.3rem 0.7rem; border-radius: 999px;
  background: rgba(5, 6, 9, 0.8); border: 1px solid rgba(255, 255, 255, 0.11);
  backdrop-filter: blur(8px);
  font-family: var(--font-mono); font-size: 0.69rem; font-weight: 700;
}
.h-status.h-status--inline {
  position: static;
  top: auto;
  right: auto;
  padding: 0.2rem 0.58rem;
}
.h-status__dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.h-chip {
  padding: 0.16rem 0.56rem; border-radius: 999px;
  background: rgba(255, 255, 255, 0.09);
  font-family: var(--font-mono); font-size: 0.67rem; font-weight: 600; color: #dce0ec;
}
.h-chip--acc {
  background: color-mix(in srgb, var(--w-acc, var(--acc)) 24%, rgba(0, 0, 0, 0.5));
  border: 1px solid color-mix(in srgb, var(--w-acc, var(--acc)) 45%, transparent);
  color: #fff;
}
.h-world__addr:hover { border-color: var(--w-acc, var(--acc)); color: #fff; }
.h-world__bar { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
.h-world__bar-fill {
  height: 100%; border-radius: 999px;
  background: linear-gradient(90deg, var(--w-acc, var(--acc)), #34d399);
  transition: width 0.5s ease;
}
.h-world__btn {
  margin-top: auto; width: 100%; padding: 0.78rem;
  border-radius: 13px; border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.05); color: #f0f2f8;
  font-weight: 700; font-size: 0.9rem; cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease, filter 0.16s ease;
}
.h-world__btn:hover { background: rgba(255, 255, 255, 0.1); border-color: var(--w-acc, var(--acc)); }
.h-world__btn.is-active {
  border-color: rgba(255, 255, 255, 0.22);
  background: linear-gradient(180deg, var(--acc-soft), var(--acc) 55%, var(--acc-deep));
  color: var(--acc-contrast);
  box-shadow: 0 10px 26px -8px rgba(var(--acc-rgb), 0.65);
}

/* ═══════════════════════ 3. GALLERY ═══════════════════════ */
.h-gallery {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 175px; gap: 0.85rem;
}
.h-gcell {
  position: relative; border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 18px; overflow: hidden; padding: 0; background: #0d0e14; cursor: pointer;
  transition: border-color 0.2s ease, transform 0.2s ease;
}
.h-gcell--0 { grid-column: span 2; grid-row: span 2; }
.h-gcell--3 { grid-column: span 2; }
.h-gcell:hover { border-color: rgba(var(--acc-rgb), 0.55); transform: translateY(-2px); }
.h-gstack { position: relative; width: 100%; height: 100%; }
.h-glayer {
  position: absolute; inset: 0; opacity: 0; transform: scale(1.04);
  transition: opacity 0.85s ease, transform 0.85s ease;
}
.h-glayer.is-active { opacity: 1; transform: scale(1); }
.h-glayer img { width: 100%; height: 100%; object-fit: cover; }
.h-gzoom {
  position: absolute; right: 0.7rem; bottom: 0.7rem;
  width: 2.2rem; height: 2.2rem; border-radius: 11px;
  background: rgba(6, 7, 10, 0.78); border: 1px solid rgba(255, 255, 255, 0.14);
  color: #fff; display: grid; place-items: center;
  opacity: 0; transform: scale(0.9); transition: opacity 0.2s ease, transform 0.2s ease;
}
.h-gcell:hover .h-gzoom { opacity: 1; transform: scale(1); }

.h-lightbox {
  position: fixed; inset: 0; z-index: 150;
  background: rgba(4, 5, 8, 0.9); backdrop-filter: blur(16px);
  display: grid; place-items: center; padding: 2rem;
}
.h-lightbox__img {
  max-width: min(94vw, 1280px); max-height: 88vh;
  border-radius: 18px; border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.8);
}
.h-lightbox__close {
  position: fixed; top: 1.4rem; right: 1.4rem;
  width: 2.8rem; height: 2.8rem; border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(14, 15, 22, 0.86);
  color: #fff; display: grid; place-items: center; cursor: pointer;
}
.h-lb-enter-active, .h-lb-leave-active { transition: opacity 0.2s ease; }
.h-lb-enter-from, .h-lb-leave-to { opacity: 0; }

/* ═══════════════════════ 4. STEPS ═══════════════════════ */
.h-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.15rem; }
.h-step {
  position: relative; overflow: hidden;
  display: flex; flex-direction: column;
  padding: 1.75rem; border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.085);
  background: #0b0c12;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
  transition: border-color 0.2s ease, transform 0.2s ease;
}
.h-step:hover { border-color: rgba(var(--acc-rgb), 0.42); transform: translateY(-3px); }
.h-step--accent {
  border-color: rgba(var(--acc-rgb), 0.42);
  background: radial-gradient(ellipse 90% 70% at 50% 0%, rgba(var(--acc-rgb), 0.2), transparent 72%), #0c0d15;
}
.h-step__wm {
  position: absolute; right: 1.1rem; top: 0.5rem;
  font-family: var(--font-display); font-size: 4.5rem; font-weight: 900; line-height: 1;
  color: rgba(255, 255, 255, 0.035); pointer-events: none;
}
.h-step__badge {
  display: inline-grid; place-items: center; width: 2.35rem; height: 2.35rem; border-radius: 11px;
  background: rgba(var(--acc-rgb), 0.16); border: 1px solid rgba(var(--acc-rgb), 0.36);
  color: var(--acc-pale); font-family: var(--font-mono); font-size: 0.82rem; font-weight: 700;
}
.h-step__title { margin: 1.1rem 0 0; font-family: var(--font-display); font-size: 1.05rem; font-weight: 700; color: #fff; }
.h-step__desc { margin: 0.55rem 0 1.3rem; font-size: 0.9rem; line-height: 1.65; color: var(--site-text-muted); flex: 1; }
.h-step__link { width: fit-content; font-size: 0.86rem; font-weight: 700; color: var(--acc-pale); transition: color 0.15s ease; }
.h-step__link:hover { color: #fff; }
.h-step__ip {
  width: fit-content; padding: 0.36rem 0.78rem; border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.11); background: rgba(255, 255, 255, 0.04);
  font-family: var(--font-mono); font-size: 0.76rem; color: var(--site-text-2); cursor: pointer;
}
.h-step__ip:hover { border-color: rgba(var(--acc-rgb), 0.5); color: #fff; }

/* ═══════════════════════ 5. STATS BAR ═══════════════════════ */
.h-stats-bar {
  position: relative;
  display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  border-radius: 22px; border: 1px solid rgba(255, 255, 255, 0.09);
  background:
    radial-gradient(ellipse 60% 100% at 50% 0%, rgba(var(--acc-rgb), 0.16), transparent 75%),
    #0a0b11;
  overflow: hidden;
  box-shadow: 0 22px 58px rgba(0, 0, 0, 0.5);
}
.h-stat {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 1.7rem 1rem; border-right: 1px solid rgba(255, 255, 255, 0.06); text-align: center;
}
.h-stat:last-child { border-right: 0; }
.h-stat__val {
  display: inline-flex; align-items: center; gap: 0.5rem;
  font-family: var(--font-display); font-size: clamp(1.45rem, 2.6vw, 2.1rem);
  font-weight: 800; color: #fff; font-variant-numeric: tabular-nums;
}
.h-stat--live .h-stat__val { color: #6ee7b7; }
.h-stat__lbl {
  margin-top: 0.42rem; font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700;
  text-transform: uppercase; letter-spacing: 0.12em; color: var(--site-text-dim);
}

/* ═══════════════════════ 6. INTERACTIVE LAUNCHER SHOWCASE ═══════════════════════ */
.h-launcher {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
  gap: 2.2rem;
  align-items: center;
  padding: 2.5rem;
  border-radius: 26px;
  border: 1px solid rgba(var(--acc-rgb), 0.34);
  background: #0b0c13;
  box-shadow: 0 30px 76px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
/* CRITICAL: out-of-flow glow so it NEVER consumes a CSS Grid cell */
.h-launcher__glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background:
    radial-gradient(ellipse 65% 80% at 12% 0%, rgba(var(--acc-rgb), 0.25), transparent 65%),
    radial-gradient(ellipse 55% 70% at 95% 100%, rgba(var(--site-gold-rgb), 0.12), transparent 65%);
}
.h-launcher__left,
.h-launcher__right {
  position: relative;
  z-index: 1;
  min-width: 0;
}
.h-launcher__title {
  margin: 0.35rem 0 0; font-family: var(--font-display);
  font-size: clamp(1.5rem, 2.8vw, 2.2rem); font-weight: 800; line-height: 1.14; color: #fff;
}
.h-launcher__desc { margin: 0.85rem 0 0; font-size: 0.95rem; line-height: 1.68; color: var(--site-text-2); }
.h-launcher__list { list-style: none; margin: 1.35rem 0 0; padding: 0; display: grid; gap: 0.68rem; }
.h-launcher__list li { display: flex; align-items: center; gap: 0.68rem; font-size: 0.9rem; color: #e4e7f2; }
.h-launcher__check {
  width: 1.5rem; height: 1.5rem; border-radius: 8px;
  background: rgba(var(--acc-rgb), 0.2); border: 1px solid rgba(var(--acc-rgb), 0.4);
  color: var(--acc-pale); display: grid; place-items: center; flex-shrink: 0;
}

/* Interactive Desktop Launcher Window */
.h-lwin {
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(7, 8, 13, 0.9);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.h-lwin__bar {
  display: flex; align-items: center; justify-content: space-between; gap: 0.6rem;
  padding: 0.65rem 0.9rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
}
.h-lwin__dots { display: flex; gap: 6px; }
.h-lwin__dots span { width: 9px; height: 9px; border-radius: 50%; background: rgba(255, 255, 255, 0.18); }
.h-lwin__dots span:first-child { background: #f87171; }
.h-lwin__dots span:nth-child(2) { background: #fbbf24; }
.h-lwin__dots span:nth-child(3) { background: #34d399; }
.h-lwin__caption { font-family: var(--font-mono); font-size: 0.7rem; color: var(--site-text-muted); }
.h-lwin__os { display: flex; gap: 3px; padding: 2px; border-radius: 8px; background: rgba(255, 255, 255, 0.05); }
.h-lwin__os-btn {
  padding: 0.18rem 0.48rem; border-radius: 6px; border: 0; background: transparent;
  font-family: var(--font-mono); font-size: 0.66rem; font-weight: 700; color: var(--site-text-muted); cursor: pointer;
}
.h-lwin__os-btn.is-on { background: rgba(var(--acc-rgb), 0.3); color: #fff; }

.h-lwin__tabs {
  display: flex; gap: 0.35rem; overflow-x: auto; scrollbar-width: none;
  padding: 0.5rem 0.8rem; border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.h-lwin__tabs::-webkit-scrollbar { display: none; }
.h-lwin__tab {
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.3rem 0.62rem; border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.07); background: rgba(255, 255, 255, 0.03);
  font-size: 0.74rem; font-weight: 700; color: var(--site-text-muted); white-space: nowrap; cursor: pointer;
}
.h-lwin__tab img { width: 15px; height: 15px; border-radius: 4px; object-fit: cover; }
.h-lwin__tab.is-on {
  border-color: rgba(var(--acc-rgb), 0.5);
  background: rgba(var(--acc-rgb), 0.18);
  color: #fff;
}

.h-lwin__preview {
  position: relative; height: 118px;
  background-size: cover; background-position: center;
  display: flex; align-items: flex-end; padding: 0.85rem 1rem;
}
.h-lwin__preview-veil {
  position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(7, 8, 13, 0.15) 0%, rgba(7, 8, 13, 0.92) 100%);
}
.h-lwin__preview-info { position: relative; z-index: 1; }
.h-lwin__srv-tag { font-family: var(--font-mono); font-size: 0.66rem; color: var(--acc-pale); }
.h-lwin__srv-name { font-family: var(--font-display); font-size: 1rem; font-weight: 800; color: #fff; margin-top: 2px; }

.h-lwin__body { padding: 0.95rem 1.1rem 1.15rem; display: flex; flex-direction: column; gap: 0.85rem; }
.h-lwin__sync { display: flex; flex-direction: column; gap: 0.42rem; }
.h-lwin__sync-row {
  display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
  font-family: var(--font-mono); font-size: 0.68rem; color: var(--site-text-muted);
}
.h-lwin__ready-pill { color: #6ee7b7; font-weight: 700; text-transform: uppercase; }
.h-lwin__track { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.h-lwin__track-fill { width: 100%; height: 100%; background: linear-gradient(90deg, var(--acc), #34d399); }

.h-launcher__btn { width: 100%; }
.h-launcher__note { margin: 0; text-align: center; font-size: 0.8rem; color: var(--site-text-muted); }
.h-launcher__note a { color: var(--acc-pale); font-weight: 700; }
.h-launcher__note a:hover { color: #fff; }

/* ═══════════════════════ 7. TOP NATIONS ═══════════════════════ */
.h-nations-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.15rem; }
.h-nation {
  position: relative; overflow: hidden;
  padding: 1.5rem; border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.085);
  background:
    radial-gradient(ellipse 90% 60% at 15% 0%, color-mix(in srgb, var(--nc, #8b5cf6) 20%, transparent), transparent 72%),
    #0b0c12;
  display: flex; flex-direction: column; gap: 0.65rem;
  transition: transform 0.2s ease, border-color 0.2s ease;
}
.h-nation::before {
  content: ""; position: absolute; top: 0; left: 0; right: 0; height: 3px;
  background: var(--nc, var(--acc));
}
.h-nation:hover {
  transform: translateY(-3px);
  border-color: color-mix(in srgb, var(--nc, #8b5cf6) 52%, rgba(255, 255, 255, 0.14));
}
.h-nation--skel { min-height: 150px; justify-content: center; }
.h-nation__top { display: flex; align-items: center; justify-content: space-between; }
.h-rank {
  display: inline-grid; place-items: center; padding: 0.22rem 0.62rem; border-radius: 9px;
  font-family: var(--font-mono); font-size: 0.76rem; font-weight: 800;
  background: rgba(255, 255, 255, 0.08); color: #e4e7f2;
}
.h-rank--1 { background: linear-gradient(135deg, #fde68a, #f59e0b); color: #2b1800; }
.h-rank--2 { background: linear-gradient(135deg, #f1f5f9, #94a3b8); color: #0f172a; }
.h-rank--3 { background: linear-gradient(135deg, #fdba74, #c26d2d); color: #261204; }
.h-nation__tag { font-family: var(--font-mono); font-size: 0.78rem; font-weight: 700; color: var(--nc, var(--acc-pale)); }
.h-nation__title { font-family: var(--font-display); font-size: 1.12rem; font-weight: 800; color: #fff; transition: color 0.15s ease; }
.h-nation__title:hover { color: var(--nc, var(--acc-pale)); }
.h-nation__meta { display: flex; align-items: center; gap: 0.45rem; font-size: 0.84rem; color: var(--site-text-muted); }
.h-dot { opacity: 0.4; }
.h-nation__bar { margin-top: 0.4rem; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
.h-nation__bar-fill { height: 100%; border-radius: 999px; background: var(--nc, var(--acc)); }

/* ═══════════════════════ 8. SERVER PULSE / PODIUM ═══════════════════════ */
.h-pulse {
  position: relative;
  padding: 1.85rem; border-radius: 24px;
  border: 1px solid rgba(255, 255, 255, 0.085);
  background: #0b0c12;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
}
.h-pulse__head {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;
  gap: 1rem; margin-bottom: 1.6rem;
}
.h-pulse__title { font-family: var(--font-display); font-size: 1.05rem; font-weight: 800; color: #fff; }
.h-pulse__tabs {
  display: flex; flex-wrap: wrap; gap: 0.35rem; padding: 0.25rem;
  border-radius: 13px; border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.03);
}
.h-ptab {
  padding: 0.42rem 0.85rem; border-radius: 9px; border: 0; background: transparent;
  color: var(--site-text-muted); font-size: 0.82rem; font-weight: 700; cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.h-ptab:hover { color: #fff; }
.h-ptab.is-active { background: rgba(var(--acc-rgb), 0.24); color: #fff; }

.h-podium {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end;
  gap: 1rem; max-width: 760px; margin: 0 auto 1.5rem;
}
.h-pod {
  display: flex; flex-direction: column; align-items: center;
  padding: 1.35rem 1rem 1rem; border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.025);
  text-align: center; transition: transform 0.18s ease, border-color 0.18s ease;
}
.h-pod:hover { transform: translateY(-3px); border-color: rgba(var(--acc-rgb), 0.4); }
.h-pod--1 {
  padding-top: 1.75rem;
  border-color: rgba(var(--site-gold-rgb), 0.48);
  background: radial-gradient(ellipse 90% 80% at 50% 0%, rgba(var(--site-gold-rgb), 0.18), transparent 72%), rgba(255, 255, 255, 0.03);
  box-shadow: 0 18px 46px rgba(245, 185, 66, 0.14);
}
.h-pod__crown { font-size: 1.45rem; line-height: 1; }
.h-pod__ava {
  width: 52px; height: 52px; margin-top: 0.65rem; border-radius: 12px;
  image-rendering: pixelated; border: 1px solid rgba(255, 255, 255, 0.16); background: #141620;
}
.h-pod--1 .h-pod__ava { width: 64px; height: 64px; border-color: rgba(var(--site-gold-rgb), 0.65); }
.h-pod__nick {
  margin-top: 0.7rem; font-weight: 800; font-size: 0.96rem; color: #fff;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.h-pod__val { margin-top: 0.25rem; font-family: var(--font-mono); font-size: 0.84rem; font-weight: 700; color: var(--acc-pale); }
.h-pod--1 .h-pod__val { color: #fde68a; }
.h-pod__pedestal { margin-top: 0.75rem; font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700; color: var(--site-text-dim); }

.h-plist { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.4rem; }
.h-prow {
  display: flex; align-items: center; gap: 0.75rem; padding: 0.62rem 0.9rem;
  border-radius: 12px; background: rgba(255, 255, 255, 0.025); border: 1px solid rgba(255, 255, 255, 0.05);
  transition: background 0.15s ease;
}
.h-prow:hover { background: rgba(255, 255, 255, 0.045); }
.h-prow__rank { width: 1.7rem; font-family: var(--font-mono); font-size: 0.8rem; font-weight: 700; color: var(--site-text-dim); text-align: center; }
.h-prow__ava { width: 28px; height: 28px; border-radius: 7px; image-rendering: pixelated; background: #141620; }
.h-prow__nick { font-weight: 700; font-size: 0.9rem; color: #f0f2f8; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.h-prow__nick:hover { color: var(--acc-pale); }
.h-prow__val { font-family: var(--font-mono); font-size: 0.84rem; font-weight: 700; color: var(--acc-pale); }

/* ═══════════════════════ 9. FEATURES ═══════════════════════ */
.h-feat-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.15rem; }
.h-feat {
  position: relative; overflow: hidden;
  padding: 1.6rem; border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.028), rgba(11, 12, 18, 0.96));
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.4);
  transition: transform 0.2s ease, border-color 0.2s ease;
}
.h-feat:hover { transform: translateY(-3px); border-color: rgba(var(--acc-rgb), 0.42); }
.h-feat__top { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 1.05rem; }
.h-feat__idx { font-family: var(--font-mono); font-size: 0.65rem; font-weight: 700; letter-spacing: 0.14em; color: rgba(255, 255, 255, 0.22); }
.h-feat__ic {
  width: 2.85rem; height: 2.85rem; border-radius: 13px;
  display: grid; place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.h-ic--violet { background: rgba(139, 92, 246, 0.15); color: #c4b5fd; }
.h-ic--sky    { background: rgba(56, 189, 248, 0.15); color: #7dd3fc; }
.h-ic--green  { background: rgba(52, 211, 153, 0.15); color: #6ee7b7; }
.h-ic--amber  { background: rgba(245, 185, 66, 0.15); color: #fde68a; }
.h-ic--rose   { background: rgba(244, 63, 94, 0.15);  color: #fda4af; }
.h-ic--indigo { background: rgba(99, 102, 241, 0.15); color: #a5b4fc; }
.h-feat__title { margin: 0; font-family: var(--font-display); font-size: 1rem; font-weight: 700; color: #fff; }
.h-feat__desc { margin: 0.55rem 0 0; font-size: 0.89rem; line-height: 1.62; color: var(--site-text-muted); }

/* ═══════════════════════ 10. GAMEPLAY ═══════════════════════ */
.h-gp-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.1rem; }
.h-gp {
  position: relative; overflow: hidden;
  padding: 1.65rem 1.45rem; border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.085);
  background: #0b0c12;
  transition: transform 0.2s ease, border-color 0.2s ease;
}
.h-gp:hover { transform: translateY(-4px); }
.h-gp--red    { --gpc: 248, 113, 113; }
.h-gp--amber  { --gpc: 245, 185, 66; }
.h-gp--cyan   { --gpc: 56, 189, 248; }
.h-gp--violet { --gpc: 167, 139, 250; }
.h-gp::before {
  content: ""; position: absolute; inset: 0;
  background: radial-gradient(ellipse 90% 60% at 20% 0%, rgba(var(--gpc), 0.2), transparent 68%);
  pointer-events: none;
}
.h-gp:hover { border-color: rgba(var(--gpc), 0.5); }
.h-gp__roman {
  position: absolute; top: 1rem; right: 1.15rem;
  font-family: var(--font-display); font-size: 1.8rem; font-weight: 900;
  color: rgba(var(--gpc), 0.12); pointer-events: none;
}
.h-gp__ic {
  position: relative; width: 3rem; height: 3rem; border-radius: 14px;
  background: rgba(var(--gpc), 0.15); border: 1px solid rgba(var(--gpc), 0.34);
  color: rgb(var(--gpc)); display: grid; place-items: center; margin-bottom: 1.1rem;
}
.h-gp__title { position: relative; margin: 0; font-family: var(--font-display); font-size: 1rem; font-weight: 700; color: #fff; }
.h-gp__desc { position: relative; margin: 0.55rem 0 0; font-size: 0.88rem; line-height: 1.62; color: var(--site-text-muted); }

/* ═══════════════════════ 11. INTERACTIVE BATTLE PASS ═══════════════════════ */
.h-bp {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  align-items: center;
  gap: 2.2rem;
  padding: 2.5rem;
  border-radius: 26px;
  border: 1px solid rgba(var(--site-gold-rgb), 0.36);
  background: #0c0c12;
  box-shadow: 0 28px 72px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
/* CRITICAL: out-of-flow glow */
.h-bp__glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background:
    radial-gradient(ellipse 65% 85% at 88% 50%, rgba(var(--site-gold-rgb), 0.22), transparent 65%),
    radial-gradient(ellipse 55% 75% at 10% 0%, rgba(var(--acc-rgb), 0.16), transparent 65%);
}
.h-bp__body,
.h-bp__track {
  position: relative;
  z-index: 1;
  min-width: 0;
}
.h-bp__title {
  margin: 0.35rem 0 0; font-family: var(--font-display);
  font-size: clamp(1.45rem, 2.8vw, 2.15rem); font-weight: 800; color: #fff;
}
.h-bp__desc { margin: 0.75rem 0 1.45rem; font-size: 0.95rem; line-height: 1.65; color: var(--site-text-2); }
.h-bp__btn {
  display: inline-flex; align-items: center; gap: 0.5rem;
  padding: 0.82rem 1.5rem; border-radius: 13px;
  background: linear-gradient(180deg, #fde68a, #f5b942 55%, #d98f1a);
  color: #1e1300; font-weight: 800; font-size: 0.92rem;
  box-shadow: 0 12px 30px -6px rgba(245, 185, 66, 0.55);
  transition: transform 0.16s ease, filter 0.16s ease;
}
.h-bp__btn:hover { filter: brightness(1.06); transform: translateY(-2px); }

/* Interactive Tier Track */
.h-bp__track {
  padding: 1.25rem;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(7, 8, 12, 0.82);
  backdrop-filter: blur(12px);
  display: flex; flex-direction: column; gap: 0.9rem;
}
.h-bp__track-head {
  display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
  font-family: var(--font-mono); font-size: 0.68rem; font-weight: 700; letter-spacing: 0.12em;
  color: var(--site-text-dim);
}
.h-bp__track-xp { color: #fde68a; letter-spacing: 0.02em; }

.h-bp__tiers {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.55rem;
}
.h-bp__tier {
  display: flex; flex-direction: column; align-items: center; gap: 0.4rem;
  padding: 0.7rem 0.45rem; border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  cursor: pointer;
  transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
}
.h-bp__tier:hover { transform: translateY(-2px); }
.h-bp__tier.is-on.is-free {
  border-color: rgba(var(--acc-rgb), 0.6);
  background: rgba(var(--acc-rgb), 0.16);
}
.h-bp__tier.is-on.is-prem {
  border-color: rgba(var(--site-gold-rgb), 0.68);
  background: rgba(var(--site-gold-rgb), 0.16);
  box-shadow: 0 10px 26px -10px rgba(var(--site-gold-rgb), 0.55);
}
.h-bp__tier-tag {
  font-family: var(--font-mono); font-size: 0.58rem; font-weight: 800;
  padding: 0.1rem 0.38rem; border-radius: 999px;
  background: rgba(255, 255, 255, 0.08); color: var(--site-text-2);
}
.h-bp__tier.is-prem .h-bp__tier-tag { background: rgba(var(--site-gold-rgb), 0.22); color: #fde68a; }
.h-bp__tier-ic { font-size: 1.55rem; line-height: 1.1; }
.h-bp__tier-lvl { font-family: var(--font-mono); font-size: 0.68rem; font-weight: 700; color: #e4e7f2; }

.h-bp__spotlight {
  display: flex; align-items: center; gap: 0.8rem;
  padding: 0.75rem 0.95rem; border-radius: 13px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.035);
}
.h-bp__spotlight-ic { font-size: 1.45rem; }
.h-bp__spotlight-txt { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.h-bp__spotlight-txt strong { font-size: 0.88rem; color: #fff; }
.h-bp__spotlight-txt span { font-size: 0.76rem; color: var(--site-text-muted); }
.h-bp__spotlight-lvl {
  font-family: var(--font-mono); font-size: 0.72rem; font-weight: 800;
  color: #fde68a; padding: 0.2rem 0.55rem; border-radius: 8px;
  background: rgba(var(--site-gold-rgb), 0.15);
}

/* ═══════════════════════ 12. SHOP SHOWCASE ═══════════════════════ */
.h-shop-perks { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.65rem; margin-bottom: 1.75rem; }
.h-perk {
  display: inline-flex; align-items: center; gap: 0.45rem;
  padding: 0.42rem 0.85rem; border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.03);
  font-size: 0.82rem; font-weight: 600; color: var(--site-text-2);
}
.h-shop-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.1rem; }
.h-shop-card {
  position: relative; display: flex; flex-direction: column;
  border-radius: 20px; overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08); background: #0b0c12;
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}
.h-shop-card:hover {
  transform: translateY(-4px); border-color: rgba(var(--site-gold-rgb), 0.48);
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.55);
}
.h-shop-card__media {
  position: relative; aspect-ratio: 4 / 3;
  background: radial-gradient(circle at 50% 45%, rgba(var(--acc-rgb), 0.16), #08090e 75%);
  display: grid; place-items: center; padding: 1rem; overflow: hidden;
}
.h-shop-card__media img { max-height: 100%; max-width: 100%; object-fit: contain; transition: transform 0.3s ease; }
.h-shop-card:hover .h-shop-card__media img { transform: scale(1.06); }
.h-shop-card__ph { font-size: 2.4rem; color: rgba(var(--site-gold-rgb), 0.5); }
.h-shop-card__disc {
  position: absolute; top: 0.7rem; right: 0.7rem;
  padding: 0.22rem 0.55rem; border-radius: 8px;
  background: #f5b942; color: #1c1200; font-family: var(--font-mono); font-size: 0.72rem; font-weight: 800;
}
.h-shop-card__body { display: flex; flex-direction: column; gap: 0.55rem; padding: 1.1rem 1.15rem 1.2rem; flex: 1; }
.h-shop-card__name { margin: 0; font-weight: 800; font-size: 0.98rem; color: #fff; }
.h-shop-card__desc { margin: 0; font-size: 0.82rem; line-height: 1.5; color: var(--site-text-muted); flex: 1; }
.h-shop-card__foot {
  margin-top: 0.5rem; padding-top: 0.75rem; border-top: 1px solid rgba(255, 255, 255, 0.06);
  display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
}
.h-shop-card__price { display: flex; align-items: baseline; gap: 0.45rem; font-family: var(--font-mono); }
.h-shop-card__cur { font-size: 1rem; font-weight: 800; color: #fde68a; }
.h-shop-card__old { font-size: 0.76rem; color: var(--site-text-dim); text-decoration: line-through; }
.h-shop-card__buy { font-size: 0.8rem; font-weight: 700; color: var(--acc-pale); }

/* ═══════════════════════ 13. TOP DONORS ═══════════════════════ */
.h-donors { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.7rem; }
.h-donor {
  display: inline-flex; align-items: center; gap: 0.6rem;
  padding: 0.52rem 0.9rem 0.52rem 0.55rem; border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.08); background: #0b0c12;
}
.h-donor--1 { border-color: rgba(245, 185, 66, 0.48); background: rgba(245, 185, 66, 0.08); }
.h-donor--2 { border-color: rgba(203, 213, 225, 0.35); }
.h-donor--3 { border-color: rgba(234, 155, 92, 0.38); }
.h-donor__rank {
  width: 1.55rem; height: 1.55rem; border-radius: 7px; background: rgba(255, 255, 255, 0.07);
  display: grid; place-items: center; font-family: var(--font-mono); font-size: 0.74rem; font-weight: 800; color: var(--site-text-2);
}
.h-donor--1 .h-donor__rank { background: #f5b942; color: #1c1200; }
.h-donor__ava { width: 24px; height: 24px; border-radius: 6px; image-rendering: pixelated; }
.h-donor__nick { font-weight: 700; font-size: 0.88rem; color: #fff; }
.h-donor__sum { font-family: var(--font-mono); font-size: 0.8rem; font-weight: 700; color: #fde68a; }

/* ═══════════════════════ 14. THANKS BOARD ═══════════════════════ */
.h-helpers { display: flex; flex-wrap: wrap; justify-content: center; gap: 1.15rem; }
.h-helper {
  position: relative; display: flex; align-items: center; gap: 1.15rem;
  max-width: 34rem; width: 100%; padding: 1.4rem 1.55rem;
  border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.09); background: #0b0c12;
}
.h-helper__head {
  position: relative; width: 4rem; height: 4rem; flex-shrink: 0;
  border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.14); background: #141620; display: block;
}
.h-helper__head img { width: 100%; height: 100%; border-radius: 13px; image-rendering: pixelated; }
.h-helper__badge {
  position: absolute; right: -6px; bottom: -6px;
  width: 1.65rem; height: 1.65rem; border-radius: 999px;
  background: #0b0c12; border: 1px solid rgba(255, 255, 255, 0.14);
  display: grid; place-items: center; font-size: 0.85rem;
}
.h-helper__nick { font-family: var(--font-display); font-size: 1rem; font-weight: 800; color: #fff; }
.h-helper__nick:hover { color: var(--acc-pale); }
.h-helper__what { margin: 0.25rem 0 0; font-size: 0.86rem; font-weight: 700; color: var(--acc-pale); }
.h-helper__detail { margin: 0.35rem 0 0; font-size: 0.85rem; line-height: 1.55; color: var(--site-text-muted); }

/* ═══════════════════════ 15. FAQ ═══════════════════════ */
.h-faq { display: flex; flex-direction: column; gap: 0.65rem; }
.h-faq__item {
  border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); background: #0b0c12;
  transition: border-color 0.2s ease, background 0.2s ease;
}
.h-faq__item.is-open { border-color: rgba(var(--acc-rgb), 0.42); background: rgba(var(--acc-rgb), 0.07); }
.h-faq__q {
  width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 1rem;
  padding: 1.12rem 1.35rem; border: 0; background: transparent;
  color: #f3f4f8; font-weight: 700; font-size: 0.96rem; text-align: left; cursor: pointer;
}
.h-faq__chev { width: 18px; height: 18px; flex-shrink: 0; color: var(--site-text-muted); transition: transform 0.22s ease, color 0.22s ease; }
.h-faq__item.is-open .h-faq__chev { transform: rotate(180deg); color: var(--acc-pale); }
.h-faq__a-wrap { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.26s ease; }
.h-faq__item.is-open .h-faq__a-wrap { grid-template-rows: 1fr; }
.h-faq__a {
  overflow: hidden; margin: 0; padding: 0 1.35rem;
  font-size: 0.9rem; line-height: 1.68; color: var(--site-text-2); transition: padding-bottom 0.26s ease;
}
.h-faq__item.is-open .h-faq__a { padding-bottom: 1.2rem; }

/* ═══════════════════════ 16. FINAL CTA ═══════════════════════ */
.h-cta {
  position: relative;
  overflow: hidden;
  text-align: center;
  padding: 3.6rem 2rem;
  border-radius: 28px;
  border: 1px solid rgba(var(--acc-rgb), 0.34);
  background: #0a0b12;
  box-shadow: 0 32px 84px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
/* CRITICAL: out-of-flow glow */
.h-cta__glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background:
    radial-gradient(ellipse 75% 85% at 50% 0%, rgba(var(--acc-rgb), 0.28), transparent 68%),
    radial-gradient(ellipse 50% 60% at 85% 100%, rgba(var(--site-gold-rgb), 0.14), transparent 65%);
}
.h-cta__inner { position: relative; z-index: 1; }
.h-cta__title {
  margin: 0.4rem auto 0; max-width: 38rem;
  font-family: var(--font-display); font-size: clamp(1.6rem, 3.4vw, 2.55rem);
  font-weight: 900; line-height: 1.12; color: #fff;
}
.h-cta__desc { margin: 0.9rem auto 0; max-width: 34rem; font-size: 0.98rem; line-height: 1.65; color: var(--site-text-2); }
.h-cta__actions { margin-top: 2rem; display: flex; flex-wrap: wrap; justify-content: center; gap: 0.75rem; }
.h-cta__links {
  margin-top: 1.8rem; display: flex; flex-wrap: wrap; justify-content: center;
  gap: 0.4rem 0.7rem; font-size: 0.84rem; color: var(--site-text-muted);
}
.h-cta__links a:hover { color: #fff; }

/* ═══════════════════════ RESPONSIVE ═══════════════════════ */
@media (max-width: 1024px) {
  .h-gp-grid, .h-shop-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .h-launcher, .h-bp { grid-template-columns: 1fr; padding: 1.85rem; }
  .h-gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 165px; }
  .h-gcell--0 { grid-column: span 2; grid-row: span 2; }
  .h-gcell--3 { grid-column: span 1; }
}

@media (max-width: 820px) {
  .h-steps, .h-nations-grid, .h-feat-grid { grid-template-columns: 1fr; }
  .h-podium { grid-template-columns: 1fr; }
  .h-pod--1 { order: -1; }
}

@media (max-width: 600px) {
  .h-sec { padding: 3.1rem 0; }
  .h-hero { padding: 6.4rem 0 3.5rem; min-height: auto; }
  .h-gp-grid, .h-shop-grid { grid-template-columns: 1fr; }
  .h-bp__tiers { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .h-gallery { grid-template-columns: 1fr; grid-auto-rows: 190px; }
  .h-gcell--0 { grid-column: span 1; grid-row: span 1; }
  .h-stats-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .h-stat { border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
  .h-cta { padding: 2.4rem 1.3rem; }
  .h-pulse { padding: 1.2rem; }
}

@media (prefers-reduced-motion: reduce) {
  .h-in, [data-reveal] { animation: none !important; opacity: 1 !important; transform: none !important; transition: none !important; }
  .h-live-dot, .h-hero__scroll { animation: none !important; }
}
</style>
