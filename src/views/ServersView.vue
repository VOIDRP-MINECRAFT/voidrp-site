<script setup>
import { onMounted, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { serverState, activeServer, fetchServers, setActiveServer } from '../stores/serverStore'

const { t } = useI18n()
const router = useRouter()

onMounted(() => fetchServers())

const servers = computed(() =>
  [...serverState.list].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
)

function statusMeta(s) {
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
  if (!s.status?.online || !s.status.players_max) return 0
  return Math.min(100, Math.round((s.status.players_online / s.status.players_max) * 100))
}

function choose(s) {
  setActiveServer(s.slug)
  router.push('/')
}

async function copyAddress(s) {
  try {
    await navigator.clipboard?.writeText(address(s))
  } catch {
    /* ignore */
  }
}
</script>

<template>
  <section class="servers-page">
    <div class="container-shell">
      <header class="servers-hero">
        <div class="servers-hero__kicker">VoidRP</div>
        <h1 class="servers-hero__title">{{ t('servers.pageTitle') }}</h1>
        <p class="servers-hero__sub">{{ t('servers.pageSubtitle') }}</p>
      </header>

      <!-- Loading -->
      <div v-if="serverState.loading && !servers.length" class="servers-grid">
        <div v-for="n in 2" :key="n" class="scard scard--skel" />
      </div>

      <!-- Empty -->
      <div v-else-if="!servers.length" class="servers-empty">
        {{ t('servers.empty') }}
      </div>

      <!-- Grid -->
      <div v-else class="servers-grid">
        <article
          v-for="s in servers"
          :key="s.slug"
          class="scard"
          :class="{ 'scard--active': activeServer?.slug === s.slug }"
        >
          <!-- Banner -->
          <div class="scard__banner">
            <div
              class="scard__banner-img"
              :style="s.banner_url ? { backgroundImage: `url(${s.banner_url})` } : {}"
            />
            <div class="scard__banner-overlay" />
            <span class="scard__status" :class="statusMeta(s).cls">
              <span class="scard__status-dot" />{{ statusMeta(s).label }}
            </span>
            <div class="scard__identity">
              <div class="scard__icon">
                <img v-if="s.icon_url" :src="s.icon_url" :alt="s.name" />
                <span v-else>{{ s.name.charAt(0) }}</span>
              </div>
              <div class="scard__identity-text">
                <h2 class="scard__name">{{ s.name }}</h2>
                <div class="scard__tags">
                  <span class="scard__chip">MC {{ s.mc_version }}</span>
                  <span class="scard__chip">{{ s.loader }}</span>
                  <span class="scard__chip scard__chip--muted">{{ whitelistLabel(s.whitelist_mode) }}</span>
                  <!-- Виден только персоналу — обычные игроки этот сервер в списке не получают. -->
                  <span v-if="s.staff_only" class="scard__chip scard__chip--staff">🔒 {{ t('servers.staffOnly') }}</span>
                  <span v-if="s.is_external" class="scard__chip scard__chip--ext">🌐 {{ t('servers.external') }}</span>
                </div>
              </div>
              <span v-if="activeServer?.slug === s.slug" class="scard__selected">{{ t('servers.selected') }}</span>
            </div>
          </div>

          <!-- Body -->
          <div class="scard__body">
            <p class="scard__desc">{{ s.description || ' ' }}</p>

            <!-- Players bar -->
            <div class="scard__players">
              <div class="scard__players-head">
                <span>{{ t('servers.players') }}</span>
                <span class="scard__players-count" :class="{ 'is-live': s.status?.online }">
                  <template v-if="s.status?.online">{{ s.status.players_online }} / {{ s.status.players_max }}</template>
                  <template v-else>—</template>
                </span>
              </div>
              <div class="scard__players-track">
                <div class="scard__players-fill" :style="{ width: fillPct(s) + '%' }" />
              </div>
            </div>

            <!-- Address -->
            <button type="button" class="scard__address" :title="t('servers.connect')" @click="copyAddress(s)">
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span class="scard__address-value">{{ address(s) }}</span>
            </button>

            <button
              type="button"
              class="scard__cta"
              :class="{ 'scard__cta--active': activeServer?.slug === s.slug }"
              @click="choose(s)"
            >
              {{ activeServer?.slug === s.slug ? t('servers.play') : t('servers.select') }}
            </button>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
*, *::before, *::after { box-sizing: border-box; }

.servers-page { padding: 2.5rem 0 4.5rem; }

.servers-hero { text-align: center; margin-bottom: 2.4rem; }
.servers-hero__kicker {
  display: inline-flex;
  align-items: center;
  padding: 0.32rem 0.8rem;
  border-radius: 999px;
  border: 1px solid rgba(var(--acc-rgb), 0.3);
  background: rgba(var(--acc-rgb), 0.1);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--acc-pale);
  margin-bottom: 0.7rem;
}
.servers-hero__title {
  font-family: var(--font-display);
  font-size: clamp(1.65rem, 3.2vw, 2.45rem);
  font-weight: 800;
  letter-spacing: -0.025em;
  color: #fff;
  margin: 0;
}
.servers-hero__sub { margin: 0.7rem auto 0; max-width: 36rem; font-size: 0.96rem; line-height: 1.65; color: var(--site-text-muted); }

.servers-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 350px), 1fr));
  gap: 1.4rem;
  align-items: start;
}

.scard {
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: #0c0d13;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.48);
  transition: transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;
}
.scard:hover { transform: translateY(-4px); border-color: rgba(var(--acc-rgb), 0.38); }
.scard--active { border-color: rgba(var(--acc-rgb), 0.6); box-shadow: 0 0 0 1px rgba(var(--acc-rgb), 0.3), 0 24px 60px rgba(0, 0, 0, 0.56); }
.scard--skel { height: 370px; opacity: 0.4; animation: pulse 1.5s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.2; } }

/* Banner */
.scard__banner { position: relative; padding: 1.2rem 1.3rem; min-height: 155px; display: flex; align-items: flex-end; overflow: hidden; }
.scard__banner-img {
  position: absolute; inset: 0;
  background: linear-gradient(135deg, rgba(var(--acc-rgb), 0.32) 0%, #10121b 65%, #0a0b10 100%);
  background-size: cover; background-position: center;
  transition: transform 0.45s ease;
}
.scard:hover .scard__banner-img { transform: scale(1.05); }
.scard__banner-overlay {
  position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(6, 7, 10, 0.14) 0%, rgba(12, 13, 19, 0.6) 55%, #0c0d13 100%);
}

.scard__status {
  position: absolute; top: 0.9rem; right: 0.9rem; z-index: 2;
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.28rem 0.68rem; border-radius: 999px;
  font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700;
  background: rgba(6, 7, 10, 0.78); backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.scard__status-dot { width: 6px; height: 6px; border-radius: 50%; }
.is-online { color: #6ee7b7; } .is-online .scard__status-dot { background: #34d399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.8); }
.is-offline { color: #fca5a5; } .is-offline .scard__status-dot { background: #ef4444; }
.is-maint { color: #fde047; } .is-maint .scard__status-dot { background: #eab308; }

.scard__identity { position: relative; z-index: 2; display: flex; align-items: center; gap: 0.85rem; width: 100%; min-width: 0; }
.scard__icon {
  width: 3.3rem; height: 3.3rem; border-radius: 14px; flex-shrink: 0; overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.16); background: #12141e;
  display: flex; align-items: center; justify-content: center;
  color: var(--acc-pale); font-family: var(--font-display); font-weight: 800; font-size: 1.25rem;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
}
.scard__icon img { width: 100%; height: 100%; object-fit: cover; }
.scard__identity-text { min-width: 0; flex: 1; }
.scard__name {
  font-family: var(--font-display);
  font-size: 1.15rem; font-weight: 800; color: #fff; margin: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.scard__tags { display: flex; flex-wrap: wrap; gap: 0.35rem; margin-top: 0.35rem; }
.scard__chip {
  font-family: var(--font-mono); font-size: 0.68rem; font-weight: 600;
  padding: 0.16rem 0.52rem; border-radius: 999px;
  color: #dce0ec; background: rgba(255, 255, 255, 0.09); backdrop-filter: blur(4px);
}
.scard__chip--muted { color: var(--site-text-muted); background: rgba(255, 255, 255, 0.06); }
.scard__chip--staff { color: #fde68a; background: rgba(245, 185, 66, 0.16); }
.scard__chip--ext { color: #7dd3fc; background: rgba(56, 189, 248, 0.16); }
.scard__selected {
  align-self: flex-start; flex-shrink: 0;
  font-family: var(--font-mono); font-size: 0.66rem; font-weight: 700;
  padding: 0.22rem 0.58rem; border-radius: 999px;
  color: var(--acc-pale); background: rgba(var(--acc-rgb), 0.2); border: 1px solid rgba(var(--acc-rgb), 0.4);
}

/* Body */
.scard__body { display: flex; flex-direction: column; gap: 0.95rem; padding: 1rem 1.3rem 1.35rem; flex: 1; }
.scard__desc {
  margin: 0; font-size: 0.89rem; line-height: 1.58; color: var(--site-text-muted); min-height: 2.8em;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}

.scard__players { display: flex; flex-direction: column; gap: 0.4rem; }
.scard__players-head {
  display: flex; align-items: baseline; justify-content: space-between;
  font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--site-text-dim);
}
.scard__players-count { font-size: 0.86rem; font-weight: 700; color: var(--site-text-muted); text-transform: none; letter-spacing: 0; }
.scard__players-count.is-live { color: #6ee7b7; }
.scard__players-track { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.07); overflow: hidden; }
.scard__players-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--acc), #34d399); transition: width 0.5s ease; }

.scard__address {
  display: flex; align-items: center; gap: 0.55rem; width: 100%;
  padding: 0.62rem 0.85rem; border-radius: 12px; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.03);
  color: var(--site-text-2); font-size: 0.8rem; font-family: var(--font-mono);
  transition: border-color 0.16s ease, color 0.16s ease, background 0.16s ease;
}
.scard__address:hover { border-color: rgba(var(--acc-rgb), 0.45); background: rgba(var(--acc-rgb), 0.08); color: #fff; }
.scard__address-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.scard__cta {
  margin-top: auto; width: 100%; padding: 0.76rem; border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 13px;
  font-size: 0.9rem; font-weight: 700; cursor: pointer;
  color: #f0f2f8; background: rgba(255, 255, 255, 0.06);
  transition: background 0.16s ease, transform 0.12s ease, filter 0.16s ease;
}
.scard__cta:hover { background: rgba(255, 255, 255, 0.11); }
.scard__cta:active { transform: scale(0.99); }
.scard__cta--active {
  border-color: rgba(255, 255, 255, 0.2);
  color: var(--acc-contrast);
  background: linear-gradient(180deg, var(--acc-soft), var(--acc) 55%, var(--acc-deep));
  box-shadow: 0 10px 26px -8px rgba(var(--acc-rgb), 0.65);
}
.scard__cta--active:hover { filter: brightness(1.07); }

.servers-empty {
  padding: 3.5rem 2rem; text-align: center; color: var(--site-text-muted); font-size: 0.95rem;
  border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 20px;
}
</style>
