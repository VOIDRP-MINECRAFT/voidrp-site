<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import MfaGate from '../../components/security/MfaGate.vue'
import { clearMfaGate, securityState, showMfaGate } from '../../stores/securityStore'
import { getMfaStatus } from '../../services/securityApi'
import { authState, canManageStaff, canSeeStaffTab, hasPermission, logoutCurrentSession, reloadMe, useAuthStore } from '../../stores/authStore'
import { serverState, activeServer, fetchServers, setActiveServer } from '../../stores/serverStore'
import { useAdminNotifications } from '../../composables/useAdminNotifications'
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue'
import AdminCommandPalette from '../../components/admin/AdminCommandPalette.vue'
import AdminFeedPanel from '../../components/admin/AdminFeedPanel.vue'
import AdminMobileActions from '../../components/admin/AdminMobileActions.vue'
import { crumbState, clearCrumbs } from '../../stores/adminCrumbs'
import { markSeen, navPrefs, toggleGroup, togglePin } from '../../composables/useAdminNav'
import { getNavCounts } from '../../services/adminApi'

const auth = useAuthStore()
const route = useRoute()
const sidebarOpen = ref(false)
const sidebarCollapsed = ref(typeof window !== 'undefined' && localStorage.getItem('voidrp_admin_sb_collapsed') === '1')
const navTip = ref(null) // { label, group, count, top, left }
function toggleSidebarCollapse() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  navTip.value = null
  try { localStorage.setItem('voidrp_admin_sb_collapsed', sidebarCollapsed.value ? '1' : '0') } catch {}
}
function showNavTip(ev, label, group = '', count = 0) {
  if (!sidebarCollapsed.value) return
  const el = ev.currentTarget
  if (!el) return
  const r = el.getBoundingClientRect()
  navTip.value = {
    label,
    group,
    count: count || 0,
    top: Math.round(r.top + r.height / 2),
    left: Math.round(r.right + 10),
  }
}
function hideNavTip() {
  navTip.value = null
}
const navQuery = ref('')
const filteredNavGroups = computed(() => {
  const q = navQuery.value.trim().toLowerCase()
  if (!q) return navGroups.value
  return navGroups.value
    .map((g) => ({
      ...g,
      items: g.items.filter((it) => (it.label || '').toLowerCase().includes(q) || (it.to || '').toLowerCase().includes(q)),
    }))
    .filter((g) => g.items.length > 0)
})
const quickLinks = [
  { to: '/admin/monitoring', label: 'Мониторинг', short: 'Мониторинг' },
  { to: '/admin/files', label: 'Файлы', short: 'Файлы' },
  { to: '/admin/backups', label: 'Бэкапы', short: 'Бэкапы' },
  { to: '/admin/mods', label: 'Моды и плагины', short: 'Моды' },
  { to: '/admin/server', label: 'Серверы', short: 'Серверы' },
]
const serverMenuOpen = ref(false)
const serverMenuRef = ref(null)
const notifOpen = ref(false)
const notifRef = ref(null)
const mobileActionsRef = ref(null)

// ── Уведомления в колокольчике (пермишн-скоупятся на бэке) ──────
const { notifications, start: startNotifs, stop: stopNotifs, dismiss: dismissNotif } = useAdminNotifications()

// Цвет бейджа = самый серьёзный уровень среди активных уведомлений.
const topLevel = computed(() => {
  const levels = notifications.value.map((n) => n.level)
  if (levels.includes('error')) return 'error'
  if (levels.includes('warning')) return 'warning'
  if (levels.includes('success')) return 'success'
  return 'info'
})

const isSrvOnline = (s) => !!(s?.status?.online ?? s?.online)
const serverPlayersCount = (s) => s?.status?.players_online ?? s?.players_online ?? 0
const onlineServersCount = computed(() => sortedServers.value.filter((s) => isSrvOnline(s)).length)
function openServerOps(slug) {
  setActiveServer(slug)
  notifOpen.value = false
  router.push('/admin/monitoring')
}

function dismissAll() {
  ;[...notifications.value].forEach((n) => dismissNotif(n))
}

// Активный сервер скоупит per-server разделы (рынок, нации, БП, античит)
// через X-Server-Slug; смена ремаунтит их страницы (RouterView :key ниже).
let tableLabelObs = null
function syncMobileTableLabels() {
  const root = document.querySelector('.adm-main')
  if (!root) return
  root.querySelectorAll('table.adm-table').forEach((tbl) => {
    if (tbl.closest('.adm-desktop-tbl') || tbl.classList.contains('adm-table--keep')) return
    const headers = [...tbl.querySelectorAll('thead th')].map((th) => th.textContent.trim())
    if (!headers.length) return
    tbl.querySelectorAll('tbody tr').forEach((tr) => {
      ;[...tr.children].forEach((td, i) => {
        if (td.tagName !== 'TD') return
        const lbl = headers[i] ?? ''
        if (td.getAttribute('data-label') !== lbl) td.setAttribute('data-label', lbl)
      })
    })
  })
}

onMounted(() => {
  // Права могли поменяться с прошлого входа (роли, админство серверов) — берём свежие,
  // иначе меню и переключатель серверов строятся по сохранённому в браузере профилю.
  reloadMe().catch(() => {})
  checkMfa()
  fetchServers()
  startNotifs()
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onDocKey)
  syncMobileTableLabels()
  const mainEl = document.querySelector('.adm-main')
  if (mainEl && typeof MutationObserver !== 'undefined') {
    let raf = 0
    tableLabelObs = new MutationObserver(() => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        syncMobileTableLabels()
      })
    })
    tableLabelObs.observe(mainEl, { childList: true, subtree: true })
  }
})
onBeforeUnmount(() => {
  stopNotifs()
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onDocKey)
  if (tableLabelObs) { tableLabelObs.disconnect(); tableLabelObs = null }
})

// 2FA: без неё админка не открывается; код на устройстве спрашивается раз в 12 часов.
// Если отметка истечёт посреди работы, API ответит mfa_required — экран появится сам.
const gateKey = ref(0)
async function checkMfa() {
  try {
    const st = await getMfaStatus(authState.accessToken)
    if (!st.enforced) return
    if (!st.enabled) showMfaGate('mfa_setup_required')
    else if (!st.device_verified) showMfaGate('mfa_required')
  } catch { /* the API answers the pages the same way */ }
}
function onMfaDone() {
  clearMfaGate()
  gateKey.value++
  reloadMe().catch(() => {})
}

function onDocClick(e) {
  if (serverMenuOpen.value && serverMenuRef.value && !serverMenuRef.value.contains(e.target)) {
    serverMenuOpen.value = false
  }
  if (notifOpen.value && notifRef.value && !notifRef.value.contains(e.target)) {
    notifOpen.value = false
  }
}
const paletteOpen = ref(false)
const feedOpen = ref(false)
function onDocKey(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !securityState.gate) {
    e.preventDefault()
    paletteOpen.value = !paletteOpen.value
    return
  }
  if (e.key === 'Escape') {
    serverMenuOpen.value = false
    notifOpen.value = false
  }
}

// A moderator with permissions on some servers only sees those in the switcher (the
// API refuses the others anyway); admins and anyone granted on every server see all.
const TECH_SLUGS = new Set(['velocity', 'limbo', 'votifier', 'service', 'proxy', 'infra'])
const isTechSrv = (s) =>
  TECH_SLUGS.has(String(s?.server_core || '').toLowerCase())
  || TECH_SLUGS.has(String(s?.loader || '').toLowerCase())
  || TECH_SLUGS.has(String(s?.slug || '').toLowerCase())

const sortedServers = computed(() => {
  const allowed = authState.user?.admin_servers
  return [...serverState.list]
    .filter((s) => !Array.isArray(allowed) || allowed.includes(s.slug))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
})
const gameServers = computed(() => sortedServers.value.filter((s) => !isTechSrv(s)))
const techServers = computed(() => sortedServers.value.filter((s) => isTechSrv(s)))

// If the chosen server is not one of theirs, move them to the first that is.
watch([sortedServers, () => serverState.activeSlug], ([list, slug]) => {
  if (list.length && !list.some((s) => s.slug === slug)) setActiveServer(list[0].slug)
}, { immediate: true })

function pickServer(slug) {
  setActiveServer(slug)
  serverMenuOpen.value = false
}

// ── Акцент от активного сервера — админка перекрашивается как сайт/лаунчер ──
function parseHex(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const themeVars = computed(() => {
  const rgb = parseHex(activeServer.value?.accent_color) || [124, 58, 237]
  return {
    '--adm-acc': `rgb(${rgb.join(',')})`,
    '--adm-acc-rgb': rgb.join(','),
  }
})

const displayName = computed(() => auth.state.playerAccount?.minecraft_nickname || auth.state.user?.site_login || 'Админ')
const pageTitle = computed(() => (typeof route.meta?.title === 'string' ? route.meta.title : 'Панель управления'))

const srvOnline = computed(() => activeServer.value?.status?.online ?? null)
const srvPlayers = computed(() => activeServer.value?.status?.players_online ?? 0)

// ── Навигация: группы кодируют скоуп данных ─────────────────────
const icons = {
  roles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.5"/></svg>',
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
  metrika: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  files: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  backups: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>',
  monitoring: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  market: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  nations: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
  battlepass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  anticheat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  players: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  donate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33"/></svg>',
  servers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>',
  suggestions: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  feedback: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z"/></svg>',
  crashes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  landing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>',
  mods: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  launcher: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91 0z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>',
  funnel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>',
  authKey: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>',
  upgrader: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  trader: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>',
  punish: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 13-7.5 7.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L11 10"/><path d="m16 16 6-6"/><path d="m8 8 6-6"/><path d="m9 7 8 8"/><path d="m21 11-8-8"/></svg>',
  retention: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>',
  cosmetics: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>',
  partners: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  staff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>',
  audit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
}

// Per-server admin views (meta.serverScoped) are keyed by the active server slug so
// switching servers remounts them and refetches scoped data. Global views keep a
// stable key and are never remounted on a server switch (no lost edits).
const routeScopeKey = computed(() =>
  route.meta?.serverScoped ? `srv-${serverState.activeSlug || 'none'}` : 'global',
)

const isAdmin = computed(() => !!authState.user?.is_admin)

// nav item visible if: adminOnly→full admin; else no perm→any staff; else holds perm.
// item.feature → opt-in per-server: shown only when the active server explicitly
// has features[feature] === true (unlike serverFeatureEnabled which is opt-out).
// item.serverFeature → opt-out per-server: hidden only when the active server has
// features[serverFeature] === false, so a section can be switched off for one server
// and brought back from the server card without touching other servers.
// Sections that need the server's files or process on THIS machine: an external server
// (is_external — a partner's machine) cannot have them. «Античит» shows there once VoidRpGuard
// reports the anticheat module (activeServer.modules comes from fresh plugin heartbeats).
const onOurMachine = (s) => !s?.is_external

function canSee(item) {
  if (item.when && !item.when(activeServer.value)) return false
  if (item.feature && activeServer.value?.features?.[item.feature] !== true) return false
  if (item.serverFeature && activeServer.value?.features?.[item.serverFeature] === false) return false
  if (item.adminOnly) return isAdmin.value
  if (item.staffManager) return canManageStaff()
  if (item.staffTab) return canSeeStaffTab()
  if (Array.isArray(item.anyPerm)) return item.anyPerm.some((p) => hasPermission(p))
  if (!item.perm) return true
  return hasPermission(item.perm)
}

const navGroups = computed(() => {
  const groups = [
    {
      key: 'overview',
      label: 'Обзор',
      items: [
        { to: '/admin', label: 'Дашборд', exact: true, icon: icons.dashboard },
        { to: '/admin/metrika', label: 'Метрика', icon: icons.metrika, perm: 'metrika.view' },
        { to: '/admin/funnel', label: 'Воронка новичка', icon: icons.funnel, perm: 'players.view' },
      ],
    },
    {
      // Разделы этой группы показывают данные ВЫБРАННОГО сервера
      key: 'server',
      label: activeServer.value?.name || 'Сервер',
      scoped: true,
      items: [
        { to: '/admin/monitoring', label: 'Мониторинг', icon: icons.monitoring, perm: 'monitoring.view' },
        { to: '/admin/backups', label: 'Бэкапы', icon: icons.backups, perm: 'backups.view', when: onOurMachine },
        // on a partner's server the files go through VoidRpPerms (modules.files); the page explains how to turn it on
        { to: '/admin/files', label: 'Файлы', icon: icons.files, perm: 'files.view' },
        { to: '/admin/mods', label: 'Моды и плагины', icon: icons.mods, anyPerm: ['mods.view', 'plugins.view'] },
        { to: '/admin/auth', label: 'Авторизация', icon: icons.authKey, perm: 'servers.manage' },
        { to: '/admin/market', label: 'Рынок', icon: icons.market, perm: 'market.view', serverFeature: 'economy' },
        { to: '/admin/upgrader', label: 'Апгрейдер', icon: icons.upgrader, perm: 'upgrader.view', serverFeature: 'upgrader' },
        { to: '/admin/trader', label: 'Скупщик', icon: icons.trader, perm: 'trader.view', serverFeature: 'trader' },
        { to: '/admin/donate', label: 'Донаты', icon: icons.donate, perm: 'donate.view', when: (s) => !s || s.donate_enabled !== false },
        { to: '/admin/salary', label: 'Зарплата', icon: icons.market, perm: 'salary.view', serverFeature: 'salary' },
        { to: '/admin/royale', label: 'Королевская битва', icon: icons.battlepass, perm: 'royale.view', when: (s) => s?.slug === 'royale' || s?.features?.royale === true },
        { to: '/admin/build', label: 'Турнир стройки', icon: icons.battlepass, perm: 'build.view', when: (s) => s?.slug === 'build' || s?.features?.build === true },
        { to: '/admin/classic', label: 'Модули Classic', icon: icons.mods, perm: 'servers.manage', when: (s) => s?.slug === 'classic' || s?.features?.classic === true },
        { to: '/admin/nations', label: 'Государства', icon: icons.nations, perm: 'nations.view', serverFeature: 'nations' },
        { to: '/admin/battlepass', label: 'Battle Pass', icon: icons.battlepass, perm: 'battlepass.view', serverFeature: 'battlepass' },
        { to: '/admin/game-perms', label: 'Права в игре', icon: icons.roles, perm: 'game.view' },
        { to: '/admin/item-bans', label: 'Бан предметов', icon: icons.anticheat, perm: 'items.bans.view', feature: 'item_bans' },
        { to: '/admin/integration', label: 'Интеграция', icon: icons.mods, perm: 'integration.view', when: (s) => !!s?.is_external },
        { to: '/admin/anticheat', label: 'Античит', icon: icons.anticheat, perm: 'anticheat.view', count: 'anticheat', when: (s) => s?.features?.anticheat !== false && (onOurMachine(s) || (s?.modules || []).includes('anticheat')) },
        { to: '/admin/punishments', label: 'Наказания', icon: icons.punish, perm: 'punishments.view' },
        { to: '/admin/retention', label: 'Возврат игроков', icon: icons.retention, perm: 'retention.view' },
        { to: '/admin/bots', label: 'Нагрузочные боты', icon: icons.players, perm: 'bots.view', when: (s) => onOurMachine(s) },
      ],
    },
    {
      key: 'platform',
      label: 'Платформа',
      items: [
        { to: '/admin/players', label: 'Игроки', icon: icons.players, perm: 'players.view' },
        { to: '/admin/cosmetics', label: 'Косметика', icon: icons.cosmetics, perm: 'figura.cosmetics.manage' },
        { to: '/admin/server', label: 'Серверы', icon: icons.servers, perm: 'servers.manage' },
        { to: '/admin/partners', label: 'Партнёры', icon: icons.partners, adminOnly: true },
        { to: '/admin/launcher', label: 'Лаунчер', icon: icons.launcher, perm: 'launcher.view' },
        { to: '/admin/moderators', label: 'Сотрудники', icon: icons.staff, staffTab: true },
        { to: '/admin/roles', label: 'Роли', icon: icons.roles, staffManager: true },
        { to: '/admin/audit', label: 'Журнал действий', icon: icons.audit, perm: 'audit.view' },
      ],
    },
    {
      key: 'feedback',
      label: 'Обратная связь',
      items: [
        { to: '/admin/mod-suggestions', label: 'Предложения модов', icon: icons.suggestions, perm: 'mod_suggestions.view', count: 'suggestions' },
        { to: '/admin/feedback', label: 'Обращения', icon: icons.feedback, perm: 'feedback.view', count: 'feedback' },
        { to: '/admin/launcher-crashes', label: 'Краши лаунчера', icon: icons.crashes, perm: 'crashes.view', count: 'crashes' },
        { to: '/admin/launcher-crash-rules', label: 'Правила крашей', icon: icons.crashes, perm: 'crashes.view' },
      ],
    },
    {
      key: 'site',
      label: 'Сайт',
      items: [
        { to: '/admin/landing', label: 'Главная страница', icon: icons.landing, perm: 'landing.manage' },
        { to: '/admin/news', label: 'Новости', icon: icons.suggestions, anyPerm: ['news.updates.view', 'news.media.view'] },
      ],
    },
  ]
  return groups
    .map((g) => ({ ...g, items: g.items.filter(canSee) }))
    .filter((g) => g.items.length > 0)
})

// ── Избранное, свёрнутые группы, счётчики, поиск, крошки ──
const allItems = computed(() => navGroups.value.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label, groupKey: g.key }))))
const pinnedItems = computed(() => navPrefs.pins.map((to) => allItems.value.find((i) => i.to === to)).filter(Boolean))
const collapsed = (g) => navPrefs.collapsed.includes(g.key) && !g.items.some(isActive)

const counts = ref({})
async function loadCounts() {
  try { counts.value = await getNavCounts(authState.accessToken, navPrefs.seen, serverState.activeSlug || '') } catch { /* no numbers this time */ }
}
const groupCount = (g) => g.items.reduce((a, i) => a + (i.count ? counts.value[i.count] || 0 : 0), 0)
let countsTimer = null
onMounted(() => { loadCounts(); countsTimer = setInterval(loadCounts, 60000) })
onBeforeUnmount(() => clearInterval(countsTimer))
watch(() => serverState.activeSlug, loadCounts)
// Opening a section counts as having seen what is new there.
const SEEN_BY_PATH = { '/admin/feedback': 'feedback', '/admin/mod-suggestions': 'suggestions', '/admin/launcher-crashes': 'crashes' }
watch(() => route.path, (path) => {
  clearCrumbs()
  const key = SEEN_BY_PATH[path]
  if (key) { markSeen(key); counts.value = { ...counts.value, [key]: 0 } }
}, { immediate: true })

const currentItem = computed(() => allItems.value.find(isActive))
const crumbs = computed(() => {
  const out = []
  const item = currentItem.value
  if (item && item.to !== '/admin') {
    out.push({ label: item.group })
    out.push({ label: item.label, to: crumbState.extra.length ? item.to : null })
  } else {
    out.push({ label: pageTitle.value })
  }
  return [...out, ...crumbState.extra]
})
const isPlatform = computed(() => !!(authState.user?.is_admin || authState.user?.permissions?.includes('servers.manage')))

function isActive(item) {
  if (item.exact) return route.path === item.to
  return route.path === item.to || route.path.startsWith(item.to + '/')
}

const noteIcons = {
  error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
}
function noteIcon(level) { return noteIcons[level] || noteIcons.info }

async function handleLogout() {
  sidebarOpen.value = false
  await logoutCurrentSession()
}
</script>

<template>
  <div class="adm-shell adm-root" :style="themeVars">
    <!-- Overlay (mobile) -->
    <Transition name="adm-fade">
      <div v-if="sidebarOpen" class="adm-overlay" @click="sidebarOpen = false" />
    </Transition>

    <!-- ── Sidebar ─────────────────────────────────────────────── -->
    <aside class="adm-sidebar" :class="{ 'adm-sidebar--open': sidebarOpen, 'adm-sidebar--collapsed': sidebarCollapsed }">
      <div class="adm-brand-row">
        <RouterLink to="/admin" class="adm-brand" @click="sidebarOpen = false">
          <div class="adm-brand__icon">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </div>
          <div class="adm-brand__text">
            <span class="adm-brand__name">VoidRP</span>
            <span class="adm-brand__tag">Admin</span>
          </div>
        </RouterLink>
        <button
          type="button"
          class="adm-collapse-btn"
          :aria-label="sidebarCollapsed ? 'Развернуть меню' : 'Свернуть меню'"
          @mouseenter="showNavTip($event, sidebarCollapsed ? 'Развернуть меню' : 'Свернуть меню')"
          @mouseleave="hideNavTip"
          @click="toggleSidebarCollapse"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <polyline v-if="!sidebarCollapsed" points="15 18 9 12 15 6" />
            <polyline v-else points="9 18 15 12 9 6" />
          </svg>
        </button>
      </div>

      <div class="adm-find-wrap">
        <svg class="adm-find-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          v-model="navQuery"
          type="text"
          class="adm-find-input"
          placeholder="Фильтр меню..."
          aria-label="Фильтр меню"
        />
        <button v-if="navQuery" type="button" class="adm-find-clear" aria-label="Очистить" @click="navQuery = ''">×</button>
        <button v-else type="button" class="adm-find-kbd" title="Командная палитра (Ctrl+K)" @click="paletteOpen = true; sidebarOpen = false">Ctrl K</button>
      </div>

      <nav class="adm-nav">
        <div v-if="pinnedItems.length" class="adm-nav__group adm-nav__group--pins">
          <div class="adm-nav__label"><span class="adm-nav__label-text">Избранное</span></div>
          <RouterLink
            v-for="item in pinnedItems"
            :key="`pin-${item.to}`"
            :to="item.to"
            class="adm-nav__item"
            :class="{ 'adm-nav__item--active': isActive(item) }"
            @mouseenter="showNavTip($event, item.label, 'Избранное', item.count ? counts[item.count] : 0)"
            @mouseleave="hideNavTip"
            @click="sidebarOpen = false; hideNavTip()"
          >
            <!-- eslint-disable-next-line vue/no-v-html -->
            <span class="adm-nav__icon" v-html="item.icon" />
            <span class="adm-nav__text">{{ item.label }}</span>
            <span v-if="item.count && counts[item.count]" class="adm-nav__count">{{ counts[item.count] > 99 ? '99+' : counts[item.count] }}</span>
            <button type="button" class="adm-nav__pin is-on" title="Убрать из избранного" @click.prevent.stop="togglePin(item.to)">★</button>
          </RouterLink>
        </div>
        <div v-for="group in filteredNavGroups" :key="group.key" class="adm-nav__group" :class="{ 'adm-nav__group--scoped': group.scoped }">
          <button type="button" class="adm-nav__label" :aria-expanded="Boolean(navQuery) || !collapsed(group)" @click="toggleGroup(group.key)">
            <span v-if="group.scoped" class="adm-nav__label-dot" :class="srvOnline ? 'is-on' : ''" />
            <span class="adm-nav__label-text">{{ group.label }}</span>
            <span v-if="collapsed(group) && !navQuery && groupCount(group)" class="adm-nav__count adm-nav__count--sm">{{ groupCount(group) }}</span>
            <svg class="adm-nav__chev" :class="{ 'is-closed': !navQuery && collapsed(group) }" width="9" height="9" viewBox="0 0 10 6" fill="none"><path d="M1 1l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
          <template v-if="navQuery || !collapsed(group)">
            <RouterLink
              v-for="item in group.items"
              :key="item.to"
              :to="item.to"
              class="adm-nav__item"
              :class="{ 'adm-nav__item--active': isActive(item) }"
              @mouseenter="showNavTip($event, item.label, group.label, item.count ? counts[item.count] : 0)"
              @mouseleave="hideNavTip"
              @click="sidebarOpen = false; hideNavTip()"
            >
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span class="adm-nav__icon" v-html="item.icon" />
              <span class="adm-nav__text">{{ item.label }}</span>
              <span v-if="item.count && counts[item.count]" class="adm-nav__count">{{ counts[item.count] > 99 ? '99+' : counts[item.count] }}</span>
              <button type="button" class="adm-nav__pin" :class="{ 'is-on': navPrefs.pins.includes(item.to) }" :title="navPrefs.pins.includes(item.to) ? 'Убрать из избранного' : 'В избранное'" @click.prevent.stop="togglePin(item.to)">★</button>
            </RouterLink>
          </template>
        </div>
      </nav>

      <div class="adm-sidebar__bottom">
        <RouterLink
          to="/"
          class="adm-back-link"
          @mouseenter="showNavTip($event, 'Вернуться на сайт')"
          @mouseleave="hideNavTip"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          <span>Вернуться на сайт</span>
        </RouterLink>
      </div>
    </aside>

    <!-- Плавающий мгновенный тултип для свёрнутого сайдбара -->
    <Teleport to="body">
      <Transition name="adm-tip">
        <div
          v-if="navTip && sidebarCollapsed"
          class="adm-floating-tip"
          :style="{ top: `${navTip.top}px`, left: `${navTip.left}px`, '--tip-acc': themeVars['--adm-acc'] || '#7c3aed' }"
        >
          <span class="adm-floating-tip__arrow" />
          <div class="adm-floating-tip__body">
            <span v-if="navTip.group" class="adm-floating-tip__group">{{ navTip.group }}</span>
            <div class="adm-floating-tip__row">
              <span class="adm-floating-tip__label">{{ navTip.label }}</span>
              <span v-if="navTip.count" class="adm-floating-tip__badge">{{ navTip.count > 99 ? '99+' : navTip.count }}</span>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <!-- ── Main ────────────────────────────────────────────────── -->
    <div class="adm-main">
      <header class="adm-topbar">
        <button class="adm-topbar__burger" aria-label="Меню" @click="sidebarOpen = !sidebarOpen">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        </button>

        <nav class="adm-crumbs" aria-label="Где вы">
          <template v-for="(c, i) in crumbs" :key="i">
            <span v-if="i" class="adm-crumbs__sep" aria-hidden="true">/</span>
            <RouterLink v-if="c.to" :to="c.to" class="adm-crumbs__link">{{ c.label }}</RouterLink>
            <span v-else class="adm-crumbs__item" :class="{ 'adm-crumbs__item--last': i === crumbs.length - 1 }">{{ c.label }}</span>
          </template>
        </nav>

        <!-- Быстрые разделы активного сервера (без дублирования переключателя серверов) -->
        <div class="adm-quick-bar">
          <RouterLink
            v-for="q in quickLinks"
            :key="q.to"
            :to="q.to"
            class="adm-quick-btn"
            :class="{ 'is-active': route.path === q.to }"
            :title="q.label"
          >{{ q.short }}</RouterLink>
        </div>

        <div class="adm-topbar__right">
          <button type="button" class="adm-topbar__find" aria-label="Быстрый поиск" title="Быстрый поиск (Ctrl+K)" @click="paletteOpen = true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </button>
          <!-- Переключатель сервера: скоупит рынок/нации/БП/античит/дашборд -->
          <div ref="serverMenuRef" class="adm-srv">
            <button
              class="adm-srv__btn"
              :aria-expanded="serverMenuOpen"
              title="Активный сервер — рынок, нации, БП, античит и дашборд показываются по нему"
              @click="serverMenuOpen = !serverMenuOpen"
            >
              <span class="adm-dot" :class="srvOnline ? 'adm-dot--ok' : srvOnline === false ? 'adm-dot--err' : ''" />
              <span class="adm-srv__name">{{ activeServer?.name || 'Сервер' }}</span>
              <span v-if="srvOnline" class="adm-srv__count adm-num">{{ srvPlayers }} онлайн</span>
              <svg class="adm-srv__chev" :class="{ 'is-open': serverMenuOpen }" width="10" height="10" viewBox="0 0 10 6" fill="none"><path d="M1 1l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>

            <Transition name="adm-pop">
              <div v-if="serverMenuOpen" class="adm-srv__menu">
                <div class="adm-srv__menu-label">Игровые серверы</div>
                <button
                  v-for="s in gameServers"
                  :key="s.slug"
                  class="adm-srv__opt"
                  :class="{ 'is-active': s.slug === serverState.activeSlug }"
                  @click="pickServer(s.slug)"
                >
                  <span class="adm-dot" :class="s.status?.online ? 'adm-dot--ok' : 'adm-dot--err'" />
                  <span class="adm-srv__opt-body">
                    <span class="adm-srv__opt-name">{{ s.name }}</span>
                    <span class="adm-srv__opt-meta adm-mono">
                      {{ s.status?.online ? `${s.status.players_online ?? 0} онлайн` : 'офлайн' }}{{ s.maintenance ? ' · тех. работы' : '' }}
                    </span>
                  </span>
                  <svg v-if="s.slug === serverState.activeSlug" class="adm-srv__opt-check" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                </button>
                <template v-if="techServers.length">
                  <div class="adm-srv__menu-label" style="margin-top: 0.45rem; padding-top: 0.45rem; border-top: 1px solid var(--adm-line)">Технические сервисы</div>
                  <button
                    v-for="s in techServers"
                    :key="s.slug"
                    class="adm-srv__opt"
                    :class="{ 'is-active': s.slug === serverState.activeSlug }"
                    @click="pickServer(s.slug)"
                  >
                    <span class="adm-dot" :class="s.status?.online ? 'adm-dot--ok' : 'adm-dot--err'" />
                    <span class="adm-srv__opt-body">
                      <span class="adm-srv__opt-name">{{ s.name }}</span>
                      <span class="adm-srv__opt-meta adm-mono">
                        {{ s.status?.online ? 'работает' : 'офлайн' }} · :{{ s.port }}
                      </span>
                    </span>
                    <svg v-if="s.slug === serverState.activeSlug" class="adm-srv__opt-check" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  </button>
                </template>
                <div class="adm-srv__menu-hint">Рынок, нации, БП, античит и дашборд — по этому серверу</div>
              </div>
            </Transition>
          </div>

          <button type="button" class="adm-feed-btn" aria-label="Лента событий" title="Лента событий: действия, сбои, сборки" @click="feedOpen = true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>
          </button>

          <!-- Колокольчик уведомлений: все отчёты из /admin/notifications + локальные алерты -->
          <div ref="notifRef" class="adm-bell">
            <button
              class="adm-bell__btn"
              :class="{ 'is-open': notifOpen }"
              :aria-expanded="notifOpen"
              aria-label="Уведомления"
              title="Уведомления"
              @click="notifOpen = !notifOpen"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              <span
                v-if="notifications.length"
                class="adm-bell__badge"
                :class="'adm-bell__badge--' + topLevel"
              >{{ notifications.length > 99 ? '99+' : notifications.length }}</span>
            </button>

            <Transition name="adm-pop">
              <div v-if="notifOpen" class="adm-bell__menu">
                <div class="adm-bell__head">
                  <span class="adm-bell__head-title">Уведомления</span>
                  <div class="adm-bell__head-right">
                    <span
                      v-if="sortedServers.length"
                      class="adm-health__pill"
                      :class="onlineServersCount === sortedServers.length ? 'is-ok' : onlineServersCount > 0 ? 'is-warn' : 'is-err'"
                      title="Серверов онлайн"
                    >{{ onlineServersCount }}/{{ sortedServers.length }} онлайн</span>
                    <button v-if="notifications.length" class="adm-bell__clear" @click="dismissAll">Скрыть все</button>
                  </div>
                </div>

                <div v-if="sortedServers.length" class="adm-health__chips">
                  <button
                    v-for="srv in sortedServers"
                    :key="srv.slug"
                    type="button"
                    class="adm-health__chip"
                    :class="{ 'is-off': !isSrvOnline(srv) }"
                    :title="`${srv.name} — открыть мониторинг`"
                    @click="openServerOps(srv.slug)"
                  >
                    <span class="adm-health__dot" :class="isSrvOnline(srv) ? 'is-on' : 'is-off'" />
                    <span class="adm-health__chip-name">{{ srv.name.replace(/^VoidRP:\s*/i, '') }}</span>
                    <span v-if="isSrvOnline(srv)" class="adm-health__chip-num">{{ serverPlayersCount(srv) }}</span>
                  </button>
                </div>

                <div v-if="notifications.length" class="adm-bell__list">
                  <div
                    v-for="n in notifications"
                    :key="n.id"
                    class="adm-note"
                    :class="'adm-note--' + n.level"
                    role="status"
                  >
                    <span class="adm-note__icon" v-html="noteIcon(n.level)" />
                    <div class="adm-note__body">
                      <span class="adm-note__title">{{ n.title }}</span>
                      <span class="adm-note__msg">{{ n.message }}</span>
                      <RouterLink v-if="n.link" :to="n.link" class="adm-note__link" @click="notifOpen = false">Открыть →</RouterLink>
                    </div>
                    <button class="adm-note__close" title="Скрыть" @click="dismissNotif(n)">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>
                  </div>
                </div>

                <div v-else class="adm-bell__empty">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                  <span>Нет новых уведомлений</span>
                </div>
              </div>
            </Transition>
          </div>

          <!-- Пользователь -->
          <div class="adm-user">
            <div class="adm-avatar">{{ displayName.charAt(0).toUpperCase() }}</div>
            <span class="adm-user__name">{{ displayName }}</span>
            <button class="adm-user__logout" title="Выйти из аккаунта" @click="handleLogout">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            </button>
          </div>
        </div>
      </header>

      <div class="adm-content">
        <MfaGate v-if="securityState.gate" :key="securityState.gate" :mode="securityState.gate" @done="onMfaDone" />
        <RouterView v-else :key="`${routeScopeKey}:${gateKey}`" />
      </div>
    </div>

    <!-- Единая модалка подтверждения для всей админки -->
    <ConfirmDialog />
    <AdminFeedPanel v-if="feedOpen" @close="feedOpen = false" />
    <AdminMobileActions v-if="!securityState.gate" ref="mobileActionsRef" @feed="feedOpen = true" />

    <!-- Мобильный нижний стеклянный Dock (iOS Bottom Tab Bar) -->
    <nav v-if="!securityState.gate" class="adm-dock" aria-label="Быстрая навигация">
      <RouterLink to="/admin" class="adm-dock__item" :class="{ 'is-active': route.path === '/admin' }">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
        <span>Обзор</span>
      </RouterLink>
      <RouterLink to="/admin/monitoring" class="adm-dock__item" :class="{ 'is-active': route.path.startsWith('/admin/monitoring') }">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        <span>Монитор</span>
      </RouterLink>
      <button type="button" class="adm-dock__act" aria-label="Быстрые действия" @click="mobileActionsRef?.openSheet()">
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" /></svg>
      </button>
      <RouterLink to="/admin/players" class="adm-dock__item" :class="{ 'is-active': route.path.startsWith('/admin/players') }">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/></svg>
        <span>Игроки</span>
      </RouterLink>
      <button type="button" class="adm-dock__item" :class="{ 'is-active': sidebarOpen }" @click="sidebarOpen = !sidebarOpen">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        <span>Меню</span>
      </button>
    </nav>
    <AdminCommandPalette
      v-if="paletteOpen"
      :sections="allItems"
      :servers="sortedServers"
      :platform="isPlatform"
      :sidebar-collapsed="sidebarCollapsed"
      @toggle-sidebar="toggleSidebarCollapsed"
      @close="paletteOpen = false"
    />
  </div>
</template>

<style scoped>
*, *::before, *::after { box-sizing: border-box; }

.adm-root {
  display: flex;
  min-height: 100vh;
  overflow-x: clip;
}

/* ── Sidebar (Floating Obsidian Glass на ПК) ────────────────── */
.adm-sidebar {
  width: 252px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(240px 120px at 50% 0%, rgba(var(--adm-acc-rgb), 0.16), transparent 72%),
    linear-gradient(180deg, rgba(18, 22, 36, 0.94), rgba(9, 11, 20, 0.97));
  backdrop-filter: blur(24px) saturate(165%);
  border-right: 1px solid rgba(255, 255, 255, 0.1);
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 50;
  transform: translateX(-100%);
  transition: transform 0.22s cubic-bezier(.4,0,.2,1);
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.adm-sidebar::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}
@media (min-width: 900px) {
  .adm-sidebar {
    position: fixed;
    top: 12px;
    bottom: 12px;
    left: 12px;
    height: calc(100vh - 24px);
    border-radius: 20px;
    border: 1px solid rgba(255, 255, 255, 0.11);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.11), 0 24px 64px rgba(0, 0, 0, 0.6);
    transform: none;
    z-index: 40;
  }
  .adm-main { margin-left: 276px; transition: margin-left 0.18s ease; }
  .adm-sidebar--collapsed ~ .adm-main { margin-left: 92px; }
}
.adm-sidebar--open { transform: translateX(0); box-shadow: 8px 0 50px rgba(0,0,0,0.55); }
@media (max-width: 899px) {
  .adm-sidebar { width: min(300px, 85vw); }
  .adm-nav__item { padding: 0.6rem 0.85rem; font-size: 0.88rem; }
}

/* Бренд */
.adm-brand {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 1.05rem 1rem 0.95rem;
  text-decoration: none;
  border-bottom: 1px solid var(--adm-line);
}
.adm-brand__icon {
  width: 2rem;
  height: 2rem;
  border-radius: 9px;
  background: linear-gradient(135deg, var(--adm-acc), rgba(var(--adm-acc-rgb), 0.55));
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  flex-shrink: 0;
  box-shadow: 0 4px 18px rgba(var(--adm-acc-rgb), 0.35);
  transition: background 0.4s, box-shadow 0.4s;
}
.adm-brand__text { display: flex; align-items: baseline; gap: 0.35rem; }
.adm-brand__name { font-family: var(--font-display); font-size: 0.92rem; font-weight: 800; letter-spacing: -0.02em; color: var(--adm-text); }
.adm-brand__tag {
  font-family: var(--adm-mono);
  font-size: 0.62rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: var(--adm-acc-text);
  transition: color 0.4s;
}

/* Навигация */
.adm-nav { flex: 1; padding: 0.65rem 0.6rem 0.9rem; display: flex; flex-direction: column; gap: 0.72rem; }

.adm-nav__group { display: flex; flex-direction: column; gap: 0.1rem; }

/* Группа выбранного сервера: акцентная рейка кодирует «данные по серверу» */
.adm-nav__group--scoped {
  position: relative;
  padding-left: 0.55rem;
  margin-left: 0.15rem;
}
.adm-nav__group--scoped::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.2rem;
  bottom: 0.2rem;
  width: 2px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--adm-acc), rgba(var(--adm-acc-rgb), 0.15));
  transition: background 0.4s;
}

.adm-nav__label {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.2rem 0.7rem 0.35rem;
  font-size: 0.64rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--adm-dim);
  white-space: nowrap;
  overflow: hidden;
}
.adm-nav__group--scoped .adm-nav__label { color: var(--adm-acc-text); transition: color 0.4s; }
.adm-nav__label-text { overflow: hidden; text-overflow: ellipsis; }
.adm-nav__label-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--adm-faint); flex-shrink: 0; }
.adm-nav__label-dot.is-on { background: var(--adm-ok); box-shadow: 0 0 5px rgba(52,211,153,0.7); }

.adm-nav__item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.44rem 0.72rem;
  border-radius: 9px;
  border: 1px solid transparent;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--adm-mut);
  text-decoration: none;
  transition: background-color 0.14s, color 0.14s, border-color 0.14s;
}
.adm-nav__item:hover { background: rgba(148,163,184,0.09); color: var(--adm-text); }
.adm-nav__item--active {
  background: linear-gradient(90deg, rgba(var(--adm-acc-rgb), 0.22), rgba(var(--adm-acc-rgb), 0.08));
  border-color: var(--adm-acc-line);
  color: #fff;
  box-shadow: inset 3px 0 0 var(--adm-acc);
  transition: background-color 0.35s, color 0.35s, border-color 0.35s;
}
.adm-nav__icon { display: flex; align-items: center; flex-shrink: 0; opacity: 0.7; }
.adm-nav__icon :deep(svg) { width: 15px; height: 15px; }
.adm-nav__item--active .adm-nav__icon, .adm-nav__item:hover .adm-nav__icon { opacity: 1; }
.adm-nav__text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Поиск, свёртывание групп, счётчики, избранное */
.adm-find { margin: 0.8rem 0.7rem 0; display: flex; align-items: center; gap: 0.5rem; padding: 0.52rem 0.72rem; border-radius: 11px; border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.04); color: var(--adm-mut); font: inherit; font-size: 0.8rem; font-weight: 600; cursor: pointer; transition: border-color 0.14s, color 0.14s, background-color 0.14s; }
.adm-find:hover { color: var(--adm-text); border-color: var(--adm-acc-line); background: rgba(var(--adm-acc-rgb), 0.08); }
.adm-find span { flex: 1; text-align: left; }
.adm-find kbd { font-family: var(--adm-mono); font-size: 0.58rem; padding: 0.08rem 0.3rem; border-radius: 4px; border: 1px solid var(--adm-line-strong); color: var(--adm-dim); }
button.adm-nav__label { width: 100%; border: 0; background: none; cursor: pointer; font-family: inherit; text-align: left; border-radius: 6px; }
button.adm-nav__label:hover { color: var(--adm-mut); }
.adm-nav__label-text { flex: 1; min-width: 0; }
.adm-nav__chev { flex-shrink: 0; opacity: 0; transition: transform 0.16s, opacity 0.13s; }
.adm-nav__label:hover .adm-nav__chev, .adm-nav__chev.is-closed { opacity: 0.8; }
.adm-nav__chev.is-closed { transform: rotate(-90deg); }
.adm-nav__count { margin-left: auto; min-width: 1.15rem; height: 1.15rem; padding: 0 0.3rem; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; font-size: 0.62rem; font-weight: 900; background: var(--adm-acc); color: #fff; letter-spacing: 0; }
.adm-nav__count--sm { margin-left: 0; height: 1rem; min-width: 1rem; font-size: 0.56rem; }
.adm-nav__item { position: relative; }
.adm-nav__pin { margin-left: auto; border: 0; background: none; padding: 0 0.1rem; font-size: 0.8rem; line-height: 1; color: var(--adm-faint); cursor: pointer; opacity: 0; transition: opacity 0.12s, color 0.12s; }
.adm-nav__count + .adm-nav__pin { margin-left: 0.3rem; }
.adm-nav__item:hover .adm-nav__pin, .adm-nav__pin:focus-visible { opacity: 1; }
.adm-nav__pin:hover { color: var(--adm-warn); }
.adm-nav__group--pins .adm-nav__pin.is-on { color: var(--adm-warn); }
.adm-nav__item .adm-nav__pin.is-on { color: var(--adm-warn); }
@media (hover: none) { .adm-nav__pin { opacity: 0.6; } }

/* Низ сайдбара */
.adm-sidebar__bottom { padding: 0.7rem 0.65rem; border-top: 1px solid var(--adm-line); }
.adm-back-link {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.7rem;
  border-radius: 8px;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--adm-dim);
  text-decoration: none;
  transition: color 0.13s, background-color 0.13s;
}
.adm-back-link:hover { color: var(--adm-mut); background: rgba(148,163,184,0.06); }

/* ── Overlay ─────────────────────────────────────────────────── */
.adm-overlay {
  position: fixed;
  inset: 0;
  background: rgba(2,4,9,0.65);
  z-index: 49;
  backdrop-filter: blur(2px);
}
@media (min-width: 900px) { .adm-overlay { display: none; } }

/* ── Main / Topbar ───────────────────────────────────────────── */
.adm-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }

.adm-topbar {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.6rem 1.25rem;
  min-height: 56px;
  background: rgba(16, 20, 34, 0.82);
  backdrop-filter: blur(24px) saturate(170%);
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  position: sticky;
  top: 0;
  z-index: 40;
}
@media (min-width: 900px) {
  .adm-topbar {
    margin: 12px 18px 0;
    top: 12px;
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.11);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 14px 36px rgba(0, 0, 0, 0.45);
  }
}
@media (max-width: 640px) { .adm-topbar { padding: 0.5rem 0.75rem; } }

/* ── Нижний стеклянный Dock на мобильных (< 900px) ───────────── */
.adm-dock { display: none; }
@media (max-width: 899px) {
  .adm-dock {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    z-index: 45;
    height: 62px;
    padding: 0 0.45rem;
    border-radius: 22px;
    background: linear-gradient(180deg, rgba(24, 28, 46, 0.9), rgba(12, 15, 26, 0.94));
    backdrop-filter: blur(26px) saturate(185%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 18px 44px rgba(0, 0, 0, 0.72);
    display: grid;
    grid-template-columns: 1fr 1fr auto 1fr 1fr;
    align-items: center;
    gap: 0.15rem;
  }
}
.adm-dock__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 48px;
  border: none;
  border-radius: 14px;
  background: transparent;
  color: var(--adm-dim);
  font: inherit;
  font-size: 0.64rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: color 0.15s, background-color 0.15s;
}
.adm-dock__item.is-active {
  color: #fff;
  background: rgba(var(--adm-acc-rgb), 0.18);
}
.adm-dock__item.is-active svg { color: var(--adm-acc-text); }
.adm-dock__act {
  width: 46px;
  height: 46px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: linear-gradient(145deg, rgba(var(--adm-acc-rgb), 1), rgba(var(--adm-acc-rgb), 0.76));
  color: #fff;
  display: grid;
  place-items: center;
  margin: 0 0.2rem;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32), 0 8px 24px rgba(var(--adm-acc-rgb), 0.5);
  cursor: pointer;
  transition: transform 0.14s;
}
.adm-dock__act:active { transform: scale(0.93); }

.adm-topbar__burger {
  display: none;
  background: none;
  border: none;
  color: var(--adm-mut);
  cursor: pointer;
  padding: 0.25rem;
  border-radius: 7px;
}
.adm-topbar__burger:hover { color: var(--adm-text); }
@media (max-width: 899px) { .adm-topbar__burger { display: flex; } }

.adm-crumbs { display: flex; align-items: center; gap: 0.45rem; min-width: 0; overflow: hidden; white-space: nowrap; font-size: 0.82rem; }
.adm-crumbs__item, .adm-crumbs__link { color: var(--adm-dim); font-weight: 700; overflow: hidden; text-overflow: ellipsis; text-decoration: none; }
.adm-crumbs__link:hover { color: var(--adm-text); }
.adm-crumbs__item--last { color: var(--adm-text); font-weight: 800; }
.adm-crumbs__sep { color: var(--adm-faint); }
@media (max-width: 640px) { .adm-crumbs { display: none; } }
.adm-feed-btn { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 11px; border: 1px solid var(--adm-line); background: rgba(255,255,255,0.04); color: var(--adm-mut); cursor: pointer; }
.adm-feed-btn:hover { color: var(--adm-text); background: rgba(255,255,255,0.09); }
@media (max-width: 640px) { .adm-feed-btn { display: none; } .adm-topbar__right { gap: 0.4rem; margin-left: auto; } .adm-srv__btn { max-width: 175px; } }
@media (max-width: 430px) { .adm-srv__btn { max-width: 155px; padding: 0.42rem 0.6rem; } .adm-topbar { gap: 0.45rem; } .adm-topbar__find { width: 34px; } .adm-bell__btn { width: 34px; } }
.adm-topbar__find { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 11px; border: 1px solid var(--adm-line); background: rgba(148,163,184,0.04); color: var(--adm-mut); cursor: pointer; }
.adm-topbar__find:hover { color: var(--adm-text); background: rgba(148,163,184,0.1); }
@media (min-width: 900px) { .adm-topbar__find { display: none; } }
.adm-topbar__title {
  font-size: 0.95rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--adm-text);
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.adm-topbar__right { margin-left: auto; display: flex; align-items: center; gap: 0.6rem; }

/* ── Переключатель сервера ───────────────────────────────────── */
.adm-srv { position: relative; }
.adm-srv__btn {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.42rem 0.7rem;
  border-radius: 10px;
  border: 1px solid var(--adm-acc-line);
  background: var(--adm-acc-soft);
  color: var(--adm-text);
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
  transition: border-color 0.4s, background-color 0.4s, filter 0.13s;
  max-width: 300px;
}
.adm-srv__btn:hover { filter: brightness(1.15); }
.adm-srv__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.adm-srv__count {
  font-size: 0.66rem;
  font-weight: 700;
  color: var(--adm-mut);
  padding-left: 0.5rem;
  border-left: 1px solid var(--adm-line-strong);
  white-space: nowrap;
}
@media (max-width: 520px) { .adm-srv__count { display: none; } }
.adm-srv__chev { color: var(--adm-dim); flex-shrink: 0; transition: transform 0.18s; }
.adm-srv__chev.is-open { transform: rotate(180deg); }

.adm-srv__menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 60;
  width: 276px;
  padding: 0.55rem;
  background:
    radial-gradient(220px 80px at 50% 0%, rgba(var(--adm-acc-rgb), 0.2), transparent 72%),
    linear-gradient(180deg, rgba(18, 21, 34, 0.96), rgba(10, 12, 20, 0.98));
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 18px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 22px 60px rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(22px);
}
.adm-srv__menu-label {
  padding: 0.25rem 0.6rem 0.45rem;
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.13em;
  color: var(--adm-dim);
}
.adm-srv__opt {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  width: 100%;
  padding: 0.5rem 0.6rem;
  border: none;
  border-radius: 9px;
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background-color 0.13s;
}
.adm-srv__opt:hover { background: rgba(148,163,184,0.08); }
.adm-srv__opt.is-active { background: var(--adm-acc-soft); }
.adm-srv__opt-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.1rem; }
.adm-srv__opt-name { font-size: 0.8rem; font-weight: 800; color: var(--adm-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.adm-srv__opt-meta { font-size: 0.64rem; color: var(--adm-dim); }
.adm-srv__opt-check { color: var(--adm-acc-text); flex-shrink: 0; }
.adm-srv__menu-hint {
  margin-top: 0.35rem;
  padding: 0.5rem 0.6rem 0.25rem;
  border-top: 1px solid var(--adm-line);
  font-size: 0.63rem;
  line-height: 1.5;
  color: var(--adm-dim);
}

/* ── Пользователь ────────────────────────────────────────────── */
.adm-user {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.28rem 0.28rem 0.28rem 0.3rem;
  border-radius: 11px;
  border: 1px solid var(--adm-line);
  background: rgba(148,163,184,0.04);
}
.adm-user__name {
  font-size: 0.76rem;
  font-weight: 800;
  color: var(--adm-mut);
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 640px) { .adm-user__name { display: none; } }
.adm-user__logout {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--adm-faint);
  display: flex;
  align-items: center;
  padding: 0.3rem;
  border-radius: 7px;
  transition: color 0.13s, background-color 0.13s;
}
.adm-user__logout:hover { color: var(--adm-err); background: rgba(248,113,113,0.09); }

/* ── Колокольчик уведомлений ──────────────────────────────────── */
.adm-bell { position: relative; }
.adm-bell__head-right { display: flex; align-items: center; gap: 0.45rem; }
.adm-health__pill {
  font-family: var(--adm-mono);
  font-size: 0.66rem;
  font-weight: 700;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}
.adm-health__pill.is-ok { background: rgba(52, 211, 153, 0.14); color: #6ee7b7; }
.adm-health__pill.is-warn { background: rgba(251, 191, 36, 0.14); color: #fcd34d; }
.adm-health__pill.is-err { background: rgba(248, 113, 113, 0.14); color: #fca5a5; }
.adm-health__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.45rem 0.45rem 0.55rem;
  border-bottom: 1px solid var(--adm-line);
}
.adm-health__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.24rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--adm-line);
  background: rgba(148, 163, 184, 0.05);
  color: var(--adm-text);
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s;
}
.adm-health__chip:hover { background: rgba(148, 163, 184, 0.12); border-color: var(--adm-acc-line); }
.adm-health__chip.is-off { opacity: 0.65; }
.adm-health__dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.adm-health__dot.is-on { background: #34d399; box-shadow: 0 0 6px rgba(52, 211, 153, 0.7); }
.adm-health__dot.is-off { background: #f87171; }
.adm-health__chip-num { font-family: var(--adm-mono); font-size: 0.68rem; color: var(--adm-faint); }
.adm-bell__btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 11px;
  border: 1px solid var(--adm-line);
  background: rgba(148,163,184,0.04);
  color: var(--adm-mut);
  cursor: pointer;
  transition: color 0.13s, background-color 0.13s, border-color 0.13s;
}
.adm-bell__btn:hover { color: var(--adm-text); background: rgba(148,163,184,0.1); }
.adm-bell__btn.is-open { color: var(--adm-acc-text); border-color: var(--adm-acc-line); background: var(--adm-acc-soft); }
.adm-bell__badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  font-size: 0.6rem;
  font-weight: 900;
  line-height: 1;
  color: #fff;
  border: 2px solid var(--adm-bg, #0b0f17);
  background: var(--adm-acc);
}
.adm-bell__badge--error { background: var(--adm-err, #f87171); }
.adm-bell__badge--warning { background: #fbbf24; color: #1a1206; }
.adm-bell__badge--success { background: var(--adm-ok, #34d399); color: #06231a; }
.adm-bell__badge--info { background: var(--adm-acc); }

.adm-bell__menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 60;
  width: 360px;
  max-width: calc(100vw - 24px);
  padding: 0.6rem;
  background:
    radial-gradient(240px 90px at 50% 0%, rgba(var(--adm-acc-rgb), 0.2), transparent 72%),
    linear-gradient(180deg, rgba(18, 21, 34, 0.96), rgba(10, 12, 20, 0.98));
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 18px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 20px 54px rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(22px);
  box-shadow: 0 22px 60px rgba(0,0,0,0.55);
}
.adm-bell__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.3rem 0.55rem 0.5rem;
}
.adm-bell__head-title {
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.13em;
  color: var(--adm-dim);
}
.adm-bell__clear {
  background: none;
  border: none;
  cursor: pointer;
  font-size: 0.68rem;
  font-weight: 800;
  color: var(--adm-acc-text);
  padding: 0.15rem 0.3rem;
  border-radius: 6px;
  transition: filter 0.13s, background-color 0.13s;
}
.adm-bell__clear:hover { background: var(--adm-acc-soft); filter: brightness(1.15); }

.adm-bell__list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  max-height: min(60vh, 460px);
  overflow-y: auto;
  padding-right: 2px;
}
.adm-bell__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 1.6rem 1rem 1.9rem;
  color: var(--adm-dim);
  font-size: 0.78rem;
  font-weight: 700;
}
.adm-bell__empty svg { color: var(--adm-ok, #34d399); opacity: 0.75; }

.adm-note {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.6rem 0.7rem;
  border-radius: 11px;
  border: 1px solid var(--adm-line-strong);
  background: var(--adm-card);
}
/* Цветной левый акцент кодирует уровень */
.adm-note::before {
  content: '';
  position: absolute;
  left: 0; top: 0; bottom: 0;
  width: 3px;
}
.adm-note--error::before { background: var(--adm-err, #f87171); }
.adm-note--warning::before { background: #fbbf24; }
.adm-note--info::before { background: var(--adm-acc); }
.adm-note--success::before { background: var(--adm-ok, #34d399); }

.adm-note__icon { display: flex; flex-shrink: 0; margin-top: 1px; }
.adm-note__icon :deep(svg) { width: 18px; height: 18px; }
.adm-note--error .adm-note__icon { color: var(--adm-err, #f87171); }
.adm-note--warning .adm-note__icon { color: #fbbf24; }
.adm-note--info .adm-note__icon { color: var(--adm-acc-text); }
.adm-note--success .adm-note__icon { color: var(--adm-ok, #34d399); }

.adm-note__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.12rem; }
.adm-note__title { font-size: 0.8rem; font-weight: 800; color: var(--adm-text); }
.adm-note__msg { font-size: 0.75rem; color: var(--adm-mut); line-height: 1.4; }
.adm-note__link {
  align-self: flex-start;
  margin-top: 0.2rem;
  font-size: 0.73rem;
  font-weight: 800;
  color: var(--adm-acc-text);
  text-decoration: none;
  transition: filter 0.13s;
}
.adm-note__link:hover { filter: brightness(1.2); text-decoration: underline; }
.adm-note__close {
  flex-shrink: 0;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--adm-faint);
  display: flex;
  padding: 0.24rem;
  border-radius: 7px;
  transition: color 0.13s, background-color 0.13s;
}
.adm-note__close:hover { color: var(--adm-text); background: rgba(148,163,184,0.1); }

@media (max-width: 640px) { .adm-bell__menu { position: fixed; left: 12px; right: 12px; width: auto; } }

/* ── Content ─────────────────────────────────────────────────── */
.adm-content { flex: 1; overflow-x: clip; }

/* ── Transitions ─────────────────────────────────────────────── */
.adm-fade-enter-active, .adm-fade-leave-active { transition: opacity 0.2s ease; }
.adm-fade-enter-from, .adm-fade-leave-to { opacity: 0; }

.adm-pop-enter-active { transition: opacity 0.16s ease, transform 0.16s cubic-bezier(.3,1.4,.6,1); }
.adm-pop-leave-active { transition: opacity 0.12s ease, transform 0.12s ease; }
.adm-pop-enter-from, .adm-pop-leave-to { opacity: 0; transform: translateY(-5px) scale(0.98); }

/* ── UX v2: Collapsible Sidebar, Live Filter, 1-Click Server Pills, Quick Bar ── */
.adm-brand-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--adm-line);
  padding-right: 0.55rem;
}
.adm-brand-row .adm-brand { border-bottom: none; flex: 1; min-width: 0; }
.adm-collapse-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--adm-line);
  background: rgba(255, 255, 255, 0.03);
  color: var(--adm-mut);
  cursor: pointer;
  flex-shrink: 0;
  transition: color 0.14s, border-color 0.14s, background-color 0.14s;
}
.adm-collapse-btn:hover { color: #fff; border-color: var(--adm-acc-line); background: var(--adm-acc-soft); }
@media (min-width: 900px) {
  .adm-collapse-btn { display: inline-flex; }
  .adm-sidebar { transition: width 0.2s cubic-bezier(.4,0,.2,1), transform 0.22s cubic-bezier(.4,0,.2,1); }
  .adm-sidebar--collapsed { width: 68px; scrollbar-width: none; }
  .adm-sidebar--collapsed::-webkit-scrollbar { display: none; width: 0; height: 0; }
  .adm-sidebar--collapsed .adm-nav__group + .adm-nav__group {
    padding-top: 0.45rem;
    border-top: 1px solid rgba(148, 163, 184, 0.1);
  }
  .adm-sidebar--collapsed .adm-brand__text,
  .adm-sidebar--collapsed .adm-find-wrap,
  .adm-sidebar--collapsed .adm-nav__label,
  .adm-sidebar--collapsed .adm-nav__text,
  .adm-sidebar--collapsed .adm-nav__count,
  .adm-sidebar--collapsed .adm-nav__pin,
  .adm-sidebar--collapsed .adm-back-link span { display: none; }
  .adm-sidebar--collapsed .adm-brand-row { flex-direction: column; gap: 0.35rem; padding: 0.65rem 0 0.55rem; }
  .adm-sidebar--collapsed .adm-brand { padding: 0; justify-content: center; }
  .adm-sidebar--collapsed .adm-nav { padding: 0.55rem 0.45rem; }
  .adm-sidebar--collapsed .adm-nav__group--scoped { padding-left: 0; margin-left: 0; }
  .adm-sidebar--collapsed .adm-nav__group--scoped::before { display: none; }
  .adm-sidebar--collapsed .adm-nav__item { justify-content: center; padding: 0.58rem; }
  .adm-sidebar--collapsed .adm-back-link { justify-content: center; padding: 0.5rem; font-size: 0; }
}

.adm-find-wrap {
  margin: 0.75rem 0.65rem 0;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.42rem 0.6rem;
  border-radius: 10px;
  border: 1px solid var(--adm-line-strong);
  background: rgba(7, 11, 22, 0.85);
  transition: border-color 0.14s, box-shadow 0.14s;
}
.adm-find-wrap:focus-within {
  border-color: var(--adm-acc);
  box-shadow: 0 0 0 3px rgba(var(--adm-acc-rgb), 0.16);
}
.adm-find-ico { color: var(--adm-dim); flex-shrink: 0; }
.adm-find-input {
  width: 100%;
  min-width: 0;
  background: transparent;
  border: 0;
  outline: none;
  color: var(--adm-text);
  font-size: 0.8rem;
  font-weight: 600;
}
.adm-find-input::placeholder { color: var(--adm-faint); font-weight: 500; }
.adm-find-clear {
  border: 0;
  background: rgba(148, 163, 184, 0.14);
  color: var(--adm-text);
  width: 18px;
  height: 18px;
  border-radius: 50%;
  font-size: 0.85rem;
  line-height: 1;
  cursor: pointer;
  flex-shrink: 0;
}
.adm-find-kbd {
  font-family: var(--adm-mono);
  font-size: 0.58rem;
  padding: 0.12rem 0.34rem;
  border-radius: 5px;
  border: 1px solid var(--adm-line-strong);
  background: rgba(255, 255, 255, 0.03);
  color: var(--adm-mut);
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}
.adm-find-kbd:hover { color: #fff; border-color: var(--adm-acc-line); }

.adm-srv-pills {
  display: none;
  align-items: center;
  gap: 0.35rem;
  overflow-x: auto;
  max-width: 440px;
  scrollbar-width: none;
}
.adm-srv-pills::-webkit-scrollbar { display: none; }
@media (min-width: 1120px) { .adm-srv-pills { display: flex; } }
.adm-srv-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.32rem 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--adm-line);
  background: rgba(255, 255, 255, 0.04);
  color: var(--adm-mut);
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.14s, background-color 0.14s, color 0.14s;
}
.adm-srv-pill:hover { color: #fff; border-color: var(--adm-line-strong); }
.adm-srv-pill.is-active {
  color: #fff;
  border-color: var(--pill-acc, var(--adm-acc));
  background: color-mix(in srgb, var(--pill-acc, var(--adm-acc)) 18%, rgba(16, 19, 31, 0.92));
  box-shadow: 0 0 14px color-mix(in srgb, var(--pill-acc, var(--adm-acc)) 28%, transparent);
}
.adm-srv-pill__cnt {
  font-family: var(--adm-mono);
  font-size: 0.68rem;
  padding: 0.05rem 0.35rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #e2e8f0;
}

.adm-quick-bar {
  display: none;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem;
  border-radius: 10px;
  border: 1px solid var(--adm-line);
  background: rgba(255, 255, 255, 0.035);
}
@media (min-width: 1040px) { .adm-quick-bar { display: flex; } }
.adm-quick-btn {
  padding: 0.3rem 0.58rem;
  border-radius: 7px;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--adm-mut);
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 0.13s, color 0.13s;
}
.adm-quick-btn:hover { color: #fff; background: rgba(255, 255, 255, 0.06); }
.adm-quick-btn.is-active { color: #fff; background: var(--adm-acc-soft); }
</style>
