<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { apiRequest } from '../services/apiBase'
import { activeServer } from '../stores/serverStore'
import { useAuthStore } from '../stores/authStore'
import { usePageMeta } from '../composables/usePageMeta'

const { locale } = useI18n()
const auth = useAuthStore()
const isEn = computed(() => String(locale.value || '').startsWith('en'))

const loading = ref(true)
const summary = ref(null)
const now = ref(Date.now())
const copiedNick = ref(false)
const copiedIp = ref(false)
let clock = null

const FALLBACK_PROVIDERS = [
  { key: 'hotmc', name: 'HotMC', vote_url: '', voted_today: false, placeholder: true },
  { key: 'minecraftrating', name: 'MineCraftRating', vote_url: '', voted_today: false, placeholder: true },
  { key: 'tmonitoring', name: 'TMonitoring', vote_url: '', voted_today: false, placeholder: true },
  { key: 'monitoringminecraft', name: 'MonitoringMinecraft', vote_url: '', voted_today: false, placeholder: true },
]

const PROVIDER_VISUALS = {
  voidtop: { img: '/vote-cards/voidtop.webp', acc: '#8b5cf6', rgb: '139, 92, 246' },
  minecraftrating: { img: '/vote-cards/minecraftrating.webp', acc: '#f5b942', rgb: '245, 185, 66' },
  millida: { img: '/vote-cards/millida.webp', acc: '#06b6d4', rgb: '6, 182, 212' },
  hotmc: { img: '/vote-cards/hotmc.webp', acc: '#f97316', rgb: '249, 115, 22' },
  'minecraft-statistic': { img: '/vote-cards/minecraft-statistic.webp', acc: '#38bdf8', rgb: '56, 189, 248' },
  mcsl: { img: '/vote-cards/mcsl.webp', acc: '#22c55e', rgb: '34, 197, 94' },
  tmonitoring: { img: '/vote-cards/tmonitoring.webp', acc: '#10b981', rgb: '16, 185, 129' },
}

function providerVisual(p) {
  const k = String(p?.key || '').toLowerCase()
  if (PROVIDER_VISUALS[k]) return PROVIDER_VISUALS[k]
  const n = String(p?.name || '').toLowerCase()
  if (n.includes('voidtop')) return PROVIDER_VISUALS.voidtop
  if (n.includes('rating')) return PROVIDER_VISUALS.minecraftrating
  if (n.includes('millida')) return PROVIDER_VISUALS.millida
  if (n.includes('hotmc')) return PROVIDER_VISUALS.hotmc
  if (n.includes('statistic')) return PROVIDER_VISUALS['minecraft-statistic']
  if (n.includes('server-list') || n.includes('mcsl')) return PROVIDER_VISUALS.mcsl
  if (n.includes('tmonitoring')) return PROVIDER_VISUALS.tmonitoring
  return PROVIDER_VISUALS.voidtop
}

usePageMeta({
  title: isEn.value ? 'Vote for VoidRP' : 'Голосование за сервер',
  description: isEn.value
    ? 'Vote for VoidRP on Minecraft monitoring lists every day and receive automatic in-game rewards.'
    : 'Голосуй за VoidRP на мониторингах каждый день и получай автоматические награды в игре.',
  url: 'https://void-rp.ru/vote',
  breadcrumbs: [
    { name: isEn.value ? 'Home' : 'Главная', url: '/' },
    { name: isEn.value ? 'Vote' : 'Голосование' },
  ],
})

async function load() {
  loading.value = true
  try {
    const slug = activeServer.value?.slug
    const q = slug ? `?server=${encodeURIComponent(slug)}` : ''
    summary.value = await apiRequest(`/votes/public${q}`, { serverScope: false, toast: false })
  } catch {
    summary.value = null
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load()
  clock = setInterval(() => { now.value = Date.now() }, 1000)
})
onBeforeUnmount(() => clearInterval(clock))
watch(() => activeServer.value?.slug, () => load())

const providers = computed(() => {
  const list = summary.value?.providers || []
  return list.length ? list : FALLBACK_PROVIDERS
})
const hasConfiguredProviders = computed(() => (summary.value?.providers || []).length > 0)
const votedCount = computed(() => providers.value.filter((p) => p.voted_today).length)
const leaderboard = computed(() => summary.value?.leaderboard_30d || [])
const streakMilestones = computed(() => summary.value?.streak_milestones || [])
const myStreak = computed(() => Number(summary.value?.my_streak || 0))
const rewardText = computed(() => summary.value?.reward_text || '')
const rewardsServerName = computed(() => summary.value?.rewards_server?.name || 'VoidRP: SkyBlock')
const playerNick = computed(() => auth.user?.minecraft_nickname || auth.user?.site_login || '')
const isStaff = computed(() => Boolean(auth.user?.is_staff || auth.user?.is_superuser))

const resetCountdown = computed(() => {
  const iso = summary.value?.next_reset_msk
  let targetMs
  if (iso) {
    targetMs = new Date(iso).getTime()
  } else {
    // Fallback: next 00:00 UTC+3
    const mskMs = now.value + 3 * 3600 * 1000
    const nextDay = Math.floor(mskMs / 86400000) * 86400000 + 86400000
    targetMs = nextDay - 3 * 3600 * 1000
  }
  const diff = Math.max(0, Math.floor((targetMs - now.value) / 1000))
  const h = String(Math.floor(diff / 3600)).padStart(2, '0')
  const m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0')
  const s = String(diff % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
})

async function copyNick() {
  if (!playerNick.value) return
  try {
    await navigator.clipboard?.writeText(playerNick.value)
    copiedNick.value = true
    setTimeout(() => { copiedNick.value = false }, 1800)
  } catch { /* ignore */ }
}

async function copyIp() {
  try {
    await navigator.clipboard?.writeText('void-rp.ru')
    copiedIp.value = true
    setTimeout(() => { copiedIp.value = false }, 1800)
  } catch { /* ignore */ }
}
</script>

<template>
  <section class="vt-page">
    <div class="container-shell vt-wrap">
      <!-- Hero -->
      <header class="vt-hero">
        <div class="vt-hero__left">
          <div class="vt-kicker">✦ {{ isEn ? 'DAILY REWARDS' : 'ЕЖЕДНЕВНЫЕ НАГРАДЫ' }}</div>
          <h1 class="vt-title">{{ isEn ? 'Vote for VoidRP' : 'Голосуй за VoidRP' }}</h1>
          <p class="vt-sub">
            {{ isEn
              ? 'Support the project on monitoring lists once a day — rewards are delivered automatically on your next login.'
              : 'Поддержи проект на мониторингах раз в день — награда придёт автоматически в игре (или при следующем входе).'
            }}
          </p>
          <div class="vt-hero__pills">
            <button v-if="playerNick" type="button" class="vt-chip vt-chip--nick" @click="copyNick">
              <span>{{ isEn ? 'Your nick:' : 'Твой ник:' }}</span>
              <b>{{ playerNick }}</b>
              <em>{{ copiedNick ? '✓' : (isEn ? 'Copy' : 'Копировать') }}</em>
            </button>
            <RouterLink v-else to="/login" class="vt-chip vt-chip--nick">
              <span>{{ isEn ? 'Sign in to track your votes' : 'Войти, чтобы отслеживать голоса' }} →</span>
            </RouterLink>
            <button type="button" class="vt-chip" @click="copyIp">
              <span>IP:</span> <b>void-rp.ru</b> <em>{{ copiedIp ? '✓' : '⧉' }}</em>
            </button>
          </div>
        </div>

        <div class="vt-hero__stats">
          <div class="vt-kpi">
            <div class="vt-kpi__label">{{ isEn ? 'RESET IN (MSK)' : 'СБРОС ЧЕРЕЗ (МСК)' }}</div>
            <div class="vt-kpi__val vt-kpi__val--acc">{{ resetCountdown }}</div>
          </div>
          <div class="vt-kpi">
            <div class="vt-kpi__label">{{ isEn ? 'VOTES (30 DAYS)' : 'ГОЛОСОВ ЗА 30 ДН.' }}</div>
            <div class="vt-kpi__val">{{ summary?.total_votes_30d ?? 0 }}</div>
          </div>
          <div v-if="playerNick" class="vt-kpi">
            <div class="vt-kpi__label">{{ isEn ? 'TODAY / 30D' : 'СЕГОДНЯ / 30 ДН.' }}</div>
            <div class="vt-kpi__val">
              <b>{{ votedCount }}</b><small>/{{ providers.length }}</small>
              <span class="vt-kpi__sep">·</span>
              <span>{{ summary?.my_votes_30d ?? 0 }}</span>
            </div>
          </div>
        </div>
      </header>

      <!-- Monitoring Sites Grid -->
      <div class="vt-sec-head">
        <h2>{{ isEn ? 'Monitoring sites' : 'Площадки для голосования' }}</h2>
        <span v-if="!hasConfiguredProviders && isStaff" class="vt-admin-hint">
          <RouterLink to="/admin/retention">{{ isEn ? 'Configure links in Admin →' : 'Добавить ссылки в Админке →' }}</RouterLink>
        </span>
      </div>

      <div v-if="loading" class="vt-grid">
        <div v-for="n in 4" :key="n" class="vt-card vt-card--skel" />
      </div>

      <div v-else class="vt-grid">
        <article
          v-for="(p, idx) in providers"
          :key="p.key"
          class="vt-card"
          :class="{ 'is-done': p.voted_today, 'is-soon': !p.vote_url }"
          :style="{ '--p-acc': providerVisual(p).acc, '--p-rgb': providerVisual(p).rgb }"
        >
          <div class="vt-card__media" aria-hidden="true">
            <img :src="providerVisual(p).img" alt="" class="vt-card__img" loading="lazy" decoding="async" />
            <div class="vt-card__veil" />
          </div>

          <div class="vt-card__top">
            <div class="vt-card__num" :class="{ 'vt-card__num--crystal': p.key === 'voidtop' }">
              <img
                v-if="p.key === 'voidtop'"
                src="/voidtop-logo.png"
                alt="VoidTop"
                class="vt-card__crystal"
                width="28"
                height="28"
              />
              <template v-else>{{ String(idx + 1).padStart(2, '0') }}</template>
            </div>
            <div class="vt-card__info">
              <h3 class="vt-card__name">{{ p.name }}</h3>
              <span class="vt-card__meta">
                {{ p.voted_today
                  ? (isEn ? 'Vote counted today' : 'Голос засчитан сегодня')
                  : (p.vote_url ? (isEn ? 'Available once per day' : 'Доступно 1 раз в сутки') : (isEn ? 'Connecting soon' : 'Подключается'))
                }}
              </span>
            </div>
            <span class="vt-badge" :class="p.voted_today ? 'is-ok' : (p.vote_url ? 'is-ready' : 'is-dim')">
              {{ p.voted_today ? '✓' : (p.vote_url ? '●' : '○') }}
              {{ p.voted_today
                ? (isEn ? 'Done' : 'Готово')
                : (p.vote_url ? (isEn ? 'Ready' : 'Доступно') : (isEn ? 'Soon' : 'Скоро'))
              }}
            </span>
          </div>

          <a
            v-if="p.vote_url"
            :href="p.vote_url"
            target="_blank"
            rel="noopener noreferrer"
            class="vt-btn"
            :class="{ 'vt-btn--done': p.voted_today }"
          >
            <span>{{ p.voted_today ? (isEn ? 'Open site' : 'Открыть сайт') : (isEn ? 'Vote now' : 'Голосовать') }}</span>
            <span class="vt-btn__arrow">↗</span>
          </a>
          <div v-else class="vt-btn vt-btn--disabled">
            {{ isEn ? 'Link will appear soon' : 'Ссылка скоро появится' }}
          </div>
        </article>
      </div>

      <!-- Rewards & Login Streak Showcase -->
      <section v-if="rewardText || streakMilestones.length" class="vt-rewards">
        <div class="vt-rewards__head">
          <div>
            <div class="vt-kicker">✦ {{ isEn ? 'IN-GAME REWARDS' : 'НАГРАДЫ В ИГРЕ' }} · {{ rewardsServerName }}</div>
            <h2 class="vt-rewards__title">
              {{ isEn ? 'Vote daily & keep your login streak' : 'Награда за каждый голос и серию входов' }}
            </h2>
          </div>
          <div v-if="playerNick && myStreak > 0" class="vt-streak-pill">
            🔥 {{ isEn ? `Your streak: ${myStreak}d` : `Твоя серия: ${myStreak} дн.` }}
          </div>
        </div>

        <div v-if="rewardText" class="vt-pervote">
          <span class="vt-pervote__tag">{{ isEn ? 'PER VOTE' : 'ЗА КАЖДЫЙ ГОЛОС' }}</span>
          <b class="vt-pervote__val">{{ rewardText }}</b>
          <span class="vt-pervote__mul">× {{ providers.length }} {{ isEn ? 'sites/day' : 'площадок/день' }}</span>
        </div>

        <div v-if="streakMilestones.length" class="vt-streak-grid">
          <div
            v-for="m in streakMilestones"
            :key="m.day"
            class="vt-ms"
            :class="{ 'is-reached': myStreak >= m.day }"
          >
            <div class="vt-ms__top">
              <span class="vt-ms__day">{{ isEn ? `Day ${m.day}` : `День ${m.day}` }}</span>
              <span v-if="myStreak >= m.day" class="vt-ms__ok">✓</span>
            </div>
            <p class="vt-ms__txt">{{ m.reward }}</p>
          </div>
        </div>
      </section>

      <!-- How it works + Leaderboard Bento -->
      <div class="vt-bento">
        <section class="vt-panel">
          <h2 class="vt-panel__title">{{ isEn ? 'How to claim rewards' : 'Как получить награду' }}</h2>
          <ol class="vt-steps">
            <li>
              <span class="vt-steps__n">01</span>
              <div>
                <b>{{ isEn ? 'Pick a monitoring site above' : 'Выбери площадку выше' }}</b>
                <p>{{ isEn ? 'You can vote on every monitoring site once per day (resets at 00:00 MSK).' : 'Можно голосовать на каждом мониторинге раз в день — сброс ровно в 00:00 по Москве.' }}</p>
              </div>
            </li>
            <li>
              <span class="vt-steps__n">02</span>
              <div>
                <b>{{ isEn ? 'Enter your exact Minecraft nickname' : 'Укажи свой точный ник в Minecraft' }}</b>
                <p>{{ isEn ? 'Use the same nickname you play with on VoidRP.' : 'Вводи тот же ник, под которым ты заходишь через лаунчер VoidRP.' }}</p>
              </div>
            </li>
            <li>
              <span class="vt-steps__n">03</span>
              <div>
                <b>{{ isEn ? 'Receive bonus automatically in-game' : 'Забери награду в игре автоматически' }}</b>
                <p>{{ isEn ? 'Even if you are offline right now, your reward waits until your next login.' : 'Даже если ты сейчас не в игре, награда сохранится и выдастся сразу при следующем входе.' }}</p>
              </div>
            </li>
          </ol>
        </section>

        <section class="vt-panel">
          <div class="vt-panel__head">
            <h2 class="vt-panel__title">{{ isEn ? 'Top voters (30d)' : 'Топ голосующих за 30 дн.' }}</h2>
            <span class="vt-panel__sub">{{ summary?.server?.name || activeServer?.name || 'VoidRP' }}</span>
          </div>

          <div v-if="!leaderboard.length" class="vt-empty">
            {{ isEn ? 'Be the first on this month’s leaderboard!' : 'Стань первым в рейтинге голосующих этого месяца!' }}
          </div>
          <ul v-else class="vt-lb">
            <li v-for="(row, i) in leaderboard" :key="row.nickname" class="vt-lb__row">
              <span class="vt-lb__rank" :class="i === 0 ? 'is-1' : i === 1 ? 'is-2' : i === 2 ? 'is-3' : ''">
                {{ i + 1 }}
              </span>
              <img
                :src="`https://mc-heads.net/avatar/${encodeURIComponent(row.nickname)}/32`"
                alt=""
                width="26"
                height="26"
                class="vt-lb__head"
                loading="lazy"
              />
              <span class="vt-lb__nick">{{ row.nickname }}</span>
              <span class="vt-lb__cnt">{{ row.votes }} <small>{{ isEn ? 'votes' : 'гол.' }}</small></span>
            </li>
          </ul>
        </section>
      </div>

      <!-- Referral & Promo CTA Banner -->
      <section class="vt-ref">
        <div class="vt-ref__body">
          <div class="vt-kicker">✦ {{ isEn ? 'INVITE FRIENDS' : 'ПРИВЕДИ ДРУГА' }}</div>
          <h2>{{ isEn ? 'Want even more rewards?' : 'Хочешь ещё больше наград?' }}</h2>
          <p>
            {{ isEn
              ? 'Share your personal referral link — when your friend joins and plays on VoidRP, you both receive bonus rewards.'
              : 'Поделись своей реферальной ссылкой из профиля — когда друг зарегистрируется и зайдёт в игру, бонусы получите вы оба.'
            }}
          </p>
        </div>
        <div class="vt-ref__actions">
          <RouterLink :to="auth.isAuthenticated ? '/profile/referrals' : '/register'" class="vt-ref__btn">
            {{ auth.isAuthenticated
              ? (isEn ? 'Open referral center →' : 'Открыть реферальный центр →')
              : (isEn ? 'Create account →' : 'Создать аккаунт →')
            }}
          </RouterLink>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.vt-page { padding: 2.2rem 0 4.5rem; }
.vt-wrap { max-width: 1200px; display: flex; flex-direction: column; gap: 1.35rem; }

.vt-hero {
  display: grid;
  grid-template-columns: 1.35fr 0.9fr;
  gap: 1.25rem;
  align-items: center;
  padding: 1.65rem 1.8rem;
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background:
    radial-gradient(540px 220px at 0% 0%, rgba(var(--acc-rgb), 0.22), transparent 72%),
    linear-gradient(180deg, rgba(24, 29, 46, 0.88), rgba(12, 15, 26, 0.96));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 20px 50px rgba(0, 0, 0, 0.45);
}
@media (max-width: 900px) { .vt-hero { grid-template-columns: 1fr; padding: 1.35rem; } }

.vt-kicker {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--acc-pale);
}
.vt-title {
  margin: 0.35rem 0 0;
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 3.2vw, 2.25rem);
  font-weight: 800;
  letter-spacing: -0.025em;
  color: #fff;
}
.vt-sub { margin: 0.55rem 0 0; font-size: 0.94rem; line-height: 1.6; color: var(--site-text-2); max-width: 56ch; }

.vt-hero__pills { display: flex; flex-wrap: wrap; gap: 0.55rem; margin-top: 1.15rem; }
.vt-chip {
  display: inline-flex; align-items: center; gap: 0.45rem;
  padding: 0.46rem 0.85rem; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.05);
  color: var(--site-text-2); font-size: 0.8rem; font-weight: 600;
  cursor: pointer; text-decoration: none;
  transition: border-color 0.15s, background 0.15s, color 0.15s;
}
.vt-chip:hover { border-color: var(--acc); background: rgba(var(--acc-rgb), 0.14); color: #fff; }
.vt-chip b { font-family: var(--font-mono); color: #fff; }
.vt-chip em { font-style: normal; font-size: 0.72rem; color: var(--acc-pale); font-weight: 700; }

.vt-hero__stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.75rem; }
.vt-kpi {
  padding: 1rem 1.1rem;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 10, 18, 0.62);
}
.vt-kpi:first-child { grid-column: 1 / -1; }
.vt-kpi__label { font-family: var(--font-mono); font-size: 0.66rem; font-weight: 800; letter-spacing: 0.1em; color: var(--site-text-muted); }
.vt-kpi__val { margin-top: 0.3rem; font-family: var(--font-mono); font-size: 1.55rem; font-weight: 800; color: #fff; font-variant-numeric: tabular-nums; }
.vt-kpi__val--acc { color: var(--acc-pale); }
.vt-kpi__val small { font-size: 0.9rem; color: var(--site-text-muted); font-weight: 600; }
.vt-kpi__sep { margin: 0 0.45rem; color: var(--site-text-dim); }

.vt-sec-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin-top: 0.25rem; }
.vt-sec-head h2 { margin: 0; font-family: var(--font-display); font-size: 1.15rem; font-weight: 800; color: #fff; }
.vt-admin-hint a { font-size: 0.82rem; font-weight: 700; color: var(--acc-pale); }

.vt-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
@media (max-width: 760px) { .vt-grid { grid-template-columns: 1fr; } }

.vt-card {
  position: relative;
  overflow: hidden;
  padding: 1.25rem 1.35rem;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: #0d101b;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.09), 0 14px 36px rgba(0, 0, 0, 0.36);
  display: flex; flex-direction: column; gap: 1.05rem;
  transition: border-color 0.2s, transform 0.2s, box-shadow 0.2s;
}
.vt-card:hover {
  border-color: rgba(var(--p-rgb, var(--acc-rgb)), 0.55);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 18px 42px rgba(0, 0, 0, 0.48);
  transform: translateY(-2px);
}
.vt-card.is-done { border-color: rgba(52, 211, 153, 0.42); }
.vt-card--skel { height: 152px; opacity: 0.45; }

.vt-card__media {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
}
.vt-card__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: right center;
  opacity: 0.68;
  transition: transform 0.38s ease, opacity 0.25s ease;
}
.vt-card:hover .vt-card__img {
  transform: scale(1.045);
  opacity: 0.82;
}
.vt-card__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(96deg, rgba(10, 12, 21, 0.96) 0%, rgba(10, 12, 21, 0.84) 46%, rgba(10, 12, 21, 0.28) 100%),
    linear-gradient(180deg, rgba(10, 12, 21, 0.12) 0%, rgba(10, 12, 21, 0.72) 100%);
}

.vt-card__top, .vt-btn { position: relative; z-index: 1; }
.vt-card__top { display: flex; align-items: center; gap: 0.85rem; }
.vt-card__num {
  width: 2.6rem; height: 2.6rem; border-radius: 12px; flex-shrink: 0;
  display: grid; place-items: center;
  font-family: var(--font-mono); font-size: 0.9rem; font-weight: 800;
  background: rgba(var(--p-rgb, var(--acc-rgb)), 0.18);
  border: 1px solid rgba(var(--p-rgb, var(--acc-rgb)), 0.42);
  color: var(--p-acc, var(--acc-pale));
  backdrop-filter: blur(8px);
}
.vt-card__num--crystal {
  background: radial-gradient(circle at 50% 45%, rgba(168, 85, 247, 0.24), rgba(15, 17, 26, 0.88));
  border-color: rgba(192, 132, 252, 0.44);
}
.vt-card__crystal {
  width: 28px;
  height: 28px;
  object-fit: contain;
  filter: drop-shadow(0 0 8px rgba(168, 85, 247, 0.55));
  transition: transform 0.2s ease, filter 0.2s ease;
}
.vt-card:hover .vt-card__crystal {
  transform: scale(1.07);
  filter: drop-shadow(0 0 12px rgba(192, 132, 252, 0.78));
}
.vt-card__info { flex: 1; min-width: 0; }
.vt-card__name { margin: 0; font-family: var(--font-display); font-size: 1.02rem; font-weight: 800; color: #fff; }
.vt-card__meta { display: block; margin-top: 0.2rem; font-size: 0.8rem; color: var(--site-text-muted); }

.vt-badge {
  padding: 0.24rem 0.65rem; border-radius: 999px;
  font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700; white-space: nowrap;
}
.vt-badge.is-ok { background: rgba(52, 211, 153, 0.16); color: #6ee7b7; border: 1px solid rgba(52, 211, 153, 0.38); }
.vt-badge.is-ready { background: rgba(var(--acc-rgb), 0.18); color: var(--acc-pale); border: 1px solid rgba(var(--acc-rgb), 0.4); }
.vt-badge.is-dim { background: rgba(255, 255, 255, 0.06); color: var(--site-text-muted); border: 1px solid rgba(255, 255, 255, 0.1); }

.vt-btn {
  display: inline-flex; align-items: center; justify-content: space-between; gap: 0.5rem;
  width: 100%; padding: 0.66rem 0.95rem; border-radius: 11px;
  font-size: 0.85rem; font-weight: 700; text-decoration: none;
  background: rgba(12, 15, 25, 0.78);
  backdrop-filter: blur(10px);
  color: #f1f5f9;
  border: 1px solid rgba(var(--p-rgb, var(--acc-rgb)), 0.34);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  transition: background-color 0.18s, border-color 0.18s, color 0.18s, transform 0.14s;
}
.vt-btn__arrow {
  width: 24px; height: 24px; border-radius: 7px;
  display: grid; place-items: center;
  font-size: 0.82rem; font-weight: 800;
  background: rgba(var(--p-rgb, var(--acc-rgb)), 0.16);
  color: var(--p-acc, var(--acc-pale));
  transition: background-color 0.18s, color 0.18s, transform 0.16s;
}
.vt-card:hover .vt-btn:not(.vt-btn--disabled) {
  background: rgba(var(--p-rgb, var(--acc-rgb)), 0.16);
  border-color: rgba(var(--p-rgb, var(--acc-rgb)), 0.68);
  color: #fff;
}
.vt-card:hover .vt-btn__arrow {
  background: var(--p-acc, var(--acc));
  color: #090b12;
  transform: translate(1px, -1px);
}
.vt-btn--done {
  background: rgba(15, 20, 32, 0.65);
  color: var(--site-text-2);
  border-color: rgba(52, 211, 153, 0.28);
}
.vt-btn--done .vt-btn__arrow {
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}
.vt-btn--disabled {
  justify-content: center;
  background: rgba(255, 255, 255, 0.04);
  color: var(--site-text-dim);
  border-color: rgba(255, 255, 255, 0.08);
  cursor: default;
}
.vt-btn--disabled:hover { transform: none; }

.vt-bento { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 1rem; }
@media (max-width: 900px) { .vt-bento { grid-template-columns: 1fr; } }

.vt-rewards {
  padding: 1.35rem 1.45rem;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background:
    radial-gradient(460px 180px at 100% 0%, rgba(var(--acc-rgb), 0.16), transparent 72%),
    linear-gradient(180deg, rgba(20, 24, 39, 0.92), rgba(11, 14, 24, 0.96));
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}
.vt-rewards__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.85rem;
  flex-wrap: wrap;
}
.vt-rewards__title {
  margin: 0.3rem 0 0;
  font-family: var(--font-display);
  font-size: 1.1rem;
  font-weight: 800;
  color: #fff;
}
.vt-streak-pill {
  padding: 0.32rem 0.72rem;
  border-radius: 999px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 800;
  color: #fde68a;
  background: rgba(245, 185, 66, 0.14);
  border: 1px solid rgba(245, 185, 66, 0.36);
}
.vt-pervote {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.72rem 0.95rem;
  border-radius: 12px;
  background: rgba(var(--acc-rgb), 0.12);
  border: 1px solid rgba(var(--acc-rgb), 0.32);
}
.vt-pervote__tag {
  padding: 0.18rem 0.5rem;
  border-radius: 6px;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: #fff;
  background: rgba(var(--acc-rgb), 0.45);
}
.vt-pervote__val {
  flex: 1;
  min-width: 200px;
  font-size: 0.88rem;
  color: #f8fafc;
}
.vt-pervote__mul {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  color: var(--acc-pale);
  font-weight: 700;
}
.vt-streak-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.65rem;
}
@media (max-width: 960px) { .vt-streak-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .vt-streak-grid { grid-template-columns: 1fr; } }
.vt-ms {
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  background: rgba(8, 10, 18, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.vt-ms.is-reached {
  border-color: rgba(52, 211, 153, 0.42);
  background: rgba(52, 211, 153, 0.08);
}
.vt-ms__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}
.vt-ms__day {
  font-family: var(--font-mono);
  font-size: 0.74rem;
  font-weight: 800;
  color: var(--acc-pale);
}
.vt-ms.is-reached .vt-ms__day { color: #6ee7b7; }
.vt-ms__ok {
  font-size: 0.74rem;
  font-weight: 800;
  color: #34d399;
}
.vt-ms__txt {
  margin: 0;
  font-size: 0.76rem;
  line-height: 1.42;
  color: rgba(226, 232, 240, 0.84);
}
.vt-lb__head {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  image-rendering: pixelated;
  border: 1px solid rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
}
.vt-lb__cnt small {
  font-weight: 600;
  font-size: 0.72rem;
  color: var(--site-text-muted);
}

.vt-panel {
  padding: 1.35rem 1.45rem;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: linear-gradient(180deg, rgba(22, 27, 44, 0.82), rgba(12, 15, 26, 0.94));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.09);
}
.vt-panel__head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.6rem; margin-bottom: 1rem; }
.vt-panel__title { margin: 0 0 1rem; font-family: var(--font-display); font-size: 1rem; font-weight: 800; color: #fff; }
.vt-panel__head .vt-panel__title { margin: 0; }
.vt-panel__sub { font-family: var(--font-mono); font-size: 0.72rem; color: var(--site-text-muted); }

.vt-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.95rem; }
.vt-steps li { display: flex; gap: 0.85rem; align-items: flex-start; }
.vt-steps__n {
  width: 2.1rem; height: 2.1rem; border-radius: 9px; flex-shrink: 0;
  display: grid; place-items: center;
  font-family: var(--font-mono); font-size: 0.76rem; font-weight: 800;
  background: rgba(var(--acc-rgb), 0.16); color: var(--acc-pale); border: 1px solid rgba(var(--acc-rgb), 0.35);
}
.vt-steps b { display: block; font-size: 0.92rem; color: #fff; }
.vt-steps p { margin: 0.2rem 0 0; font-size: 0.83rem; line-height: 1.5; color: var(--site-text-muted); }

.vt-empty { padding: 1.8rem 1rem; text-align: center; font-size: 0.86rem; color: var(--site-text-muted); border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 14px; }
.vt-lb { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.45rem; }
.vt-lb__row {
  display: flex; align-items: center; gap: 0.75rem;
  padding: 0.55rem 0.75rem; border-radius: 12px;
  background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.06);
}
.vt-lb__rank {
  width: 1.7rem; height: 1.7rem; border-radius: 8px;
  display: grid; place-items: center;
  font-family: var(--font-mono); font-size: 0.76rem; font-weight: 800;
  background: rgba(255, 255, 255, 0.08); color: var(--site-text-2);
}
.vt-lb__rank.is-1 { background: rgba(245, 185, 66, 0.25); color: #fde68a; }
.vt-lb__rank.is-2 { background: rgba(203, 213, 225, 0.22); color: #f1f5f9; }
.vt-lb__rank.is-3 { background: rgba(217, 119, 6, 0.22); color: #fdba74; }
.vt-lb__nick { flex: 1; font-weight: 700; font-size: 0.9rem; color: #fff; }
.vt-lb__cnt { font-family: var(--font-mono); font-size: 0.85rem; font-weight: 800; color: var(--acc-pale); }

.vt-ref {
  display: flex; align-items: center; justify-content: space-between; gap: 1.25rem; flex-wrap: wrap;
  padding: 1.45rem 1.65rem;
  border-radius: 20px;
  border: 1px solid rgba(var(--acc-rgb), 0.34);
  background:
    radial-gradient(420px 160px at 100% 50%, rgba(var(--acc-rgb), 0.2), transparent 70%),
    linear-gradient(180deg, rgba(24, 29, 46, 0.85), rgba(12, 15, 26, 0.96));
}
.vt-ref h2 { margin: 0.25rem 0 0; font-family: var(--font-display); font-size: 1.2rem; font-weight: 800; color: #fff; }
.vt-ref p { margin: 0.35rem 0 0; font-size: 0.88rem; color: var(--site-text-2); max-width: 56ch; line-height: 1.55; }
.vt-ref__btn {
  display: inline-flex; align-items: center; padding: 0.78rem 1.35rem; border-radius: 13px;
  background: linear-gradient(135deg, var(--acc), var(--acc-deep));
  color: var(--acc-contrast); font-size: 0.88rem; font-weight: 800; text-decoration: none;
  border: 1px solid rgba(255, 255, 255, 0.22); white-space: nowrap;
}
.vt-ref__btn:hover { filter: brightness(1.08); }
</style>
