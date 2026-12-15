<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { siteConfig } from '../config.site'
import { logoutCurrentSession, useAuthStore } from '../stores/authStore'
import { setLocale, getLocale } from '../i18n'
import { serverState, activeServer, fetchServers, setActiveServer } from '../stores/serverStore'
import { hasServerGuide } from '../data/serverGuides.js'
import { openPublicPalette } from '../stores/publicPalette'
import { worldIconUrl, resolveServerAccent, isTechService } from '../data/worldVisuals'
import { sfxEnabled, toggleSfx } from '../services/voidSfx'

const props = defineProps({
  overlay: { type: Boolean, default: false },
})

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const mobileOpen = ref(false)
const openGroup = ref(null)
const navRef = ref(null)
const serverMenuOpen = ref(false)
const userMenuOpen = ref(false)
const scrolled = ref(false)
const scrollPct = ref(0)

function onScroll() {
  const y = window.scrollY
  scrolled.value = y > 24
  const max = document.documentElement.scrollHeight - window.innerHeight
  scrollPct.value = max > 120 ? Math.min(100, Math.max(0, (y / max) * 100)) : 0
}

onMounted(() => {
  fetchServers()
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('mousedown', handleOutsideClick)
})
onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
  document.removeEventListener('mousedown', handleOutsideClick)
})

function chooseServer(slug) {
  setActiveServer(slug)
  serverMenuOpen.value = false
}

const isAuthenticated = computed(() => auth.isAuthenticated.value)
const isAdmin = computed(() => auth.isAdmin.value)
const displayName = computed(() => auth.displayName.value || t('auth.profile'))
const minecraftNick = computed(() => auth.state.playerAccount?.minecraft_nickname || null)
const avatarUrl = computed(() => {
  if (auth.avatarUrl.value) return auth.avatarUrl.value
  if (minecraftNick.value) return `/api/v1/public/player-head/${encodeURIComponent(minecraftNick.value)}`
  return null
})
const avatarFallbackUsed = ref(false)
watch(minecraftNick, () => { avatarFallbackUsed.value = false })

function onAvatarError(e) {
  if (!avatarFallbackUsed.value && minecraftNick.value) {
    avatarFallbackUsed.value = true
    e.target.src = `https://mc-heads.net/avatar/${encodeURIComponent(minecraftNick.value)}/64`
  }
}

const userInitial = computed(() => {
  const name = minecraftNick.value || auth.displayName.value || ''
  return name.charAt(0).toUpperCase() || '?'
})

const publicServers = computed(() => serverState.list.filter((s) => !isTechService(s)))
const activeServerIcon = computed(() => worldIconUrl(activeServer.value))

const activeMetaLine = computed(() => {
  const s = activeServer.value
  if (!s) return `MC ${siteConfig.serverVersion} · ${siteConfig.serverIp}`
  const addr = s.port && s.port !== 25565 ? `${s.host}:${s.port}` : s.host
  return `MC ${s.mc_version || siteConfig.serverVersion} · ${addr}`
})

const currentLang = ref(getLocale())
function switchLang(lang) {
  setLocale(lang)
  currentLang.value = lang
}

function feat(key) {
  const f = activeServer.value?.features
  return !f || f[key] !== false
}

const navItems = computed(() => [
  {
    label: t('nav.home'),
    to: '/',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z"/><polyline points="9 21 9 12 15 12 15 21"/></svg>',
  },
  {
    label: t('nav.news'),
    to: '/news',
    feature: 'news',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8z"/></svg>',
  },
  {
    label: currentLang.value === 'en' ? 'Vote' : 'Голосовать',
    to: '/vote',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>',
  },
  {
    label: t('nav.guide'),
    icon: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    children: [
      hasServerGuide(activeServer.value?.slug)
        ? { label: t('nav.serverGuide'), to: '/server-guide', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>', desc: t('nav.serverGuideDesc') }
        : { label: t('nav.guideModpack'), to: '/server-guide', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>', desc: t('nav.guideModpackDesc') },
      ...(activeServer.value?.is_primary
        ? [{ label: t('nav.mods'), to: '/mods', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>', desc: t('nav.modsDesc') }]
        : []),
    ],
  },
  {
    label: t('nav.economy'),
    icon: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    children: [
      { label: t('nav.market'), to: '/market', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>', desc: t('nav.marketDesc'), feature: 'economy' },
      { label: t('nav.shop'), to: '/shop', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>', desc: t('nav.shopDesc'), feature: 'shop' },
    ],
  },
  {
    label: t('nav.factions'),
    icon: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    children: [
      { label: t('nav.nations'), to: '/nations', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>', desc: t('nav.nationsDesc'), feature: 'nations' },
      { label: t('nav.alliances'), to: '/alliances', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>', desc: t('nav.alliancesDesc'), feature: 'alliances' },
    ],
  },
  {
    label: t('nav.rankings'),
    icon: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>',
    children: [
      { label: t('nav.topPlayers'), to: '/players/top', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>', desc: t('nav.topPlayersDesc'), feature: 'leaderboards' },
      ...(activeServer.value?.slug === 'skyblock'
        ? [{ label: 'Острова и Аукцион', to: '/skyblock', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>', desc: 'Топ островов и живые лоты /ah' }]
        : []),
      { label: t('nav.ageProgress'), to: '/leaderboard', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>', desc: t('nav.ageProgressDesc'), feature: 'progression' },
      { label: t('nav.nationsRanking'), to: '/nations/rankings', icon: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>', desc: t('nav.nationsRankingDesc'), feature: 'nations' },
    ],
  },
].map((item) => {
  if (!item.children) return item.feature && !feat(item.feature) ? null : item
  const children = item.children.filter((c) => !c.feature || feat(c.feature))
  return children.length ? { ...item, children } : null
}).filter(Boolean))

const externalItems = computed(() => [
  ...(feat('map') ? [{ label: t('nav.map'), href: activeServer.value?.map_url || siteConfig.bluemapUrl }] : []),
  { label: t('nav.discord'), href: siteConfig.discordUrl },
])

function isLeafActive(item) {
  if (!item.to) return false
  if (item.to === '/') return route.path === '/'
  return route.path === item.to || route.path.startsWith(`${item.to}/`)
}

function isActive(item) {
  if (item.to) return isLeafActive(item)
  return item.children?.some((c) => isLeafActive(c)) ?? false
}

function toggleGroup(label) {
  serverMenuOpen.value = false
  userMenuOpen.value = false
  openGroup.value = openGroup.value === label ? null : label
}

function toggleServerMenu() {
  openGroup.value = null
  userMenuOpen.value = false
  serverMenuOpen.value = !serverMenuOpen.value
}

function toggleUserMenu() {
  openGroup.value = null
  serverMenuOpen.value = false
  userMenuOpen.value = !userMenuOpen.value
}

function handleOutsideClick(e) {
  if (navRef.value && !navRef.value.contains(e.target)) {
    openGroup.value = null
    serverMenuOpen.value = false
    userMenuOpen.value = false
  }
}

function closeDropdown() {
  openGroup.value = null
}

function serverStatusLine(s) {
  if (s.maintenance) return t('servers.maintenance')
  if (!s.status?.online) return t('servers.offline')
  if (s.status.players_online > 0) return `${s.status.players_online}/${s.status.players_max} · ${t('servers.online')}`
  return t('servers.online')
}

watch(() => route.fullPath, () => {
  mobileOpen.value = false
  openGroup.value = null
  serverMenuOpen.value = false
  userMenuOpen.value = false
  onScroll()
})

async function handleLogout() {
  mobileOpen.value = false
  userMenuOpen.value = false
  await logoutCurrentSession()
}

async function replayPortalFromNav() {
  mobileOpen.value = false
  if (route.path !== '/') {
    await router.push('/')
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('voidrp:replay-intro'))
  }, 220)
}
</script>

<template>
  <header
    ref="navRef"
    class="vnav"
    :class="{ 'vnav--overlay': props.overlay, 'vnav--scrolled': scrolled }"
  >
    <div class="vnav__container">
      <div class="vnav__bar">
        <div class="vnav__crest" aria-hidden="true" />
        <div
          v-show="scrollPct > 0.5"
          class="vnav__progress"
          :style="{ width: scrollPct + '%' }"
          aria-hidden="true"
        />

        <!-- Brand -->
        <RouterLink to="/" class="vnav__brand">
          <span class="vnav__logo">
            <img src="/logo.jpg" alt="VoidRP" class="vnav__logo-img" />
          </span>
          <span class="vnav__brand-text">
            <span class="vnav__title">{{ siteConfig.serverName }}</span>
          </span>
        </RouterLink>

        <!-- Desktop navigation -->
        <nav class="vnav__nav" aria-label="Main">
          <template v-for="item in navItems" :key="item.label">
            <RouterLink
              v-if="item.to"
              :to="item.to"
              class="vnav__link"
              :class="{ 'is-active': isActive(item) }"
            >
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span v-if="item.icon" class="vnav__link-ic" v-html="item.icon" />
              <span>{{ item.label }}</span>
            </RouterLink>

            <div v-else class="vnav__drop-wrap">
              <button
                type="button"
                class="vnav__link vnav__drop-btn"
                :class="{ 'is-active': isActive(item) || openGroup === item.label }"
                @click="toggleGroup(item.label)"
              >
                <!-- eslint-disable-next-line vue/no-v-html -->
                <span v-if="item.icon" class="vnav__link-ic" v-html="item.icon" />
                <span>{{ item.label }}</span>
                <svg
                  class="vnav__chev"
                  :class="{ 'is-open': openGroup === item.label }"
                  xmlns="http://www.w3.org/2000/svg" width="12" height="12"
                  viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              <Transition name="vnav-drop">
                <div v-if="openGroup === item.label" class="vnav__menu">
                  <RouterLink
                    v-for="child in item.children"
                    :key="child.to"
                    :to="child.to"
                    class="vnav__menu-item"
                    :class="{ 'is-active': isLeafActive(child) }"
                    @click="closeDropdown"
                  >
                    <!-- eslint-disable-next-line vue/no-v-html -->
                    <span class="vnav__menu-ic" v-html="child.icon" />
                    <span class="vnav__menu-text">
                      <span class="vnav__menu-label">{{ child.label }}</span>
                      <span v-if="child.desc" class="vnav__menu-desc">{{ child.desc }}</span>
                    </span>
                  </RouterLink>
                </div>
              </Transition>
            </div>
          </template>
        </nav>

        <!-- Right actions (desktop) -->
        <div class="vnav__right">
          <a
            v-for="item in externalItems"
            :key="item.href"
            :href="item.href"
            target="_blank"
            rel="noreferrer"
            class="vnav__ext"
          >
            {{ item.label }}
          </a>

          <!-- Quick Command Terminal button (Ctrl+K) -->
          <button
            type="button"
            class="vnav__cmd-btn"
            title="Командная панель (Ctrl+K)"
            @click="openPublicPalette"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="m20 20-3.5-3.5"/></svg>
            <span class="vnav__cmd-txt">{{ currentLang === 'en' ? 'Search' : 'Команды' }}</span>
            <kbd class="vnav__cmd-kbd">Ctrl K</kbd>
          </button>

          <!-- Server switcher -->
          <div v-if="publicServers.length" class="vnav__drop-wrap">
            <button
              type="button"
              class="vnav__srv-btn"
              :class="{ 'is-open': serverMenuOpen }"
              @click="toggleServerMenu"
            >
              <span v-if="activeServerIcon" class="vnav__srv-mini">
                <img :src="activeServerIcon" :alt="activeServer?.name" />
                <span
                  class="vnav__srv-mini-dot"
                  :class="activeServer?.maintenance ? 'is-maint' : activeServer?.status?.online ? 'is-online' : 'is-offline'"
                />
              </span>
              <span
                v-else
                class="vnav__srv-dot"
                :class="activeServer?.maintenance ? 'is-maint' : activeServer?.status?.online ? 'is-online' : 'is-offline'"
              />
              <span class="vnav__srv-name">{{ activeServer?.name || t('servers.pageTitle') }}</span>
              <svg
                class="vnav__chev"
                :class="{ 'is-open': serverMenuOpen }"
                xmlns="http://www.w3.org/2000/svg" width="11" height="11"
                viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            <Transition name="vnav-drop">
              <div v-if="serverMenuOpen" class="vnav__menu vnav__menu--right vnav__srv-menu">
                <button
                  v-for="s in publicServers"
                  :key="s.slug"
                  type="button"
                  class="vnav__menu-item vnav__srv-item"
                  :class="{ 'is-active': activeServer?.slug === s.slug }"
                  @click="chooseServer(s.slug)"
                >
                  <span class="vnav__srv-icon" :style="{ borderColor: resolveServerAccent(s) + '55' }">
                    <img v-if="worldIconUrl(s)" :src="worldIconUrl(s)" :alt="s.name" />
                    <span v-else>{{ s.name.charAt(0) }}</span>
                  </span>
                  <span class="vnav__menu-text">
                    <span class="vnav__menu-label">
                      {{ s.name }}
                      <svg
                        v-if="s.staff_only"
                        class="vnav__lock-ic"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.2"
                        width="11"
                        height="11"
                        :aria-label="t('servers.staffOnly')"
                      >
                        <rect x="4" y="11" width="16" height="10" rx="2" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </svg>
                    </span>
                    <span class="vnav__menu-desc vnav__srv-desc">
                      <span
                        class="vnav__srv-dot-sm"
                        :class="s.maintenance ? 'is-maint' : s.status?.online ? 'is-online' : 'is-offline'"
                      />
                      {{ serverStatusLine(s) }}
                    </span>
                  </span>
                </button>
                <RouterLink
                  to="/servers"
                  class="vnav__srv-all"
                  @click="serverMenuOpen = false"
                >
                  {{ t('servers.pageTitle') }} →
                </RouterLink>
              </div>
            </Transition>
          </div>

          <span class="vnav__sep" aria-hidden="true" />

          <template v-if="isAuthenticated">
            <div class="vnav__drop-wrap">
              <button
                type="button"
                class="vnav__user-btn"
                :class="{ 'is-open': userMenuOpen }"
                @click="toggleUserMenu"
              >
                <span class="vnav__avatar" :class="{ 'is-pixel': !auth.avatarUrl.value && minecraftNick }">
                  <img v-if="avatarUrl" :src="avatarUrl" :alt="displayName" @error="onAvatarError" />
                  <template v-else>{{ userInitial }}</template>
                </span>
                <span class="vnav__user-name">{{ minecraftNick || displayName }}</span>
                <svg
                  class="vnav__chev"
                  :class="{ 'is-open': userMenuOpen }"
                  xmlns="http://www.w3.org/2000/svg" width="11" height="11"
                  viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              <Transition name="vnav-drop">
                <div v-if="userMenuOpen" class="vnav__menu vnav__menu--right vnav__user-menu">
                  <div class="vnav__user-head">
                    <span class="vnav__avatar vnav__avatar--sm" :class="{ 'is-pixel': !auth.avatarUrl.value && minecraftNick }">
                      <img v-if="avatarUrl" :src="avatarUrl" :alt="displayName" @error="onAvatarError" />
                      <template v-else>{{ userInitial }}</template>
                    </span>
                    <span class="vnav__user-head-text">
                      <span class="vnav__user-head-name">{{ minecraftNick || displayName }}</span>
                      <span class="vnav__user-head-sub">{{ t('auth.profile') }}</span>
                    </span>
                  </div>
                  <RouterLink to="/profile" class="vnav__menu-item" @click="userMenuOpen = false">
                    <span class="vnav__menu-ic"><svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
                    <span class="vnav__menu-label">{{ t('auth.profile') }}</span>
                  </RouterLink>
                  <RouterLink v-if="isAdmin" to="/admin" class="vnav__menu-item" @click="userMenuOpen = false">
                    <span class="vnav__menu-ic"><svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>
                    <span class="vnav__menu-label">{{ t('auth.adminPanel') }}</span>
                  </RouterLink>
                  <button type="button" class="vnav__menu-item vnav__menu-item--danger" @click="handleLogout">
                    <span class="vnav__menu-ic"><svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></span>
                    <span class="vnav__menu-label">{{ t('auth.logout') }}</span>
                  </button>
                </div>
              </Transition>
            </div>
          </template>

          <template v-else>
            <RouterLink to="/login" class="vnav__auth-login">{{ t('auth.login') }}</RouterLink>
            <RouterLink to="/register" class="vnav__auth-reg">{{ t('auth.register') }}</RouterLink>
          </template>
        </div>

        <!-- Mobile cluster -->
        <div class="vnav__mobile-cluster">
          <button
            type="button"
            class="vnav__burger"
            aria-label="Search"
            @click="openPublicPalette"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="16" height="16"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="m20 20-3.5-3.5"/></svg>
          </button>
          <button
            type="button"
            class="vnav__burger"
            :aria-expanded="mobileOpen ? 'true' : 'false'"
            aria-label="Menu"
            @click="mobileOpen = !mobileOpen"
          >
            <svg v-if="!mobileOpen" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="3" y1="7" x2="21" y2="7" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="17" x2="21" y2="17" />
            </svg>
            <svg v-else xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      <!-- Mobile drawer -->
      <Transition name="vnav-mobile">
        <div v-if="mobileOpen" class="vnav__drawer">
          <div v-if="publicServers.length" class="vnav__m-servers">
            <div class="vnav__m-label">{{ t('servers.pageTitle') }}</div>
            <div class="vnav__m-srv-grid">
              <button
                v-for="s in serverState.list"
                :key="s.slug"
                type="button"
                class="vnav__m-srv"
                :class="{ 'is-active': activeServer?.slug === s.slug }"
                @click="chooseServer(s.slug)"
              >
                <span class="vnav__srv-dot-sm" :class="s.maintenance ? 'is-maint' : s.status?.online ? 'is-online' : 'is-offline'" />
                <svg v-if="s.staff_only" class="vnav__m-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="12" height="12" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
                <span class="vnav__m-srv-name">{{ s.name }}</span>
              </button>
            </div>
          </div>

          <div class="vnav__m-links">
            <template v-for="item in navItems" :key="item.label">
              <RouterLink
                v-if="item.to"
                :to="item.to"
                class="vnav__m-link"
                :class="{ 'is-active': isActive(item) }"
              >
                <!-- eslint-disable-next-line vue/no-v-html -->
                <span v-if="item.icon" class="vnav__link-ic" v-html="item.icon" />
                {{ item.label }}
              </RouterLink>
              <template v-else>
                <div class="vnav__m-label">{{ item.label }}</div>
                <RouterLink
                  v-for="child in item.children"
                  :key="child.to"
                  :to="child.to"
                  class="vnav__m-link vnav__m-link--child"
                  :class="{ 'is-active': isLeafActive(child) }"
                >
                  <!-- eslint-disable-next-line vue/no-v-html -->
                  <span v-if="child.icon" class="vnav__link-ic" v-html="child.icon" />
                  {{ child.label }}
                </RouterLink>
              </template>
            </template>

            <div class="vnav__m-ext-row">
              <a
                v-for="item in externalItems"
                :key="item.href"
                :href="item.href"
                target="_blank"
                rel="noreferrer"
                class="vnav__m-ext"
              >
                {{ item.label }} ↗
              </a>
            </div>
          </div>

          <div class="vnav__m-footer">
            <div class="vnav__m-actions">
              <template v-if="isAuthenticated">
                <RouterLink to="/profile" class="btn btn-primary w-full">{{ minecraftNick || displayName }}</RouterLink>
                <RouterLink v-if="isAdmin" to="/admin" class="btn btn-outline w-full">{{ t('auth.adminPanel') }}</RouterLink>
                <button type="button" class="btn btn-ghost w-full" @click="handleLogout">{{ t('auth.logout') }}</button>
              </template>
              <template v-else>
                <RouterLink to="/register" class="btn btn-primary w-full">{{ t('auth.createAccount') }}</RouterLink>
                <RouterLink to="/login" class="btn btn-outline w-full">{{ t('auth.login') }}</RouterLink>
              </template>
            </div>
            <div class="vnav__m-tools">
              <div class="vnav__m-lang">
                <button type="button" class="vnav__lang-btn" :class="{ 'is-on': currentLang === 'ru' }" @click="switchLang('ru')">RU</button>
                <button type="button" class="vnav__lang-btn" :class="{ 'is-on': currentLang === 'en' }" @click="switchLang('en')">EN</button>
              </div>
              <div class="vnav__m-fx">
                <button
                  type="button"
                  class="vnav__fx-btn"
                  :class="{ 'is-sfx-on': sfxEnabled }"
                  @click="toggleSfx"
                >
                  <svg v-if="sfxEnabled" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                  <span>{{ currentLang === 'en' ? (sfxEnabled ? 'SFX On' : 'SFX') : (sfxEnabled ? 'Звук' : 'Звук') }}</span>
                </button>
                <button type="button" class="vnav__fx-btn" @click="replayPortalFromNav">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
                  <span>{{ currentLang === 'en' ? 'Portal' : 'Портал' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </div>
  </header>
</template>

<style scoped>
.vnav {
  position: sticky;
  top: 0;
  z-index: 45;
  padding: 0.7rem 0 0.3rem;
  transition: padding 0.22s ease;
}
.vnav--overlay {
  position: fixed;
  left: 0;
  right: 0;
}
.vnav--scrolled {
  padding-top: 0.45rem;
}

.vnav__container {
  width: min(100% - 1.5rem, 1560px);
  margin-inline: auto;
}

@media (min-width: 1960px) {
  .vnav__container {
    width: min(100% - 3rem, 1740px);
  }
}

.vnav__bar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  width: 100%;
  min-height: 3.75rem;
  padding: 0.4rem 0.6rem;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(8, 9, 14, 0.72);
  backdrop-filter: blur(22px) saturate(145%);
  -webkit-backdrop-filter: blur(22px) saturate(145%);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.07);
  transition: background 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
}

.vnav--scrolled .vnav__bar {
  background: rgba(7, 8, 13, 0.92);
  border-color: rgba(255, 255, 255, 0.12);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.64), inset 0 1px 0 rgba(255, 255, 255, 0.09);
}

.vnav__crest {
  position: absolute;
  top: -1px;
  left: 14%;
  right: 14%;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(var(--acc-pale-rgb), 0.55), transparent);
  pointer-events: none;
}

.vnav__progress {
  position: absolute;
  bottom: -1px;
  left: 14px;
  max-width: calc(100% - 28px);
  height: 2px;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--acc), var(--acc-pale));
  box-shadow: 0 0 10px rgba(var(--acc-rgb), 0.75);
  pointer-events: none;
  transition: width 0.08s linear;
}

/* ── Brand ── */
.vnav__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.62rem;
  min-width: 0;
  flex-shrink: 0;
  padding: 0.1rem 0.3rem 0.1rem 0.1rem;
  border-radius: 13px;
}

.vnav__logo {
  display: flex;
  width: 2.42rem;
  height: 2.42rem;
  flex-shrink: 0;
  border-radius: 11px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: #0d0e14;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.vnav__brand:hover .vnav__logo {
  border-color: rgba(var(--acc-rgb), 0.6);
  box-shadow: 0 6px 22px rgba(var(--acc-rgb), 0.34);
}
.vnav__logo-img { width: 100%; height: 100%; object-fit: cover; }

.vnav__brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.vnav__title {
  font-family: var(--font-display);
  font-size: 0.94rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #fff;
  line-height: 1.1;
  white-space: nowrap;
}
.vnav__meta {
  margin-top: 0.14rem;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  color: var(--site-text-muted);
  white-space: nowrap;
  max-width: 11.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── Desktop nav links ── */
.vnav__nav {
  display: none;
  align-items: center;
  gap: 0.12rem;
  margin-left: 0.25rem;
  margin-right: auto;
  min-width: 0;
}

.vnav__link {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.42rem 0.54rem;
  border-radius: 11px;
  font-size: 0.81rem;
  font-weight: 600;
  color: #b4bacb;
  white-space: nowrap;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}
.vnav__link:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.055);
}
.vnav__link.is-active {
  color: #fff;
  background: rgba(var(--acc-rgb), 0.16);
  border-color: rgba(var(--acc-rgb), 0.32);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.vnav__link-ic {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  opacity: 0.72;
}
.vnav__link:hover .vnav__link-ic,
.vnav__link.is-active .vnav__link-ic {
  opacity: 1;
  color: var(--acc-pale);
}

.vnav__chev {
  flex-shrink: 0;
  opacity: 0.55;
  transition: transform 0.18s ease, opacity 0.18s ease;
}
.vnav__chev.is-open {
  transform: rotate(180deg);
  opacity: 1;
}

/* ── Dropdowns ── */
.vnav__drop-wrap {
  position: relative;
  min-width: 0;
}

.vnav__menu {
  position: absolute;
  top: calc(100% + 0.65rem);
  left: 50%;
  transform: translateX(-50%);
  min-width: 14.5rem;
  padding: 0.45rem;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(10, 11, 17, 0.96);
  backdrop-filter: blur(22px);
  box-shadow: 0 26px 68px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.07);
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.vnav__menu--right {
  left: auto;
  right: 0;
  transform: none;
}

.vnav__menu-item {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  width: 100%;
  padding: 0.58rem 0.72rem;
  border-radius: 11px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.14s ease;
}
.vnav__menu-item:hover { background: rgba(255, 255, 255, 0.06); }
.vnav__menu-item.is-active { background: rgba(var(--acc-rgb), 0.16); }

.vnav__menu-ic {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.9rem;
  height: 1.9rem;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.045);
  color: #9ba2b8;
  flex-shrink: 0;
}
.vnav__menu-item.is-active .vnav__menu-ic {
  background: rgba(var(--acc-rgb), 0.22);
  color: var(--acc-pale);
}

.vnav__menu-text { display: flex; flex-direction: column; min-width: 0; }
.vnav__menu-label { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.85rem; font-weight: 700; color: #f0f2f8; white-space: nowrap; }
.vnav__lock-ic { color: #f5b942; opacity: 0.85; flex-shrink: 0; }
.vnav__menu-item.is-active .vnav__menu-label { color: #fff; }
.vnav__menu-desc { font-size: 0.74rem; color: var(--site-text-muted); white-space: nowrap; }

.vnav__menu-item--danger .vnav__menu-label,
.vnav__menu-item--danger .vnav__menu-ic { color: #fca5a5; }
.vnav__menu-item--danger:hover { background: rgba(239, 68, 68, 0.12); }

.vnav-drop-enter-active, .vnav-drop-leave-active { transition: opacity 0.15s ease, transform 0.15s ease; }
.vnav-drop-enter-from, .vnav-drop-leave-to { opacity: 0; transform: translateX(-50%) translateY(-6px); }
.vnav__menu--right.vnav-drop-enter-from, .vnav__menu--right.vnav-drop-leave-to { transform: translateY(-6px); }

/* ── Right cluster (guaranteed never to overflow) ── */
.vnav__right {
  display: none;
  align-items: center;
  gap: 0.38rem;
  min-width: 0;
  flex-shrink: 0;
}

.vnav__ext {
  padding: 0.42rem 0.58rem;
  border-radius: 10px;
  font-size: 0.79rem;
  font-weight: 600;
  color: #949bb2;
  white-space: nowrap;
  transition: color 0.16s ease, background 0.16s ease;
}
.vnav__ext:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.055);
}

.vnav__cmd-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  height: 2.25rem;
  padding: 0 0.65rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(255, 255, 255, 0.038);
  color: #b7bed1;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease;
}
.vnav__cmd-btn:hover {
  border-color: rgba(var(--acc-rgb), 0.48);
  background: rgba(var(--acc-rgb), 0.13);
  color: #fff;
}
.vnav__cmd-txt {
  font-size: 0.78rem;
  font-weight: 600;
}
.vnav__cmd-kbd {
  padding: 0.12rem 0.38rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.09);
  font-family: var(--font-mono);
  font-size: 0.63rem;
  font-weight: 700;
  color: var(--site-text-muted);
}

.vnav__sep {
  width: 1px;
  height: 1.3rem;
  background: rgba(255, 255, 255, 0.1);
  margin-inline: 0.1rem;
  flex-shrink: 0;
}

/* Server selector */
.vnav__srv-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  height: 2.25rem;
  padding: 0 0.65rem 0 0.45rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(255, 255, 255, 0.04);
  color: #e5e8f2;
  font-size: 0.79rem;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.vnav__srv-btn:hover,
.vnav__srv-btn.is-open {
  border-color: rgba(var(--acc-rgb), 0.48);
  background: rgba(var(--acc-rgb), 0.14);
}

.vnav__srv-mini {
  position: relative;
  width: 1.45rem;
  height: 1.45rem;
  border-radius: 6px;
  overflow: visible;
  flex-shrink: 0;
}
.vnav__srv-mini img {
  width: 100%;
  height: 100%;
  border-radius: 6px;
  object-fit: cover;
}
.vnav__srv-mini-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1.5px solid #090a10;
}

.vnav__srv-dot,
.vnav__srv-dot-sm {
  border-radius: 50%;
  flex-shrink: 0;
}
.vnav__srv-dot { width: 7px; height: 7px; margin-left: 0.15rem; }
.vnav__srv-dot-sm { width: 6px; height: 6px; display: inline-block; }
.is-online { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.75); }
.is-offline { background: #ef4444; }
.is-maint { background: #f5b942; }

.vnav__srv-name {
  max-width: 7.4rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vnav__srv-menu { min-width: 16.5rem; }
.vnav__srv-icon {
  width: 2.05rem;
  height: 2.05rem;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 0.85rem;
  color: var(--acc-pale);
  flex-shrink: 0;
}
.vnav__srv-icon img { width: 100%; height: 100%; object-fit: cover; }
.vnav__srv-desc {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-family: var(--font-mono);
  font-size: 0.7rem;
}
.vnav__srv-all {
  display: block;
  text-align: center;
  margin-top: 0.2rem;
  padding: 0.55rem 0.75rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--acc-pale);
  border-radius: 0 0 11px 11px;
  transition: background 0.14s ease, color 0.14s ease;
}
.vnav__srv-all:hover { background: rgba(var(--acc-rgb), 0.14); color: #fff; }

/* Auth buttons */
.vnav__auth-login {
  padding: 0.44rem 0.78rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  font-size: 0.8rem;
  font-weight: 700;
  color: #edf0f7;
  white-space: nowrap;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.vnav__auth-login:hover {
  border-color: rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.09);
}

.vnav__auth-reg {
  padding: 0.44rem 0.9rem;
  border-radius: 11px;
  border: 1px solid rgba(var(--acc-rgb), 0.46);
  background: rgba(var(--acc-rgb), 0.13);
  color: #f3f1ff;
  font-size: 0.8rem;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease, transform 0.15s ease;
}
.vnav__auth-reg:hover {
  border-color: rgba(var(--acc-rgb), 0.78);
  background: rgba(var(--acc-rgb), 0.24);
  color: #fff;
  transform: translateY(-1px);
}

/* User pill */
.vnav__user-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  height: 2.25rem;
  padding: 0 0.65rem 0 0.25rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.045);
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.vnav__user-btn:hover,
.vnav__user-btn.is-open {
  border-color: rgba(var(--acc-rgb), 0.48);
  background: rgba(var(--acc-rgb), 0.14);
}
.vnav__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: linear-gradient(135deg, var(--acc), var(--acc-deep));
  color: var(--acc-contrast);
  font-size: 0.78rem;
  font-weight: 800;
  flex-shrink: 0;
}
.vnav__avatar.is-pixel img { image-rendering: pixelated; }
.vnav__avatar--sm { width: 1.7rem; height: 1.7rem; font-size: 0.74rem; }
.vnav__avatar img { width: 100%; height: 100%; object-fit: cover; }

.vnav__user-name {
  font-size: 0.81rem;
  font-weight: 700;
  color: #f0f2f8;
  max-width: 6.2rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vnav__user-menu { min-width: 15rem; }
.vnav__user-head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0.72rem 0.65rem;
  margin-bottom: 0.15rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.vnav__user-head-text { display: flex; flex-direction: column; min-width: 0; }
.vnav__user-head-name { font-size: 0.88rem; font-weight: 800; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vnav__user-head-sub { font-size: 0.72rem; color: var(--site-text-muted); }

/* ── Mobile burger & drawer ── */
.vnav__mobile-cluster {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.vnav__burger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.45rem;
  height: 2.45rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: #f0f2f8;
  cursor: pointer;
}

.vnav__drawer {
  margin-top: 0.55rem;
  padding: 1rem;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(10, 11, 16, 0.96);
  backdrop-filter: blur(22px);
  box-shadow: 0 28px 70px rgba(0, 0, 0, 0.7);
  max-height: calc(100dvh - 5.5rem);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.vnav__m-servers { padding-bottom: 0.85rem; margin-bottom: 0.85rem; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
.vnav__m-label {
  font-family: var(--font-mono);
  font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em;
  color: var(--site-text-dim); padding: 0.45rem 0.55rem 0.25rem;
}
.vnav__m-srv-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.45rem; margin-top: 0.25rem; }
.vnav__m-srv {
  display: flex; align-items: center; gap: 0.5rem;
  padding: 0.6rem 0.72rem; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.03);
  color: #e4e7f2; font-size: 0.84rem; font-weight: 700; cursor: pointer;
}
.vnav__m-srv.is-active { border-color: rgba(var(--acc-rgb), 0.5); background: rgba(var(--acc-rgb), 0.16); color: #fff; }
.vnav__m-srv-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vnav__m-lock { color: #f5b942; flex-shrink: 0; }

.vnav__m-links { display: grid; gap: 0.3rem; }
.vnav__m-link {
  display: flex; align-items: center; gap: 0.6rem;
  padding: 0.65rem 0.85rem; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.06); background: rgba(255, 255, 255, 0.025);
  font-size: 0.9rem; font-weight: 700; color: #e5e8f2;
}
.vnav__m-link.is-active { border-color: rgba(var(--acc-rgb), 0.38); background: rgba(var(--acc-rgb), 0.14); color: #fff; }
.vnav__m-link--child { padding-left: 1.5rem; font-size: 0.86rem; }

.vnav__m-ext-row { display: flex; flex-wrap: wrap; gap: 0.45rem; margin-top: 0.5rem; }
.vnav__m-ext {
  padding: 0.45rem 0.78rem; border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(255, 255, 255, 0.03);
  font-size: 0.8rem; font-weight: 600; color: var(--site-text-2);
}

.vnav__m-footer { margin-top: 0.95rem; padding-top: 0.9rem; border-top: 1px solid rgba(255, 255, 255, 0.08); display: flex; flex-direction: column; gap: 0.7rem; }
.vnav__m-actions { display: grid; gap: 0.5rem; }
.vnav__m-tools { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; }
.vnav__m-lang { display: flex; gap: 0.35rem; }
.vnav__m-fx { display: flex; gap: 0.35rem; }
.vnav__lang-btn {
  padding: 0.38rem 0.8rem; border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.03);
  color: var(--site-text-muted); font-family: var(--font-mono); font-size: 0.75rem; font-weight: 700; cursor: pointer;
}
.vnav__lang-btn.is-on { border-color: rgba(var(--acc-rgb), 0.45); background: rgba(var(--acc-rgb), 0.18); color: #fff; }
.vnav__fx-btn {
  display: inline-flex; align-items: center; gap: 0.35rem;
  padding: 0.38rem 0.72rem; border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(255, 255, 255, 0.04);
  color: #d8dcec; font-family: var(--font-mono); font-size: 0.72rem; font-weight: 700; cursor: pointer;
}
.vnav__fx-btn.is-sfx-on {
  border-color: rgba(52, 211, 153, 0.42);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}

.vnav-mobile-enter-active, .vnav-mobile-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.vnav-mobile-enter-from, .vnav-mobile-leave-to { opacity: 0; transform: translateY(-8px); }

/* ── Responsive desktop breakpoints (100% overflow-free at every width) ── */
@media (min-width: 1120px) {
  .vnav__nav,
  .vnav__right {
    display: flex;
  }
  .vnav__mobile-cluster,
  .vnav__drawer {
    display: none !important;
  }
}

@media (min-width: 1120px) and (max-width: 1520px) {
  .vnav__cmd-txt { display: none; }
}

@media (min-width: 1120px) and (max-width: 1380px) {
  .vnav__ext { display: none; }
}

@media (min-width: 1120px) and (max-width: 1260px) {
  .vnav__link { padding: 0.4rem 0.46rem; font-size: 0.78rem; }
  .vnav__link-ic { display: none; }
  .vnav__cmd-kbd { display: none; }
  .vnav__cmd-btn { padding: 0 0.5rem; }
  .vnav__srv-name { max-width: 6rem; }
  .vnav__user-name { max-width: 5.2rem; }
}
</style>
