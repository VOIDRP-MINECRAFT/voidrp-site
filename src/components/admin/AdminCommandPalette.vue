<script setup>
// Широкая Bento-палитра админки (Ctrl+K / Cmd+K) в стиле PublicCommandPalette:
// — Сверху: поиск + вкладки (Tab) + бейдж активного сервера
// — По умолчанию: широкий Bento Deck (полоса быстрых действий + 2 колонки: Серверы/Недавние слева, сетка разделов справа)
// — При поиске или выборе вкладки: мгновенный отфильтрованный список + живой поиск игроков
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { authState, hasPermission } from '../../stores/authStore'
import { serverState, setActiveServer } from '../../stores/serverStore'
import { adminListPlayers } from '../../services/adminApi'
import { toastSuccess } from '../../services/toast'

const props = defineProps({
  sections: { type: Array, required: true }, // [{ label, group, to, icon }]
  servers: { type: Array, default: () => [] },
  platform: { type: Boolean, default: false },
  sidebarCollapsed: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'toggle-sidebar'])
const router = useRouter()

const RECENT_KEY = 'voidrp_admin_cp_recent_v1'
const q = ref('')
const tab = ref('all')
const input = ref(null)
const active = ref(0)
const players = ref([])
const searching = ref(false)
const recent = ref(loadRecent())

function loadRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    return Array.isArray(raw) ? raw.slice(0, 4) : []
  } catch { return [] }
}
function saveRecent(item) {
  if (!item?.to) return
  const next = [
    { label: item.label, hint: item.hint || '', to: item.to },
    ...recent.value.filter((r) => r.to !== item.to),
  ].slice(0, 4)
  recent.value = next
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch {}
}
function clearRecent() {
  recent.value = []
  try { localStorage.removeItem(RECENT_KEY) } catch {}
}

onMounted(() => nextTick(() => input.value?.focus()))

const norm = (s) => (s || '').toLowerCase().replace(/ё/g, 'е')
function matches(text, query) {
  const t = norm(text)
  return norm(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w))
}

const activeServerObj = computed(() => props.servers.find((s) => s.slug === serverState.activeSlug) || props.servers[0] || null)
const isSearching = computed(() => q.value.trim().length > 0 || tab.value !== 'all')

const ICONS = {
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  server: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>',
  sidebar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>',
}

const quickActions = computed(() => [
  ...(hasPermission('backups.manage') ? [{ id: 'act-backup', kind: 'nav', label: 'Создать бэкап', hint: 'Активный сервер', badge: 'Бэкапы', to: '/admin/backups', icon: ICONS.backup }] : []),
  { id: 'act-mon', kind: 'nav', label: 'Консоль и логи', hint: 'RCON, CPU, TPS', badge: 'Live', to: '/admin/monitoring', icon: ICONS.terminal },
  ...(hasPermission('punishments.manage') ? [{ id: 'act-pun', kind: 'nav', label: 'Выдать наказание', hint: 'Бан или мут', badge: 'Модер', to: '/admin/punishments', icon: ICONS.bolt }] : []),
  { id: 'act-side', kind: 'toggle-sidebar', label: props.sidebarCollapsed ? 'Развернуть меню' : 'Свернуть меню', hint: 'Боковая панель', badge: 'UI', icon: ICONS.sidebar },
].slice(0, 4))

const allActions = computed(() => [
  ...quickActions.value,
  ...(hasPermission('news.updates.manage') || hasPermission('news.media.manage') ? [{ id: 'act-news', kind: 'nav', label: 'Написать новость', hint: 'Публикация', badge: 'Новости', to: '/admin/news', icon: ICONS.bolt }] : []),
  ...(props.platform ? [{ id: 'act-new-srv', kind: 'nav', label: 'Добавить новый сервер', hint: 'Мастер в 3 шага', badge: 'Серверы', to: '/admin/server?new=1', icon: ICONS.server }] : []),
  { id: 'act-site', kind: 'nav', label: 'Главная сайта VoidRP', hint: 'void-rp.ru', badge: 'Сайт', to: '/', icon: ICONS.globe },
])

const serverItems = computed(() => props.servers.map((s) => ({
  id: `srv-${s.slug}`,
  kind: 'switch',
  label: s.name,
  hint: s.slug === serverState.activeSlug ? 'активен' : (s.online ? `${s.players_online ?? 0} онлайн` : 'офлайн'),
  slug: s.slug,
  online: !!s.online,
  isCurrent: s.slug === serverState.activeSlug,
  iconUrl: s.icon_url || '',
  accent: s.accent_color || '#8b5cf6',
})))

const sectionItems = computed(() => props.sections.map((s, i) => ({
  id: `sec-${i}-${s.to}`,
  kind: 'section',
  label: s.label,
  hint: s.group,
  to: s.to,
  icon: s.icon,
})))

const playerItems = computed(() => players.value.map((p) => {
  const nick = p.minecraft_nickname || p.site_login
  return {
    id: `pl-${nick}`,
    kind: 'player',
    label: nick,
    hint: p.site_login && p.site_login !== nick ? `@${p.site_login}` : 'профиль игрока',
    to: `/admin/players/${encodeURIComponent(nick)}`,
    initial: (nick || '?')[0].toUpperCase(),
  }
}))

const recentItems = computed(() => recent.value.map((r, i) => ({
  id: `rec-${i}-${r.to}`,
  kind: 'nav',
  label: r.label,
  hint: r.hint,
  to: r.to,
  icon: ICONS.clock,
})))

const tabs = computed(() => [
  { id: 'all', label: 'Все', count: 0 },
  { id: 'sections', label: 'Разделы', count: sectionItems.value.length },
  { id: 'servers', label: 'Серверы', count: serverItems.value.length },
  { id: 'actions', label: 'Действия', count: allActions.value.length },
  { id: 'players', label: 'Игроки', count: playerItems.value.length },
])

// Группы для режима поиска / вкладки
const filteredGroups = computed(() => {
  const query = q.value.trim()
  const out = []
  const want = (id) => tab.value === 'all' || tab.value === id

  if (want('players') && playerItems.value.length) {
    out.push({ id: 'players', title: 'Игроки', items: playerItems.value })
  }
  if (want('servers')) {
    const srvs = serverItems.value.filter((s) => !query || matches(`${s.label} ${s.slug}`, query))
    if (srvs.length) out.push({ id: 'servers', title: 'Серверы', items: srvs })
  }
  if (want('sections')) {
    const secs = sectionItems.value.filter((s) => !query || matches(`${s.label} ${s.hint || ''}`, query))
    if (secs.length) out.push({ id: 'sections', title: 'Разделы', items: secs })
  }
  if (want('actions')) {
    const acts = allActions.value.filter((a) => !query || matches(`${a.label} ${a.hint || ''}`, query))
    if (acts.length) out.push({ id: 'actions', title: 'Быстрые действия', items: acts })
  }
  return out
})

// Плоский список для навигации стрелками ↑ ↓ Enter
const flat = computed(() => {
  if (!isSearching.value) {
    return [...quickActions.value, ...serverItems.value, ...recentItems.value, ...sectionItems.value]
  }
  return filteredGroups.value.flatMap((g) => g.items)
})

const idxMap = computed(() => {
  const m = new Map()
  flat.value.forEach((it, i) => m.set(it.id, i))
  return m
})
const indexOf = (item) => idxMap.value.get(item.id) ?? -1

watch([q, tab], () => { active.value = 0 })

let timer = null
watch(q, (val) => {
  clearTimeout(timer)
  players.value = []
  const query = val.trim()
  if (query.length < 2 || !hasPermission('players.view')) return
  timer = setTimeout(async () => {
    searching.value = true
    try {
      const data = await adminListPlayers(authState.accessToken, { q: query, limit: 8, offset: 0 })
      if (q.value.trim() === query) players.value = data?.items || []
    } catch { players.value = [] } finally { searching.value = false }
  }, 200)
})

function run(item) {
  if (!item) return
  if (item.kind === 'switch') {
    setActiveServer(item.slug)
    toastSuccess(`Активный сервер: ${item.label}`)
  } else if (item.kind === 'toggle-sidebar') {
    emit('toggle-sidebar')
  } else if (item.to) {
    saveRecent(item)
    router.push(item.to)
  }
  emit('close')
}

function onKey(e) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (flat.value.length) active.value = (active.value + 1) % flat.value.length
    scrollActive()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (flat.value.length) active.value = (active.value - 1 + flat.value.length) % flat.value.length
    scrollActive()
  } else if (e.key === 'Tab') {
    e.preventDefault()
    const idx = tabs.value.findIndex((t) => t.id === tab.value)
    tab.value = tabs.value[(idx + (e.shiftKey ? -1 : 1) + tabs.value.length) % tabs.value.length].id
  } else if (e.key === 'Enter') {
    e.preventDefault()
    run(flat.value[active.value])
  } else if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  }
}

const bodyEl = ref(null)
function scrollActive() {
  nextTick(() => bodyEl.value?.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' }))
}
</script>

<template>
  <Teleport to="body">
    <div class="vpal-backdrop" @mousedown.self="emit('close')">
      <div class="vpal" role="dialog" aria-modal="true" aria-label="VoidRP Admin Command Terminal">
        <div class="vpal__crest" aria-hidden="true" />

        <!-- Header -->
        <div class="vpal__head">
          <div class="vpal__search-row">
            <svg class="vpal__search-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" width="19" height="19">
              <circle cx="11" cy="11" r="7" /><path stroke-linecap="round" d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref="input"
              v-model="q"
              type="text"
              class="vpal__input"
              placeholder="Поиск раздела админки, переключение сервера, ник игрока…"
              autocomplete="off"
              @keydown="onKey"
            />
            <span v-if="searching" class="vpal__spin" title="Ищу игроков…" />
            <button v-else-if="q" type="button" class="vpal__clear" @click="q = ''; input?.focus()">×</button>
            <kbd class="vpal__kbd" @click="emit('close')">ESC</kbd>
          </div>

          <div class="vpal__tabs">
            <button
              v-for="t in tabs"
              :key="t.id"
              type="button"
              class="vpal__tab"
              :class="{ 'is-active': tab === t.id }"
              @click="tab = t.id; input?.focus()"
            >
              <span>{{ t.label }}</span>
              <span v-if="t.count" class="vpal__tab-cnt">{{ t.count }}</span>
            </button>

            <div v-if="activeServerObj" class="vpal__active-srv">
              <span class="vpal__active-dot" :class="{ 'is-on': activeServerObj.online }" />
              <span>{{ activeServerObj.name }}</span>
            </div>
          </div>
        </div>

        <!-- Body -->
        <div ref="bodyEl" class="vpal__body">
          <!-- Wide Multi-Zone Bento Deck -->
          <div v-if="!isSearching" class="vpal__deck">
            <!-- Top Quick Actions Strip -->
            <section class="vpal__quick-strip">
              <button
                v-for="act in quickActions"
                :key="act.id"
                type="button"
                class="vpal__qcard"
                :class="{ 'is-selected': active === indexOf(act) }"
                @mouseenter="active = indexOf(act)"
                @click="run(act)"
              >
                <!-- eslint-disable-next-line vue/no-v-html -->
                <span class="vpal__qcard-ic" v-html="act.icon" />
                <span class="vpal__qcard-txt">
                  <span class="vpal__qcard-title">{{ act.label }}</span>
                  <span class="vpal__qcard-hint">{{ act.hint }}</span>
                </span>
                <span class="vpal__badge">{{ act.badge }}</span>
              </button>
            </section>

            <!-- 2-Column Split: Left = Servers + Recent, Right = 2-Col Sections Bento -->
            <div class="vpal__columns">
              <section class="vpal__col vpal__col--left">
                <div class="vpal__group-h">Игровые серверы</div>
                <div class="vpal__worlds-list">
                  <button
                    v-for="w in serverItems"
                    :key="w.id"
                    type="button"
                    class="vpal__wcard"
                    :class="{ 'is-selected': active === indexOf(w), 'is-active': w.isCurrent }"
                    :style="{ '--w-acc': w.accent }"
                    @mouseenter="active = indexOf(w)"
                    @click="run(w)"
                  >
                    <span class="vpal__srv-ic" :style="{ borderColor: w.accent + '66' }">
                      <img v-if="w.iconUrl" :src="w.iconUrl" alt="" />
                      <span v-else>{{ w.label.charAt(0) }}</span>
                    </span>
                    <span class="vpal__wcard-txt">
                      <span class="vpal__wcard-name">{{ w.label }}</span>
                      <span class="vpal__wcard-sub">
                        <span class="vpal__dot" :class="{ 'is-on': w.online }" />
                        {{ w.hint }}
                      </span>
                    </span>
                    <span v-if="w.isCurrent" class="vpal__pill">Активен</span>
                  </button>
                </div>

                <template v-if="recentItems.length">
                  <div class="vpal__group-row">
                    <span class="vpal__group-h">Недавние</span>
                    <button type="button" class="vpal__clear-rec" @click="clearRecent">Очистить</button>
                  </div>
                  <div class="vpal__recent-list">
                    <button
                      v-for="r in recentItems"
                      :key="r.id"
                      type="button"
                      class="vpal__rcard"
                      :class="{ 'is-selected': active === indexOf(r) }"
                      @mouseenter="active = indexOf(r)"
                      @click="run(r)"
                    >
                      <!-- eslint-disable-next-line vue/no-v-html -->
                      <span class="vpal__rcard-ic" v-html="r.icon" />
                      <span class="vpal__rcard-lbl">{{ r.label }}</span>
                      <span v-if="r.hint" class="vpal__rcard-hint">{{ r.hint }}</span>
                    </button>
                  </div>
                </template>
              </section>

              <section class="vpal__col vpal__col--right">
                <div class="vpal__group-h">Разделы админки</div>
                <div class="vpal__sec-grid">
                  <button
                    v-for="s in sectionItems"
                    :key="s.id"
                    type="button"
                    class="vpal__scard"
                    :class="{ 'is-selected': active === indexOf(s) }"
                    @mouseenter="active = indexOf(s)"
                    @click="run(s)"
                  >
                    <!-- eslint-disable-next-line vue/no-v-html -->
                    <span v-if="s.icon" class="vpal__scard-ic" v-html="s.icon" />
                    <span class="vpal__scard-txt">
                      <span class="vpal__scard-title">{{ s.label }}</span>
                      <span v-if="s.hint" class="vpal__scard-hint">{{ s.hint }}</span>
                    </span>
                    <span class="vpal__enter">↵</span>
                  </button>
                </div>
              </section>
            </div>
          </div>

          <!-- Filtered Search List -->
          <div v-else class="vpal__list">
            <div v-if="!flat.length" class="vpal__empty">
              <template v-if="searching">Ищу игроков…</template>
              <template v-else-if="tab === 'players' && q.trim().length < 2">Введите минимум 2 символа ника для поиска игрока</template>
              <template v-else>По запросу «{{ q }}» ничего не найдено</template>
            </div>
            <div v-for="g in filteredGroups" :key="g.id" class="vpal__fgroup">
              <div class="vpal__group-h">{{ g.title }}</div>
              <div class="vpal__fgrid">
                <button
                  v-for="item in g.items"
                  :key="item.id"
                  type="button"
                  class="vpal__scard"
                  :class="{ 'is-selected': active === indexOf(item) }"
                  @mouseenter="active = indexOf(item)"
                  @click="run(item)"
                >
                  <span v-if="item.kind === 'player'" class="vpal__avatar">{{ item.initial }}</span>
                  <span v-else-if="item.kind === 'switch'" class="vpal__dot vpal__dot--lg" :class="{ 'is-on': item.online }" />
                  <!-- eslint-disable-next-line vue/no-v-html -->
                  <span v-else-if="item.icon" class="vpal__scard-ic" v-html="item.icon" />
                  <span class="vpal__scard-txt">
                    <span class="vpal__scard-title">{{ item.label }}</span>
                    <span v-if="item.hint" class="vpal__scard-hint">{{ item.hint }}</span>
                  </span>
                  <span v-if="item.isCurrent" class="vpal__pill">Активен</span>
                  <span v-else class="vpal__enter">↵</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="vpal__foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> навигация</span>
          <span><kbd>Enter</kbd> открыть</span>
          <span><kbd>Tab</kbd> вкладки</span>
          <span class="vpal__foot-r"><kbd>Ctrl</kbd>+<kbd>K</kbd></span>
        </div>
      </div>
    </div>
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
  animation: vpal-fade 0.14s ease-out;
}
@keyframes vpal-fade { from { opacity: 0; } to { opacity: 1; } }

.vpal {
  position: relative;
  width: min(1140px, 100%);
  max-height: min(88dvh, 780px);
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background:
    radial-gradient(ellipse 75% 42% at 50% 0%, rgba(var(--adm-acc-rgb, 139, 92, 246), 0.18), transparent 70%),
    #0a0b11;
  box-shadow:
    0 36px 100px rgba(0, 0, 0, 0.82),
    0 0 0 1px rgba(255, 255, 255, 0.03),
    inset 0 1px 0 rgba(255, 255, 255, 0.09);
  overflow: hidden;
  color: #f3f4f8;
  animation: vpal-pop 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}
@keyframes vpal-pop {
  from { opacity: 0; transform: translateY(-8px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (min-width: 1960px) {
  .vpal { width: min(1240px, 100%); max-height: min(84dvh, 840px); }
}

.vpal__crest {
  position: absolute;
  top: 0;
  left: 10%;
  right: 10%;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--adm-acc, #8b5cf6), transparent);
  pointer-events: none;
}

/* Header */
.vpal__head {
  padding: 0.95rem 1.25rem 0.75rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.015);
  flex-shrink: 0;
}
.vpal__search-row { display: flex; align-items: center; gap: 0.75rem; }
.vpal__search-ic { color: var(--adm-acc-text, #c4b5fd); flex-shrink: 0; }
.vpal__input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: #fff;
  font: inherit;
  font-size: 1.02rem;
  font-weight: 500;
  outline: none;
}
.vpal__input::placeholder { color: #6b738a; }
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
.vpal__spin {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid rgba(148, 163, 184, 0.25);
  border-top-color: var(--adm-acc, #8b5cf6);
  animation: vpal-rot 0.6s linear infinite;
}
@keyframes vpal-rot { to { transform: rotate(360deg); } }

.vpal__kbd,
.vpal__foot kbd {
  padding: 0.2rem 0.5rem;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.13);
  background: rgba(255, 255, 255, 0.05);
  font-family: var(--adm-mono, monospace);
  font-size: 0.66rem;
  font-weight: 700;
  color: #a6adbf;
  cursor: pointer;
  flex-shrink: 0;
}

.vpal__tabs { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.72rem; flex-wrap: wrap; }
.vpal__tab {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  padding: 0.28rem 0.68rem;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  color: #969eb5;
  font: inherit;
  font-size: 0.77rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.14s ease;
}
.vpal__tab:hover { color: #fff; border-color: rgba(255, 255, 255, 0.18); }
.vpal__tab.is-active {
  color: #fff;
  background: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.2);
  border-color: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.48);
}
.vpal__tab-cnt {
  padding: 0.05rem 0.36rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.09);
  font-family: var(--adm-mono, monospace);
  font-size: 0.65rem;
}
.vpal__active-srv {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.26rem 0.7rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  font-size: 0.75rem;
  font-weight: 700;
  color: #dce1f0;
}
.vpal__active-dot, .vpal__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #64748b;
  flex: none;
}
.vpal__active-dot.is-on, .vpal__dot.is-on {
  background: #34d399;
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.75);
}
.vpal__dot--lg { width: 9px; height: 9px; margin: 0 4px; }

/* Body */
.vpal__body { overflow-y: auto; padding: 1rem 1.25rem 1.15rem; flex: 1; }
.vpal__deck { display: flex; flex-direction: column; gap: 1.05rem; }

/* Top Quick Actions Strip (4-col) */
.vpal__quick-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.65rem; }
@media (max-width: 900px) { .vpal__quick-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .vpal__quick-strip { grid-template-columns: 1fr; } }

.vpal__qcard {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.7rem 0.85rem;
  border-radius: 13px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.028);
  color: #f3f4f8;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: all 0.13s ease;
}
.vpal__qcard:hover, .vpal__qcard.is-selected {
  background: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.14);
  border-color: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.42);
}
.vpal__qcard-ic {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.06);
  color: var(--adm-acc-text, #c4b5fd);
  flex: none;
}
.vpal__qcard-ic :deep(svg) { width: 16px; height: 16px; }
.vpal__qcard-txt { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.vpal__qcard-title { font-size: 0.82rem; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vpal__qcard-hint { font-size: 0.7rem; color: #8c95ad; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vpal__badge {
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 0.14rem 0.42rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.07);
  color: #b7bfd4;
  flex: none;
}

/* 2-Column Split */
.vpal__columns { display: grid; grid-template-columns: 310px minmax(0, 1fr); gap: 1.15rem; align-items: start; }
@media (max-width: 860px) { .vpal__columns { grid-template-columns: 1fr; } }

.vpal__col { display: flex; flex-direction: column; gap: 0.55rem; min-width: 0; }
.vpal__group-h {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.11em;
  color: #7d869e;
  padding: 0 0.2rem;
}
.vpal__group-row { display: flex; align-items: center; justify-content: space-between; margin-top: 0.55rem; }
.vpal__clear-rec { border: 0; background: transparent; color: #6e7790; font-size: 0.7rem; font-weight: 700; cursor: pointer; }
.vpal__clear-rec:hover { color: #fff; }

/* Server Cards */
.vpal__worlds-list { display: flex; flex-direction: column; gap: 0.45rem; }
.vpal__wcard {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.6rem 0.75rem;
  border-radius: 13px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025);
  color: #f3f4f8;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: all 0.13s ease;
}
.vpal__wcard:hover, .vpal__wcard.is-selected {
  background: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.13);
  border-color: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.4);
}
.vpal__wcard.is-active { border-color: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.35); }
.vpal__srv-ic {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  overflow: hidden;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.14);
  font-weight: 900;
  font-size: 0.85rem;
  flex: none;
}
.vpal__srv-ic img { width: 100%; height: 100%; object-fit: cover; }
.vpal__wcard-txt { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.vpal__wcard-name { font-size: 0.85rem; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vpal__wcard-sub { display: inline-flex; align-items: center; gap: 0.38rem; font-size: 0.72rem; color: #8c95ad; margin-top: 1px; }
.vpal__pill {
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  padding: 0.14rem 0.45rem;
  border-radius: 999px;
  background: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.22);
  color: var(--adm-acc-text, #c4b5fd);
  border: 1px solid rgba(var(--adm-acc-rgb, 139, 92, 246), 0.42);
  flex: none;
}

/* Recent */
.vpal__recent-list { display: flex; flex-direction: column; gap: 0.35rem; }
.vpal__rcard {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.48rem 0.65rem;
  border-radius: 10px;
  border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.02);
  color: #e2e8f0;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.vpal__rcard:hover, .vpal__rcard.is-selected {
  background: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.14);
  border-color: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.35);
}
.vpal__rcard-ic { display: flex; color: #8c95ad; flex: none; }
.vpal__rcard-ic :deep(svg) { width: 14px; height: 14px; }
.vpal__rcard-lbl { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vpal__rcard-hint { font-size: 0.69rem; color: #7d869e; white-space: nowrap; }

/* Sections 2-Col Bento Grid */
.vpal__sec-grid, .vpal__fgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
}
@media (max-width: 600px) { .vpal__sec-grid, .vpal__fgrid { grid-template-columns: 1fr; } }

.vpal__scard {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.58rem 0.75rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.022);
  color: #f3f4f8;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: all 0.12s ease;
}
.vpal__scard:hover, .vpal__scard.is-selected {
  background: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.15);
  border-color: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.4);
}
.vpal__scard-ic { display: flex; color: #969eb5; flex: none; }
.vpal__scard-ic :deep(svg) { width: 16px; height: 16px; }
.vpal__scard.is-selected .vpal__scard-ic { color: var(--adm-acc-text, #c4b5fd); }
.vpal__scard-txt { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.vpal__scard-title { font-size: 0.83rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vpal__scard-hint { font-size: 0.7rem; color: #7d869e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vpal__enter { font-size: 0.78rem; color: var(--adm-acc-text, #c4b5fd); opacity: 0; transition: opacity 0.1s; }
.vpal__scard.is-selected .vpal__enter { opacity: 1; }

.vpal__avatar {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  display: grid;
  place-items: center;
  font-size: 0.74rem;
  font-weight: 900;
  background: rgba(var(--adm-acc-rgb, 139, 92, 246), 0.22);
  color: var(--adm-acc-text, #c4b5fd);
  border: 1px solid rgba(var(--adm-acc-rgb, 139, 92, 246), 0.4);
  flex: none;
}

.vpal__list { display: flex; flex-direction: column; gap: 0.9rem; }
.vpal__fgroup { display: flex; flex-direction: column; gap: 0.45rem; }
.vpal__empty { padding: 2.5rem 1rem; text-align: center; color: #7d869e; font-size: 0.9rem; }

/* Footer */
.vpal__foot {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 0.6rem 1.25rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.015);
  font-size: 0.72rem;
  color: #7d869e;
  flex-shrink: 0;
}
.vpal__foot span { display: inline-flex; align-items: center; gap: 0.3rem; }
.vpal__foot-r { margin-left: auto; }
@media (max-width: 560px) { .vpal__foot { display: none; } }
</style>
