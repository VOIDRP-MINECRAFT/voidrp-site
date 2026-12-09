import { ref } from 'vue'

const STORAGE_KEY = 'voidrp_sfx_v1'

function loadEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export const sfxEnabled = ref(loadEnabled())

let audioCtx = null
function ctx() {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || window.webkitAudioContext
  if (!Ctor) return null
  if (!audioCtx) audioCtx = new Ctor()
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
  return audioCtx
}

export function toggleSfx() {
  sfxEnabled.value = !sfxEnabled.value
  try {
    localStorage.setItem(STORAGE_KEY, sfxEnabled.value ? '1' : '0')
  } catch {
    // ignore storage errors
  }
  if (sfxEnabled.value) playXpChime()
}

// Crisp tactile Minecraft inventory / hotbar slot tick
export function playSlotClick() {
  if (!sfxEnabled.value) return
  const c = ctx()
  if (!c) return
  const now = c.currentTime
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(560, now)
  osc.frequency.exponentialRampToValueAtTime(240, now + 0.055)
  gain.gain.setValueAtTime(0.06, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06)
  osc.connect(gain)
  gain.connect(c.destination)
  osc.start(now)
  osc.stop(now + 0.065)
}

// 2-note crystalline Minecraft XP orb pickup chime (for IP copy / world switch)
export function playXpChime() {
  if (!sfxEnabled.value) return
  const c = ctx()
  if (!c) return
  const now = c.currentTime
  const notes = [880, 1318.5]
  notes.forEach((freq, i) => {
    const osc = c.createOscillator()
    const gain = c.createGain()
    const t0 = now + i * 0.065
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, t0)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.linearRampToValueAtTime(0.055, t0 + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22)
    osc.connect(gain)
    gain.connect(c.destination)
    osc.start(t0)
    osc.stop(t0 + 0.24)
  })
}

// Deep arcane chord swell on Void Portal breach
export function playPortalWhoosh() {
  if (!sfxEnabled.value) return
  const c = ctx()
  if (!c) return
  const now = c.currentTime
  const freqs = [146.8, 220, 329.6]
  freqs.forEach((f, i) => {
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.type = i === 0 ? 'sawtooth' : 'triangle'
    osc.frequency.setValueAtTime(f * 0.85, now)
    osc.frequency.exponentialRampToValueAtTime(f * 1.15, now + 0.45)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.025, now + 0.08)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)
    osc.connect(gain)
    gain.connect(c.destination)
    osc.start(now)
    osc.stop(now + 0.58)
  })
}
