<script setup>
import { computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import AppFooter from './components/AppFooter.vue'
import FeatureUnavailableNotice from './components/FeatureUnavailableNotice.vue'
import CookieConsent from './components/CookieConsent.vue'
import ConsentGate from './components/ConsentGate.vue'
import GlobalToastStack from './components/GlobalToastStack.vue'
import ReauthDialog from './components/security/ReauthDialog.vue'
import SiteNavbar from './components/SiteNavbar.vue'
import { useAuthStore } from './stores/authStore'
import { serverState, activeServer } from './stores/serverStore'
import { usePageAccent } from './composables/usePageAccent'

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { accentVars } = usePageAccent()

// Remount the active view when the selected server changes so per-server
// pages (nations, market, stats, leaderboards) refetch scoped to it.
// The home page opts out: it watches the active server itself and animates
// the switch (banner crossfade / accent theme) instead of a hard remount.
// So do the in-game pages: they pick their server from ?server= (or the main
// server), not from the site's selection, and a remount there redraws the HUD.
const serverKey = computed(() => {
  if (route.name === 'home') return 'home'
  if (route.path.startsWith('/game-ui/')) return String(route.name)
  return serverState.activeSlug || 'default'
})

// Until the first navigation resolves (the page's chunk is still loading) `route` is the empty
// start location, and the site header, footer and cookie banner flashed over the in-game pages —
// on the transparent HUD right over the game, on every open. Take the meta from the URL until then.
const initialMeta = router.resolve(window.location.pathname + window.location.search).meta
const hidePublicShell = computed(() =>
  Boolean((route.matched.length ? route.meta : initialMeta)?.hidePublicShell),
)

const isHome = computed(() => route.name === 'home')

// Route-level feature gate: a page whose feature the ACTIVE server disables
// (direct link, stale tab, server switch mid-page) shows a notice instead of
// broken/empty content. Unknown/absent feature keys count as enabled.
const featureBlocked = computed(() => {
  const feature = route.meta?.feature
  if (!feature) return false
  const f = activeServer.value?.features
  return Boolean(f) && f[feature] === false
})

// Глобальный spotlight — мягкий свет за курсором на карточках
const SPOTLIGHT_SEL = '.surface-card, .action-card, .metric-card'

function onSpotlightMove(e) {
  const card = e.target.closest(SPOTLIGHT_SEL)
  if (!card) return
  const r = card.getBoundingClientRect()
  card.style.setProperty('--mx', e.clientX - r.left + 'px')
  card.style.setProperty('--my', e.clientY - r.top + 'px')
  card.classList.add('lit')
}
function onSpotlightOut(e) {
  const card = e.target.closest(SPOTLIGHT_SEL)
  if (!card) return
  if (!card.contains(e.relatedTarget)) card.classList.remove('lit')
}

onMounted(() => {
  document.addEventListener('mousemove', onSpotlightMove)
  document.addEventListener('mouseout', onSpotlightOut)
})
onUnmounted(() => {
  document.removeEventListener('mousemove', onSpotlightMove)
  document.removeEventListener('mouseout', onSpotlightOut)
})
</script>

<template>
  <div data-theme="dark" class="site-root min-h-screen text-slate-100" :style="accentVars">
    <SiteNavbar v-if="!hidePublicShell" :overlay="isHome" />

    <main class="site-main" :class="{ 'site-main--flush': isHome || hidePublicShell }">
      <section v-if="!auth.ready.value && !hidePublicShell" class="py-12 md:py-16">
        <div class="container-shell max-w-3xl">
          <div class="surface-card p-6 text-center md:p-8">
            <div class="section-kicker">VoidRP</div>
            <h1 class="section-title">{{ t('app.bootTitle') }}</h1>
            <p class="section-subtitle mx-auto max-w-2xl">
              {{ t('app.bootDesc') }}
            </p>
            <div class="mt-5 flex justify-center" style="color: var(--acc-pale)">
              <span class="spinner spinner-lg"></span>
            </div>
          </div>
        </div>
      </section>

      <FeatureUnavailableNotice v-else-if="featureBlocked" />
      <RouterView v-else :key="serverKey" />
    </main>

    <AppFooter v-if="!hidePublicShell" />
    <GlobalToastStack />
    <ReauthDialog />
    <CookieConsent v-if="!hidePublicShell" />
    <ConsentGate v-if="!hidePublicShell && auth.ready.value" />
  </div>
</template>

<style>
.site-main--flush {
  padding-top: 0 !important;
}
</style>
