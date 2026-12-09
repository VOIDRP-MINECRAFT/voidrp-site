<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { siteConfig } from '../config.site'
import { activeServer } from '../stores/serverStore'
import { openPublicPalette } from '../stores/publicPalette'
import { sfxEnabled, toggleSfx } from '../services/voidSfx'

const COLLAPSE_KEY = 'voidrp_sidedock_folded'
const { locale } = useI18n()
const isEn = computed(() => String(locale.value || '').startsWith('en'))

const visible = ref(false)
const folded = ref(false)

const mapUrl = computed(() => activeServer.value?.map_url || siteConfig.bluemapUrl)

function onScroll() {
  visible.value = window.scrollY > 440
}

function toggleFold() {
  folded.value = !folded.value
  try {
    sessionStorage.setItem(COLLAPSE_KEY, folded.value ? '1' : '0')
  } catch {
    // ignore
  }
}

function scrollTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function replayPortal() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('voidrp:replay-intro'))
  }, 220)
}

onMounted(() => {
  try {
    folded.value = sessionStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    folded.value = false
  }
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})
onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
})
</script>

<template>
  <aside
    class="vsdock"
    :class="{ 'is-visible': visible, 'is-folded': folded }"
    aria-label="Quick VoidRP Dock"
  >
    <button
      type="button"
      class="vsdock__toggle"
      :title="folded ? (isEn ? 'Expand quick dock' : 'Развернуть панель') : (isEn ? 'Collapse quick dock' : 'Свернуть панель')"
      @click="toggleFold"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="13" height="13">
        <polyline points="9 6 15 12 9 18" />
      </svg>
    </button>

    <div class="vsdock__panel">
      <div class="vsdock__crest" aria-hidden="true" />
      <div class="vsdock__head">VOIDRP</div>

      <RouterLink to="/download-launcher" class="vsdock__item">
        <span class="vsdock__ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        </span>
        <span>{{ isEn ? 'Launcher' : 'Лаунчер' }}</span>
      </RouterLink>

      <a :href="mapUrl" target="_blank" rel="noreferrer" class="vsdock__item">
        <span class="vsdock__ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
        </span>
        <span>{{ isEn ? '3D Map' : '3D-Карта' }}</span>
      </a>

      <a :href="siteConfig.discordUrl" target="_blank" rel="noreferrer" class="vsdock__item">
        <span class="vsdock__ic">
          <svg viewBox="0 0 24 24" fill="currentColor" width="15" height="15"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/></svg>
        </span>
        <span>Discord</span>
      </a>

      <button type="button" class="vsdock__item" @click="openPublicPalette">
        <span class="vsdock__ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="m20 20-3.5-3.5"/></svg>
        </span>
        <span>Ctrl+K</span>
      </button>

      <button type="button" class="vsdock__item" @click="replayPortal">
        <span class="vsdock__ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><polygon points="12 2 19 8 19 16 12 22 5 16 5 8"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>
        </span>
        <span>{{ isEn ? 'Portal FX' : 'Портал' }}</span>
      </button>

      <button type="button" class="vsdock__item" :class="{ 'is-sfx-on': sfxEnabled }" @click="toggleSfx">
        <span class="vsdock__ic">
          <svg v-if="sfxEnabled" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
        </span>
        <span>{{ sfxEnabled ? (isEn ? 'SFX On' : 'Звук: вкл') : (isEn ? 'SFX Off' : 'Звук') }}</span>
      </button>

      <div class="vsdock__sep" />

      <button type="button" class="vsdock__item vsdock__item--top" @click="scrollTop">
        <span class="vsdock__ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><polyline points="18 15 12 9 6 15"/></svg>
        </span>
        <span>{{ isEn ? 'Top' : 'Наверх' }}</span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.vsdock {
  display: none;
}

@media (min-width: 1420px) {
  .vsdock {
    position: fixed;
    right: 0;
    top: 50%;
    z-index: 40;
    display: flex;
    align-items: center;
    transform: translate3d(110%, -50%, 0);
    opacity: 0;
    pointer-events: none;
    transition: transform 0.36s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.28s ease;
  }

  .vsdock.is-visible {
    transform: translate3d(0, -50%, 0);
    opacity: 1;
    pointer-events: auto;
  }

  .vsdock.is-visible.is-folded {
    transform: translate3d(calc(100% - 26px), -50%, 0);
  }
}

.vsdock__toggle {
  display: grid;
  place-items: center;
  width: 26px;
  height: 46px;
  border-radius: 11px 0 0 11px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-right: 0;
  background: rgba(9, 10, 16, 0.88);
  backdrop-filter: blur(14px);
  color: #9ba2b8;
  cursor: pointer;
  transition: color 0.16s ease, background 0.16s ease;
}
.vsdock__toggle:hover {
  color: #fff;
  background: rgba(var(--acc-rgb), 0.2);
}
.vsdock__toggle svg {
  transition: transform 0.25s ease;
}
.vsdock.is-folded .vsdock__toggle svg {
  transform: rotate(180deg);
}

.vsdock__panel {
  position: relative;
  width: 126px;
  padding: 0.65rem 0.5rem;
  border-radius: 16px 0 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-right: 0;
  background: rgba(9, 10, 16, 0.88);
  backdrop-filter: blur(18px);
  box-shadow: -14px 16px 46px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.07);
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.vsdock__crest {
  position: absolute;
  top: 0;
  left: 16%;
  right: 16%;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--acc), transparent);
}

.vsdock__head {
  padding: 0.15rem 0.4rem 0.35rem;
  font-family: var(--font-mono);
  font-size: 0.6rem;
  font-weight: 800;
  letter-spacing: 0.2em;
  color: var(--acc-pale);
  opacity: 0.85;
  text-align: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  margin-bottom: 0.15rem;
}

.vsdock__item {
  display: flex;
  align-items: center;
  gap: 0.48rem;
  width: 100%;
  padding: 0.44rem 0.5rem;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: #cbd0e0;
  font-size: 0.76rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}
.vsdock__item:hover {
  background: rgba(var(--acc-rgb), 0.18);
  color: #fff;
}
.vsdock__item.is-sfx-on {
  color: #6ee7b7;
}
.vsdock__item.is-sfx-on .vsdock__ic {
  color: #34d399;
}

.vsdock__ic {
  display: grid;
  place-items: center;
  width: 1.35rem;
  height: 1.35rem;
  color: var(--acc-pale);
  flex-shrink: 0;
}

.vsdock__sep {
  height: 1px;
  background: rgba(255, 255, 255, 0.08);
  margin: 0.2rem 0.35rem;
}

.vsdock__item--top {
  color: #9ba2b8;
}
</style>
