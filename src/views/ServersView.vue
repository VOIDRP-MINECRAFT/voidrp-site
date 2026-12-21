<script setup>
import { onMounted, computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { serverState, activeServer, fetchServers, setActiveServer } from '../stores/serverStore'
import { worldBannerUrl, worldIconUrl, worldHeroUrl, worldTag, resolveServerAccent, isTechService, isUpcomingWorld, worldTeaserInfo } from '../data/worldVisuals'
import { siteConfig } from '../config.site.js'
import { playXpChime } from '../services/voidSfx'
import { usePageMeta } from '../composables/usePageMeta'

const { t, locale } = useI18n()
const router = useRouter()
const copiedSlug = ref('')

usePageMeta({
  title: t('servers.pageTitle'),
  description: t('servers.pageSubtitle'),
  url: 'https://void-rp.ru/servers',
  breadcrumbs: [
    { name: t('nav.home'), url: '/' },
    { name: t('servers.pageTitle') },
  ],
})

onMounted(() => fetchServers())

const servers = computed(() =>
  serverState.list
    .filter((s) => !isTechService(s))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
)

function statusMeta(s) {
  if (isUpcomingWorld(s)) {
    return { label: worldTeaserInfo(s, locale.value).badge, cls: 'is-soon' }
  }
  if (s.maintenance) return { label: t('servers.maintenance'), cls: 'is-maint' }
  return s.status?.online
    ? { label: t('servers.online'), cls: 'is-online' }
    : { label: t('servers.offline'), cls: 'is-offline' }
}

function whitelistLabel(mode) {
  if (mode === 'whitelist') return t('servers.whitelist')
  if (mode === 'invite') return t('servers.invite')
  return t('servers.public')
}

function address(s) {
  return s.port && s.port !== 25565 ? `${s.host}:${s.port}` : s.host
}

function fillPct(s) {
  if (s.maintenance || !s.status?.online) return 0
  if (!s.status.players_online) return 8
  if (!s.status.players_max) return 12
  return Math.max(8, Math.min(100, Math.round((s.status.players_online / s.status.players_max) * 100)))
}

function choose(s) {
  playXpChime()
  setActiveServer(s.slug)
  router.push('/')
}

async function copyAddress(s) {
  try {
    await navigator.clipboard?.writeText(address(s))
    playXpChime()
    copiedSlug.value = s.slug
    setTimeout(() => { if (copiedSlug.value === s.slug) copiedSlug.value = '' }, 1800)
  } catch {
    /* ignore */
  }
}
</script>

<template>
  <section class="servers-page auth-page">
    <div class="container-shell">
      <header class="servers-hero page-entry">
        <div class="section-kicker">VoidRP</div>
        <h1 class="servers-hero__title">{{ t('servers.pageTitle') }}</h1>
        <p class="servers-hero__sub">{{ t('servers.pageSubtitle') }}</p>
      </header>

      <div v-if="serverState.loading && !servers.length" class="servers-grid">
        <div v-for="n in 2" :key="n" class="scard scard--skel" />
      </div>

      <div v-else-if="!servers.length" class="servers-empty">
        {{ t('servers.empty') }}
      </div>

      <div v-else class="servers-grid page-entry">
        <article
          v-for="s in servers"
          :key="s.slug"
          class="scard void-glare"
          :class="{ 'scard--active': activeServer?.slug === s.slug }"
          :style="{ '--w-acc': resolveServerAccent(s) }"
        >
          <div class="scard__crest" aria-hidden="true" />
          <div class="scard__banner">
            <div
              class="scard__banner-img"
              :style="{ backgroundImage: `url(${worldBannerUrl(s)})` }"
            />
            <div class="scard__banner-overlay" />
            <img :src="worldHeroUrl(s)" alt="" class="scard__hero" loading="lazy" decoding="async" />
            <RouterLink :to="`/status/${s.slug}`" class="scard__status" :class="statusMeta(s).cls" :title="locale.startsWith('en') ? 'Status & uptime' : 'Статус и аптайм'">
              <span class="scard__status-dot" />{{ statusMeta(s).label }}
              <span class="scard__status-arrow" aria-hidden="true">↗</span>
            </RouterLink>
            <div class="scard__identity">
              <div class="scard__icon">
                <img v-if="worldIconUrl(s)" :src="worldIconUrl(s)" :alt="s.name" />
                <span v-else>{{ s.name.charAt(0) }}</span>
              </div>
              <div class="scard__identity-text">
                <h2 class="scard__name">{{ s.name }}</h2>
                <div class="scard__tags">
                  <span class="scard__chip scard__chip--acc">{{ worldTag(s, locale) }}</span>
                  <span class="scard__chip">MC {{ s.mc_version }}</span>
                  <span class="scard__chip">{{ s.loader }}</span>
                  <span class="scard__chip scard__chip--muted">{{ whitelistLabel(s.whitelist_mode) }}</span>
                  <span v-if="s.staff_only" class="scard__chip scard__chip--staff">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="10" height="10"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
                    {{ t('servers.staffOnly') }}
                  </span>
                  <span v-if="s.is_external" class="scard__chip scard__chip--ext">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="10" height="10"><circle cx="12" cy="12" r="9"/><path d="M2 12h20M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
                    {{ t('servers.external') }}
                  </span>
                </div>
              </div>
              <span v-if="activeServer?.slug === s.slug" class="scard__selected">{{ t('servers.selected') }}</span>
            </div>
          </div>

          <div class="scard__body">
            <p class="scard__desc">{{ s.description || worldTag(s, locale) }}</p>

            <div v-if="worldTeaserInfo(s, locale)" class="scard__teaser-pills">
              <span
                v-for="item in worldTeaserInfo(s, locale).highlights"
                :key="item.title"
                class="scard__teaser-pill"
              >
                {{ item.title }}
              </span>
            </div>

            <div class="scard__players">
              <div class="scard__players-head">
                <span>{{ isUpcomingWorld(s) ? (locale.startsWith('en') ? 'Launch status' : 'Статус запуска') : t('servers.players') }}</span>
                <span class="scard__players-count" :class="{ 'is-live': s.status?.online && !s.maintenance, 'is-maint': s.maintenance && !isUpcomingWorld(s), 'is-soon': isUpcomingWorld(s) }">
                  <template v-if="isUpcomingWorld(s)">{{ worldTeaserInfo(s, locale).badge }}</template>
                  <template v-else-if="s.maintenance">{{ t('servers.maintenance') }}</template>
                  <template v-else-if="s.status?.online && s.status.players_online > 0">{{ s.status.players_online }} / {{ s.status.players_max }}</template>
                  <template v-else-if="s.status?.online">{{ t('servers.online') }}</template>
                  <template v-else>—</template>
                </span>
              </div>
              <div class="scard__players-track" :class="{ 'is-soon': isUpcomingWorld(s) }">
                <div class="scard__players-fill" :style="{ width: (isUpcomingWorld(s) ? 72 : fillPct(s)) + '%' }" />
              </div>
            </div>

            <template v-if="isUpcomingWorld(s)">
              <p class="scard__teaser-note">{{ worldTeaserInfo(s, locale).note }}</p>
              <div class="scard__actions">
                <a
                  :href="siteConfig.telegramUrl"
                  target="_blank"
                  rel="noopener"
                  class="scard__cta scard__cta--soon"
                >
                  {{ locale.startsWith('en') ? 'Follow launch in Telegram' : 'Следить за стартом в TG' }}
                </a>
                <RouterLink :to="`/status/${s.slug}`" class="scard__status-btn" :title="locale.startsWith('en') ? 'Details & status' : 'Подробнее и статус'">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                  <span>{{ locale.startsWith('en') ? 'Details' : 'О мире' }}</span>
                </RouterLink>
              </div>
            </template>
            <template v-else>
              <button type="button" class="scard__address" :title="t('servers.connect')" @click="copyAddress(s)">
                <span class="mc-ping" aria-hidden="true"><i /><i /><i /><i /><i /></span>
                <span class="scard__address-value">{{ copiedSlug === s.slug ? t('hero.copied') : address(s) }}</span>
                <svg class="ml-auto shrink-0 opacity-60" xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              </button>

              <div class="scard__actions">
                <button
                  type="button"
                  class="scard__cta"
                  :class="{ 'scard__cta--active': activeServer?.slug === s.slug }"
                  @click="choose(s)"
                >
                  {{ activeServer?.slug === s.slug ? t('servers.play') : t('servers.select') }}
                </button>
                <RouterLink :to="`/status/${s.slug}`" class="scard__status-btn" :title="locale.startsWith('en') ? 'Status & uptime' : 'Статус и аптайм'">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                  <span>{{ locale.startsWith('en') ? 'Status' : 'Статус' }}</span>
                </RouterLink>
              </div>
            </template>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
*, *::before, *::after { box-sizing: border-box; }

.servers-page { padding: 2.5rem 0 4.5rem; }

.servers-hero { text-align: center; margin-bottom: 2.5rem; }
.servers-hero__title {
  font-family: var(--font-display);
  font-size: clamp(1.7rem, 3.3vw, 2.5rem);
  font-weight: 800;
  letter-spacing: -0.028em;
  color: #fff;
  margin: 0;
}
.servers-hero__sub { margin: 0.72rem auto 0; max-width: 36rem; font-size: 0.96rem; line-height: 1.65; color: var(--site-text-muted); }

.servers-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.5rem;
  align-items: start;
}
@media (max-width: 900px) {
  .servers-grid { grid-template-columns: 1fr; }
}

.scard {
  position: relative;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.095);
  background: #0b0c13;
  box-shadow: 0 6px 0 #05060b, 0 24px 58px rgba(0, 0, 0, 0.54);
  transition: transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;
}
.scard__crest {
  position: absolute; top: 0; left: 10%; right: 10%; height: 2px; z-index: 3;
  background: linear-gradient(90deg, transparent, var(--w-acc, var(--acc)), transparent);
  opacity: 0.8;
}
.scard:hover { transform: translateY(-4px); border-color: color-mix(in srgb, var(--w-acc, var(--acc)) 50%, rgba(255, 255, 255, 0.14)); }
.scard--active { border-color: color-mix(in srgb, var(--w-acc, var(--acc)) 70%, #fff 10%); box-shadow: 0 0 0 1px color-mix(in srgb, var(--w-acc, var(--acc)) 35%, transparent), 0 26px 64px rgba(0, 0, 0, 0.58); }
.scard--skel { height: 370px; opacity: 0.4; animation: pulse 1.5s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.2; } }

/* Banner */
.scard__banner { position: relative; padding: 1.35rem 1.4rem; min-height: 210px; display: flex; align-items: flex-end; overflow: hidden; }
.scard__hero {
  position: absolute;
  right: 0.9rem;
  bottom: -6px;
  height: 182px;
  width: auto;
  object-fit: contain;
  z-index: 2;
  pointer-events: none;
  opacity: 0.72;
  filter: drop-shadow(0 14px 26px rgba(0, 0, 0, 0.8)) drop-shadow(0 0 22px color-mix(in srgb, var(--w-acc, var(--acc)) 40%, transparent));
  transform: translate3d(10px, 6px, 0) scale(0.96);
  transition: opacity 0.35s ease, transform 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}
.scard:hover .scard__hero {
  opacity: 1;
  transform: translate3d(0, -4px, 0) scale(1.03);
}
@media (max-width: 520px) {
  .scard__hero { height: 130px; opacity: 0.45; }
}
.scard__banner-img {
  position: absolute; inset: 0;
  background: linear-gradient(135deg, rgba(var(--acc-rgb), 0.32) 0%, #10121b 65%, #0a0b10 100%);
  background-size: cover; background-position: center;
  transition: transform 0.5s ease;
}
.scard:hover .scard__banner-img { transform: scale(1.06); }
.scard__banner-overlay {
  position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(6, 7, 10, 0.14) 0%, rgba(11, 12, 18, 0.62) 56%, #0b0c12 100%);
}

.scard__status {
  position: absolute; top: 0.9rem; right: 0.9rem; z-index: 2;
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.28rem 0.68rem; border-radius: 999px;
  font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700;
  background: rgba(5, 6, 9, 0.8); backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.11);
  text-decoration: none;
  transition: border-color 0.16s ease, transform 0.16s ease;
}
.scard__status:hover { border-color: rgba(255, 255, 255, 0.32); transform: translateY(-1px); }
.scard__status-arrow { opacity: 0.65; font-size: 0.68rem; }
.scard__status-dot { width: 6px; height: 6px; border-radius: 50%; }
.is-online { color: #6ee7b7; } .is-online .scard__status-dot { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.8); }
.is-offline { color: #fca5a5; } .is-offline .scard__status-dot { background: #ef4444; }
.is-maint { color: #fde047; } .is-maint .scard__status-dot { background: #eab308; }

.scard__identity { position: relative; z-index: 2; display: flex; align-items: center; gap: 0.85rem; width: 100%; min-width: 0; }
.scard__icon {
  width: 3.4rem; height: 3.4rem; border-radius: 14px; flex-shrink: 0; overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.18); background: #12141e;
  display: flex; align-items: center; justify-content: center;
  color: var(--acc-pale); font-family: var(--font-display); font-weight: 800; font-size: 1.25rem;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.5);
}
.scard__icon img { width: 100%; height: 100%; object-fit: cover; }
.scard__identity-text { min-width: 0; flex: 1; }
.scard__name {
  font-family: var(--font-display);
  font-size: 1.15rem; font-weight: 800; color: #fff; margin: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.scard__tags { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.38rem; }
.scard__chip {
  display: inline-flex; align-items: center; gap: 0.28rem;
  font-family: var(--font-mono); font-size: 0.67rem; font-weight: 600;
  padding: 0.16rem 0.54rem; border-radius: 999px;
  color: #dce0ec; background: rgba(255, 255, 255, 0.09); backdrop-filter: blur(4px);
}
.scard__chip--acc {
  background: color-mix(in srgb, var(--w-acc, var(--acc)) 24%, rgba(0, 0, 0, 0.5));
  border: 1px solid color-mix(in srgb, var(--w-acc, var(--acc)) 45%, transparent);
  color: #fff;
}
.scard__chip--muted { color: var(--site-text-muted); background: rgba(255, 255, 255, 0.06); }
.scard__chip--staff { color: #fde68a; background: rgba(245, 185, 66, 0.16); }
.scard__chip--ext { color: #7dd3fc; background: rgba(56, 189, 248, 0.16); }
.scard__selected {
  align-self: flex-start; flex-shrink: 0;
  font-family: var(--font-mono); font-size: 0.66rem; font-weight: 700;
  padding: 0.22rem 0.58rem; border-radius: 999px;
  color: #fff; background: color-mix(in srgb, var(--w-acc, var(--acc)) 30%, rgba(0, 0, 0, 0.6));
  border: 1px solid color-mix(in srgb, var(--w-acc, var(--acc)) 55%, transparent);
}

/* Body */
.scard__body { display: flex; flex-direction: column; gap: 0.95rem; padding: 1rem 1.35rem 1.35rem; flex: 1; }
.scard__desc {
  margin: 0; font-size: 0.89rem; line-height: 1.58; color: var(--site-text-muted); min-height: 2.8em;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}

.scard__players { display: flex; flex-direction: column; gap: 0.42rem; }
.scard__players-head {
  display: flex; align-items: baseline; justify-content: space-between;
  font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--site-text-dim);
}
.scard__players-count { font-size: 0.84rem; font-weight: 700; color: var(--site-text-muted); text-transform: none; letter-spacing: 0; }
.scard__players-count.is-live { color: #6ee7b7; }
.scard__players-count.is-maint { color: #fde047; }
.scard__players-track { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
.scard__players-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--w-acc, var(--acc)), #34d399); transition: width 0.5s ease; }

.scard__address {
  display: flex; align-items: center; gap: 0.55rem; width: 100%;
  padding: 0.62rem 0.85rem; border-radius: 12px; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.03);
  color: var(--site-text-2); font-size: 0.8rem; font-family: var(--font-mono);
  transition: border-color 0.16s ease, color 0.16s ease, background 0.16s ease;
}
.scard__address:hover { border-color: var(--w-acc, var(--acc)); background: rgba(255, 255, 255, 0.06); color: #fff; }
.scard__address-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.scard__actions {
  margin-top: auto;
  display: flex;
  gap: 0.6rem;
  align-items: stretch;
}
.scard__cta {
  flex: 1; padding: 0.78rem; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 10px;
  font-size: 0.9rem; font-weight: 700; cursor: pointer;
  color: #f0f2f8; background: rgba(255, 255, 255, 0.06);
  box-shadow: 0 4px 0 #04050a, inset 0 1px 0 rgba(255, 255, 255, 0.1);
  transition: background 0.16s ease, transform 0.12s ease, filter 0.16s ease, border-color 0.16s ease;
}
.scard__status-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
  padding: 0 1rem; border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(255, 255, 255, 0.04);
  color: var(--site-text-2); font-size: 0.82rem; font-weight: 700;
  text-decoration: none; white-space: nowrap;
  box-shadow: 0 4px 0 #04050a;
  transition: border-color 0.16s ease, background 0.16s ease, color 0.16s ease, transform 0.12s ease;
}
.scard__status-btn:hover {
  border-color: var(--w-acc, var(--acc));
  background: rgba(255, 255, 255, 0.09);
  color: #fff;
  transform: translateY(-1px);
}
.scard__cta:hover { background: rgba(255, 255, 255, 0.11); border-color: var(--w-acc, var(--acc)); transform: translateY(-1px); }
.scard__cta:active { transform: translateY(2px); }
.scard__cta--active {
  border-color: rgba(255, 255, 255, 0.28);
  color: var(--acc-contrast);
  background: linear-gradient(180deg, var(--acc-soft), var(--acc) 52%, var(--acc-deep));
  box-shadow: 0 4px 0 color-mix(in srgb, var(--acc-deep) 78%, #04020a), 0 12px 28px -6px rgba(var(--acc-rgb), 0.68), inset 0 2px 0 rgba(255, 255, 255, 0.34);
}
.scard__cta--active:hover { filter: brightness(1.07); }

.scard__status.is-soon {
  color: #fde68a;
  background: rgba(245, 158, 11, 0.18);
  border-color: rgba(245, 158, 11, 0.45);
}
.scard__status.is-soon .scard__status-dot {
  background: #f59e0b;
  box-shadow: 0 0 8px rgba(245, 158, 11, 0.9);
}
.scard__teaser-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.9rem;
}
.scard__teaser-pill {
  padding: 0.22rem 0.58rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  color: #fde68a;
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.32);
}
.scard__players-count.is-soon { color: #fbbf24; }
.scard__players-track.is-soon .scard__players-fill {
  background: linear-gradient(90deg, #d97706, #fbbf24);
}
.scard__teaser-note {
  margin: 0 0 0.85rem;
  font-size: 0.82rem;
  line-height: 1.5;
  color: rgba(253, 230, 138, 0.85);
}
.scard__cta--soon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  color: #1c1002;
  background: linear-gradient(180deg, #fcd34d, #f59e0b 55%, #d97706);
  border-color: rgba(254, 243, 199, 0.45);
  box-shadow: 0 4px 0 #78350f, 0 10px 24px -6px rgba(245, 158, 11, 0.6);
}
.scard__cta--soon:hover { filter: brightness(1.07); }

.servers-empty {
  padding: 3.5rem 2rem; text-align: center; color: var(--site-text-muted); font-size: 0.95rem;
  border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 20px;
}
</style>
