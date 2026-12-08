import { computed } from 'vue'
import { activeServer } from '../stores/serverStore'

// Derives a palette of CSS custom properties from the active server's accent
// colour so the whole site (navbar, buttons, glows, badges, pages) can theme
// itself to the selected server. Bind the returned object via :style on a
// wrapper element (App.vue binds it on .site-root globally).
const DEFAULT = '#7c3aed'

export function parseHexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return [124, 58, 237]
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mixRgb(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t))
}

function rgbToHex(c) {
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
}

function relLuminance([r, g, b]) {
  const a = [r, g, b].map((v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
}

export function buildAccentVars(hex) {
  const rgb = parseHexRgb(hex || DEFAULT)
  const soft = mixRgb(rgb, [255, 255, 255], 0.28)
  const pale = mixRgb(rgb, [255, 255, 255], 0.52)
  const deep = mixRgb(rgb, [0, 0, 0], 0.24)
  const dark = mixRgb(rgb, [0, 0, 0], 0.36)
  return {
    '--acc': rgbToHex(rgb),
    '--acc-rgb': rgb.join(', '),
    '--acc-soft': rgbToHex(soft),
    '--acc-soft-rgb': soft.join(', '),
    '--acc-pale': rgbToHex(pale),
    '--acc-pale-rgb': pale.join(', '),
    '--acc-deep': rgbToHex(deep),
    '--acc-deep-rgb': deep.join(', '),
    '--acc-dark': rgbToHex(dark),
    // Readable text colour to sit on top of the solid accent.
    '--acc-contrast': relLuminance(rgb) > 0.52 ? '#0b0a10' : '#ffffff',
  }
}

export function usePageAccent() {
  const accentVars = computed(() => buildAccentVars(activeServer.value?.accent_color || DEFAULT))
  return { accentVars }
}
