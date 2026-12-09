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
  if (s.includes('skyblock') || s.includes('oneblock')) return 1
  if (s.includes('royale')) return 2
  if (s.includes('vexvol')) return 3
  if (s.includes('build')) return 4
  return 0
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

// Clean, distortion-free cinematic atmosphere shader:
// Never warps or smears the crisp artwork — only adds subtle natural lighting,
// gentle sky aurora, drifting volumetric clouds/mist, and soft god-rays.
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
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.02 + vec2(11.3, 5.7);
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
  // Very gentle, natural slow camera zoom/drift (no pixel warping)
  float zoom = 1.0 - 0.014 * (0.5 + 0.5 * sin(t * 0.14));
  vec2 drift = vec2(sin(t * 0.11) * 0.004, cos(t * 0.09) * 0.003);
  vec2 cleanUv = clamp((uv - 0.5) * zoom + 0.5 + drift, 0.001, 0.999);
  vec3 col = texture2D(tex, cleanUv).rgb;

  // Soft volumetric mist drifting slowly near the lower horizon
  float mistLayer1 = fbm(vec2(uv.x * 2.1 - t * 0.025, uv.y * 1.8));
  float mistLayer2 = fbm(vec2(uv.x * 3.2 + t * 0.018, uv.y * 2.4 + 4.1));
  float softMist = smoothstep(0.42, 0.88, mistLayer1 * 0.6 + mistLayer2 * 0.4);
  float bottomFade = smoothstep(0.45, 0.96, uv.y);

  // Subtle diagonal volumetric light shafts (god rays) from upper sky
  float rayCoord = uv.x * 3.8 - uv.y * 1.6;
  float ray1 = pow(0.5 + 0.5 * sin(rayCoord + t * 0.18), 4.0);
  float ray2 = pow(0.5 + 0.5 * sin(rayCoord * 1.7 - t * 0.12 + 1.4), 5.0);
  float rays = (ray1 * 0.6 + ray2 * 0.4) * smoothstep(0.78, 0.02, uv.y);

  // ── MODE 1: SKYBLOCK (delicate sky aurora + drifting cloud mist + subtle glow) ──
  if (mode > 0.5 && mode < 1.5) {
    float skyMask = smoothstep(0.48, 0.04, uv.y);
    float curtain = sin(uv.x * 4.5 + t * 0.24 + fbm(vec2(uv.x * 2.0, t * 0.08)) * 2.2);
    float aurora = smoothstep(0.2, 0.95, curtain * 0.5 + 0.5) * fbm(vec2(uv.x * 2.8 - t * 0.05, uv.y * 3.5));
    vec3 aurCol = mix(vec3(0.06, 0.55, 0.42), vec3(0.12, 0.38, 0.68), 0.5 + 0.5 * sin(uv.x * 2.0 + t * 0.15));
    col += aurCol * aurora * skyMask * 0.13;
    col += vec3(0.14, 0.36, 0.32) * rays * 0.09;
    col += vec3(0.06, 0.16, 0.16) * softMist * bottomFade * 0.22;
  }

  // ── MODE 2: ROYALE (warm ember light shafts & smoky horizon) ──
  else if (mode > 1.5 && mode < 2.5) {
    float warmPulse = 0.85 + 0.15 * sin(t * 0.9);
    col += vec3(0.32, 0.12, 0.04) * rays * 0.11 * warmPulse;
    col += vec3(0.22, 0.07, 0.03) * softMist * bottomFade * 0.24;
  }

  // ── MODE 3: VEXVOL (cool moonlight shafts & rolling fog) ──
  else if (mode > 2.5 && mode < 3.5) {
    col += vec3(0.12, 0.22, 0.38) * rays * 0.12;
    col += vec3(0.08, 0.14, 0.24) * softMist * bottomFade * 0.24;
  }

  // ── MODE 4: BUILD (warm golden sunlight rays) ──
  else if (mode > 3.5) {
    col += vec3(0.30, 0.24, 0.12) * rays * 0.13;
    col += vec3(0.14, 0.12, 0.08) * softMist * bottomFade * 0.16;
  }

  // ── MODE 0: EVOLUTION (soft violet twilight rays + subtle atmospheric mist) ──
  else {
    float pulse = 0.88 + 0.12 * sin(t * 0.65);
    col += vec3(0.22, 0.10, 0.38) * rays * 0.12 * pulse;
    col += vec3(0.11, 0.06, 0.20) * softMist * bottomFade * 0.24;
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
