<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { authState, hasPermission } from '../../stores/authStore'
import { activeServer } from '../../stores/serverStore'
import {
  botChatStreamUrl,
  broadcastBotMessage,
  getBotPool,
  kickSingleBot,
  sendBotMessage,
  spawnBotPool,
  stopAllBotPool,
} from '../../services/adminApi'
import { toastError, toastSuccess } from '../../services/toast'

const canManage = computed(() => hasPermission('bots.manage'))

const loading = ref(true)
const serviceOnline = ref(false)
const serviceDetail = ref('')
const activeCount = ref(0)
const maxBots = ref(50)
const rssMb = ref(0)
const bots = ref([])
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
const jitter = ref(true)
const spawning = ref(false)
const stoppingAll = ref(false)

// Chat & command console
const selectedBot = ref('') // '' = auto-pick first or '__all__' for broadcast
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

const parsedCustomNicks = computed(() =>
  customNickText.value
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
)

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
    activeCount.value = Number(data.active || 0)
    maxBots.value = Number(data.max_bots || 50)
    rssMb.value = Number(data.rss_mb || 0)
    bots.value = Array.isArray(data.bots) ? data.bots : []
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
      jitter: jitter.value,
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

function fmtTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return ''
  }
}

watch(
  () => activeServer.value?.slug,
  (slug) => {
    if (slug === 'skyblock') {
      targetHost.value = '127.0.0.1'
      targetPort.value = 25570
    }
  },
  { immediate: true }
)

onMounted(() => {
  refreshPool()
  connectWs()
  pollTimer = setInterval(() => refreshPool(true), 4000)
})

onBeforeUnmount(() => {
  destroyed = true
  clearInterval(pollTimer)
  clearTimeout(wsReconnectTimer)
  if (ws) {
    try { ws.close() } catch { /* ignore */ }
  }
})
</script>

<template>
  <div class="bots-page">
    <!-- Header & Live Metrics -->
    <header class="bhead">
      <div>
        <h1>Нагрузочные боты</h1>
        <p class="bhead__sub">
          Rust-пул реальных клиентов Minecraft (до {{ maxBots }} сессий в одном процессе, лимит 500 МБ RAM).
        </p>
      </div>

      <div class="bhead__acts">
        <button type="button" class="bbtn" @click="refreshPool()">Обновить</button>
        <button
          v-if="canManage && activeCount > 0"
          type="button"
          class="bbtn bbtn--danger"
          :disabled="stoppingAll"
          @click="handleStopAll"
        >
          {{ stoppingAll ? 'Отключаем...' : `Отключить всех (${activeCount})` }}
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
        <span class="bkpi__lbl">Статус службы</span>
        <strong class="bkpi__val" :class="serviceOnline ? 'is-ok' : 'is-off'">
          {{ serviceOnline ? '● Активна' : '○ Остановлена' }}
        </strong>
      </div>

      <div class="bkpi__card">
        <span class="bkpi__lbl">Активные боты</span>
        <strong class="bkpi__val mono">{{ activeCount }} <small>/ {{ maxBots }}</small></strong>
      </div>

      <div class="bkpi__card">
        <span class="bkpi__lbl">Память процесса (RSS)</span>
        <strong class="bkpi__val mono">{{ rssMb.toFixed(1) }} МБ <small>/ 500 МБ</small></strong>
        <div class="bkpi__bar"><i :style="{ width: `${ramPct}%` }" /></div>
      </div>

      <div class="bkpi__card">
        <span class="bkpi__lbl">Поток чата (WebSocket)</span>
        <strong class="bkpi__val" :class="wsConnected ? 'is-ok' : 'is-muted'">
          {{ wsConnected ? '● Подключён' : '○ Ожидание' }}
        </strong>
      </div>
    </section>

    <!-- Main 2-Column Workspace -->
    <div class="bgrid">
      <!-- Left: Spawn Controller -->
      <section class="bpanel">
        <div class="bpanel__head">
          <h2>Запуск ботов</h2>
          <span v-if="!canManage" class="btag">Только просмотр</span>
        </div>

        <!-- Target presets -->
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

        <!-- Nickname mode switch -->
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
            rows="6"
            placeholder="По одному нику на строку (можно Ник:Пароль):&#10;TestBot_01&#10;TestBot_02:MyPass123&#10;TestBot_03"
            :disabled="!canManage"
          />
          <small class="bhint">
            Если аккаунты есть в базе VoidRP и включены авто-билеты — боты войдут на SkyBlock мгновенно без окна авторизации.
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
            <span>Автосоздавать тестовый аккаунт в БД (для любых ников)</span>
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
          {{ spawning ? 'Запускаем волну...' : 'Запустить ботов' }}
        </button>
      </section>

      <!-- Right: Active Bots Table + Live Chat Console -->
      <div class="bright">
        <!-- Active Bots -->
        <section class="bpanel">
          <div class="bpanel__head">
            <h2>Активные сессии ({{ bots.length }})</h2>
            <small class="bhint">Нажмите на бота, чтобы писать от его имени</small>
          </div>

          <div v-if="!bots.length" class="bempty">
            Нет подключённых ботов. Задайте ники слева и нажмите «Запустить ботов».
          </div>

          <div v-else class="btable-wrap">
            <table class="btable">
              <thead>
                <tr>
                  <th>Ник</th>
                  <th>Статус</th>
                  <th>Сервер</th>
                  <th>Координаты</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="b in bots"
                  :key="b.nick"
                  :class="{ 'is-sel': selectedBot === b.nick }"
                  @click="selectedBot = b.nick"
                >
                  <td class="mono">
                    <b>{{ b.nick }}</b>
                    <span v-if="b.is_observer" class="bobs" title="Слушает общий чат для админки">Observer</span>
                  </td>
                  <td>
                    <span class="bstatus" :class="`is-${b.status}`">{{ b.status }}</span>
                  </td>
                  <td class="mono bdim">{{ b.target }}</td>
                  <td class="mono bdim">{{ b.x }}, {{ b.y }}, {{ b.z }}</td>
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
              placeholder="Сообщение в чат или /команда..."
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
  </div>
</template>

<style scoped>
.bots-page { display: flex; flex-direction: column; gap: 1.15rem; }
.mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }

.bhead {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.bhead h1 { margin: 0 0 0.25rem; font-size: 1.4rem; font-weight: 800; }
.bhead__sub { margin: 0; font-size: 0.85rem; color: var(--text-muted, #94a3b8); }
.bhead__acts { display: flex; gap: 0.55rem; flex-wrap: wrap; }

.balert {
  padding: 0.85rem 1rem;
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  font-size: 0.84rem;
}
.balert--warn {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.35);
  color: #fde68a;
}

.bkpi {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.85rem;
}
.bkpi__card {
  padding: 0.9rem 1rem;
  border-radius: 13px;
  background: rgba(17, 20, 32, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.bkpi__lbl { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; font-weight: 700; }
.bkpi__val { font-size: 1.12rem; font-weight: 800; color: #f8fafc; }
.bkpi__val small { font-size: 0.78rem; color: #64748b; font-weight: 600; }
.bkpi__val.is-ok { color: #34d399; }
.bkpi__val.is-off { color: #f87171; }
.bkpi__val.is-muted { color: #94a3b8; }
.bkpi__bar { height: 4px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; margin-top: 2px; }
.bkpi__bar i { display: block; height: 100%; background: linear-gradient(90deg, #8b5cf6, #34d399); border-radius: 999px; transition: width 0.25s ease; }

.bgrid {
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}
.bright { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }

.bpanel {
  padding: 1.1rem;
  border-radius: 14px;
  background: rgba(17, 20, 32, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}
.bpanel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.bpanel__head h2 { margin: 0; font-size: 0.98rem; font-weight: 800; }
.btag { font-size: 0.72rem; padding: 0.18rem 0.5rem; border-radius: 6px; background: rgba(255, 255, 255, 0.07); color: #cbd5e1; }

.bfield { display: flex; flex-direction: column; gap: 0.35rem; }
.bfield label { font-size: 0.76rem; font-weight: 700; color: #cbd5e1; }
.brow2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; }

.bpresets { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-bottom: 0.25rem; }
.bpreset {
  padding: 0.3rem 0.6rem;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.03);
  color: #cbd5e1;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}
.bpreset.is-on {
  border-color: rgba(168, 85, 247, 0.55);
  background: rgba(139, 92, 246, 0.2);
  color: #fff;
}

.bseg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: rgba(9, 11, 18, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.bseg button {
  padding: 0.4rem 0.5rem;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}
.bseg button.is-on {
  background: rgba(139, 92, 246, 0.26);
  color: #fff;
}

.binp {
  width: 100%;
  padding: 0.52rem 0.72rem;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(9, 11, 18, 0.85);
  color: #f8fafc;
  font-size: 0.83rem;
}
.binp:focus { outline: none; border-color: rgba(168, 85, 247, 0.55); }
.barea { resize: vertical; line-height: 1.5; }
.bhint { font-size: 0.73rem; color: #94a3b8; line-height: 1.4; }

.bchecks { display: flex; flex-direction: column; gap: 0.45rem; }
.bchk { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8rem; color: #cbd5e1; cursor: pointer; }

.bbtn {
  padding: 0.52rem 0.92rem;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: #f8fafc;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, opacity 0.15s;
}
.bbtn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); }
.bbtn:disabled { opacity: 0.45; cursor: not-allowed; }
.bbtn--primary {
  background: linear-gradient(135deg, #8b5cf6, #6d28d9);
  border-color: rgba(192, 132, 252, 0.45);
}
.bbtn--primary:hover:not(:disabled) { filter: brightness(1.08); }
.bbtn--danger {
  background: rgba(239, 68, 68, 0.16);
  border-color: rgba(248, 113, 113, 0.4);
  color: #fecaca;
}
.bbtn--xs { padding: 0.28rem 0.58rem; font-size: 0.74rem; }
.bbtn--full { width: 100%; }

.bempty { padding: 1.4rem; text-align: center; color: #94a3b8; font-size: 0.84rem; }
.btable-wrap { overflow-x: auto; max-height: 300px; overflow-y: auto; }
.btable { width: 100%; border-collapse: collapse; font-size: 0.81rem; }
.btable th, .btable td { padding: 0.5rem 0.6rem; text-align: left; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.btable th { font-size: 0.71rem; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; }
.btable tbody tr { cursor: pointer; transition: background 0.12s; }
.btable tbody tr:hover { background: rgba(255, 255, 255, 0.04); }
.btable tbody tr.is-sel { background: rgba(139, 92, 246, 0.16); }
.bdim { color: #94a3b8; font-size: 0.76rem; }
.bright-cell { text-align: right; }
.bobs {
  margin-left: 0.4rem;
  font-size: 0.66rem;
  padding: 0.08rem 0.36rem;
  border-radius: 5px;
  background: rgba(56, 189, 248, 0.18);
  color: #7dd3fc;
}
.bstatus { font-size: 0.73rem; font-weight: 700; padding: 0.14rem 0.45rem; border-radius: 6px; }
.bstatus.is-online { background: rgba(34, 197, 94, 0.16); color: #86efac; }
.bstatus.is-connecting { background: rgba(245, 158, 11, 0.16); color: #fde68a; }
.bstatus.is-disconnected { background: rgba(239, 68, 68, 0.16); color: #fca5a5; }

.bchat {
  height: 240px;
  overflow-y: auto;
  padding: 0.75rem;
  border-radius: 10px;
  background: #070910;
  border: 1px solid rgba(255, 255, 255, 0.07);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.8rem;
}
.bchat__empty { margin: auto; color: #64748b; text-align: center; }
.bchat__line { display: flex; gap: 0.55rem; line-height: 1.45; }
.bchat__ts { color: #64748b; font-size: 0.72rem; flex-shrink: 0; }
.bchat__line.is-bot_sent .bchat__txt { color: #c4b5fd; }
.bchat__line.is-status .bchat__txt { color: #86efac; }
.bchat__line.is-chat .bchat__txt { color: #e2e8f0; }

.bchat-form { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.bchat-sel { width: 175px; flex-shrink: 0; }
.bchat-inp { flex: 1; min-width: 180px; }

.bquick { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; font-size: 0.75rem; color: #94a3b8; }
.bquick__btn {
  padding: 0.22rem 0.55rem;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  color: #cbd5e1;
  font-size: 0.74rem;
  cursor: pointer;
}
.bquick__btn:hover { background: rgba(139, 92, 246, 0.2); color: #fff; }

@media (max-width: 1020px) {
  .bkpi { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .bgrid { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .bkpi { grid-template-columns: 1fr; }
  .bchat-sel { width: 100%; }
}
</style>
