<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { serverState, activeServer, setActiveServer } from '../stores/serverStore.js'
import { getServerGuide } from '../data/serverGuides.js'
import { usePageMeta } from '../composables/usePageMeta.js'
import ExpertGuideView from './ExpertGuideView.vue'

const { t, locale } = useI18n()

const guide = computed(() => getServerGuide(activeServer.value?.slug, locale.value))
const serverName = computed(() => activeServer.value?.name || '')
const serversWithGuides = computed(() =>
  serverState.list.filter((s) => s.slug !== activeServer.value?.slug && (s.is_primary || getServerGuide(s.slug, locale.value))),
)

// The main server (is_primary) has no bespoke sections guide — it uses the rich
// modpack/expert guide instead. Rendering it here (rather than at a fixed /guide
// route) makes the guide react to the active-server switcher.
const showExpert = computed(() => !guide.value && !!activeServer.value?.is_primary)

function num(i) {
  return String(i + 1).padStart(2, '0')
}
function iconUrl(id) {
  if (!id) return ''
  const [mod, item] = id.split(':')
  return `/item-icons/${(mod || 'minecraft').toLowerCase()}/${(item || '').toLowerCase()}.png`
}
function onImgError(e) {
  e.target.style.visibility = 'hidden'
}

usePageMeta({
  title: t('serverGuide.metaTitle'),
  description: t('serverGuide.metaDesc'),
  url: 'https://void-rp.ru/server-guide',
  breadcrumbs: [
    { name: t('nav.home'), url: '/' },
    { name: t('serverGuide.title') },
  ],
})
</script>

<template>
  <!-- Main server: delegate to the modpack/expert guide (reacts to server switch). -->
  <ExpertGuideView v-if="showExpert" />

  <section v-else class="gp py-3 md:py-4">
    <div class="container-shell max-w-[1240px] space-y-3">

      <!-- Empty state -->
      <div v-if="!guide" class="surface-card sg-empty">
        <div class="sg-empty__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="28" height="28"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        </div>
        <h1 class="sg-empty__title">{{ t('serverGuide.emptyTitle') }}</h1>
        <p class="sg-empty__text">{{ t('serverGuide.emptyText') }}</p>
        <div v-if="serversWithGuides.length" class="sg-empty__actions">
          <button
            v-for="s in serversWithGuides"
            :key="s.slug"
            type="button"
            class="sg-empty__btn"
            @click="setActiveServer(s.slug)"
          >
            {{ locale.startsWith('en') ? `Open ${s.name} guide` : `Открыть гайд · ${s.name}` }} →
          </button>
          <RouterLink to="/servers" class="sg-empty__btn sg-empty__btn--ghost">
            {{ locale.startsWith('en') ? 'All servers' : 'Все серверы' }}
          </RouterLink>
        </div>
      </div>

      <template v-else>
        <!-- Header -->
        <header class="gp-header">
          <div class="gp-header__left">
            <p class="gp-eyebrow">{{ t('serverGuide.eyebrow') }}<span v-if="serverName"> · {{ serverName }}</span></p>
            <h1 class="gp-h1">{{ guide.title }}</h1>
            <p class="gp-desc">{{ guide.subtitle }}</p>
            <div class="gp-header__actions">
              <RouterLink to="/download-launcher" class="btn btn-primary btn-sm">{{ t('serverGuide.download') }}</RouterLink>
              <RouterLink to="/links" class="btn btn-outline btn-sm">{{ t('serverGuide.links') }}</RouterLink>
            </div>
          </div>
        </header>

        <!-- Layout -->
        <div class="gp-layout">
          <!-- sticky nav -->
          <aside class="gp-nav surface-card">
            <p class="gp-nav__label">{{ t('serverGuide.contents') }}</p>
            <nav class="gp-nav__list">
              <a v-for="(s, i) in guide.sections" :key="s.id" :href="`#sg-${s.id}`" class="gp-nav-link">
                <span class="gp-nav-link__num">{{ num(i) }}</span>
                <span class="gp-nav-link__title">{{ s.title }}</span>
              </a>
            </nav>
          </aside>

          <!-- sections -->
          <div class="gp-stages">
            <article
              v-for="(s, i) in guide.sections"
              :id="`sg-${s.id}`"
              :key="s.id"
              class="surface-card gp-stage"
            >
              <div class="gp-stage__header">
                <div>
                  <div class="gp-stage__num">{{ t('serverGuide.section') }} {{ num(i) }}</div>
                  <h2 class="gp-stage__title">{{ s.title }}</h2>
                </div>
              </div>

              <div class="gp-stage__body">
                <template v-for="(b, j) in s.blocks" :key="j">
                  <p v-if="b.t === 'p'" class="sg-p">{{ b.text }}</p>
                  <p v-else-if="b.t === 'h'" class="gp-list-label">{{ b.text }}</p>
                  <ul v-else-if="b.t === 'ul'" class="gp-unlocks">
                    <li v-for="(it, k) in b.items" :key="k"><span class="gp-diamond">◆</span>{{ it }}</li>
                  </ul>
                  <ol v-else-if="b.t === 'ol'" class="gp-unlocks gp-unlocks--num">
                    <li v-for="(it, k) in b.items" :key="k"><span class="gp-onum">{{ k + 1 }}</span>{{ it }}</li>
                  </ol>
                  <div v-else-if="b.t === 'note'" class="sg-note">
                    <span class="sg-note__ico" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>
                    </span><span>{{ b.text }}</span>
                  </div>
                  <div v-else-if="b.t === 'cmd'" class="sg-cmd">
                    <code class="sg-cmd__code">{{ b.text }}</code>
                    <span class="sg-cmd__desc">{{ b.desc }}</span>
                  </div>
                  <figure v-else-if="b.t === 'banner'" class="sg-banner">
                    <img :src="b.src" :alt="b.caption || ''" class="sg-banner__img" loading="lazy" />
                    <figcaption v-if="b.caption" class="sg-banner__cap">{{ b.caption }}</figcaption>
                  </figure>
                  <div v-else-if="b.t === 'cards'" class="sg-cards">
                    <div v-for="(c, k) in b.items" :key="k" class="sg-card">
                      <div class="sg-card__top">
                        <img v-if="c.img" :src="c.img" :alt="c.title" class="sg-card__img" loading="lazy" />
                        <span v-else class="sg-card__ico">{{ c.icon || '✨' }}</span>
                        <div>
                          <div class="sg-card__title">{{ c.title }}</div>
                          <span v-if="c.badge" class="sg-card__badge">{{ c.badge }}</span>
                        </div>
                      </div>
                      <p class="sg-card__text">{{ c.text }}</p>
                    </div>
                  </div>
                  <div v-else-if="b.t === 'recipe'" class="sg-recipe">
                    <div class="sg-craft">
                      <div class="sg-grid">
                        <div v-for="(cell, k) in b.grid" :key="k" class="sg-slot">
                          <img v-if="cell" :src="iconUrl(cell)" :alt="cell" class="sg-slot__img" loading="lazy" @error="onImgError" />
                        </div>
                      </div>
                      <div class="sg-arrow">→</div>
                      <div class="sg-craft__out">
                        <div class="sg-slot sg-slot--result">
                          <img :src="iconUrl(b.result)" :alt="b.resultName" class="sg-slot__img" loading="lazy" @error="onImgError" />
                        </div>
                        <span class="sg-result-name">{{ b.resultName }}</span>
                      </div>
                    </div>
                    <ul v-if="b.legend" class="sg-legend">
                      <li v-for="(ing, k) in b.legend" :key="k" class="sg-legend__item">
                        <img :src="iconUrl(ing.id)" :alt="ing.name" class="sg-legend__img" @error="onImgError" />
                        <span class="sg-legend__count">{{ ing.count }}×</span>
                        <span>{{ ing.name }}</span>
                      </li>
                    </ul>
                  </div>
                </template>
              </div>
            </article>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.gp { scroll-behavior: smooth; }

/* ─── Header ─── */
.gp-header { display: grid; gap: 1rem; align-items: start; }
.gp-eyebrow {
  font-family: var(--font-mono);
  font-size: .72rem; font-weight: 700; letter-spacing: .16em; text-transform: uppercase;
  color: var(--acc-pale); margin: 0 0 .35rem;
}
.gp-h1 {
  font-family: var(--font-display);
  font-size: clamp(1.55rem, 2.8vw, 2.2rem); font-weight: 800; color: #fff; margin: 0 0 .45rem; letter-spacing: -.028em;
}
.gp-desc {
  font-size: .9rem; line-height: 1.65; color: var(--site-text-muted); margin: 0 0 .75rem; max-width: 600px;
}
.gp-header__actions { display: flex; flex-wrap: wrap; gap: .45rem; }

/* ─── Layout ─── */
.gp-layout { display: grid; gap: .9rem; }
@media (min-width: 1024px) { .gp-layout { grid-template-columns: 236px minmax(0, 1fr); } }

/* ─── Sidebar nav ─── */
.gp-nav {
  padding: 1rem; position: sticky; top: 5.2rem; height: fit-content;
  max-height: calc(100vh - 7rem); overflow-y: auto;
}
@media (max-width: 1023px) { .gp-nav { position: relative; top: 0; max-height: none; } }
.gp-nav__label {
  font-family: var(--font-mono);
  font-size: .68rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase;
  color: var(--site-text-dim); margin: 0 0 .6rem;
}
.gp-nav__list { display: flex; flex-direction: column; gap: .28rem; }
.gp-nav-link {
  display: flex; align-items: center; gap: .55rem; border-radius: 11px; padding: .44rem .55rem;
  transition: background .14s, color .14s; color: var(--site-text-2);
}
.gp-nav-link:hover { background: rgba(var(--acc-rgb), .12); color: #fff; }
.gp-nav-link__num {
  font-family: var(--font-mono);
  font-size: .72rem; font-weight: 800; width: 24px; height: 24px; border-radius: 7px;
  border: 1px solid rgba(var(--acc-rgb), .35); background: rgba(var(--acc-rgb), .14);
  display: flex; align-items: center; justify-content: center; color: var(--acc-pale); flex-shrink: 0;
}
.gp-nav-link__title {
  font-size: .78rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

/* ─── Sections ─── */
.gp-stages { display: flex; flex-direction: column; gap: .8rem; }
.gp-stage { padding: 1.25rem; scroll-margin-top: 5.5rem; }
.gp-stage__header {
  display: flex; align-items: flex-start; justify-content: space-between; gap: .75rem;
  margin-bottom: .65rem; flex-wrap: wrap;
}
.gp-stage__num {
  font-family: var(--font-mono);
  font-size: .7rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase;
  color: var(--acc-pale); margin-bottom: .25rem;
}
.gp-stage__title { font-family: var(--font-display); font-size: 1.05rem; font-weight: 800; color: #fff; margin: 0; letter-spacing: -.02em; }
.gp-stage__body { display: flex; flex-direction: column; gap: .15rem; }

.sg-p { font-size: .88rem; line-height: 1.65; color: var(--site-text-2); margin: .35rem 0; }
.gp-list-label {
  font-family: var(--font-mono);
  font-size: .7rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
  color: var(--site-text-dim); margin: .85rem 0 .35rem;
}
.gp-unlocks { list-style: none; margin: .2rem 0 .4rem; padding: 0; display: flex; flex-direction: column; gap: .35rem; }
.gp-unlocks li { display: flex; align-items: flex-start; gap: .55rem; font-size: .86rem; line-height: 1.55; color: var(--site-text-2); }
.gp-diamond { color: var(--acc-pale); flex-shrink: 0; font-size: .75rem; margin-top: .18rem; }
.gp-onum {
  flex-shrink: 0; font-family: var(--font-mono); font-size: .72rem; font-weight: 800; color: var(--acc-pale);
  min-width: 18px; margin-top: .1rem;
}

.sg-note {
  display: flex; gap: .6rem; align-items: flex-start; margin: .65rem 0;
  padding: .75rem .9rem; border-radius: 14px;
  background: rgba(var(--acc-rgb), .09); border: 1px solid rgba(var(--acc-rgb), .26);
  color: #e4e7f2; font-size: .84rem; line-height: 1.55;
}
.sg-note__ico { flex-shrink: 0; }

.sg-cmd {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: .45rem .75rem;
  padding: .45rem 0; border-bottom: 1px dashed rgba(255,255,255,.07);
}
.sg-cmd:last-child { border-bottom: none; }
.sg-cmd__code {
  font-family: var(--font-mono); font-size: .8rem; color: var(--acc-pale);
  background: rgba(0,0,0,.4); border: 1px solid rgba(var(--acc-rgb), .3);
  padding: .14rem .5rem; border-radius: 7px; white-space: nowrap;
}
.sg-cmd__desc { color: var(--site-text-2); font-size: .84rem; }

/* Recipe / crafting grid */
.sg-recipe { margin: .65rem 0 .35rem; }
.sg-craft {
  display: flex; align-items: center; flex-wrap: wrap; gap: .85rem 1.1rem;
  padding: .95rem; border-radius: 14px;
  background: #08090e; border: 1px solid rgba(255,255,255,.08);
}
.sg-grid {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px;
  padding: 6px; border-radius: 10px; background: rgba(255,255,255,.035);
}
.sg-slot {
  width: 42px; height: 42px; border-radius: 8px;
  background: #0e1018; border: 1px solid rgba(255,255,255,.09);
  box-shadow: inset 0 2px 6px rgba(0,0,0,.55);
  display: flex; align-items: center; justify-content: center;
}
.sg-slot__img { width: 30px; height: 30px; image-rendering: pixelated; object-fit: contain; }
.sg-slot--result {
  width: 52px; height: 52px; border-color: rgba(var(--acc-rgb), .6);
  box-shadow: inset 0 2px 6px rgba(0,0,0,.55), 0 0 18px rgba(var(--acc-rgb), .32);
}
.sg-slot--result .sg-slot__img { width: 38px; height: 38px; }
.sg-arrow { font-size: 1.5rem; color: rgba(255,255,255,.45); font-weight: 700; }
.sg-craft__out { display: flex; flex-direction: column; align-items: center; gap: .3rem; }
.sg-result-name { font-size: .8rem; color: var(--acc-pale); font-weight: 700; }
.sg-legend { display: flex; flex-wrap: wrap; gap: .5rem 1.25rem; margin: .7rem 0 0; padding: 0; list-style: none; }
.sg-legend__item { display: flex; align-items: center; gap: .45rem; color: var(--site-text-2); font-size: .83rem; }
.sg-legend__img { width: 20px; height: 20px; image-rendering: pixelated; }
.sg-legend__count { font-family: var(--font-mono); color: #fff; font-weight: 700; font-variant-numeric: tabular-nums; }

/* Illustrated banners & fun feature cards */
.sg-banner {
  margin: .35rem 0 .85rem;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid rgba(var(--acc-rgb), .26);
  background: rgba(8, 12, 20, .75);
  box-shadow: 0 12px 32px rgba(0, 0, 0, .35);
}
.sg-banner__img {
  width: 100%;
  max-height: 300px;
  object-fit: cover;
  display: block;
}
.sg-banner__cap {
  padding: .65rem 1rem;
  font-size: .84rem;
  color: var(--site-text-2);
  background: linear-gradient(90deg, rgba(var(--acc-rgb), .12), rgba(255,255,255,.02));
  border-top: 1px solid rgba(255,255,255,.06);
}
.sg-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: .75rem;
  margin: .45rem 0 .85rem;
}
.sg-card {
  padding: .85rem .95rem;
  border-radius: 14px;
  border: 1px solid rgba(255,255,255,.09);
  background: linear-gradient(160deg, rgba(var(--acc-rgb), .09), rgba(15, 19, 30, .72));
  transition: transform .18s ease, border-color .18s ease;
}
.sg-card:hover {
  transform: translateY(-2px);
  border-color: rgba(var(--acc-rgb), .42);
}
.sg-card__top {
  display: flex;
  align-items: center;
  gap: .65rem;
  margin-bottom: .45rem;
}
.sg-card__ico {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.25rem;
  background: rgba(var(--acc-rgb), .16);
  border: 1px solid rgba(var(--acc-rgb), .32);
  flex-shrink: 0;
}
.sg-card__img {
  width: 42px;
  height: 42px;
  object-fit: contain;
  flex-shrink: 0;
  filter: drop-shadow(0 4px 10px rgba(0,0,0,.45));
}
.sg-card__title {
  font-weight: 800;
  font-size: .92rem;
  color: #fff;
  line-height: 1.2;
}
.sg-card__badge {
  display: inline-block;
  margin-top: .18rem;
  font-size: .7rem;
  font-weight: 700;
  padding: .1rem .45rem;
  border-radius: 999px;
  background: rgba(var(--acc-rgb), .2);
  color: var(--acc-pale);
}
.sg-card__text {
  margin: 0;
  font-size: .82rem;
  line-height: 1.45;
  color: var(--site-text-2);
}

/* Empty */
.sg-empty { text-align: center; padding: 3.5rem 1.5rem; display: flex; flex-direction: column; align-items: center; }
.sg-empty__icon {
  width: 3.8rem;
  height: 3.8rem;
  border-radius: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--acc-rgb), 0.14);
  border: 1px solid rgba(var(--acc-rgb), 0.36);
  color: var(--acc-pale);
  margin-bottom: 1.1rem;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
}
.sg-empty__title { font-family: var(--font-display); font-size: 1.3rem; font-weight: 800; color: #fff; margin: 0 0 .45rem; }
.sg-empty__text { color: var(--site-text-muted); font-size: .9rem; margin: 0; max-width: 44ch; line-height: 1.55; }
.sg-empty__actions { margin-top: 1.45rem; display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6rem; }
.sg-empty__btn {
  display: inline-flex; align-items: center; gap: 0.35rem;
  padding: 0.62rem 1.15rem; border-radius: 12px;
  border: 1px solid rgba(var(--acc-rgb), 0.45);
  background: linear-gradient(135deg, var(--acc), var(--acc-deep));
  color: var(--acc-contrast); font-size: 0.85rem; font-weight: 700;
  cursor: pointer; text-decoration: none;
  transition: filter 0.16s ease, transform 0.12s ease;
}
.sg-empty__btn:hover { filter: brightness(1.08); transform: translateY(-1px); }
.sg-empty__btn--ghost {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.14);
  color: var(--site-text-2);
}
.sg-empty__btn--ghost:hover { background: rgba(255, 255, 255, 0.1); color: #fff; }
</style>
