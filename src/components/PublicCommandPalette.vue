<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { publicPaletteOpen, closePublicPalette } from '../stores/publicPalette'
import { serverState, activeServer, setActiveServer } from '../stores/serverStore'
import { useAuthStore } from '../stores/authStore'
import { siteConfig } from '../config.site'
import { setLocale, getLocale } from '../i18n'
import { toastSuccess } from '../services/toast'
import { worldIconUrl, resolveServerAccent, worldTag } from '../data/worldVisuals'
import { sfxEnabled, toggleSfx } from '../services/voidSfx'

const { t, locale } = useI18n()
const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

const query = ref('')
const activeTab = ref('all')
const cursor = ref(0)
const inputEl = ref(null)

const isEn = computed(() => String(locale.value || '').startsWith('en'))

function feat(key) {
  const f = activeServer.value?.features
  return !f || f[key] !== false
}

const serverAddress = computed(() => {
  const s = activeServer.value
  if (!s) return siteConfig.serverIp
  return s.port && s.port !== 25565 ? `${s.host}:${s.port}` : s.host
})

const mapUrl = computed(() => activeServer.value?.map_url || siteConfig.bluemapUrl)

const quickActions = computed(() => {
  const list = [
    {
      id: 'act-ip',
      kind: 'actions',
      group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
      title: isEn.value ? 'Copy Server IP' : 'Скопировать IP',
      shortTitle: isEn.value ? 'Copy IP' : 'IP адрес',
      hint: serverAddress.value,
      badge: 'IP',
      icon: 'copy',
      run: () => {
        navigator.clipboard?.writeText(serverAddress.value)
        toastSuccess(serverAddress.value, t('hero.copied'))
      },
    },
    {
      id: 'act-launcher',
      kind: 'actions',
      group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
      title: t('hero.downloadLauncher'),
      shortTitle: isEn.value ? 'Launcher' : 'Лаунчер',
      hint: 'Windows · Linux',
      badge: 'EXE',
      icon: 'download',
      run: () => router.push('/download-launcher'),
    },
  ]

  if (feat('map')) {
    list.push({
      id: 'act-map',
      kind: 'actions',
      group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
      title: isEn.value ? 'Live 3D World Map' : 'Онлайн 3D-карта',
      shortTitle: isEn.value ? '3D Map' : '3D-Карта',
      hint: 'BlueMap ↗',
      badge: 'MAP',
      icon: 'map',
      run: () => window.open(mapUrl.value, '_blank', 'noopener,noreferrer'),
    })
  }

  list.push({
    id: 'act-lang',
    kind: 'actions',
    group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
    title: isEn.value ? 'Переключить на Русский' : 'Switch to English',
    shortTitle: isEn.value ? 'Язык: EN → RU' : 'Язык: RU → EN',
    hint: isEn.value ? 'Current: EN' : 'Текущий: RU',
    badge: getLocale().toUpperCase(),
    icon: 'globe',
    run: () => setLocale(getLocale() === 'ru' ? 'en' : 'ru'),
  })

  return list
})

const worldItems = computed(() =>
  serverState.list.map((s) => {
    const online = s.status?.online
    const count =
      online && s.status.players_online > 0
        ? `${s.status.players_online}/${s.status.players_max}`
        : online
          ? t('servers.online')
          : s.maintenance
            ? t('servers.maintenance')
            : t('servers.offline')
    return {
      id: `srv-${s.slug}`,
      kind: 'worlds',
      group: isEn.value ? 'Game Worlds' : 'Игровые миры',
      title: s.name,
      hint: `MC ${s.mc_version || siteConfig.serverVersion} · ${count}`,
      subtag: worldTag(s, isEn.value ? 'en' : 'ru'),
      iconUrl: worldIconUrl(s),
      accent: resolveServerAccent(s),
      active: activeServer.value?.slug === s.slug,
      online,
      maintenance: s.maintenance,
      staffOnly: s.staff_only,
      run: () => setActiveServer(s.slug),
    }
  }),
)

const navPages = computed(() => {
  const pages = [
    { to: '/', title: t('nav.home'), hint: isEn.value ? 'Main landing' : 'Главная страница' },
    { to: '/servers', title: t('servers.pageTitle'), hint: isEn.value ? 'All worlds & status' : 'Все миры и онлайн' },
    { to: '/status', title: isEn.value ? 'Server Status' : 'Статус серверов', hint: isEn.value ? 'Live uptime & incidents' : 'Мониторинг и аптайм 30 дн.' },
    { to: '/vote', title: isEn.value ? 'Vote for VoidRP' : 'Голосование за сервер', hint: isEn.value ? 'Daily in-game rewards' : 'Ежедневные награды в игре' },
    feat('news') && { to: '/news', title: t('nav.news'), hint: isEn.value ? 'Updates & patches' : 'Патчи и анонсы' },
    { to: '/server-guide', title: t('nav.serverGuide'), hint: isEn.value ? 'Epochs & commands' : 'Эпохи, гайды и крафты' },
    activeServer.value?.is_primary && { to: '/mods', title: t('nav.mods'), hint: isEn.value ? '320+ modpack list' : 'Сборка 320+ модов' },
    feat('economy') && { to: '/market', title: t('nav.market'), hint: isEn.value ? 'Live item exchange' : 'Биржа предметов' },
    feat('shop') && { to: '/shop', title: t('nav.shop'), hint: isEn.value ? 'Privileges & coins' : 'Магазин и VoidCoin' },
    feat('nations') && { to: '/nations', title: t('nav.nations'), hint: isEn.value ? 'States & politics' : 'Державы и политика' },
    feat('nations') && { to: '/nations/rankings', title: t('nav.nationsRanking'), hint: isEn.value ? 'State leaderboard' : 'Рейтинг государств' },
    feat('alliances') && { to: '/alliances', title: t('nav.alliances'), hint: isEn.value ? 'Blocks & coalitions' : 'Военные блоки' },
    feat('leaderboards') && { to: '/players/top', title: t('nav.topPlayers'), hint: isEn.value ? 'Hall of fame' : 'Зал славы игроков' },
    feat('progression') && { to: '/leaderboard', title: t('nav.ageProgress'), hint: isEn.value ? 'Tech epochs' : 'Лидеры техно-эпох' },
    feat('battlepass') && { to: '/battlepass', title: 'Battle Pass', hint: isEn.value ? 'Seasonal rewards' : 'Сезонные награды' },
    { to: '/partners', title: t('footer.partners'), hint: isEn.value ? 'Connect server' : 'Партнёрство серверов' },
    auth.isAuthenticated.value
      ? { to: '/profile', title: t('auth.profile'), hint: auth.state.playerAccount?.minecraft_nickname || auth.displayName.value }
      : { to: '/login', title: t('auth.login'), hint: t('auth.register') },
    auth.isAdmin.value && { to: '/admin', title: t('auth.adminPanel'), hint: 'Staff Control' },
  ].filter(Boolean)

  return pages.map((p) => ({
    id: `nav-${p.to}`,
    kind: 'nav',
    group: isEn.value ? 'Platform Sections' : 'Разделы платформы',
    title: p.title,
    hint: p.hint,
    badge: p.to,
    current: route.path === p.to,
    run: () => router.push(p.to),
  }))
})

const tabs = computed(() => [
  { key: 'all', label: isEn.value ? 'All' : 'Все' },
  { key: 'actions', label: isEn.value ? 'Actions' : 'Действия' },
  { key: 'worlds', label: isEn.value ? 'Worlds' : 'Миры', count: worldItems.value.length },
  { key: 'nav', label: isEn.value ? 'Pages' : 'Разделы', count: navPages.value.length },
])

const isSearching = computed(() => query.value.trim().length > 0 || activeTab.value !== 'all')

const allFlat = computed(() => [...quickActions.value, ...worldItems.value, ...navPages.value])

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return allFlat.value.filter((item) => {
    if (activeTab.value !== 'all' && item.kind !== activeTab.value) return false
    if (!q) return true
    return (
      item.title.toLowerCase().includes(q) ||
      (item.shortTitle && item.shortTitle.toLowerCase().includes(q)) ||
      (item.hint && item.hint.toLowerCase().includes(q)) ||
      (item.badge && item.badge.toLowerCase().includes(q)) ||
      (item.subtag && item.subtag.toLowerCase().includes(q))
    )
  })
})

const idIndexMap = computed(() => {
  const m = new Map()
  filtered.value.forEach((it, idx) => m.set(it.id, idx))
  return m
})

function idxOf(item) {
  return idIndexMap.value.get(item.id) ?? -1
}

watch([query, activeTab], () => {
  cursor.value = 0
})

watch(publicPaletteOpen, async (open) => {
  if (open) {
    query.value = ''
    activeTab.value = 'all'
    cursor.value = 0
    await nextTick()
    inputEl.value?.focus()
  }
})

function execute(item) {
  if (!item) return
  closePublicPalette()
  item.run()
}

async function replayPortal() {
  closePublicPalette()
  if (route.path !== '/') {
    await router.push('/')
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('voidrp:replay-intro'))
  }, 220)
}

function onGlobalKey(e) {
  if (route.path.startsWith('/admin') || route.path.startsWith('/game-ui')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    publicPaletteOpen.value = !publicPaletteOpen.value
    return
  }
  if (!publicPaletteOpen.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    closePublicPalette()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (filtered.value.length) cursor.value = (cursor.value + 1) % filtered.value.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (filtered.value.length) cursor.value = (cursor.value - 1 + filtered.value.length) % filtered.value.length
  } else if (e.key === 'Enter') {
    e.preventDefault()
    execute(filtered.value[cursor.value])
  }
}

onMounted(() => window.addEventListener('keydown', onGlobalKey))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKey))
</script>

<template>
  <Teleport to="body">
    <Transition name="vpal">
      <div v-if="publicPaletteOpen" class="vpal-backdrop" @mousedown.self="closePublicPalette">
        <div class="vpal" role="dialog" aria-modal="true" aria-label="VoidRP Command Terminal">
          <div class="vpal__crest" aria-hidden="true" />

          <!-- Header: Search + Filter Tabs + ESC -->
          <div class="vpal__head">
            <div class="vpal__search-row">
              <svg class="vpal__search-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" width="19" height="19">
                <circle cx="11" cy="11" r="7" />
                <path stroke-linecap="round" d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref="inputEl"
                v-model="query"
                type="text"
                class="vpal__input"
                :placeholder="isEn ? 'Search pages, switch game world, copy IP…' : 'Поиск раздела, переключение мира, копирование IP…'"
              />
              <button v-if="query" type="button" class="vpal__clear" @click="query = ''">×</button>
              <kbd class="vpal__kbd" @click="closePublicPalette">ESC</kbd>
            </div>

            <div class="vpal__tabs">
              <button
                v-for="tab in tabs"
                :key="tab.key"
                type="button"
                class="vpal__tab"
                :class="{ 'is-active': activeTab === tab.key }"
                @click="activeTab = tab.key"
              >
                <span>{{ tab.label }}</span>
                <span v-if="tab.count" class="vpal__tab-cnt">{{ tab.count }}</span>
              </button>

              <div v-if="activeServer" class="vpal__active-srv">
                <span class="vpal__active-dot" />
                <span>{{ activeServer.name }}</span>
              </div>
            </div>
          </div>

          <!-- Body: Default Wide Multi-Zone Deck OR Filtered Search List -->
          <div class="vpal__body">
            <div v-if="!filtered.length" class="vpal__empty">
              {{ isEn ? 'Nothing matched your query' : 'По запросу ничего не найдено' }}
            </div>

            <!-- Wide Multi-Zone Bento Deck (when no search filter) -->
            <div v-else-if="!isSearching" class="vpal__deck">
              <!-- Top Quick Actions Strip -->
              <section class="vpal__quick-strip">
                <button
                  v-for="act in quickActions"
                  :key="act.id"
                  type="button"
                  class="vpal__qcard"
                  :class="{ 'is-selected': cursor === idxOf(act) }"
                  @mouseenter="cursor = idxOf(act)"
                  @click="execute(act)"
                >
                  <span class="vpal__qcard-ic">
                    <svg v-if="act.icon === 'copy'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    <svg v-else-if="act.icon === 'download'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    <svg v-else-if="act.icon === 'map'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                  </span>
                  <span class="vpal__qcard-txt">
                    <span class="vpal__qcard-title">{{ act.shortTitle }}</span>
                    <span class="vpal__qcard-hint">{{ act.hint }}</span>
                  </span>
                  <span class="vpal__badge">{{ act.badge }}</span>
                </button>
              </section>

              <!-- Main 2-Column Split: Left = Worlds, Right = 2-Col Sections Grid -->
              <div class="vpal__columns">
                <section v-if="worldItems.length" class="vpal__col vpal__col--worlds">
                  <div class="vpal__group-h">{{ isEn ? 'Game Worlds' : 'Игровые миры' }}</div>
                  <div class="vpal__worlds-list">
                    <button
                      v-for="w in worldItems"
                      :key="w.id"
                      type="button"
                      class="vpal__wcard"
                      :class="{ 'is-selected': cursor === idxOf(w), 'is-active': w.active }"
                      :style="{ '--w-acc': w.accent }"
                      @mouseenter="cursor = idxOf(w)"
                      @click="execute(w)"
                    >
                      <span class="vpal__srv-ic" :style="{ borderColor: w.accent + '66' }">
                        <img v-if="w.iconUrl" :src="w.iconUrl" alt="" />
                        <span v-else>{{ w.title.charAt(0) }}</span>
                      </span>
                      <span class="vpal__txt">
                        <span class="vpal__title">
                          <span class="vpal__truncate">{{ w.title }}</span>
                          <svg
                            v-if="w.staffOnly"
                            class="vpal__lock-ic"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.2"
                            width="12"
                            height="12"
                            aria-label="Staff only"
                          >
                            <rect x="4" y="11" width="16" height="10" rx="2" />
                            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                          </svg>
                        </span>
                        <span class="vpal__hint">
                          <span
                            class="vpal__status-dot"
                            :class="w.maintenance ? 'is-maint' : w.online ? 'is-on' : 'is-off'"
                          />
                          {{ w.hint }}
                        </span>
                      </span>
                      <span v-if="w.active" class="vpal__active-pill">{{ isEn ? 'ACTIVE' : 'АКТИВЕН' }}</span>
                    </button>
                  </div>
                </section>

                <section class="vpal__col vpal__col--nav">
                  <div class="vpal__group-h">{{ isEn ? 'Platform Navigation' : 'Разделы платформы' }}</div>
                  <div class="vpal__nav-grid">
                    <button
                      v-for="item in navPages"
                      :key="item.id"
                      type="button"
                      class="vpal__ncard"
                      :class="{ 'is-selected': cursor === idxOf(item), 'is-current': item.current }"
                      @mouseenter="cursor = idxOf(item)"
                      @click="execute(item)"
                    >
                      <span class="vpal__dot" />
                      <span class="vpal__txt">
                        <span class="vpal__title">{{ item.title }}</span>
                        <span class="vpal__hint">{{ item.hint }}</span>
                      </span>
                      <span class="vpal__badge">{{ item.badge }}</span>
                    </button>
                  </div>
                </section>
              </div>
            </div>

            <!-- Filtered / Tab View -->
            <div v-else class="vpal__filtered-grid">
              <button
                v-for="(item, idx) in filtered"
                :key="item.id"
                type="button"
                class="vpal__ncard"
                :class="{ 'is-selected': cursor === idx }"
                @mouseenter="cursor = idx"
                @click="execute(item)"
              >
                <span
                  v-if="item.iconUrl || item.accent"
                  class="vpal__srv-ic"
                  :style="item.accent ? { borderColor: item.accent + '66' } : {}"
                >
                  <img v-if="item.iconUrl" :src="item.iconUrl" alt="" />
                  <span v-else>{{ item.title.charAt(0) }}</span>
                </span>
                <span v-else class="vpal__dot" />

                <span class="vpal__txt">
                  <span class="vpal__title">
                    {{ item.title }}
                    <span v-if="item.active" class="vpal__active-pill">{{ isEn ? 'ACTIVE' : 'АКТИВЕН' }}</span>
                  </span>
                  <span v-if="item.hint" class="vpal__hint">{{ item.hint }}</span>
                </span>

                <span v-if="item.badge" class="vpal__badge">{{ item.badge }}</span>
              </button>
            </div>
          </div>

          <!-- Footer -->
          <div class="vpal__foot">
            <span class="vpal__foot-hint"><kbd>↑</kbd><kbd>↓</kbd> {{ isEn ? 'navigate' : 'навигация' }}</span>
            <span class="vpal__foot-hint"><kbd>↵</kbd> {{ isEn ? 'execute' : 'открыть' }}</span>
            <span class="vpal__foot-hint"><kbd>ESC</kbd> {{ isEn ? 'close' : 'закрыть' }}</span>

            <div class="vpal__foot-tools">
              <button
                type="button"
                class="vpal__ftool"
                :class="{ 'is-on': sfxEnabled }"
                @click="toggleSfx"
              >
                <svg v-if="sfxEnabled" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                <span>{{ isEn ? (sfxEnabled ? 'SFX On' : 'SFX Off') : (sfxEnabled ? 'Звук: Вкл' : 'Звук: Выкл') }}</span>
              </button>
              <button type="button" class="vpal__ftool" @click="replayPortal">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
                <span>{{ isEn ? 'Portal FX' : 'Интро портала' }}</span>
              </button>
            </div>

            <span class="vpal__foot-brand">VOIDRP COMMAND DECK</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.vpal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: rgba(4, 5, 9, 0.78);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(0.75rem, 3.5vh, 2.5rem) clamp(0.75rem, 2.5vw, 2rem);
}

.vpal {
  position: relative;
  width: min(1140px, 100%);
  max-height: min(88dvh, 780px);
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background:
    radial-gradient(ellipse 75% 42% at 50% 0%, rgba(var(--acc-rgb, 139, 92, 246), 0.17), transparent 70%),
    #0a0b11;
  box-shadow:
    0 36px 100px rgba(0, 0, 0, 0.82),
    0 0 0 1px rgba(255, 255, 255, 0.03),
    inset 0 1px 0 rgba(255, 255, 255, 0.09);
  overflow: hidden;
  font-family: var(--font-sans);
  color: #f3f4f8;
}

@media (min-width: 1960px) {
  .vpal {
    width: min(1240px, 100%);
    max-height: min(84dvh, 840px);
  }
}

.vpal__crest {
  position: absolute;
  top: 0;
  left: 10%;
  right: 10%;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--acc, #8b5cf6), transparent);
  pointer-events: none;
}

/* ── Header ── */
.vpal__head {
  padding: 0.9rem 1.2rem 0.7rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.015);
  flex-shrink: 0;
}

.vpal__search-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.vpal__search-ic {
  color: var(--acc-pale, #c4b5fd);
  flex-shrink: 0;
}

.vpal__input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: #fff;
  font-size: 1.02rem;
  font-weight: 500;
  outline: none;
}
.vpal__input::placeholder {
  color: #6b738a;
}

.vpal__clear {
  width: 1.55rem;
  height: 1.55rem;
  border-radius: 7px;
  border: 0;
  background: rgba(255, 255, 255, 0.08);
  color: #cbd0e0;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

.vpal__kbd {
  padding: 0.24rem 0.55rem;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background: rgba(255, 255, 255, 0.05);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  color: #a6adbf;
  cursor: pointer;
  flex-shrink: 0;
}

.vpal__tabs {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.7rem;
  flex-wrap: wrap;
}

.vpal__tab {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  padding: 0.28rem 0.68rem;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  color: #969eb5;
  font-size: 0.77rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.14s ease;
}
.vpal__tab:hover {
  color: #fff;
  border-color: rgba(255, 255, 255, 0.18);
}
.vpal__tab.is-active {
  color: #fff;
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.2);
  border-color: rgba(var(--acc-rgb, 139, 92, 246), 0.48);
}
.vpal__tab-cnt {
  padding: 0.05rem 0.36rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.09);
  font-family: var(--font-mono);
  font-size: 0.65rem;
}

.vpal__active-srv {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.24rem 0.62rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: #b7bed1;
}
.vpal__active-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--acc, #8b5cf6);
  box-shadow: 0 0 8px var(--acc, #8b5cf6);
}

/* ── Body ── */
.vpal__body {
  overflow-y: auto;
  padding: 0.95rem 1.15rem;
  flex: 1;
  min-height: 0;
}

.vpal__empty {
  padding: 2.8rem 1rem;
  text-align: center;
  font-size: 0.92rem;
  color: #7c839a;
}

.vpal__deck {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

/* Quick Actions Horizontal 4-Card Strip */
.vpal__quick-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.55rem;
}

.vpal__qcard {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.62rem 0.75rem;
  border-radius: 13px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.028);
  color: inherit;
  text-align: left;
  cursor: pointer;
  min-width: 0;
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.14s ease;
}
.vpal__qcard:hover,
.vpal__qcard.is-selected {
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.16);
  border-color: rgba(var(--acc-rgb, 139, 92, 246), 0.42);
}

.vpal__qcard-ic {
  width: 2rem;
  height: 2rem;
  border-radius: 9px;
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.15);
  border: 1px solid rgba(var(--acc-rgb, 139, 92, 246), 0.3);
  color: var(--acc-pale, #c4b5fd);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.vpal__qcard-txt {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.vpal__qcard-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: #f3f4f8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.vpal__qcard-hint {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: #8890a6;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Main 2-Column Workspace */
.vpal__columns {
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: 0.9rem;
  align-items: start;
}

@media (min-width: 1600px) {
  .vpal__columns {
    grid-template-columns: 300px minmax(0, 1fr);
    gap: 1.1rem;
  }
}

.vpal__group-h {
  padding: 0 0.25rem 0.45rem;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: #707890;
}

.vpal__worlds-list {
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.vpal__wcard {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.68rem;
  padding: 0.58rem 0.7rem;
  border-radius: 13px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.022);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.13s ease, border-color 0.13s ease;
}
.vpal__wcard.is-active {
  border-color: color-mix(in srgb, var(--w-acc, #8b5cf6) 45%, transparent);
  background: color-mix(in srgb, var(--w-acc, #8b5cf6) 11%, transparent);
}
.vpal__wcard:hover,
.vpal__wcard.is-selected {
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.18);
  border-color: rgba(var(--acc-rgb, 139, 92, 246), 0.44);
}

/* Right Navigation 2-Column Grid (3-col from 1120px+ so all sections fit without scroll) */
.vpal__nav-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.38rem;
}

@media (min-width: 1120px) {
  .vpal__nav-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.vpal__filtered-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.42rem;
}

@media (min-width: 1120px) {
  .vpal__filtered-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.vpal__ncard {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.52rem;
  padding: 0.48rem 0.62rem;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.055);
  background: rgba(255, 255, 255, 0.018);
  color: inherit;
  text-align: left;
  cursor: pointer;
  min-width: 0;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.vpal__ncard.is-current {
  border-color: rgba(var(--acc-rgb, 139, 92, 246), 0.3);
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.08);
}
.vpal__ncard:hover,
.vpal__ncard.is-selected {
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.18);
  border-color: rgba(var(--acc-rgb, 139, 92, 246), 0.42);
}

.vpal__srv-ic {
  width: 2.1rem;
  height: 2.1rem;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #141620;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.82rem;
  flex-shrink: 0;
}
.vpal__srv-ic img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.vpal__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.24);
  flex-shrink: 0;
}
.vpal__ncard.is-selected .vpal__dot,
.vpal__ncard.is-current .vpal__dot {
  background: var(--acc-pale, #c4b5fd);
  box-shadow: 0 0 8px var(--acc, #8b5cf6);
}

.vpal__status-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin-right: 0.25rem;
  vertical-align: middle;
}
.vpal__status-dot.is-on { background: #34d399; box-shadow: 0 0 6px rgba(52, 211, 153, 0.75); }
.vpal__status-dot.is-off { background: #ef4444; }
.vpal__status-dot.is-maint { background: #f5b942; }

.vpal__txt {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.vpal__title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.84rem;
  font-weight: 700;
  color: #f3f4f8;
  min-width: 0;
}
.vpal__truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vpal__lock-ic {
  color: #f5b942;
  opacity: 0.85;
  flex-shrink: 0;
}
.vpal__active-pill {
  padding: 0.12rem 0.42rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  font-weight: 800;
  flex-shrink: 0;
}
.vpal__hint {
  font-size: 0.72rem;
  color: #838aa0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vpal__badge {
  padding: 0.15rem 0.44rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-family: var(--font-mono);
  font-size: 0.63rem;
  color: #9ba2b8;
  flex-shrink: 0;
}

/* ── Footer ── */
.vpal__foot {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.58rem 1.2rem;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.02);
  font-family: var(--font-mono);
  font-size: 0.67rem;
  color: #727990;
  flex-shrink: 0;
}
.vpal__foot kbd {
  padding: 0.1rem 0.35rem;
  margin-right: 0.2rem;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.07);
  color: #cbd0df;
}
.vpal__foot-brand {
  margin-left: auto;
  letter-spacing: 0.14em;
  color: var(--acc-pale, #c4b5fd);
  opacity: 0.8;
}
.vpal__foot-tools {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-left: auto;
}
.vpal__foot-tools + .vpal__foot-brand {
  margin-left: 0.75rem;
}
.vpal__ftool {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.24rem 0.56rem;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  color: #cbd0df;
  font-family: var(--font-mono);
  font-size: 0.65rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
.vpal__ftool:hover {
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.16);
  border-color: rgba(var(--acc-rgb, 139, 92, 246), 0.42);
  color: #fff;
}
.vpal__ftool.is-on {
  background: rgba(52, 211, 153, 0.14);
  border-color: rgba(52, 211, 153, 0.4);
  color: #6ee7b7;
}

/* ── Tablet / Mobile adjustments ── */
@media (max-width: 860px) {
  .vpal__quick-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .vpal__columns {
    grid-template-columns: 1fr;
  }
  .vpal__foot-hint,
  .vpal__foot-brand {
    display: none;
  }
  .vpal__foot-tools {
    margin-left: 0;
    width: 100%;
    justify-content: space-between;
  }
}

@media (max-width: 560px) {
  .vpal-backdrop {
    align-items: flex-end;
    padding: 0.5rem;
  }
  .vpal {
    max-height: 88dvh;
    border-radius: 18px;
  }
  .vpal__quick-strip,
  .vpal__nav-grid,
  .vpal__filtered-grid {
    grid-template-columns: 1fr;
  }
  .vpal__active-srv {
    display: none;
  }
}

.vpal-enter-active,
.vpal-leave-active {
  transition: opacity 0.16s ease;
}
.vpal-enter-active .vpal,
.vpal-leave-active .vpal {
  transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}
.vpal-enter-from,
.vpal-leave-to {
  opacity: 0;
}
.vpal-enter-from .vpal,
.vpal-leave-to .vpal {
  transform: translateY(-8px) scale(0.985);
}
</style>
