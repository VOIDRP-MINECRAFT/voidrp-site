<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { authState, hasPermission } from '../../stores/authStore'
import { activeServer } from '../../stores/serverStore'
import {
  botChatStreamUrl,
  broadcastBotMessage,
  cleanupBotAccounts,
  getBotAi,
  getBotPool,
  getBotSchedule,
  kickSingleBot,
  saveBotAi,
  saveBotSchedule,
  sendBotMessage,
  spawnBotPool,
  stopAllBotPool,
  testBotAi,
} from '../../services/adminApi'
import { toastError, toastSuccess } from '../../services/toast'

const canManage = computed(() => hasPermission('bots.manage'))

const loading = ref(true)
const serviceOnline = ref(false)
const serviceDetail = ref('')
const activeCount = ref(0)
const totalActiveCount = ref(0)
const maxBots = ref(50)
const rssMb = ref(0)
const bots = ref([])
const serverSlug = ref('skyblock')
const serverMetrics = ref(null)
const botpoolAccountsCount = ref(0)
const cleaningAccounts = ref(false)
const presets = ref([
  { id: 'skyblock', label: 'SkyBlock (Paper 26.4)', host: '127.0.0.1', port: 25570 },
  { id: 'mc_test', label: 'Тестовый стенд (mc_test)', host: '127.0.0.1', port: 25566 },
  { id: 'velocity', label: 'Velocity Proxy', host: '127.0.0.1', port: 25565 },
])

// Spawn form
const nickMode = ref('custom') // 'custom' | 'prefix'
const customNickText = ref('')
const prefix = ref('TestBot_')
const count = ref(5)
const delayMs = ref(200)
const targetHost = ref('127.0.0.1')
const targetPort = ref(25570)
const loginPassword = ref('')
const usePlayTickets = ref(true)
const autoCreateAccounts = ref(true)
const autoIsland = ref(true)
const jitter = ref(true)
const activity = ref(true)
const spawning = ref(false)
const stoppingAll = ref(false)

// 24/7 Schedule controller
const schedLoaded = ref(false)
const schedSaving = ref(false)
const schedEnabled = ref(false)
const schedPeakTime = ref('19:30')
const schedTroughTime = ref('04:00')
const schedMinBots = ref(1)
const schedMaxBots = ref(44)
const schedWeekendBoost = ref(15)
const schedVariance = ref(4)
const schedChurnMin = ref(3)
const schedChurnMax = ref(9)
const schedPrefix = ref('TestBot_')
const schedNickText = ref('')
const schedNowLocal = ref('--:--')
const schedNowMinutes = ref(720)
const schedIsWeekend = ref(false)
const schedTargetNow = ref(0)
const schedNextChurnSec = ref(0)
const schedEvents = ref([])
const schedCurve = ref([])

// DeepSeek AI Brain (per-server)
const aiEnabled = ref(false)
const aiApiBase = ref('https://api.deepseek.com/v1')
const aiModel = ref('deepseek-flash')
const aiBudgetUsd = ref(2.0)
const aiSpentTotalUsd = ref(0)
const aiSpentTodayUsd = ref(0)
const aiApiKeyInput = ref('')
const aiHasKey = ref(false)
const aiKeyMasked = ref('')
const aiMaxBots = ref(3)
const aiMaxRpm = ref(6)
const aiDailyTokenLimit = ref(3000000)
const aiReplyChance = ref(0.45)
const aiMinCooldown = ref(25)
const aiSystemPrompt = ref('')
const aiAllowChat = ref(true)
const aiAllowCommands = ref(true)
const aiTokensToday = ref(0)
const aiRequestsToday = ref(0)
const aiLastError = ref('')
const aiBlockedReason = ref('')
const aiActions = ref([])
const aiPlannedTools = ref([])
const aiMemoriesCount = ref(0)
const aiSkills = ref([])
const aiEngine = ref('rust_native')
const aiSaving = ref(false)
const aiTesting = ref(false)
const aiTestResult = ref(null)

// Chat & command console
const selectedBot = ref('') // '' = auto-pick first or '__all__' for broadcast
const activeTab = ref('sessions') // 'sessions' | 'schedule' | 'ai'
const botSearch = ref('')
const chatInput = ref('')
const sendingChat = ref(false)
const chatLog = ref([])
const chatBoxRef = ref(null)
const wsConnected = ref(false)

let pollTimer = null
let ws = null
let wsReconnectTimer = null
let destroyed = false

const ramPct = computed(() => Math.min(100, Math.round((rssMb.value / 500) * 100)))

const filteredBots = computed(() => {
  const q = botSearch.value.trim().toLowerCase()
  if (!q) return bots.value
  return bots.value.filter((b) =>
    [b.nick, b.activity_state, fmtActivity(b), b.held_tool, b.block_under_feet, b.inventory_summary]
      .filter(Boolean)
      .some((s) => String(s).toLowerCase().includes(q))
  )
})

function activityTone(b) {
  if (b.status !== 'online') return 'is-off'
  const map = {
    mining: 'is-sky',
    building: 'is-violet',
    crafting: 'is-amber',
    walking: 'is-cyan',
    combat: 'is-combat',
    eating: 'is-lime',
    visiting: 'is-pink',
    quests: 'is-amber',
    upgrading: 'is-emerald',
  }
  return map[b.activity_state] || 'is-online'
}

const parsedCustomNicks = computed(() =>
  customNickText.value
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
)

const parsedSchedNicks = computed(() =>
  schedNickText.value
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
)

const curveSvg = computed(() => {
  const pts = schedCurve.value
  if (!pts.length) return { line: '', weekendLine: '', area: '', nowX: 0, maxY: 50 }
  const W = 520
  const H = 132
  const padX = 8
  const padY = 12
  const maxVal = Math.max(
    5,
    Number(schedMaxBots.value) || 50,
    ...pts.map((p) => Number(p.weekend_target ?? p.target ?? 0))
  )
  const maxY = Math.min(50, Math.ceil(maxVal))
  const toPath = (key) =>
    pts
      .map((p, idx) => {
        const x = padX + (idx / Math.max(pts.length - 1, 1)) * (W - padX * 2)
        const v = Number(p[key] ?? p.target ?? 0)
        const y = H - padY - (Math.min(v, maxY) / maxY) * (H - padY * 2)
        return [x, y]
      })
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ')
  const line = toPath('target')
  const weekendLine = toPath('weekend_target')
  const firstX = padX
  const lastX = W - padX
  const baseY = H - padY
  const area = `${line} L${lastX.toFixed(1)},${baseY.toFixed(1)} L${firstX.toFixed(1)},${baseY.toFixed(1)} Z`
  const nowX = padX + (Math.min(1439, Math.max(0, schedNowMinutes.value)) / 1440) * (W - padX * 2)
  return { line, weekendLine, area, nowX, maxY }
})

const tpsClass = computed(() => {
  const t = serverMetrics.value?.tps
  if (t == null) return 'is-muted'
  if (t >= 19) return 'is-ok'
  if (t >= 16) return 'is-warn'
  return 'is-off'
})

function applySchedulePreset(kind) {
  if (kind === 'quiet') {
    schedMinBots.value = 1
    schedMaxBots.value = 9
    schedWeekendBoost.value = 15
    schedVariance.value = 2
    schedChurnMin.value = 5
    schedChurnMax.value = 12
    schedPeakTime.value = '19:30'
    schedTroughTime.value = '04:00'
  } else if (kind === 'normal') {
    schedMinBots.value = 1
    schedMaxBots.value = 44
    schedWeekendBoost.value = 15
    schedVariance.value = 4
    schedChurnMin.value = 3
    schedChurnMax.value = 9
    schedPeakTime.value = '19:30'
    schedTroughTime.value = '04:00'
  } else if (kind === 'stress') {
    schedMinBots.value = 45
    schedMaxBots.value = 50
    schedWeekendBoost.value = 0
    schedVariance.value = 2
    schedChurnMin.value = 15
    schedChurnMax.value = 30
    schedPeakTime.value = '19:30'
    schedTroughTime.value = '04:00'
  }
}

const aiBudgetPct = computed(() =>
  Math.min(100, Math.round((aiSpentTotalUsd.value / Math.max(0.01, Number(aiBudgetUsd.value) || 2.0)) * 100))
)

async function loadAi(applyForm = true) {
  try {
    const data = await getBotAi(authState.accessToken)
    aiHasKey.value = Boolean(data.has_api_key)
    aiKeyMasked.value = data.api_key_masked || ''
    if (applyForm && data.config) {
      aiEnabled.value = Boolean(data.config.enabled)
      aiApiBase.value = data.config.api_base || 'https://api.deepseek.com/v1'
      aiModel.value = data.config.model || 'deepseek-flash'
      aiBudgetUsd.value = Number(data.config.budget_usd ?? 2.0)
      aiMaxBots.value = Number(data.config.max_ai_bots ?? 3)
      aiMaxRpm.value = Number(data.config.max_rpm ?? 6)
      aiDailyTokenLimit.value = Number(data.config.daily_token_limit ?? 3000000)
      aiReplyChance.value = Number(data.config.reply_chance ?? 0.45)
      aiMinCooldown.value = Number(data.config.min_cooldown_sec ?? 25)
      aiSystemPrompt.value = data.config.system_prompt || ''
      aiAllowChat.value = Boolean(data.config.allow_chat ?? true)
      aiAllowCommands.value = Boolean(data.config.allow_commands ?? true)
    }
    if (data.engine) aiEngine.value = data.engine
    if (data.stats) {
      aiTokensToday.value = Number(data.stats.tokens_used_today || 0)
      aiRequestsToday.value = Number(data.stats.requests_today || 0)
      aiSpentTodayUsd.value = Number(data.stats.spent_today_usd || 0)
      aiSpentTotalUsd.value = Number(data.stats.spent_total_usd || 0)
      aiLastError.value = data.stats.last_error || ''
      aiBlockedReason.value = data.stats.blocked_reason || ''
      aiActions.value = Array.isArray(data.stats.recent_actions) ? [...data.stats.recent_actions].reverse() : []
      aiMemoriesCount.value = Number(data.stats.memories_count || 0)
      aiSkills.value = Array.isArray(data.stats.skills) ? data.stats.skills : []
    }
    if (data.capabilities?.planned_survival_tools) {
      aiPlannedTools.value = data.capabilities.planned_survival_tools
    }
  } catch { /* silent */ }
}

async function handleSaveAi(overrideEnabled = null, clearKey = false) {
  if (!canManage.value) return
  if (overrideEnabled !== null) aiEnabled.value = overrideEnabled
  aiSaving.value = true
  try {
    const payload = {
      enabled: aiEnabled.value,
      api_base: aiApiBase.value.trim() || 'https://api.deepseek.com/v1',
      model: aiModel.value.trim() || 'deepseek-flash',
      budget_usd: Math.max(0.1, Number(aiBudgetUsd.value) || 2.0),
      max_ai_bots: Math.max(1, Math.min(50, Number(aiMaxBots.value) || 3)),
      max_rpm: Math.max(1, Math.min(60, Number(aiMaxRpm.value) || 6)),
      daily_token_limit: Math.max(1000, Number(aiDailyTokenLimit.value) || 3000000),
      reply_chance: Math.max(0.05, Math.min(1, Number(aiReplyChance.value) || 0.45)),
      min_cooldown_sec: Math.max(5, Number(aiMinCooldown.value) || 25),
      system_prompt: aiSystemPrompt.value.trim(),
      allow_chat: aiAllowChat.value,
      allow_commands: aiAllowCommands.value,
      survival_body_mode: 'rust_native',
      api_key: aiApiKeyInput.value.trim() || null,
      clear_api_key: clearKey,
    }
    const res = await saveBotAi(authState.accessToken, payload)
    aiApiKeyInput.value = ''
    aiHasKey.value = Boolean(res.has_api_key)
    aiKeyMasked.value = res.api_key_masked || ''
    aiBlockedReason.value = res.stats?.blocked_reason || ''
    if (res.stats?.recent_actions) aiActions.value = [...res.stats.recent_actions].reverse()
    toastSuccess(clearKey ? 'Ключ DeepSeek удалён' : (aiEnabled.value ? 'DeepSeek ИИ включён' : 'Настройки DeepSeek ИИ сохранены'))
  } catch (e) {
    toastError(e?.message || 'Не удалось сохранить настройки ИИ')
  } finally {
    aiSaving.value = false
  }
}

async function handleTestAi() {
  if (!canManage.value || aiTesting.value) return
  aiTesting.value = true
  aiTestResult.value = null
  try {
    const res = await testBotAi(authState.accessToken, {
      api_key: aiApiKeyInput.value.trim() || null,
      api_base: aiApiBase.value.trim() || null,
      model: aiModel.value.trim() || null,
    })
    aiTestResult.value = res
    if (res.ok) {
      toastSuccess(`DeepSeek отвечает (${res.latency_ms} мс): ${res.reply}`)
    } else {
      toastError(res.detail || 'Ключ не прошёл проверку')
    }
  } catch (e) {
    toastError(e?.message || 'Ошибка проверки ключа')
  } finally {
    aiTesting.value = false
  }
}

async function handleCleanupAccounts() {
  if (!canManage.value || cleaningAccounts.value) return
  cleaningAccounts.value = true
  try {
    const res = await cleanupBotAccounts(authState.accessToken)
    toastSuccess(`Удалено тех. аккаунтов: ${res.deleted} (онлайн сохранено: ${res.kept_online})`)
    await refreshPool(true)
  } catch (e) {
    toastError(e?.message || 'Не удалось очистить тех. аккаунты')
  } finally {
    cleaningAccounts.value = false
  }
}

async function loadSchedule(applyForm = true) {
  try {
    const data = await getBotSchedule(authState.accessToken)
    if (applyForm && data.config) {
      schedEnabled.value = Boolean(data.config.enabled)
      schedPeakTime.value = data.config.peak_time || '19:30'
      schedTroughTime.value = data.config.trough_time || '04:00'
      schedMinBots.value = Number(data.config.min_bots ?? 1)
      schedMaxBots.value = Number(data.config.max_bots ?? 44)
      schedWeekendBoost.value = Number(data.config.weekend_boost_pct ?? 15)
      schedVariance.value = Number(data.config.variance ?? 4)
      schedChurnMin.value = Number(data.config.churn_min_minutes ?? 3)
      schedChurnMax.value = Number(data.config.churn_max_minutes ?? 9)
      schedPrefix.value = data.config.prefix || 'TestBot_'
      schedNickText.value = Array.isArray(data.config.nicknames) ? data.config.nicknames.join('\n') : ''
      if (data.config.host) targetHost.value = data.config.host
      if (data.config.port) targetPort.value = Number(data.config.port)
      if (typeof data.config.auto_island === 'boolean') autoIsland.value = data.config.auto_island
      if (typeof data.config.activity === 'boolean') activity.value = data.config.activity
    }
    if (data.status) {
      schedNowLocal.value = data.status.now_local || '--:--'
      schedNowMinutes.value = Number(data.status.now_minutes || 0)
      schedIsWeekend.value = Boolean(data.status.is_weekend)
      schedTargetNow.value = Number(data.status.target_now || 0)
      schedNextChurnSec.value = Number(data.status.next_churn_in_sec || 0)
      schedEvents.value = Array.isArray(data.status.recent_events) ? [...data.status.recent_events].reverse() : []
    }
    if (Array.isArray(data.curve)) {
      schedCurve.value = data.curve
    }
    schedLoaded.value = true
  } catch { /* silent */ }
}

async function handleSaveSchedule(overrideEnabled = null) {
  if (!canManage.value) return
  if (overrideEnabled !== null) schedEnabled.value = overrideEnabled
  schedSaving.value = true
  try {
    const payload = {
      enabled: schedEnabled.value,
      host: targetHost.value.trim() || '127.0.0.1',
      port: Number(targetPort.value) || 25570,
      timezone: 'Europe/Moscow',
      peak_time: schedPeakTime.value || '19:30',
      trough_time: schedTroughTime.value || '04:00',
      min_bots: Math.max(0, Math.min(50, Number(schedMinBots.value) || 0)),
      max_bots: Math.max(1, Math.min(50, Number(schedMaxBots.value) || 44)),
      weekend_boost_pct: Math.max(0, Math.min(50, Number(schedWeekendBoost.value) || 0)),
      variance: Math.max(0, Math.min(15, Number(schedVariance.value) || 0)),
      churn_min_minutes: Math.max(1, Number(schedChurnMin.value) || 3),
      churn_max_minutes: Math.max(1, Number(schedChurnMax.value) || 9),
      nicknames: parsedSchedNicks.value,
      prefix: schedPrefix.value.trim() || 'TestBot_',
      jitter: jitter.value,
      activity: activity.value,
      activity_commands: serverSlug.value === 'skyblock' ? ['/bal', '/is level', '/quests'] : [],
      use_play_tickets: usePlayTickets.value,
      auto_create_accounts: autoCreateAccounts.value,
      auto_island: autoIsland.value,
    }
    const res = await saveBotSchedule(authState.accessToken, payload)
    if (res.status) {
      schedTargetNow.value = Number(res.status.target_now || 0)
      schedNowLocal.value = res.status.now_local || schedNowLocal.value
      schedEvents.value = Array.isArray(res.status.recent_events) ? [...res.status.recent_events].reverse() : []
    }
    if (Array.isArray(res.curve)) schedCurve.value = res.curve
    toastSuccess(schedEnabled.value ? `Расписание 24/7 включено (цель сейчас: ~${schedTargetNow.value})` : 'Расписание 24/7 сохранено (выкл)')
  } catch (e) {
    toastError(e?.message || 'Не удалось сохранить расписание')
  } finally {
    schedSaving.value = false
  }
}

function copyNicksToSchedule() {
  if (!parsedCustomNicks.value.length) return
  schedNickText.value = parsedCustomNicks.value.join('\n')
}

function applyPreset(p) {
  targetHost.value = p.host
  targetPort.value = p.port
}

async function refreshPool(silent = false) {
  if (!silent) loading.value = true
  try {
    const data = await getBotPool(authState.accessToken)
    serviceOnline.value = Boolean(data.service_online)
    serviceDetail.value = data.detail || ''
    serverSlug.value = data.server_slug || activeServer.value?.slug || 'skyblock'
    activeCount.value = Number(data.active || 0)
    totalActiveCount.value = Number(data.total_active ?? data.active ?? 0)
    maxBots.value = Number(data.max_bots || 50)
    rssMb.value = Number(data.rss_mb || 0)
    bots.value = Array.isArray(data.bots) ? data.bots : []
    serverMetrics.value = data.server_metrics || null
    botpoolAccountsCount.value = Number(data.botpool_accounts_count || 0)
    if (Array.isArray(data.presets) && data.presets.length) {
      presets.value = data.presets
    }
    // Keep selectedBot valid
    if (
      selectedBot.value &&
      selectedBot.value !== '__all__' &&
      !bots.value.some((b) => b.nick === selectedBot.value)
    ) {
      selectedBot.value = bots.value[0]?.nick || ''
    } else if (!selectedBot.value && bots.value.length) {
      selectedBot.value = bots.value[0].nick
    }
  } catch (e) {
    if (!silent) toastError(e?.message || 'Не удалось получить статус пула ботов')
  } finally {
    loading.value = false
  }
}

async function handleSpawn() {
  if (!canManage.value) return
  if (nickMode.value === 'custom' && !parsedCustomNicks.value.length) {
    toastError('Введите хотя бы один никнейм (по одному на строку)')
    return
  }
  spawning.value = true
  try {
    const payload = {
      nicknames: nickMode.value === 'custom' ? parsedCustomNicks.value : [],
      prefix: prefix.value.trim() || 'TestBot_',
      count: Number(count.value) || 5,
      delay_ms: Number(delayMs.value) || 200,
      host: targetHost.value.trim() || '127.0.0.1',
      port: Number(targetPort.value) || 25570,
      login_password: loginPassword.value.trim() || null,
      use_play_tickets: usePlayTickets.value,
      auto_create_accounts: autoCreateAccounts.value,
      auto_island: autoIsland.value,
      jitter: jitter.value,
      activity: activity.value,
      activity_commands: serverSlug.value === 'skyblock' ? ['/bal', '/is level', '/quests'] : [],
    }
    const res = await spawnBotPool(authState.accessToken, payload)
    const parts = [`Запущено ботов: ${res.spawned} (${res.target})`]
    if (res.created_accounts?.length) parts.push(`создано акк.: ${res.created_accounts.length}`)
    if (res.tickets_issued?.length) parts.push(`билеты: ${res.tickets_issued.length}`)
    toastSuccess(parts.join(' · '))
    if (res.missing_accounts?.length) {
      toastError(`Нет в базе VoidRP: ${res.missing_accounts.join(', ')} (SkyBlock ждёт регистрацию)`)
    }
    await refreshPool(true)
  } catch (e) {
    toastError(e?.message || 'Не удалось запустить ботов')
  } finally {
    spawning.value = false
  }
}

async function handleKick(nick) {
  if (!canManage.value) return
  try {
    await kickSingleBot(authState.accessToken, nick)
    toastSuccess(`Бот ${nick} отключён`)
    await refreshPool(true)
  } catch (e) {
    toastError(e?.message || 'Не удалось отключить бота')
  }
}

async function handleStopAll() {
  if (!canManage.value || !activeCount.value) return
  stoppingAll.value = true
  try {
    const res = await stopAllBotPool(authState.accessToken)
    toastSuccess(`Отключено ботов: ${res.stopped}`)
    await refreshPool(true)
  } catch (e) {
    toastError(e?.message || 'Не удалось остановить пул')
  } finally {
    stoppingAll.value = false
  }
}

async function handleSendChat(overrideMsg = null) {
  if (!canManage.value) return
  const msg = (overrideMsg !== null ? overrideMsg : chatInput.value).trim()
  if (!msg) return
  if (!bots.value.length) {
    toastError('Нет активных ботов для отправки')
    return
  }
  sendingChat.value = true
  try {
    if (selectedBot.value === '__all__') {
      const res = await broadcastBotMessage(authState.accessToken, msg, 180)
      toastSuccess(`Отправлено ${res.queued} ботам`)
    } else {
      const targetNick = selectedBot.value || bots.value[0].nick
      await sendBotMessage(authState.accessToken, targetNick, msg)
    }
    if (overrideMsg === null) chatInput.value = ''
  } catch (e) {
    toastError(e?.message || 'Ошибка отправки сообщения')
  } finally {
    sendingChat.value = false
  }
}

function connectWs() {
  if (destroyed || !authState.accessToken) return
  if (ws) {
    try { ws.close() } catch { /* ignore */ }
    ws = null
  }
  try {
    const url = botChatStreamUrl(authState.accessToken, activeServer.value?.slug || '')
    const es = new EventSource(url)
    ws = es
    es.onopen = () => {
      wsConnected.value = true
    }
    es.onmessage = (ev) => {
      try {
        const item = JSON.parse(ev.data)
        chatLog.value.push(item)
        if (chatLog.value.length > 250) {
          chatLog.value.splice(0, chatLog.value.length - 250)
        }
        nextTick(() => {
          if (chatBoxRef.value) {
            chatBoxRef.value.scrollTop = chatBoxRef.value.scrollHeight
          }
        })
      } catch { /* ignore */ }
    }
    es.onerror = () => {
      wsConnected.value = false
    }
  } catch {
    wsConnected.value = false
  }
}

function fmtActivity(b) {
  const map = {
    mining: '⛏ копает',
    building: '🧱 строит',
    crafting: '🔨 крафтит',
    walking: '🚶 гуляет',
    eating: '🍖 ест',
    combat: '⚔ бой с мобом',
    quests: '📜 квесты',
    upgrading: '⬆ апгрейд',
    visiting: '🧭 в гостях',
    connecting: '… вход',
    idle: '○ на острове',
  }
  return map[b.activity_state] || b.status
}

function fmtTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return ''
  }
}

watch(
  () => activeServer.value?.slug,
  (slug, prev) => {
    if (!slug) return
    serverSlug.value = slug
    if (slug === 'skyblock') {
      targetHost.value = '127.0.0.1'
      targetPort.value = 25570
    } else if (slug === 'desert') {
      targetHost.value = '127.0.0.1'
      targetPort.value = 25565
    }
    if (prev && prev !== slug) {
      chatLog.value = []
      refreshPool()
      loadSchedule(true)
      loadAi(true)
      connectWs()
    }
  },
  { immediate: true }
)

let schedPollTimer = null

onMounted(() => {
  refreshPool()
  loadSchedule(true)
  loadAi(true)
  connectWs()
  pollTimer = setInterval(() => refreshPool(true), 4000)
  schedPollTimer = setInterval(() => {
    loadSchedule(false)
    loadAi(false)
  }, 12000)
})

onBeforeUnmount(() => {
  destroyed = true
  clearInterval(pollTimer)
  clearInterval(schedPollTimer)
  clearTimeout(wsReconnectTimer)
  if (ws) {
    try { ws.close() } catch { /* ignore */ }
  }
})
</script>

<template>
  <div class="bots-page">
    <!-- Hero Header -->
    <header class="bhero">
      <div class="bhero__main">
        <div class="bhero__crumbs">
          <span class="bchip mono">{{ activeServer?.slug || serverSlug }}</span>
          <span class="blive" :class="{ 'is-off': !serviceOnline }">
            <i /> {{ serviceOnline ? (wsConnected ? 'пул онлайн · live' : 'пул онлайн') : 'остановлен' }}
          </span>
          <span v-if="aiEnabled && aiHasKey" class="bchip bchip--ai mono">DeepSeek · {{ aiModel }}</span>
        </div>
        <h1>Нагрузочные боты</h1>
        <p class="bhero__sub">
          Нативный Rust-пул реальных клиентов Minecraft (до {{ maxBots }} сессий в одном процессе, лимит 500 МБ RAM).
        </p>
      </div>

      <div class="bhero__acts">
        <router-link
          :to="{ path: '/admin/bots/neuro', query: { server: activeServer?.slug || serverSlug } }"
          class="bbtn bbtn--neuro"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.5 6.5l2.1 2.1M15.4 15.4l2.1 2.1M17.5 6.5l-2.1 2.1M8.6 15.4l-2.1 2.1" />
          </svg>
          Нейросеть ботов
        </router-link>
        <button type="button" class="bbtn" @click="refreshPool()">↻ Обновить</button>
        <button
          v-if="canManage && activeCount > 0"
          type="button"
          class="bbtn bbtn--danger"
          :disabled="stoppingAll"
          @click="handleStopAll"
        >
          {{ stoppingAll ? 'Отключаем…' : `Отключить всех (${activeCount})` }}
        </button>
      </div>
    </header>

    <!-- Offline service warning -->
    <div v-if="!loading && !serviceOnline" class="balert balert--warn">
      <b>Сервис voidrp-botpool не запущен.</b>
      <span>{{ serviceDetail || 'Запустите systemd-юнит voidrp-botpool.service на сервере.' }}</span>
    </div>

    <!-- KPI Strip -->
    <section class="bkpi">
      <div class="bkpi__card">
        <div class="bkpi__icon bkpi__icon--emerald">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="8" width="16" height="11" rx="3" />
            <path d="M12 8V4M9 16.5h6" />
            <circle cx="9.5" cy="13" r="1.1" fill="currentColor" stroke="none" />
            <circle cx="14.5" cy="13" r="1.1" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <div class="bkpi__body">
          <span class="bkpi__lbl">Пул ({{ activeServer?.name || serverSlug }})</span>
          <strong class="bkpi__val mono" :class="serviceOnline ? 'is-ok' : 'is-off'">
            {{ serviceOnline ? `${activeCount}` : 'Остановлен' }}
            <small v-if="serviceOnline">/ {{ maxBots }}<template v-if="totalActiveCount > activeCount"> (всего {{ totalActiveCount }})</template></small>
          </strong>
          <span class="bhint">Чат-стрим: {{ wsConnected ? 'подключён' : 'ожидание' }}</span>
        </div>
      </div>

      <div class="bkpi__card">
        <div class="bkpi__icon bkpi__icon--violet">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="5" width="16" height="14" rx="2.5" />
            <path d="M8 9h8M8 13h5" />
          </svg>
        </div>
        <div class="bkpi__body">
          <span class="bkpi__lbl">Память пула (RSS)</span>
          <strong class="bkpi__val mono">{{ rssMb.toFixed(1) }} МБ <small>/ 500</small></strong>
          <div class="bkpi__bar"><i :style="{ width: `${ramPct}%` }" /></div>
        </div>
      </div>

      <div class="bkpi__card">
        <div class="bkpi__icon bkpi__icon--sky">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 15.5 9 10.5l4 4 7-7" />
            <path d="M16 7.5h4v4" />
          </svg>
        </div>
        <div class="bkpi__body">
          <span class="bkpi__lbl">Сервер: TPS / RAM</span>
          <strong class="bkpi__val mono" :class="tpsClass">
            {{ serverMetrics?.tps != null ? `${Number(serverMetrics.tps).toFixed(1)} TPS` : '—' }}
            <small v-if="serverMetrics?.mspt != null">· {{ Number(serverMetrics.mspt).toFixed(1) }} мс</small>
          </strong>
          <span class="bhint mono">
            <template v-if="serverMetrics?.memory_used_mb != null">
              RAM {{ Math.round(serverMetrics.memory_used_mb) }} / {{ Math.round(serverMetrics.memory_max_mb || 0) }} МБ
            </template>
            <template v-else>Метрики плагина/RCON</template>
          </span>
        </div>
      </div>

      <div class="bkpi__card">
        <div class="bkpi__icon bkpi__icon--amber">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M19 8v6M16 11h6" />
          </svg>
        </div>
        <div class="bkpi__body">
          <span class="bkpi__lbl">Тех. аккаунты БД</span>
          <div class="bkpi__row">
            <strong class="bkpi__val mono">{{ botpoolAccountsCount }}</strong>
            <button
              v-if="canManage && botpoolAccountsCount > 0"
              type="button"
              class="bbtn bbtn--xs"
              :disabled="cleaningAccounts"
              title="Удалить неактивных ботов из БД (онлайн останутся)"
              @click="handleCleanupAccounts"
            >
              {{ cleaningAccounts ? '…' : 'Очистить' }}
            </button>
          </div>
          <span class="bhint mono">signup_source = botpool</span>
        </div>
      </div>
    </section>

    <!-- Workspace Mode Tabs -->
    <div class="btabs-bar">
      <div class="bseg-tabs">
        <button type="button" :class="{ 'is-on': activeTab === 'sessions' }" @click="activeTab = 'sessions'">
          Сессии и управление
          <span class="mono">{{ bots.length }}</span>
        </button>
        <button type="button" :class="{ 'is-on': activeTab === 'schedule' }" @click="activeTab = 'schedule'">
          Расписание 24/7
          <span class="btab-dot" :class="schedEnabled ? 'is-on' : 'is-off'" />
        </button>
        <button type="button" :class="{ 'is-on': activeTab === 'ai' }" @click="activeTab = 'ai'">
          DeepSeek ИИ
          <span class="btab-dot" :class="aiEnabled && aiHasKey ? 'is-on' : 'is-off'" />
        </button>
      </div>
      <div class="btabs-meta mono">
        <span v-if="schedEnabled">24/7 цель: ~{{ schedTargetNow }}</span>
        <span v-if="aiEnabled && aiHasKey">ИИ: ${{ aiSpentTotalUsd.toFixed(4) }} / ${{ Number(aiBudgetUsd || 2).toFixed(2) }}</span>
      </div>
    </div>

    <!-- TAB 1: SESSIONS, SPAWN & LIVE CHAT -->
    <div v-show="activeTab === 'sessions'" class="bgrid">
      <!-- Left: Spawn Controller -->
      <section class="bpanel">
        <div class="bpanel__head">
          <h2>Запуск ботов</h2>
          <span v-if="!canManage" class="btag">Только просмотр</span>
        </div>

        <div class="bfield">
          <label>Целевой сервер</label>
          <div class="bpresets">
            <button
              v-for="p in presets"
              :key="p.id"
              type="button"
              class="bpreset"
              :class="{ 'is-on': targetHost === p.host && Number(targetPort) === Number(p.port) }"
              :disabled="!canManage"
              @click="applyPreset(p)"
            >
              {{ p.label }}
            </button>
          </div>
          <div class="brow2">
            <input v-model="targetHost" class="binp mono" placeholder="127.0.0.1" :disabled="!canManage" />
            <input v-model.number="targetPort" type="number" class="binp mono" placeholder="25570" :disabled="!canManage" />
          </div>
        </div>

        <div class="bfield">
          <label>Никнеймы ботов</label>
          <div class="bseg">
            <button type="button" :class="{ 'is-on': nickMode === 'custom' }" @click="nickMode = 'custom'">
              Свои ники ({{ parsedCustomNicks.length }})
            </button>
            <button type="button" :class="{ 'is-on': nickMode === 'prefix' }" @click="nickMode = 'prefix'">
              По префиксу
            </button>
          </div>
        </div>

        <div v-if="nickMode === 'custom'" class="bfield">
          <textarea
            v-model="customNickText"
            class="binp barea mono"
            rows="5"
            placeholder="По одному нику на строку (можно Ник:Пароль):&#10;TestBot_01&#10;TestBot_02:MyPass123&#10;TestBot_03"
            :disabled="!canManage"
          />
          <small class="bhint">
            При включённых авто-билетах боты входят на SkyBlock мгновенно без окна авторизации.
          </small>
        </div>

        <div v-else class="brow2">
          <div class="bfield">
            <label>Префикс</label>
            <input v-model="prefix" class="binp mono" maxlength="12" :disabled="!canManage" />
          </div>
          <div class="bfield">
            <label>Кол-во (1–50)</label>
            <input v-model.number="count" type="number" min="1" max="50" class="binp mono" :disabled="!canManage" />
          </div>
        </div>

        <div class="brow2">
          <div class="bfield">
            <label>Общий пароль (/login)</label>
            <input
              v-model="loginPassword"
              type="password"
              class="binp"
              placeholder="Необязательно"
              autocomplete="off"
              :disabled="!canManage"
            />
          </div>
          <div class="bfield">
            <label>Задержка волны (мс)</label>
            <input v-model.number="delayMs" type="number" min="50" max="5000" class="binp mono" :disabled="!canManage" />
          </div>
        </div>

        <div class="bchecks">
          <label class="bchk">
            <input v-model="usePlayTickets" type="checkbox" :disabled="!canManage" />
            <span>Авто-билеты лаунчера VoidRP (вход без пароля)</span>
          </label>
          <label class="bchk">
            <input v-model="autoCreateAccounts" type="checkbox" :disabled="!canManage" />
            <span>Автосоздавать тестовый аккаунт в БД</span>
          </label>
          <label class="bchk">
            <input v-model="autoIsland" type="checkbox" :disabled="!canManage" />
            <span>Авто-остров SkyBlock (/is create + /is home)</span>
          </label>
          <label class="bchk">
            <input v-model="activity" type="checkbox" :disabled="!canManage" />
            <span>Нативный геймплей (копание, бой, крафт, квесты)</span>
          </label>
          <label class="bchk">
            <input v-model="jitter" type="checkbox" :disabled="!canManage" />
            <span>Лёгкая активность (поворот головы каждые 5с)</span>
          </label>
        </div>

        <button
          type="button"
          class="bbtn bbtn--primary bbtn--full"
          :disabled="!canManage || !serviceOnline || spawning"
          @click="handleSpawn"
        >
          {{ spawning ? 'Запускаем волну…' : 'Запустить ботов' }}
        </button>
      </section>

      <!-- Right: Active Sessions Table + Live Chat Console -->
      <div class="bright">
        <section class="bpanel">
          <div class="bpanel__head">
            <div>
              <h2>Активные сессии <span class="bcount mono">{{ filteredBots.length }}</span></h2>
              <small class="bhint">Нажмите на бота, чтобы писать от его имени в чате ниже</small>
            </div>
            <div v-if="bots.length" class="bsearch-wrap">
              <input v-model="botSearch" class="binp binp--sm" placeholder="Фильтр по нику / блоку…" />
            </div>
          </div>

          <div v-if="!bots.length" class="bempty">
            Нет подключённых ботов. Задайте ники слева и нажмите «Запустить ботов».
          </div>
          <div v-else-if="!filteredBots.length" class="bempty">
            По фильтру «{{ botSearch }}» никого не найдено.
          </div>

          <div v-else class="btable-wrap">
            <table class="btable">
              <thead>
                <tr>
                  <th>Ник</th>
                  <th>Действие</th>
                  <th>Инструмент / Блок</th>
                  <th>HP / Прогресс</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="b in filteredBots"
                  :key="b.nick"
                  :class="{ 'is-sel': selectedBot === b.nick }"
                  @click="selectedBot = b.nick"
                >
                  <td class="mono">
                    <div class="bnick-cell">
                      <b>{{ b.nick }}</b>
                      <span v-if="b.is_observer" class="bobs" title="Слушает общий чат для админки">OBS</span>
                      <span v-if="b.is_ai" class="bai-tag" title="Управляется DeepSeek AI">ИИ</span>
                    </div>
                  </td>
                  <td>
                    <span class="bstatus" :class="activityTone(b)">
                      {{ fmtActivity(b) }}
                    </span>
                  </td>
                  <td class="mono bdim" :title="`Инвентарь: ${b.inventory_summary || 'пусто'} · XYZ: ${b.x}, ${b.y}, ${b.z}`">
                    <span class="btool-txt">{{ b.held_tool || 'рука' }}</span>
                    <span v-if="b.block_under_feet && b.block_under_feet !== 'блок'" class="bblk-txt"> → {{ b.block_under_feet }}</span>
                  </td>
                  <td class="mono bdim">
                    <span :style="{ color: (b.hp ?? 20) <= 8 ? '#fca5a5' : '#6ee7b7' }">♥ {{ Math.round(b.hp ?? 20) }}</span>
                    <span v-if="b.blocks_mined"> · ⛏ {{ b.blocks_mined }}</span>
                    <span v-if="b.blocks_placed"> · 🧱 {{ b.blocks_placed }}</span>
                    <span v-if="b.mobs_hit"> · ⚔ {{ b.mobs_hit }}</span>
                  </td>
                  <td class="bright-cell">
                    <button
                      v-if="canManage"
                      type="button"
                      class="bbtn bbtn--xs bbtn--danger"
                      @click.stop="handleKick(b.nick)"
                    >
                      Кик
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Live Chat & Commands -->
        <section class="bpanel">
          <div class="bpanel__head">
            <h2>Живой чат и команды</h2>
            <button v-if="chatLog.length" type="button" class="bbtn bbtn--xs" @click="chatLog = []">
              Очистить
            </button>
          </div>

          <div ref="chatBoxRef" class="bchat">
            <div v-if="!chatLog.length" class="bchat__empty">
              Сообщения чата сервера и действия ботов появятся здесь в реальном времени.
            </div>
            <div v-for="(ev, idx) in chatLog" :key="idx" class="bchat__line" :class="`is-${ev.kind}`">
              <span class="bchat__ts mono">{{ fmtTime(ev.ts) }}</span>
              <span class="bchat__txt">{{ ev.text }}</span>
            </div>
          </div>

          <form class="bchat-form" @submit.prevent="handleSendChat()">
            <select v-model="selectedBot" class="binp bchat-sel" :disabled="!bots.length || !canManage">
              <option value="__all__">Все боты ({{ bots.length }})</option>
              <option v-for="b in bots" :key="b.nick" :value="b.nick">{{ b.nick }}</option>
            </select>
            <input
              v-model="chatInput"
              class="binp bchat-inp"
              placeholder="Сообщение в чат или /команда…"
              :disabled="!bots.length || !canManage || sendingChat"
            />
            <button
              type="submit"
              class="bbtn bbtn--primary"
              :disabled="!bots.length || !canManage || sendingChat || !chatInput.trim()"
            >
              Отправить
            </button>
          </form>

          <div v-if="canManage && bots.length" class="bquick">
            <span>Быстрые команды:</span>
            <button type="button" class="bquick__btn mono" @click="handleSendChat('/spawn')">/spawn</button>
            <button type="button" class="bquick__btn mono" @click="handleSendChat('/is')">/is</button>
            <button type="button" class="bquick__btn mono" @click="handleSendChat('/shop')">/shop</button>
            <button type="button" class="bquick__btn" @click="handleSendChat('Всем привет!')">Всем привет!</button>
          </div>
        </section>
      </div>
    </div>

    <!-- TAB 2: 24/7 ORGANIC LOAD SCHEDULE -->
    <section v-show="activeTab === 'schedule'" class="bpanel bsched">
      <div class="bpanel__head">
        <div>
          <h2>
            Расписание 24/7 — имитация живого онлайна
            <span class="bchip mono">{{ serverSlug }}</span>
          </h2>
          <small class="bhint">
            Ночью {{ schedMinBots }}–{{ Math.min(schedMaxBots, schedMinBots + 1) }}, пик в {{ schedPeakTime }} МСК до ~{{ schedMaxBots }} (в сб–вс +{{ schedWeekendBoost }}%), вариация ±{{ schedVariance }} и редкие заходы/выходы.
          </small>
        </div>
        <div class="bsched__head-r">
          <span class="bstatus" :class="schedEnabled ? 'is-emerald' : 'is-off'">
            {{ schedEnabled ? `● Активно · цель ~${schedTargetNow}` : '○ Выключено' }}
          </span>
          <button
            v-if="canManage"
            type="button"
            class="bbtn"
            :class="schedEnabled ? 'bbtn--danger' : 'bbtn--primary'"
            :disabled="schedSaving"
            @click="handleSaveSchedule(!schedEnabled)"
          >
            {{ schedEnabled ? 'Остановить 24/7' : 'Включить 24/7' }}
          </button>
        </div>
      </div>

      <div class="bsched__grid">
        <div class="bsched__vis">
          <div class="bcurve">
            <div class="bcurve__meta">
              <span>Сейчас: <b class="mono">{{ schedNowLocal }} МСК{{ schedIsWeekend ? ' (выходной)' : '' }}</b></span>
              <span>Цель сейчас: <b class="mono">~{{ schedTargetNow }}</b></span>
              <span v-if="schedEnabled">Ротация через: <b class="mono">{{ Math.ceil(schedNextChurnSec / 60) }} мин</b></span>
            </div>
            <svg viewBox="0 0 520 132" class="bcurve__svg" preserveAspectRatio="none">
              <defs>
                <linearGradient id="botCurveGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.4" />
                  <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.02" />
                </linearGradient>
              </defs>
              <line x1="8" y1="120" x2="512" y2="120" stroke="rgba(255,255,255,0.08)" stroke-width="1" />
              <line x1="8" y1="66" x2="512" y2="66" stroke="rgba(255,255,255,0.05)" stroke-dasharray="4 4" stroke-width="1" />
              <path v-if="curveSvg.area" :d="curveSvg.area" fill="url(#botCurveGrad)" />
              <path
                v-if="curveSvg.weekendLine && schedWeekendBoost > 0"
                :d="curveSvg.weekendLine"
                fill="none"
                stroke="#f59e0b"
                stroke-opacity="0.7"
                stroke-width="1.5"
                stroke-dasharray="4 4"
              />
              <path v-if="curveSvg.line" :d="curveSvg.line" fill="none" stroke="#a78bfa" stroke-width="2.2" />
              <line
                :x1="curveSvg.nowX"
                y1="8"
                :x2="curveSvg.nowX"
                y2="122"
                stroke="#34d399"
                stroke-width="1.6"
                stroke-dasharray="3 3"
              />
            </svg>
            <div class="bcurve__axis mono">
              <span>00:00</span><span>04:00</span><span>08:00</span><span>12:00</span><span>16:00</span><span>19:30</span><span>23:30</span>
            </div>
          </div>

          <div class="bsched__log">
            <div class="bsched__log-title">События планировщика ({{ serverSlug }})</div>
            <div v-if="!schedEvents.length" class="bhint">
              Пока нет событий. Включите расписание 24/7 — здесь появятся заходы, выходы и ротации.
            </div>
            <div v-else class="bsched__events">
              <div v-for="(ev, i) in schedEvents.slice(0, 8)" :key="i" class="bsched__ev">
                <span class="bchat__ts mono">{{ ev.ts }}</span>
                <span>{{ ev.text }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="bsched__form">
          <div class="bpresets">
            <button type="button" class="bpreset" :disabled="!canManage" @click="applySchedulePreset('quiet')">Тихий тест (10)</button>
            <button type="button" class="bpreset" :disabled="!canManage" @click="applySchedulePreset('normal')">Обычный день (50)</button>
            <button type="button" class="bpreset" :disabled="!canManage" @click="applySchedulePreset('stress')">Стресс-тест (50 сразу)</button>
          </div>

          <div class="brow3">
            <div class="bfield">
              <label>Время пика (МСК)</label>
              <input v-model="schedPeakTime" type="time" class="binp mono" :disabled="!canManage" />
            </div>
            <div class="bfield">
              <label>Пик будни (до N)</label>
              <input v-model.number="schedMaxBots" type="number" min="1" max="50" class="binp mono" :disabled="!canManage" />
            </div>
            <div class="bfield">
              <label>Бонус Сб–Вс (%)</label>
              <input v-model.number="schedWeekendBoost" type="number" min="0" max="50" class="binp mono" :disabled="!canManage" />
            </div>
          </div>

          <div class="brow3">
            <div class="bfield">
              <label>Минимум ночью</label>
              <input v-model="schedTroughTime" type="time" class="binp mono" :disabled="!canManage" />
            </div>
            <div class="bfield">
              <label>Ночь / Вариация ±</label>
              <div class="brow2">
                <input v-model.number="schedMinBots" type="number" min="0" max="50" class="binp mono" title="Ночной минимум" :disabled="!canManage" />
                <input v-model.number="schedVariance" type="number" min="0" max="15" class="binp mono" title="Вариация ±" :disabled="!canManage" />
              </div>
            </div>
            <div class="bfield">
              <label>Ротация (мин от–до)</label>
              <div class="brow2">
                <input v-model.number="schedChurnMin" type="number" min="1" max="120" class="binp mono" :disabled="!canManage" />
                <input v-model.number="schedChurnMax" type="number" min="1" max="180" class="binp mono" :disabled="!canManage" />
              </div>
            </div>
          </div>

          <div class="bfield">
            <div class="bsched__lbl-row">
              <label>Пул ников для расписания ({{ parsedSchedNicks.length }})</label>
              <button v-if="canManage && parsedCustomNicks.length" type="button" class="bquick__btn" @click="copyNicksToSchedule">
                Взять из формы запуска
              </button>
            </div>
            <textarea
              v-model="schedNickText"
              class="binp barea mono"
              rows="4"
              placeholder="Свои ники (по одному на строку, желательно 55–80 шт. для ротации)."
              :disabled="!canManage"
            />
          </div>

          <div class="bsched__foot">
            <div class="bfield" style="flex:1">
              <label>Запасной префикс</label>
              <input v-model="schedPrefix" class="binp mono" maxlength="12" :disabled="!canManage" />
            </div>
            <button
              v-if="canManage"
              type="button"
              class="bbtn bbtn--primary"
              :disabled="schedSaving"
              @click="handleSaveSchedule()"
            >
              {{ schedSaving ? 'Сохраняем…' : 'Сохранить расписание' }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB 3: DEEPSEEK AI BRAIN -->
    <section v-show="activeTab === 'ai'" class="bpanel bai">
      <div class="bpanel__head">
        <div>
          <h2>
            ИИ-мозг ботов (DeepSeek API)
            <span class="bchip mono">{{ serverSlug }}</span>
          </h2>
          <small class="bhint">
            Прямая интеграция DeepSeek внутри Rust-пула: живое общение, крафт, стройка баз, память и самообучаемые навыки.
          </small>
        </div>
        <div class="bsched__head-r">
          <span class="bstatus" :class="aiEnabled && aiHasKey ? 'is-emerald' : 'is-off'">
            {{ aiEnabled && aiHasKey ? `● ИИ активен (${aiModel})` : (aiHasKey ? '○ Ключ задан (выкл)' : '○ Нет ключа') }}
          </span>
          <button
            v-if="canManage"
            type="button"
            class="bbtn"
            :class="aiEnabled ? 'bbtn--danger' : 'bbtn--primary'"
            :disabled="aiSaving || (!aiEnabled && !aiHasKey && !aiApiKeyInput.trim())"
            @click="handleSaveAi(!aiEnabled)"
          >
            {{ aiEnabled ? 'Остановить ИИ' : 'Включить ИИ' }}
          </button>
        </div>
      </div>

      <div class="bsched__grid">
        <div class="bsched__form">
          <div class="bfield">
            <div class="bsched__lbl-row">
              <label>DeepSeek API Key</label>
              <span v-if="aiHasKey" class="bhint mono">Сохранён: {{ aiKeyMasked }}</span>
            </div>
            <div class="bchat-form">
              <input
                v-model="aiApiKeyInput"
                type="password"
                class="binp bchat-inp mono"
                :placeholder="aiHasKey ? 'Оставьте пустым, чтобы не менять ключ' : 'sk-...'"
                autocomplete="off"
                :disabled="!canManage"
              />
              <button
                v-if="canManage"
                type="button"
                class="bbtn"
                :disabled="aiTesting || (!aiHasKey && !aiApiKeyInput.trim())"
                @click="handleTestAi"
              >
                {{ aiTesting ? 'Проверяем…' : 'Проверить' }}
              </button>
              <button
                v-if="canManage && aiHasKey"
                type="button"
                class="bbtn bbtn--danger"
                :disabled="aiSaving"
                @click="handleSaveAi(false, true)"
              >
                Сбросить
              </button>
            </div>
            <small v-if="aiTestResult" class="bhint" :style="{ color: aiTestResult.ok ? '#86efac' : '#fca5a5' }">
              {{ aiTestResult.ok ? `✓ API доступен (${aiTestResult.latency_ms} мс, модель ${aiTestResult.model})` : `✕ ${aiTestResult.detail}` }}
            </small>
          </div>

          <div class="brow3">
            <div class="bfield">
              <label>Модель</label>
              <select v-model="aiModel" class="binp mono" :disabled="!canManage">
                <option value="deepseek-flash">deepseek-flash (дешевле / быстрее)</option>
                <option value="deepseek-chat">deepseek-chat</option>
                <option value="deepseek-v4-pro">deepseek-v4-pro</option>
                <option value="deepseek-reasoner">deepseek-reasoner</option>
              </select>
            </div>
            <div class="bfield">
              <label>ИИ-ботов (из пула)</label>
              <input v-model.number="aiMaxBots" type="number" min="1" max="50" class="binp mono" :disabled="!canManage" />
            </div>
            <div class="bfield">
              <label>RPM / Кулдаун (с)</label>
              <div class="brow2">
                <input v-model.number="aiMaxRpm" type="number" min="1" max="60" class="binp mono" title="Запросов в минуту" :disabled="!canManage" />
                <input v-model.number="aiMinCooldown" type="number" min="5" max="600" class="binp mono" title="Пауза между репликами (сек)" :disabled="!canManage" />
              </div>
            </div>
          </div>

          <div class="brow3">
            <div class="bfield">
              <label>Бюджет ($ USD)</label>
              <input v-model.number="aiBudgetUsd" type="number" min="0.1" step="0.5" class="binp mono" :disabled="!canManage" />
            </div>
            <div class="bfield">
              <label>Дневной лимит токенов</label>
              <input v-model.number="aiDailyTokenLimit" type="number" min="1000" step="10000" class="binp mono" :disabled="!canManage" />
            </div>
            <div class="bfield">
              <label>Шанс ответа (0.05–1.0)</label>
              <input v-model.number="aiReplyChance" type="number" min="0.05" max="1" step="0.05" class="binp mono" :disabled="!canManage" />
            </div>
          </div>

          <div class="bchecks">
            <label class="bchk">
              <input v-model="aiAllowChat" type="checkbox" :disabled="!canManage" />
              <span>Разрешить ответы в чат (send_chat)</span>
            </label>
            <label class="bchk">
              <input v-model="aiAllowCommands" type="checkbox" :disabled="!canManage" />
              <span>Разрешить игровые действия и команды</span>
            </label>
          </div>
        </div>

        <div class="bsched__vis">
          <div class="bfield">
            <label>Системный промпт (характер ИИ-игроков)</label>
            <textarea v-model="aiSystemPrompt" class="binp barea" rows="4" :disabled="!canManage" />
          </div>

          <div class="bcurve">
            <div class="bcurve__meta">
              <span>Потрачено: <b class="mono">${{ aiSpentTotalUsd.toFixed(4) }} / ${{ Number(aiBudgetUsd || 2).toFixed(2) }}</b></span>
              <span>Сегодня: <b class="mono">${{ aiSpentTodayUsd.toFixed(4) }}</b> ({{ aiRequestsToday }} запр.)</span>
            </div>
            <div class="bkpi__bar"><i :style="{ width: `${aiBudgetPct}%` }" /></div>
            <div class="bhint">
              Токены сегодня: <b class="mono">{{ aiTokensToday.toLocaleString('ru-RU') }} / {{ aiDailyTokenLimit.toLocaleString('ru-RU') }}</b>
              · Движок: <b class="mono">{{ aiEngine }}</b>
              · Память: <b class="mono">{{ aiMemoriesCount }}</b>
              · Навыков: <b class="mono">{{ aiSkills.length }}</b>
            </div>
            <div v-if="aiEnabled && aiHasKey && aiBlockedReason" class="balert balert--warn" style="margin-top:6px">
              <b>ИИ сейчас не работает</b>
              <span>{{ aiBlockedReason }}</span>
            </div>
            <div v-if="aiSkills.length" class="bhint" style="margin-top:4px">
              Навыки ИИ:
              <span v-for="sk in aiSkills.slice(0, 8)" :key="sk.name" class="btag mono" :title="`${sk.description} (автор: ${sk.author}, исп.: ${sk.uses})`" style="margin-left:4px">
                {{ sk.name }} ({{ sk.uses }})
              </span>
            </div>
            <div v-if="aiLastError" class="bhint" style="color:#fca5a5">Последняя ошибка API: {{ aiLastError }}</div>
          </div>

          <div class="bsched__foot">
            <div v-if="aiActions.length" class="bsched__log" style="flex:1">
              <div class="bsched__log-title">Последние решения DeepSeek</div>
              <div class="bsched__events">
                <div v-for="(ev, i) in aiActions.slice(0, 5)" :key="i" class="bsched__ev">
                  <span class="bchat__ts mono">{{ ev.ts }}</span>
                  <span>{{ ev.text }}</span>
                </div>
              </div>
            </div>
            <button
              v-if="canManage"
              type="button"
              class="bbtn bbtn--primary"
              :disabled="aiSaving"
              @click="handleSaveAi()"
            >
              {{ aiSaving ? 'Сохраняем…' : 'Сохранить ИИ' }}
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.bots-page { display: flex; flex-direction: column; gap: 1rem; padding-bottom: 2.5rem; }
.mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }

/* HERO */
.bhero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1.25rem 1.35rem;
  border-radius: 18px;
  background:
    radial-gradient(640px 220px at 0% 0%, rgba(139, 92, 246, 0.2), transparent 68%),
    radial-gradient(480px 180px at 100% 0%, rgba(52, 211, 153, 0.11), transparent 65%),
    rgba(15, 18, 30, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
}
.bhero__crumbs { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; margin-bottom: 0.45rem; }
.bhero h1 { margin: 0 0 0.25rem; font-size: 1.5rem; font-weight: 800; letter-spacing: -0.025em; color: #f8fafc; }
.bhero__sub { margin: 0; font-size: 0.82rem; color: #94a3b8; max-width: 720px; line-height: 1.45; }
.bhero__acts { display: flex; gap: 0.55rem; flex-wrap: wrap; align-items: center; }

.bchip {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.15rem 0.5rem;
  border-radius: 6px;
  background: rgba(139, 92, 246, 0.16);
  border: 1px solid rgba(139, 92, 246, 0.32);
  color: #ddd6fe;
}
.bchip--ai { background: rgba(56, 189, 248, 0.14); border-color: rgba(56, 189, 248, 0.3); color: #bae6fd; }
.blive {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #6ee7b7;
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.1);
  border: 1px solid rgba(52, 211, 153, 0.24);
}
.blive i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.85);
}
.blive.is-off { color: #fca5a5; background: rgba(239, 68, 68, 0.12); border-color: rgba(248, 113, 113, 0.3); }
.blive.is-off i { background: #f87171; box-shadow: none; }

.balert {
  padding: 0.8rem 1rem;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  font-size: 0.82rem;
}
.balert--warn {
  background: rgba(245, 158, 11, 0.11);
  border: 1px solid rgba(245, 158, 11, 0.34);
  color: #fde68a;
}

/* KPI */
.bkpi {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}
.bkpi__card {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.9rem 1rem;
  border-radius: 15px;
  background: rgba(15, 18, 30, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.07);
}
.bkpi__icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.bkpi__icon svg { width: 20px; height: 20px; }
.bkpi__icon--emerald { background: rgba(52, 211, 153, 0.12); border: 1px solid rgba(52, 211, 153, 0.24); color: #6ee7b7; }
.bkpi__icon--violet { background: rgba(139, 92, 246, 0.14); border: 1px solid rgba(139, 92, 246, 0.26); color: #c4b5fd; }
.bkpi__icon--sky { background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.24); color: #7dd3fc; }
.bkpi__icon--amber { background: rgba(245, 158, 11, 0.14); border: 1px solid rgba(245, 158, 11, 0.3); color: #fcd34d; }
.bkpi__body { display: flex; flex-direction: column; gap: 0.14rem; min-width: 0; flex: 1; }
.bkpi__lbl { font-size: 0.64rem; text-transform: uppercase; letter-spacing: 0.07em; color: #64748b; font-weight: 700; }
.bkpi__val { font-size: 1.15rem; font-weight: 800; color: #f8fafc; line-height: 1.2; }
.bkpi__val small { font-size: 0.74rem; color: #64748b; font-weight: 600; }
.bkpi__val.is-ok { color: #34d399; }
.bkpi__val.is-warn { color: #fbbf24; }
.bkpi__val.is-off { color: #f87171; }
.bkpi__val.is-muted { color: #94a3b8; }
.bkpi__row { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.bkpi__bar { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; margin-top: 3px; }
.bkpi__bar i { display: block; height: 100%; background: linear-gradient(90deg, #8b5cf6, #34d399); border-radius: 999px; transition: width 0.25s ease; }

/* MODE TABS */
.btabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.bseg-tabs {
  display: inline-flex;
  padding: 3px;
  border-radius: 12px;
  background: rgba(9, 11, 18, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.07);
  gap: 2px;
  flex-wrap: wrap;
}
.bseg-tabs button {
  padding: 0.44rem 0.85rem;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  transition: background 0.16s, color 0.16s;
}
.bseg-tabs button:hover { color: #e2e8f0; }
.bseg-tabs button.is-on {
  background: rgba(139, 92, 246, 0.22);
  color: #f5f3ff;
  box-shadow: inset 0 0 0 1px rgba(167, 139, 250, 0.38);
}
.bseg-tabs button span.mono {
  font-size: 0.65rem;
  padding: 0.06rem 0.36rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.09);
}
.btab-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
.btab-dot.is-on { background: #34d399; box-shadow: 0 0 7px rgba(52, 211, 153, 0.75); }
.btab-dot.is-off { background: #475569; }
.btabs-meta { display: flex; gap: 0.9rem; font-size: 0.73rem; color: #94a3b8; flex-wrap: wrap; }

/* WORKSPACE */
.bgrid {
  display: grid;
  grid-template-columns: 350px minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}
.bright { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }

.bpanel {
  padding: 1.05rem;
  border-radius: 16px;
  background: rgba(15, 18, 30, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.07);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}
.bpanel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
}
.bpanel__head h2 { margin: 0; font-size: 0.98rem; font-weight: 800; color: #f1f5f9; display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
.bcount {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.12rem 0.45rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  color: #94a3b8;
}
.btag { font-size: 0.7rem; padding: 0.18rem 0.5rem; border-radius: 7px; background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.06); color: #cbd5e1; }
.bsearch-wrap { width: 220px; max-width: 100%; }

.bfield { display: flex; flex-direction: column; gap: 0.35rem; }
.bfield label { font-size: 0.73rem; font-weight: 700; color: #cbd5e1; }
.brow2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.55rem; }
.brow3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.55rem; }

.bpresets { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-bottom: 0.2rem; }
.bpreset {
  padding: 0.28rem 0.6rem;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.03);
  color: #cbd5e1;
  font-size: 0.73rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.bpreset:hover:not(:disabled) { background: rgba(255, 255, 255, 0.07); }
.bpreset.is-on {
  border-color: rgba(167, 139, 250, 0.5);
  background: rgba(139, 92, 246, 0.2);
  color: #f5f3ff;
}

.bseg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  padding: 3px;
  border-radius: 10px;
  background: rgba(7, 9, 16, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.07);
}
.bseg button {
  padding: 0.38rem 0.5rem;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}
.bseg button.is-on { background: rgba(139, 92, 246, 0.24); color: #f5f3ff; }

.binp {
  width: 100%;
  padding: 0.5rem 0.72rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(7, 9, 16, 0.84);
  color: #f8fafc;
  font-size: 0.81rem;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.binp:focus { outline: none; border-color: rgba(167, 139, 250, 0.55); box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.12); }
.binp--sm { padding: 0.36rem 0.65rem; font-size: 0.76rem; }
.barea { resize: vertical; line-height: 1.5; }
.bhint { font-size: 0.72rem; color: #94a3b8; line-height: 1.4; }

.bchecks { display: flex; flex-direction: column; gap: 0.42rem; }
.bchk { display: flex; align-items: center; gap: 0.5rem; font-size: 0.78rem; color: #cbd5e1; cursor: pointer; }

/* BUTTONS */
.bbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.38rem;
  padding: 0.5rem 0.9rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.045);
  color: #f8fafc;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, filter 0.15s;
}
.bbtn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.095); }
.bbtn:disabled { opacity: 0.45; cursor: not-allowed; }
.bbtn--primary {
  background: linear-gradient(135deg, #8b5cf6, #6d28d9);
  border-color: rgba(196, 181, 253, 0.42);
  box-shadow: 0 6px 18px rgba(109, 40, 217, 0.3);
}
.bbtn--primary:hover:not(:disabled) { filter: brightness(1.08); }
.bbtn--danger {
  background: rgba(239, 68, 68, 0.14);
  border-color: rgba(248, 113, 113, 0.36);
  color: #fecaca;
}
.bbtn--danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.24); }
.bbtn--xs { padding: 0.26rem 0.56rem; font-size: 0.72rem; border-radius: 8px; }
.bbtn--full { width: 100%; }
.bbtn--neuro {
  text-decoration: none;
  background: linear-gradient(135deg, rgba(139, 92, 246, 0.26), rgba(56, 189, 248, 0.16));
  border-color: rgba(167, 139, 250, 0.48);
  color: #f5f3ff;
  box-shadow: 0 6px 20px rgba(139, 92, 246, 0.2);
}
.bbtn--neuro svg { width: 16px; height: 16px; }
.bbtn--neuro:hover { filter: brightness(1.12); }

/* SESSIONS TABLE */
.bempty { padding: 1.5rem; text-align: center; color: #94a3b8; font-size: 0.83rem; }
.btable-wrap { overflow-x: auto; max-height: 360px; overflow-y: auto; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.05); background: rgba(7, 9, 16, 0.55); }
.btable { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
.btable th, .btable td { padding: 0.52rem 0.68rem; text-align: left; border-bottom: 1px solid rgba(255, 255, 255, 0.05); }
.btable th {
  position: sticky;
  top: 0;
  background: #0d111d;
  font-size: 0.67rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #64748b;
  z-index: 1;
}
.btable tbody tr { cursor: pointer; transition: background 0.12s; }
.btable tbody tr:hover { background: rgba(255, 255, 255, 0.04); }
.btable tbody tr.is-sel { background: rgba(139, 92, 246, 0.15); }
.bnick-cell { display: flex; align-items: center; gap: 0.35rem; color: #f8fafc; }
.bdim { color: #94a3b8; font-size: 0.74rem; }
.btool-txt { color: #e2e8f0; }
.bblk-txt { color: #64748b; }
.bright-cell { text-align: right; }

.bobs {
  font-size: 0.6rem;
  font-weight: 800;
  padding: 0.08rem 0.34rem;
  border-radius: 5px;
  background: rgba(56, 189, 248, 0.16);
  color: #7dd3fc;
}
.bai-tag {
  font-size: 0.6rem;
  font-weight: 800;
  padding: 0.08rem 0.36rem;
  border-radius: 5px;
  background: rgba(139, 92, 246, 0.22);
  color: #ddd6fe;
  border: 1px solid rgba(167, 139, 250, 0.34);
}

.bstatus { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.71rem; font-weight: 700; padding: 0.16rem 0.5rem; border-radius: 999px; white-space: nowrap; }
.bstatus.is-online, .bstatus.is-emerald { background: rgba(52, 211, 153, 0.14); color: #6ee7b7; }
.bstatus.is-sky { background: rgba(56, 189, 248, 0.14); color: #7dd3fc; }
.bstatus.is-violet { background: rgba(167, 139, 250, 0.16); color: #ddd6fe; }
.bstatus.is-amber { background: rgba(245, 158, 11, 0.16); color: #fcd34d; }
.bstatus.is-cyan { background: rgba(34, 211, 238, 0.14); color: #67e8f9; }
.bstatus.is-lime { background: rgba(132, 204, 22, 0.15); color: #bef264; }
.bstatus.is-pink { background: rgba(232, 121, 249, 0.15); color: #f5d0fe; }
.bstatus.is-combat { background: rgba(239, 68, 68, 0.2); color: #fecaca; }
.bstatus.is-off { background: rgba(239, 68, 68, 0.14); color: #fca5a5; }

/* CHAT CONSOLE */
.bchat {
  height: 260px;
  overflow-y: auto;
  padding: 0.8rem;
  border-radius: 12px;
  background: #070910;
  border: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.79rem;
}
.bchat__empty { margin: auto; color: #64748b; text-align: center; }
.bchat__line { display: flex; gap: 0.55rem; line-height: 1.45; }
.bchat__ts { color: #475569; font-size: 0.7rem; flex-shrink: 0; }
.bchat__line.is-bot_sent .bchat__txt { color: #c4b5fd; }
.bchat__line.is-status .bchat__txt { color: #6ee7b7; }
.bchat__line.is-player_chat .bchat__txt { color: #fde68a; }
.bchat__line.is-chat .bchat__txt { color: #e2e8f0; }

.bchat-form { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.bchat-sel { width: 175px; flex-shrink: 0; }
.bchat-inp { flex: 1; min-width: 180px; }

.bquick { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; font-size: 0.73rem; color: #64748b; }
.bquick__btn {
  padding: 0.22rem 0.55rem;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.035);
  color: #cbd5e1;
  font-size: 0.72rem;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.bquick__btn:hover { background: rgba(139, 92, 246, 0.2); color: #fff; }

/* SCHEDULE & AI */
.bsched__head-r { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; }
.bsched__grid { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 1rem; align-items: start; }
.bsched__vis { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; }
.bsched__form { display: flex; flex-direction: column; gap: 0.7rem; min-width: 0; }
.bsched__lbl-row { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.bsched__foot { display: flex; align-items: flex-end; gap: 0.65rem; flex-wrap: wrap; }

.bcurve {
  padding: 0.85rem 0.95rem;
  border-radius: 13px;
  background: rgba(7, 9, 16, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.bcurve__meta { display: flex; gap: 1rem; flex-wrap: wrap; font-size: 0.75rem; color: #94a3b8; }
.bcurve__meta b { color: #f8fafc; }
.bcurve__svg { width: 100%; height: 130px; display: block; }
.bcurve__axis { display: flex; justify-content: space-between; font-size: 0.68rem; color: #64748b; }

.bsched__log {
  padding: 0.75rem 0.85rem;
  border-radius: 13px;
  background: rgba(7, 9, 16, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}
.bsched__log-title { font-size: 0.66rem; text-transform: uppercase; letter-spacing: 0.07em; color: #64748b; font-weight: 700; }
.bsched__events { display: flex; flex-direction: column; gap: 0.28rem; font-size: 0.76rem; color: #cbd5e1; }
.bsched__ev { display: flex; gap: 0.5rem; }

@media (max-width: 1060px) {
  .bkpi { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bgrid, .bsched__grid { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .bkpi, .brow3 { grid-template-columns: 1fr; }
  .bchat-sel { width: 100%; }
}
</style>
