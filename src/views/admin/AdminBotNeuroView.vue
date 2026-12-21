<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { authState } from '../../stores/authStore'
import { activeServer } from '../../stores/serverStore'
import { getBotsNeuro } from '../../services/adminApi'
import { toastError } from '../../services/toast'

const loading = ref(true)
const refreshing = ref(false)
const errorMsg = ref('')
const bots = ref([])
const defaultPlan = ref([])
const generatedAt = ref('')
const selectedNick = ref('')
const hoveredNick = ref('')
const search = ref('')
const filterMode = ref('all')
const topMode = ref('graph') // 'graph' | 'feed'
const topCollapsed = ref(false)
const graphOnlyLinked = ref(false)
const detailTab = ref('overview') // 'overview' | 'decisions' | 'partners'
const triggerFilter = ref('all')
const hideNoop = ref(false)
const showFullInv = ref(false)
const autoRefresh = ref(true)
const expandedPrompts = ref(new Set())
let timer = null
let destroyed = false

const activityMeta = {
  mining: { label: 'Добыча', icon: '⛏', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)' },
  building: { label: 'Стройка', icon: '🧱', color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.16)' },
  crafting: { label: 'Крафт', icon: '🔨', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)' },
  walking: { label: 'Прогулка', icon: '🚶', color: '#22d3ee', bg: 'rgba(34, 211, 238, 0.14)' },
  combat: { label: 'Бой', icon: '⚔', color: '#f87171', bg: 'rgba(248, 113, 113, 0.16)' },
  eating: { label: 'Еда', icon: '🍖', color: '#84cc16', bg: 'rgba(132, 204, 22, 0.15)' },
  visiting: { label: 'В гостях', icon: '🧭', color: '#e879f9', bg: 'rgba(232, 121, 249, 0.15)' },
  quests: { label: 'Квесты', icon: '📜', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.15)' },
  upgrading: { label: 'Апгрейд', icon: '⬆', color: '#34d399', bg: 'rgba(52, 211, 153, 0.15)' },
  idle: { label: 'Ожидание', icon: '○', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' },
  connecting: { label: 'Вход…', icon: '…', color: '#64748b', bg: 'rgba(100, 116, 139, 0.14)' },
}

const triggerMeta = {
  chat: { label: 'Ответ в чате', cls: 'is-chat' },
  chat_bot: { label: 'Диалог с ботом', cls: 'is-bot' },
  proactive: { label: 'Свободная воля', cls: 'is-proactive' },
  dialogue: { label: 'Мини-диалог', cls: 'is-dialogue' },
  strategist: { label: 'Стратег', cls: 'is-strategist' },
  reflection: { label: 'Рефлексия', cls: 'is-reflection' },
  advice: { label: 'Совет игрока', cls: 'is-advice' },
}

function actInfo(state) {
  return activityMeta[state] || { label: state || 'Ожидание', icon: '•', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' }
}

function triggerInfo(t) {
  return triggerMeta[t] || { label: t || 'Решение', cls: 'is-default' }
}

function fmtNum(n) {
  const v = Number(n || 0)
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`
  if (v >= 10_000) return `${Math.round(v / 1000)}K`
  if (v >= 1_000) return `${(v / 1000).toFixed(1)}K`
  return String(v)
}

function fmtHp(v) {
  const n = Number(v ?? 20)
  return Number.isFinite(n) ? Math.max(0, Math.min(20, Math.round(n * 10) / 10)) : 20
}

function hpPct(v) {
  return Math.round((fmtHp(v) / 20) * 100)
}

function foodPct(v) {
  const n = Number(v ?? 20)
  return Math.max(0, Math.min(100, Math.round((n / 20) * 100)))
}

function initials(nick) {
  const s = String(nick || '?').replace(/[^a-zA-Zа-яА-Я0-9_]/g, '')
  return s.slice(0, 2).toUpperCase()
}

function parseProject(bot) {
  const raw = String(bot?.project_status || '').trim()
  if (!raw) return null
  const m = raw.match(/(\d+)\s*\/\s*(\d+)/)
  if (!m) return { text: raw, current: null, total: null, pct: null }
  const current = Number(m[1])
  const total = Math.max(1, Number(m[2]))
  const pct = Math.min(100, Math.round((current / total) * 100))
  return { text: raw, current, total, pct }
}

function planFor(bot) {
  const custom = (bot.memory?.plan || []).map((s) => String(s || '').trim()).filter(Boolean)
  if (custom.length) return custom
  return defaultPlan.value.map(String)
}

function isDone(bot, step) {
  const done = bot.memory?.done || []
  const s = String(step).trim().toLowerCase()
  return done.some((d) => String(d).trim().toLowerCase() === s)
}

function nextStepIndex(bot) {
  const steps = planFor(bot)
  return steps.findIndex((s) => !isDone(bot, s))
}

function planProgress(bot) {
  const steps = planFor(bot)
  if (!steps.length) return { done: 0, total: 0, pct: 0 }
  const done = steps.filter((s) => isDone(bot, s)).length
  return { done, total: steps.length, pct: Math.round((done / steps.length) * 100) }
}

function decisionsOf(bot) {
  return Array.isArray(bot?.decisions) ? [...bot.decisions].reverse() : []
}

function filteredDecisions(bot) {
  const list = decisionsOf(bot)
  return list.filter((d) => {
    if (hideNoop.value && d.result === 'noop') return false
    if (triggerFilter.value !== 'all' && d.trigger !== triggerFilter.value) return false
    return true
  })
}

function partnerStats(bot) {
  const map = new Map()
  for (const d of bot.decisions || []) {
    for (const t of d.targets || []) {
      const raw = String(t || '').trim()
      if (!raw || raw.toLowerCase() === String(bot.nick).toLowerCase()) continue
      let p = map.get(raw.toLowerCase())
      if (!p) {
        p = { name: raw, count: 0, lastTs: '', triggers: new Set(), chats: [] }
        map.set(raw.toLowerCase(), p)
      }
      p.count += 1
      if (d.ts && d.ts > p.lastTs) p.lastTs = d.ts
      p.triggers.add(d.trigger)
      if (d.chat) p.chats.push(d.chat)
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
}

function nearbyList(bot) {
  const raw = String(bot?.entities_summary || '').trim()
  if (!raw || raw === 'никого рядом') return []
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      if (s.startsWith('бот ')) return { kind: 'bot', text: s.slice(4), badge: 'Б' }
      if (s.startsWith('игрок ')) return { kind: 'player', text: s.slice(6), badge: 'И' }
      return { kind: 'entity', text: s, badge: '•' }
    })
}

function parseInventory(bot) {
  const raw = String(bot?.inventory_full || bot?.inventory_summary || '').trim()
  if (!raw || raw === 'пусто') return []
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item) => {
      const m = item.match(/^(.+?)\s+x(\d+)$/i)
      if (m) return { name: m[1].trim(), count: Number(m[2]) }
      return { name: item, count: 1 }
    })
}

function worldParts(bot) {
  const raw = String(bot?.nearby_summary || '').trim()
  if (!raw) return []
  return raw.split(';').map((s) => s.trim()).filter(Boolean)
}

function nodeColor(bot) {
  if (!bot || bot.status !== 'online') return '#475569'
  if (bot.mining_hint) return '#f59e0b'
  return actInfo(bot.activity_state).color
}

const filteredBots = computed(() => {
  const q = search.value.trim().toLowerCase()
  return bots.value
    .filter((b) => {
      if (filterMode.value === 'online' && b.status !== 'online') return false
      if (filterMode.value === 'hint' && !b.mining_hint) return false
      if (filterMode.value === 'goal' && !b.memory?.goal) return false
      if (filterMode.value === 'project' && !b.project_status) return false
      if (filterMode.value === 'ai' && !(b.decisions?.length > 0)) return false
      if (!q) return true
      return [
        b.nick,
        b.memory?.goal,
        b.project_status,
        b.activity_state,
        actInfo(b.activity_state).label,
        b.last_action_result,
        b.mining_hint,
        b.inventory_full,
        b.inventory_summary,
        b.entities_summary,
        ...(b.memory?.plan || []),
      ]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(q))
    })
    .sort((a, b) => {
      if (a.mining_hint && !b.mining_hint) return -1
      if (!a.mining_hint && b.mining_hint) return 1
      if (a.status === 'online' && b.status !== 'online') return -1
      if (a.status !== 'online' && b.status === 'online') return 1
      const ad = a.decisions?.length || 0
      const bd = b.decisions?.length || 0
      if (ad !== bd) return bd - ad
      return String(a.nick).localeCompare(String(b.nick))
    })
})

const selectedBot = computed(() => {
  if (!bots.value.length) return null
  return (
    bots.value.find((b) => b.nick === selectedNick.value) ||
    filteredBots.value[0] ||
    bots.value[0]
  )
})

const selectedPartners = computed(() => (selectedBot.value ? partnerStats(selectedBot.value) : []))
const selectedNearby = computed(() => (selectedBot.value ? nearbyList(selectedBot.value) : []))
const selectedDecisions = computed(() => (selectedBot.value ? filteredDecisions(selectedBot.value) : []))
const selectedPlan = computed(() => (selectedBot.value ? planFor(selectedBot.value) : []))
const selectedProject = computed(() => (selectedBot.value ? parseProject(selectedBot.value) : null))
const selectedInventory = computed(() => (selectedBot.value ? parseInventory(selectedBot.value) : []))

const triggerCounts = computed(() => {
  const counts = {}
  for (const d of decisionsOf(selectedBot.value)) {
    counts[d.trigger] = (counts[d.trigger] || 0) + 1
  }
  return counts
})

const globalFeed = computed(() => {
  const items = []
  for (const b of bots.value) {
    for (const d of b.decisions || []) {
      if (d.result === 'noop' && !d.chat && !(d.tools && d.tools.length)) continue
      items.push({ ...d, nick: b.nick, botColor: nodeColor(b), state: b.activity_state })
    }
  }
  return items.sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || ''))).slice(0, 36)
})

const stats = computed(() => {
  const list = bots.value
  const online = list.filter((b) => b.status === 'online').length
  let decisions = 0
  let tokens = 0
  const pairSet = new Set()
  const nickSet = new Set(list.map((b) => b.nick.toLowerCase()))
  for (const b of list) {
    for (const d of b.decisions || []) {
      decisions += 1
      tokens += Number(d.tokens || 0)
      for (const t of d.targets || []) {
        const k = String(t).toLowerCase()
        if (k !== b.nick.toLowerCase() && nickSet.has(k)) {
          pairSet.add([b.nick.toLowerCase(), k].sort().join('|'))
        }
      }
    }
  }
  const goals = list.filter((b) => b.memory?.goal).length
  const hints = list.filter((b) => b.mining_hint).length
  const projects = list.filter((b) => b.project_status).length
  const withPlan = list.filter((b) => (b.memory?.plan || []).length > 0).length
  return { total: list.length, online, decisions, tokens, edges: pairSet.size, goals, hints, projects, withPlan }
})

const graph = computed(() => {
  const fullList = bots.value
  const nickSet = new Set(fullList.map((b) => String(b.nick).toLowerCase()))
  const linkedSet = new Set()
  for (const b of fullList) {
    const fk = String(b.nick).toLowerCase()
    for (const d of b.decisions || []) {
      for (const t of d.targets || []) {
        const tk = String(t).toLowerCase()
        if (tk !== fk && nickSet.has(tk)) {
          linkedSet.add(fk)
          linkedSet.add(tk)
        }
      }
    }
  }

  const list = graphOnlyLinked.value && linkedSet.size > 0
    ? fullList.filter((b) => linkedSet.has(String(b.nick).toLowerCase()))
    : fullList

  const W = 1120
  const H = 430
  const cx = W / 2
  const cy = H / 2
  const n = Math.max(list.length, 1)
  const useTwoRings = n > 20
  const nodes = []

  list.forEach((bot, i) => {
    let x
    let y
    if (useTwoRings) {
      const outerCount = Math.ceil(n * 0.62)
      const isOuter = i < outerCount
      const idx = isOuter ? i : i - outerCount
      const count = isOuter ? outerCount : n - outerCount
      const rx = isOuter ? 430 : 225
      const ry = isOuter ? 168 : 96
      const angle = (idx / Math.max(count, 1)) * Math.PI * 2 - Math.PI / 2 + (isOuter ? 0 : 0.28)
      x = cx + Math.cos(angle) * rx
      y = cy + Math.sin(angle) * ry
    } else {
      const rx = n <= 6 ? 280 : n <= 12 ? 360 : 415
      const ry = n <= 6 ? 135 : 158
      const angle = (i / n) * Math.PI * 2 - Math.PI / 2
      x = cx + Math.cos(angle) * rx
      y = cy + Math.sin(angle) * ry
    }
    nodes.push({ bot, x, y })
  })

  const byNick = new Map(nodes.map((node) => [String(node.bot.nick).toLowerCase(), node]))
  const edgeMap = new Map()
  for (const bot of list) {
    const fromKey = String(bot.nick).toLowerCase()
    for (const d of bot.decisions || []) {
      for (const t of d.targets || []) {
        const toKey = String(t).toLowerCase()
        if (toKey === fromKey) continue
        const targetNode = byNick.get(toKey)
        if (!targetNode) continue
        const pairKey = [fromKey, toKey].sort().join('|')
        let e = edgeMap.get(pairKey)
        if (!e) {
          const a = byNick.get(fromKey)
          const b = targetNode
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          const dx = b.x - a.x
          const dy = b.y - a.y
          const len = Math.hypot(dx, dy) || 1
          const bend = Math.min(44, len * 0.12)
          e = {
            key: pairKey,
            a,
            b,
            aNick: a.bot.nick,
            bNick: b.bot.nick,
            count: 0,
            lastTs: '',
            cx: mx - (dy / len) * bend,
            cy: my + (dx / len) * bend,
            labelX: mx - (dy / len) * (bend * 0.5),
            labelY: my + (dx / len) * (bend * 0.5),
          }
          edgeMap.set(pairKey, e)
        }
        e.count += 1
        if (d.ts && d.ts > e.lastTs) e.lastTs = d.ts
      }
    }
  }
  return { W, H, cx, cy, nodes, edges: [...edgeMap.values()] }
})

const focusNick = computed(() => hoveredNick.value || selectedBot.value?.nick || '')

const hoveredNode = computed(() => {
  if (!hoveredNick.value) return null
  return graph.value.nodes.find((n) => n.bot.nick === hoveredNick.value) || null
})

function edgeTouchesFocus(e) {
  if (!focusNick.value) return false
  const key = focusNick.value.toLowerCase()
  return e.aNick.toLowerCase() === key || e.bNick.toLowerCase() === key
}

function nodeConnectedToFocus(node) {
  if (!focusNick.value) return true
  const sel = focusNick.value.toLowerCase()
  const key = String(node.bot.nick).toLowerCase()
  if (sel === key) return true
  return graph.value.edges.some(
    (e) =>
      (e.aNick.toLowerCase() === sel && e.bNick.toLowerCase() === key) ||
      (e.bNick.toLowerCase() === sel && e.aNick.toLowerCase() === key),
  )
}

function selectNick(nick) {
  if (!nick) return
  const found = bots.value.find((b) => String(b.nick).toLowerCase() === String(nick).toLowerCase())
  selectedNick.value = found ? found.nick : nick
  showFullInv.value = false
  expandedPrompts.value = new Set()
}

function togglePrompt(idx) {
  const next = new Set(expandedPrompts.value)
  if (next.has(idx)) next.delete(idx)
  else next.add(idx)
  expandedPrompts.value = next
}

async function loadNeuro(silent = false) {
  if (!silent) loading.value = true
  else refreshing.value = true
  try {
    const data = await getBotsNeuro(authState.accessToken)
    if (destroyed) return
    const list = Array.isArray(data.bots) ? data.bots : []
    bots.value = list.map((b) => ({
      ...b,
      memory: {
        goal: '',
        plan: [],
        done: [],
        notes: [],
        last_blocks: 0,
        last_balance: 0,
        ...(b.memory || {}),
      },
      decisions: Array.isArray(b.decisions) ? b.decisions : [],
    }))
    defaultPlan.value = Array.isArray(data.default_plan) ? data.default_plan : []
    generatedAt.value = data.generated_at || ''
    errorMsg.value = ''
    if (!selectedNick.value && bots.value.length) {
      selectedNick.value = filteredBots.value[0]?.nick || bots.value[0].nick
    }
    if (selectedNick.value && !bots.value.some((b) => b.nick === selectedNick.value)) {
      selectedNick.value = bots.value[0]?.nick || ''
    }
  } catch (e) {
    if (silent) return
    errorMsg.value = e?.message || 'Не удалось загрузить нейронные связи ботов'
    toastError(errorMsg.value)
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function tickRefresh() {
  if (!autoRefresh.value || destroyed) return
  loadNeuro(true)
}

watch(
  () => activeServer.value?.slug,
  (slug, prev) => {
    if (prev && slug && slug !== prev) {
      selectedNick.value = ''
      detailTab.value = 'overview'
      loadNeuro()
    }
  },
)

onMounted(() => {
  loadNeuro()
  timer = setInterval(tickRefresh, 5000)
})

onBeforeUnmount(() => {
  destroyed = true
  if (timer) clearInterval(timer)
})
</script>

<template>
  <div class="neuro-page">
    <!-- Top Header -->
    <header class="nhero">
      <div class="nhero__main">
        <div class="nhero__crumbs">
          <router-link :to="{ path: '/admin/bots', query: { server: activeServer?.slug || 'skyblock' } }" class="nback">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 15 7.5 10l5-5" /></svg>
            Нагрузочные боты
          </router-link>
          <span class="nsep">/</span>
          <span class="nchip mono">{{ activeServer?.slug || 'skyblock' }}</span>
          <span class="nlive" :class="{ 'is-paused': !autoRefresh }">
            <i /> {{ autoRefresh ? 'live 5с' : 'пауза' }}
          </span>
          <span v-if="generatedAt" class="ntime mono">{{ generatedAt }} МСК</span>
        </div>
        <h1>Нейросеть ботов</h1>
        <p class="nhero__sub">
          Живая телеметрия мышления DeepSeek: цели, цепочки крафта, стройки, взаимодействия между ботами и журнал решений.
        </p>
      </div>
      <div class="nhero__acts">
        <label class="nswitch" title="Автообновление каждые 5 секунд">
          <input v-model="autoRefresh" type="checkbox" />
          <span class="nswitch__track"><i /></span>
          <span class="nswitch__txt">Авто</span>
        </label>
        <button type="button" class="nbtn nbtn--primary" :disabled="loading || refreshing" @click="loadNeuro()">
          <span class="nbtn__icon" :class="{ 'is-spin': refreshing || loading }">↻</span>
          {{ loading ? 'Загрузка…' : 'Обновить' }}
        </button>
      </div>
    </header>

    <div v-if="errorMsg" class="nalert">{{ errorMsg }}</div>

    <!-- KPI Strip -->
    <section class="nkpi">
      <div class="nkpi__card">
        <div class="nkpi__icon nkpi__icon--violet">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="8" width="16" height="11" rx="3" />
            <path d="M12 8V4M9 16.5h6" />
            <circle cx="9.5" cy="13" r="1.1" fill="currentColor" stroke="none" />
            <circle cx="14.5" cy="13" r="1.1" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <div class="nkpi__body">
          <span class="nkpi__lbl">Онлайн в сети</span>
          <strong class="nkpi__val mono">{{ stats.online }} <small>/ {{ stats.total }}</small></strong>
          <span class="nkhelp">{{ stats.projects ? `${stats.projects} строят проекты` : `${stats.withPlan} с планом развития` }}</span>
        </div>
      </div>

      <div class="nkpi__card">
        <div class="nkpi__icon nkpi__icon--sky">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6.2 6.2l2.1 2.1M15.7 15.7l2.1 2.1M17.8 6.2l-2.1 2.1M8.3 15.7l-2.1 2.1" />
          </svg>
        </div>
        <div class="nkpi__body">
          <span class="nkpi__lbl">Решения ИИ</span>
          <strong class="nkpi__val mono">{{ fmtNum(stats.decisions) }}</strong>
          <span class="nkhelp">{{ fmtNum(stats.tokens) }} токенов в журнале</span>
        </div>
      </div>

      <div class="nkpi__card">
        <div class="nkpi__icon nkpi__icon--emerald">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.2 1.2" />
            <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.2-1.2" />
          </svg>
        </div>
        <div class="nkpi__body">
          <span class="nkpi__lbl">Нейронные связи</span>
          <strong class="nkpi__val mono">{{ stats.edges }}</strong>
          <span class="nkhelp">активных пар общения</span>
        </div>
      </div>

      <button
        type="button"
        class="nkpi__card nkpi__card--btn"
        :class="{ 'is-warn': stats.hints > 0 }"
        @click="filterMode = stats.hints ? (filterMode === 'hint' ? 'all' : 'hint') : 'goal'"
      >
        <div class="nkpi__icon" :class="stats.hints ? 'nkpi__icon--amber' : 'nkpi__icon--violet'">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <template v-if="stats.hints">
              <path d="M12 4 3 20h18L12 4z" />
              <path d="M12 10v4" />
              <circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none" />
            </template>
            <template v-else>
              <circle cx="12" cy="12" r="8" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
            </template>
          </svg>
        </div>
        <div class="nkpi__body">
          <span class="nkpi__lbl">{{ stats.hints ? 'Нужен инструмент' : 'Активные цели' }}</span>
          <strong class="nkpi__val mono">{{ stats.hints || stats.goals }}</strong>
          <span class="nkhelp">
            <template v-if="stats.hints">нажмите, чтобы отфильтровать</template>
            <template v-else>ботов с личной целью</template>
          </span>
        </div>
      </button>
    </section>

    <div v-if="loading && !bots.length" class="nempty">
      <span class="nspinner" /> Загружаем нейронную сеть ботов…
    </div>

    <template v-else>
      <!-- Visual Hub: Neural Graph OR Global Live AI Feed -->
      <section class="npanel nhub">
        <div class="npanel__head">
          <div class="nhub__left">
            <div class="nseg">
              <button type="button" :class="{ 'is-on': topMode === 'graph' }" @click="topMode = 'graph'; topCollapsed = false">
                Карта связей <span class="mono">{{ graph.nodes.length }}</span>
              </button>
              <button type="button" :class="{ 'is-on': topMode === 'feed' }" @click="topMode = 'feed'; topCollapsed = false">
                Живой поток ИИ <span class="mono">{{ globalFeed.length }}</span>
              </button>
            </div>
            <label v-if="topMode === 'graph' && !topCollapsed && stats.edges > 0" class="nchk">
              <input v-model="graphOnlyLinked" type="checkbox" />
              <span>только со связями</span>
            </label>
          </div>
          <div class="nhub__right">
            <div v-if="topMode === 'graph' && !topCollapsed" class="nlegend">
              <span><i style="background:#a78bfa" /> стройка</span>
              <span><i style="background:#38bdf8" /> добыча</span>
              <span><i style="background:#f59e0b" /> крафт / кирка</span>
              <span><i style="background:#f87171" /> бой</span>
              <span><i style="background:#22d3ee" /> прогулка</span>
            </div>
            <button type="button" class="nbtn nbtn--ghost" @click="topCollapsed = !topCollapsed">
              {{ topCollapsed ? 'Развернуть' : 'Свернуть' }}
            </button>
          </div>
        </div>

        <template v-if="!topCollapsed">
          <div v-if="topMode === 'graph'" class="ngraph-wrap">
            <div v-if="!bots.length" class="nempty nempty--small">
              Пул ботов пуст — запустите ботов на странице «Нагрузочные боты».
            </div>
            <template v-else>
              <svg :viewBox="`0 0 ${graph.W} ${graph.H}`" class="ngraph" preserveAspectRatio="xMidYMid meet">
                <defs>
                  <radialGradient id="neuroGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.16" />
                    <stop offset="65%" stop-color="#38bdf8" stop-opacity="0.05" />
                    <stop offset="100%" stop-color="#090b14" stop-opacity="0" />
                  </radialGradient>
                  <filter id="nodeShadow" x="-50%" y="-50%" width="200%" height="200%">
                    <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity="0.55" />
                  </filter>
                </defs>

                <!-- Subtle orbital grid -->
                <ellipse :cx="graph.cx" :cy="graph.cy" rx="430" ry="168" fill="url(#neuroGlow)" stroke="rgba(148,163,184,0.08)" stroke-dasharray="4 8" />
                <ellipse :cx="graph.cx" :cy="graph.cy" rx="225" ry="96" fill="none" stroke="rgba(148,163,184,0.06)" stroke-dasharray="3 10" />

                <!-- Edges -->
                <g class="nedges">
                  <g v-for="e in graph.edges" :key="e.key" :class="{ 'is-active': edgeTouchesFocus(e) }">
                    <path
                      :d="`M ${e.a.x} ${e.a.y} Q ${e.cx} ${e.cy} ${e.b.x} ${e.b.y}`"
                      fill="none"
                      :stroke="edgeTouchesFocus(e) ? '#c4b5fd' : '#7c3aed'"
                      :stroke-opacity="edgeTouchesFocus(e) ? 0.92 : 0.22"
                      :stroke-width="edgeTouchesFocus(e) ? Math.min(4, 1.8 + e.count * 0.45) : Math.min(3, 1.1 + e.count * 0.35)"
                      stroke-linecap="round"
                      class="nedge-path"
                      @click="selectNick(e.aNick)"
                    />
                    <path
                      v-if="edgeTouchesFocus(e)"
                      :d="`M ${e.a.x} ${e.a.y} Q ${e.cx} ${e.cy} ${e.b.x} ${e.b.y}`"
                      fill="none"
                      stroke="#ffffff"
                      stroke-opacity="0.7"
                      stroke-width="1.6"
                      stroke-dasharray="5 18"
                      stroke-linecap="round"
                      class="nedge-flow"
                    />
                    <g v-if="e.count > 0" :transform="`translate(${e.labelX} ${e.labelY})`">
                      <rect
                        x="-11"
                        y="-8"
                        width="22"
                        height="16"
                        rx="8"
                        :fill="edgeTouchesFocus(e) ? '#6d28d9' : '#14182a'"
                        :stroke="edgeTouchesFocus(e) ? '#ddd6fe' : 'rgba(139,92,246,0.35)'"
                        stroke-width="1"
                      />
                      <text y="3.5" text-anchor="middle" class="nedge-label">{{ e.count }}</text>
                    </g>
                  </g>
                </g>

                <!-- Nodes -->
                <g
                  v-for="node in graph.nodes"
                  :key="node.bot.nick"
                  class="nnode"
                  :class="{
                    'is-selected': selectedBot && selectedBot.nick === node.bot.nick,
                    'is-dim': hoveredNick && !nodeConnectedToFocus(node),
                  }"
                  @mouseenter="hoveredNick = node.bot.nick"
                  @mouseleave="hoveredNick = ''"
                  @click="selectNick(node.bot.nick)"
                >
                  <circle
                    v-if="selectedBot && selectedBot.nick === node.bot.nick"
                    :cx="node.x"
                    :cy="node.y"
                    r="23"
                    fill="none"
                    :stroke="nodeColor(node.bot)"
                    stroke-opacity="0.55"
                    stroke-width="2"
                    class="npulse"
                  />
                  <circle
                    :cx="node.x"
                    :cy="node.y"
                    :r="selectedBot && selectedBot.nick === node.bot.nick ? 16 : 13"
                    :fill="nodeColor(node.bot)"
                    :fill-opacity="node.bot.status === 'online' ? 0.94 : 0.35"
                    :stroke="selectedBot && selectedBot.nick === node.bot.nick ? '#ffffff' : 'rgba(9,11,18,0.95)'"
                    :stroke-width="selectedBot && selectedBot.nick === node.bot.nick ? 2.5 : 2"
                    filter="url(#nodeShadow)"
                  />
                  <text :x="node.x" :y="node.y + 1" text-anchor="middle" class="nnode-initials">
                    {{ initials(node.bot.nick) }}
                  </text>
                  <circle
                    v-if="node.bot.mining_hint"
                    :cx="node.x + 11"
                    :cy="node.y - 11"
                    r="5"
                    fill="#fbbf24"
                    stroke="#090b14"
                    stroke-width="1.5"
                  />
                  <text :x="node.x" :y="node.y + 28" text-anchor="middle" class="nnode-label">
                    {{ String(node.bot.nick).slice(0, 12) }}
                  </text>
                </g>
              </svg>

              <!-- Floating Hover Preview Card -->
              <div v-if="hoveredNode" class="ngraph-tip">
                <div class="ngraph-tip__top">
                  <b class="mono">{{ hoveredNode.bot.nick }}</b>
                  <span class="nact-pill" :style="{ color: actInfo(hoveredNode.bot.activity_state).color, background: actInfo(hoveredNode.bot.activity_state).bg }">
                    {{ actInfo(hoveredNode.bot.activity_state).icon }} {{ actInfo(hoveredNode.bot.activity_state).label }}
                  </span>
                </div>
                <div class="ngraph-tip__meta mono">
                  <span>♥ {{ fmtHp(hoveredNode.bot.hp) }}/20</span>
                  <span>🍗 {{ hoveredNode.bot.food ?? 20 }}/20</span>
                  <span>в руке: {{ hoveredNode.bot.held_tool || 'рука' }}</span>
                </div>
                <div v-if="hoveredNode.bot.project_status" class="ngraph-tip__line">
                  🏗 {{ hoveredNode.bot.project_status }}
                </div>
                <div v-else-if="hoveredNode.bot.memory?.goal" class="ngraph-tip__line">
                  🎯 {{ hoveredNode.bot.memory.goal }}
                </div>
              </div>
            </template>
          </div>

          <!-- Global Live AI Feed -->
          <div v-else class="nfeed">
            <div v-if="!globalFeed.length" class="nempty nempty--small">
              Пока нет активных решений ИИ в журнале.
            </div>
            <button
              v-for="(item, idx) in globalFeed"
              :key="`${item.nick}-${item.ts}-${idx}`"
              type="button"
              class="nfeed__card"
              :class="{ 'is-selected': selectedBot && selectedBot.nick === item.nick }"
              @click="selectNick(item.nick)"
            >
              <div class="nfeed__top">
                <span class="nava nava--xs" :style="{ borderColor: item.botColor, color: item.botColor }">{{ initials(item.nick) }}</span>
                <b class="mono">{{ item.nick }}</b>
                <span class="ntrigger" :class="triggerInfo(item.trigger).cls">{{ triggerInfo(item.trigger).label }}</span>
                <span class="mono nfeed__ts">{{ item.ts }}</span>
              </div>
              <div v-if="item.chat" class="nfeed__chat">«{{ item.chat }}»</div>
              <div v-if="item.tools?.length" class="nfeed__tools">
                <span v-for="(t, ti) in item.tools.slice(0, 3)" :key="ti" class="btool mono">{{ t }}</span>
              </div>
            </button>
          </div>
        </template>
      </section>

      <!-- Main 2-Column Inspector -->
      <div class="nworkspace">
        <!-- Left Bot Directory -->
        <aside class="npanel nlist">
          <div class="npanel__head">
            <h2>Боты <span class="ncount mono">{{ filteredBots.length }}</span></h2>
          </div>
          <div class="nsearch">
            <svg class="nsearch__icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="9" r="6" /><path d="m13.5 13.5 3.5 3.5" stroke-linecap="round" /></svg>
            <input v-model="search" class="ninp" placeholder="Ник, цель, проект, предмет…" />
          </div>
          <div class="nfilters">
            <button type="button" class="nfchip" :class="{ 'is-on': filterMode === 'all' }" @click="filterMode = 'all'">Все</button>
            <button type="button" class="nfchip" :class="{ 'is-on': filterMode === 'online' }" @click="filterMode = 'online'">Онлайн</button>
            <button type="button" class="nfchip" :class="{ 'is-on': filterMode === 'project' }" @click="filterMode = 'project'">Проекты</button>
            <button type="button" class="nfchip" :class="{ 'is-on': filterMode === 'hint' }" @click="filterMode = 'hint'">! Кирка</button>
            <button type="button" class="nfchip" :class="{ 'is-on': filterMode === 'ai' }" @click="filterMode = 'ai'">С ИИ</button>
          </div>

          <div v-if="!filteredBots.length" class="nempty nempty--small">Никого не найдено.</div>
          <div v-else class="nlist__items">
            <button
              v-for="b in filteredBots"
              :key="b.nick"
              type="button"
              class="nbot-row"
              :class="{ 'is-selected': selectedBot && selectedBot.nick === b.nick }"
              @click="selectNick(b.nick)"
            >
              <span class="nava" :style="{ borderColor: nodeColor(b), color: nodeColor(b) }">
                {{ initials(b.nick) }}
                <i class="nava__dot" :class="{ 'is-on': b.status === 'online' }" />
              </span>
              <span class="nbot-main">
                <span class="nbot-top">
                  <b class="mono">{{ b.nick }}</b>
                  <span class="nact-mini" :style="{ color: actInfo(b.activity_state).color }">
                    {{ actInfo(b.activity_state).icon }} {{ actInfo(b.activity_state).label }}
                  </span>
                </span>
                <span class="nbot-goal">
                  {{ b.project_status || b.memory?.goal || 'исследует остров…' }}
                </span>
                <span class="nplan-mini"><i :style="{ width: `${planProgress(b).pct}%` }" /></span>
                <span class="nbot-meta mono">
                  <span>♥{{ Math.round(fmtHp(b.hp)) }}</span>
                  <span>· план {{ planProgress(b).done }}/{{ planProgress(b).total }}</span>
                  <span v-if="b.decisions?.length">· ИИ {{ b.decisions.length }}</span>
                  <span v-if="b.mining_hint" class="nwarn-inline">· ! кирка</span>
                </span>
              </span>
            </button>
          </div>
        </aside>

        <!-- Right Selected Bot Deep Inspector -->
        <section v-if="selectedBot" class="ndetail">
          <!-- Profile Header Card -->
          <div class="npanel nprofile">
            <div class="nprofile__top">
              <span
                class="nava nava--lg"
                :style="{
                  borderColor: nodeColor(selectedBot),
                  color: nodeColor(selectedBot),
                  boxShadow: `0 0 24px ${nodeColor(selectedBot)}30`,
                }"
              >
                {{ initials(selectedBot.nick) }}
              </span>

              <div class="nprofile__info">
                <div class="nprofile__title">
                  <h2 class="mono">{{ selectedBot.nick }}</h2>
                  <span
                    class="nact-pill"
                    :style="{ color: actInfo(selectedBot.activity_state).color, background: actInfo(selectedBot.activity_state).bg }"
                  >
                    {{ actInfo(selectedBot.activity_state).icon }} {{ actInfo(selectedBot.activity_state).label }}
                  </span>
                  <span v-if="selectedBot.mining_hint" class="nwarn-chip">нужен инструмент</span>
                  <span class="nstate-dot" :class="{ 'is-online': selectedBot.status === 'online' }">
                    {{ selectedBot.status === 'online' ? 'онлайн' : selectedBot.status }}
                  </span>
                </div>

                <!-- Vitals & Quick Telemetry -->
                <div class="nvitals">
                  <div class="nvital">
                    <span class="nvital__lbl">HP</span>
                    <div class="nvital__bar"><i class="is-hp" :style="{ width: `${hpPct(selectedBot.hp)}%` }" /></div>
                    <span class="mono nvital__val">{{ fmtHp(selectedBot.hp) }}</span>
                  </div>
                  <div class="nvital">
                    <span class="nvital__lbl">Еда</span>
                    <div class="nvital__bar"><i class="is-food" :style="{ width: `${foodPct(selectedBot.food)}%` }" /></div>
                    <span class="mono nvital__val">{{ selectedBot.food ?? 20 }}</span>
                  </div>
                  <span class="btag mono">рука: <b>{{ selectedBot.held_tool || 'рука' }}</b></span>
                  <span class="btag mono">блок: <b>{{ selectedBot.block_under_feet || '—' }}</b></span>
                  <span class="btag mono">XYZ {{ Math.round(selectedBot.x) }}, {{ Math.round(selectedBot.y) }}, {{ Math.round(selectedBot.z) }}</span>
                </div>
              </div>

              <!-- Plan Ring -->
              <div class="nring" :style="{ '--pct': planProgress(selectedBot).pct }">
                <div class="nring__inner">
                  <b class="mono">{{ planProgress(selectedBot).pct }}%</b>
                  <span>план</span>
                </div>
              </div>
            </div>

            <!-- Active Project & Goal Banners -->
            <div class="nprofile__banners">
              <div v-if="selectedProject" class="nproject-box">
                <div class="nproject-box__head">
                  <span class="nkpi__lbl">Активный проект</span>
                  <b v-if="selectedProject.pct !== null" class="mono nproject-box__pct">{{ selectedProject.pct }}%</b>
                </div>
                <div class="nproject-box__txt">{{ selectedProject.text }}</div>
                <div v-if="selectedProject.pct !== null" class="nplan-progress">
                  <i :style="{ width: `${selectedProject.pct}%` }" />
                </div>
              </div>

              <div class="ngoal-box">
                <span class="nkpi__lbl">Текущая цель ИИ</span>
                <b>{{ selectedBot.memory?.goal || 'ИИ оценивает обстановку и формирует цель…' }}</b>
              </div>
            </div>

            <div v-if="selectedBot.mining_hint" class="nwarning">
              <span class="nwarning__icon">!</span>
              <div><b>Требуется инструмент.</b> {{ selectedBot.mining_hint }}</div>
            </div>
          </div>

          <!-- Detail Tabs -->
          <div class="nseg nseg--tabs">
            <button type="button" :class="{ 'is-on': detailTab === 'overview' }" @click="detailTab = 'overview'">
              Обзор и план
            </button>
            <button type="button" :class="{ 'is-on': detailTab === 'decisions' }" @click="detailTab = 'decisions'">
              Журнал ИИ <span class="mono">{{ decisionsOf(selectedBot).length }}</span>
            </button>
            <button type="button" :class="{ 'is-on': detailTab === 'partners' }" @click="detailTab = 'partners'">
              Связи и окружение <span class="mono">{{ selectedPartners.length + selectedNearby.length }}</span>
            </button>
          </div>

          <!-- TAB 1: OVERVIEW -->
          <template v-if="detailTab === 'overview'">
            <div class="ncols">
              <!-- Craft & Progression Plan -->
              <div class="ncard">
                <div class="ncard__head">
                  <h3>Цепочка развития и крафтов</h3>
                  <span class="mono nkhelp">{{ planProgress(selectedBot).done }} / {{ planProgress(selectedBot).total }}</span>
                </div>
                <div class="nplan-progress">
                  <i :style="{ width: `${planProgress(selectedBot).pct}%` }" />
                </div>
                <div class="nplan">
                  <div
                    v-for="(step, idx) in selectedPlan"
                    :key="`${selectedBot.nick}-${idx}`"
                    class="nplan-step"
                    :class="{
                      'is-done': isDone(selectedBot, step),
                      'is-next': idx === nextStepIndex(selectedBot),
                    }"
                  >
                    <span class="nplan-marker">
                      <template v-if="isDone(selectedBot, step)">✓</template>
                      <template v-else>{{ idx + 1 }}</template>
                    </span>
                    <span class="nplan-text">
                      {{ step }}
                      <small v-if="idx === nextStepIndex(selectedBot)" class="nplan-next">в работе</small>
                    </span>
                  </div>
                </div>

                <div class="nstat-grid mono">
                  <div class="nstat-pill"><span>выкопано</span><b>{{ selectedBot.memory?.last_blocks ?? selectedBot.blocks_mined ?? 0 }}</b></div>
                  <div class="nstat-pill"><span>поставлено</span><b>{{ selectedBot.blocks_placed ?? 0 }}</b></div>
                  <div class="nstat-pill"><span>баланс</span><b>{{ fmtNum(selectedBot.memory?.last_balance ?? 0) }}</b></div>
                  <div class="nstat-pill"><span>решений ИИ</span><b>{{ selectedBot.decisions.length }}</b></div>
                </div>

                <div v-if="selectedBot.memory?.notes?.length" class="nmem">
                  <span class="nkpi__lbl">Долгосрочная память</span>
                  <div class="nchips">
                    <span v-for="(n, i) in selectedBot.memory.notes" :key="i" class="bmem">{{ n }}</span>
                  </div>
                </div>
              </div>

              <!-- World Perception & Inventory -->
              <div class="ncard">
                <div class="ncard__head">
                  <h3>Инвентарь и восприятие мира</h3>
                  <button
                    v-if="selectedInventory.length > 12"
                    type="button"
                    class="nlink-btn"
                    @click="showFullInv = !showFullInv"
                  >
                    {{ showFullInv ? 'Свернуть' : `Все (${selectedInventory.length})` }}
                  </button>
                </div>

                <div class="nkv">
                  <div class="nkv__row">
                    <span class="nkpi__lbl">Инвентарь ({{ selectedInventory.length }} поз.)</span>
                    <div v-if="selectedInventory.length" class="ninv-grid">
                      <span
                        v-for="(item, i) in (showFullInv ? selectedInventory : selectedInventory.slice(0, 12))"
                        :key="i"
                        class="ninv-slot"
                      >
                        <span class="ninv-slot__name">{{ item.name }}</span>
                        <b v-if="item.count > 1" class="mono ninv-slot__cnt">×{{ item.count }}</b>
                      </span>
                    </div>
                    <p v-else class="nmuted">пусто</p>
                  </div>

                  <div class="nkv__row">
                    <span class="nkpi__lbl">Рядом ({{ selectedNearby.length }})</span>
                    <div v-if="selectedNearby.length" class="nchips">
                      <span v-for="(n, i) in selectedNearby" :key="i" class="bpick" :class="`is-${n.kind}`">
                        <b class="bpick__badge">{{ n.badge }}</b> {{ n.text }}
                      </span>
                    </div>
                    <p v-else class="nmuted">никого рядом</p>
                  </div>

                  <div v-if="worldParts(selectedBot).length" class="nkv__row">
                    <span class="nkpi__lbl">Окружение острова</span>
                    <div class="nchips">
                      <span v-for="(w, i) in worldParts(selectedBot)" :key="i" class="bpick">{{ w }}</span>
                    </div>
                  </div>

                  <div v-if="selectedBot.scoreboard || selectedBot.action_bar" class="nkv__row">
                    <span class="nkpi__lbl">Action bar / Скорборд</span>
                    <p class="nkv__box">
                      <span v-if="selectedBot.action_bar">{{ selectedBot.action_bar }}</span>
                      <span v-if="selectedBot.scoreboard" class="nmuted">{{ selectedBot.action_bar ? ' · ' : '' }}{{ selectedBot.scoreboard }}</span>
                    </p>
                  </div>

                  <div v-if="selectedBot.menu_title" class="nkv__row">
                    <span class="nkpi__lbl">Открыто меню</span>
                    <p class="nkv__box"><b>{{ selectedBot.menu_title }}</b> — {{ selectedBot.menu_items || 'пусто' }}</p>
                  </div>

                  <div class="nkv__row">
                    <span class="nkpi__lbl">Последнее действие</span>
                    <p class="nkv__box">
                      <b v-if="selectedBot.last_action" class="mono" style="color:#c4b5fd">{{ selectedBot.last_action }}</b>
                      {{ selectedBot.last_action_result || '—' }}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- TAB 2: AI DECISIONS TIMELINE -->
          <template v-else-if="detailTab === 'decisions'">
            <div class="npanel ndecisions">
              <div class="ndecisions__toolbar">
                <div class="nfilters">
                  <button type="button" class="nfchip" :class="{ 'is-on': triggerFilter === 'all' }" @click="triggerFilter = 'all'">
                    Все <span class="mono">{{ decisionsOf(selectedBot).length }}</span>
                  </button>
                  <button
                    v-for="(meta, key) in triggerMeta"
                    :key="key"
                    v-show="triggerCounts[key] || triggerFilter === key"
                    type="button"
                    class="nfchip"
                    :class="{ 'is-on': triggerFilter === key }"
                    @click="triggerFilter = key"
                  >
                    {{ meta.label }}
                    <span class="mono">{{ triggerCounts[key] || 0 }}</span>
                  </button>
                </div>
                <label class="nchk">
                  <input v-model="hideNoop" type="checkbox" />
                  <span>скрыть noop</span>
                </label>
              </div>

              <div v-if="!selectedDecisions.length" class="nempty nempty--small">
                Решений по этому фильтру пока нет.
              </div>
              <div v-else class="ntimeline">
                <article
                  v-for="(d, idx) in selectedDecisions"
                  :key="`${d.ts}-${idx}`"
                  class="ndecision"
                  :class="`is-${d.trigger || 'default'}`"
                >
                  <div class="ndecision__rail"><span class="ndecision__dot" /></div>
                  <div class="ndecision__body">
                    <div class="ndecision__top">
                      <span class="mono ndecision__ts">{{ d.ts }}</span>
                      <span class="ntrigger" :class="triggerInfo(d.trigger).cls">{{ triggerInfo(d.trigger).label }}</span>
                      <span class="nresult" :class="`is-${(d.result || 'noop').replace('+', '-')}`">{{ d.result }}</span>
                      <span class="mono nkhelp ndecision__model">{{ d.model }} · {{ fmtNum(d.tokens) }} tok</span>
                    </div>

                    <div v-if="d.goal" class="ndecision__goal">🎯 {{ d.goal }}</div>

                    <div v-if="d.chat" class="ndecision__chat">«{{ d.chat }}»</div>

                    <div v-if="d.tools?.length" class="ndecision__tools">
                      <span v-for="(t, ti) in d.tools" :key="ti" class="btool mono">{{ t }}</span>
                    </div>

                    <div v-if="d.prompt_brief" class="ndecision__prompt">
                      <button type="button" class="nprompt-toggle" @click="togglePrompt(idx)">
                        {{ expandedPrompts.has(idx) ? '▾ Скрыть контекст' : '▸ Контекст, который увидел DeepSeek' }}
                      </button>
                      <p v-if="expandedPrompts.has(idx)">{{ d.prompt_brief }}</p>
                    </div>

                    <div v-if="d.targets?.length" class="ndecision__targets">
                      <span class="nkpi__lbl">Связи:</span>
                      <button
                        v-for="t in d.targets"
                        :key="t"
                        type="button"
                        class="ntarget mono"
                        @click="selectNick(t)"
                      >
                        @{{ t }}
                      </button>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </template>

          <!-- TAB 3: PARTNERS & NEARBY -->
          <template v-else>
            <div class="ncols">
              <div class="ncard">
                <div class="ncard__head">
                  <h3>С кем взаимодействовал {{ selectedBot.nick }}</h3>
                  <span class="nkhelp">{{ selectedPartners.length }} партнёров</span>
                </div>
                <div v-if="!selectedPartners.length" class="nempty nempty--small">
                  Пока нет зафиксированных взаимодействий.
                </div>
                <div v-else class="npartners">
                  <button
                    v-for="p in selectedPartners"
                    :key="p.name"
                    type="button"
                    class="npartner"
                    @click="selectNick(p.name)"
                  >
                    <span class="nava nava--sm" style="border-color: #8b5cf6; color: #c4b5fd">{{ initials(p.name) }}</span>
                    <span class="npartner__main">
                      <b class="mono">{{ p.name }}</b>
                      <span class="nkhelp">
                        {{ [...p.triggers].map((t) => triggerInfo(t).label).join(', ') }}
                        {{ p.chats?.[0] ? ` · «${p.chats[0]}»` : '' }}
                      </span>
                    </span>
                    <span class="npartner__stat">
                      <b class="mono">{{ p.count }}</b>
                      <small class="mono">{{ p.lastTs }}</small>
                    </span>
                  </button>
                </div>
              </div>

              <div class="ncard">
                <div class="ncard__head">
                  <h3>Рядом с {{ selectedBot.nick }}</h3>
                  <span class="nkhelp">радиус 48 блоков</span>
                </div>
                <div v-if="!selectedNearby.length" class="nempty nempty--small">Никого и ничего рядом.</div>
                <div v-else class="nnearby">
                  <button
                    v-for="(n, i) in selectedNearby"
                    :key="i"
                    type="button"
                    class="nnearby-item"
                    :class="[`is-${n.kind}`, { 'is-clickable': n.kind === 'bot' }]"
                    :disabled="n.kind !== 'bot'"
                    @click="n.kind === 'bot' && selectNick(n.text.split(' ')[0])"
                  >
                    <span class="nnearby-icon" :class="`is-${n.kind}`">{{ n.badge }}</span>
                    <span>{{ n.text }}</span>
                  </button>
                </div>
              </div>
            </div>
          </template>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.neuro-page {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-bottom: 2.5rem;
}
.mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }

/* HERO */
.nhero {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1.25rem 1.35rem;
  border-radius: 18px;
  background:
    radial-gradient(640px 220px at 0% 0%, rgba(139, 92, 246, 0.2), transparent 68%),
    radial-gradient(480px 180px at 100% 0%, rgba(56, 189, 248, 0.12), transparent 65%),
    rgba(15, 18, 30, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
}
.nhero__crumbs {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-bottom: 0.45rem;
}
.nback {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: #c4b5fd;
  text-decoration: none;
  font-size: 0.78rem;
  font-weight: 700;
  transition: color 0.15s;
}
.nback svg { width: 15px; height: 15px; }
.nback:hover { color: #ede9fe; }
.nsep { color: rgba(148, 163, 184, 0.35); font-size: 0.78rem; }
.nchip {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.15rem 0.5rem;
  border-radius: 6px;
  background: rgba(139, 92, 246, 0.16);
  border: 1px solid rgba(139, 92, 246, 0.32);
  color: #ddd6fe;
}
.nlive {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #6ee7b7;
  padding: 0.14rem 0.48rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.1);
  border: 1px solid rgba(52, 211, 153, 0.24);
}
.nlive i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.85);
  animation: neuro-pulse 1.8s infinite;
}
.nlive.is-paused { color: #94a3b8; background: rgba(148, 163, 184, 0.1); border-color: rgba(148, 163, 184, 0.2); }
.nlive.is-paused i { background: #64748b; box-shadow: none; animation: none; }
.ntime { font-size: 0.68rem; color: #64748b; }
@keyframes neuro-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
.nhero h1 {
  margin: 0 0 0.25rem;
  font-size: 1.5rem;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: #f8fafc;
}
.nhero__sub {
  margin: 0;
  font-size: 0.82rem;
  color: #94a3b8;
  max-width: 720px;
  line-height: 1.45;
}
.nhero__acts { display: flex; align-items: center; gap: 0.7rem; flex-wrap: wrap; }

.nswitch {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.76rem;
  color: #cbd5e1;
  cursor: pointer;
  user-select: none;
}
.nswitch input { display: none; }
.nswitch__track {
  width: 34px;
  height: 19px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.22);
  position: relative;
  transition: background 0.2s;
}
.nswitch__track i {
  position: absolute;
  top: 2.5px;
  left: 2.5px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}
.nswitch input:checked + .nswitch__track { background: #7c3aed; }
.nswitch input:checked + .nswitch__track i { transform: translateX(15px); }

.nbtn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.9rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: #f8fafc;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, transform 0.15s;
}
.nbtn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.09); }
.nbtn:disabled { opacity: 0.55; cursor: not-allowed; }
.nbtn--primary {
  background: linear-gradient(135deg, #8b5cf6, #6d28d9);
  border-color: rgba(196, 181, 253, 0.42);
  box-shadow: 0 6px 20px rgba(109, 40, 217, 0.32);
}
.nbtn--primary:hover:not(:disabled) { filter: brightness(1.08); }
.nbtn--ghost { padding: 0.34rem 0.65rem; font-size: 0.72rem; color: #94a3b8; }
.nbtn__icon { display: inline-block; font-size: 0.95rem; }
.nbtn__icon.is-spin { animation: spin 0.85s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.nalert {
  padding: 0.75rem 1rem;
  border-radius: 12px;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(248, 113, 113, 0.35);
  color: #fecaca;
  font-size: 0.84rem;
}

/* KPI */
.nkpi {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}
.nkpi__card {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.9rem 1rem;
  border-radius: 15px;
  background: rgba(15, 18, 30, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.07);
  text-align: left;
  transition: border-color 0.2s, background 0.2s, transform 0.2s;
}
.nkpi__card--btn { cursor: pointer; }
.nkpi__card--btn:hover { border-color: rgba(167, 139, 250, 0.38); background: rgba(22, 26, 44, 0.92); transform: translateY(-1px); }
.nkpi__card.is-warn { border-color: rgba(245, 158, 11, 0.32); background: rgba(245, 158, 11, 0.06); }
.nkpi__icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.nkpi__icon svg { width: 20px; height: 20px; }
.nkpi__icon--violet { background: rgba(139, 92, 246, 0.14); border: 1px solid rgba(139, 92, 246, 0.26); color: #c4b5fd; }
.nkpi__icon--sky { background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.24); color: #7dd3fc; }
.nkpi__icon--emerald { background: rgba(52, 211, 153, 0.12); border: 1px solid rgba(52, 211, 153, 0.24); color: #6ee7b7; }
.nkpi__icon--amber { background: rgba(245, 158, 11, 0.14); border: 1px solid rgba(245, 158, 11, 0.3); color: #fcd34d; }
.nkpi__body { display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; }
.nkpi__lbl {
  font-size: 0.64rem;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: #64748b;
  font-weight: 700;
}
.nkpi__val { font-size: 1.2rem; font-weight: 800; color: #f8fafc; line-height: 1.2; }
.nkpi__val small { font-size: 0.74rem; color: #64748b; font-weight: 600; }
.nkhelp { font-size: 0.72rem; color: #94a3b8; line-height: 1.35; }

/* PANELS & SEGMENTED CONTROLS */
.npanel {
  padding: 1rem;
  border-radius: 16px;
  background: rgba(15, 18, 30, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.07);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  min-width: 0;
}
.npanel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.npanel__head h2 { margin: 0; font-size: 0.96rem; font-weight: 800; display: flex; align-items: center; gap: 0.45rem; color: #f1f5f9; }
.ncount {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.12rem 0.45rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  color: #94a3b8;
}

.nseg {
  display: inline-flex;
  padding: 3px;
  border-radius: 11px;
  background: rgba(7, 9, 16, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.07);
  gap: 2px;
}
.nseg button {
  padding: 0.38rem 0.75rem;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  transition: background 0.16s, color 0.16s;
}
.nseg button:hover { color: #e2e8f0; }
.nseg button.is-on {
  background: rgba(139, 92, 246, 0.22);
  color: #f5f3ff;
  box-shadow: inset 0 0 0 1px rgba(167, 139, 250, 0.38);
}
.nseg button span {
  font-size: 0.64rem;
  padding: 0.05rem 0.34rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.09);
}
.nseg--tabs { align-self: flex-start; }

.nhub__left, .nhub__right { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.nlegend { display: flex; gap: 0.75rem; flex-wrap: wrap; font-size: 0.71rem; color: #94a3b8; }
.nlegend span { display: inline-flex; align-items: center; gap: 0.3rem; }
.nlegend i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }

/* GRAPH */
.ngraph-wrap {
  position: relative;
  border-radius: 14px;
  background:
    radial-gradient(circle at 50% 50%, rgba(124, 58, 237, 0.1), transparent 62%),
    rgba(7, 9, 16, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.06);
  overflow: hidden;
}
.ngraph { width: 100%; height: auto; display: block; max-height: 430px; }
.nedge-path { transition: stroke-opacity 0.2s, stroke-width 0.2s; cursor: pointer; }
.nedge-path:hover { stroke-opacity: 1 !important; }
.nedges .is-active .nedge-path { filter: drop-shadow(0 0 6px rgba(196, 181, 253, 0.65)); }
.nedge-flow { pointer-events: none; animation: edge-flow 1.4s linear infinite; }
@keyframes edge-flow {
  from { stroke-dashoffset: 23; }
  to { stroke-dashoffset: 0; }
}
.nedge-label {
  fill: #ede9fe;
  font-size: 9px;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-weight: 700;
  pointer-events: none;
}
.nnode { cursor: pointer; transition: opacity 0.2s; }
.nnode.is-dim { opacity: 0.24; }
.nnode circle { transition: r 0.16s, opacity 0.16s, stroke 0.16s; }
.nnode-initials {
  fill: #090c16;
  font-size: 9.5px;
  font-weight: 900;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  pointer-events: none;
  dominant-baseline: middle;
}
.nnode-label {
  fill: #94a3b8;
  font-size: 9.5px;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-weight: 600;
  pointer-events: none;
}
.nnode.is-selected .nnode-label,
.nnode:hover .nnode-label { fill: #f8fafc; font-weight: 800; }
.npulse { animation: ring-pulse 2.2s ease-in-out infinite; transform-origin: center; transform-box: fill-box; }
@keyframes ring-pulse {
  0%, 100% { opacity: 0.6; transform: scale(1); }
  50% { opacity: 0.12; transform: scale(1.16); }
}

.ngraph-tip {
  position: absolute;
  top: 0.85rem;
  right: 0.85rem;
  width: 265px;
  padding: 0.7rem 0.8rem;
  border-radius: 12px;
  background: rgba(13, 17, 29, 0.94);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(167, 139, 250, 0.3);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  pointer-events: none;
}
.ngraph-tip__top { display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; }
.ngraph-tip__top b { font-size: 0.84rem; color: #f8fafc; }
.ngraph-tip__meta { display: flex; flex-wrap: wrap; gap: 0.45rem; font-size: 0.68rem; color: #94a3b8; }
.ngraph-tip__line { font-size: 0.72rem; color: #cbd5e1; line-height: 1.35; }

/* GLOBAL FEED */
.nfeed {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
  max-height: 390px;
  overflow-y: auto;
  padding-right: 0.2rem;
}
.nfeed__card {
  text-align: left;
  padding: 0.65rem 0.75rem;
  border-radius: 12px;
  background: rgba(9, 11, 19, 0.68);
  border: 1px solid rgba(255, 255, 255, 0.06);
  color: #e2e8f0;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.38rem;
  transition: border-color 0.15s, background 0.15s;
}
.nfeed__card:hover { background: rgba(255, 255, 255, 0.045); border-color: rgba(167, 139, 250, 0.3); }
.nfeed__card.is-selected { border-color: rgba(139, 92, 246, 0.55); background: rgba(139, 92, 246, 0.1); }
.nfeed__top { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.nfeed__top b { font-size: 0.76rem; }
.nfeed__ts { margin-left: auto; font-size: 0.64rem; color: #64748b; }
.nfeed__chat { font-size: 0.74rem; color: #f1f5f9; line-height: 1.35; }
.nfeed__tools { display: flex; flex-wrap: wrap; gap: 0.25rem; }

/* WORKSPACE */
.nworkspace {
  display: grid;
  grid-template-columns: 315px minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}
.nlist { max-height: 80vh; }
.nsearch { position: relative; }
.nsearch__icon {
  position: absolute;
  left: 0.68rem;
  top: 50%;
  transform: translateY(-50%);
  width: 15px;
  height: 15px;
  color: #64748b;
  pointer-events: none;
}
.ninp {
  width: 100%;
  padding: 0.48rem 0.7rem 0.48rem 2rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(7, 9, 16, 0.82);
  color: #f8fafc;
  font-size: 0.8rem;
}
.ninp:focus { outline: none; border-color: rgba(167, 139, 250, 0.55); box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.12); }
.nfilters { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.nfchip {
  padding: 0.22rem 0.55rem;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  color: #94a3b8;
  font-size: 0.69rem;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.nfchip:hover { background: rgba(255, 255, 255, 0.07); color: #e2e8f0; }
.nfchip.is-on {
  background: rgba(139, 92, 246, 0.2);
  border-color: rgba(167, 139, 250, 0.48);
  color: #f5f3ff;
}
.nlist__items {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  overflow-y: auto;
  padding-right: 0.15rem;
}

.nava {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 1.5px solid rgba(148, 163, 184, 0.4);
  background: rgba(10, 14, 26, 0.9);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 800;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  flex-shrink: 0;
}
.nava__dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #475569;
  border: 1.5px solid #0f121e;
}
.nava__dot.is-on { background: #34d399; }
.nava--lg { width: 54px; height: 54px; font-size: 1.05rem; border-radius: 15px; }
.nava--sm { width: 32px; height: 32px; font-size: 0.66rem; border-radius: 9px; }
.nava--xs { width: 22px; height: 22px; font-size: 0.56rem; border-radius: 6px; }

.nbot-row {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  text-align: left;
  padding: 0.58rem 0.65rem;
  border-radius: 12px;
  border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.02);
  color: #e2e8f0;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.nbot-row:hover { background: rgba(255, 255, 255, 0.055); }
.nbot-row.is-selected {
  background: rgba(139, 92, 246, 0.14);
  border-color: rgba(167, 139, 250, 0.42);
}
.nbot-main { display: flex; flex-direction: column; gap: 0.2rem; min-width: 0; flex: 1; }
.nbot-top { display: flex; justify-content: space-between; gap: 0.35rem; align-items: center; }
.nbot-top b { font-size: 0.82rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #f8fafc; }
.nact-mini { font-size: 0.66rem; font-weight: 700; white-space: nowrap; }
.nbot-goal {
  font-size: 0.71rem;
  color: #94a3b8;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.35;
}
.nplan-mini {
  height: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
  display: block;
}
.nplan-mini i { display: block; height: 100%; background: linear-gradient(90deg, #8b5cf6, #34d399); }
.nbot-meta { display: flex; flex-wrap: wrap; gap: 0.25rem; font-size: 0.64rem; color: #64748b; }
.nwarn-inline { color: #fbbf24; font-weight: 700; }

/* DETAIL PROFILE */
.ndetail { display: flex; flex-direction: column; gap: 0.85rem; min-width: 0; }
.nprofile { gap: 0.85rem; }
.nprofile__top { display: flex; align-items: flex-start; gap: 0.9rem; }
.nprofile__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.55rem; }
.nprofile__title { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.nprofile__title h2 { margin: 0; font-size: 1.2rem; font-weight: 800; color: #f8fafc; }
.nact-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.7rem;
  font-weight: 700;
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
}
.nstate-dot {
  font-size: 0.68rem;
  font-weight: 700;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}
.nstate-dot::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.nstate-dot.is-online { color: #34d399; }
.nwarn-chip {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.38);
  color: #fcd34d;
}

.nvitals { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.nvital {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.5rem;
  border-radius: 8px;
  background: rgba(7, 9, 16, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.nvital__lbl { font-size: 0.64rem; color: #64748b; font-weight: 700; text-transform: uppercase; }
.nvital__bar { width: 46px; height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.nvital__bar i { display: block; height: 100%; border-radius: 999px; }
.nvital__bar i.is-hp { background: linear-gradient(90deg, #ef4444, #34d399); }
.nvital__bar i.is-food { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
.nvital__val { font-size: 0.68rem; color: #e2e8f0; font-weight: 700; }

.btag {
  font-size: 0.69rem;
  padding: 0.2rem 0.52rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.06);
  color: #94a3b8;
}
.btag b { color: #e2e8f0; font-weight: 700; }

.nring {
  --pct: 0;
  width: 62px;
  height: 62px;
  border-radius: 50%;
  background: conic-gradient(#8b5cf6 calc(var(--pct) * 1%), rgba(255, 255, 255, 0.07) 0);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.nring__inner {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  background: #0f121e;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1.1;
}
.nring__inner b { font-size: 0.78rem; color: #f5f3ff; }
.nring__inner span { font-size: 0.56rem; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }

.nprofile__banners { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.65rem; }
.nproject-box, .ngoal-box {
  padding: 0.65rem 0.8rem;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}
.nproject-box {
  background: rgba(56, 189, 248, 0.08);
  border: 1px solid rgba(56, 189, 248, 0.22);
}
.nproject-box__head { display: flex; justify-content: space-between; align-items: center; }
.nproject-box__pct { font-size: 0.74rem; color: #7dd3fc; }
.nproject-box__txt { font-size: 0.78rem; color: #e0f2fe; font-weight: 600; line-height: 1.35; }
.ngoal-box {
  background: rgba(139, 92, 246, 0.09);
  border: 1px solid rgba(139, 92, 246, 0.22);
}
.ngoal-box b { font-size: 0.78rem; color: #ede9fe; font-weight: 600; line-height: 1.38; }

.nwarning {
  display: flex;
  gap: 0.55rem;
  align-items: flex-start;
  padding: 0.65rem 0.8rem;
  border-radius: 11px;
  background: rgba(245, 158, 11, 0.11);
  border: 1px solid rgba(245, 158, 11, 0.34);
  color: #fde68a;
  font-size: 0.78rem;
  line-height: 1.4;
}
.nwarning__icon {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(245, 158, 11, 0.22);
  border: 1px solid rgba(245, 158, 11, 0.5);
  color: #fde68a;
  font-size: 0.74rem;
  font-weight: 900;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

/* CARDS & PLAN */
.ncols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.85rem; align-items: start; }
.ncard {
  padding: 0.95rem;
  border-radius: 15px;
  background: rgba(15, 18, 30, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.07);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  min-width: 0;
}
.ncard__head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.ncard__head h3 { margin: 0; font-size: 0.86rem; font-weight: 800; color: #f1f5f9; }
.nlink-btn {
  background: none;
  border: none;
  padding: 0;
  color: #a78bfa;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}
.nlink-btn:hover { color: #ddd6fe; text-decoration: underline; }

.nplan-progress {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
}
.nplan-progress i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #8b5cf6, #34d399);
  transition: width 0.35s ease;
}
.nplan { display: flex; flex-direction: column; gap: 0.5rem; }
.nplan-step {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  position: relative;
}
.nplan-step:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 0.72rem;
  top: 1.55rem;
  bottom: -0.45rem;
  width: 1px;
  background: rgba(148, 163, 184, 0.18);
}
.nplan-marker {
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: #0d111d;
  color: #94a3b8;
  font-size: 0.7rem;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  z-index: 1;
}
.nplan-step.is-done .nplan-marker {
  background: rgba(52, 211, 153, 0.16);
  border-color: rgba(52, 211, 153, 0.5);
  color: #6ee7b7;
}
.nplan-step.is-next .nplan-marker {
  border-color: #a78bfa;
  box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.18);
  background: rgba(139, 92, 246, 0.2);
  color: #f5f3ff;
}
.nplan-step.is-done .nplan-text { color: #64748b; text-decoration: line-through; }
.nplan-step.is-next .nplan-text { color: #f8fafc; font-weight: 700; }
.nplan-text { font-size: 0.77rem; color: #cbd5e1; line-height: 1.4; display: flex; flex-direction: column; gap: 0.12rem; }
.nplan-next {
  font-size: 0.58rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #c4b5fd;
  font-weight: 800;
}

.nstat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.4rem;
  padding-top: 0.5rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}
.nstat-pill {
  padding: 0.38rem 0.45rem;
  border-radius: 9px;
  background: rgba(7, 9, 16, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.05);
  display: flex;
  flex-direction: column;
  gap: 0.06rem;
}
.nstat-pill span { font-size: 0.58rem; color: #64748b; text-transform: uppercase; }
.nstat-pill b { font-size: 0.8rem; color: #e2e8f0; }

.nmem { display: flex; flex-direction: column; gap: 0.35rem; }
.bmem {
  font-size: 0.7rem;
  padding: 0.2rem 0.5rem;
  border-radius: 8px;
  background: rgba(139, 92, 246, 0.1);
  border: 1px solid rgba(139, 92, 246, 0.22);
  color: #ddd6fe;
}

/* INVENTORY & WORLD */
.nkv { display: flex; flex-direction: column; gap: 0.7rem; }
.nkv__row { display: flex; flex-direction: column; gap: 0.28rem; }
.nkv__row p { margin: 0; font-size: 0.76rem; color: #cbd5e1; line-height: 1.45; word-break: break-word; }
.nkv__box {
  padding: 0.45rem 0.6rem;
  border-radius: 9px;
  background: rgba(7, 9, 16, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.05);
}
.nmuted { color: #64748b !important; font-style: italic; }

.ninv-grid { display: flex; flex-wrap: wrap; gap: 0.32rem; }
.ninv-slot {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.22rem 0.5rem;
  border-radius: 8px;
  background: rgba(7, 9, 16, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.71rem;
  color: #e2e8f0;
}
.ninv-slot__cnt { font-size: 0.66rem; color: #a78bfa; }

.nchips { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.bpick {
  font-size: 0.7rem;
  padding: 0.18rem 0.48rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid rgba(255, 255, 255, 0.07);
  color: #cbd5e1;
}
.bpick.is-bot { border-color: rgba(139, 92, 246, 0.35); background: rgba(139, 92, 246, 0.12); color: #ede9fe; }
.bpick.is-player { border-color: rgba(52, 211, 153, 0.35); background: rgba(52, 211, 153, 0.1); color: #a7f3d0; }
.bpick__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 4px;
  font-size: 0.58rem;
  font-weight: 800;
  background: rgba(255, 255, 255, 0.1);
  margin-right: 0.15rem;
}

/* DECISIONS TIMELINE */
.ndecisions { gap: 0.75rem; }
.ndecisions__toolbar { display: flex; justify-content: space-between; align-items: center; gap: 0.65rem; flex-wrap: wrap; }
.nchk { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.72rem; color: #94a3b8; cursor: pointer; user-select: none; }
.ntimeline { display: flex; flex-direction: column; gap: 0.55rem; }
.ndecision {
  display: flex;
  gap: 0.6rem;
  padding: 0.7rem 0.8rem 0.7rem 0.2rem;
  border-radius: 13px;
  background: rgba(7, 9, 16, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.ndecision__rail { width: 22px; display: flex; justify-content: center; flex-shrink: 0; }
.ndecision__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  margin-top: 0.35rem;
  background: #64748b;
  box-shadow: 0 0 0 4px rgba(100, 116, 139, 0.14);
}
.ndecision.is-chat .ndecision__dot,
.ndecision.is-chat_bot .ndecision__dot { background: #34d399; box-shadow: 0 0 0 4px rgba(52, 211, 153, 0.14); }
.ndecision.is-proactive .ndecision__dot { background: #38bdf8; box-shadow: 0 0 0 4px rgba(56, 189, 248, 0.14); }
.ndecision.is-strategist .ndecision__dot { background: #a78bfa; box-shadow: 0 0 0 4px rgba(167, 139, 250, 0.14); }
.ndecision.is-reflection .ndecision__dot { background: #f59e0b; box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.14); }
.ndecision__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.42rem; }
.ndecision__top { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.ndecision__ts { font-size: 0.7rem; color: #94a3b8; }
.ntrigger {
  display: inline-flex;
  align-items: center;
  font-size: 0.66rem;
  font-weight: 700;
  padding: 0.12rem 0.48rem;
  border-radius: 6px;
  background: rgba(139, 92, 246, 0.16);
  color: #ddd6fe;
  border: 1px solid rgba(139, 92, 246, 0.28);
}
.ntrigger.is-chat, .ntrigger.is-chat_bot { background: rgba(52, 211, 153, 0.13); color: #a7f3d0; border-color: rgba(52, 211, 153, 0.3); }
.ntrigger.is-proactive { background: rgba(56, 189, 248, 0.13); color: #bae6fd; border-color: rgba(56, 189, 248, 0.3); }
.ntrigger.is-reflection { background: rgba(245, 158, 11, 0.13); color: #fde68a; border-color: rgba(245, 158, 11, 0.3); }
.nresult {
  font-size: 0.6rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 0.12rem 0.44rem;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.12);
  color: #94a3b8;
}
.nresult.is-action { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; }
.nresult.is-chat-action, .nresult.is-chat { background: rgba(52, 211, 153, 0.14); color: #6ee7b7; }
.ndecision__model { margin-left: auto; }
.ndecision__goal { font-size: 0.74rem; color: #c4b5fd; }
.ndecision__chat {
  font-size: 0.8rem;
  color: #f8fafc;
  padding: 0.42rem 0.65rem;
  border-radius: 9px;
  background: rgba(52, 211, 153, 0.09);
  border-left: 2.5px solid #34d399;
}
.ndecision__tools { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.btool {
  font-size: 0.68rem;
  padding: 0.16rem 0.46rem;
  border-radius: 6px;
  background: rgba(56, 189, 248, 0.1);
  border: 1px solid rgba(56, 189, 248, 0.24);
  color: #bae6fd;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.ndecision__prompt { display: flex; flex-direction: column; gap: 0.25rem; }
.nprompt-toggle {
  align-self: flex-start;
  background: none;
  border: none;
  padding: 0;
  color: #64748b;
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
}
.nprompt-toggle:hover { color: #c4b5fd; }
.ndecision__prompt p {
  margin: 0;
  padding: 0.45rem 0.6rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.72rem;
  color: #94a3b8;
  line-height: 1.45;
  word-break: break-word;
}
.ndecision__targets { display: flex; align-items: center; gap: 0.35rem; flex-wrap: wrap; }
.ntarget {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.14rem 0.48rem;
  border-radius: 999px;
  background: rgba(139, 92, 246, 0.16);
  border: 1px solid rgba(139, 92, 246, 0.38);
  color: #ede9fe;
  cursor: pointer;
}
.ntarget:hover { filter: brightness(1.18); }

/* PARTNERS & NEARBY */
.npartners { display: flex; flex-direction: column; gap: 0.45rem; }
.npartner {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0.65rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.02);
  color: #e2e8f0;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s, border-color 0.15s;
}
.npartner:hover { background: rgba(139, 92, 246, 0.1); border-color: rgba(167, 139, 250, 0.35); }
.npartner__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.12rem; }
.npartner__main b { font-size: 0.8rem; color: #f8fafc; }
.npartner__main .nkhelp { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.npartner__stat { display: flex; flex-direction: column; align-items: flex-end; gap: 0.06rem; }
.npartner__stat b { font-size: 0.84rem; color: #c4b5fd; }
.npartner__stat small { font-size: 0.6rem; color: #64748b; }

.nnearby { display: flex; flex-direction: column; gap: 0.35rem; }
.nnearby-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.46rem 0.6rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.025);
  color: #dbe4f0;
  font-size: 0.76rem;
  text-align: left;
}
.nnearby-item.is-bot { border-color: rgba(139, 92, 246, 0.28); background: rgba(139, 92, 246, 0.09); }
.nnearby-item.is-player { border-color: rgba(52, 211, 153, 0.28); background: rgba(52, 211, 153, 0.08); }
.nnearby-item.is-clickable { cursor: pointer; }
.nnearby-item.is-clickable:hover { filter: brightness(1.22); }
.nnearby-item:disabled { opacity: 1; cursor: default; }
.nnearby-icon {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.64rem;
  font-weight: 800;
  background: rgba(255, 255, 255, 0.07);
  flex-shrink: 0;
}
.nnearby-icon.is-bot { background: rgba(139, 92, 246, 0.22); color: #ede9fe; }
.nnearby-icon.is-player { background: rgba(52, 211, 153, 0.2); color: #a7f3d0; }

.nempty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 2.2rem 1rem;
  color: #94a3b8;
  font-size: 0.85rem;
}
.nempty--small { padding: 1.2rem 0.5rem; font-size: 0.78rem; text-align: center; }
.nspinner {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 2px solid rgba(148, 163, 184, 0.25);
  border-top-color: #a78bfa;
  animation: spin 0.8s linear infinite;
  display: inline-block;
}

@media (max-width: 1200px) {
  .nworkspace { grid-template-columns: 280px minmax(0, 1fr); }
  .ncols { grid-template-columns: 1fr; }
  .nfeed { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 960px) {
  .nworkspace { grid-template-columns: 1fr; }
  .nlist { max-height: 360px; }
  .nkpi { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .nfeed { grid-template-columns: 1fr; }
  .ngraph-tip { display: none; }
}
@media (max-width: 600px) {
  .nkpi { grid-template-columns: 1fr; }
  .nstat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .nprofile__top { flex-wrap: wrap; }
  .nring { margin-left: auto; }
}
</style>
