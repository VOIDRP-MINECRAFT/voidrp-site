<script setup>
// «Воронка новичка»: от регистрации до игры через неделю — круговые графики,
// визуальная воронка, умные рекомендации для админа, когорты, каналы и кого вернуть.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Chart, registerables } from 'chart.js'
import { authState } from '../../stores/authStore'
import { serverState, fetchServers } from '../../stores/serverStore'
import { getFunnel } from '../../services/adminApi'
import { toastError, toastSuccess } from '../../services/toast'
import SrvSeg from './servers/SrvSeg.vue'

Chart.register(...registerables)

const data = ref(null)
const loading = ref(true)
const server = ref('')
const source = ref('')
const weeks = ref(12)
const stuckTab = ref('one_day')

async function load() {
  loading.value = true
  try {
    data.value = await getFunnel(authState.accessToken, {
      server: server.value,
      source: source.value,
      weeks: weeks.value,
    })
  } catch (e) {
    toastError(e?.message || 'Не удалось посчитать воронку')
  } finally {
    loading.value = false
  }
}

onMounted(() => { fetchServers(); load() })
watch([server, source, weeks], load)

const steps = computed(() => data.value?.steps || [])
const first = computed(() => steps.value[0]?.count || 0)
const stepByKey = (k) => steps.value.find((s) => s.key === k)

const joinedStep = computed(() => stepByKey('joined') || { count: 0 })
const returnedStep = computed(() => stepByKey('returned') || { count: 0 })
const weekStep = computed(() => stepByKey('week') || steps.value[steps.value.length - 1] || { count: 0 })

// Самая большая потеря между соседними шагами
const worst = computed(() => {
  let best = null
  for (const s of steps.value.slice(1)) {
    if (s.lost > 0 && (!best || s.lost > best.lost)) best = s
  }
  return best
})

const pct = (n, of) => (of ? Math.round((n * 100) / of) : 0)
const fmtWeek = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '—')
const cohortKeys = computed(() => steps.value.slice(1).map((s) => [s.key, s.label]))
const cellStyle = (n, of) => ({ background: `rgba(var(--adm-acc-rgb), ${(0.06 + (pct(n, of) / 100) * 0.52).toFixed(2)})` })

const SOURCE = { site: 'Сайт (без метки)', game: 'Регистрация в игре', referral: 'По приглашению' }
const srcLabel = (k) => SOURCE[k] || (k?.startsWith('ref:') ? `Переход с ${k.slice(4)}` : k || 'Неизвестно')

// ── Умные рекомендации для админа ─────────────────────────────────────────
const STEP_FIX = {
  opened: {
    title: 'Игроки регистрируются, но не открывают лаунчер',
    text: 'Проверьте экран после регистрации: кнопка скачивания лаунчера должна быть главным действием, без лишних шагов и предупреждений.',
    link: '/admin/launcher',
    linkLabel: 'Настройки лаунчера',
  },
  launched: {
    title: 'Открывают лаунчер, но не нажимают «Играть»',
    text: 'Частая причина — долгая загрузка сборки, нехватка RAM или ошибка Java. Проверьте свежие отчёты о крашах и дефолтный лимит памяти.',
    link: '/admin/crashes',
    linkLabel: 'Краши лаунчера',
  },
  joined: {
    title: 'Нажимают «Играть», но не доходят до сервера',
    text: 'Клиент падает на старте или долго грузит моды. Проверьте «Краши лаунчера» и оптимизацию клиентской сборки.',
    link: '/admin/crashes',
    linkLabel: 'Открыть краши',
  },
  returned: {
    title: 'Заходят один раз и не возвращаются',
    text: 'Главная точка роста — первые 15 минут в игре: понятный стартовый квест, кит новичка, гайд на сайте и ежедневная награда за возврат.',
    link: '/admin/retention',
    linkLabel: 'Возврат игроков',
  },
  week: {
    title: 'Возвращаются, но не остаются на неделю',
    text: 'Нужны среднесрочные цели на 3–7 дней: прогрессия, Battle Pass, экономика, государства или совместные ивенты.',
    link: '/admin/battlepass',
    linkLabel: 'Battle Pass',
  },
}

const recommendations = computed(() => {
  if (!data.value || !data.value.total) return []
  const recs = []
  const total = data.value.total

  // 1. Главная точка отвала
  if (worst.value && worst.value.lost > 0) {
    const fix = STEP_FIX[worst.value.key]
    const lostPct = pct(worst.value.lost, total)
    recs.push({
      id: 'worst-step',
      level: lostPct >= 35 ? 'crit' : 'warn',
      badge: lostPct >= 35 ? 'Критично' : 'Главный отвал',
      title: fix?.title || `Потеря на шаге «${worst.value.label}»`,
      metric: `−${worst.value.lost} чел. (${lostPct}% от всех новичков)`,
      text: fix?.text || 'Разберите этот шаг в первую очередь — здесь уходит больше всего игроков.',
      link: fix?.link,
      linkLabel: fix?.linkLabel,
    })
  }

  // 2. Привязка Telegram
  const tgTotal = data.value.telegram?.total || 0
  const tgLinked = data.value.telegram?.linked || 0
  const tgPct = pct(tgLinked, tgTotal)
  if (tgTotal >= 3 && tgPct < 40) {
    recs.push({
      id: 'tg-low',
      level: 'warn',
      badge: 'Удержание',
      title: 'Мало привязок Telegram у новичков',
      metric: `${tgLinked} из ${tgTotal} (${tgPct}%)`,
      text: 'Напоминания о наградах и ивентах доходят только тем, кто привязал Telegram. Добавьте бонус в игре или лаунчере за привязку бота.',
      link: '/admin/retention',
      linkLabel: 'Настроить возврат',
    })
  }

  // 3. Время в игре 15+ мин
  const p15 = data.value.played15
  if (p15?.joined >= 3) {
    const p15Pct = pct(p15.played15, p15.joined)
    if (p15Pct < 50) {
      recs.push({
        id: 'play15-low',
        level: 'crit',
        badge: 'Первые 15 мин',
        title: 'Половина зашедших уходит раньше 15 минут',
        metric: `15+ мин: ${p15.played15} из ${p15.joined} (${p15Pct}%)`,
        text: 'Игроки не понимают, что делать сразу после спавна, либо сталкиваются с лагами/FPS. Проверьте спавн, стартовые подсказки и чат-приветствие.',
        link: '/admin/monitoring',
        linkLabel: 'Мониторинг',
      })
    } else if (p15Pct >= 70) {
      recs.push({
        id: 'play15-good',
        level: 'ok',
        badge: 'Сильная сторона',
        title: 'Отличное вовлечение в первые 15 минут',
        metric: `${p15Pct}% играют дольше 15 мин`,
        text: 'Старт на сервере цепляет игроков — фокусируйтесь на привлечении трафика и доведении до первого входа.',
      })
    }
  }

  // 4. Сравнение каналов трафика
  const sources = (data.value.by_source || []).filter((r) => r.registered >= 3)
  if (sources.length >= 2) {
    const sorted = [...sources].sort((a, b) => pct(b.joined || 0, b.registered) - pct(a.joined || 0, a.registered))
    const bestSrc = sorted[0]
    const worstSrc = sorted[sorted.length - 1]
    const bestConv = pct(bestSrc.joined || 0, bestSrc.registered)
    const worstConv = pct(worstSrc.joined || 0, worstSrc.registered)
    if (bestConv - worstConv >= 15) {
      recs.push({
        id: 'source-gap',
        level: 'tip',
        badge: 'Трафик',
        title: `Канал «${srcLabel(bestSrc.source)}» конвертит лучше остальных`,
        metric: `${bestConv}% до сервера vs ${worstConv}% у «${srcLabel(worstSrc.source)}»`,
        text: 'Усиливайте продвижение через лучший канал и проверьте, почему трафик из отстающего канала отваливается до входа.',
      })
    }
  }

  // 5. Застрявшие игроки
  const oneDayCount = data.value.stuck?.one_day?.length || 0
  if (oneDayCount > 0) {
    recs.push({
      id: 'stuck-return',
      level: 'tip',
      badge: 'Быстрая победа',
      title: `Можно вернуть ${oneDayCount} игроков, зашедших 1 раз`,
      metric: 'Были 1 день и пропали > 3 дней',
      text: 'Они уже поставили лаунчер и зашли на сервер — вернуть их в разы дешевле, чем привлекать новых. Скопируйте почты ниже или отправьте бонус.',
      action: () => {
        stuckTab.value = 'one_day'
        document.getElementById('fn-stuck-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      },
      actionLabel: 'Перейти к списку',
    })
  }

  if (!recs.length) {
    recs.push({
      id: 'all-good',
      level: 'ok',
      badge: 'Норма',
      title: 'Критических просадок не найдено',
      metric: `Удержание 7д: ${pct(weekStep.value.count, total)}%`,
      text: 'Воронка выглядит ровно. Продолжайте размечать новые источники трафика через ?from=… ниже, чтобы видеть окупаемость каналов.',
    })
  }

  return recs.slice(0, 4)
})

// ── Круговые графики (Chart.js Doughnut) ──────────────────────────────────
const dropCanvas = ref(null)
const srcCanvas = ref(null)
const healthCanvas = ref(null)
let dropChart = null
let srcChart = null
let healthChart = null

const PALETTE = ['#8b5cf6', '#38bdf8', '#10b981', '#f59e0b', '#f43f5e', '#ec4899', '#64748b']

const dropSegments = computed(() => {
  if (!steps.value.length) return []
  const segs = []
  const colors = ['#f43f5e', '#fb923c', '#f59e0b', '#a855f7', '#38bdf8']
  steps.value.slice(1).forEach((s, i) => {
    if ((s.lost || 0) > 0) {
      segs.push({ label: `Отвал: ${s.label}`, value: s.lost, color: colors[i % colors.length] })
    }
  })
  const kept = weekStep.value?.count || 0
  if (kept > 0) segs.push({ label: 'Дошли до конца (7д)', value: kept, color: '#10b981' })
  return segs
})

const sourceSegments = computed(() => {
  const list = [...(data.value?.by_source || [])].sort((a, b) => b.registered - a.registered)
  if (!list.length) return []
  const top = list.slice(0, 5).map((r, i) => ({
    label: srcLabel(r.source),
    value: r.registered,
    color: PALETTE[i % PALETTE.length],
  }))
  const rest = list.slice(5).reduce((s, r) => s + r.registered, 0)
  if (rest > 0) top.push({ label: 'Другие каналы', value: rest, color: '#64748b' })
  return top
})

const healthSegments = computed(() => {
  if (!data.value?.total) return []
  const total = data.value.total
  const kept = weekStep.value?.count || 0
  const retOnly = Math.max(0, (returnedStep.value?.count || 0) - kept)
  const joinedOnly = Math.max(0, (joinedStep.value?.count || 0) - (returnedStep.value?.count || 0))
  const neverJoined = Math.max(0, total - (joinedStep.value?.count || 0))
  return [
    { label: 'Остались на неделю', value: kept, color: '#10b981' },
    { label: 'Вернулись (2+ дня)', value: retOnly, color: '#38bdf8' },
    { label: 'Зашли 1 раз', value: joinedOnly, color: '#f59e0b' },
    { label: 'Не дошли до сервера', value: neverJoined, color: '#f43f5e' },
  ].filter((x) => x.value > 0)
})

function makeDoughnut(canvas, prev, segments) {
  if (prev) prev.destroy()
  if (!canvas || !segments.length) return null
  return new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: segments.map((s) => s.label),
      datasets: [{
        data: segments.map((s) => s.value),
        backgroundColor: segments.map((s) => s.color),
        borderColor: '#0b1020',
        borderWidth: 3,
        hoverOffset: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(10, 14, 26, 0.96)',
          titleColor: '#f8fafc',
          bodyColor: '#cbd5e1',
          borderColor: 'rgba(148, 163, 184, 0.25)',
          borderWidth: 1,
          padding: 10,
          cornerRadius: 8,
          callbacks: {
            label(ctx) {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0)
              const p = total ? Math.round((ctx.parsed * 100) / total) : 0
              return ` ${ctx.parsed} чел. (${p}%)`
            },
          },
        },
      },
    },
  })
}

async function renderCharts() {
  await nextTick()
  dropChart = makeDoughnut(dropCanvas.value, dropChart, dropSegments.value)
  srcChart = makeDoughnut(srcCanvas.value, srcChart, sourceSegments.value)
  healthChart = makeDoughnut(healthCanvas.value, healthChart, healthSegments.value)
}

watch(data, () => { if (data.value?.total) renderCharts() })
onBeforeUnmount(() => {
  dropChart?.destroy()
  srcChart?.destroy()
  healthChart?.destroy()
})

// ── Застрявшие игроки & Конструктор UTM ───────────────────────────────────
const STUCK = [
  ['one_day', 'Зашли один раз', 'Были на сервере в один день и больше трёх дней не появлялись'],
  ['no_join', 'Не дошли до сервера', 'Нажимали «Играть», но ни разу не зашли на сервер'],
  ['no_launch', 'Открыли лаунчер, не играли', 'Вошли в лаунчер, но ни разу не нажали «Играть»'],
  ['no_open', 'Не открыли лаунчер', 'Зарегистрировались, но в лаунчер так и не вошли'],
]
const stuckList = computed(() => data.value?.stuck?.[stuckTab.value] || [])
async function copyEmails() {
  const emails = stuckList.value.map((p) => p.email).filter(Boolean).join(', ')
  try { await navigator.clipboard.writeText(emails); toastSuccess(`Скопировано адресов: ${stuckList.value.length}`) }
  catch { toastError('Не удалось скопировать') }
}

const tagName = ref('')
const tagClean = computed(() => tagName.value.trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, '').slice(0, 40))
const tagLinks = computed(() => (tagClean.value ? [
  ['Главная', `https://void-rp.ru/?from=${tagClean.value}`],
  ['Сразу регистрация', `https://void-rp.ru/register?from=${tagClean.value}`],
  ['Скачать лаунчер', `https://void-rp.ru/download-launcher?from=${tagClean.value}`],
] : []))
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toastSuccess('Ссылка скопирована') }
  catch { toastError('Не удалось скопировать') }
}
</script>

<template>
  <div class="adm-page">
    <div class="adm-page__head">
      <div>
        <h1 class="adm-title">Воронка новичка</h1>
        <p class="adm-sub">Путь игрока от регистрации до игры через неделю: круговая аналитика, точки отвала и рекомендации. Сотрудники не считаются.</p>
      </div>
      <div class="fn-filters">
        <select v-model="server" class="adm-select fn-sel" aria-label="Сервер">
          <option value="">Все серверы</option>
          <option v-for="s in serverState.list" :key="s.slug" :value="s.slug">{{ s.name }}</option>
        </select>
        <select v-model="source" class="adm-select fn-sel" aria-label="Откуда пришли">
          <option value="">Все каналы</option>
          <option v-for="(n, k) in data?.sources || {}" :key="k" :value="k">{{ srcLabel(k) }} · {{ n }}</option>
        </select>
        <SrvSeg v-model="weeks" :options="[[4, '4 нед'], [12, '12 нед'], [26, 'полгода'], [52, 'год']]" label="Период" />
        <button class="adm-btn" :disabled="loading" @click="load">Обновить</button>
      </div>
    </div>

    <div v-if="loading && !data" class="adm-skel" style="height: 360px" />
    <template v-else-if="data">
      <div v-if="!data.total" class="adm-empty">
        <div class="adm-empty__title">За этот период регистраций нет</div>
        <div class="adm-empty__sub">Попробуйте выбрать период побольше или сбросить фильтр канала/сервера.</div>
      </div>

      <template v-else>
        <!-- 1. KPI-сводка -->
        <div class="fn-kpis">
          <div class="adm-card fn-kpi">
            <span class="fn-kpi__lbl">Новичков за {{ data.weeks }} нед</span>
            <strong class="fn-kpi__val">{{ data.total }}</strong>
            <span class="fn-kpi__sub" v-if="data.downloads?.total">Скачиваний: {{ data.downloads.total }} (вошли {{ data.downloads.signed_in }})</span>
            <span class="fn-kpi__sub" v-else>Уникальных регистраций</span>
          </div>
          <div class="adm-card fn-kpi">
            <span class="fn-kpi__lbl">Дошли до сервера</span>
            <strong class="fn-kpi__val">{{ joinedStep.count }} <em class="fn-kpi__pct">{{ pct(joinedStep.count, first) }}%</em></strong>
            <span class="fn-kpi__sub">Конверсия из регистрации</span>
          </div>
          <div class="adm-card fn-kpi">
            <span class="fn-kpi__lbl">Удержание 7 дней</span>
            <strong class="fn-kpi__val">{{ weekStep.count }} <em class="fn-kpi__pct fn-kpi__pct--ok">{{ pct(weekStep.count, first) }}%</em></strong>
            <span class="fn-kpi__sub">Играют спустя неделю</span>
          </div>
          <div class="adm-card fn-kpi">
            <span class="fn-kpi__lbl">Наиграли 15+ мин</span>
            <strong class="fn-kpi__val" v-if="data.played15?.joined">
              {{ pct(data.played15.played15, data.played15.joined) }}%
              <em class="fn-kpi__pct">{{ data.played15.played15 }}/{{ data.played15.joined }}</em>
            </strong>
            <strong class="fn-kpi__val" v-else>—</strong>
            <span class="fn-kpi__sub">{{ data.playtime_since ? `С ${fmtDate(data.playtime_since)}` : 'Сбор времени не активен' }}</span>
          </div>
          <div class="adm-card fn-kpi">
            <span class="fn-kpi__lbl">Telegram привязан</span>
            <strong class="fn-kpi__val">
              {{ pct(data.telegram?.linked ?? 0, data.telegram?.total ?? 0) }}%
              <em class="fn-kpi__pct">{{ data.telegram?.linked ?? 0 }}/{{ data.telegram?.total ?? 0 }}</em>
            </strong>
            <span class="fn-kpi__sub">Доступны для напоминаний</span>
          </div>
        </div>

        <!-- 2. Три круговых графика -->
        <div class="fn-donuts">
          <!-- Круговой 1: Отток по шагам -->
          <section class="adm-card adm-card--pad fn-donut-card">
            <div class="fn-donut-head">
              <div class="adm-label">Где теряем игроков</div>
              <span class="fn-muted">распределение отвала</span>
            </div>
            <div class="fn-donut-body">
              <div class="fn-donut-wrap">
                <canvas ref="dropCanvas" />
                <div class="fn-donut-center">
                  <b>{{ first - (weekStep.count || 0) }}</b>
                  <span>отвал</span>
                </div>
              </div>
              <ul class="fn-legend">
                <li v-for="s in dropSegments" :key="s.label">
                  <span class="fn-dot" :style="{ background: s.color }" />
                  <span class="fn-leg-lbl">{{ s.label }}</span>
                  <strong class="fn-leg-val">{{ s.value }}</strong>
                  <span class="fn-leg-pct">{{ pct(s.value, first) }}%</span>
                </li>
              </ul>
            </div>
          </section>

          <!-- Круговой 2: Каналы трафика -->
          <section class="adm-card adm-card--pad fn-donut-card">
            <div class="fn-donut-head">
              <div class="adm-label">Каналы трафика</div>
              <span class="fn-muted">откуда приходят новички</span>
            </div>
            <div class="fn-donut-body">
              <div class="fn-donut-wrap">
                <canvas ref="srcCanvas" />
                <div class="fn-donut-center">
                  <b>{{ sourceSegments.length }}</b>
                  <span>каналов</span>
                </div>
              </div>
              <ul class="fn-legend">
                <li v-for="s in sourceSegments" :key="s.label">
                  <span class="fn-dot" :style="{ background: s.color }" />
                  <span class="fn-leg-lbl">{{ s.label }}</span>
                  <strong class="fn-leg-val">{{ s.value }}</strong>
                  <span class="fn-leg-pct">{{ pct(s.value, first) }}%</span>
                </li>
              </ul>
            </div>
          </section>

          <!-- Круговой 3: Здоровье базы -->
          <section class="adm-card adm-card--pad fn-donut-card">
            <div class="fn-donut-head">
              <div class="adm-label">Структура новичков</div>
              <span class="fn-muted">итог по глубине вовлечения</span>
            </div>
            <div class="fn-donut-body">
              <div class="fn-donut-wrap">
                <canvas ref="healthCanvas" />
                <div class="fn-donut-center">
                  <b>{{ pct(joinedStep.count, first) }}%</b>
                  <span>в игре</span>
                </div>
              </div>
              <ul class="fn-legend">
                <li v-for="s in healthSegments" :key="s.label">
                  <span class="fn-dot" :style="{ background: s.color }" />
                  <span class="fn-leg-lbl">{{ s.label }}</span>
                  <strong class="fn-leg-val">{{ s.value }}</strong>
                  <span class="fn-leg-pct">{{ pct(s.value, first) }}%</span>
                </li>
              </ul>
            </div>
          </section>
        </div>

        <!-- 3. Воронка + Рекомендации для админа -->
        <div class="fn-main-grid">
          <section class="adm-card adm-card--pad fn-card">
            <div class="fn-section-head">
              <div>
                <div class="adm-label">Пошаговая воронка</div>
                <p class="fn-muted">Конверсия от старта и потери между соседними этапами</p>
              </div>
              <span class="adm-badge">{{ data.total }} новичков</span>
            </div>
            <ol class="fn-steps">
              <li v-for="(s, i) in steps" :key="s.key" class="fn-step" :class="{ 'fn-step--worst': worst && worst.key === s.key }">
                <div class="fn-step__top">
                  <div class="fn-step__label">
                    <span class="fn-step__n">{{ i + 1 }}</span>
                    <span>{{ s.label }}</span>
                    <span v-if="worst && worst.key === s.key" class="fn-worst-tag">макс. отвал</span>
                  </div>
                  <div class="fn-step__meta">
                    <span v-if="s.lost > 0" class="fn-lost">−{{ s.lost }}</span>
                    <span v-if="s.of_prev != null" class="fn-muted">{{ s.of_prev }}% от пред.</span>
                    <strong class="fn-step__count">{{ s.count }}</strong>
                    <span class="fn-step__pct">{{ pct(s.count, first) }}%</span>
                  </div>
                </div>
                <div class="fn-step__bar" :title="`${s.count} из ${first}`">
                  <span :style="{ width: `${Math.max(2, pct(s.count, first))}%` }" />
                </div>
              </li>
            </ol>
          </section>

          <section class="adm-card adm-card--pad fn-card">
            <div class="fn-section-head">
              <div>
                <div class="adm-label">Рекомендации для админа</div>
                <p class="fn-muted">Автоматический разбор узких мест по текущим цифрам</p>
              </div>
              <span class="adm-badge adm-badge--ok">{{ recommendations.length }} совет{{ recommendations.length === 1 ? '' : recommendations.length < 5 ? 'а' : 'ов' }}</span>
            </div>
            <div class="fn-recs">
              <article v-for="r in recommendations" :key="r.id" class="fn-rec" :class="`fn-rec--${r.level}`">
                <div class="fn-rec__head">
                  <span class="fn-rec__badge">{{ r.badge }}</span>
                  <span class="fn-rec__metric">{{ r.metric }}</span>
                </div>
                <h3 class="fn-rec__title">{{ r.title }}</h3>
                <p class="fn-rec__text">{{ r.text }}</p>
                <div v-if="r.link || r.action" class="fn-rec__foot">
                  <RouterLink v-if="r.link" :to="r.link" class="adm-btn adm-btn--sm">{{ r.linkLabel }} →</RouterLink>
                  <button v-else-if="r.action" type="button" class="adm-btn adm-btn--sm" @click="r.action">{{ r.actionLabel }} →</button>
                </div>
              </article>
            </div>
          </section>
        </div>

        <!-- 4. Когорты по неделям -->
        <section class="adm-card fn-card">
          <div class="adm-card__head">
            <div class="adm-card__title">Когорты по неделям регистрации</div>
            <span class="fn-muted">доля дошедших от зарегистрировавшихся в ту неделю</span>
          </div>
          <div class="adm-table-scroll">
            <table class="adm-table fn-coh">
              <thead><tr><th>Неделя</th><th>Регистраций</th><th v-for="k in cohortKeys" :key="k[0]">{{ k[1] }}</th></tr></thead>
              <tbody>
                <tr v-for="c in data.cohorts" :key="c.start">
                  <td class="fn-week">
                    с {{ fmtWeek(c.start) }}
                    <span v-if="!c.mature" class="fn-young" title="Неделе меньше двух недель">идёт</span>
                    <span v-if="data.marks?.[c.start]" class="fn-mark" :title="data.marks[c.start]">★ {{ data.marks[c.start] }}</span>
                  </td>
                  <td class="adm-num">{{ c.registered }}</td>
                  <td v-for="k in cohortKeys" :key="k[0]" class="fn-cell adm-num" :style="cellStyle(c[k[0]], c.registered)" :title="`${c[k[0]]} из ${c.registered}`">{{ pct(c[k[0]], c.registered) }}%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 5. Каналы + Конструктор UTM -->
        <section class="adm-card fn-card">
          <div class="adm-card__head">
            <div class="adm-card__title">Детализация по каналам</div>
            <span class="fn-muted">конверсия каждого источника трафика</span>
          </div>
          <div class="adm-table-scroll">
            <table class="adm-table fn-coh fn-src">
              <thead><tr><th>Канал</th><th>Регистраций</th><th v-for="k in cohortKeys" :key="k[0]">{{ k[1] }}</th></tr></thead>
              <tbody>
                <tr v-for="r in data.by_source || []" :key="r.source">
                  <td>{{ srcLabel(r.source) }}</td>
                  <td class="adm-num">{{ r.registered }}</td>
                  <td v-for="k in cohortKeys" :key="k[0]" class="fn-cell adm-num" :style="cellStyle(r[k[0]], r.registered)" :title="`${r[k[0]]} из ${r.registered}`">{{ pct(r[k[0]], r.registered) }}%</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="fn-pad">
            <p class="fn-muted">Метки ставятся ссылкой с <code>?from=…</code> (или utm_source): сайт запоминает первую на 30 дней и сохраняет при регистрации.</p>
            <div class="fn-tag">
              <input v-model="tagName" class="adm-input" placeholder="tiktok, vk, hotmc, youtube…" aria-label="Название канала" />
              <span class="fn-muted">— готовые ссылки с меткой:</span>
            </div>
            <div v-if="tagLinks.length" class="fn-links">
              <div v-for="l in tagLinks" :key="l[1]" class="fn-link">
                <span>{{ l[0] }}</span>
                <code>{{ l[1] }}</code>
                <button type="button" class="adm-btn adm-btn--sm" @click="copy(l[1])">Копировать</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 6. Кого позвать обратно -->
        <section id="fn-stuck-section" class="adm-card fn-card">
          <div class="adm-card__head">
            <div class="adm-card__title">Кого позвать обратно</div>
            <button v-if="stuckList.length" type="button" class="adm-btn adm-btn--sm" @click="copyEmails">Скопировать почты ({{ stuckList.length }})</button>
          </div>
          <div class="fn-pad">
            <div class="adm-tabs">
              <button v-for="t in STUCK" :key="t[0]" type="button" class="adm-tab" :class="{ 'adm-tab--active': stuckTab === t[0] }" @click="stuckTab = t[0]">
                {{ t[1] }} <span class="fn-n">{{ data.stuck[t[0]]?.length || 0 }}</span>
              </button>
            </div>
            <p class="fn-muted">{{ STUCK.find((t) => t[0] === stuckTab)[2] }}.</p>
          </div>
          <div v-if="!stuckList.length" class="fn-pad fn-calm">Таких нет — отлично.</div>
          <div v-else class="adm-table-scroll">
            <table class="adm-table">
              <thead><tr><th>Игрок</th><th>Почта</th><th>Telegram</th><th>Откуда</th><th>Регистрация</th><th>Был последний раз</th><th>В игре</th></tr></thead>
              <tbody>
                <tr v-for="p in stuckList" :key="p.login">
                  <td><RouterLink v-if="p.nickname" :to="`/admin/players/${p.nickname}`" class="fn-nick">{{ p.nickname }}</RouterLink><span v-else>{{ p.login }}</span></td>
                  <td class="fn-dim">{{ p.email }}</td>
                  <td><span class="adm-badge" :class="p.telegram ? 'adm-badge--ok' : ''">{{ p.telegram ? 'привязан' : 'нет' }}</span></td>
                  <td class="fn-dim">{{ srcLabel(p.source) }}</td>
                  <td class="adm-num fn-dim">{{ fmtDate(p.registered_at) }}</td>
                  <td class="adm-num fn-dim">{{ fmtDate(p.last_seen_at) }}</td>
                  <td class="adm-num fn-dim">{{ p.playtime_min ? `${p.playtime_min} мин` : '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.fn-filters { display: flex; gap: 0.55rem; align-items: center; flex-wrap: wrap; }
.fn-sel { width: auto; min-width: 10.5rem; }
.fn-card { display: flex; flex-direction: column; }
.fn-muted { color: var(--adm-dim); font-size: 0.77rem; margin: 0; }
.fn-pad { padding: 0.85rem 1.1rem; display: flex; flex-direction: column; gap: 0.55rem; }
.fn-section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.9rem; }

/* KPI Strip */
.fn-kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0.85rem; }
@media (max-width: 1200px) { .fn-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 720px) { .fn-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.fn-kpi { padding: 0.95rem 1.1rem; display: flex; flex-direction: column; gap: 0.28rem; }
.fn-kpi__lbl { font-size: 0.68rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--adm-dim); }
.fn-kpi__val { font-size: 1.55rem; font-weight: 900; color: var(--adm-text); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; display: flex; align-items: baseline; gap: 0.45rem; }
.fn-kpi__pct { font-style: normal; font-size: 0.8rem; font-weight: 800; color: var(--adm-acc-text); background: var(--adm-acc-soft); border: 1px solid var(--adm-acc-line); padding: 0.08rem 0.42rem; border-radius: 999px; }
.fn-kpi__pct--ok { color: #6ee7b7; background: rgba(16, 185, 129, 0.14); border-color: rgba(16, 185, 129, 0.35); }
.fn-kpi__sub { font-size: 0.74rem; color: var(--adm-dim); }

/* Doughnut Charts Row */
.fn-donuts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
@media (max-width: 1280px) { .fn-donuts { grid-template-columns: 1fr; } }
.fn-donut-card { display: flex; flex-direction: column; gap: 0.85rem; }
.fn-donut-head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
.fn-donut-body { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 1rem; align-items: center; }
@media (max-width: 480px) { .fn-donut-body { grid-template-columns: 1fr; justify-items: center; } }
.fn-donut-wrap { position: relative; width: 148px; height: 148px; }
.fn-donut-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
.fn-donut-center b { font-size: 1.25rem; font-weight: 900; color: var(--adm-text); line-height: 1.05; font-variant-numeric: tabular-nums; }
.fn-donut-center span { font-size: 0.66rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--adm-dim); margin-top: 2px; }
.fn-legend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.42rem; min-width: 0; width: 100%; }
.fn-legend li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 36px; gap: 0.45rem; align-items: center; font-size: 0.77rem; }
.fn-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.fn-leg-lbl { color: var(--adm-mut); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fn-leg-val { color: var(--adm-text); font-weight: 800; font-variant-numeric: tabular-nums; }
.fn-leg-pct { color: var(--adm-dim); text-align: right; font-variant-numeric: tabular-nums; font-size: 0.72rem; }

/* Main 2-Column Row: Funnel + Recommendations */
.fn-main-grid { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 1rem; align-items: start; }
@media (max-width: 1120px) { .fn-main-grid { grid-template-columns: 1fr; } }

.fn-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.8rem; }
.fn-step { display: flex; flex-direction: column; gap: 0.35rem; }
.fn-step__top { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
.fn-step__label { display: flex; align-items: center; gap: 0.5rem; font-size: 0.85rem; font-weight: 700; color: var(--adm-text); }
.fn-step__n { width: 1.45rem; height: 1.45rem; border-radius: 50%; display: grid; place-items: center; font-size: 0.7rem; font-weight: 800; background: var(--adm-card-2); border: 1px solid var(--adm-line-strong); color: var(--adm-mut); flex: none; }
.fn-worst-tag { font-size: 0.64rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; padding: 0.1rem 0.42rem; border-radius: 999px; background: rgba(245, 158, 11, 0.16); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35); }
.fn-step__meta { display: flex; align-items: baseline; gap: 0.55rem; font-variant-numeric: tabular-nums; }
.fn-step__count { font-size: 0.98rem; font-weight: 900; color: var(--adm-text); }
.fn-step__pct { font-size: 0.76rem; color: var(--adm-dim); min-width: 2.3rem; text-align: right; }
.fn-lost { color: #f87171; font-weight: 800; font-size: 0.78rem; }
.fn-step__bar { height: 0.72rem; border-radius: 999px; background: rgba(255, 255, 255, 0.05); overflow: hidden; border: 1px solid var(--adm-line); }
.fn-step__bar span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--adm-acc), rgba(var(--adm-acc-rgb), 0.65)); transition: width 0.35s ease; }
.fn-step--worst .fn-step__bar span { background: linear-gradient(90deg, #f59e0b, #ef4444); }

/* Recommendations */
.fn-recs { display: flex; flex-direction: column; gap: 0.7rem; }
.fn-rec { padding: 0.85rem 0.95rem; border-radius: var(--adm-r-sm); border: 1px solid var(--adm-line-strong); background: rgba(255, 255, 255, 0.02); display: flex; flex-direction: column; gap: 0.32rem; }
.fn-rec--crit { border-color: rgba(248, 113, 113, 0.38); background: rgba(248, 113, 113, 0.06); }
.fn-rec--warn { border-color: rgba(251, 191, 36, 0.36); background: rgba(251, 191, 36, 0.06); }
.fn-rec--tip { border-color: rgba(56, 189, 248, 0.32); background: rgba(56, 189, 248, 0.05); }
.fn-rec--ok { border-color: rgba(52, 211, 153, 0.34); background: rgba(52, 211, 153, 0.06); }
.fn-rec__head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.fn-rec__badge { font-size: 0.65rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; padding: 0.12rem 0.48rem; border-radius: 999px; background: rgba(255, 255, 255, 0.08); color: var(--adm-text); }
.fn-rec--crit .fn-rec__badge { background: rgba(248, 113, 113, 0.2); color: #fca5a5; }
.fn-rec--warn .fn-rec__badge { background: rgba(251, 191, 36, 0.2); color: #fde68a; }
.fn-rec--tip .fn-rec__badge { background: rgba(56, 189, 248, 0.2); color: #7dd3fc; }
.fn-rec--ok .fn-rec__badge { background: rgba(52, 211, 153, 0.2); color: #6ee7b7; }
.fn-rec__metric { font-size: 0.74rem; font-weight: 700; color: var(--adm-mut); font-variant-numeric: tabular-nums; }
.fn-rec__title { margin: 0.1rem 0 0; font-size: 0.88rem; font-weight: 800; color: var(--adm-text); }
.fn-rec__text { margin: 0; font-size: 0.78rem; color: var(--adm-mut); line-height: 1.48; }
.fn-rec__foot { margin-top: 0.3rem; }

/* Cohorts, Sources & Stuck */
.fn-coh td, .fn-coh th { text-align: center; }
.fn-coh td:first-child, .fn-coh th:first-child { text-align: left; }
.fn-week { white-space: nowrap; }
.fn-young { margin-left: 0.4rem; font-size: 0.66rem; font-weight: 700; padding: 0.05rem 0.35rem; border-radius: 5px; background: var(--adm-card-2); color: var(--adm-dim); }
.fn-mark { display: block; margin-top: 0.15rem; font-size: 0.66rem; font-weight: 700; color: var(--adm-warn); }
.fn-cell { color: var(--adm-text); font-weight: 700; }
.fn-n { opacity: 0.6; font-size: 0.75em; margin-left: 0.15rem; }
.fn-nick { font-weight: 700; color: var(--adm-text); text-decoration: none; font-family: var(--adm-mono); }
.fn-nick:hover { color: var(--adm-acc-text); }
.fn-dim { color: var(--adm-dim); }
.fn-calm { color: var(--adm-ok); font-size: 0.84rem; }
.fn-src td:first-child { white-space: nowrap; }
.fn-tag { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
.fn-tag .adm-input { width: 14rem; }
.fn-links { display: flex; flex-direction: column; gap: 0.35rem; }
.fn-link { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; font-size: 0.8rem; }
.fn-link code { font-family: var(--adm-mono); font-size: 0.76rem; color: var(--adm-text); background: var(--adm-card-2); border: 1px solid var(--adm-line); border-radius: 6px; padding: 0.25rem 0.45rem; overflow-x: auto; white-space: nowrap; max-width: 100%; }
.fn-link span { min-width: 9rem; color: var(--adm-dim); }
</style>
