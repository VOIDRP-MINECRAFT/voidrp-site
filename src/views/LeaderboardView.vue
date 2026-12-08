<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { getProgressionLeaderboard } from '../services/progressionApi'
import { API_BASE_URL } from '../services/apiBase'
import { toastError } from '../services/toast'
import { usePageMeta } from '../composables/usePageMeta.js'

const { t } = useI18n()

usePageMeta({
  title: t('meta.leaderboardTitle'),
  description: t('meta.leaderboardDesc'),
  url: 'https://void-rp.ru/leaderboard',
  breadcrumbs: [
    { name: t('nav.home'), url: '/' },
    { name: t('meta.leaderboardTitle') },
  ],
})

const TIER_ICONS = {
  mechanisms_age: '⚙️',
  steel_age: '🔩',
  energy_age: '⚡',
  automation_age: '🤖',
  industry_age: '🏭',
  quantum_age: '⚛️',
  singularity_age: '🌀',
  transcendence: '✨',
  magic_path: '🔮',
  arcane_path: '🕯️',
  hunter_path: '🐉',
  starlight_path: '🌟',
  draconic_path: '🔥',
}

const loading = ref(true)
const leaderboard = ref(null)
const activeTier = ref(null)

function fmtDate(iso) {
  if (!iso) return '—'
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  )
}

function headUrl(nick) {
  return `${API_BASE_URL}/public/player-head/${encodeURIComponent(nick)}`
}
function onHeadError(e, nick) {
  if (!e.target.dataset.fb) {
    e.target.dataset.fb = '1'
    e.target.src = `https://mc-heads.net/avatar/${encodeURIComponent(nick)}/64`
  }
}

async function load() {
  loading.value = true
  try {
    const data = await getProgressionLeaderboard()
    leaderboard.value = data
    if (data?.tiers?.length) {
      activeTier.value = data.tiers[0].tier_name
    }
  } catch (e) {
    toastError(e.message || t('leaderboard.loadError'))
  } finally {
    loading.value = false
  }
}

const activeTierData = computed(() => {
  if (!leaderboard.value || !activeTier.value) return null
  return leaderboard.value.tiers.find((tier) => tier.tier_name === activeTier.value) || null
})

onMounted(load)
</script>

<template>
  <section class="lbd auth-page">
    <div class="container-shell">
      <header class="lbd__head page-entry">
        <div class="section-kicker">{{ t('leaderboard.kicker') }}</div>
        <h1 class="lbd__title">{{ t('leaderboard.title') }}</h1>
        <p class="lbd__sub">{{ t('leaderboard.desc') }}</p>
      </header>

      <div v-if="loading" class="space-y-4">
        <div class="skeleton h-12 rounded-2xl" />
        <div class="skeleton h-72 rounded-[24px]" />
      </div>

      <template v-else-if="leaderboard">
        <div class="lbd__tabs page-entry">
          <button
            v-for="tier in leaderboard.tiers"
            :key="tier.tier_name"
            type="button"
            class="lbd__tab"
            :class="{ 'is-on': activeTier === tier.tier_name }"
            @click="activeTier = tier.tier_name"
          >
            <span>{{ TIER_ICONS[tier.tier_name] || '🏆' }}</span>
            <span>{{ tier.tier_label }}</span>
            <span class="lbd__tab-cnt">{{ tier.entries.length }}</span>
          </button>
        </div>

        <section v-if="activeTierData" class="surface-card lbd__board page-entry">
          <div class="lbd__board-head">
            <span class="lbd__board-ic">{{ TIER_ICONS[activeTierData.tier_name] || '🏆' }}</span>
            <div>
              <h2 class="lbd__board-title">{{ activeTierData.tier_label }}</h2>
              <p class="lbd__board-sub">{{ t('leaderboard.topCount', { n: activeTierData.entries.length }) }}</p>
            </div>
          </div>

          <div v-if="activeTierData.entries.length === 0" class="lbd__empty">
            {{ t('leaderboard.noEntries') }}
          </div>

          <div v-else class="lbd__rows">
            <div
              v-for="entry in activeTierData.entries"
              :key="entry.minecraft_nickname"
              class="lbd__row"
            >
              <span class="lbd__rank">
                {{ entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : entry.rank }}
              </span>

              <img
                :src="headUrl(entry.minecraft_nickname)"
                :alt="entry.minecraft_nickname"
                class="lbd__ava"
                loading="lazy"
                @error="e => onHeadError(e, entry.minecraft_nickname)"
              />

              <div class="lbd__who">
                <RouterLink :to="`/u/${entry.minecraft_nickname}`" class="lbd__nick">
                  {{ entry.minecraft_nickname }}
                </RouterLink>
                <p class="lbd__date">{{ fmtDate(entry.unlocked_at) }}</p>
              </div>

              <span v-if="entry.rank === 1" class="lbd__pioneer">
                {{ t('leaderboard.first') }}
              </span>
            </div>
          </div>
        </section>
      </template>

      <div v-else class="surface-card p-8 text-center text-sm" style="color: var(--site-text-muted)">
        {{ t('leaderboard.noData') }}
      </div>
    </div>
  </section>
</template>

<style scoped>
.lbd { padding: 2.2rem 0 4.5rem; }
.lbd__head { margin-bottom: 1.75rem; }
.lbd__title { margin: 0; font-family: var(--font-display); font-size: clamp(1.7rem, 3.2vw, 2.5rem); font-weight: 800; color: #fff; }
.lbd__sub { margin: 0.6rem 0 0; font-size: 0.95rem; color: var(--site-text-muted); }

.lbd__tabs { display: flex; flex-wrap: wrap; gap: 0.45rem; margin-bottom: 1.4rem; }
.lbd__tab {
  display: inline-flex; align-items: center; gap: 0.45rem;
  padding: 0.48rem 0.92rem; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(12, 13, 19, 0.85);
  color: var(--site-text-2); font-size: 0.82rem; font-weight: 700; cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease, color 0.16s ease;
}
.lbd__tab:hover { color: #fff; border-color: rgba(var(--acc-rgb), 0.38); }
.lbd__tab.is-on {
  border-color: rgba(var(--acc-rgb), 0.6);
  background: rgba(var(--acc-rgb), 0.22);
  color: #fff;
}
.lbd__tab-cnt { font-family: var(--font-mono); font-size: 0.72rem; opacity: 0.65; }

.lbd__board { padding: 0; overflow: hidden; }
.lbd__board-head {
  display: flex; align-items: center; gap: 0.85rem;
  padding: 1.1rem 1.35rem; border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}
.lbd__board-ic { font-size: 1.55rem; line-height: 1; }
.lbd__board-title { margin: 0; font-family: var(--font-display); font-size: 1rem; font-weight: 800; color: #fff; }
.lbd__board-sub { margin: 0.15rem 0 0; font-family: var(--font-mono); font-size: 0.72rem; color: var(--site-text-dim); }
.lbd__empty { padding: 2.5rem 1rem; text-align: center; font-size: 0.9rem; color: var(--site-text-muted); }

.lbd__rows { display: flex; flex-direction: column; }
.lbd__row {
  display: flex; align-items: center; gap: 0.85rem;
  padding: 0.78rem 1.35rem; border-bottom: 1px solid rgba(255, 255, 255, 0.045);
  transition: background 0.14s ease;
}
.lbd__row:last-child { border-bottom: 0; }
.lbd__row:hover { background: rgba(255, 255, 255, 0.03); }
.lbd__rank { width: 2rem; text-align: center; font-family: var(--font-mono); font-size: 0.82rem; font-weight: 700; color: var(--site-text-dim); flex-shrink: 0; }
.lbd__ava { width: 32px; height: 32px; border-radius: 8px; image-rendering: pixelated; background: #141620; flex-shrink: 0; }
.lbd__who { min-width: 0; flex: 1; }
.lbd__nick { font-size: 0.92rem; font-weight: 700; color: #f3f4f8; }
.lbd__nick:hover { color: var(--acc-pale); }
.lbd__date { margin: 0.1rem 0 0; font-family: var(--font-mono); font-size: 0.72rem; color: var(--site-text-dim); }
.lbd__pioneer {
  padding: 0.2rem 0.62rem; border-radius: 999px;
  background: rgba(var(--site-gold-rgb), 0.16); border: 1px solid rgba(var(--site-gold-rgb), 0.35);
  font-family: var(--font-mono); font-size: 0.68rem; font-weight: 700; color: #fde68a;
}
</style>
