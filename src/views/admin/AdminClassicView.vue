<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { authState } from '../../stores/authStore'
import { activeServer, fetchServers } from '../../stores/serverStore'
import { updateServer } from '../../services/adminServersApi'
import { runRconCommand } from '../../services/adminServerOpsApi'
import { toastError, toastSuccess } from '../../services/toast'

const MODULES = [
  { key: 'automine', title: 'Авто-шахта (/warp mine)', desc: 'Автоматический сброс руд каждые 5 минут (VoidRpClassic).', group: 'Игровые механики', live: true, reloadCmd: 'mine reset', reloadLabel: 'Сбросить' },
  { key: 'salary', title: 'Зарплата за онлайн', desc: 'Выдача монет каждые 10 минут активным игрокам (VoidRpClassic).', group: 'Игровые механики', live: true },
  { key: 'chat_games', title: 'Чат-игры', desc: 'Математические примеры, слова и викторина каждые 7 минут.', group: 'Игровые механики', live: true, reloadCmd: 'chatgame', reloadLabel: 'Запустить' },
  { key: 'drop_clear', title: 'Очистка дропа', desc: 'Предупреждение и очистка лежащих предметов каждые 10 минут.', group: 'Игровые механики', live: true, reloadCmd: 'classic clear', reloadLabel: 'Очистить' },
  { key: 'pvp_antirelog', title: 'PvP анти-релог', desc: 'Запрет выхода и телепортов во время боя.', group: 'Игровые механики', live: true },
  { key: 'marry', title: 'Свадьбы (/marry)', desc: 'Браки, телепорт к партнёру и поцелуи.', group: 'Игровые механики', live: true },
  { key: 'hints', title: 'Персональные подсказки (/hints)', desc: 'Русские мини-памятки при использовании приватов, /shop, /ah, /clan и чата.', group: 'Игровые механики', live: true },
  { key: 'fun_commands', title: 'Рофл-команды привилегий (/don)', desc: 'Безопасные фан-команды (/rainbow, /glow, /flash, /paytroll, /lifttroll и др.) с кулдаунами.', group: 'Игровые механики', live: true },
  { key: 'shop', title: 'Магазин (/shop)', desc: 'Русский GUI-магазин EconomyShopGUI + Vault.', group: 'Экономика и социалка', pluginName: 'EconomyShopGUI', reloadCmd: 'sreload', reloadLabel: 'Reload', configPath: 'plugins/EconomyShopGUI' },
  { key: 'auction', title: 'Аукцион (/ah)', desc: 'Торговля между игроками через AuctionHouse (1.21.4).', group: 'Экономика и социалка', pluginName: 'AuctionHouse', reloadCmd: 'plugman reload AuctionHouse', reloadLabel: 'Reload', configPath: 'plugins/AuctionHouse' },
  { key: 'crates', title: 'Кейсы (/crates)', desc: 'Кейс за голосование VoteCrate и награды (CrazyCrates).', group: 'Экономика и социалка', pluginName: 'CrazyCrates', reloadCmd: 'crazycrates reload', reloadLabel: 'Reload', configPath: 'plugins/CrazyCrates/crates' },
  { key: 'clans', title: 'Кланы (/clan)', desc: 'Создание кланов, клановый чат и статистика (SimpleClans).', group: 'Экономика и социалка', pluginName: 'SimpleClans', reloadCmd: 'clan admin reload', reloadLabel: 'Reload', configPath: 'plugins/SimpleClans' },
  { key: 'rtp', title: 'Рандомный телепорт (/rtp)', desc: 'Безопасный телепорт в радиусе 4000 блоков (Simple_RTP).', group: 'Мир и доступ', pluginName: 'Simple_RTP', reloadCmd: 'rtpreload', reloadLabel: 'Reload', configPath: 'plugins/Simple_RTP' },
  { key: 'bedrock', title: 'Вход с телефонов (Bedrock)', desc: 'GeyserMC + Floodgate на UDP-порту 19132 (Java 1.8–26.4 + мобилки).', group: 'Мир и доступ', configPath: 'plugins/Geyser-Spigot' },
]

const LIVE_CLASSIC_KEYS = new Set(MODULES.filter((m) => m.live).map((m) => m.key))

const modules = ref({})
const savingKey = ref('')
const runningAction = ref('')
const toast = ref('')
const error = ref('')

// Live VoidRpClassic settings (loaded via /classic dump)
const liveSettings = ref({
  salary_base: 2000,
  chatgame_reward: 10000,
  pvp_seconds: 15,
  hint_cooldown_seconds: 180,
  mine_diamond_permille: 12,
  mine_emerald_permille: 6,
  boost_mult: 1,
  boost_left_min: 0,
  online: 0,
})
const savingSettings = ref(false)

// Host / Game Master panel
const gmPlayer = ref('')
const gmMoney = ref(10000)
const gmKeys = ref(1)
const gmKit = ref('start')
const announceTitle = ref('')
const announceSub = ref('')

const groups = computed(() => {
  const map = new Map()
  for (const m of MODULES) {
    if (!map.has(m.group)) map.set(m.group, [])
    map.get(m.group).push(m)
  }
  return Array.from(map.entries())
})

function syncFromServer() {
  const cur = activeServer.value?.features || {}
  const next = {}
  for (const m of MODULES) {
    next[m.key] = cur[`classic_${m.key}`] !== false
  }
  modules.value = next
}

async function fetchLiveDump() {
  if (!authState.accessToken) return
  try {
    const res = await runRconCommand(authState.accessToken, 'classic dump')
    const raw = String(res?.output || res?.result || res || '').trim()
    const match = raw.match(/\{[\s\S]*\}/)
    if (match) {
      const parsed = JSON.parse(match[0])
      liveSettings.value = { ...liveSettings.value, ...parsed }
    }
  } catch {
    // non-fatal if server is restarting
  }
}

watch(() => activeServer.value?.slug, () => { syncFromServer(); fetchLiveDump() }, { immediate: true })
watch(() => activeServer.value?.features, syncFromServer, { deep: true })
onMounted(fetchLiveDump)

async function execRcon(cmd, label) {
  runningAction.value = cmd
  error.value = ''
  try {
    await runRconCommand(authState.accessToken, cmd)
    toast.value = `Выполнено: ${label}`
    toastSuccess(`Выполнено: ${label}`)
    if (cmd.startsWith('classic boost') || cmd.startsWith('classic set')) {
      setTimeout(fetchLiveDump, 400)
    }
  } catch (e) {
    const msg = e?.message || `Ошибка RCON (${cmd})`
    error.value = msg
    toastError(msg)
  } finally {
    runningAction.value = ''
  }
}

async function toggleModule(mod) {
  const srv = activeServer.value
  if (!srv) return
  const key = mod.key
  const prev = !!modules.value[key]
  modules.value[key] = !prev
  savingKey.value = key
  error.value = ''
  toast.value = ''
  try {
    const nextFeatures = {
      ...(srv.features || {}),
      classic: true,
      [`classic_${key}`]: !!modules.value[key],
    }
    await updateServer(authState.accessToken, srv.id, { features: nextFeatures })
    if (LIVE_CLASSIC_KEYS.has(key)) {
      await runRconCommand(authState.accessToken, `classic toggle ${key} ${modules.value[key] ? 'on' : 'off'}`).catch(() => {})
    } else if (mod.pluginName) {
      const pmCmd = modules.value[key] ? `plugman enable ${mod.pluginName}` : `plugman disable ${mod.pluginName}`
      await runRconCommand(authState.accessToken, pmCmd).catch(() => {})
    }
    await fetchServers({ force: true })
    const msg = `Модуль «${mod.title}» ${modules.value[key] ? 'включён' : 'отключён'}`
    toast.value = msg
    toastSuccess(msg)
  } catch (e) {
    modules.value[key] = prev
    const msg = e?.message || 'Не удалось сохранить состояние модуля'
    error.value = msg
    toastError(msg)
  } finally {
    savingKey.value = ''
  }
}

async function saveLiveSettings() {
  savingSettings.value = true
  error.value = ''
  try {
    const keys = [
      'salary_base',
      'chatgame_reward',
      'pvp_seconds',
      'hint_cooldown_seconds',
      'mine_diamond_permille',
      'mine_emerald_permille',
    ]
    for (const k of keys) {
      const val = Number(liveSettings.value[k])
      if (Number.isFinite(val)) {
        await runRconCommand(authState.accessToken, `classic set ${k} ${Math.round(val)}`)
      }
    }
    toast.value = 'Настройки VoidRpClassic сохранены и применены на лету!'
    toastSuccess('Настройки применены без рестарта')
    await fetchLiveDump()
  } catch (e) {
    const msg = e?.message || 'Не удалось применить настройки'
    error.value = msg
    toastError(msg)
  } finally {
    savingSettings.value = false
  }
}

async function sendMoney() {
  const nick = gmPlayer.value.trim()
  if (!nick) return toastError('Введи ник игрока')
  await execRcon(`eco give ${nick} ${Math.max(1, Number(gmMoney.value) || 0)}`, `Выдано $${gmMoney.value} → ${nick}`)
}

async function sendKeys() {
  const nick = gmPlayer.value.trim()
  if (!nick) return toastError('Введи ник игрока')
  const count = Math.max(1, Math.min(64, Number(gmKeys.value) || 1))
  await execRcon(`crazycrates give v VoteCrate ${count} ${nick}`, `Выдано ${count} ключ(а) VoteCrate → ${nick}`)
}

async function sendKit() {
  const nick = gmPlayer.value.trim()
  if (!nick) return toastError('Введи ник игрока')
  await execRcon(`kit ${gmKit.value} ${nick}`, `Выдан /kit ${gmKit.value} → ${nick}`)
}

async function sendAnnouncement() {
  const t = announceTitle.value.trim()
  if (!t) return toastError('Введи заголовок объявления')
  const sub = announceSub.value.trim()
  await execRcon(`classic announce ${t}|${sub}`, 'Анонс на экран всем игрокам')
  announceTitle.value = ''
  announceSub.value = ''
}
</script>

<template>
  <div class="adm-classic">
    <div class="adm-classic__head">
      <div>
        <div class="adm-classic__badges">
          <span class="adm-pill adm-pill--ok">Онлайн: {{ liveSettings.online }}</span>
          <span v-if="liveSettings.boost_mult > 1" class="adm-pill adm-pill--gold">
            ✦ Счастливый час x{{ liveSettings.boost_mult }} ({{ liveSettings.boost_left_min }} мин)
          </span>
        </div>
        <h1 class="adm-classic__title">Пульт управления {{ activeServer?.name || 'Clasic Shkololo' }}</h1>
        <p class="adm-classic__sub">
          Живое управление модулями <code>VoidRpClassic v2.2</code>, параметрами экономики, ивентами и выдачей наград без перезапуска сервера.
        </p>
      </div>
      <div class="adm-classic__quick">
        <RouterLink to="/admin/mods" class="adm-btn">Плагины</RouterLink>
        <RouterLink to="/admin/game-perms" class="adm-btn">Права в игре</RouterLink>
        <RouterLink to="/admin/files" class="adm-btn">Конфиги</RouterLink>
        <RouterLink to="/admin/monitoring" class="adm-btn adm-btn--acc">Консоль</RouterLink>
      </div>
    </div>

    <div v-if="error" class="adm-alert adm-alert--err">{{ error }}</div>
    <div v-if="toast" class="adm-alert adm-alert--ok">{{ toast }}</div>

    <!-- 1. Game Master / Events Panel -->
    <section class="adm-panel-grid">
      <div class="adm-card">
        <h2 class="adm-card__title">⚡ Быстрые действия и ивенты</h2>
        <div class="adm-classic__ops">
          <button type="button" class="adm-btn adm-btn--acc" :disabled="!!runningAction" @click="execRcon('mine reset', 'Сброс авто-шахты')">⛏ Сбросить шахту</button>
          <button type="button" class="adm-btn" :disabled="!!runningAction" @click="execRcon('classic clear', 'Очистка дропа')">🧹 Очистить дроп</button>
          <button type="button" class="adm-btn" :disabled="!!runningAction" @click="execRcon('chatgame', 'Чат-игра')">🎮 Чат-игра</button>
          <button type="button" class="adm-btn" :disabled="!!runningAction" @click="execRcon('tab reload', 'TAB Reload')">📋 Reload TAB</button>
        </div>
        <div class="adm-divider" />
        <div class="adm-sublabel">Счастливый час (буст зарплаты всем игрокам):</div>
        <div class="adm-classic__ops">
          <button type="button" class="adm-btn adm-btn--gold" :disabled="!!runningAction" @click="execRcon('classic boost 2 30', 'Буст x2 на 30 мин')">✦ x2 на 30 мин</button>
          <button type="button" class="adm-btn adm-btn--gold" :disabled="!!runningAction" @click="execRcon('classic boost 2 60', 'Буст x2 на 60 мин')">✦ x2 на 60 мин</button>
          <button type="button" class="adm-btn adm-btn--gold" :disabled="!!runningAction" @click="execRcon('classic boost 3 30', 'Буст x3 на 30 мин')">🔥 x3 на 30 мин</button>
          <button v-if="liveSettings.boost_mult > 1" type="button" class="adm-btn adm-btn--danger" :disabled="!!runningAction" @click="execRcon('classic boost off', 'Остановка буста')">Стоп буст</button>
        </div>
      </div>

      <div class="adm-card">
        <h2 class="adm-card__title">🎁 Выдача игроку в 1 клик</h2>
        <div class="adm-row">
          <input v-model="gmPlayer" class="adm-input" placeholder="Ник игрока (например, mironoouv)" />
        </div>
        <div class="adm-row">
          <input v-model.number="gmMoney" type="number" class="adm-input adm-input--sm" placeholder="Сумма $" />
          <button type="button" class="adm-btn adm-btn--acc" :disabled="!!runningAction" @click="sendMoney">Выдать $</button>
          <input v-model.number="gmKeys" type="number" min="1" max="64" class="adm-input adm-input--xs" />
          <button type="button" class="adm-btn adm-btn--gold" :disabled="!!runningAction" @click="sendKeys">Ключи VoteCrate</button>
        </div>
        <div class="adm-row">
          <select v-model="gmKit" class="adm-input adm-input--sm">
            <option value="start">kit start</option>
            <option value="vip">kit vip</option>
            <option value="premium">kit premium</option>
            <option value="legend">kit legend</option>
          </select>
          <button type="button" class="adm-btn" :disabled="!!runningAction" @click="sendKit">Выдать кит</button>
        </div>
      </div>

      <div class="adm-card">
        <h2 class="adm-card__title">📢 Анонс на экран всем игрокам</h2>
        <div class="adm-row">
          <input v-model="announceTitle" class="adm-input" placeholder="Крупный заголовок (Title)" />
        </div>
        <div class="adm-row">
          <input v-model="announceSub" class="adm-input" placeholder="Подзаголовок (необязательно)" />
          <button type="button" class="adm-btn adm-btn--acc" :disabled="!!runningAction" @click="sendAnnouncement">Отправить</button>
        </div>
      </div>
    </section>

    <!-- 2. Live Parameters Editor -->
    <section class="adm-card">
      <div class="adm-card__head">
        <div>
          <h2 class="adm-card__title">🎛 Тонкие настройки механик (применяются на лету)</h2>
          <p class="adm-classic__sub">Изменяются сразу в <code>VoidRpClassic/config.yml</code> без перезагрузки сервера.</p>
        </div>
        <button type="button" class="adm-btn adm-btn--acc" :disabled="savingSettings" @click="saveLiveSettings">
          {{ savingSettings ? 'Сохраняем...' : '💾 Сохранить и применить' }}
        </button>
      </div>
      <div class="adm-settings-grid">
        <label class="adm-field">
          <span>Базовая зарплата ($ / 10 мин)</span>
          <input v-model.number="liveSettings.salary_base" type="number" class="adm-input" />
        </label>
        <label class="adm-field">
          <span>Приз в чат-игре ($)</span>
          <input v-model.number="liveSettings.chatgame_reward" type="number" class="adm-input" />
        </label>
        <label class="adm-field">
          <span>PvP анти-релог (сек)</span>
          <input v-model.number="liveSettings.pvp_seconds" type="number" class="adm-input" />
        </label>
        <label class="adm-field">
          <span>Кулдаун подсказок (сек)</span>
          <input v-model.number="liveSettings.hint_cooldown_seconds" type="number" class="adm-input" />
        </label>
        <label class="adm-field">
          <span>Алмазы в авто-шахте (‰ из 1000)</span>
          <input v-model.number="liveSettings.mine_diamond_permille" type="number" class="adm-input" />
        </label>
        <label class="adm-field">
          <span>Изумруды в авто-шахте (‰ из 1000)</span>
          <input v-model.number="liveSettings.mine_emerald_permille" type="number" class="adm-input" />
        </label>
      </div>
    </section>

    <!-- 3. Module Toggles & Direct Config/Reload Links -->
    <section v-for="[groupName, items] in groups" :key="groupName" class="adm-classic__group">
      <h2 class="adm-classic__gtitle">{{ groupName }}</h2>
      <div class="adm-classic__grid">
        <div
          v-for="m in items"
          :key="m.key"
          class="adm-modcard"
          :class="{ 'is-off': !modules[m.key] }"
        >
          <div class="adm-modcard__body">
            <div class="adm-modcard__name">{{ m.title }}</div>
            <div class="adm-modcard__desc">{{ m.desc }}</div>
            <div v-if="m.reloadCmd || m.configPath" class="adm-modcard__links">
              <button
                v-if="m.reloadCmd"
                type="button"
                class="adm-mini"
                :disabled="!!runningAction"
                @click="execRcon(m.reloadCmd, `${m.title}: ${m.reloadLabel}`)"
              >
                ↻ {{ m.reloadLabel }}
              </button>
              <RouterLink v-if="m.configPath" :to="`/admin/files?path=${encodeURIComponent(m.configPath)}`" class="adm-mini">
                📄 Конфиг
              </RouterLink>
            </div>
          </div>
          <button
            type="button"
            class="adm-toggle"
            :class="{ 'is-on': modules[m.key] }"
            :disabled="savingKey === m.key"
            @click="toggleModule(m)"
          >
            {{ modules[m.key] ? 'Вкл' : 'Выкл' }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.adm-classic { display: flex; flex-direction: column; gap: 1.2rem; }
.adm-classic__head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
  padding: 1.25rem 1.4rem; border-radius: 16px;
  background: linear-gradient(135deg, rgba(34, 197, 94, 0.14), rgba(14, 18, 28, 0.88));
  border: 1px solid rgba(34, 197, 94, 0.28);
}
.adm-classic__badges { display: flex; gap: 0.5rem; margin-bottom: 0.5rem; flex-wrap: wrap; }
.adm-pill { padding: 0.18rem 0.6rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; }
.adm-pill--ok { background: rgba(34, 197, 94, 0.2); color: #86efac; border: 1px solid rgba(34, 197, 94, 0.4); }
.adm-pill--gold { background: rgba(245, 158, 11, 0.2); color: #fde68a; border: 1px solid rgba(245, 158, 11, 0.45); }
.adm-classic__title { margin: 0 0 0.35rem; font-size: 1.35rem; font-weight: 800; color: #fff; }
.adm-classic__sub { margin: 0; font-size: 0.84rem; color: #a7b0c2; max-width: 680px; }
.adm-classic__quick, .adm-classic__ops { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.adm-panel-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap: 1rem; }
.adm-card {
  display: flex; flex-direction: column; gap: 0.75rem;
  padding: 1.1rem 1.25rem; border-radius: 16px;
  background: rgba(14, 18, 28, 0.82); border: 1px solid rgba(255, 255, 255, 0.08);
}
.adm-card__head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.adm-card__title { margin: 0; font-size: 0.98rem; font-weight: 700; color: #f8fafc; }
.adm-divider { height: 1px; background: rgba(255, 255, 255, 0.07); margin: 0.15rem 0; }
.adm-sublabel { font-size: 0.78rem; color: #94a3b8; }
.adm-row { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
.adm-input {
  flex: 1; min-width: 140px; padding: 0.46rem 0.75rem; border-radius: 10px; font-size: 0.84rem;
  background: rgba(9, 12, 18, 0.9); border: 1px solid rgba(255, 255, 255, 0.12); color: #f1f5f9;
}
.adm-input--sm { max-width: 150px; min-width: 110px; }
.adm-input--xs { max-width: 72px; min-width: 60px; }
.adm-settings-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 0.85rem; }
.adm-field { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.78rem; color: #94a3b8; }
.adm-btn {
  padding: 0.46rem 0.85rem; border-radius: 10px; font-size: 0.8rem; font-weight: 600; cursor: pointer;
  color: #e2e8f0; background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12);
  text-decoration: none; transition: 0.15s; white-space: nowrap;
}
.adm-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.12); color: #fff; }
.adm-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.adm-btn--acc { background: rgba(34, 197, 94, 0.2); border-color: rgba(34, 197, 94, 0.5); color: #bbf7d0; }
.adm-btn--gold { background: rgba(245, 158, 11, 0.18); border-color: rgba(245, 158, 11, 0.48); color: #fde68a; }
.adm-btn--danger { background: rgba(239, 68, 68, 0.18); border-color: rgba(239, 68, 68, 0.45); color: #fecaca; }
.adm-classic__gtitle { margin: 0 0 0.7rem; font-size: 0.82rem; text-transform: uppercase; letter-spacing: 0.08em; color: #8c96ab; }
.adm-classic__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 0.85rem; }
.adm-modcard {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 0.9rem;
  padding: 0.95rem 1.1rem; border-radius: 14px;
  background: rgba(16, 20, 30, 0.78); border: 1px solid rgba(255, 255, 255, 0.08);
  transition: opacity 0.15s, border-color 0.15s;
}
.adm-modcard.is-off { opacity: 0.55; }
.adm-modcard__name { font-size: 0.92rem; font-weight: 700; color: #f1f5f9; margin-bottom: 0.2rem; }
.adm-modcard__desc { font-size: 0.78rem; color: #94a3b8; line-height: 1.35; }
.adm-modcard__links { display: flex; gap: 0.4rem; margin-top: 0.55rem; flex-wrap: wrap; }
.adm-mini {
  padding: 0.22rem 0.55rem; border-radius: 8px; font-size: 0.72rem; font-weight: 600; cursor: pointer;
  color: #cbd5e1; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1);
  text-decoration: none;
}
.adm-mini:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
.adm-toggle {
  flex-shrink: 0; min-width: 58px; padding: 0.36rem 0.7rem; border-radius: 999px;
  font-size: 0.76rem; font-weight: 700; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.05); color: #94a3b8;
}
.adm-toggle.is-on { background: rgba(34, 197, 94, 0.2); border-color: rgba(34, 197, 94, 0.55); color: #86efac; }
.adm-alert { padding: 0.7rem 1rem; border-radius: 12px; font-size: 0.84rem; }
.adm-alert--err { background: rgba(239, 68, 68, 0.14); border: 1px solid rgba(239, 68, 68, 0.4); color: #fecaca; }
.adm-alert--ok { background: rgba(34, 197, 94, 0.14); border: 1px solid rgba(34, 197, 94, 0.4); color: #bbf7d0; }
</style>
