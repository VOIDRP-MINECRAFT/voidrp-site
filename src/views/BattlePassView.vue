<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../stores/authStore'
import { getBattlePassLeaderboard, getBattlePassProfile } from '../services/battlepassApi'
import { usePageMeta } from '../composables/usePageMeta.js'

const { t } = useI18n()

usePageMeta({
  title: t('meta.battlepassTitle'),
  description: t('meta.battlepassDesc'),
  url: 'https://void-rp.ru/battlepass',
})

const auth = useAuthStore()

const loading = ref(true)
const leaderboard = ref(null)
const myProfile = ref(null)

const MAX_LEVEL = 100
const XP_PER_LEVEL = 10000

const isAuthenticated = computed(() => !!auth.accessToken)

const podiumOrdered = computed(() => {
  const top = leaderboard.value?.entries?.slice(0, 3) ?? []
  if (top.length < 3) return top.map((e, i) => ({ ...e, place: i + 1 }))
  return [
    { ...top[1], place: 2 },
    { ...top[0], place: 1 },
    { ...top[2], place: 3 },
  ]
})
const rest = computed(() => leaderboard.value?.entries?.slice(3) ?? [])

function body3dUrl(nickname, place) {
  return `https://mc-heads.net/body/${encodeURIComponent(nickname)}/${place === 3 ? 'left' : 'right'}`
}

function onBodyError(e, nickname) {
  const img = e.currentTarget
  if (!img.dataset.fb) {
    img.dataset.fb = '1'
    img.classList.add('is-head-fb')
    img.src = headUrl(nickname)
  } else if (img.dataset.fb === '1') {
    img.dataset.fb = '2'
    img.src = `https://mc-heads.net/avatar/${encodeURIComponent(nickname)}/96`
  }
}

// Progress bar = XP within the current level (0–10000), not overall season progress
function xpPercent(xp) {
  return Math.round((xp % XP_PER_LEVEL) / XP_PER_LEVEL * 100)
}

function xpInLevel(xp) {
  return xp % XP_PER_LEVEL
}

function headUrl(nickname) {
  return `/api/v1/public/player-head/${encodeURIComponent(nickname)}`
}

function onHeadError(e, nickname) {
  e.currentTarget.onerror = null
  e.currentTarget.src = `https://mc-heads.net/avatar/${encodeURIComponent(nickname)}/32`
}

function fmtDate(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short' }).format(new Date(iso))
}

const PODIUM_CLASSES = ['bp-gold', 'bp-silver', 'bp-bronze']
const PODIUM_MEDALS = ['🥇', '🥈', '🥉']

async function load() {
  loading.value = true
  try {
    const [lb, profile] = await Promise.all([
      getBattlePassLeaderboard(),
      isAuthenticated.value && auth.playerAccount?.minecraft_uuid
        ? getBattlePassProfile(auth.playerAccount.minecraft_uuid).catch(() => null)
        : Promise.resolve(null),
    ])
    leaderboard.value = lb
    myProfile.value = profile
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="bp-page auth-page">

    <!-- ── Hero ──────────────────────────────────────────────────── -->
    <section class="bp-hero">
      <div class="bp-hero__glow" aria-hidden="true"></div>
      <div class="container-shell bp-hero__inner page-entry">
        <img src="/worlds/voxel-chest.webp" alt="" class="bp-hero__chest" loading="eager" decoding="async" />
        <div>
          <div class="bp-hero__badge">
            <span class="bp-star">✦</span>
            {{ leaderboard?.season ? t('battlepass.seasonLabel', { s: leaderboard.season }) : t('battlepass.seasonFallback') }}
          </div>
          <h1 class="bp-hero__title">{{ t('battlepass.title') }}</h1>
          <p class="bp-hero__desc">{{ t('battlepass.desc') }}</p>
        </div>
      </div>
    </section>

    <div class="container-shell bp-body space-y-4">

      <!-- ── My card ────────────────────────────────────────────── -->
      <template v-if="isAuthenticated">
        <div v-if="loading" class="skeleton h-28 rounded-2xl"></div>

        <div v-else-if="myProfile" class="bp-mycard" :class="myProfile.has_premium ? 'bp-mycard--premium' : 'bp-mycard--free'">
          <div class="bp-mycard__left">
            <div class="bp-mycard__label">{{ t('battlepass.myProgress') }}</div>
            <div class="bp-mycard__level">
              {{ t('battlepass.level') }} <span class="bp-mycard__lvnum">{{ myProfile.level }}</span>
              <span class="bp-mycard__lvmax">/ {{ MAX_LEVEL }}</span>
            </div>
            <div class="bp-mycard__bar-wrap">
              <div
                class="bp-mycard__bar-fill"
                :style="{
                  width: xpPercent(myProfile.xp) + '%',
                  background: myProfile.has_premium
                    ? 'linear-gradient(90deg,#f59e0b,#f97316)'
                    : 'linear-gradient(90deg,#6366f1,#8b5cf6)',
                }"
              ></div>
            </div>
            <div class="bp-mycard__xp">{{ xpInLevel(myProfile.xp) }} / {{ XP_PER_LEVEL }} XP</div>
          </div>
          <div class="bp-mycard__right">
            <span v-if="myProfile.has_premium" class="bp-badge bp-badge--premium">✦ Premium</span>
            <span v-else class="bp-badge bp-badge--free">{{ t('battlepass.freeTier') }}</span>
            <div v-if="myProfile.has_premium && myProfile.premium_expires_at" class="bp-mycard__expires">
              {{ t('battlepass.premiumUntil') }} {{ fmtDate(myProfile.premium_expires_at) }}
            </div>
          </div>
        </div>

        <div v-else class="surface-card bp-nodata">
          <span class="text-slate-400 text-sm">{{ t('battlepass.noData') }}</span>
        </div>
      </template>

      <!-- ── Guest CTA ──────────────────────────────────────────── -->
      <div v-else class="bp-guest-cta">
        <div class="bp-guest-cta__icon">✦</div>
        <div>
          <div class="bp-guest-cta__title">{{ t('battlepass.guestTitle') }}</div>
          <div class="bp-guest-cta__sub">{{ t('battlepass.guestSub') }}</div>
        </div>
        <RouterLink to="/login" class="bp-guest-cta__btn">{{ t('battlepass.guestBtn') }}</RouterLink>
      </div>

      <!-- ── Leaderboard ─────────────────────────────────────────── -->
      <section>
        <div class="section-kicker !mb-2">{{ t('battlepass.leaderboardKicker') }}</div>
        <h2 class="text-xl font-black tracking-tight text-slate-50 mb-3">{{ t('battlepass.leaderboardTitle') }}</h2>

        <!-- skeleton -->
        <div v-if="loading" class="space-y-2">
          <div v-for="i in 6" :key="i" class="skeleton h-14 rounded-2xl"></div>
        </div>

        <template v-else-if="leaderboard?.entries?.length">
          <!-- Podium top-3 (Full-Body 3D Minecraft Skins on Sculpted Voxel Pedestals) -->
          <div class="bp-podium">
            <RouterLink
              v-for="entry in podiumOrdered"
              :key="entry.minecraft_uuid"
              :to="`/u/${entry.minecraft_nickname}`"
              class="bp-podium__card"
              :class="`bp-place--${entry.place}`"
            >
              <span class="bp-podium__crown" :class="`is-p${entry.place}`" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22">
                  <path v-if="entry.place === 1" d="m3 7 4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7Zm2.5 13h13v2h-13v-2Z" />
                  <polygon v-else points="12,3 19,12 12,21 5,12" />
                </svg>
              </span>
              <div class="bp-podium__figure">
                <img
                  :src="body3dUrl(entry.minecraft_nickname, entry.place)"
                  :alt="entry.minecraft_nickname"
                  class="bp-podium__body3d"
                  loading="lazy"
                  @error="(e) => onBodyError(e, entry.minecraft_nickname)"
                />
              </div>
              <div class="bp-podium__block" :class="PODIUM_CLASSES[entry.place - 1]">
                <span class="bp-podium__rank-chip">#{{ entry.place }}</span>
                <span class="bp-podium__nick">{{ entry.minecraft_nickname }}</span>
                <div class="bp-podium__lvl-row">
                  <span class="bp-podium__lvl">{{ t('battlepass.lvl') }} {{ entry.level }}</span>
                  <span v-if="entry.has_premium" class="bp-badge bp-badge--premium bp-badge--sm">✦</span>
                </div>
                <div class="bp-podium__bar-wrap">
                  <div
                    class="bp-podium__bar-fill"
                    :style="{
                      width: xpPercent(entry.xp) + '%',
                      background: entry.has_premium
                        ? 'linear-gradient(90deg,#f59e0b,#f97316)'
                        : 'linear-gradient(90deg,#6366f1,#8b5cf6)',
                    }"
                  ></div>
                </div>
              </div>
            </RouterLink>
          </div>

          <!-- Rest of list -->
          <div v-if="rest.length" class="surface-card bp-table-card mt-3">
            <div class="bp-row bp-row--header">
              <span class="bp-col-rank">#</span>
              <span class="bp-col-player">{{ t('battlepass.colPlayer') }}</span>
              <span class="bp-col-level">{{ t('battlepass.colLevel') }}</span>
              <span class="bp-col-xp">XP</span>
            </div>
            <div
              v-for="entry in rest"
              :key="entry.minecraft_uuid"
              class="bp-row"
            >
              <span class="bp-col-rank text-slate-500">{{ entry.rank }}</span>
              <span class="bp-col-player">
                <img
                  :src="headUrl(entry.minecraft_nickname)"
                  :alt="entry.minecraft_nickname"
                  class="bp-row__avatar"
                  @error="(e) => onHeadError(e, entry.minecraft_nickname)"
                />
                <RouterLink :to="`/u/${entry.minecraft_nickname}`" class="bp-row__nick">
                  {{ entry.minecraft_nickname }}
                </RouterLink>
                <span v-if="entry.has_premium" class="bp-badge bp-badge--premium bp-badge--sm ml-1">✦</span>
              </span>
              <span class="bp-col-level font-bold text-slate-100">{{ entry.level }}</span>
              <span class="bp-col-xp">
                <div class="bp-row__bar-wrap">
                  <div
                    class="bp-row__bar-fill"
                    :style="{
                      width: xpPercent(entry.xp) + '%',
                      background: entry.has_premium
                        ? 'linear-gradient(90deg,#f59e0b,#f97316)'
                        : 'linear-gradient(90deg,#6366f1,#8b5cf6)',
                    }"
                  ></div>
                </div>
                <span class="text-xs text-slate-500 ml-1">{{ entry.xp.toLocaleString() }}</span>
              </span>
            </div>
          </div>
        </template>

        <div v-else-if="!loading" class="surface-card bp-empty">
          <p class="text-slate-400 text-sm text-center py-6">{{ t('battlepass.empty') }}</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* ── Page layout ───────────────────────────────────────────────── */
.bp-page { min-height: 100vh; }
.bp-body { padding-top: 1.75rem; padding-bottom: 4rem; }

/* ── Hero ──────────────────────────────────────────────────────── */
.bp-hero {
  position: relative;
  overflow: hidden;
  padding: 3.2rem 0 2.6rem;
  background: linear-gradient(180deg, rgba(245, 185, 66, 0.08) 0%, transparent 100%);
  border-bottom: 1px solid rgba(245, 185, 66, 0.12);
}
.bp-hero__glow {
  position: absolute; inset: 0;
  background: radial-gradient(ellipse 65% 65% at 50% 0%, rgba(245, 185, 66, 0.16), transparent);
  pointer-events: none;
}
.bp-hero__inner {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 1.75rem;
}
.bp-hero__chest {
  width: 7.4rem;
  height: 7.4rem;
  object-fit: contain;
  flex-shrink: 0;
  filter: drop-shadow(0 16px 28px rgba(0, 0, 0, 0.78)) drop-shadow(0 0 26px rgba(245, 185, 66, 0.35));
  animation: bp-chest-bob 4s ease-in-out infinite;
}
@keyframes bp-chest-bob {
  0%, 100% { transform: translateY(0) rotate(-1deg); }
  50% { transform: translateY(-7px) rotate(1.5deg); }
}
@media (max-width: 640px) {
  .bp-hero__inner { flex-direction: column; text-align: center; gap: 1rem; }
  .bp-hero__chest { width: 5.8rem; height: 5.8rem; }
}
.bp-hero__badge {
  display: inline-flex; align-items: center; gap: 0.45rem;
  background: rgba(245, 185, 66, 0.14);
  border: 1px solid rgba(245, 185, 66, 0.34);
  color: #fde68a;
  font-family: var(--font-mono);
  font-size: 0.7rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;
  padding: 0.34rem 0.84rem; border-radius: 999px; margin-bottom: 1rem;
}
.bp-star { font-size: 0.65rem; }
.bp-hero__title {
  font-family: var(--font-display);
  font-size: clamp(1.85rem, 3.8vw, 2.75rem);
  font-weight: 800; letter-spacing: -0.03em;
  color: #fff;
  line-height: 1.1; margin-bottom: 0.75rem;
}
.bp-hero__desc {
  font-size: 0.95rem; color: var(--site-text-muted); max-width: 540px; line-height: 1.65;
}

/* ── My card ───────────────────────────────────────────────────── */
.bp-mycard {
  display: flex; align-items: center; justify-content: space-between; gap: 1.5rem;
  padding: 1.35rem 1.6rem;
  border-radius: 20px;
  flex-wrap: wrap;
}
.bp-mycard--premium {
  background: radial-gradient(ellipse 80% 90% at 0% 0%, rgba(245, 185, 66, 0.14), transparent 65%), #0b0c12;
  border: 1px solid rgba(245, 185, 66, 0.34);
}
.bp-mycard--free {
  background: radial-gradient(ellipse 80% 90% at 0% 0%, rgba(var(--acc-rgb), 0.15), transparent 65%), #0b0c12;
  border: 1px solid rgba(var(--acc-rgb), 0.28);
}
.bp-mycard__label {
  font-family: var(--font-mono);
  font-size: 0.7rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase;
  color: var(--site-text-dim); margin-bottom: 0.4rem;
}
.bp-mycard__level { font-size: 1rem; color: var(--site-text-2); margin-bottom: 0.6rem; }
.bp-mycard__lvnum { font-family: var(--font-display); font-size: 1.65rem; font-weight: 800; color: #fff; margin: 0 0.2rem; }
.bp-mycard__lvmax { font-family: var(--font-mono); font-size: 0.85rem; color: var(--site-text-dim); }
.bp-mycard__bar-wrap {
  width: 230px; height: 6px; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden;
}
.bp-mycard__bar-fill { height: 100%; border-radius: 999px; transition: width 0.6s ease; }
.bp-mycard__xp { font-family: var(--font-mono); font-size: 0.72rem; color: var(--site-text-muted); margin-top: 0.45rem; }
.bp-mycard__right { display: flex; flex-direction: column; align-items: flex-end; gap: 0.5rem; }
.bp-mycard__expires { font-size: 0.72rem; color: #fde68a; }

/* ── Badges ────────────────────────────────────────────────────── */
.bp-badge {
  display: inline-flex; align-items: center; gap: 0.25rem;
  border-radius: 999px; font-family: var(--font-mono); font-weight: 700; padding: 0.26rem 0.68rem; font-size: 0.72rem;
}
.bp-badge--premium {
  background: rgba(245, 185, 66, 0.18); border: 1px solid rgba(245, 185, 66, 0.38); color: #fde68a;
}
.bp-badge--free {
  background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); color: var(--site-text-2);
}
.bp-badge--sm { padding: 0.15rem 0.45rem; font-size: 0.65rem; }

/* ── Guest CTA ─────────────────────────────────────────────────── */
.bp-guest-cta {
  display: flex; align-items: center; gap: 1rem;
  padding: 1.3rem 1.55rem; border-radius: 20px;
  background: radial-gradient(ellipse 70% 90% at 0% 0%, rgba(var(--acc-rgb), 0.14), transparent 65%), #0b0c12;
  border: 1px solid rgba(var(--acc-rgb), 0.26);
  flex-wrap: wrap;
}
.bp-guest-cta__icon {
  font-size: 1.45rem; color: var(--acc-pale); width: 2.65rem; height: 2.65rem;
  display: flex; align-items: center; justify-content: center;
  background: rgba(var(--acc-rgb), 0.15); border: 1px solid rgba(var(--acc-rgb), 0.3); border-radius: 12px;
  flex-shrink: 0;
}
.bp-guest-cta__title { font-weight: 700; color: #fff; font-size: 0.96rem; }
.bp-guest-cta__sub { font-size: 0.82rem; color: var(--site-text-muted); margin-top: 0.15rem; }
.bp-guest-cta__btn {
  margin-left: auto;
  background: linear-gradient(180deg, var(--acc-soft), var(--acc) 50%, var(--acc-deep));
  color: var(--acc-contrast);
  font-size: 0.82rem; font-weight: 700;
  padding: 0.55rem 1.25rem; border-radius: 12px;
  text-decoration: none; transition: filter 0.15s, transform 0.15s;
  white-space: nowrap;
}
.bp-guest-cta__btn:hover { filter: brightness(1.08); transform: translateY(-1px); }

/* ── Podium (3D Full-Body Skins on Sculpted Voxel Pedestals) ───── */
.bp-podium {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end;
  gap: 1.15rem; max-width: 880px; margin: 1.2rem auto 1.65rem;
}
@media (max-width: 720px) {
  .bp-podium { grid-template-columns: 1fr; gap: 1.3rem; }
  .bp-place--1 { order: -1; }
}
.bp-podium__card {
  display: flex; flex-direction: column; align-items: center; text-align: center; text-decoration: none;
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.bp-podium__card:hover { transform: translateY(-6px); }
.bp-podium__crown {
  display: inline-grid; place-items: center; margin-bottom: 0.35rem;
  color: #fde047; filter: drop-shadow(0 4px 12px rgba(245, 185, 66, 0.55));
}
.bp-podium__crown.is-p2 { color: #cbd5e1; }
.bp-podium__crown.is-p3 { color: #fdba74; }
.bp-podium__figure {
  height: 155px; display: flex; align-items: flex-end; justify-content: center; z-index: 2; margin-bottom: -10px;
}
.bp-place--1 .bp-podium__figure { height: 184px; }
.bp-podium__body3d {
  max-height: 100%; width: auto; object-fit: contain;
  filter: drop-shadow(0 16px 24px rgba(0, 0, 0, 0.78));
  transition: transform 0.24s ease;
}
.bp-podium__card:hover .bp-podium__body3d { transform: scale(1.06) translateY(-3px); }
.bp-podium__body3d.is-head-fb { width: 68px; height: 68px; margin-bottom: 16px; border-radius: 12px; image-rendering: pixelated; }

.bp-podium__block {
  width: 100%; display: flex; flex-direction: column; align-items: center; gap: 0.45rem;
  padding: 1.15rem 1rem 1rem; border-radius: 10px;
  border: 2px solid rgba(203, 213, 225, 0.26); background: #0c0d14;
  box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.14), 0 6px 0 #05060b, 0 18px 40px rgba(0, 0, 0, 0.52);
}
.bp-gold {
  padding-top: 1.45rem; padding-bottom: 1.2rem;
  background: radial-gradient(ellipse 90% 80% at 50% 0%, rgba(245, 185, 66, 0.26), transparent 72%), #12100d;
  border-color: rgba(250, 204, 21, 0.62);
  box-shadow: inset 0 3px 0 rgba(254, 240, 138, 0.4), 0 6px 0 #261904, 0 22px 50px rgba(245, 185, 66, 0.2);
}
.bp-silver { border-color: rgba(203, 213, 225, 0.34); }
.bp-bronze { border-color: rgba(234, 155, 92, 0.42); }
.bp-podium__rank-chip {
  padding: 0.12rem 0.52rem; border-radius: 6px; background: rgba(255, 255, 255, 0.08);
  font-family: var(--font-mono); font-size: 0.7rem; font-weight: 800; color: #cbd5e1;
}
.bp-gold .bp-podium__rank-chip { background: #f5b942; color: #1c1100; }
.bp-bronze .bp-podium__rank-chip { background: rgba(234, 155, 92, 0.22); color: #fdba74; }
.bp-podium__nick { font-family: var(--font-display); font-weight: 800; font-size: 0.94rem; color: #fff; }
.bp-podium__lvl-row { display: inline-flex; align-items: center; gap: 0.35rem; }
.bp-podium__lvl { font-family: var(--font-mono); font-size: 0.78rem; color: var(--site-text-muted); }
.bp-podium__bar-wrap { width: 100%; height: 5px; border-radius: 999px; background: rgba(255,255,255,0.08); overflow: hidden; margin-top: 0.2rem; }
.bp-podium__bar-fill { height: 100%; border-radius: 999px; transition: width 0.6s ease; }

/* ── Table rows ────────────────────────────────────────────────── */
.bp-table-card { padding: 0; overflow: hidden; }
.bp-row {
  display: grid;
  grid-template-columns: 2.5rem 1fr 3.8rem 6.5rem;
  align-items: center;
  padding: 0.68rem 1.1rem;
  border-bottom: 1px solid rgba(255,255,255,0.045);
  gap: 0.55rem;
}
.bp-row:last-child { border-bottom: none; }
.bp-row--header {
  font-family: var(--font-mono);
  font-size: 0.66rem; font-weight: 700; letter-spacing: 0.1em;
  text-transform: uppercase; color: var(--site-text-dim);
  border-bottom: 1px solid rgba(255,255,255,0.08) !important;
  padding-top: 0.8rem; padding-bottom: 0.8rem;
}
.bp-col-rank { text-align: center; font-family: var(--font-mono); font-size: 0.8rem; font-weight: 700; }
.bp-col-player { display: flex; align-items: center; gap: 0.55rem; min-width: 0; }
.bp-col-level { text-align: center; font-family: var(--font-mono); font-size: 0.82rem; }
.bp-col-xp { display: flex; align-items: center; gap: 0.45rem; }
.bp-row__avatar { width: 26px; height: 26px; border-radius: 6px; image-rendering: pixelated; flex-shrink: 0; }
.bp-row__nick {
  font-size: 0.86rem; font-weight: 700; color: #f3f4f8; text-decoration: none;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.bp-row__nick:hover { color: var(--acc-pale); }
.bp-row__bar-wrap { flex: 1; height: 4px; border-radius: 999px; background: rgba(255,255,255,0.07); overflow: hidden; }
.bp-row__bar-fill { height: 100%; border-radius: 999px; transition: width 0.6s ease; }

.bp-nodata, .bp-empty {
  display: flex; align-items: center; justify-content: center;
  padding: 1.75rem; border-radius: 20px;
}
</style>
