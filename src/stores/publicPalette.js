import { ref } from 'vue'

export const publicPaletteOpen = ref(false)

export function openPublicPalette() {
  publicPaletteOpen.value = true
}

export function closePublicPalette() {
  publicPaletteOpen.value = false
}
