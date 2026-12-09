<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { playPortalWhoosh } from '../services/voidSfx'

const SESSION_KEY = 'voidrp_intro_seen_v2'

const visible = ref(false)
const phase = ref(0) // 0=charge, 1=runes lit, 2=portal breach (iris open), 3=done
const litCount = ref(0)
const statusText = ref('CONNECTING TO VOID REALM…')
const timers = []

function clearAll() {
  while (timers.length) clearTimeout(timers.pop())
}

function triggerBreach() {
  if (phase.value >= 2) return
  clearAll()
  litCount.value = 4
  statusText.value = 'PORTAL SYNCHRONIZED · ENTERING WORLD'
  phase.value = 2
  try {
    sessionStorage.setItem(SESSION_KEY, '1')
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent('voidrp:portal-breach'))
  playPortalWhoosh()
  timers.push(
    setTimeout(() => {
      visible.value = false
      phase.value = 3
    }, 780),
  )
}

function startIntro() {
  clearAll()
  litCount.value = 0
  phase.value = 0
  statusText.value = 'CHARGING OBSIDIAN FRAME…'
  visible.value = true

  timers.push(setTimeout(() => { litCount.value = 1; statusText.value = 'IGNITING ARCANE CORE [1/4]' }, 120))
  timers.push(setTimeout(() => { litCount.value = 2; statusText.value = 'SYNCING REALM RUNES [2/4]' }, 340))
  timers.push(setTimeout(() => { litCount.value = 3; statusText.value = 'LOADING VOXEL SHARDS [3/4]' }, 560))
  timers.push(setTimeout(() => {
    litCount.value = 4
    phase.value = 1
    statusText.value = 'PORTAL READY [4/4]'
  }, 780))
  timers.push(setTimeout(() => { triggerBreach() }, 1120))
}

function onReplay() {
  startIntro()
}

onMounted(() => {
  window.addEventListener('voidrp:replay-intro', onReplay)
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let seen = false
  try {
    seen = sessionStorage.getItem(SESSION_KEY) === '1'
  } catch {
    seen = false
  }
  if (reduced || seen) return
  startIntro()
})

onUnmounted(() => {
  window.removeEventListener('voidrp:replay-intro', onReplay)
  clearAll()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="vp-intro"
      :class="{
        'is-charged': phase >= 1,
        'is-breach': phase >= 2,
      }"
      aria-hidden="true"
      @click="triggerBreach"
    >
      <!-- Left & Right Carved Obsidian Portal Gates that part & iris-open on breach -->
      <div class="vp-gate vp-gate--left">
        <div class="vp-gate__grid" />
      </div>
      <div class="vp-gate vp-gate--right">
        <div class="vp-gate__grid" />
      </div>

      <!-- Shockwave Expansion Ring on Breach -->
      <div class="vp-shockwave" />
      <div class="vp-flash" />

      <!-- Center Voxel Obsidian Portal Frame -->
      <div class="vp-core">
        <!-- Pixel Portal Sparks -->
        <div class="vp-sparks">
          <span v-for="n in 12" :key="n" class="vp-spark" :style="{ '--i': n }" />
        </div>

        <!-- Outer Rotating Rune Orbit -->
        <div class="vp-orbit">
          <svg viewBox="0 0 220 220" fill="none" class="vp-orbit__svg">
            <rect x="26" y="26" width="168" height="168" rx="18" stroke="rgba(196,181,253,0.22)" stroke-width="1.5" stroke-dasharray="8 6" />
            <rect x="44" y="44" width="132" height="132" rx="12" stroke="rgba(245,185,66,0.25)" stroke-width="1.2" transform="rotate(45 110 110)" />
          </svg>
        </div>

        <!-- Sculpted Voxel Nether-Portal Archway + VoidRP Crest -->
        <div class="vp-arch">
          <span class="vp-corner vp-corner--tl" />
          <span class="vp-corner vp-corner--tr" />
          <span class="vp-corner vp-corner--bl" />
          <span class="vp-corner vp-corner--br" />

          <div class="vp-vortex" :class="{ 'is-lit': litCount >= 2 }" />
          <img src="/logo.jpg" alt="" class="vp-logo" />
        </div>

        <!-- 4 Elemental World Runes with Energy Beams -->
        <div class="vp-runes">
          <span class="vp-rune vp-rune--1" :class="{ 'is-lit': litCount >= 1 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" width="22" height="22">
              <polygon points="16,3 28,9.5 28,22.5 16,29 4,22.5 4,9.5" />
              <polyline points="4,9.5 16,16 28,9.5" />
              <line x1="16" y1="16" x2="16" y2="29" />
            </svg>
          </span>
          <span class="vp-beam" :class="{ 'is-lit': litCount >= 2 }" />
          <span class="vp-rune vp-rune--2" :class="{ 'is-lit': litCount >= 2 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" width="22" height="22">
              <polygon points="16,3 24,14 16,29 8,14" />
              <line x1="8" y1="14" x2="24" y2="14" opacity="0.6" />
            </svg>
          </span>
          <span class="vp-beam" :class="{ 'is-lit': litCount >= 3 }" />
          <span class="vp-rune vp-rune--3" :class="{ 'is-lit': litCount >= 3 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" width="22" height="22">
              <path d="M16 4c2.8 5.2 9 7.8 9 14.5A9 9 0 0 1 7 18.5C7 14 10.5 10.6 12.2 8.2c.2 2.4 1.4 3.8 2.8 4.4-.5-3.4.3-6.2 1-8.6Z" />
            </svg>
          </span>
          <span class="vp-beam" :class="{ 'is-lit': litCount >= 4 }" />
          <span class="vp-rune vp-rune--4" :class="{ 'is-lit': litCount >= 4 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" width="22" height="22">
              <polygon points="16,4 20.5,11.5 28,16 20.5,20.5 16,28 11.5,20.5 4,16 11.5,11.5" />
            </svg>
          </span>
        </div>

        <!-- Voxel Segmented Progress Bar -->
        <div class="vp-bar">
          <span v-for="seg in 16" :key="seg" class="vp-seg" :class="{ 'is-on': seg <= litCount * 4 }" />
        </div>

        <div class="vp-telemetry">{{ statusText }}</div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.vp-intro {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  place-items: center;
  overflow: hidden;
  cursor: pointer;
  user-select: none;
}

/* Split Carved Obsidian Portal Gates */
.vp-gate {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50.5%;
  background:
    radial-gradient(circle at var(--gx, 100%) 50%, rgba(139, 92, 246, 0.22), transparent 58%),
    #05060b;
  transition: transform 0.76s cubic-bezier(0.7, 0, 0.18, 1), opacity 0.68s ease;
  will-change: transform;
}
.vp-gate--left {
  --gx: 100%;
  left: 0;
  border-right: 1px solid rgba(196, 181, 253, 0.25);
}
.vp-gate--right {
  --gx: 0%;
  right: 0;
  border-left: 1px solid rgba(196, 181, 253, 0.25);
}
.vp-gate__grid {
  position: absolute;
  inset: 0;
  opacity: 0.22;
  background-image:
    linear-gradient(rgba(139, 92, 246, 0.14) 1px, transparent 1px),
    linear-gradient(90deg, rgba(139, 92, 246, 0.14) 1px, transparent 1px);
  background-size: 32px 32px;
}

.vp-intro.is-breach {
  pointer-events: none;
}
.vp-intro.is-breach .vp-gate--left {
  transform: translate3d(-104%, 0, 0);
}
.vp-intro.is-breach .vp-gate--right {
  transform: translate3d(104%, 0, 0);
}

/* Shockwave & Portal Flash on Breach */
.vp-shockwave {
  position: absolute;
  width: 9rem;
  height: 9rem;
  border-radius: 24px;
  border: 3px solid rgba(216, 180, 254, 0.9);
  box-shadow: 0 0 60px rgba(139, 92, 246, 0.9), inset 0 0 40px rgba(250, 204, 21, 0.6);
  opacity: 0;
  transform: scale(0.5) rotate(45deg);
  pointer-events: none;
  z-index: 3;
}
.vp-intro.is-breach .vp-shockwave {
  animation: vp-wave 0.72s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}
@keyframes vp-wave {
  0% { opacity: 1; transform: scale(0.6) rotate(45deg); }
  100% { opacity: 0; transform: scale(11) rotate(90deg); }
}

.vp-flash {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle, rgba(216, 180, 254, 0.55), rgba(139, 92, 246, 0.18) 40%, transparent 70%);
  opacity: 0;
  pointer-events: none;
  z-index: 2;
}
.vp-intro.is-breach .vp-flash {
  animation: vp-flash-burst 0.55s ease-out forwards;
}
@keyframes vp-flash-burst {
  0% { opacity: 0.95; }
  100% { opacity: 0; }
}

/* Core Stage */
.vp-core {
  position: relative;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.15rem;
  transition: transform 0.52s cubic-bezier(0.7, 0, 0.2, 1), opacity 0.42s ease;
}
.vp-intro.is-breach .vp-core {
  transform: scale(1.45);
  opacity: 0;
}

.vp-orbit {
  position: absolute;
  top: -36px;
  width: 210px;
  height: 210px;
  pointer-events: none;
  animation: vp-spin 16s linear infinite;
}
.vp-orbit__svg { width: 100%; height: 100%; }
@keyframes vp-spin { to { transform: rotate(360deg); } }

/* Pixel Sparks rising from portal */
.vp-sparks {
  position: absolute;
  top: -20px;
  width: 220px;
  height: 180px;
  pointer-events: none;
}
.vp-spark {
  position: absolute;
  left: calc((var(--i) * 8%) - 2%);
  bottom: 20%;
  width: 5px;
  height: 5px;
  background: #c084fc;
  box-shadow: 0 0 10px #a855f7;
  animation: vp-spark-rise 1.4s ease-in-out infinite;
  animation-delay: calc(var(--i) * -0.13s);
}
.vp-spark:nth-child(3n) {
  background: #fde047;
  box-shadow: 0 0 10px #f59e0b;
}
@keyframes vp-spark-rise {
  0% { opacity: 0; transform: translateY(16px) scale(0.6); }
  40% { opacity: 1; }
  100% { opacity: 0; transform: translateY(-68px) scale(1.15); }
}

/* Carved Obsidian Portal Arch */
.vp-arch {
  position: relative;
  width: 8.6rem;
  height: 8.6rem;
  border-radius: 18px;
  border: 3px solid #2a1f4a;
  background:
    radial-gradient(circle, rgba(139, 92, 246, 0.35), #090712 72%);
  box-shadow:
    0 0 50px rgba(139, 92, 246, 0.38),
    inset 0 0 28px rgba(139, 92, 246, 0.45),
    0 6px 0 #030308;
  display: grid;
  place-items: center;
}
.vp-intro.is-charged .vp-arch {
  border-color: #c4b5fd;
  box-shadow:
    0 0 75px rgba(139, 92, 246, 0.78),
    0 0 30px rgba(245, 185, 66, 0.4),
    inset 0 0 36px rgba(192, 132, 252, 0.72);
}

.vp-corner {
  position: absolute;
  width: 12px;
  height: 12px;
  border-color: #f5b942;
  border-style: solid;
}
.vp-corner--tl { top: -4px; left: -4px; border-width: 3px 0 0 3px; }
.vp-corner--tr { top: -4px; right: -4px; border-width: 3px 3px 0 0; }
.vp-corner--bl { bottom: -4px; left: -4px; border-width: 0 0 3px 3px; }
.vp-corner--br { bottom: -4px; right: -4px; border-width: 0 3px 3px 0; }

.vp-vortex {
  position: absolute;
  inset: 8px;
  border-radius: 12px;
  background: conic-gradient(from 0deg, rgba(139, 92, 246, 0.08), rgba(192, 132, 252, 0.48), rgba(245, 185, 66, 0.25), rgba(139, 92, 246, 0.08));
  opacity: 0.35;
  animation: vp-spin 2.6s linear infinite;
  transition: opacity 0.3s ease;
}
.vp-vortex.is-lit { opacity: 0.95; }

.vp-logo {
  position: relative;
  z-index: 2;
  width: 4.5rem;
  height: 4.5rem;
  border-radius: 12px;
  object-fit: cover;
  border: 2px solid rgba(255, 255, 255, 0.26);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.75);
}

/* 4 Runes + Connecting Energy Beams */
.vp-runes {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.35rem;
}

.vp-beam {
  width: 1.4rem;
  height: 2px;
  background: rgba(255, 255, 255, 0.1);
  transition: background 0.22s ease, box-shadow 0.22s ease;
}
.vp-beam.is-lit {
  background: linear-gradient(90deg, #a78bfa, #fde047);
  box-shadow: 0 0 10px rgba(167, 139, 250, 0.8);
}

.vp-rune {
  display: grid;
  place-items: center;
  width: 2.65rem;
  height: 2.65rem;
  border-radius: 8px;
  border: 2px solid #202334;
  background: #0d0f18;
  color: rgba(255, 255, 255, 0.18);
  box-shadow: inset 2px 2px 0 rgba(0, 0, 0, 0.65);
  transform: scale(0.92);
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}
.vp-rune--1.is-lit { color: #c4b5fd; border-color: #8b5cf6; background: rgba(139, 92, 246, 0.2); box-shadow: 0 0 22px rgba(139, 92, 246, 0.55); transform: scale(1.04); }
.vp-rune--2.is-lit { color: #5eead4; border-color: #14b8a6; background: rgba(20, 184, 166, 0.2); box-shadow: 0 0 22px rgba(20, 184, 166, 0.5); transform: scale(1.04); }
.vp-rune--3.is-lit { color: #fdba74; border-color: #ff6b3d; background: rgba(255, 107, 61, 0.2); box-shadow: 0 0 22px rgba(255, 107, 61, 0.5); transform: scale(1.04); }
.vp-rune--4.is-lit { color: #fde047; border-color: #f5b942; background: rgba(245, 185, 66, 0.22); box-shadow: 0 0 24px rgba(245, 185, 66, 0.55); transform: scale(1.04); }

/* Segmented Minecraft XP-style Pixel Loading Bar */
.vp-bar {
  display: grid;
  grid-template-columns: repeat(16, 1fr);
  gap: 3px;
  width: 16.5rem;
  padding: 3px;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #090a10;
}
.vp-seg {
  height: 6px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.06);
  transition: background 0.16s ease, box-shadow 0.16s ease;
}
.vp-seg.is-on {
  background: linear-gradient(180deg, #c4b5fd, #8b5cf6);
  box-shadow: 0 0 8px rgba(139, 92, 246, 0.75);
}
.vp-seg:nth-child(n+13).is-on {
  background: linear-gradient(180deg, #fde68a, #f5b942);
  box-shadow: 0 0 8px rgba(245, 185, 66, 0.75);
}

.vp-telemetry {
  font-family: var(--font-mono);
  font-size: 0.67rem;
  font-weight: 700;
  letter-spacing: 0.18em;
  color: rgba(196, 181, 253, 0.78);
}
</style>
