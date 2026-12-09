import { API_BASE_URL } from './apiBase.js'

const bodyCache = new Map()
const inFlight = new Map()
let renderChain = Promise.resolve()

function hashNick(nick) {
  const str = String(nick || '')
  let h = 0
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) | 0
  }
  return Math.abs(h)
}

export function fallbackBodyUrl(nick, pose = 'right') {
  const variant = hashNick(nick) % 2 === 0 ? 'steve' : 'alex'
  const side = pose === 'left' ? 'left' : 'right'
  return `/skins/${variant}-${side}.webp`
}

export function fallbackHeadUrl(nick) {
  const variant = hashNick(nick) % 2 === 0 ? 'steve' : 'alex'
  return `/skins/head-${variant}.webp`
}

/**
 * Probe an external image URL with a strict timeout so blocked CDNs (e.g. Cloudflare on RU ISPs)
 * never hang for 30s or leave a broken image.
 */
function probeImage(url, timeoutMs = 2400) {
  return new Promise((resolve) => {
    let settled = false
    const img = new Image()
    const timer = window.setTimeout(() => {
      if (settled) return
      settled = true
      img.onload = null
      img.onerror = null
      img.src = ''
      resolve(null)
    }, timeoutMs)

    img.onload = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(img.naturalWidth > 0 ? url : null)
    }
    img.onerror = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = url
  })
}

/**
 * Render a 64x64 Minecraft skin texture (hosted on our own origin /media/skins/...) into a
 * crisp 3D isometric full-body PNG data URL using skinview3d, then immediately release WebGL.
 */
function renderSkin3dDataUrl(textureUrl, pose = 'right') {
  const task = renderChain.then(async () => {
    if (typeof document === 'undefined') return null
    let viewer = null
    try {
      const { SkinViewer } = await import('skinview3d')
      const canvas = document.createElement('canvas')
      viewer = new SkinViewer({
        canvas,
        width: 210,
        height: 360,
        renderPaused: true,
        preserveDrawingBuffer: true,
        enableControls: false,
        fov: 36,
        zoom: 0.94,
      })

      await viewer.loadSkin(textureUrl, { model: 'auto-detect' })

      const dir = pose === 'left' ? -1 : 1
      // Crisp 3/4 isometric hero stance matching mc-heads/visage podium silhouette
      viewer.playerObject.rotation.y = dir * 0.48
      viewer.playerObject.rotation.x = 0.08
      const skin = viewer.playerObject.skin
      if (skin) {
        skin.head.rotation.y = -dir * 0.14
        skin.leftArm.rotation.x = -0.18
        skin.rightArm.rotation.x = 0.22
        skin.leftArm.rotation.z = 0.07
        skin.rightArm.rotation.z = -0.07
        skin.leftLeg.rotation.x = 0.14
        skin.rightLeg.rotation.x = -0.14
      }
      if (viewer.globalLight) viewer.globalLight.intensity = 2.6
      if (viewer.cameraLight) viewer.cameraLight.intensity = 0.9

      viewer.render()
      const dataUrl = canvas.toDataURL('image/png')
      return dataUrl && dataUrl.length > 200 ? dataUrl : null
    } catch {
      return null
    } finally {
      if (viewer) {
        try {
          viewer.dispose()
        } catch {
          // ignore dispose errors
        }
      }
    }
  })

  renderChain = task.catch(() => null)
  return task
}

/**
 * Convert an api.void-rp.ru/media/... URL to a same-origin /media/... URL when possible
 * so it never trips CORS or external ISP filters.
 */
function toSameOriginMedia(url) {
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.pathname.startsWith('/media/')) {
      return parsed.pathname
    }
  } catch {
    // ignore
  }
  return url
}

/**
 * Check if the player has a custom skin uploaded on VoidRP (same-origin /api/v1/public/player-head/:nick).
 * Returns { textureUrl, bodyPreviewUrl } or null.
 */
async function lookupVoidRpSkin(nick) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 3200)
  try {
    const res = await fetch(`${API_BASE_URL}/public/player-head/${encodeURIComponent(nick)}`, {
      method: 'GET',
      signal: controller.signal,
    })
    if (!res.ok || !res.url || !res.url.includes('_head.png')) {
      return null
    }
    const headSameOrigin = toSameOriginMedia(res.url)
    return {
      textureUrl: headSameOrigin.replace('_head.png', '.png'),
      bodyPreviewUrl: headSameOrigin.replace('_head.png', '_body.png'),
    }
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * Resolve a reliable 3D full-body image URL for a player that works even when Cloudflare /
 * mc-heads.net is blocked by the user's ISP:
 *   1. Same-origin VoidRP custom skin -> local WebGL 3D render (or same-origin _body.png fallback)
 *   2. Non-Cloudflare external 3D render (vzge.me / BunnyCDN) with 2.4s timeout
 *   3. mc-heads.net with 2.0s timeout
 *   4. Local bundled 3D isometric Steve/Alex WebP from /skins/...
 */
export async function resolvePlayerBody3d(nick, pose = 'right') {
  const clean = String(nick || '').trim()
  const side = pose === 'left' ? 'left' : 'right'
  if (!clean) return fallbackBodyUrl('Steve', side)

  const key = `${clean.toLowerCase()}:${side}`
  if (bodyCache.has(key)) return bodyCache.get(key)
  if (inFlight.has(key)) return inFlight.get(key)

  const promise = (async () => {
    // 1. Same-origin VoidRP skin (100% works on every Russian & corporate ISP)
    const voidSkin = await lookupVoidRpSkin(clean)
    if (voidSkin) {
      const rendered3d = await renderSkin3dDataUrl(voidSkin.textureUrl, side)
      if (rendered3d) {
        bodyCache.set(key, rendered3d)
        return rendered3d
      }
      // Fallback to same-origin 2D full-body preview if WebGL unavailable
      const bodyOk = await probeImage(voidSkin.bodyPreviewUrl, 2500)
      if (bodyOk) {
        bodyCache.set(key, bodyOk)
        return bodyOk
      }
    }

    // 2. Non-Cloudflare external 3D render (BunnyCDN)
    const vzge = await probeImage(
      `https://vzge.me/full/384/${encodeURIComponent(clean)}.png`,
      2400,
    )
    if (vzge) {
      bodyCache.set(key, vzge)
      return vzge
    }

    // 3. mc-heads.net (fast timeout so Cloudflare-blocked ISPs never stall)
    const mcheads = await probeImage(
      `https://mc-heads.net/body/${encodeURIComponent(clean)}/${side}`,
      2000,
    )
    if (mcheads) {
      bodyCache.set(key, mcheads)
      return mcheads
    }

    // 4. Guaranteed local 3D isometric skin from void-rp.ru/skins/
    const localFb = fallbackBodyUrl(clean, side)
    bodyCache.set(key, localFb)
    return localFb
  })()

  inFlight.set(key, promise)
  try {
    return await promise
  } finally {
    inFlight.delete(key)
  }
}

/**
 * Resilient onerror handler for flat 2D player heads (#4-#10 lists & avatars).
 * Never leaves a broken image when mc-heads.net is blocked.
 */
export function handlePlayerHeadError(imgEl, nick) {
  if (!imgEl) return
  const stage = Number(imgEl.dataset.hfb || 0)
  if (stage === 0) {
    imgEl.dataset.hfb = '1'
    imgEl.src = `https://vzge.me/face/64/${encodeURIComponent(nick || 'Steve')}.png`
  } else if (stage === 1) {
    imgEl.dataset.hfb = '2'
    imgEl.src = fallbackHeadUrl(nick)
  }
}
