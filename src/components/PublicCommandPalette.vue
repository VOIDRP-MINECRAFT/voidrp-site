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
import { worldIconUrl, resolveServerAccent } from '../data/worldVisuals'

const { t, locale } = useI18n()
const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

const query = ref('')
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

const allItems = computed(() => {
  const list = []

  // 1. Quick actions
  list.push({
    id: 'act-ip',
    group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
    title: isEn.value ? `Copy Server IP (${serverAddress.value})` : `Скопировать IP сервера (${serverAddress.value})`,
    hint: activeServer.value?.name || 'VoidRP',
    badge: 'IP',
    run: () => {
      navigator.clipboard?.writeText(serverAddress.value)
      toastSuccess(serverAddress.value, t('hero.copied'))
    },
  })
  list.push({
    id: 'act-launcher',
    group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
    title: t('hero.downloadLauncher'),
    hint: 'Windows / Linux',
    badge: 'EXE',
    run: () => router.push('/download-launcher'),
  })
  if (feat('map')) {
    list.push({
      id: 'act-map',
      group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
      title: isEn.value ? 'Open Live World Map' : 'Открыть онлайн-карту мира',
      hint: 'BlueMap 3D',
      badge: 'MAP',
      run: () => window.open(mapUrl.value, '_blank', 'noopener,noreferrer'),
    })
  }
  list.push({
    id: 'act-lang',
    group: isEn.value ? 'Quick Actions' : 'Быстрые действия',
    title: isEn.value ? 'Переключить язык на Русский' : 'Switch language to English',
    hint: 'RU / EN',
    badge: getLocale().toUpperCase(),
    run: () => setLocale(getLocale() === 'ru' ? 'en' : 'ru'),
  })

  // 2. Worlds switcher
  for (const s of serverState.list) {
    const online = s.status?.online
    const count = online && s.status.players_online > 0
      ? `${s.status.players_online}/${s.status.players_max}`
      : online ? t('servers.online') : s.maintenance ? t('servers.maintenance') : t('servers.offline')
    list.push({
      id: `srv-${s.slug}`,
      group: isEn.value ? 'Switch Game World' : 'Переключить игровой мир',
      title: s.name,
      hint: `MC ${s.mc_version} · ${count}`,
      iconUrl: worldIconUrl(s),
      accent: resolveServerAccent(s),
      active: activeServer.value?.slug === s.slug,
      online,
      run: () => setActiveServer(s.slug),
    })
  }

  // 3. Navigation
  const pages = [
    { to: '/', title: t('nav.home'), hint: 'void-rp.ru' },
    { to: '/servers', title: t('servers.pageTitle'), hint: isEn.value ? 'All worlds & status' : 'Все миры и статус' },
    feat('news') && { to: '/news', title: t('nav.news'), hint: isEn.value ? 'Updates & media' : 'Обновления и медиа' },
    { to: '/server-guide', title: t('nav.serverGuide'), hint: isEn.value ? 'Progression & recipes' : 'Эпохи, команды и крафты' },
    activeServer.value?.is_primary && { to: '/mods', title: t('nav.mods'), hint: '320+ mods' },
    feat('economy') && { to: '/market', title: t('nav.market'), hint: isEn.value ? 'Live player exchange' : 'Биржа предметов игроков' },
    feat('shop') && { to: '/shop', title: t('nav.shop'), hint: isEn.value ? 'Privileges & coins' : 'Привилегии и VoidCoin' },
    feat('nations') && { to: '/nations', title: t('nav.nations'), hint: isEn.value ? 'States & politics' : 'Государства и дипломатия' },
    feat('nations') && { to: '/nations/rankings', title: t('nav.nationsRanking'), hint: isEn.value ? 'Top states' : 'Топ государств сервера' },
    feat('alliances') && { to: '/alliances', title: t('nav.alliances'), hint: isEn.value ? 'Coalitions' : 'Военные и торговые блоки' },
    feat('leaderboards') && { to: '/players/top', title: t('nav.topPlayers'), hint: isEn.value ? 'Hall of fame' : 'Зал славы игроков' },
    feat('progression') && { to: '/leaderboard', title: t('nav.ageProgress'), hint: isEn.value ? 'Tech epochs' : 'Рейтинг технологических эпох' },
    feat('battlepass') && { to: '/battlepass', title: 'Battle Pass', hint: isEn.value ? 'Seasonal rewards' : 'Сезонные уровни и награды' },
    { to: '/partners', title: t('footer.partners'), hint: isEn.value ? 'Connect external server' : 'Подключение серверов к платформе' },
    auth.isAuthenticated.value
      ? { to: '/profile', title: t('auth.profile'), hint: auth.state.playerAccount?.minecraft_nickname || auth.displayName.value }
      : { to: '/login', title: t('auth.login'), hint: t('auth.register') },
    auth.isAdmin.value && { to: '/admin', title: t('auth.adminPanel'), hint: 'Staff Control' },
  ].filter(Boolean)

  for (const p of pages) {
    list.push({
      id: `nav-${p.to}`,
      group: isEn.value ? 'Platform Navigation' : 'Разделы платформы',
      title: p.title,
      hint: p.hint,
      badge: p.to,
      run: () => router.push(p.to),
    })
  }

  return list
})

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return allItems.value
  return allItems.value.filter(
    (item) =>
      item.title.toLowerCase().includes(q) ||
      (item.hint && item.hint.toLowerCase().includes(q)) ||
      (item.badge && item.badge.toLowerCase().includes(q)),
  )
})

const grouped = computed(() => {
  const groups = []
  const map = new Map()
  filtered.value.forEach((item, flatIdx) => {
    let g = map.get(item.group)
    if (!g) {
      g = { label: item.group, items: [] }
      map.set(item.group, g)
      groups.push(g)
    }
    g.items.push({ ...item, flatIdx })
  })
  return groups
})

watch(query, () => {
  cursor.value = 0
})

watch(publicPaletteOpen, async (open) => {
  if (open) {
    query.value = ''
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

function onGlobalKey(e) {
  // Never hijack Ctrl+K in admin (AdminCommandPalette owns it) or in-game HUD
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
        <div class="vpal" role="dialog" aria-modal="true" aria-label="VoidRP Command Palette">
          <div class="vpal__crest" aria-hidden="true" />

          <div class="vpal__search">
            <svg class="vpal__search-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="m20 20-3.5-3.5"/></svg>
            <input
              ref="inputEl"
              v-model="query"
              type="text"
              class="vpal__input"
              :placeholder="isEn ? 'Jump to page, switch world, copy IP…' : 'Быстрый переход, смена мира, копирование IP…'"
            />
            <kbd class="vpal__kbd" @click="closePublicPalette">ESC</kbd>
          </div>

          <div class="vpal__body">
            <div v-if="!grouped.length" class="vpal__empty">
              {{ isEn ? 'Nothing matched your query' : 'Ничего не найдено' }}
            </div>

            <div v-for="g in grouped" :key="g.label" class="vpal__group">
              <div class="vpal__group-h">{{ g.label }}</div>
              <button
                v-for="item in g.items"
                :key="item.id"
                type="button"
                class="vpal__item"
                :class="{ 'is-selected': cursor === item.flatIdx }"
                @mouseenter="cursor = item.flatIdx"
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

          <div class="vpal__foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> {{ isEn ? 'navigate' : 'выбор' }}</span>
            <span><kbd>↵</kbd> {{ isEn ? 'open' : 'открыть' }}</span>
            <span class="vpal__foot-brand">VOIDRP TERMINAL</span>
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
  backdrop-filter: blur(14px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 11vh 1rem 2rem;
}

.vpal {
  position: relative;
  width: min(620px, 100%);
  max-height: 74vh;
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background:
    radial-gradient(ellipse 80% 45% at 50% 0%, rgba(var(--acc-rgb, 139, 92, 246), 0.18), transparent 70%),
    #0b0c12;
  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  overflow: hidden;
  font-family: var(--font-sans);
  color: #f3f4f8;
}

.vpal__crest {
  position: absolute;
  top: 0;
  left: 12%;
  right: 12%;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--acc, #8b5cf6), transparent);
}

.vpal__search {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.95rem 1.15rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.vpal__search-ic { color: var(--acc-pale, #c4b5fd); flex-shrink: 0; }
.vpal__input {
  flex: 1;
  border: 0;
  background: transparent;
  color: #fff;
  font-size: 0.96rem;
  font-weight: 500;
  outline: none;
}
.vpal__input::placeholder { color: #687086; }
.vpal__kbd {
  padding: 0.22rem 0.5rem;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  color: #9ba2b8;
  cursor: pointer;
}

.vpal__body {
  overflow-y: auto;
  padding: 0.55rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.vpal__empty {
  padding: 2.4rem 1rem;
  text-align: center;
  font-size: 0.9rem;
  color: #7c839a;
}

.vpal__group-h {
  padding: 0.35rem 0.65rem 0.25rem;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: #687086;
}

.vpal__item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.58rem 0.75rem;
  border-radius: 13px;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.vpal__item.is-selected {
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.16);
  border-color: rgba(var(--acc-rgb, 139, 92, 246), 0.34);
}

.vpal__srv-ic {
  width: 2rem;
  height: 2rem;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #141620;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.82rem;
  flex-shrink: 0;
}
.vpal__srv-ic img { width: 100%; height: 100%; object-fit: cover; }

.vpal__dot {
  width: 7px;
  height: 7px;
  margin-inline: 0.45rem;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.24);
  flex-shrink: 0;
}
.vpal__item.is-selected .vpal__dot {
  background: var(--acc-pale, #c4b5fd);
  box-shadow: 0 0 8px var(--acc, #8b5cf6);
}

.vpal__txt {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.vpal__title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.88rem;
  font-weight: 700;
  color: #f3f4f8;
}
.vpal__active-pill {
  padding: 0.1rem 0.42rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  font-weight: 800;
}
.vpal__hint {
  font-size: 0.75rem;
  color: #838aa0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vpal__badge {
  padding: 0.18rem 0.5rem;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: #9ba2b8;
  flex-shrink: 0;
}

.vpal__foot {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.6rem 1.1rem;
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.02);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: #6f768c;
}
.vpal__foot kbd {
  padding: 0.1rem 0.35rem;
  margin-right: 0.2rem;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.07);
  color: #c6cad8;
}
.vpal__foot-brand {
  margin-left: auto;
  letter-spacing: 0.14em;
  color: var(--acc-pale, #c4b5fd);
  opacity: 0.75;
}

.vpal-enter-active, .vpal-leave-active { transition: opacity 0.16s ease; }
.vpal-enter-active .vpal, .vpal-leave-active .vpal { transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1); }
.vpal-enter-from, .vpal-leave-to { opacity: 0; }
.vpal-enter-from .vpal, .vpal-leave-to .vpal { transform: translateY(-10px) scale(0.98); }
</style>
