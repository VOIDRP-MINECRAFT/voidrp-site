<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue'

const props = defineProps({
  imageUrl: { type: String, default: '' },
  worldSlug: { type: String, default: 'evolution' },
})

const canvasEl = ref(null)
const webglReady = ref(false)

let gl = null
let program = null
let rafId = 0
let startTime = 0
let destroyed = false

// Texture crossfade state (prev -> curr)
let texCurr = null
let texPrev = null
let texCurrAspect = 16 / 9
let texPrevAspect = 16 / 9
let currMode = 0
let prevMode = 0
let mixStart = 0
const MIX_DURATION = 0.85

function slugToMode(slug) {
  const s = String(slug || '').toLowerCase()
  if (s.includes('skyblock') || s.includes('oneblock')) return 1 // waterfalls + aurora + lanterns
  if (s.includes('royale')) return 2 // heat haze + fire/lava glow
  if (s.includes('vexvol')) return 3 // mystic fog + arcane shimmer
  if (s.includes('build')) return 4 // warm sun rays + water shimmer
  return 0 // evolution: neon/portal pulse + night mist
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;

uniform sampler2D u_texCurr;
uniform sampler2D u_texPrev;
uniform vec2 u_res;
uniform float u_aspectCurr;
uniform float u_aspectPrev;
uniform float u_time;
uniform float u_mix;
uniform float u_modeCurr;
uniform float u_modePrev;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

vec2 coverUv(vec2 uv, float texAspect) {
  float viewAspect = u_res.x / max(u_res.y, 1.0);
  vec2 res = uv;
  if (viewAspect > texAspect) {
    float scale = texAspect / viewAspect;
    res.y = (uv.y - 0.5) * scale + 0.5;
  } else {
    float scale = viewAspect / texAspect;
    res.x = (uv.x - 0.5) * scale + 0.5;
  }
  return res;
}

vec3 renderWorld(sampler2D tex, vec2 uv, float mode, float t) {
  // Subtle organic camera breath so scene feels alive
  vec2 breath = vec2(sin(t * 0.22) * 0.0025, cos(t * 0.17) * 0.002);
  vec2 baseUv = clamp(uv + breath, 0.002, 0.998);
  vec3 col = texture2D(tex, baseUv).rgb;

  // ── MODE 1: SKYBLOCK (flowing waterfalls, aurora borealis, glowing lanterns & crystals) ──
  if (mode > 0.5 && mode < 1.5) {
    // Detect cyan/blue waterfall & water pixels
    float blueDom = col.b - max(col.r * 1.15, col.g * 0.72);
    float cyanDom = min(col.g, col.b) - col.r * 1.25;
    float waterMask = smoothstep(0.04, 0.18, max(blueDom, cyanDom)) * smoothstep(0.18, 0.55, uv.y);

    if (waterMask > 0.01) {
      // Two-phase seamless downward waterfall flow
      float speed = 0.22;
      float p1 = fract(t * speed);
      float p2 = fract(t * speed + 0.5);
      float blend = abs(2.0 * p1 - 1.0);
      float ripple = (noise(vec2(uv.x * 42.0, uv.y * 16.0 - t * 3.2)) - 0.5) * 0.006;

      vec2 uv1 = clamp(baseUv + vec2(ripple, -p1 * 0.045), 0.002, 0.998);
      vec2 uv2 = clamp(baseUv + vec2(-ripple, -p2 * 0.045), 0.002, 0.998);
      vec3 flowCol = mix(texture2D(tex, uv1).rgb, texture2D(tex, uv2).rgb, blend);

      // Animated white foam streaks falling down
      float foam = smoothstep(0.62, 0.92, noise(vec2(uv.x * 55.0, uv.y * 18.0 - t * 4.5)));
      flowCol += vec3(0.28, 0.62, 0.72) * foam * 0.35;

      col = mix(col, flowCol, waterMask * 0.92);
    }

    // Northern Lights (aurora) drifting in upper sky
    float skyMask = smoothstep(0.58, 0.06, uv.y);
    float aurWave = sin(uv.x * 5.2 + t * 0.35 + fbm(vec2(uv.x * 3.0, t * 0.12)) * 2.8);
    float aurBand = smoothstep(0.15, 0.95, aurWave * 0.5 + 0.5) * fbm(vec2(uv.x * 4.0 - t * 0.08, uv.y * 5.0));
    vec3 aurColor = mix(vec3(0.08, 0.72, 0.52), vec3(0.18, 0.45, 0.85), sin(uv.x * 2.5 + t * 0.2) * 0.5 + 0.5);
    col += aurColor * aurBand * skyMask * 0.20;

    // Warm lantern flicker (golden/orange bright spots)
    float warmMask = smoothstep(0.14, 0.34, col.r - col.b) * smoothstep(0.28, 0.65, col.r);
    float flicker = 0.88 + 0.24 * sin(t * 4.2 + uv.x * 28.0 + uv.y * 19.0) * cos(t * 2.7 + uv.y * 31.0);
    col += vec3(0.32, 0.18, 0.04) * warmMask * (flicker - 0.85) * 1.1;

    // Drifting mist between floating islands
    float mist = fbm(vec2(uv.x * 2.8 - t * 0.045, uv.y * 2.2 + 1.3));
    float mistZone = smoothstep(0.2, 0.75, uv.y) * smoothstep(0.98, 0.65, uv.y);
    col += vec3(0.08, 0.22, 0.20) * smoothstep(0.45, 0.85, mist) * mistZone * 0.18;
  }

  // ── MODE 2: ROYALE (heat haze, lava/fire flicker, rising embers glow) ──
  else if (mode > 1.5 && mode < 2.5) {
    float haze = (noise(vec2(uv.x * 16.0, uv.y * 10.0 + t * 1.8)) - 0.5) * 0.0055 * smoothstep(0.2, 0.9, uv.y);
    col = texture2D(tex, clamp(baseUv + vec2(haze, -abs(haze) * 0.5), 0.002, 0.998)).rgb;

    float fireMask = smoothstep(0.16, 0.42, col.r - col.b) * smoothstep(0.3, 0.7, col.r);
    float pulse = 0.5 + 0.5 * sin(t * 5.0 + uv.x * 22.0 + noise(uv * 10.0 + t) * 4.0);
    col += vec3(0.42, 0.14, 0.02) * fireMask * pulse * 0.45;

    float smoke = fbm(vec2(uv.x * 3.0 + t * 0.05, uv.y * 2.5 + t * 0.12));
    col += vec3(0.28, 0.08, 0.04) * smoothstep(0.5, 0.88, smoke) * 0.16;
  }

  // ── MODE 3: VEXVOL (mystic fog & arcane shimmer) ──
  else if (mode > 2.5 && mode < 3.5) {
    float shimmer = (noise(vec2(uv.x * 18.0 + t * 0.5, uv.y * 18.0 - t * 0.4)) - 0.5) * 0.003;
    col = texture2D(tex, clamp(baseUv + vec2(shimmer, shimmer * 0.6), 0.002, 0.998)).rgb;
    float mist = fbm(vec2(uv.x * 2.6 + t * 0.04, uv.y * 2.6 - t * 0.02));
    col += vec3(0.14, 0.22, 0.38) * smoothstep(0.42, 0.85, mist) * 0.22;
  }

  // ── MODE 4: BUILD (warm sun rays & gentle breeze) ──
  else if (mode > 3.5) {
    float sway = sin(t * 1.4 + uv.y * 14.0 + uv.x * 8.0) * 0.0018 * smoothstep(0.85, 0.2, uv.y);
    col = texture2D(tex, clamp(baseUv + vec2(sway, 0.0), 0.002, 0.998)).rgb;
    float ray = sin((uv.x * 1.4 - uv.y * 0.7) * 9.0 + t * 0.28) * 0.5 + 0.5;
    float rayMask = smoothstep(0.75, 0.0, uv.y) * smoothstep(0.3, 0.9, ray);
    col += vec3(0.26, 0.20, 0.10) * rayMask * 0.15;
  }

  // ── MODE 0: EVOLUTION (purple/neon portal energy waves + drifting night mist + lantern flicker) ──
  else {
    // Detect purple/magenta/violet energy areas
    float purpMask = smoothstep(0.06, 0.24, (col.r + col.b) * 0.5 - col.g * 1.15);
    if (purpMask > 0.01) {
      float wave = (noise(vec2(uv.x * 22.0, uv.y * 22.0 - t * 1.9)) - 0.5) * 0.006;
      vec3 warped = texture2D(tex, clamp(baseUv + vec2(wave, -wave * 0.8), 0.002, 0.998)).rgb;
      float pulse = 0.5 + 0.5 * sin(t * 2.4 + uv.y * 12.0 - uv.x * 6.0);
      col = mix(col, warped + vec3(0.24, 0.08, 0.42) * pulse * 0.42, purpMask * 0.88);
    }

    // Warm torches / city lights flicker
    float warmMask = smoothstep(0.15, 0.35, col.r - col.b) * smoothstep(0.3, 0.65, col.r);
    float flick = 0.5 + 0.5 * sin(t * 4.5 + uv.x * 30.0) * cos(t * 3.1 + uv.y * 24.0);
    col += vec3(0.28, 0.15, 0.05) * warmMask * flick * 0.30;

    // Subtle cosmic / twilight mist
    float mist = fbm(vec2(uv.x * 2.5 - t * 0.035, uv.y * 2.2 + t * 0.02));
    col += vec3(0.14, 0.08, 0.26) * smoothstep(0.48, 0.88, mist) * 0.18;
  }

  return col;
}

void main() {
  vec2 uvCurr = coverUv(v_uv, u_aspectCurr);
  vec3 cCurr = renderWorld(u_texCurr, uvCurr, u_modeCurr, u_time);

  if (u_mix < 0.999) {
    vec2 uvPrev = coverUv(v_uv, u_aspectPrev);
    vec3 cPrev = renderWorld(u_texPrev, uvPrev, u_modePrev, u_time);
    cCurr = mix(cPrev, cCurr, smoothstep(0.0, 1.0, u_mix));
  }

  gl_FragColor = vec4(cCurr, 1.0);
}
`

function compileShader(type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh)
    return null
  }
  return sh
}

function createPlaceholderTex() {
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 12, 18, 255]))
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  return tex
}

function loadTexture(url, mode) {
  if (!gl || !url) return
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    if (destroyed || !gl) return
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

    if (texPrev && texPrev !== texCurr) gl.deleteTexture(texPrev)
    texPrev = texCurr || tex
    texPrevAspect = texCurrAspect
    prevMode = currMode

    texCurr = tex
    texCurrAspect = img.naturalWidth / Math.max(img.naturalHeight, 1)
    currMode = mode
    mixStart = performance.now() * 0.001
    webglReady.value = true
  }
  img.src = url
}

let uLocs = {}
function initWebGL() {
  const canvas = canvasEl.value
  if (!canvas) return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

  gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' })
  if (!gl) return

  const vs = compileShader(gl.VERTEX_SHADER, VERT_SRC)
  const fs = compileShader(gl.FRAGMENT_SHADER, FRAG_SRC)
  if (!vs || !fs) { gl = null; return }

  program = gl.createProgram()
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl = null; return }
  gl.useProgram(program)

  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const posLoc = gl.getAttribLocation(program, 'a_pos')
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

  uLocs = {
    texCurr: gl.getUniformLocation(program, 'u_texCurr'),
    texPrev: gl.getUniformLocation(program, 'u_texPrev'),
    res: gl.getUniformLocation(program, 'u_res'),
    aspectCurr: gl.getUniformLocation(program, 'u_aspectCurr'),
    aspectPrev: gl.getUniformLocation(program, 'u_aspectPrev'),
    time: gl.getUniformLocation(program, 'u_time'),
    mix: gl.getUniformLocation(program, 'u_mix'),
    modeCurr: gl.getUniformLocation(program, 'u_modeCurr'),
    modePrev: gl.getUniformLocation(program, 'u_modePrev'),
  }

  texCurr = createPlaceholderTex()
  texPrev = createPlaceholderTex()
  startTime = performance.now() * 0.001

  const resize = () => {
    if (!canvas || !gl) return
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr))
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    }
  }
  resize()
  window.addEventListener('resize', resize)

  const render = () => {
    if (destroyed || !gl) return
    rafId = requestAnimationFrame(render)
    if (document.hidden) return
    resize()

    const now = performance.now() * 0.001
    const elapsed = now - startTime
    const mixVal = Math.min(1.0, (now - mixStart) / MIX_DURATION)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texCurr)
    gl.uniform1i(uLocs.texCurr, 0)

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, texPrev)
    gl.uniform1i(uLocs.texPrev, 1)

    gl.uniform2f(uLocs.res, canvas.width, canvas.height)
    gl.uniform1f(uLocs.aspectCurr, texCurrAspect)
    gl.uniform1f(uLocs.aspectPrev, texPrevAspect)
    gl.uniform1f(uLocs.time, elapsed)
    gl.uniform1f(uLocs.mix, mixVal)
    gl.uniform1f(uLocs.modeCurr, currMode)
    gl.uniform1f(uLocs.modePrev, prevMode)

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  rafId = requestAnimationFrame(render)

  onUnmounted(() => {
    window.removeEventListener('resize', resize)
  })
}

watch(
  () => [props.imageUrl, props.worldSlug],
  ([url, slug]) => {
    if (url && gl) loadTexture(url, slugToMode(slug))
  },
)

onMounted(() => {
  initWebGL()
  if (props.imageUrl && gl) {
    loadTexture(props.imageUrl, slugToMode(props.worldSlug))
  }
})

onUnmounted(() => {
  destroyed = true
  if (rafId) cancelAnimationFrame(rafId)
})
</script>

<template>
  <canvas
    ref="canvasEl"
    class="h-world-shader"
    :class="{ 'is-ready': webglReady }"
    aria-hidden="true"
  />
</template>

<style scoped>
.h-world-shader {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.6s ease;
}
.h-world-shader.is-ready {
  opacity: 1;
}
</style>
