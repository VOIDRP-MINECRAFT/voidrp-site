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
import { worldBannerUrl, worldIconUrl, worldHeroUrl, worldTag, resolveServerAccent, isTechService, isUpcomingWorld, worldTeaserInfo } from '../data/worldVisuals.js'
import { publicPaletteOpen } from '../stores/publicPalette'
import { playSlotClick, playXpChime } from '../services/voidSfx'
import VoidPlayerSkin3D from '../components/VoidPlayerSkin3D.vue'
import { handlePlayerHeadError } from '../services/playerSkin3d'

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
  serverState.list
    .filter((s) => !isTechService(s))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
)

const totalOnline = computed(() => {
  let any = false
  let sum = 0
  for (const s of servers.value) {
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
  if (isUpcomingWorld(s)) {
    const info = worldTeaserInfo(s, locale.value)
    return { label: info.badge, cls: 'is-soon' }
  }
  if (s.maintenance) return { label: t('servers.maintenance'), cls: 'is-maint' }
  return s.status?.online
    ? { label: t('servers.online'), cls: 'is-online' }
    : { label: t('servers.offline'), cls: 'is-offline' }
}

function worldStatusShort(s) {
  if (isUpcomingWorld(s)) return worldTeaserInfo(s, locale.value).badge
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
  playXpChime()
  if (s.slug !== serverState.activeSlug) setActiveServer(s.slug)
}

const ipCopied = ref(false)
const copiedWorldSlug = ref('')
function copyIp() {
  navigator.clipboard?.writeText(serverAddress.value).then(() => {
    playXpChime()
    ipCopied.value = true
    setTimeout(() => { ipCopied.value = false }, 2000)
  })
}
function copyWorldIp(s) {
  navigator.clipboard?.writeText(worldAddress(s)).then(() => {
    playXpChime()
    copiedWorldSlug.value = s.slug
    setTimeout(() => { if (copiedWorldSlug.value === s.slug) copiedWorldSlug.value = '' }, 1800)
  })
}

function selectHotbarSlot(idx, withSound = false) {
  if (activeHotbarSlot.value === idx) return
  activeHotbarSlot.value = idx
  if (withSound) playSlotClick()
}

// ── Interactive Launcher Mockup state & Smart Mobile/PC CTA ──────────────────
const isLinuxDesktop = typeof navigator !== 'undefined' && /Linux/i.test(navigator.userAgent) && !/Android/i.test(navigator.userAgent)
const launcherOs = ref(isLinuxDesktop ? 'linux' : 'win')

const isMobileDevice = ref(
  typeof window !== 'undefined'
    ? (window.innerWidth < 768 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''))
    : false,
)
const pcLinkCopied = ref(false)
function updateMobileFlag() {
  if (typeof window === 'undefined') return
  isMobileDevice.value = window.innerWidth < 768 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
}
async function shareOrCopyPcLink() {
  const url = `${window.location.origin}/#launcher`
  if (navigator.share) {
    try {
      await navigator.share({
        title: 'VoidRP Launcher',
        text: isEn.value ? 'Open on your PC to download the VoidRP Launcher' : 'Открой на компьютере, чтобы скачать лаунчер VoidRP',
        url,
      })
      return
    } catch {
      // User cancelled or share unavailable — fallback to clipboard copy
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    pcLinkCopied.value = true
    setTimeout(() => { pcLinkCopied.value = false }, 2200)
  } catch { /* clipboard blocked */ }
}

// ── Interactive Battle Pass Preview tiers ──────────────────────────────────
const activeBpTier = ref(2)
const activeHotbarSlot = ref(0)

const hotbarItems = computed(() => [
  {
    key: '1',
    code: 'SYS · 01',
    color: '#c4b5fd',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22"><path d="M4 4h3v3h2V4h6v3h2V4h3v7h-2v9H6v-9H4V4Zm6 9v7h4v-7h-4Z"/></svg>',
    title: t('features.nations'),
    rarity: isEn.value ? '✦ Mythic Mechanics · Geopolitics' : '✦ Мифическая механика · Геополитика',
    lore: t('features.nationsDesc'),
    stat: isEn.value ? '+ Territory Control · Treasury · Officers' : '+ Контроль территорий · Казна · Офицеры',
    to: '/nations',
    cta: isEn.value ? 'Open Nations →' : 'Открыть державы →',
  },
  {
    key: '2',
    code: 'SYS · 02',
    color: '#7dd3fc',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22"><path d="M12 2 4 5.5v6c0 5.4 3.4 9.8 8 11.5 4.6-1.7 8-6.1 8-11.5v-6L12 2Zm0 4.2 4 1.8v3.6c0 3.2-1.8 5.9-4 7.1-2.2-1.2-4-3.9-4-7.1V8l4-1.8Z"/></svg>',
    title: t('features.alliances'),
    rarity: isEn.value ? '✦ Epic Pact · Diplomacy' : '✦ Эпический пакт · Дипломатия',
    lore: t('features.alliancesDesc'),
    stat: isEn.value ? '+ Military Blocks · Trade Unions' : '+ Военные блоки · Торговые союзы',
    to: '/alliances',
    cta: isEn.value ? 'Open Alliances →' : 'Открыть альянсы →',
  },
  {
    key: '3',
    code: 'SYS · 03',
    color: '#6ee7b7',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22"><polygon points="12,2 20,9 12,22 4,9"/></svg>',
    title: t('features.economy'),
    rarity: isEn.value ? '✦ Live Exchange · Player Market' : '✦ Живая биржа · Экономика игроков',
    lore: t('features.economyDesc'),
    stat: isEn.value ? '+ Order Book · Real Supply & Demand' : '+ Стакан ордеров · Реальный спрос и цены',
    to: '/market',
    cta: isEn.value ? 'Open Market →' : 'Открыть биржу →',
  },
  {
    key: '4',
    code: 'SYS · 04',
    color: '#fde047',
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="22" height="22"><circle cx="12" cy="12" r="9"/><polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" fill="currentColor" stroke="none"/></svg>',
    title: t('features.map'),
    rarity: isEn.value ? '✦ Arcane Atlas · BlueMap 3D' : '✦ Атлас мира · BlueMap 3D',
    lore: t('features.mapDesc'),
    stat: isEn.value ? '+ Real-Time 3D Voxel World View' : '+ Живой 3D-рендер построек прямо в браузере',
    href: mapUrl.value,
    cta: isEn.value ? 'Launch 3D Map ↗' : 'Открыть 3D-карту ↗',
  },
  {
    key: '5',
    code: 'SYS · 05',
    color: '#fda4af',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22"><rect x="7" y="3" width="10" height="10" rx="1"/><path d="M4 15h16v6H4z"/></svg>',
    title: t('features.profiles'),
    rarity: isEn.value ? '✦ Hero Dossier · 3D Skins' : '✦ Досье героя · 3D-скины',
    lore: t('features.profilesDesc'),
    stat: isEn.value ? '+ Achievements · Nation Crest · Stats' : '+ Статистика · Герб державы · Прогресс эпох',
    to: '/players/top',
    cta: isEn.value ? 'Top Players →' : 'Зал славы игроков →',
  },
  {
    key: '6',
    code: 'SYS · 06',
    color: '#a5b4fc',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22"><path d="M10 2h4l.6 2.6 2.2.9 2.3-1.4 2.8 2.8-1.4 2.3.9 2.2L24 12v4l-2.6.6-.9 2.2 1.4 2.3-2.8 2.8-2.3-1.4-2.2.9L14 24h-4l-.6-2.6-2.2-.9-2.3 1.4-2.8-2.8 1.4-2.3-.9-2.2L0 14v-4l2.6-.6.9-2.2-1.4-2.3 2.8-2.8 2.3 1.4 2.2-.9L10 2Zm2 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/></svg>',
    title: t('features.design'),
    rarity: isEn.value ? '✦ 320+ Modpack · NeoForge' : '✦ Сборка 320+ модов · NeoForge',
    lore: t('features.designDesc'),
    stat: isEn.value ? '+ Create · Magic · RPG · Custom HUD' : '+ Create · Магия · RPG · Единый стиль',
    to: '/mods',
    cta: isEn.value ? 'Explore Modpack →' : 'Список модов →',
  },
])
const bpPreviewTiers = computed(() => [
  {
    lvl: '05',
    tag: 'FREE',
    color: '#34d399',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><polygon points="12,2 20,7 20,17 12,22 4,17 4,7" opacity="0.24"/><path d="M12 4 18.5 8v8L12 20 5.5 16V8L12 4Zm0 3.2L8.4 9.4v5.2l3.6 2.2 3.6-2.2V9.4L12 7.2Z"/></svg>',
    name: isEn.value ? 'VoidCoin Pouch' : 'Мешочек VoidCoin',
    sub: isEn.value ? 'In-game currency boost' : 'Стартовый бонус валюты',
  },
  {
    lvl: '15',
    tag: 'FREE',
    color: '#38bdf8',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><path d="M13 2 4 14h6l-1 8 11-13h-6l-1-7Z"/></svg>',
    name: isEn.value ? 'Arcane Trail' : 'Аркановый след',
    sub: isEn.value ? 'Particle aura in hub & world' : 'Эффект частиц при движении',
  },
  {
    lvl: '30',
    tag: 'PREMIUM',
    color: '#c084fc',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><path d="M12 10 3 5l2 9 4-1 3 5 3-5 4 1 2-9-9 5Z"/></svg>',
    name: isEn.value ? 'Abyssal Wings (CPM)' : 'Крылья Бездны (CPM)',
    sub: isEn.value ? '3D animated back cosmetic' : 'Анимированная 3D-косметика',
  },
  {
    lvl: '50',
    tag: 'PREMIUM',
    color: '#fde047',
    svg: '<svg viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><path d="m3 7 4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7Zm2.5 13h13v2h-13v-2Z"/></svg>',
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
  handlePlayerHeadError(e.target, nick)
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

  // Crisp square Minecraft portal pixel sparks
  const particles = Array.from({ length: 42 }, () => ({
    x: Math.random(),
    y: Math.random(),
    sz: 2 + Math.floor(Math.random() * 3.5),
    vy: 0.0002 + Math.random() * 0.00042,
    vx: (Math.random() - 0.5) * 0.00016,
    phase: Math.random() * Math.PI * 2,
    gold: Math.random() < 0.32,
  }))

  // Floating 3D isometric Minecraft voxel blocks
  const voxelCubes = Array.from({ length: 11 }, (_, idx) => ({
    x: (idx < 5 ? 0.04 + Math.random() * 0.22 : 0.74 + Math.random() * 0.22),
    y: Math.random(),
    size: 8 + Math.random() * 11,
    vy: 0.00009 + Math.random() * 0.00018,
    phase: Math.random() * Math.PI * 2,
    gold: idx % 3 === 0,
  }))

  function drawIsoVoxel(cx, cy, r, rgbStr, alpha) {
    const dx = r * 0.866
    const dy = r * 0.5
    ctx.save()
    // Top face (brightest)
    ctx.fillStyle = `rgba(${rgbStr}, ${alpha * 0.52})`
    ctx.beginPath()
    ctx.moveTo(cx, cy - r)
    ctx.lineTo(cx + dx, cy - dy)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx - dx, cy - dy)
    ctx.closePath()
    ctx.fill()

    // Left face (medium obsidian)
    ctx.fillStyle = `rgba(${rgbStr}, ${alpha * 0.3})`
    ctx.beginPath()
    ctx.moveTo(cx - dx, cy - dy)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx, cy + r)
    ctx.lineTo(cx - dx, cy + dy)
    ctx.closePath()
    ctx.fill()

    // Right face (deep shadow)
    ctx.fillStyle = `rgba(12, 13, 22, ${alpha * 0.72})`
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + dx, cy - dy)
    ctx.lineTo(cx + dx, cy + dy)
    ctx.lineTo(cx, cy + r)
    ctx.closePath()
    ctx.fill()

    // Crisp voxel edge highlight
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.28})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cx - dx, cy - dy)
    ctx.lineTo(cx, cy - r)
    ctx.lineTo(cx + dx, cy - dy)
    ctx.lineTo(cx, cy)
    ctx.closePath()
    ctx.stroke()
    ctx.restore()
  }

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

    // 1. Floating 3D isometric voxel blocks on flanks
    for (const c of voxelCubes) {
      c.y -= c.vy
      if (c.y < -0.08) c.y = 1.08
      const bobX = Math.sin(ts * 0.0008 + c.phase) * 10
      const bobY = Math.cos(ts * 0.001 + c.phase) * 6
      const al = 0.26 + 0.26 * (0.5 + 0.5 * Math.sin(ts * 0.0011 + c.phase))
      const col = c.gold ? '245, 185, 66' : emberRgb
      drawIsoVoxel(c.x * w + bobX, c.y * h + bobY, c.size, col, al)
    }

    // 2. Square Minecraft portal pixel sparks
    for (const p of particles) {
      p.y -= p.vy
      p.x += p.vx + Math.sin(ts * 0.0006 + p.phase) * 0.00008
      if (p.y < -0.04) {
        p.y = 1.04
        p.x = Math.random()
      }
      if (p.x < -0.02) p.x = 1.02
      if (p.x > 1.02) p.x = -0.02

      const alpha = 0.28 + 0.48 * (0.5 + 0.5 * Math.sin(ts * 0.0017 + p.phase))
      const px = Math.round(p.x * w)
      const py = Math.round(p.y * h)
      const color = p.gold ? `245, 185, 66` : emberRgb

      // Outer pixel aura
      ctx.fillStyle = `rgba(${color}, ${alpha * 0.28})`
      ctx.fillRect(px - p.sz, py - p.sz, p.sz * 3, p.sz * 3)
      // Inner crisp pixel core
      ctx.fillStyle = `rgba(${color}, ${alpha * 0.92})`
      ctx.fillRect(px, py, p.sz, p.sz)
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.85})`
      ctx.fillRect(px, py, Math.max(1, p.sz - 1), Math.max(1, p.sz - 1))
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

const heroStageKey = ref(0)
function onPortalBreach() {
  heroStageKey.value += 1
}

function onKeyDown(e) {
  if (e.key === 'Escape' && activeShot.value) {
    activeShot.value = null
    return
  }
  if (publicPaletteOpen.value || e.ctrlKey || e.metaKey || e.altKey) return
  const tag = (e.target?.tagName || '').toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return
  if (e.key >= '1' && e.key <= '6') {
    selectHotbarSlot(Number(e.key) - 1, true)
  }
}

onMounted(async () => {
  window.addEventListener('voidrp:portal-breach', onPortalBreach)
  refreshEmberAccent()
  if (FX_ENABLED) {
    initAtmosphere()
    initParallax()
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', updateMobileFlag)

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
  window.removeEventListener('voidrp:portal-breach', onPortalBreach)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('resize', updateMobileFlag)
  fxCleanups.forEach((fn) => fn())
  fxCleanups = []
  statsObserver?.disconnect()
  stopGalleryRotation()
})
</script>

<template>
  <div class="h-root">
    <!-- ═══════════════════════ 1. HERO (3D MULTI-LAYER DIORAMA COVER) ═══════════════════════ -->
    <section ref="heroEl" class="h-hero">
      <div :key="`bg-${heroStageKey}`" class="h-hero__bg h-hero__bg--zoom" aria-hidden="true">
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

      <!-- Rotating Mystical Arcane Voxel Seal behind center typography -->
      <div class="h-hero__seal" aria-hidden="true">
        <svg viewBox="0 0 520 520" fill="none">
          <circle cx="260" cy="260" r="236" stroke="currentColor" stroke-width="1" stroke-dasharray="6 10" opacity="0.55" />
          <rect x="94" y="94" width="332" height="332" rx="18" stroke="currentColor" stroke-width="1" opacity="0.38" />
          <rect x="94" y="94" width="332" height="332" rx="18" stroke="currentColor" stroke-width="1" opacity="0.38" transform="rotate(45 260 260)" />
          <circle cx="260" cy="260" r="154" stroke="currentColor" stroke-width="1" stroke-dasharray="2 8" opacity="0.45" />
        </svg>
      </div>

      <!-- 3D Foreground Parallax Voxel Flanks (move counter to background for true 3D diorama depth!) -->
      <div class="h-hero__flank h-hero__flank--left" aria-hidden="true">
        <img src="/worlds/voxel-explore.webp" alt="" class="h-hero__prop h-hero__prop--1" />
        <span class="h-hero__shard h-hero__shard--a" />
      </div>
      <div class="h-hero__flank h-hero__flank--right" aria-hidden="true">
        <img src="/worlds/voxel-portal.webp" alt="" class="h-hero__prop h-hero__prop--2" />
        <span class="h-hero__shard h-hero__shard--b" />
      </div>

      <div :key="`stage-${heroStageKey}`" class="container-shell h-hero__inner">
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

          <!-- Smart Auth & Device-Aware Hero Actions -->
          <div class="h-hero__cta h-in h-in-3">
            <template v-if="!isAuthenticated">
              <RouterLink to="/register" class="h-btn-primary">
                <span>{{ t('hero.createAccount') }}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="16" height="16"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-6-6 6 6-6 6"/></svg>
              </RouterLink>
              <button
                v-if="isMobileDevice"
                type="button"
                class="h-btn-secondary"
                @click="shareOrCopyPcLink"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                <span>{{ pcLinkCopied ? (isEn ? 'Link copied ✓' : 'Ссылка скопирована ✓') : (isEn ? 'Send link to PC' : 'Ссылка для ПК') }}</span>
              </button>
              <a
                v-else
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
              <RouterLink v-if="isMobileDevice" to="/profile" class="h-btn-primary">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path stroke-linecap="round" stroke-linejoin="round" d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                <span>{{ t('auth.profile') }}</span>
              </RouterLink>
              <a
                v-else
                :href="siteConfig.launcherPortableUrl"
                target="_blank"
                rel="noreferrer"
                class="h-btn-primary"
                @click="trackLauncherDownload"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16"><path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
                <span>{{ t('hero.downloadLauncher') }}</span>
              </a>

              <button
                v-if="isMobileDevice"
                type="button"
                class="h-btn-secondary"
                @click="shareOrCopyPcLink"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                <span>{{ pcLinkCopied ? (isEn ? 'Link copied ✓' : 'Ссылка скопирована ✓') : (isEn ? 'Send link to PC' : 'Ссылка для ПК') }}</span>
              </button>
              <RouterLink v-else to="/profile" class="h-btn-secondary">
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
              <span class="mc-ping" aria-hidden="true"><i /><i /><i /><i /><i /></span>
              <span>{{ ipCopied ? t('hero.copied') : serverAddress }}</span>
              <svg v-if="!ipCopied" viewBox="0 0 20 20" fill="currentColor" width="12" height="12" opacity="0.65"><path d="M8 3a1 1 0 011-1h2a1 1 0 110 2H9a1 1 0 01-1-1z"/><path d="M6 3a2 2 0 00-2 2v11a2 2 0 002 2h8a2 2 0 002-2V5a2 2 0 00-2-2 3 3 0 01-3 3H9a3 3 0 01-3-3z"/></svg>
              <svg v-else viewBox="0 0 20 20" fill="currentColor" width="12" height="12" class="is-ok"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>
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

      <!-- Cascading 3-chevron scroll indicator + Carved Voxel Seam -->
      <a href="#worlds" class="h-hero__scroll" aria-label="Scroll down">
        <span class="h-chev h-chev--1" />
        <span class="h-chev h-chev--2" />
        <span class="h-chev h-chev--3" />
      </a>
      <div class="h-hero__seam" aria-hidden="true">
        <span class="h-hero__seam-line" />
        <span class="h-hero__seam-gem" />
        <span class="h-hero__seam-line" />
      </div>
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
              <div v-if="worldTeaserInfo(s, locale)" class="h-strip__teaser-pills">
                <span
                  v-for="item in worldTeaserInfo(s, locale).highlights"
                  :key="item.title"
                  class="h-strip__teaser-pill"
                >
                  {{ item.title }}
                </span>
              </div>
            </div>

            <div class="h-strip__actions" @click.stop>
              <template v-if="isUpcomingWorld(s)">
                <a
                  :href="siteConfig.telegramUrl"
                  target="_blank"
                  rel="noopener"
                  class="h-strip__btn h-strip__btn--teaser"
                >
                  {{ isEn ? 'Launch alerts in TG' : 'Анонс в Telegram' }}
                </a>
                <RouterLink :to="`/status/${s.slug}`" class="h-strip__ip h-strip__ip--link">
                  <span>{{ isEn ? 'World details →' : 'О мире и статус →' }}</span>
                </RouterLink>
              </template>
              <template v-else>
                <button type="button" class="h-strip__ip" @click="copyWorldIp(s)">
                  <span class="mc-ping" aria-hidden="true"><i /><i /><i /><i /><i /></span>
                  <span>{{ copiedWorldSlug === s.slug ? t('hero.copied') : worldAddress(s) }}</span>
                </button>
                <button
                  type="button"
                  class="h-strip__btn"
                  :class="{ 'is-active': activeServer?.slug === s.slug }"
                  @click="chooseWorld(s)"
                >
                  {{ activeServer?.slug === s.slug ? t('homeWorlds.current') : t('homeWorlds.choose') }}
                </button>
              </template>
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

    <!-- ═══════════════════════ 3. GALLERY (MINECRAFT HUD VIEWFINDER) ═══════════════════════ -->
    <section v-if="screenshots.length" class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('gallery.kicker') }}</span>
          <h2 class="h-h2 h-h2--ornate">{{ t('gallery.title') }}</h2>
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
            <span class="h-ghud-tag" aria-hidden="true">F2 · SHOT_0{{ i + 1 }}</span>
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

    <!-- ═══════════════════════ 4. STEPS (MINECRAFT ADVANCEMENTS QUEST CHAIN) ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('steps.kicker') }}</span>
          <h2 class="h-h2 h-h2--ornate">{{ t('steps.title') }}</h2>
        </header>

        <div class="h-steps" data-reveal>
          <div class="h-steps__rail" aria-hidden="true" />

          <div class="h-step void-glare void-corners">
            <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
            <span class="h-step__wm" aria-hidden="true">01</span>
            <div class="h-step__head">
              <span class="mc-slot h-step__slot" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><rect x="7" y="3" width="10" height="9" rx="1"/><path d="M4 14h16v7H4z"/></svg>
              </span>
              <span class="h-step__xp">+100 XP · QUEST I</span>
            </div>
            <h3 class="h-step__title">{{ t('steps.s1title') }}</h3>
            <p class="h-step__desc">{{ t('steps.s1desc') }}</p>
            <RouterLink to="/register" class="h-step__link">{{ t('steps.s1link') }}</RouterLink>
          </div>

          <div class="h-step h-step--accent void-glare void-corners">
            <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
            <span class="h-step__wm" aria-hidden="true">02</span>
            <div class="h-step__head">
              <span class="mc-slot h-step__slot is-selected" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><path d="M11 3h2v10h4l-5 5-5-5h4V3ZM4 19h16v2H4v-2Z"/></svg>
              </span>
              <span class="h-step__xp h-step__xp--gold">+250 XP · QUEST II</span>
            </div>
            <h3 class="h-step__title">{{ t('steps.s2title') }}</h3>
            <p class="h-step__desc">{{ t('steps.s2desc') }}</p>
            <button
              v-if="isMobileDevice"
              type="button"
              class="h-step__link h-step__link--btn"
              @click="shareOrCopyPcLink"
            >{{ pcLinkCopied ? (isEn ? 'Link copied ✓' : 'Ссылка скопирована ✓') : (isEn ? 'Send link to PC →' : 'Отправить ссылку на ПК →') }}</button>
            <a
              v-else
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
            <div class="h-step__head">
              <span class="mc-slot h-step__slot" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20"><polygon points="12,2 21,7.5 21,16.5 12,22 3,16.5 3,7.5"/></svg>
              </span>
              <span class="h-step__xp h-step__xp--emerald">+500 XP · CHALLENGE!</span>
            </div>
            <h3 class="h-step__title">{{ t('steps.s3title') }}</h3>
            <p class="h-step__desc">{{ t('steps.s3desc') }}</p>
            <button type="button" class="h-step__ip" @click="copyIp">
              <span class="mc-ping" aria-hidden="true"><i /><i /><i /><i /><i /></span>
              <span>IP: {{ ipCopied ? t('hero.copied') : serverAddress }}</span>
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 5. STATS TELEMETRY PLAQUES ═══════════════════════ -->
    <section class="h-sec h-sec--tight">
      <div class="container-shell">
        <div class="h-stats-bar void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div v-if="showLiveOnline" class="h-stat h-stat--live">
            <span class="h-stat__ic" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><polygon points="12,2 20,9 12,22 4,9"/></svg>
            </span>
            <span class="h-stat__val"><span class="h-live-dot" aria-hidden="true" />{{ totalOnline }}</span>
            <span class="h-stat__lbl">{{ t('stats.online') }}</span>
          </div>
          <div class="h-stat">
            <span class="h-stat__ic" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><polygon points="12,2 21,7.5 21,16.5 12,22 3,16.5 3,7.5"/></svg>
            </span>
            <span class="h-stat__val">{{ servers.length || '—' }}</span>
            <span class="h-stat__lbl">{{ t('stats.servers') }}</span>
          </div>
          <div class="h-stat">
            <span class="h-stat__ic" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><rect x="7" y="3" width="10" height="9" rx="1"/><path d="M4 14h16v7H4z"/></svg>
            </span>
            <span ref="statPlayersEl" class="h-stat__val">—</span>
            <span class="h-stat__lbl">{{ t('stats.players') }}</span>
          </div>
          <div class="h-stat">
            <span class="h-stat__ic h-stat__ic--gold" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><path d="m3 7 4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7Z"/></svg>
            </span>
            <span ref="statNationsEl" class="h-stat__val">—</span>
            <span class="h-stat__lbl">{{ t('stats.nations') }}</span>
          </div>
          <div class="h-stat">
            <span class="h-stat__ic" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><path d="M10 2h4l1 3 3 1 3-1.5 2 2L21.5 9.5l1 3L25 14v2h-3l-1 3 1.5 2.5-2 2-3-1.5-3 1-1 3h-4l-1-3-3-1-3 1.5-2-2L3.5 19l-1-3H0v-2l2.5-1.5 1-3L2 6.5l2-2 3 1.5 3-1 1-3Z"/></svg>
            </span>
            <span class="h-stat__val">320+</span>
            <span class="h-stat__lbl">{{ t('stats.mods') }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 6. INTERACTIVE LAUNCHER SHOWCASE ═══════════════════════ -->
    <section id="launcher" class="h-sec">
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
                <div class="h-lwin__console" aria-hidden="true">
                  <span class="h-lwin__console-dot" />
                  <span class="h-lwin__console-txt">NeoForge {{ activeServer?.mc_version || '1.21.1' }} · 320 Mods · Ready</span>
                </div>
                <div class="h-lwin__sync">
                  <div class="h-lwin__sync-row">
                    <span>{{ launcherOs === 'win' ? 'Windows 10/11 · Portable / Setup' : 'Linux AppImage / .deb · CoreHost .NET 8' }}</span>
                    <span class="h-lwin__ready-pill">{{ t('launcher.ready') }}</span>
                  </div>
                  <div class="h-lwin__track"><div class="h-lwin__track-fill" /></div>
                </div>

                <button
                  v-if="isMobileDevice"
                  type="button"
                  class="h-btn-primary h-launcher__btn"
                  @click="shareOrCopyPcLink"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="17" height="17"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                  <span>{{ pcLinkCopied ? (isEn ? 'Copied — open on PC ✓' : 'Скопировано — открой на ПК ✓') : (isEn ? 'Send download link to PC' : 'Отправить ссылку на ПК') }}</span>
                </button>
                <a
                  v-else
                  :href="siteConfig.launcherPortableUrl"
                  target="_blank"
                  rel="noreferrer"
                  class="h-btn-primary h-launcher__btn"
                  @click="trackLauncherDownload"
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" width="17" height="17"><path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
                  <span>{{ t('launcher.download') }} ({{ launcherOs === 'win' ? 'Windows' : 'Linux' }})</span>
                </a>
                <p v-if="isMobileDevice" class="h-launcher__note" style="margin-top:0.4rem">
                  {{ isEn ? 'PC launcher for Windows & Linux. Open this link on your computer to play.' : 'Лаунчер работает только на ПК (Windows / Linux). Отправь ссылку себе, чтобы открыть на компьютере.' }}
                </p>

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
            :class="`h-nation--r${i + 1}`"
            :style="{ '--nc': nationAccent(nation) }"
          >
            <div class="h-nation__top">
              <span class="h-rank" :class="`h-rank--${i + 1}`">
                <svg v-if="i === 0" viewBox="0 0 24 24" fill="currentColor" width="13" height="13"><path d="m3 7 4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7Z"/></svg>
                #{{ i + 1 }}
              </span>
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
            <div class="h-podium h-podium--3d">
              <RouterLink
                v-for="p in podium"
                :key="p.rank"
                :to="`/u/${p.minecraft_nickname}`"
                class="h-pod"
                :class="`h-pod--${p.rank}`"
              >
                <span class="h-pod__crown" :class="`is-c${p.rank}`" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22">
                    <path v-if="p.rank === 1" d="m3 7 4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7Zm2.5 13h13v2h-13v-2Z" />
                    <polygon v-else points="12,3 19,12 12,21 5,12" />
                  </svg>
                </span>
                <div class="h-pod__figure">
                  <VoidPlayerSkin3D
                    :nickname="p.minecraft_nickname"
                    :pose="p.rank === 3 ? 'left' : 'right'"
                    class="h-pod__body3d"
                  />
                </div>
                <div class="h-pod__block">
                  <span class="h-pod__rank-chip">#{{ p.rank }}</span>
                  <span class="h-pod__nick">{{ p.minecraft_nickname }}</span>
                  <span class="h-pod__val">{{ fmtStatValue(p, activeCat) }}</span>
                </div>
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

    <!-- ═══════════════════════ 9. FEATURES BENTO + MINECRAFT RPG HOTBAR ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('features.kicker') }}</span>
          <h2 class="h-h2 h-h2--ornate">{{ t('features.title') }}</h2>
        </header>

        <!-- Interactive Minecraft RPG Hotbar + Authentic #100010 Enchanted Item Tooltip -->
        <div class="h-hotbar-stage" data-reveal>
          <div class="mc-tooltip h-hotbar-tip">
            <div class="h-hotbar-tip__head">
              <div>
                <p class="mc-tooltip__title">{{ hotbarItems[activeHotbarSlot].title }}</p>
                <p class="mc-tooltip__ench">{{ hotbarItems[activeHotbarSlot].rarity }}</p>
              </div>
              <RouterLink
                v-if="hotbarItems[activeHotbarSlot].to"
                :to="hotbarItems[activeHotbarSlot].to"
                class="h-hotbar-tip__cta"
              >
                {{ hotbarItems[activeHotbarSlot].cta }}
              </RouterLink>
              <a
                v-else
                :href="hotbarItems[activeHotbarSlot].href"
                target="_blank"
                rel="noreferrer"
                class="h-hotbar-tip__cta"
              >
                {{ hotbarItems[activeHotbarSlot].cta }}
              </a>
            </div>
            <p class="mc-tooltip__lore">«{{ hotbarItems[activeHotbarSlot].lore }}»</p>
            <div class="mc-tooltip__stats">{{ hotbarItems[activeHotbarSlot].stat }}</div>
          </div>

          <div class="h-hotbar" role="tablist" aria-label="VoidRP Mechanics Hotbar">
            <button
              v-for="(slot, idx) in hotbarItems"
              :key="slot.key"
              type="button"
              role="tab"
              :aria-selected="activeHotbarSlot === idx"
              class="mc-slot h-hotbar__slot"
              :class="{ 'is-selected': activeHotbarSlot === idx }"
              @mouseenter="selectHotbarSlot(idx, false)"
              @click="selectHotbarSlot(idx, true)"
            >
              <span class="h-hotbar__key">{{ slot.key }}</span>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span class="h-hotbar__ic" :style="{ color: slot.color }" aria-hidden="true" v-html="slot.svg" />
            </button>
          </div>
        </div>

        <div class="h-feat-grid" data-reveal>
          <article class="h-feat void-glare" :data-hot="activeHotbarSlot === 0 ? '' : null" @mouseenter="activeHotbarSlot = 0">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--violet">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 01</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.nations') }}</h3>
            <p class="h-feat__desc">{{ t('features.nationsDesc') }}</p>
          </article>

          <article class="h-feat void-glare" :data-hot="activeHotbarSlot === 1 ? '' : null" @mouseenter="activeHotbarSlot = 1">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--sky">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 02</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.alliances') }}</h3>
            <p class="h-feat__desc">{{ t('features.alliancesDesc') }}</p>
          </article>

          <article class="h-feat void-glare" :data-hot="activeHotbarSlot === 2 ? '' : null" @mouseenter="activeHotbarSlot = 2">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 03</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.economy') }}</h3>
            <p class="h-feat__desc">{{ t('features.economyDesc') }}</p>
          </article>

          <article class="h-feat void-glare" :data-hot="activeHotbarSlot === 3 ? '' : null" @mouseenter="activeHotbarSlot = 3">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--amber">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 04</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.map') }}</h3>
            <p class="h-feat__desc">{{ t('features.mapDesc') }}</p>
          </article>

          <article class="h-feat void-glare" :data-hot="activeHotbarSlot === 4 ? '' : null" @mouseenter="activeHotbarSlot = 4">
            <div class="h-feat__top">
              <div class="h-feat__ic h-ic--rose">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path stroke-linecap="round" stroke-linejoin="round" d="M5.121 17.804A13.937 13.937 0 0112 16c2.5 0 4.847.655 6.879 1.804M15 10a3 3 0 11-6 0 3 3 0 016 0zm6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              </div>
              <span class="h-feat__idx">SYS · 05</span>
            </div>
            <h3 class="h-feat__title">{{ t('features.profiles') }}</h3>
            <p class="h-feat__desc">{{ t('features.profilesDesc') }}</p>
          </article>

          <article class="h-feat void-glare" :data-hot="activeHotbarSlot === 5 ? '' : null" @mouseenter="activeHotbarSlot = 5">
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

    <!-- ═══════════════════════ 10. GAMEPLAY PATHS (3D VOXEL ARTIFACTS) ═══════════════════════ -->
    <section class="h-sec">
      <div class="container-shell">
        <header class="h-head" data-reveal>
          <span class="section-kicker">{{ t('gameplay.kicker') }}</span>
          <h2 class="h-h2 h-h2--ornate">{{ t('gameplay.title') }}</h2>
        </header>

        <div class="h-gp-grid">
          <article class="h-gp h-gp--red void-glare" data-reveal data-delay="0">
            <span class="h-gp__roman" aria-hidden="true">I</span>
            <div class="h-gp__voxel">
              <img src="/worlds/voxel-war.webp" alt="" loading="lazy" decoding="async" />
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.war') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.warDesc') }}</p>
          </article>

          <article class="h-gp h-gp--amber void-glare" data-reveal data-delay="60">
            <span class="h-gp__roman" aria-hidden="true">II</span>
            <div class="h-gp__voxel">
              <img src="/worlds/voxel-build.webp" alt="" loading="lazy" decoding="async" />
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.build') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.buildDesc') }}</p>
          </article>

          <article class="h-gp h-gp--cyan void-glare" data-reveal data-delay="120">
            <span class="h-gp__roman" aria-hidden="true">III</span>
            <div class="h-gp__voxel">
              <img src="/worlds/voxel-explore.webp" alt="" loading="lazy" decoding="async" />
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.explore') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.exploreDesc') }}</p>
          </article>

          <article class="h-gp h-gp--violet void-glare" data-reveal data-delay="180">
            <span class="h-gp__roman" aria-hidden="true">IV</span>
            <div class="h-gp__voxel">
              <img src="/worlds/voxel-role.webp" alt="" loading="lazy" decoding="async" />
            </div>
            <h3 class="h-gp__title">{{ t('gameplay.role') }}</h3>
            <p class="h-gp__desc">{{ t('gameplay.roleDesc') }}</p>
          </article>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 11. INTERACTIVE BATTLE PASS TRACK (VOXEL CHEST + MC TOOLTIP) ═══════════════════════ -->
    <section v-if="feat('battlepass')" class="h-sec">
      <div class="container-shell">
        <div class="h-bp void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div class="h-bp__glow" aria-hidden="true" />

          <div class="h-bp__body">
            <div class="h-bp__hero-row">
              <img src="/worlds/voxel-chest.webp" alt="" class="h-bp__chest" loading="lazy" decoding="async" />
              <div>
                <span class="section-kicker section-kicker--gold">{{ t('battlepassTeaser.kicker') }}</span>
                <h2 class="h-bp__title">{{ t('battlepassTeaser.title') }}</h2>
              </div>
            </div>
            <p class="h-bp__desc">{{ t('battlepassTeaser.desc') }}</p>
            <!-- battlepassTeaser.link already contains → -->
            <RouterLink to="/battlepass" class="h-bp__btn">
              {{ t('battlepassTeaser.link') }}
            </RouterLink>
          </div>

          <!-- Interactive Seasonal Tier Track Preview (Minecraft Inventory Slots + Enchanted Tooltip) -->
          <div class="h-bp__track">
            <div class="h-bp__track-head">
              <span>SEASON REWARD TRACK</span>
              <span class="h-bp__track-xp">LVL {{ bpPreviewTiers[activeBpTier].lvl }} · {{ bpPreviewTiers[activeBpTier].tag }}</span>
            </div>

            <div class="h-bp__tiers">
              <button
                v-for="(tier, idx) in bpPreviewTiers"
                :key="tier.lvl"
                type="button"
                class="mc-slot h-bp__tier"
                :class="[{ 'is-selected is-on': activeBpTier === idx }, tier.tag === 'PREMIUM' ? 'is-prem' : 'is-free']"
                @mouseenter="activeBpTier = idx"
                @click="activeBpTier = idx; playSlotClick()"
              >
                <span class="h-bp__tier-tag">{{ tier.tag }}</span>
                <!-- eslint-disable-next-line vue/no-v-html -->
                <span class="h-bp__tier-ic" :style="{ color: tier.color }" v-html="tier.svg" />
                <span class="h-bp__tier-lvl">LVL {{ tier.lvl }}</span>
              </button>
            </div>

            <div class="mc-tooltip h-bp__mc-tip">
              <div class="h-bp__mc-head">
                <!-- eslint-disable-next-line vue/no-v-html -->
                <span class="h-bp__spotlight-ic" :style="{ color: bpPreviewTiers[activeBpTier].color }" v-html="bpPreviewTiers[activeBpTier].svg" />
                <div class="h-bp__spotlight-txt">
                  <p class="mc-tooltip__title">{{ bpPreviewTiers[activeBpTier].name }}</p>
                  <p class="mc-tooltip__ench">
                    {{ bpPreviewTiers[activeBpTier].tag === 'PREMIUM' ? (isEn ? '✦ Mythic Cosmetic · CPM 3D' : '✦ Мифическая реликвия · Battle Pass') : (isEn ? '✦ Seasonal Reward · Free Track' : '✦ Сезонная награда · Бесплатная ветка') }}
                  </p>
                </div>
                <span class="h-bp__spotlight-lvl">LVL {{ bpPreviewTiers[activeBpTier].lvl }}</span>
              </div>
              <p class="mc-tooltip__lore">«{{ bpPreviewTiers[activeBpTier].sub }}»</p>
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
          <span class="h-perk">
            <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" style="color:#fde047"><path d="M13 2 4 14h6l-1 8 11-13h-6l-1-7Z"/></svg>
            {{ t('shopTeaser.perk1') }}
          </span>
          <span class="h-perk">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14" style="color:#6ee7b7"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
            {{ t('shopTeaser.perk2') }}
          </span>
          <span class="h-perk">
            <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14" style="color:#c4b5fd"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
            {{ t('shopTeaser.perk3') }}
          </span>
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
              <span class="h-helper__badge" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13" style="color:var(--acc-pale)"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v6h10V4"/><rect x="8" y="14" width="8" height="6"/></svg>
              </span>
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

    <!-- ═══════════════════════ 15.5. DAILY VOTE STRIP ═══════════════════════ -->
    <section class="h-sec h-sec--vote">
      <div class="container-shell">
        <div class="h-vote" data-reveal>
          <div class="h-vote__text">
            <span class="section-kicker section-kicker--light">✦ {{ locale.startsWith('en') ? 'DAILY REWARDS' : 'ЕЖЕДНЕВНЫЕ БОНУСЫ' }}</span>
            <h2 class="h-vote__title">{{ locale.startsWith('en') ? 'Vote for VoidRP & claim in-game rewards' : 'Голосуй за VoidRP каждый день — забирай награды в игре' }}</h2>
            <p class="h-vote__desc">{{ locale.startsWith('en') ? 'Takes 30 seconds once a day. Rewards are delivered automatically on your next login.' : 'Занимает 30 секунд раз в день. Бонус начисляется автоматически при входе на сервер.' }}</p>
          </div>
          <RouterLink to="/vote" class="h-btn-primary h-vote__cta">
            {{ locale.startsWith('en') ? 'Vote now →' : 'Голосовать за награды →' }}
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════ 16. FINAL CTA ═══════════════════════ -->
    <section class="h-sec h-sec--cta">
      <div class="container-shell">
        <div class="h-cta void-corners" data-reveal>
          <span class="vc-tl" aria-hidden="true" /><span class="vc-br" aria-hidden="true" />
          <div class="h-cta__glow" aria-hidden="true" />
          <img src="/worlds/voxel-portal.webp" alt="" class="h-cta__mascot" loading="lazy" decoding="async" />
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
              <span>·</span>
              <RouterLink to="/vote">{{ locale.startsWith('en') ? 'Vote' : 'Голосовать' }}</RouterLink>
              <span>·</span>
              <RouterLink to="/status">{{ locale.startsWith('en') ? 'Status' : 'Статус' }}</RouterLink>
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
  0%   { opacity: 0; transform: translate3d(0, 30px, 0) scale(0.96); filter: blur(9px); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); filter: blur(0); }
}
.h-in { opacity: 0; animation: h-up 0.92s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
.h-in-0 { animation-delay: 0.05s; }
.h-in-1 { animation-delay: 0.16s; }
.h-in-2 { animation-delay: 0.28s; }
.h-in-3 { animation-delay: 0.40s; }
.h-in-4 { animation-delay: 0.54s; }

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

/* ── Hero buttons (Tactile 3D Minecraft Dungeons Bevel + Enchantment Glint) ── */
.h-btn-primary {
  position: relative;
  overflow: hidden;
  display: inline-flex; align-items: center; justify-content: center; gap: 0.55rem;
  padding: 0.88rem 1.7rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.34);
  background: linear-gradient(180deg, var(--acc-soft) 0%, var(--acc) 48%, var(--acc-deep) 100%);
  color: var(--acc-contrast);
  font-weight: 800; font-size: 0.94rem;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  box-shadow:
    0 5px 0 color-mix(in srgb, var(--acc-deep) 78%, #04020a),
    0 16px 40px -4px rgba(var(--acc-rgb), 0.72),
    inset 0 2px 0 rgba(255, 255, 255, 0.42);
  transition: transform 0.14s ease, filter 0.14s ease, box-shadow 0.18s ease;
}
.h-btn-primary:hover {
  filter: brightness(1.09);
  transform: translateY(-2px);
  box-shadow:
    0 7px 0 color-mix(in srgb, var(--acc-deep) 78%, #04020a),
    0 22px 48px -4px rgba(var(--acc-rgb), 0.86),
    inset 0 2px 0 rgba(255, 255, 255, 0.5);
}
.h-btn-primary:active {
  transform: translateY(3px);
  box-shadow:
    0 2px 0 color-mix(in srgb, var(--acc-deep) 78%, #04020a),
    0 8px 22px -4px rgba(var(--acc-rgb), 0.6),
    inset 0 2px 0 rgba(255, 255, 255, 0.3);
}
.h-btn-primary::after {
  content: "";
  position: absolute;
  inset: -40%;
  background: linear-gradient(120deg, transparent 42%, rgba(255, 255, 255, 0.38) 50%, transparent 58%);
  transform: translateX(-110%) rotate(14deg);
  pointer-events: none;
  animation: h-cta-glint 4.2s ease-in-out infinite;
}
@keyframes h-cta-glint {
  0%, 58% { transform: translateX(-115%) rotate(14deg); }
  100% { transform: translateX(115%) rotate(14deg); }
}

.h-btn-secondary {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
  padding: 0.88rem 1.52rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(13, 14, 22, 0.84);
  backdrop-filter: blur(12px);
  color: #f4f5f9;
  font-weight: 700; font-size: 0.94rem;
  box-shadow: 0 4px 0 rgba(4, 5, 10, 0.92), inset 0 2px 0 rgba(255, 255, 255, 0.1);
  transition: border-color 0.18s ease, background 0.18s ease, transform 0.14s ease;
}
.h-btn-secondary:hover {
  border-color: rgba(var(--acc-rgb), 0.6);
  background: rgba(var(--acc-rgb), 0.2);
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
.h-hero__bg--zoom {
  animation: h-world-breach 1.45s cubic-bezier(0.16, 1, 0.3, 1) both;
}
@keyframes h-world-breach {
  0%   { transform: scale(1.13); filter: brightness(1.38) saturate(1.25); }
  100% { transform: scale(1); filter: brightness(1) saturate(1); }
}

/* Rotating Mystical Arcane Seal behind Hero H1 */
.h-hero__seal {
  position: absolute;
  top: 50%;
  left: 50%;
  width: min(560px, 84vw);
  height: min(560px, 84vw);
  transform: translate3d(calc(-50% + var(--px) * 7px), calc(-52% + var(--py) * 7px), 0);
  color: var(--acc-pale);
  opacity: 0.12;
  pointer-events: none;
  z-index: 1;
}
.h-hero__seal svg {
  width: 100%;
  height: 100%;
  animation: h-seal-spin 64s linear infinite;
}
@keyframes h-seal-spin { to { transform: rotate(360deg); } }

/* 3D Foreground Diorama Flanks (counter-parallax depth!) */
.h-hero__flank {
  display: none;
}
@media (min-width: 1320px) {
  .h-hero__flank {
    position: absolute;
    z-index: 2;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .h-hero__flank--left {
    left: max(2.2rem, calc((100vw - 1680px) / 2 + 1.5rem));
    bottom: 15%;
    transform: translate3d(calc(var(--px) * 26px), calc(var(--py) * 18px), 0);
  }
  .h-hero__flank--right {
    right: max(2.2rem, calc((100vw - 1680px) / 2 + 1.5rem));
    bottom: 13%;
    transform: translate3d(calc(var(--px) * 24px), calc(var(--py) * -16px), 0);
  }
}
.h-hero__prop {
  width: 7.2rem;
  height: 7.2rem;
  object-fit: contain;
  opacity: 0.88;
  filter: drop-shadow(0 24px 36px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 28px rgba(var(--acc-rgb), 0.42));
}
.h-hero__prop--1 { animation: h-prop-float-a 5.4s ease-in-out infinite; }
.h-hero__prop--2 { width: 7.8rem; height: 7.8rem; animation: h-prop-float-b 4.8s ease-in-out infinite; }
@keyframes h-prop-float-a {
  0%, 100% { transform: translateY(0) rotate(-4deg); }
  50% { transform: translateY(-12px) rotate(2deg); }
}
@keyframes h-prop-float-b {
  0%, 100% { transform: translateY(0) rotate(3deg); }
  50% { transform: translateY(-14px) rotate(-3deg); }
}
.h-hero__shard {
  width: 14px;
  height: 14px;
  margin-top: 0.6rem;
  background: linear-gradient(135deg, var(--acc-pale), var(--acc));
  box-shadow: 0 0 18px rgba(var(--acc-rgb), 0.85);
  transform: rotate(45deg);
  opacity: 0.65;
}

.h-hero__seam {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  pointer-events: none;
}
.h-hero__seam-line {
  flex: 1;
  max-width: 22rem;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(var(--acc-rgb), 0.48), transparent);
}
.h-hero__seam-gem {
  width: 9px;
  height: 9px;
  border: 1.5px solid var(--acc-pale);
  background: #080910;
  transform: rotate(45deg);
  box-shadow: 0 0 12px rgba(var(--acc-rgb), 0.8);
}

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

.h-hero__video {
  position: absolute;
  inset: -28px;
  width: calc(100% + 56px);
  height: calc(100% + 56px);
  object-fit: cover;
  object-position: center;
  pointer-events: none;
  transform: translate3d(calc(var(--px) * -12px), calc(var(--py) * -9px), 0) scale(1.04);
  filter: saturate(1.1) contrast(1.05);
  will-change: transform;
}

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
  max-width: calc(100vw - 2rem);
}
@media (max-width: 640px) {
  .h-hero__eyebrow {
    font-size: 0.62rem;
    letter-spacing: 0.04em;
    padding: 0.34rem 0.72rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.h-step__link--btn { background: none; border: none; padding: 0; font: inherit; cursor: pointer; text-align: left; }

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
  background: linear-gradient(95deg, #ffffff 0%, var(--acc-pale) 32%, #fde68a 52%, var(--acc-pale) 72%, #ffffff 100%);
  background-size: 220% auto;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: h-title-shimmer 7.5s ease-in-out infinite;
}
@keyframes h-title-shimmer {
  0%, 100% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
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
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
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
  position: relative; border: 2px solid rgba(255, 255, 255, 0.09);
  border-radius: 12px; overflow: hidden; padding: 0; background: #0d0e14; cursor: pointer;
  box-shadow: 0 5px 0 #05060b, 0 16px 38px rgba(0, 0, 0, 0.48);
  transition: border-color 0.2s ease, transform 0.2s ease;
}
.h-ghud-tag {
  position: absolute;
  top: 0.65rem;
  left: 0.65rem;
  z-index: 2;
  padding: 0.18rem 0.5rem;
  border-radius: 5px;
  background: rgba(6, 7, 12, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-family: var(--font-mono);
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: rgba(255, 255, 255, 0.78);
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.h-gcell:hover .h-ghud-tag {
  opacity: 1;
  transform: translateY(0);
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

/* ═══════════════════════ 4. STEPS (ADVANCEMENTS QUEST CHAIN) ═══════════════════════ */
.h-steps {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.25rem;
}
.h-steps__rail {
  position: absolute;
  top: 3.1rem;
  left: 14%;
  right: 14%;
  height: 2px;
  background: linear-gradient(90deg, rgba(var(--acc-rgb), 0.25), #fde047, #34d399);
  box-shadow: 0 0 14px rgba(var(--acc-rgb), 0.55);
  z-index: 0;
  pointer-events: none;
}
@media (max-width: 820px) {
  .h-steps__rail { display: none; }
}
.h-step {
  position: relative;
  z-index: 1;
  overflow: hidden;
  display: flex; flex-direction: column;
  padding: 1.7rem; border-radius: 15px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: #0b0c13;
  box-shadow: 0 5px 0 #05060b, 0 22px 52px rgba(0, 0, 0, 0.5);
  transition: border-color 0.2s ease, transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.h-step:hover { border-color: rgba(var(--acc-rgb), 0.5); transform: translateY(-5px); }
.h-step--accent {
  border-color: rgba(var(--acc-rgb), 0.48);
  background: radial-gradient(ellipse 90% 70% at 50% 0%, rgba(var(--acc-rgb), 0.22), transparent 72%), #0c0d16;
}
.h-step__wm {
  position: absolute; right: 1.1rem; top: 0.5rem;
  font-family: var(--font-display); font-size: 4.5rem; font-weight: 900; line-height: 1;
  color: rgba(255, 255, 255, 0.035); pointer-events: none;
}
.h-step__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.h-step__slot {
  width: 2.85rem;
  height: 2.85rem;
  display: grid;
  place-items: center;
  color: var(--acc-pale);
  flex-shrink: 0;
}
.h-step__xp {
  padding: 0.2rem 0.56rem;
  border-radius: 6px;
  border: 1px solid rgba(var(--acc-rgb), 0.35);
  background: rgba(var(--acc-rgb), 0.14);
  font-family: var(--font-mono);
  font-size: 0.67rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: var(--acc-pale);
}
.h-step__xp--gold {
  border-color: rgba(245, 185, 66, 0.45);
  background: rgba(245, 185, 66, 0.15);
  color: #fde047;
}
.h-step__xp--emerald {
  border-color: rgba(52, 211, 153, 0.42);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}
.h-step__title { margin: 1.15rem 0 0; font-family: var(--font-display); font-size: 1.06rem; font-weight: 800; color: #fff; }
.h-step__desc { margin: 0.55rem 0 1.3rem; font-size: 0.9rem; line-height: 1.65; color: var(--site-text-muted); flex: 1; }
.h-step__link { width: fit-content; font-size: 0.86rem; font-weight: 700; color: var(--acc-pale); transition: color 0.15s ease; }
.h-step__link:hover { color: #fff; }
.h-step__ip {
  display: inline-flex; align-items: center; gap: 0.48rem;
  width: fit-content; padding: 0.38rem 0.82rem; border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.13); background: rgba(255, 255, 255, 0.045);
  font-family: var(--font-mono); font-size: 0.76rem; color: var(--site-text-2); cursor: pointer;
}
.h-step__ip:hover { border-color: rgba(var(--acc-rgb), 0.55); color: #fff; }

/* ═══════════════════════ 5. STATS PLAQUES ═══════════════════════ */
.h-stats-bar {
  position: relative;
  display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.11);
  background:
    radial-gradient(ellipse 65% 100% at 50% 0%, rgba(var(--acc-rgb), 0.2), transparent 75%),
    #0a0b12;
  overflow: hidden;
  box-shadow: 0 6px 0 #04050a, 0 24px 60px rgba(0, 0, 0, 0.56);
}
.h-stat {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 1.55rem 1rem; border-right: 1px solid rgba(255, 255, 255, 0.065); text-align: center;
  transition: background 0.2s ease;
}
.h-stat:hover { background: rgba(var(--acc-rgb), 0.06); }
.h-stat:last-child { border-right: 0; }
.h-stat__ic {
  display: inline-grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  margin-bottom: 0.5rem;
  border-radius: 7px;
  border: 1px solid rgba(var(--acc-rgb), 0.32);
  background: rgba(var(--acc-rgb), 0.13);
  color: var(--acc-pale);
}
.h-stat--live .h-stat__ic {
  border-color: rgba(52, 211, 153, 0.38);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}
.h-stat__ic--gold {
  border-color: rgba(245, 185, 66, 0.42);
  background: rgba(245, 185, 66, 0.15);
  color: #fde047;
}
.h-stat__val {
  display: inline-flex; align-items: center; gap: 0.5rem;
  font-family: var(--font-display); font-size: clamp(1.45rem, 2.6vw, 2.1rem);
  font-weight: 800; color: #fff; font-variant-numeric: tabular-nums;
  text-shadow: 0 4px 18px rgba(var(--acc-rgb), 0.35);
}
.h-stat--live .h-stat__val { color: #6ee7b7; }
.h-stat__lbl {
  margin-top: 0.38rem; font-family: var(--font-mono); font-size: 0.69rem; font-weight: 700;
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
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(7, 8, 13, 0.94);
  box-shadow: 0 6px 0 #04050a, 0 26px 64px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.09);
  overflow: hidden;
  transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.25s ease;
}
.h-launcher:hover .h-lwin {
  transform: perspective(1000px) rotateY(-2.5deg) rotateX(1.5deg) translateY(-3px);
  border-color: rgba(var(--acc-rgb), 0.45);
}
.h-lwin__bar {
  display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
  padding: 0.62rem 0.85rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
}
.h-lwin__dots { display: flex; gap: 6px; flex-shrink: 0; }
.h-lwin__dots span { width: 9px; height: 9px; border-radius: 50%; background: rgba(255, 255, 255, 0.18); }
.h-lwin__dots span:first-child { background: #f87171; }
.h-lwin__dots span:nth-child(2) { background: #fbbf24; }
.h-lwin__dots span:nth-child(3) { background: #34d399; }
.h-lwin__caption {
  font-family: var(--font-mono); font-size: 0.7rem; color: var(--site-text-muted);
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.h-lwin__os { display: flex; gap: 3px; padding: 2px; border-radius: 8px; background: rgba(255, 255, 255, 0.05); flex-shrink: 0; }
.h-lwin__os-btn {
  padding: 0.2rem 0.5rem; border-radius: 6px; border: 0; background: transparent;
  font-family: var(--font-mono); font-size: 0.66rem; font-weight: 700; color: var(--site-text-muted);
  white-space: nowrap; flex-shrink: 0; cursor: pointer;
}
.h-lwin__os-btn.is-on { background: rgba(var(--acc-rgb), 0.3); color: #fff; }

.h-lwin__tabs {
  display: flex; gap: 0.38rem; overflow-x: auto; scrollbar-width: none;
  padding: 0.52rem 0.75rem; border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.h-lwin__tabs::-webkit-scrollbar { display: none; }
.h-lwin__tab {
  display: inline-flex; align-items: center; gap: 0.4rem;
  flex-shrink: 0; min-width: 0;
  padding: 0.34rem 0.65rem; border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.07); background: rgba(255, 255, 255, 0.03);
  font-size: 0.74rem; font-weight: 700; color: var(--site-text-muted); white-space: nowrap; cursor: pointer;
}
.h-lwin__tab span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.h-lwin__tab img { width: 15px; height: 15px; border-radius: 4px; object-fit: cover; flex-shrink: 0; }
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
.h-lwin__console {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.44rem 0.68rem;
  border-radius: 8px;
  border: 1px solid rgba(52, 211, 153, 0.22);
  background: rgba(52, 211, 153, 0.07);
  font-family: var(--font-mono);
  font-size: 0.66rem;
  color: #a7f3d0;
  min-width: 0;
}
.h-lwin__console-txt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.h-lwin__console-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px #34d399;
  flex-shrink: 0;
  animation: h-pulse 1.8s ease-in-out infinite;
}
.h-lwin__sync { display: flex; flex-direction: column; gap: 0.42rem; }
.h-lwin__sync-row {
  display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;
  font-family: var(--font-mono); font-size: 0.66rem; color: var(--site-text-muted);
  min-width: 0;
}
.h-lwin__sync-row > span:first-child {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.h-lwin__ready-pill { color: #6ee7b7; font-weight: 700; text-transform: uppercase; white-space: nowrap; flex-shrink: 0; }
.h-lwin__track { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.h-lwin__track-fill { width: 100%; height: 100%; background: linear-gradient(90deg, var(--acc), #34d399); }

.h-launcher__btn { width: 100%; }
.h-launcher__note { margin: 0; text-align: center; font-size: 0.8rem; color: var(--site-text-muted); }
.h-launcher__note a { color: var(--acc-pale); font-weight: 700; }
.h-launcher__note a:hover { color: #fff; }

/* ═══════════════════════ 7. TOP NATIONS (HERALDIC VOXEL BANNERS) ═══════════════════════ */
.h-nations-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.15rem; }
.h-nation {
  position: relative; overflow: hidden;
  padding: 1.55rem; border-radius: 15px;
  border: 1px solid rgba(255, 255, 255, 0.095);
  background:
    radial-gradient(ellipse 90% 60% at 15% 0%, color-mix(in srgb, var(--nc, #8b5cf6) 24%, transparent), transparent 72%),
    #0b0c13;
  box-shadow: 0 5px 0 #05060b, 0 20px 48px rgba(0, 0, 0, 0.48);
  display: flex; flex-direction: column; gap: 0.65rem;
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease;
}
.h-nation--r1 {
  border-color: rgba(245, 185, 66, 0.45);
  box-shadow: 0 5px 0 #261904, 0 22px 54px rgba(245, 185, 66, 0.14);
}
.h-nation::before {
  content: ""; position: absolute; top: 0; left: 0; right: 0; height: 3px;
  background: var(--nc, var(--acc));
}
.h-nation:hover {
  transform: translateY(-5px);
  border-color: color-mix(in srgb, var(--nc, #8b5cf6) 58%, rgba(255, 255, 255, 0.16));
}
.h-nation--skel { min-height: 150px; justify-content: center; }
.h-nation__top { display: flex; align-items: center; justify-content: space-between; }
.h-rank {
  display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.22rem 0.62rem; border-radius: 7px;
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

/* Full-body 3D Minecraft Skins Podium on Sculpted Voxel Block Pedestals */
.h-podium {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end;
  gap: 1.15rem; max-width: 820px; margin: 0.8rem auto 1.75rem;
}
.h-pod {
  position: relative;
  display: flex; flex-direction: column; align-items: center;
  text-align: center;
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.h-pod:hover { transform: translateY(-6px); }
.h-pod__crown {
  display: inline-grid; place-items: center; margin-bottom: 0.35rem;
  color: #fde047;
  filter: drop-shadow(0 4px 12px rgba(245, 185, 66, 0.55));
  animation: h-crown-float 3s ease-in-out infinite;
}
.h-pod__crown.is-c2 { color: #cbd5e1; filter: drop-shadow(0 4px 10px rgba(203, 213, 225, 0.4)); }
.h-pod__crown.is-c3 { color: #fdba74; filter: drop-shadow(0 4px 10px rgba(234, 155, 92, 0.4)); }
@keyframes h-crown-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}
.h-pod__figure {
  position: relative;
  height: 158px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 2;
  margin-bottom: -10px;
}
.h-pod--1 .h-pod__figure { height: 184px; }
.h-pod__body3d {
  max-height: 100%;
  width: auto;
  object-fit: contain;
  filter: drop-shadow(0 16px 24px rgba(0, 0, 0, 0.78));
  transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
}
.h-pod:hover .h-pod__body3d { transform: scale(1.06) translateY(-3px); }
.h-pod__body3d.is-head-fb {
  width: 72px; height: 72px; margin-bottom: 18px; border-radius: 12px; image-rendering: pixelated;
}
/* 3D Voxel Block Pedestal (Gold #1, Iron #2, Copper #3) */
.h-pod__block {
  position: relative;
  width: 100%;
  padding: 1.15rem 0.9rem 1rem;
  border-radius: 10px;
  border: 2px solid rgba(203, 213, 225, 0.28);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(20, 22, 34, 0.94) 24%, #0d0e16 100%);
  box-shadow:
    inset 0 3px 0 rgba(255, 255, 255, 0.16),
    0 6px 0 #05060b,
    0 18px 36px rgba(0, 0, 0, 0.55);
  display: flex; flex-direction: column; align-items: center;
}
.h-pod--1 .h-pod__block {
  padding-top: 1.45rem;
  padding-bottom: 1.25rem;
  border-color: rgba(250, 204, 21, 0.62);
  background:
    radial-gradient(ellipse 90% 80% at 50% 0%, rgba(245, 185, 66, 0.28), transparent 72%),
    linear-gradient(180deg, rgba(253, 224, 71, 0.16) 0%, #17130c 30%, #0d0c12 100%);
  box-shadow:
    inset 0 3px 0 rgba(254, 240, 138, 0.42),
    0 6px 0 #261904,
    0 22px 50px rgba(245, 185, 66, 0.22);
}
.h-pod--3 .h-pod__block {
  border-color: rgba(234, 155, 92, 0.42);
  background:
    radial-gradient(ellipse 90% 80% at 50% 0%, rgba(234, 155, 92, 0.18), transparent 72%),
    linear-gradient(180deg, rgba(251, 146, 60, 0.1) 0%, #151112 30%, #0c0d13 100%);
}
.h-pod__rank-chip {
  padding: 0.14rem 0.55rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
  font-family: var(--font-mono); font-size: 0.7rem; font-weight: 800; color: #cbd5e1;
}
.h-pod--1 .h-pod__rank-chip { background: #f5b942; color: #1c1100; }
.h-pod--3 .h-pod__rank-chip { background: rgba(234, 155, 92, 0.24); color: #fdba74; }
.h-pod__nick {
  margin-top: 0.5rem; font-family: var(--font-display); font-weight: 800; font-size: 0.96rem; color: #fff;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.h-pod__val { margin-top: 0.22rem; font-family: var(--font-mono); font-size: 0.84rem; font-weight: 700; color: var(--acc-pale); }
.h-pod--1 .h-pod__val { color: #fde68a; }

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

/* ═══════════════════════ 9. FEATURES + MINECRAFT RPG HOTBAR ═══════════════════════ */
.h-hotbar-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
  margin-bottom: 1.9rem;
}
.h-hotbar-tip {
  width: min(640px, 100%);
  min-height: 11.2rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.h-hotbar-tip__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.h-hotbar-tip__cta {
  padding: 0.36rem 0.82rem;
  border-radius: 6px;
  border: 1px solid rgba(250, 204, 21, 0.45);
  background: rgba(250, 204, 21, 0.14);
  font-family: var(--font-mono);
  font-size: 0.74rem;
  font-weight: 700;
  color: #fde047;
  white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease;
}
.h-hotbar-tip__cta:hover {
  background: rgba(250, 204, 21, 0.28);
  color: #fff;
}
.h-hotbar {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.48rem;
  border-radius: 11px;
  border: 2px solid #222538;
  background: rgba(9, 10, 16, 0.94);
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.06),
    0 4px 0 #04050a,
    0 18px 42px rgba(0, 0, 0, 0.65);
  max-width: 100%;
  overflow-x: auto;
}
.h-hotbar__slot {
  width: 3.45rem;
  height: 3.45rem;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
}
.h-hotbar__key {
  position: absolute;
  top: 4px;
  left: 6px;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.42);
  z-index: 2;
}
.h-hotbar__slot.is-selected .h-hotbar__key { color: #fde047; }
.h-hotbar__ic {
  font-size: 1.45rem;
  line-height: 1;
  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.65));
  z-index: 2;
}

.h-feat-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.15rem; }
.h-feat {
  position: relative; overflow: hidden;
  padding: 1.6rem; border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.085);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.03), rgba(11, 12, 18, 0.96));
  box-shadow: 0 4px 0 rgba(5, 6, 11, 0.9), 0 18px 46px rgba(0, 0, 0, 0.4);
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}
.h-feat:hover,
.h-feat[data-hot] {
  transform: translateY(-3px);
  border-color: rgba(var(--acc-rgb), 0.52);
  box-shadow: 0 5px 0 rgba(var(--acc-rgb), 0.35), 0 22px 50px rgba(0, 0, 0, 0.52);
}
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

/* ═══════════════════════ 10. GAMEPLAY (3D VOXEL TROPHIES) ═══════════════════════ */
.h-gp-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1.15rem; }
.h-gp {
  position: relative; overflow: hidden;
  padding: 1.6rem 1.45rem 1.7rem; border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: #0b0c13;
  box-shadow: 0 5px 0 #05060b, 0 20px 48px rgba(0, 0, 0, 0.48);
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease;
}
.h-gp:hover { transform: translateY(-6px); }
.h-gp--red    { --gpc: 248, 113, 113; }
.h-gp--amber  { --gpc: 245, 185, 66; }
.h-gp--cyan   { --gpc: 56, 189, 248; }
.h-gp--violet { --gpc: 167, 139, 250; }
.h-gp::before {
  content: ""; position: absolute; inset: 0;
  background: radial-gradient(ellipse 90% 65% at 30% 0%, rgba(var(--gpc), 0.22), transparent 68%);
  pointer-events: none;
}
.h-gp:hover { border-color: rgba(var(--gpc), 0.56); }
.h-gp__roman {
  position: absolute; top: 1rem; right: 1.15rem;
  font-family: var(--font-display); font-size: 1.9rem; font-weight: 900;
  color: rgba(var(--gpc), 0.14); pointer-events: none;
}
.h-gp__voxel {
  position: relative;
  width: 6.2rem;
  height: 6.2rem;
  margin-bottom: 1.05rem;
  display: flex;
  align-items: center;
  justify-content: flex-start;
}
.h-gp__voxel img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 12px 22px rgba(0, 0, 0, 0.72)) drop-shadow(0 0 18px rgba(var(--gpc), 0.3));
  transition: transform 0.32s cubic-bezier(0.16, 1, 0.3, 1), filter 0.3s ease;
}
.h-gp:hover .h-gp__voxel img {
  transform: translateY(-6px) scale(1.08) rotate(-2deg);
  filter: drop-shadow(0 18px 28px rgba(0, 0, 0, 0.82)) drop-shadow(0 0 26px rgba(var(--gpc), 0.5));
}
.h-gp__title { position: relative; margin: 0; font-family: var(--font-display); font-size: 1.05rem; font-weight: 800; color: #fff; }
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
.h-bp__hero-row {
  display: flex;
  align-items: center;
  gap: 1.15rem;
}
.h-bp__chest {
  width: 6.4rem;
  height: 6.4rem;
  object-fit: contain;
  flex-shrink: 0;
  filter: drop-shadow(0 14px 26px rgba(0, 0, 0, 0.75)) drop-shadow(0 0 22px rgba(245, 185, 66, 0.32));
  animation: h-chest-float 3.8s ease-in-out infinite;
}
@keyframes h-chest-float {
  0%, 100% { transform: translateY(0) rotate(-1deg); }
  50% { transform: translateY(-6px) rotate(1.5deg); }
}
.h-bp__title {
  margin: 0.35rem 0 0; font-family: var(--font-display);
  font-size: clamp(1.45rem, 2.8vw, 2.15rem); font-weight: 800; color: #fff;
}
.h-bp__desc { margin: 0.9rem 0 1.45rem; font-size: 0.95rem; line-height: 1.65; color: var(--site-text-2); }
.h-bp__btn {
  display: inline-flex; align-items: center; gap: 0.5rem;
  padding: 0.82rem 1.55rem; border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.42);
  background: linear-gradient(180deg, #fde68a, #f5b942 55%, #d98f1a);
  color: #1e1300; font-weight: 800; font-size: 0.92rem;
  box-shadow: 0 5px 0 #784606, 0 14px 32px -4px rgba(245, 185, 66, 0.55), inset 0 2px 0 rgba(255, 255, 255, 0.55);
  transition: transform 0.15s ease, filter 0.15s ease;
}
.h-bp__btn:hover { filter: brightness(1.07); transform: translateY(-2px); }
.h-bp__btn:active { transform: translateY(3px); }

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

.h-bp__mc-tip {
  padding: 0.8rem 0.95rem;
}
.h-bp__mc-head {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.h-bp__spotlight-ic { font-size: 1.55rem; }
.h-bp__spotlight-txt { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.h-bp__spotlight-lvl {
  font-family: var(--font-mono); font-size: 0.72rem; font-weight: 800;
  color: #fde047; padding: 0.22rem 0.55rem; border-radius: 6px;
  border: 1px solid rgba(250, 204, 21, 0.35);
  background: rgba(245, 185, 66, 0.16);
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
.h-cta__mascot {
  position: relative;
  z-index: 1;
  width: 7.4rem;
  height: 7.4rem;
  margin: 0 auto 0.65rem;
  object-fit: contain;
  filter: drop-shadow(0 18px 32px rgba(0, 0, 0, 0.78)) drop-shadow(0 0 28px rgba(var(--acc-rgb), 0.45));
  animation: h-mascot-bob 4.2s ease-in-out infinite;
}
@keyframes h-mascot-bob {
  0%, 100% { transform: translateY(0) rotate(-1.5deg); }
  50% { transform: translateY(-9px) rotate(1.5deg); }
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
  .h-podium { grid-template-columns: 1fr; gap: 1.4rem; }
  .h-pod--1 { order: -1; }
  .h-pod__figure { height: 122px; }
  .h-pod--1 .h-pod__figure { height: 142px; }
}

@media (max-width: 600px) {
  .h-sec { padding: 3.1rem 0; }
  .h-hero { padding: 6.4rem 0 3.5rem; min-height: auto; }
  .h-hero__meta {
    border-radius: 16px;
    padding: 0.65rem 0.85rem;
    gap: 0.5rem 0.75rem;
  }
  .h-meta-sep { display: none; }
  .h-news-flash__title { max-width: min(19rem, 56vw); }
  .h-hotbar { gap: 0.3rem; padding: 0.38rem; }
  .h-hotbar__slot { width: 3.02rem; height: 3.02rem; }
  .h-hotbar-tip { min-height: 12.2rem; }
  .h-bp__hero-row { flex-direction: column; text-align: center; }
  .h-bp__mc-head { flex-wrap: wrap; }
  .h-launcher { padding: 1.35rem 1.05rem; gap: 1.4rem; }
  .h-lwin__dots { display: none; }
  .h-lwin__tabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    overflow-x: visible;
    gap: 0.35rem;
    padding: 0.55rem 0.65rem;
  }
  .h-lwin__tab { width: 100%; justify-content: flex-start; padding: 0.38rem 0.55rem; }
  .h-lwin__body { padding: 0.85rem 0.85rem 1rem; }
  .h-gp-grid, .h-shop-grid { grid-template-columns: 1fr; }
  .h-bp__tiers { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .h-gallery { grid-template-columns: 1fr; grid-auto-rows: 190px; }
  .h-gcell--0 { grid-column: span 1; grid-row: span 1; }
  .h-stats-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .h-stat { border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
  .h-cta { padding: 2.4rem 1.3rem; }
  .h-pulse { padding: 1.2rem; }
}

.h-sec--vote { padding-top: 0; padding-bottom: 1.5rem; }
.h-vote {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
  flex-wrap: wrap;
  padding: 1.65rem 1.9rem;
  border-radius: 22px;
  border: 1px solid rgba(var(--acc-rgb), 0.34);
  background:
    radial-gradient(500px 200px at 0% 50%, rgba(var(--acc-rgb), 0.2), transparent 72%),
    linear-gradient(180deg, rgba(22, 26, 42, 0.88), rgba(11, 13, 22, 0.96));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.11), 0 18px 44px rgba(0, 0, 0, 0.42);
}
.h-vote__title {
  margin: 0.3rem 0 0;
  font-family: var(--font-display);
  font-size: clamp(1.15rem, 2.2vw, 1.55rem);
  font-weight: 800;
  color: #fff;
  letter-spacing: -0.02em;
}
.h-vote__desc { margin: 0.45rem 0 0; font-size: 0.9rem; color: var(--site-text-2); max-width: 56ch; line-height: 1.55; }
.h-vote__cta { white-space: nowrap; }
@media (max-width: 640px) {
  .h-vote { padding: 1.35rem 1.2rem; }
  .h-vote__cta { width: 100%; justify-content: center; }
}

.h-dock__status.is-soon {
  color: #fbbf24;
  background: transparent;
  border: none;
}
.h-status.is-soon {
  color: #fbbf24;
  border-color: rgba(245, 158, 11, 0.42);
  background: rgba(245, 158, 11, 0.14);
  border-radius: 999px;
}
.h-status.is-soon .h-status__dot,
.h-dock__status.is-soon .h-dock__dot {
  background: #f59e0b;
  box-shadow: 0 0 8px rgba(245, 158, 11, 0.85);
}
.h-strip__teaser-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.42rem;
  margin-top: 0.85rem;
}
.h-strip__teaser-pill {
  padding: 0.24rem 0.62rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  color: #fde68a;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.34);
  backdrop-filter: blur(6px);
}
.h-strip__btn--teaser {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  color: #1c1002;
  background: linear-gradient(180deg, #fcd34d, #f59e0b 55%, #d97706);
  border-color: rgba(254, 243, 199, 0.5);
  box-shadow: 0 4px 0 #78350f, 0 10px 24px -6px rgba(245, 158, 11, 0.65);
}
.h-strip__btn--teaser:hover { filter: brightness(1.07); }
.h-strip__ip--link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
}

@media (prefers-reduced-motion: reduce) {
  .h-in, [data-reveal] { animation: none !important; opacity: 1 !important; transform: none !important; transition: none !important; }
  .h-live-dot, .h-hero__scroll { animation: none !important; }
}
</style>
