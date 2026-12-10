<script setup>
// VoidRP: Турнир стройки — пульт ведущего, участники, итоги и настройки одного сервера.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authState, hasPermission } from '../../stores/authStore'
import { toastError, toastSuccess } from '../../services/toast'
import {
  buildOverview, buildCommand, buildSettings, buildSaveSettings,
  buildRegistrations, buildAddRegistration, buildDelRegistration,
  buildContests, buildContest, buildDelContest,
} from '../../services/buildAdminApi'

const route = useRoute()
const router = useRouter()
const token = () => authState.accessToken
const canControl = computed(() => hasPermission('build.control'))
const canManage = computed(() => hasPermission('build.manage'))

const TABS = [
  { key: 'control', label: 'Пульт' },
  { key: 'participants', label: 'Участники' },
  { key: 'results', label: 'Итоги' },
  { key: 'settings', label: 'Настройки' },
]
const tab = ref(TABS.some((t) => t.key === route.query.tab) ? route.query.tab : 'control')
watch(tab, (t) => router.replace({ query: { ...route.query, tab: t } }))

// ── Live overview ──────────────────────────────────────────────────────────
const ov = ref(null)
const busy = ref('')
async function loadOverview() {
  if (document.hidden) return
  try { ov.value = await buildOverview(token()) } catch { ov.value = ov.value || { state: 'offline' } }
}
const STATE = { offline: 'выключен', lobby: 'лобби — ждём', building: 'идёт стройка', judging: 'оценка жюри', results: 'итоги' }
const STATE_TONE = { offline: '', lobby: 'ok', building: 'ok', judging: 'warn', results: 'warn' }
const stateLabel = computed(() => {
  const s = ov.value?.state || 'offline'
  let t = STATE[s] || s
  if (s !== 'offline') t += ` · ${ov.value?.online ?? 0} онлайн`
  return { t, tone: STATE_TONE[s] || '' }
})
function fmt(sec) { const s = Math.max(0, sec | 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

async function cmd(action, label) {
  busy.value = action
  try {
    const r = await buildCommand(token(), { action })
    toastSuccess(r.answer || label)
    setTimeout(loadOverview, 900)
  } catch (e) { toastError(e.message || 'Не вышло') } finally { busy.value = '' }
}
const scoring = ref(false)
async function cmdScore(plot, value) {
  scoring.value = true
  try { await buildCommand(token(), { action: 'score', plot, value }); setTimeout(loadOverview, 400) }
  catch (e) { toastError(e.message || 'Не вышло') } finally { scoring.value = false }
}
const themeInput = ref('')
async function setTheme() {
  const t = themeInput.value.trim()
  if (!t) return
  busy.value = 'theme'
  try { await buildCommand(token(), { action: 'theme', theme: t }); toastSuccess('Тема задана'); setTimeout(loadOverview, 600) }
  catch (e) { toastError(e.message) } finally { busy.value = '' }
}

// ── Settings ─────────────────────────────────────────────────────────────────
const st = ref(null)
const stDirty = ref(false)
async function loadSettings() { try { st.value = await buildSettings(token()); stDirty.value = false } catch (e) { toastError(e.message) } }
function placementAt(n) { return st.value?.rewards?.coins_placement?.[String(n)] ?? 0 }
function setPlacement(n, v) {
  if (!st.value.rewards.coins_placement) st.value.rewards.coins_placement = {}
  st.value.rewards.coins_placement[String(n)] = Math.max(0, parseInt(v) || 0)
  stDirty.value = true
}
async function saveSettings() {
  busy.value = 'settings'
  try {
    const body = {
      mode: st.value.mode, theme: st.value.theme,
      build_seconds: st.value.build_seconds, judge_seconds: st.value.judge_seconds,
      min_participants: st.value.min_participants,
      age_categories: st.value.age_categories,
      rewards: {
        enabled: st.value.rewards.enabled,
        coins_participant: st.value.rewards.coins_participant,
        coins_placement: st.value.rewards.coins_placement,
      },
    }
    st.value = await buildSaveSettings(token(), body)
    stDirty.value = false
    toastSuccess('Сохранено')
  } catch (e) { toastError(e.message) } finally { busy.value = '' }
}

// ── Participants ───────────────────────────────────────────────────────────────
const regs = ref([])
const newNick = ref('')
const newCat = ref('')
async function loadRegs() { try { regs.value = (await buildRegistrations(token())).registrations || [] } catch (e) { toastError(e.message) } }
async function addReg() {
  const nick = newNick.value.trim()
  if (!nick) return
  try { await buildAddRegistration(token(), { nick, category: newCat.value || null }); newNick.value = ''; toastSuccess('Добавлен'); loadRegs() }
  catch (e) { toastError(e.message) }
}
async function delReg(nick) { try { await buildDelRegistration(token(), nick); loadRegs() } catch (e) { toastError(e.message) } }
// Bulk add: paste a list of nicks (one per line), applied to the chosen category.
const bulkText = ref('')
const bulkCat = ref('')
const bulkBusy = ref(false)
async function addBulk() {
  const nicks = [...new Set(bulkText.value.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean))]
  if (!nicks.length) return
  bulkBusy.value = true
  let ok = 0
  for (const nick of nicks) {
    try { await buildAddRegistration(token(), { nick, category: bulkCat.value || null }); ok++ } catch { /* skip bad nick */ }
  }
  bulkBusy.value = false
  bulkText.value = ''
  toastSuccess(`Добавлено: ${ok} из ${nicks.length}`)
  loadRegs()
}

// ── Results history ──────────────────────────────────────────────────────────
const contests = ref([])
const openContest = ref(null)
async function loadContests() { try { contests.value = (await buildContests(token())).contests || [] } catch (e) { toastError(e.message) } }
async function showContest(id) { try { openContest.value = await buildContest(token(), id) } catch (e) { toastError(e.message) } }
async function removeContest(id) {
  if (!confirm('Удалить этот турнир из истории?')) return
  try { await buildDelContest(token(), id); openContest.value = null; loadContests() } catch (e) { toastError(e.message) }
}
function csvUrl(id) {
  const slug = route.query.server || ''
  return `/api/v1/admin/build/contest/${id}/export.csv${slug ? `?server=${slug}` : ''}`
}
// Group a contest's entries by age category (each has its own 1/2/3 places).
const contestGroups = computed(() => {
  const entries = openContest.value?.entries || []
  const by = {}
  for (const e of entries) { (by[e.category || '—'] ||= []).push(e) }
  return Object.entries(by).sort((a, b) => a[0].localeCompare(b[0])).map(([cat, list]) => ({ cat, list }))
})
const multiCat = computed(() => contestGroups.value.length > 1)

let timer = null
function schedule() { clearInterval(timer); timer = setInterval(loadOverview, tab.value === 'control' ? 3000 : 8000) }
watch(tab, (t) => {
  schedule()
  if (t === 'settings' && !st.value) loadSettings()
  if (t === 'participants') loadRegs()
  if (t === 'results') loadContests()
})
onMounted(() => { loadOverview(); loadSettings(); schedule() })
onUnmounted(() => clearInterval(timer))
</script>

<template>
  <div class="adm-page bld">
    <div class="adm-page__head">
      <div>
        <h1 class="adm-title bld-title">
          Турнир стройки
          <span class="bld-pill" :class="stateLabel.tone && `bld-pill--${stateLabel.tone}`">
            <span class="adm-dot" :class="stateLabel.tone && `adm-dot--${stateLabel.tone}`" />{{ stateLabel.t }}
          </span>
        </h1>
        <p class="adm-sub">Конкурс построек с оценкой жюри: пульт ведущего, список участников, итоги и призы, настройки — всё в одном месте.</p>
      </div>
    </div>

    <div class="bld-tabs-wrap">
      <div class="adm-tabs bld-tabs">
        <button v-for="t in TABS" :key="t.key" class="adm-tab" :class="{ 'adm-tab--active': tab === t.key }" @click="tab = t.key">{{ t.label }}</button>
      </div>
    </div>

    <!-- ПУЛЬТ -->
    <div v-if="tab === 'control'" class="bld-col">
      <div class="bld-hero" :class="`bld-hero--${stateLabel.tone || 'off'}`">
        <div class="bld-hero-glow" />
        <div class="bld-hero-row">
          <div class="bld-hero-id">
            <span class="bld-hero-dot" />
            <div>
              <div class="bld-hero-t">{{ STATE[ov?.state || 'offline'] }}</div>
              <div class="bld-chips">
                <span class="bld-chip"><b>{{ ov?.online ?? 0 }}</b> онлайн</span>
                <span class="bld-chip">{{ ov?.theme || ov?.settings?.theme || 'тема не задана' }}</span>
                <span class="bld-chip">{{ (ov?.settings?.mode || 'event') === 'public' ? 'общий (автостарт)' : 'ивент (ручной старт)' }}</span>
                <span v-if="['building','judging'].includes(ov?.state)" class="bld-chip bld-chip--acc">⏱ {{ fmt(ov?.seconds_left) }}</span>
                <span v-if="ov?.settings?.rewards?.enabled" class="bld-chip bld-chip--acc">💰 призы</span>
              </div>
            </div>
          </div>
          <div v-if="canControl" class="bld-hero-actions">
            <button class="bld-btn bld-btn--go" :disabled="!!busy" @click="cmd('start_force', 'Старт')">▶ Старт</button>
            <button class="bld-btn" :disabled="!!busy" @click="cmd('judging', 'Оценка')">⚖ Оценка</button>
            <button class="bld-btn" :disabled="!!busy" @click="cmd('finish', 'Итоги')">🏆 Итоги</button>
            <button class="bld-btn bld-btn--stop" :disabled="!!busy" @click="cmd('stop', 'Стоп')">■ Стоп</button>
          </div>
        </div>
      </div>

      <div v-if="canControl" class="adm-card bld-theme">
        <div class="bld-card-h">Тема турнира</div>
        <div class="bld-theme-row">
          <input v-model="themeInput" class="adm-input" :placeholder="ov?.settings?.theme || 'например: Дом мечты'" @keyup.enter="setTheme" />
          <button class="adm-btn adm-btn--acc" :disabled="!themeInput.trim() || !!busy" @click="setTheme">Задать</button>
        </div>
        <p class="bld-hint">Тему увидят все участники при старте. Можно задать и заранее на вкладке «Настройки».</p>
      </div>

      <div v-if="ov?.plots?.length" class="adm-card bld-judge">
        <div class="bld-card-h">⚖ Оценка жюри <span class="bld-muted">({{ ov.plots.length }} участков · {{ STATE[ov?.state] }})</span></div>
        <p class="bld-hint">Нажми балл 1–10 у каждого участка. В игре к участку: <b>/участок N</b>. Места и призы считаются внутри возрастной категории.</p>
        <div v-for="p in ov.plots" :key="p.plot" class="bld-judge-row">
          <span class="bld-jplot">#{{ p.plot }}</span>
          <span class="bld-jnick">{{ p.nick }}<span v-if="!p.submitted" class="bld-jwip"> · строит</span></span>
          <span class="bld-jcat">{{ p.category || '—' }}</span>
          <span class="bld-jscore" :class="p.votes && 'bld-jscore--on'">{{ p.votes ? p.score.toFixed(1) : '—' }}</span>
          <div class="bld-jbtns">
            <button v-for="n in 10" :key="n" class="bld-jb" :class="{ 'bld-jb--on': p.votes && Math.round(p.score) === n }" :disabled="!canControl || scoring" @click="cmdScore(p.plot, n)">{{ n }}</button>
          </div>
        </div>
      </div>

      <div class="bld-stats">
        <div class="bld-tile"><div class="bld-tile-n">{{ ov?.totals?.contests ?? 0 }}</div><div class="bld-tile-l">турниров</div></div>
        <div class="bld-tile"><div class="bld-tile-n">{{ ov?.totals?.participants ?? 0 }}</div><div class="bld-tile-l">участников</div></div>
        <div class="bld-tile"><div class="bld-tile-n">{{ ov?.totals?.registered ?? 0 }}</div><div class="bld-tile-l">в списке</div></div>
        <div class="bld-tile"><div class="bld-tile-n">{{ ov?.live_participants ?? 0 }}</div><div class="bld-tile-l">сейчас в турнире</div></div>
      </div>

      <div v-if="ov?.top?.length" class="adm-card">
        <div class="bld-card-h">🏆 Лучшие постройки</div>
        <div v-for="(p, i) in ov.top" :key="p.nick" class="bld-top-row">
          <span class="bld-rank" :class="`bld-rank--${i + 1}`">{{ i + 1 }}</span>
          <span class="bld-top-nick">{{ p.nick }}</span>
          <span class="bld-top-score">{{ p.best }}/10</span>
        </div>
      </div>
    </div>

    <!-- УЧАСТНИКИ -->
    <div v-else-if="tab === 'participants'" class="bld-col">
      <div class="adm-card">
        <div class="bld-card-h">Записанные участники <span class="bld-muted">({{ regs.length }})</span></div>
        <p class="bld-hint">Участок при старте выдаётся автоматически всем игрокам в лобби — записываться не обязательно. Этот список (кто написал /турнир в игре, плюс добавленные вручную) нужен в основном для возрастных категорий.</p>
        <div v-if="canManage" class="bld-add">
          <input v-model="newNick" class="adm-input" placeholder="Ник игрока" @keyup.enter="addReg" />
          <select v-model="newCat" class="adm-input bld-cat">
            <option value="">без категории</option>
            <option v-for="c in (st?.age_categories || ['7-9','10-14'])" :key="c" :value="c">{{ c }}</option>
          </select>
          <button class="adm-btn adm-btn--acc" :disabled="!newNick.trim()" @click="addReg">Добавить</button>
        </div>
        <details v-if="canManage" class="bld-bulk">
          <summary>Добавить списком</summary>
          <p class="bld-hint">Вставь ники (по одному в строке или через запятую) — добавятся с выбранной категорией.</p>
          <textarea v-model="bulkText" class="adm-input bld-bulk-area" rows="5" placeholder="Petya&#10;Vasya_2015&#10;kid01"></textarea>
          <div class="bld-add">
            <select v-model="bulkCat" class="adm-input bld-cat">
              <option value="">без категории</option>
              <option v-for="c in (st?.age_categories || ['7-9','10-14'])" :key="c" :value="c">{{ c }}</option>
            </select>
            <button class="adm-btn adm-btn--acc" :disabled="!bulkText.trim() || bulkBusy" @click="addBulk">{{ bulkBusy ? 'Добавляю…' : 'Добавить всех' }}</button>
          </div>
        </details>
        <table class="bld-table">
          <thead><tr><th>Ник</th><th>Категория</th><th>Откуда</th><th></th></tr></thead>
          <tbody>
            <tr v-for="r in regs" :key="r.id">
              <td class="bld-td-nick">{{ r.nick }}</td>
              <td>{{ r.category || '—' }}</td>
              <td><span class="bld-src" :class="r.source === 'ingame' && 'bld-src--game'">{{ r.source === 'ingame' ? 'в игре' : 'админ' }}</span></td>
              <td class="bld-td-act"><button v-if="canManage" class="bld-x" @click="delReg(r.nick)">✕</button></td>
            </tr>
            <tr v-if="!regs.length"><td colspan="4" class="bld-empty">Пока никого нет</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ИТОГИ -->
    <div v-else-if="tab === 'results'" class="bld-col">
      <div class="bld-two">
        <div class="adm-card bld-contests">
          <div class="bld-card-h">Прошедшие турниры</div>
          <div v-for="c in contests" :key="c.id" class="bld-contest-row" :class="{ 'bld-contest-row--on': openContest?.id === c.id }" @click="showContest(c.id)">
            <div class="bld-contest-theme">{{ c.theme || 'без темы' }}</div>
            <div class="bld-contest-meta">{{ c.participants }} уч. · {{ c.mode === 'registered' ? 'по записи' : 'ивент' }}</div>
          </div>
          <div v-if="!contests.length" class="bld-empty">Турниров ещё не было</div>
        </div>
        <div v-if="openContest" class="adm-card bld-contest-detail">
          <div class="bld-detail-h">
            <div><div class="bld-card-h">{{ openContest.theme || 'без темы' }}</div><div class="bld-muted">{{ openContest.participants }} участников</div></div>
            <div class="bld-detail-act">
              <router-link class="adm-btn adm-btn--acc" :to="{ name: 'build-diplomas', params: { id: openContest.id } }" target="_blank">🏅 Дипломы</router-link>
              <a class="adm-btn" :href="csvUrl(openContest.id)" target="_blank">⬇ Excel</a>
              <button v-if="canManage" class="adm-btn bld-del" @click="removeContest(openContest.id)">Удалить</button>
            </div>
          </div>
          <div v-for="g in contestGroups" :key="g.cat" class="bld-cat-group">
            <div v-if="multiCat" class="bld-cat-head">Категория {{ g.cat }}</div>
            <table class="bld-table">
              <thead><tr><th>Место</th><th>Участник</th><th>Балл</th><th>Жюри</th></tr></thead>
              <tbody>
                <tr v-for="e in g.list" :key="e.nick">
                  <td><span class="bld-rank" :class="e.place <= 3 && `bld-rank--${e.place}`">{{ e.place }}</span></td>
                  <td class="bld-td-nick">{{ e.nick }}</td>
                  <td><b>{{ e.score }}</b>/10</td>
                  <td>{{ e.votes }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-else class="adm-card bld-contest-detail bld-pick">Выбери турнир слева, чтобы посмотреть результаты.</div>
      </div>
    </div>

    <!-- НАСТРОЙКИ -->
    <div v-else-if="tab === 'settings'" class="bld-col">
      <div v-if="st" class="bld-col">
        <div class="adm-card">
          <div class="bld-card-h">Режим турнира</div>
          <div class="bld-modes">
            <button class="bld-mode" :class="{ 'bld-mode--on': st.mode === 'event' }" @click="st.mode = 'event'; stDirty = true">
              <div class="bld-mode-t">Ивент <span v-if="st.mode === 'event'" class="bld-mode-tag">выбран</span></div>
              <div class="bld-mode-d">Ты запускаешь турнир с пульта (из этой админки). Игроки заходят как есть — при старте всем автоматически выдаётся участок и креатив. Для мероприятий, где всем управляет ведущий.</div>
            </button>
            <button class="bld-mode" :class="{ 'bld-mode--on': st.mode === 'public' }" @click="st.mode = 'public'; stDirty = true">
              <div class="bld-mode-t">Общий <span v-if="st.mode === 'public'" class="bld-mode-tag">выбран</span></div>
              <div class="bld-mode-d">Турнир стартует сам, когда в лобби набралось достаточно игроков (порог — «мин. участников»). Для постоянного публичного сервера.</div>
            </button>
          </div>
        </div>

        <div class="adm-card">
          <div class="bld-card-h">Тема и время</div>
          <label class="bld-field"><span>Тема по умолчанию</span><input v-model="st.theme" class="adm-input" @input="stDirty = true" /></label>
          <div class="bld-grid3">
            <label class="bld-field"><span>Время стройки, сек</span><input v-model.number="st.build_seconds" type="number" min="30" class="adm-input" @input="stDirty = true" /></label>
            <label class="bld-field"><span>Время оценки, сек</span><input v-model.number="st.judge_seconds" type="number" min="30" class="adm-input" @input="stDirty = true" /></label>
            <label class="bld-field"><span>Мин. игроков (порог)</span><input v-model.number="st.min_participants" type="number" min="1" class="adm-input" @input="stDirty = true" /></label>
          </div>
          <label class="bld-field"><span>Возрастные категории (через запятую)</span>
            <input :value="(st.age_categories || []).join(', ')" class="adm-input" @input="st.age_categories = $event.target.value.split(',').map(s => s.trim()).filter(Boolean); stDirty = true" />
          </label>
        </div>

        <div class="adm-card">
          <div class="bld-card-h">Награды Void Coins <label class="bld-switch"><input type="checkbox" v-model="st.rewards.enabled" @change="stDirty = true" /> включить</label></div>
          <p class="bld-hint">Начисляются на итогах. Нужен аккаунт (игрок зашёл через портал Origins). 0 — без награды.</p>
          <div class="bld-grid4">
            <label class="bld-field"><span>1 место</span><input :value="placementAt(1)" type="number" min="0" class="adm-input" @input="setPlacement(1, $event.target.value)" /></label>
            <label class="bld-field"><span>2 место</span><input :value="placementAt(2)" type="number" min="0" class="adm-input" @input="setPlacement(2, $event.target.value)" /></label>
            <label class="bld-field"><span>3 место</span><input :value="placementAt(3)" type="number" min="0" class="adm-input" @input="setPlacement(3, $event.target.value)" /></label>
            <label class="bld-field"><span>За участие</span><input v-model.number="st.rewards.coins_participant" type="number" min="0" class="adm-input" @input="stDirty = true" /></label>
          </div>
        </div>

        <div class="bld-save">
          <button class="adm-btn adm-btn--acc" :disabled="!stDirty || !canControl || !!busy" @click="saveSettings">{{ busy === 'settings' ? 'Сохраняю…' : 'Сохранить' }}</button>
        </div>
      </div>
      <div v-else class="adm-loading">Загрузка…</div>
    </div>
  </div>
</template>

<style scoped>
.bld { display: flex; flex-direction: column; gap: 14px; }
.bld-col { display: flex; flex-direction: column; gap: 14px; }
.bld-title { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.bld-pill { display: inline-flex; align-items: center; gap: 7px; font-size: .74rem; font-weight: 700; padding: 4px 11px; border-radius: 999px; border: 1px solid var(--adm-line-strong); color: var(--adm-mut); background: rgba(148, 163, 184, .06); }
.bld-pill--ok { color: #6ee7b7; border-color: rgba(52, 211, 153, .3); }
.bld-pill--warn { color: #fde68a; border-color: rgba(251, 191, 36, .35); }
.bld-tabs-wrap { overflow-x: auto; }
.bld-tabs { flex-wrap: nowrap; }

/* premium cards */
.adm-card { background: #0e0e13; border: 1px solid rgba(255,255,255,.07); border-radius: 20px; padding: 18px 20px; }
.bld-card-h { font-size: .95rem; font-weight: 800; color: #e8e8ee; display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.bld-muted { color: #8a8a94; font-weight: 500; font-size: .82rem; }
.bld-hint { color: #8a8a94; font-size: .8rem; margin: 2px 0 10px; }

/* hero */
.bld-hero { position: relative; overflow: hidden; border-radius: 22px; padding: 26px 28px; background: #0e0e13; border: 1px solid rgba(255,255,255,.07); }
.bld-hero-glow { position: absolute; inset: 0; background: radial-gradient(600px 180px at 20% 0%, rgba(126,231,135,.14), transparent 70%); pointer-events: none; }
.bld-hero--warn .bld-hero-glow { background: radial-gradient(600px 180px at 20% 0%, rgba(88,166,255,.16), transparent 70%); }
.bld-hero--off .bld-hero-glow { background: radial-gradient(600px 180px at 20% 0%, rgba(148,163,184,.08), transparent 70%); }
.bld-hero-row { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 18px; flex-wrap: wrap; }
.bld-hero-id { display: flex; align-items: center; gap: 16px; }
.bld-hero-dot { width: 12px; height: 12px; border-radius: 50%; background: #7ee787; box-shadow: 0 0 14px #7ee787; }
.bld-hero--warn .bld-hero-dot { background: #58a6ff; box-shadow: 0 0 14px #58a6ff; }
.bld-hero--off .bld-hero-dot { background: #5a5a64; box-shadow: none; }
.bld-hero-t { font-size: 1.5rem; font-weight: 800; color: #fff; }
.bld-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.bld-chip { font-size: .76rem; padding: 4px 11px; border-radius: 999px; background: rgba(255,255,255,.05); color: #c7c7d1; }
.bld-chip b { color: #fff; }
.bld-chip--acc { background: rgba(126,231,135,.12); color: #9ff0a6; }
.bld-hero-actions { display: flex; gap: 10px; flex-wrap: wrap; }

/* premium buttons with depth */
.bld-btn { border-radius: 12px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.05); color: #e8e8ee; font-weight: 700; padding: 11px 18px; cursor: pointer; transition: transform .12s, box-shadow .12s, filter .12s; }
.bld-btn:hover:not(:disabled) { filter: brightness(1.1); transform: translateY(-1px); }
.bld-btn:active:not(:disabled) { transform: translateY(0); }
.bld-btn:disabled { opacity: 1; cursor: default; color: #5a5a64; }
.bld-btn--go { border: 1px solid rgba(53,160,61,.9); color: #fff; background: linear-gradient(180deg, #7ee787, #52c55f 48%, #36a53d); box-shadow: 0 8px 18px -6px rgba(54,165,61,.6), inset 0 1px 0 rgba(255,255,255,.35); }
.bld-btn--go:hover:not(:disabled) { box-shadow: 0 11px 22px -6px rgba(54,165,61,.7), inset 0 1px 0 rgba(255,255,255,.4); }
.bld-btn--stop { border: 1px solid rgba(244,83,47,.5); color: #fca5a5; }

/* theme row */
.bld-theme-row { display: flex; gap: 10px; }
.bld-theme-row .adm-input { flex: 1; }

/* judging panel */
.bld-judge-row { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid rgba(255,255,255,.05); flex-wrap: wrap; }
.bld-judge-row:first-of-type { border-top: 0; }
.bld-jplot { font-weight: 800; color: #9ff0a6; width: 34px; }
.bld-jnick { flex: 1; min-width: 120px; color: #fff; font-weight: 600; }
.bld-jwip { color: #8a8a94; font-weight: 400; font-size: .8rem; }
.bld-jcat { font-size: .74rem; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,.06); color: #a7a7b4; }
.bld-jscore { width: 42px; text-align: center; font-weight: 800; color: #5a5a64; }
.bld-jscore--on { color: #ffd36b; }
.bld-jbtns { display: flex; gap: 4px; flex-wrap: wrap; }
.bld-jb { width: 30px; height: 30px; border-radius: 8px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.04); color: #c7c7d1; font-weight: 700; cursor: pointer; transition: all .1s; }
.bld-jb:hover:not(:disabled) { border-color: rgba(126,231,135,.5); color: #9ff0a6; }
.bld-jb--on { background: linear-gradient(180deg, #7ee787, #36a53d); border-color: transparent; color: #fff; box-shadow: 0 3px 8px -2px rgba(54,165,61,.5); }
.bld-jb:disabled { opacity: .5; cursor: default; }

/* stat tiles */
.bld-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.bld-tile { background: #0e0e13; border: 1px solid rgba(255,255,255,.07); border-radius: 18px; padding: 18px; text-align: center; }
.bld-tile-n { font-size: 1.8rem; font-weight: 800; color: #fff; }
.bld-tile-l { font-size: .78rem; color: #8a8a94; margin-top: 2px; }

/* top */
.bld-top-row { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid rgba(255,255,255,.05); }
.bld-top-row:first-of-type { border-top: 0; }
.bld-rank { width: 26px; height: 26px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; font-weight: 800; font-size: .82rem; background: rgba(255,255,255,.06); color: #c7c7d1; }
.bld-rank--1 { background: linear-gradient(135deg, #ffd36b, #ff8a3d); color: #1a0f08; }
.bld-rank--2 { background: linear-gradient(135deg, #e6e6ee, #a7a7b4); color: #1a1a20; }
.bld-rank--3 { background: linear-gradient(135deg, #e3a06b, #b06a35); color: #1a0f08; }
.bld-top-nick { flex: 1; font-weight: 600; color: #e8e8ee; }
.bld-top-score { font-weight: 800; color: #9ff0a6; }

/* tables */
.bld-table { width: 100%; border-collapse: collapse; margin-top: 10px; }
.bld-table th { text-align: left; font-size: .72rem; text-transform: uppercase; letter-spacing: .04em; color: #7a7a84; padding: 6px 10px; border-bottom: 1px solid rgba(255,255,255,.07); }
.bld-table td { padding: 9px 10px; border-bottom: 1px solid rgba(255,255,255,.04); color: #c7c7d1; font-size: .88rem; }
.bld-td-nick { color: #fff; font-weight: 600; }
.bld-td-act { text-align: right; }
.bld-x { background: rgba(244,83,47,.12); color: #fca5a5; border: 0; border-radius: 8px; width: 26px; height: 26px; cursor: pointer; }
.bld-empty { text-align: center; color: #6a6a74; padding: 18px; }
.bld-src { font-size: .72rem; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,.06); color: #a7a7b4; }
.bld-src--game { background: rgba(126,231,135,.12); color: #9ff0a6; }

/* add form */
.bld-add { display: flex; gap: 10px; margin: 6px 0 4px; flex-wrap: wrap; }
.bld-add .adm-input { flex: 1; min-width: 160px; }
.bld-cat { flex: 0 0 150px; }
.bld-bulk { margin: 10px 0; border: 1px solid rgba(255,255,255,.08); border-radius: 12px; padding: 10px 14px; }
.bld-bulk summary { cursor: pointer; font-weight: 700; color: #9ff0a6; font-size: .86rem; }
.bld-bulk-area { width: 100%; resize: vertical; font-family: inherit; margin: 6px 0; }
.bld-cat-group { margin-bottom: 14px; }
.bld-cat-head { font-weight: 800; color: #9ff0a6; font-size: .9rem; margin: 10px 0 2px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,.06); }
.bld-cat-group:first-child .bld-cat-head { border-top: 0; padding-top: 0; }

/* results two-pane */
.bld-two { display: grid; grid-template-columns: 300px 1fr; gap: 14px; align-items: start; }
.bld-contest-row { padding: 11px 13px; border-radius: 12px; cursor: pointer; border: 1px solid transparent; }
.bld-contest-row:hover { background: rgba(255,255,255,.03); }
.bld-contest-row--on { background: rgba(126,231,135,.08); border-color: rgba(126,231,135,.25); }
.bld-contest-theme { font-weight: 700; color: #e8e8ee; }
.bld-contest-meta { font-size: .76rem; color: #8a8a94; margin-top: 2px; }
.bld-detail-h { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.bld-detail-act { display: flex; gap: 8px; }
.bld-del { color: #fca5a5; border-color: rgba(244,83,47,.4); }
.bld-pick { color: #6a6a74; text-align: center; padding: 40px; }

/* settings */
.bld-seg { display: flex; gap: 10px; flex-wrap: wrap; }
.bld-seg-b { flex: 1; min-width: 200px; padding: 12px 16px; border-radius: 12px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.04); color: #c7c7d1; font-weight: 600; cursor: pointer; }
.bld-seg-b--on { border-color: rgba(126,231,135,.5); background: rgba(126,231,135,.1); color: #9ff0a6; }
.bld-modes { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.bld-mode { text-align: left; padding: 14px 16px; border-radius: 14px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.03); cursor: pointer; transition: border-color .12s, background .12s; }
.bld-mode:hover { border-color: rgba(255,255,255,.2); }
.bld-mode--on { border-color: rgba(126,231,135,.55); background: rgba(126,231,135,.08); }
.bld-mode-t { font-weight: 800; color: #e8e8ee; font-size: 1rem; display: flex; align-items: center; gap: 8px; }
.bld-mode--on .bld-mode-t { color: #9ff0a6; }
.bld-mode-tag { font-size: .66rem; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(126,231,135,.16); color: #9ff0a6; }
.bld-mode-d { font-size: .8rem; color: #8a8a94; margin-top: 6px; line-height: 1.5; }
@media (max-width: 600px) { .bld-modes { grid-template-columns: 1fr; } }
.bld-field { display: flex; flex-direction: column; gap: 5px; font-size: .82rem; color: #a7a7b4; margin-bottom: 10px; }
.bld-grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.bld-grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.bld-switch, .bld-switch input { font-size: .82rem; font-weight: 600; color: #9ff0a6; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.bld-save { display: flex; justify-content: flex-end; }
.adm-btn--acc { border-radius: 11px; border: 1px solid rgba(53,160,61,.9); background: linear-gradient(180deg, #7ee787, #52c55f 48%, #36a53d); color: #fff; font-weight: 700; min-height: 44px; padding: 0 22px; box-shadow: 0 8px 18px -6px rgba(54,165,61,.6), inset 0 1px 0 rgba(255,255,255,.35); transition: transform .12s, box-shadow .12s, filter .12s; }
.adm-btn--acc:hover:not(:disabled) { filter: brightness(1.05); transform: translateY(-1px); }
.adm-btn--acc:active:not(:disabled) { transform: translateY(0); }
.adm-btn--acc:disabled { background: rgba(255,255,255,.05); border-color: rgba(255,255,255,.08); color: #5a5a64; box-shadow: none; }

@media (max-width: 760px) {
  .bld-stats { grid-template-columns: repeat(2, 1fr); }
  .bld-grid3, .bld-grid4 { grid-template-columns: repeat(2, 1fr); }
  .bld-two { grid-template-columns: 1fr; }
}
</style>
