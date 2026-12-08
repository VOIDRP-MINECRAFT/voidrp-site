<script setup>
import { onMounted, onUnmounted, ref } from 'vue'

const SESSION_KEY = 'voidrp_intro_seen_v1'

const visible = ref(false)
const exiting = ref(false)
const litCount = ref(0)
const timers = []

function finish() {
  if (exiting.value) return
  exiting.value = true
  try {
    sessionStorage.setItem(SESSION_KEY, '1')
  } catch {
    // ignore storage restrictions
  }
  timers.push(setTimeout(() => {
    visible.value = false
  }, 420))
}

onMounted(() => {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let seen = false
  try {
    seen = sessionStorage.getItem(SESSION_KEY) === '1'
  } catch {
    seen = false
  }
  if (reduced || seen) return

  visible.value = true
  // Progressive 4-world rune ignition (inspired by Genshin's elemental bar, tuned to ~1.05s)
  timers.push(setTimeout(() => { litCount.value = 1 }, 90))
  timers.push(setTimeout(() => { litCount.value = 2 }, 270))
  timers.push(setTimeout(() => { litCount.value = 3 }, 450))
  timers.push(setTimeout(() => { litCount.value = 4 }, 630))
  timers.push(setTimeout(() => { finish() }, 960))
})

onUnmounted(() => {
  timers.forEach((t) => clearTimeout(t))
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="vintro"
      :class="{ 'is-exit': exiting }"
      aria-hidden="true"
      @click="finish"
    >
      <div class="vintro__glow" />

      <div class="vintro__stage">
        <div class="vintro__runes">
          <!-- 1. Evolution (Arcane Obsidian Cube / Gear) -->
          <span class="vintro__rune vintro__rune--1" :class="{ 'is-lit': litCount >= 1 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" width="28" height="28">
              <polygon points="16,3 28,9.5 28,22.5 16,29 4,22.5 4,9.5" />
              <polyline points="4,9.5 16,16 28,9.5" />
              <line x1="16" y1="16" x2="16" y2="29" />
              <circle cx="16" cy="16" r="2.2" fill="currentColor" stroke="none" />
            </svg>
          </span>

          <!-- 2. VexVol (Emerald Crystal) -->
          <span class="vintro__rune vintro__rune--2" :class="{ 'is-lit': litCount >= 2 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" width="28" height="28">
              <polygon points="16,3 24,14 16,29 8,14" />
              <line x1="16" y1="3" x2="16" y2="29" opacity="0.55" />
              <line x1="8" y1="14" x2="24" y2="14" opacity="0.55" />
            </svg>
          </span>

          <!-- 3. Void Royale (Flame / Storm Diamond) -->
          <span class="vintro__rune vintro__rune--3" :class="{ 'is-lit': litCount >= 3 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" width="28" height="28">
              <path d="M16 4c2.8 5.2 9 7.8 9 14.5A9 9 0 0 1 7 18.5C7 14 10.5 10.6 12.2 8.2c.2 2.4 1.4 3.8 2.8 4.4-.5-3.4.3-6.2 1-8.6Z" />
              <circle cx="16" cy="20" r="2.4" fill="currentColor" stroke="none" />
            </svg>
          </span>

          <!-- 4. Build Tournament (Gilded Architect Compass) -->
          <span class="vintro__rune vintro__rune--4" :class="{ 'is-lit': litCount >= 4 }">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" width="28" height="28">
              <polygon points="16,4 20.5,11.5 28,16 20.5,20.5 16,28 11.5,20.5 4,16 11.5,11.5" />
              <circle cx="16" cy="16" r="2.6" fill="currentColor" stroke="none" />
            </svg>
          </span>
        </div>

        <div class="vintro__bar">
          <div class="vintro__bar-fill" :style="{ width: (litCount * 25) + '%' }" />
        </div>

        <div class="vintro__brand">VOIDRP</div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.vintro {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  place-items: center;
  background: #05060a;
  cursor: pointer;
  transition: opacity 0.42s cubic-bezier(0.16, 1, 0.3, 1), transform 0.42s cubic-bezier(0.16, 1, 0.3, 1);
}

.vintro.is-exit {
  opacity: 0;
  transform: scale(1.03);
  pointer-events: none;
}

.vintro__glow {
  position: absolute;
  width: 36rem;
  height: 22rem;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(var(--acc-rgb, 139, 92, 246), 0.22), transparent 68%);
  filter: blur(44px);
  pointer-events: none;
}

.vintro__stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.15rem;
}

.vintro__runes {
  display: flex;
  align-items: center;
  gap: 1.35rem;
}

.vintro__rune {
  display: grid;
  place-items: center;
  width: 3.1rem;
  height: 3.1rem;
  border-radius: 13px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.02);
  color: rgba(255, 255, 255, 0.14);
  transform: scale(0.92);
  transition: color 0.28s ease, border-color 0.28s ease, background 0.28s ease, transform 0.32s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.28s ease;
}

.vintro__rune--1.is-lit {
  color: #c4b5fd;
  border-color: rgba(139, 92, 246, 0.65);
  background: rgba(139, 92, 246, 0.16);
  box-shadow: 0 0 26px rgba(139, 92, 246, 0.42);
  transform: scale(1);
}
.vintro__rune--2.is-lit {
  color: #5eead4;
  border-color: rgba(20, 184, 166, 0.65);
  background: rgba(20, 184, 166, 0.15);
  box-shadow: 0 0 26px rgba(20, 184, 166, 0.38);
  transform: scale(1);
}
.vintro__rune--3.is-lit {
  color: #fdba74;
  border-color: rgba(255, 107, 61, 0.65);
  background: rgba(255, 107, 61, 0.15);
  box-shadow: 0 0 26px rgba(255, 107, 61, 0.38);
  transform: scale(1);
}
.vintro__rune--4.is-lit {
  color: #fde68a;
  border-color: rgba(245, 185, 66, 0.7);
  background: rgba(245, 185, 66, 0.16);
  box-shadow: 0 0 28px rgba(245, 185, 66, 0.42);
  transform: scale(1);
}

.vintro__bar {
  width: 14.5rem;
  height: 2px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.vintro__bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #8b5cf6, #14b8a6, #ff6b3d, #f5b942);
  box-shadow: 0 0 12px rgba(139, 92, 246, 0.8);
  transition: width 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.vintro__brand {
  font-family: var(--font-display);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.36em;
  color: rgba(255, 255, 255, 0.45);
  padding-left: 0.36em;
}
</style>
