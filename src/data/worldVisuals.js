// Curated visual identity for VoidRP worlds on the public website.
// Provides text-free cinematic artwork, fallback icons, signature accent colours
// (when a server's DB accent_color is null), and atmospheric world tags.

const WORLD_PRESETS = {
  voidrp: {
    accent: '#8b5cf6',
    banner: '/worlds/evolution.webp',
    hero: '/worlds/hero-evolution.webp',
    tagRu: 'Техно-магия · RPG',
    tagEn: 'Techno-Magic · RPG',
  },
  vexvol: {
    accent: '#14b8a6',
    banner: '/worlds/vexvol.webp',
    hero: '/worlds/hero-vexvol.webp',
    tagRu: 'Выживание · Мир',
    tagEn: 'Survival · Realm',
  },
  royale: {
    accent: '#ff6b3d',
    banner: '/worlds/royale.webp',
    hero: '/worlds/hero-royale.webp',
    tagRu: 'Королевская битва',
    tagEn: 'Battle Royale',
  },
  build: {
    accent: '#f5b942',
    banner: '/worlds/build.webp',
    hero: '/worlds/hero-build.webp',
    icon: '/worlds/build-icon.webp',
    tagRu: 'Архитектурная арена',
    tagEn: 'Build Tournament',
  },
  skyblock: {
    accent: '#10b981',
    banner: '/worlds/skyblock.webp',
    hero: '/worlds/hero-skyblock.webp',
    icon: '/worlds/skyblock-icon.webp',
    tagRu: 'OneBlock · SkyBlock',
    tagEn: 'OneBlock · SkyBlock',
  },
}

function matchPreset(server) {
  if (!server) return WORLD_PRESETS.voidrp
  const slug = String(server.slug || '').toLowerCase()
  if (WORLD_PRESETS[slug]) return WORLD_PRESETS[slug]
  const name = String(server.name || '').toLowerCase()
  if (name.includes('royale') || name.includes('роял')) return WORLD_PRESETS.royale
  if (name.includes('build') || name.includes('стройк') || name.includes('турнир')) return WORLD_PRESETS.build
  if (name.includes('skyblock') || name.includes('oneblock') || name.includes('скайблок')) return WORLD_PRESETS.skyblock
  if (name.includes('vexvol')) return WORLD_PRESETS.vexvol
  return null
}

export function resolveServerAccent(server) {
  if (server?.accent_color) return server.accent_color
  const preset = matchPreset(server)
  return preset?.accent || '#8b5cf6'
}

export function worldBannerUrl(server) {
  const preset = matchPreset(server)
  // Curated text-free high-art world banners take priority for known VoidRP
  // worlds so white typography in the Hero never clashes with baked-in text.
  if (preset?.banner) return preset.banner
  return server?.banner_url || WORLD_PRESETS.voidrp.banner
}

const WORLD_VIDEOS = {
  skyblock: '/worlds/skyblock.mp4',
  evolution: '/worlds/evolution.mp4',
  voidrp: '/worlds/evolution.mp4',
}

export function worldVideoUrl(server) {
  const slug = String(server?.slug || '').toLowerCase()
  if (WORLD_VIDEOS[slug]) return WORLD_VIDEOS[slug]
  if (slug.includes('skyblock') || slug.includes('oneblock')) return WORLD_VIDEOS.skyblock
  if (!slug || slug.includes('evolution') || slug.includes('voidrp')) return WORLD_VIDEOS.evolution
  return null
}

export function worldIconUrl(server) {
  if (server?.icon_url) return server.icon_url
  const preset = matchPreset(server)
  return preset?.icon || null
}

export function worldHeroUrl(server) {
  const preset = matchPreset(server)
  return preset?.hero || WORLD_PRESETS.voidrp.hero
}

export function worldTag(server, locale = 'ru') {
  const preset = matchPreset(server)
  const isEn = String(locale || '').startsWith('en')
  if (preset) return isEn ? preset.tagEn : preset.tagRu
  if (server?.loader) return String(server.loader).toUpperCase()
  return isEn ? 'Minecraft World' : 'Игровой мир'
}
