<script setup>
// Командная палитра админки (Ctrl+K / Cmd+K):
// — Недавние переходы (localStorage)
// — Переключение серверов с живым статусом
// — Живой поиск игроков по нику/логину
// — Быстрые действия (включая сворачивание сайдбара)
// — Фильтры-вкладки (Tab), подсветка совпадений, навигация ↑ ↓ Enter Esc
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
const TABS = [
  { id: 'all', label: 'Все' },
  { id: 'sections', label: 'Разделы' },
  { id: 'servers', label: 'Серверы' },
  { id: 'actions', label: 'Действия' },
  { id: 'players', label: 'Игроки' },
]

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

const ICONS = {
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  server: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  sidebar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
  terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>',
}

const ACTIONS = computed(() => [
  ...(hasPermission('backups.manage') ? [{ kind: 'nav', label: 'Создать бэкап сервера', hint: 'Бэкапы', to: '/admin/backups', icon: ICONS.backup }] : []),
  { kind: 'nav', label: 'Консоль RCON и мониторинг', hint: 'Мониторинг', to: '/admin/monitoring', icon: ICONS.terminal },
  ...(hasPermission('punishments.manage') ? [{ kind: 'nav', label: 'Выдать наказание (бан / мут)', hint: 'Наказания', to: '/admin/punishments', icon: ICONS.bolt }] : []),
  ...(hasPermission('news.updates.manage') || hasPermission('news.media.manage') ? [{ kind: 'nav', label: 'Написать новость', hint: 'Новости', to: '/admin/news', icon: ICONS.bolt }] : []),
  ...(props.platform ? [{ kind: 'nav', label: 'Добавить новый сервер', hint: 'Мастер в 3 шага', to: '/admin/server?new=1', icon: ICONS.server }] : []),
  { kind: 'toggle-sidebar', label: props.sidebarCollapsed ? 'Развернуть боковое меню' : 'Свернуть боковое меню', hint: 'Интерфейс', icon: ICONS.sidebar },
  { kind: 'nav', label: 'Открыть главную сайта VoidRP', hint: 'void-rp.ru', to: '/', icon: ICONS.globe },
])

const results = computed(() => {
  const query = q.value.trim()
  const out = []
  const want = (id) => tab.value === 'all' || tab.value === id

  // 1. Недавние (только когда строка поиска пуста и вкладка «Все»)
  if (!query && tab.value === 'all' && recent.value.length) {
    out.push({
      id: 'recent',
      title: 'Недавние',
      clearable: true,
      items: recent.value.map((r) => ({ kind: 'nav', label: r.label, hint: r.hint, to: r.to, icon: ICONS.clock })),
    })
  }

  // 2. Игроки (поднимаем наверх, если найдены)
  if (want('players') && players.value.length) {
    out.push({
      id: 'players',
      title: 'Игроки',
      items: players.value.map((p) => {
        const nick = p.minecraft_nickname || p.site_login
        return {
          kind: 'player',
          label: nick,
          hint: p.site_login && p.site_login !== nick ? `@${p.site_login}` : 'профиль игрока',
          to: `/admin/players/${encodeURIComponent(nick)}`,
          initial: (nick || '?')[0].toUpperCase(),
        }
      }),
    })
  }

  // 3. Серверы
  if (want('servers')) {
    const srvs = props.servers.filter((s) => !query || matches(`${s.name} ${s.slug}`, query))
    if (srvs.length) {
      out.push({
        id: 'servers',
        title: 'Переключить сервер',
        items: srvs.map((s) => ({
          kind: 'switch',
          label: s.name,
          hint: s.slug === serverState.activeSlug ? 'активен' : (s.online ? `${s.players_online ?? 0} онлайн` : 'офлайн'),
          slug: s.slug,
          online: !!s.online,
          isCurrent: s.slug === serverState.activeSlug,
        })),
      })
    }
  }

  // 4. Разделы админки
  if (want('sections')) {
    const secs = props.sections.filter((s) => !query || matches(`${s.label} ${s.group || ''}`, query))
    if (secs.length) {
      out.push({
        id: 'sections',
        title: 'Разделы',
        items: secs.slice(0, query || tab.value === 'sections' ? 14 : 6).map((s) => ({
          kind: 'section',
          label: s.label,
          hint: s.group,
          to: s.to,
          icon: s.icon,
        })),
      })
    }
  }

  // 5. Быстрые действия
  if (want('actions')) {
    const acts = ACTIONS.value.filter((a) => !query || matches(`${a.label} ${a.hint || ''}`, query))
    if (acts.length) {
      out.push({ id: 'actions', title: 'Быстрые действия', items: acts })
    }
  }

  return out
})

const flat = computed(() => results.value.flatMap((g) => g.items))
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
      const data = await adminListPlayers(authState.accessToken, { q: query, limit: 6, offset: 0 })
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
    const idx = TABS.findIndex((t) => t.id === tab.value)
    tab.value = TABS[(idx + (e.shiftKey ? -1 : 1) + TABS.length) % TABS.length].id
  } else if (e.key === 'Enter') {
    e.preventDefault()
    run(flat.value[active.value])
  } else if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  }
}

const list = ref(null)
function scrollActive() {
  nextTick(() => list.value?.querySelector('.cp-item--on')?.scrollIntoView({ block: 'nearest' }))
}
const indexOf = (item) => flat.value.indexOf(item)
</script>

<template>
  <Teleport to="body">
    <div class="cp-backdrop" @mousedown.self="emit('close')">
      <div class="cp" role="dialog" aria-modal="true" aria-label="Командная палитра">
        <div class="cp-glow" />
        <div class="cp-search">
          <svg class="cp-search__ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref="input"
            v-model="q"
            type="text"
            placeholder="Перейти в раздел, переключить сервер, найти игрока…"
            aria-label="Поиск команд"
            autocomplete="off"
            @keydown="onKey"
          />
          <span v-if="searching" class="cp-spin" title="Ищу игроков…" />
          <button v-else-if="q" type="button" class="cp-clear" title="Очистить" @click="q = ''; input?.focus()">✕</button>
          <kbd>Esc</kbd>
        </div>

        <div class="cp-tabs" role="tablist">
          <button
            v-for="t in TABS"
            :key="t.id"
            type="button"
            role="tab"
            class="cp-tab"
            :class="{ 'cp-tab--on': tab === t.id }"
            @click="tab = t.id; input?.focus()"
          >
            {{ t.label }}
            <span v-if="t.id === 'players' && players.length" class="cp-tab__cnt">{{ players.length }}</span>
          </button>
        </div>

        <div ref="list" class="cp-list">
          <div v-for="g in results" :key="g.id" class="cp-group">
            <div class="cp-group__head">
              <span class="cp-group__title">{{ g.title }}</span>
              <button v-if="g.clearable" type="button" class="cp-group__clear" @click="clearRecent">Очистить</button>
            </div>
            <button
              v-for="item in g.items"
              :key="`${g.id}-${item.label}-${item.slug || item.to || ''}`"
              type="button"
              class="cp-item"
              :class="{ 'cp-item--on': indexOf(item) === active }"
              @mouseenter="active = indexOf(item)"
              @click="run(item)"
            >
              <!-- Player avatar -->
              <span v-if="item.kind === 'player'" class="cp-avatar">{{ item.initial }}</span>
              <!-- Server online dot -->
              <span v-else-if="item.kind === 'switch'" class="cp-srv-dot" :class="{ 'cp-srv-dot--on': item.online }" />
              <!-- SVG icon -->
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span v-else-if="item.icon" class="cp-item__icon" v-html="item.icon" />
              <span v-else class="cp-item__icon cp-item__icon--dot" />

              <span class="cp-item__label">{{ item.label }}</span>

              <span v-if="item.isCurrent" class="cp-pill cp-pill--acc">выбран</span>
              <span v-else-if="item.hint" class="cp-item__hint">{{ item.hint }}</span>

              <span class="cp-enter" aria-hidden="true">↵</span>
            </button>
          </div>

          <div v-if="!flat.length" class="cp-empty">
            <template v-if="searching">Ищу игроков…</template>
            <template v-else-if="tab === 'players' && q.trim().length < 2">Введите минимум 2 символа ника для поиска игрока</template>
            <template v-else>Ничего не нашлось по запросу «{{ q }}»</template>
          </div>
        </div>

        <div class="cp-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> выбор</span>
          <span><kbd>Enter</kbd> открыть</span>
          <span><kbd>Tab</kbd> вкладка</span>
          <span class="cp-foot__right"><kbd>Ctrl</kbd>+<kbd>K</kbd></span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.cp-backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: rgba(2, 4, 10, 0.72);
  backdrop-filter: blur(8px);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 10vh 16px 16px;
  animation: cp-fade 0.14s ease-out;
}
@keyframes cp-fade { from { opacity: 0; } to { opacity: 1; } }

.cp {
  position: relative;
  width: min(660px, 100%);
  max-height: 74vh;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: rgba(11, 16, 30, 0.96);
  border: 1px solid rgba(148, 163, 184, 0.22);
  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
  overflow: hidden;
  animation: cp-pop 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}
@keyframes cp-pop {
  from { opacity: 0; transform: translateY(-8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.cp-glow {
  position: absolute;
  top: 0;
  left: 10%;
  right: 10%;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--adm-acc, #8b5cf6), transparent);
  opacity: 0.85;
  pointer-events: none;
}

.cp-search {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.95rem 1.15rem;
  border-bottom: 1px solid var(--adm-line, rgba(148, 163, 184, 0.12));
  color: var(--adm-dim, #94a3b8);
}
.cp-search__ico { color: var(--adm-acc-text, #a78bfa); flex: none; }
.cp-search input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: 0;
  outline: none;
  color: var(--adm-text, #f8fafc);
  font: inherit;
  font-size: 0.98rem;
  font-weight: 600;
}
.cp-search input::placeholder { color: var(--adm-faint, #64748b); font-weight: 500; }
.cp-clear {
  border: 0;
  background: rgba(255, 255, 255, 0.06);
  color: var(--adm-mut, #cbd5e1);
  width: 22px;
  height: 22px;
  border-radius: 6px;
  font-size: 0.72rem;
  cursor: pointer;
}
.cp-clear:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
.cp-spin {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 2px solid rgba(148, 163, 184, 0.25);
  border-top-color: var(--adm-acc, #8b5cf6);
  animation: cp-rot 0.6s linear infinite;
}
@keyframes cp-rot { to { transform: rotate(360deg); } }

.cp-tabs {
  display: flex;
  gap: 0.35rem;
  padding: 0.5rem 0.95rem;
  border-bottom: 1px solid var(--adm-line, rgba(148, 163, 184, 0.1));
  background: rgba(255, 255, 255, 0.015);
  overflow-x: auto;
}
.cp-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.28rem 0.65rem;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--adm-dim, #94a3b8);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.12s;
}
.cp-tab:hover { color: var(--adm-text, #f8fafc); background: rgba(255, 255, 255, 0.04); }
.cp-tab--on {
  color: var(--adm-acc-text, #c4b5fd);
  background: var(--adm-acc-soft, rgba(139, 92, 246, 0.16));
  border-color: var(--adm-acc-line, rgba(139, 92, 246, 0.35));
}
.cp-tab__cnt {
  font-size: 0.64rem;
  padding: 0 0.32rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
}

kbd {
  font-family: var(--adm-mono, monospace);
  font-size: 0.64rem;
  font-weight: 700;
  padding: 0.12rem 0.38rem;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  color: var(--adm-mut, #cbd5e1);
  background: rgba(148, 163, 184, 0.08);
}

.cp-list { overflow-y: auto; padding: 0.5rem; }
.cp-group + .cp-group { margin-top: 0.45rem; }
.cp-group__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.35rem 0.65rem 0.22rem;
}
.cp-group__title {
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  color: var(--adm-dim, #94a3b8);
}
.cp-group__clear {
  border: 0;
  background: transparent;
  color: var(--adm-faint, #64748b);
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
}
.cp-group__clear:hover { color: var(--adm-text, #f8fafc); }

.cp-item {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.56rem 0.7rem;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--adm-text, #f8fafc);
  font: inherit;
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s, border-color 0.1s;
}
.cp-item--on {
  background: var(--adm-acc-soft, rgba(139, 92, 246, 0.15));
  border-color: var(--adm-acc-line, rgba(139, 92, 246, 0.32));
}
.cp-item__icon { display: flex; color: var(--adm-mut, #94a3b8); flex: none; }
.cp-item__icon :deep(svg) { width: 16px; height: 16px; }
.cp-item__icon--dot { width: 16px; height: 16px; align-items: center; justify-content: center; }
.cp-item__icon--dot::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: var(--adm-dim, #64748b); }
.cp-item--on .cp-item__icon { color: var(--adm-acc-text, #c4b5fd); }

.cp-avatar {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: grid;
  place-items: center;
  font-size: 0.72rem;
  font-weight: 900;
  background: var(--adm-acc-soft, rgba(139, 92, 246, 0.2));
  color: var(--adm-acc-text, #c4b5fd);
  border: 1px solid var(--adm-acc-line, rgba(139, 92, 246, 0.35));
  flex: none;
}
.cp-srv-dot {
  width: 9px;
  height: 9px;
  margin: 0 3.5px;
  border-radius: 50%;
  background: #64748b;
  flex: none;
}
.cp-srv-dot--on { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.7); }

.cp-item__label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-item__hint { font-size: 0.73rem; color: var(--adm-dim, #94a3b8); white-space: nowrap; }
.cp-pill {
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}
.cp-pill--acc {
  background: var(--adm-acc-soft, rgba(139, 92, 246, 0.18));
  color: var(--adm-acc-text, #c4b5fd);
  border: 1px solid var(--adm-acc-line, rgba(139, 92, 246, 0.35));
}
.cp-enter {
  font-size: 0.78rem;
  color: var(--adm-acc-text, #c4b5fd);
  opacity: 0;
  transform: translateX(-3px);
  transition: opacity 0.1s, transform 0.1s;
}
.cp-item--on .cp-enter { opacity: 1; transform: translateX(0); }

.cp-empty { padding: 2rem 1rem; text-align: center; color: var(--adm-dim, #94a3b8); font-size: 0.85rem; }

.cp-foot {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 0.58rem 1.05rem;
  border-top: 1px solid var(--adm-line, rgba(148, 163, 184, 0.12));
  background: rgba(255, 255, 255, 0.015);
  font-size: 0.71rem;
  color: var(--adm-dim, #94a3b8);
}
.cp-foot span { display: inline-flex; gap: 0.28rem; align-items: center; }
.cp-foot__right { margin-left: auto; }
@media (max-width: 560px) { .cp-backdrop { padding-top: 6vh; } .cp-foot { display: none; } }
</style>
