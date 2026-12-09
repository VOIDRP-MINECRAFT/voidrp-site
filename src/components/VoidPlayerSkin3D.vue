<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { fallbackBodyUrl, resolvePlayerBody3d } from '../services/playerSkin3d'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  nickname: { type: String, required: true },
  pose: { type: String, default: 'right' },
  alt: { type: String, default: '' },
})

const src = ref('')
const ready = ref(false)
let token = 0
let graceTimer = null

function clearGrace() {
  if (graceTimer) {
    window.clearTimeout(graceTimer)
    graceTimer = null
  }
}

async function load() {
  const myToken = ++token
  clearGrace()
  const nick = props.nickname
  const side = props.pose === 'left' ? 'left' : 'right'

  // Brief 240ms grace window so fast same-origin VoidRP 3D renders appear directly without flashing Steve;
  // if external providers are slow or blocked by ISP, immediately display local 3D fallback.
  graceTimer = window.setTimeout(() => {
    if (myToken === token && !src.value) {
      src.value = fallbackBodyUrl(nick, side)
      ready.value = true
    }
  }, 240)

  const resolved = await resolvePlayerBody3d(nick, side)
  if (myToken !== token) return
  clearGrace()
  src.value = resolved || fallbackBodyUrl(nick, side)
  ready.value = true
}

function onImgError() {
  const fb = fallbackBodyUrl(props.nickname, props.pose)
  if (src.value !== fb) {
    src.value = fb
  }
  ready.value = true
}

watch(() => [props.nickname, props.pose], load, { immediate: true })
onBeforeUnmount(clearGrace)
</script>

<template>
  <img
    v-bind="$attrs"
    :src="src || fallbackBodyUrl(nickname, pose)"
    :alt="alt || nickname"
    class="vskin3d"
    :class="{ 'is-ready': ready }"
    decoding="async"
    @error="onImgError"
  />
</template>

<style scoped>
.vskin3d {
  opacity: 0;
  transition: opacity 0.24s ease;
}
.vskin3d.is-ready {
  opacity: 1;
}
</style>
