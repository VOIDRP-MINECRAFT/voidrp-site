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
  desert: {
    accent: '#f59e0b',
    banner: '/worlds/desert.webp',
    hero: '/worlds/hero-desert.webp',
    icon: '/worlds/desert-icon.webp',
    tagRu: 'Create · Пустыня',
    tagEn: 'Create · Desert SMP',
  },
  classic: {
    accent: '#22c55e',
    banner: '/worlds/classic-banner.jpg',
    hero: '/worlds/classic-hero.png?v=3',
    icon: '/worlds/classic-icon.png',
    tagRu: '1.8–26.4 · Bedrock',
    tagEn: '1.8–26.4 · Bedrock',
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
  if (name.includes('desert') || name.includes('пустын') || name.includes('create')) return WORLD_PRESETS.desert
  if (name.includes('classic') || name.includes('clasic') || name.includes('shkololo') || name.includes('школоло')) return WORLD_PRESETS.classic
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

export function worldIconUrl(server) {
  const preset = matchPreset(server)
  if (preset?.icon) return preset.icon
  const raw = server?.icon_url
  if (!raw) return null
  return String(raw).replace(/^https?:\/\/api\.void-rp\.ru(?=\/)/i, '')
}

export function worldHeroUrl(server) {
  const preset = matchPreset(server)
  return preset?.hero || WORLD_PRESETS.voidrp.hero
}

const TECH_SERVICE_IDS = new Set(['velocity', 'limbo', 'votifier', 'service', 'proxy', 'infra'])

export function isTechService(server) {
  if (!server) return false
  return TECH_SERVICE_IDS.has(String(server.server_core || '').toLowerCase())
    || TECH_SERVICE_IDS.has(String(server.loader || '').toLowerCase())
    || TECH_SERVICE_IDS.has(String(server.slug || '').toLowerCase())
}

export function worldTag(server, locale = 'ru') {
  const preset = matchPreset(server)
  const isEn = String(locale || '').startsWith('en')
  if (preset) return isEn ? preset.tagEn : preset.tagRu
  if (server?.loader) return String(server.loader).toUpperCase()
  return isEn ? 'Minecraft World' : 'Игровой мир'
}

// Pre-launch / teaser metadata for worlds that are currently in final assembly
// (automatically switches to normal live mode as soon as maintenance is turned off).
const UPCOMING_TEASERS = {
  desert: {
    badgeRu: 'Скоро открытие',
    badgeEn: 'Coming Soon',
    noteRu: 'Финальная сборка и тест модов — следи за датой старта в Telegram',
    noteEn: 'Final modpack assembly & testing — follow launch date in Telegram',
    highlightsRu: [
      { title: 'Create 6 + Aeronautics', desc: 'Физичные дирижабли, техника и автоматизация в пустыне' },
      { title: 'Big Cannons', desc: 'Тяжёлая артиллерия, оборона баз и инженерные сражения' },
      { title: 'Пустыня 6000×6000', desc: 'Деградация Оазиса, 3 класса руд, следы 48 ч и песчаные бури' },
      { title: 'NeoForge 1.21.1', desc: 'Автоустановка сборки и вход в 1 клик через лаунчер VoidRP' },
    ],
    highlightsEn: [
      { title: 'Create 6 + Aeronautics', desc: 'Physics airships, vehicles and desert engineering' },
      { title: 'Big Cannons', desc: 'Heavy artillery, base defense and siege warfare' },
      { title: '6000×6000 Wasteland', desc: 'Oasis decay, 3 ore tiers, 48h tracks and sandstorms' },
      { title: 'NeoForge 1.21.1', desc: 'One-click modpack install via VoidRP Launcher' },
    ],
  },
}

export function isUpcomingWorld(server) {
  if (!server || !server.maintenance) return false
  const slug = String(server.slug || '').toLowerCase()
  return Boolean(UPCOMING_TEASERS[slug])
}

export function worldTeaserInfo(server, locale = 'ru') {
  if (!isUpcomingWorld(server)) return null
  const slug = String(server.slug || '').toLowerCase()
  const t = UPCOMING_TEASERS[slug]
  const isEn = String(locale || '').startsWith('en')
  return {
    badge: isEn ? t.badgeEn : t.badgeRu,
    note: isEn ? t.noteEn : t.noteRu,
    highlights: isEn ? t.highlightsEn : t.highlightsRu,
  }
}
