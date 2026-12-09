<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPlayersTop } from '../services/playerStatsApi'
import { API_BASE_URL } from '../services/apiBase'
import { toastError } from '../services/toast'
import { formatNumber } from '../utils/formatters'
import { usePageMeta } from '../composables/usePageMeta.js'
import { serverFeatureEnabled } from '../stores/serverStore'

const { t } = useI18n()

usePageMeta({
  title: t('meta.playersTopTitle'),
  description: t('meta.playersTopDesc'),
  url: 'https://void-rp.ru/players/top',
  breadcrumbs: [
    { name: t('nav.home'), url: '/' },
    { name: t('meta.playersTopTitle') },
  ],
})

const CATEGORY_SVGS = {
  balance: '<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><polygon points="12,2 20,9 12,22 4,9"/></svg>',
  playtime: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
  kills: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="m16 16 4 4"/></svg>',
  kd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
  mob_kills: '<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><path d="M12 2a8 8 0 0 0-8 8c0 2.9 1.6 5.4 4 6.8V20a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-3.2c2.4-1.4 4-3.9 4-6.8a8 8 0 0 0-8-8Zm-3 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm6 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"/></svg>',
  completed_quests: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  blocks_mined: '<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><polygon points="12,2 21,7.5 21,16.5 12,22 3,16.5 3,7.5"/></svg>',
  blocks_placed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/></svg>',
}
const DEFAULT_CAT_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><path d="m3 7 4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7Z"/></svg>'

const CATEGORY_FEATURE = {
  balance: 'economy',
  completed_quests: 'quests',
}

const loading = ref(true)
const data = ref(null)
const activeKey = ref(null)

const visibleCategories = computed(() =>
  (data.value?.categories || []).filter((c) => {
    const f = CATEGORY_FEATURE[c.key]
    return !f || serverFeatureEnabled(f)
  }),
)

function headUrl(nick) {
  return `${API_BASE_URL}/public/player-head/${encodeURIComponent(nick)}`
}

function body3dUrl(nick, rank) {
  return `https://mc-heads.net/body/${encodeURIComponent(nick)}/${rank === 3 ? 'left' : 'right'}`
}

function onBodyError(event, nick) {
  const img = event.target
  if (!img.dataset.fallback) {
    img.dataset.fallback = '1'
    img.classList.add('is-head-fb')
    img.src = headUrl(nick)
  } else if (img.dataset.fallback === '1') {
    img.dataset.fallback = '2'
    img.src = `https://mc-heads.net/avatar/${encodeURIComponent(nick)}/96`
  }
}

function onHeadError(event, nick) {
  const img = event.target
  if (!img.dataset.fallback) {
    img.dataset.fallback = '1'
    img.src = `https://mc-heads.net/avatar/${encodeURIComponent(nick)}/64`
  }
}

function fmtValue(entry, category) {
  if (category.key === 'balance') {
    return formatNumber(Math.floor(entry.value)) + ' ₽'
  }
  if (category.key === 'playtime') {
    return formatNumber(entry.value) + ' ч'
  }
  if (category.key === 'kd') {
    return entry.value.toFixed(2)
  }
  return formatNumber(Math.floor(entry.value))
}

function fmtDate(iso) {
  if (!iso) return null
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short' }).format(new Date(iso))
}

const activeCategory = computed(() => {
  const cats = visibleCategories.value
  if (!cats.length) return null
  return cats.find((c) => c.key === activeKey.value) || cats[0]
})

const podiumEntries = computed(() => {
  const e = activeCategory.value?.entries || []
  if (e.length < 3) return []
  return [e[1], e[0], e[2]].filter(Boolean)
})

const restEntries = computed(() => {
  const e = activeCategory.value?.entries || []
  return e.length >= 3 ? e.slice(3) : e
})

async function load() {
  loading.value = true
  try {
    const result = await getPlayersTop()
    data.value = result
    activeKey.value = visibleCategories.value[0]?.key || null
  } catch (e) {
    toastError(e.message || t('playersTop.loadError'))
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <section class="ptop auth-page">
    <div class="container-shell">
      <header class="ptop__head page-entry">
        <div class="section-kicker section-kicker--gold">{{ t('playersTop.kicker') }}</div>
        <h1 class="ptop__title">{{ t('playersTop.title') }}</h1>
        <p class="ptop__sub">{{ t('playersTop.desc') }}</p>
      </header>

      <div v-if="loading" class="space-y-4">
        <div class="skeleton h-12 rounded-2xl" />
        <div class="skeleton h-80 rounded-[24px]" />
      </div>

      <template v-else-if="visibleCategories.length">
        <!-- Category tabs -->
        <div class="ptop__tabs page-entry">
          <button
            v-for="cat in visibleCategories"
            :key="cat.key"
            type="button"
            class="ptop__tab"
            :class="{ 'is-on': activeCategory?.key === cat.key }"
            @click="activeKey = cat.key"
          >
            <!-- eslint-disable-next-line vue/no-v-html -->
            <span class="ptop__tab-ic" v-html="CATEGORY_SVGS[cat.key] || DEFAULT_CAT_SVG" />
            <span>{{ cat.label }}</span>
          </button>
        </div>

        <template v-if="activeCategory">
          <!-- Top-3 Full-Body 3D Skins Voxel Podium -->
          <div v-if="podiumEntries.length === 3" class="ptop__podium page-entry">
            <RouterLink
              v-for="p in podiumEntries"
              :key="p.minecraft_nickname"
              :to="`/u/${p.minecraft_nickname}`"
              class="ptop__pod"
              :class="`ptop__pod--${p.rank}`"
            >
              <span class="ptop__medal" :class="`is-m${p.rank}`" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22">
                  <path v-if="p.rank === 1" d="m3 7 4.5 4L12 5l4.5 6L21 7l-2 11H5L3 7Zm2.5 13h13v2h-13v-2Z" />
                  <polygon v-else points="12,3 19,12 12,21 5,12" />
                </svg>
              </span>
              <div class="ptop__figure">
                <img
                  :src="body3dUrl(p.minecraft_nickname, p.rank)"
                  :alt="p.minecraft_nickname"
                  class="ptop__body3d"
                  loading="lazy"
                  @error="e => onBodyError(e, p.minecraft_nickname)"
                />
              </div>
              <div class="ptop__block void-glare">
                <span class="ptop__pod-rank">#{{ p.rank }}</span>
                <span class="ptop__pod-nick">{{ p.minecraft_nickname }}</span>
                <span class="ptop__pod-val">{{ fmtValue(p, activeCategory) }}</span>
              </div>
            </RouterLink>
          </div>

          <!-- Leaderboard table -->
          <section class="surface-card ptop__board page-entry">
            <div class="ptop__board-head">
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span class="ptop__board-ic" v-html="CATEGORY_SVGS[activeCategory.key] || DEFAULT_CAT_SVG" />
              <div>
                <h2 class="ptop__board-title">{{ activeCategory.label }}</h2>
                <p class="ptop__board-sub">{{ t('playersTop.topCount', { n: activeCategory.entries.length, unit: activeCategory.unit }) }}</p>
              </div>
            </div>

            <div v-if="activeCategory.entries.length === 0" class="ptop__empty">
              {{ t('playersTop.noData') }}
            </div>

            <div v-else-if="restEntries.length" class="ptop__rows">
              <div
                v-for="entry in restEntries"
                :key="entry.minecraft_nickname"
                class="ptop__row"
              >
                <span class="ptop__rank" :class="`is-r${entry.rank}`">
                  #{{ entry.rank }}
                </span>

                <img
                  :src="headUrl(entry.minecraft_nickname)"
                  :alt="entry.minecraft_nickname"
                  class="ptop__ava"
                  loading="lazy"
                  @error="e => onHeadError(e, entry.minecraft_nickname)"
                />

                <div class="ptop__who">
                  <RouterLink :to="`/u/${entry.minecraft_nickname}`" class="ptop__nick">
                    {{ entry.minecraft_nickname }}
                  </RouterLink>
                  <p v-if="fmtDate(entry.last_seen_at)" class="ptop__seen">
                    {{ t('playersTop.lastSeen', { date: fmtDate(entry.last_seen_at) }) }}
                  </p>
                </div>

                <span class="ptop__val">{{ fmtValue(entry, activeCategory) }}</span>
              </div>
            </div>
          </section>
        </template>
      </template>

      <div v-else class="surface-card p-8 text-center text-sm" style="color: var(--site-text-muted)">
        {{ t('playersTop.noDataEmpty') }}
      </div>
    </div>
  </section>
</template>

<style scoped>
.ptop { padding: 2.2rem 0 4.5rem; }
.ptop__head { margin-bottom: 1.75rem; }
.ptop__title {
  margin: 0; font-family: var(--font-display);
  font-size: clamp(1.7rem, 3.2vw, 2.5rem); font-weight: 800; color: #fff;
}
.ptop__sub { margin: 0.6rem 0 0; font-size: 0.95rem; color: var(--site-text-muted); }

.ptop__tabs {
  display: flex; flex-wrap: wrap; gap: 0.45rem; margin-bottom: 1.5rem;
}
.ptop__tab {
  display: inline-flex; align-items: center; gap: 0.45rem;
  padding: 0.5rem 0.95rem; border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(12, 13, 19, 0.85);
  color: var(--site-text-2); font-size: 0.83rem; font-weight: 700; cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease, color 0.16s ease, transform 0.16s ease;
}
.ptop__tab:hover { color: #fff; border-color: rgba(var(--acc-rgb), 0.38); transform: translateY(-1px); }
.ptop__tab.is-on {
  border-color: rgba(var(--acc-rgb), 0.6);
  background: rgba(var(--acc-rgb), 0.22);
  color: #fff;
  box-shadow: 0 10px 26px -10px rgba(var(--acc-rgb), 0.65);
}

.ptop__podium {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end;
  gap: 1.2rem; max-width: 900px; margin: 1.2rem auto 1.8rem;
}
.ptop__pod {
  position: relative; display: flex; flex-direction: column; align-items: center;
  text-align: center;
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.ptop__pod:hover { transform: translateY(-6px); }
.ptop__medal {
  display: inline-grid; place-items: center; margin-bottom: 0.35rem;
  color: #fde047;
  filter: drop-shadow(0 4px 12px rgba(245, 185, 66, 0.5));
}
.ptop__medal.is-m2 { color: #cbd5e1; }
.ptop__medal.is-m3 { color: #fdba74; }
.ptop__figure {
  height: 170px; display: flex; align-items: flex-end; justify-content: center;
  z-index: 2; margin-bottom: -10px;
}
.ptop__pod--1 .ptop__figure { height: 198px; }
.ptop__body3d {
  max-height: 100%; width: auto; object-fit: contain;
  filter: drop-shadow(0 16px 24px rgba(0, 0, 0, 0.78));
  transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
}
.ptop__pod:hover .ptop__body3d { transform: scale(1.06) translateY(-3px); }
.ptop__body3d.is-head-fb { width: 72px; height: 72px; margin-bottom: 18px; border-radius: 12px; image-rendering: pixelated; }
.ptop__block {
  width: 100%; padding: 1.2rem 1rem 1.05rem; border-radius: 10px;
  border: 2px solid rgba(203, 213, 225, 0.28);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, #131521 26%, #0c0d14 100%);
  box-shadow: inset 0 3px 0 rgba(255, 255, 255, 0.16), 0 6px 0 #05060b, 0 20px 44px rgba(0, 0, 0, 0.55);
  display: flex; flex-direction: column; align-items: center;
}
.ptop__pod--1 .ptop__block {
  padding-top: 1.5rem; padding-bottom: 1.3rem;
  border-color: rgba(250, 204, 21, 0.62);
  background: radial-gradient(ellipse 90% 80% at 50% 0%, rgba(245, 185, 66, 0.28), transparent 72%), linear-gradient(180deg, rgba(253, 224, 71, 0.16) 0%, #17130c 30%, #0d0c12 100%);
  box-shadow: inset 0 3px 0 rgba(254, 240, 138, 0.42), 0 6px 0 #261904, 0 22px 52px rgba(245, 185, 66, 0.22);
}
.ptop__pod--3 .ptop__block {
  border-color: rgba(234, 155, 92, 0.42);
  background: radial-gradient(ellipse 90% 80% at 50% 0%, rgba(234, 155, 92, 0.18), transparent 72%), #0c0d13;
}
.ptop__pod-rank {
  padding: 0.14rem 0.55rem; border-radius: 6px; background: rgba(255, 255, 255, 0.08);
  font-family: var(--font-mono); font-size: 0.72rem; font-weight: 800; color: #cbd5e1;
}
.ptop__pod--1 .ptop__pod-rank { background: #f5b942; color: #1c1100; }
.ptop__pod--3 .ptop__pod-rank { background: rgba(234, 155, 92, 0.24); color: #fdba74; }
.ptop__pod-nick {
  margin-top: 0.55rem; font-family: var(--font-display); font-weight: 800; font-size: 1rem; color: #fff;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ptop__pod-val { margin-top: 0.25rem; font-family: var(--font-mono); font-size: 0.9rem; font-weight: 700; color: var(--acc-pale); }
.ptop__pod--1 .ptop__pod-val { color: #fde68a; }

.ptop__board { padding: 0; overflow: hidden; }
.ptop__board-head {
  display: flex; align-items: center; gap: 0.85rem;
  padding: 1.1rem 1.35rem; border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}
.ptop__tab-ic { display: inline-flex; align-items: center; color: var(--acc-pale); }
.ptop__board-ic { display: inline-grid; place-items: center; width: 2.2rem; height: 2.2rem; border-radius: 10px; background: rgba(var(--acc-rgb), 0.14); border: 1px solid rgba(var(--acc-rgb), 0.3); color: var(--acc-pale); }
.ptop__board-title { margin: 0; font-family: var(--font-display); font-size: 1rem; font-weight: 800; color: #fff; }
.ptop__board-sub { margin: 0.15rem 0 0; font-family: var(--font-mono); font-size: 0.72rem; color: var(--site-text-dim); }
.ptop__empty { padding: 2.5rem 1rem; text-align: center; font-size: 0.9rem; color: var(--site-text-muted); }

.ptop__rows { display: flex; flex-direction: column; }
.ptop__row {
  display: flex; align-items: center; gap: 0.85rem;
  padding: 0.78rem 1.35rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.045);
  transition: background 0.14s ease;
}
.ptop__row:last-child { border-bottom: 0; }
.ptop__row:hover { background: rgba(255, 255, 255, 0.03); }

.ptop__rank {
  width: 2rem; flex-shrink: 0; text-align: center;
  font-family: var(--font-mono); font-size: 0.82rem; font-weight: 700; color: var(--site-text-dim);
}
.ptop__ava { width: 32px; height: 32px; border-radius: 8px; image-rendering: pixelated; background: #141620; flex-shrink: 0; }
.ptop__who { min-width: 0; flex: 1; }
.ptop__nick { font-size: 0.92rem; font-weight: 700; color: #f3f4f8; transition: color 0.14s ease; }
.ptop__nick:hover { color: var(--acc-pale); }
.ptop__seen { margin: 0.1rem 0 0; font-size: 0.74rem; color: var(--site-text-dim); }
.ptop__val { font-family: var(--font-mono); font-size: 0.88rem; font-weight: 700; color: var(--acc-pale); flex-shrink: 0; }

@media (max-width: 760px) {
  .ptop__podium { grid-template-columns: 1fr; }
  .ptop__pod--1 { order: -1; }
}
</style>
