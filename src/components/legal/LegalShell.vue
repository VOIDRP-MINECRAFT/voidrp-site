<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { usePageAccent } from '../../composables/usePageAccent'

// Shared frame for the legal documents (offer, paid terms, privacy policy):
// hero card with 3-doc switcher, reading progress bar, sticky TOC, mobile drawer, and typography.
const props = defineProps({
  kicker: { type: String, required: true },
  title: { type: String, required: true },
  lead: { type: String, default: '' },
  updatedAt: { type: String, required: true },
  effectiveFrom: { type: String, default: '' },
  email: { type: String, required: true },
  toc: { type: Array, required: true },
  otherDoc: { type: Object, required: true },
})

const route = useRoute()
const { accentVars } = usePageAccent()

const legalTabs = [
  { to: '/offer', label: 'Договор оферты' },
  { to: '/paid-terms', label: 'Условия платных услуг' },
  { to: '/privacy', label: 'Политика конфиденциальности' },
]

const active = ref(props.toc[0]?.id || '')
const readProgress = ref(0)

const numbered = computed(() => {
  let n = 0
  return props.toc.map((item) => ({ ...item, num: item.num ?? String(++n) }))
})

let observer = null

function updateProgress() {
  const doc = document.documentElement
  const max = Math.max(1, doc.scrollHeight - window.innerHeight)
  readProgress.value = Math.min(100, Math.max(0, Math.round((window.scrollY / max) * 100)))
}

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible[0]) active.value = visible[0].target.id
    },
    { rootMargin: '-18% 0px -70% 0px' },
  )
  for (const item of props.toc) {
    const el = document.getElementById(item.id)
    if (el) observer.observe(el)
  }
  window.addEventListener('scroll', updateProgress, { passive: true })
  updateProgress()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('scroll', updateProgress)
})

function print() {
  window.print()
}
</script>

<template>
  <div id="top" class="lg-page" :style="accentVars">
    <div class="lg-progress" aria-hidden="true">
      <div class="lg-progress__bar" :style="{ width: `${readProgress}%` }"></div>
    </div>

    <div class="container-shell lg">
      <nav class="lg-switcher" aria-label="Юридические документы">
        <RouterLink
          v-for="tab in legalTabs"
          :key="tab.to"
          :to="tab.to"
          class="lg-switch"
          :class="{ 'is-active': route.path === tab.to }"
        >
          {{ tab.label }}
        </RouterLink>
      </nav>

      <header class="lg-head">
        <div class="lg-head__top">
          <span class="lg-kicker">{{ kicker }}</span>
          <button type="button" class="lg-btn lg-btn--ghost lg-btn--print" @click="print">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" d="M5 2.75C5 1.784 5.784 1 6.75 1h6.5c.966 0 1.75.784 1.75 1.75v3.552c.377.046.752.097 1.126.153A2.212 2.212 0 0118 8.653v4.097A2.25 2.25 0 0115.75 15h-.241l.305 1.984A1.75 1.75 0 0114.084 19H5.915a1.75 1.75 0 01-1.73-2.016L4.492 15H4.25A2.25 2.25 0 012 12.75V8.653c0-1.082.775-2.034 1.874-2.198.374-.056.75-.107 1.127-.153L5 2.75zm8.5 3.397a41.533 41.533 0 00-7 0V2.75a.25.25 0 01.25-.25h6.5a.25.25 0 01.25.25v3.397zM6.608 12.5a.25.25 0 00-.247.212l-.693 4.5a.25.25 0 00.247.288h8.17a.25.25 0 00.246-.288l-.692-4.5a.25.25 0 00-.247-.212H6.608z" clip-rule="evenodd"/></svg>
            Распечатать
          </button>
        </div>

        <h1 class="lg-title">{{ title }}</h1>
        <p v-if="lead" class="lg-lead">{{ lead }}</p>

        <dl class="lg-meta">
          <div class="lg-meta__pill">
            <dt>Редакция от</dt>
            <dd>{{ updatedAt }}</dd>
          </div>
          <div v-if="effectiveFrom" class="lg-meta__pill">
            <dt>Действует с</dt>
            <dd>{{ effectiveFrom }}</dd>
          </div>
          <div class="lg-meta__pill">
            <dt>Связь и претензии</dt>
            <dd><a :href="`mailto:${email}`">{{ email }}</a></dd>
          </div>
        </dl>
      </header>

      <details class="lg-toc-mobile">
        <summary>Содержание документа ({{ numbered.length }})</summary>
        <ol>
          <li v-for="item in numbered" :key="item.id">
            <a :href="`#${item.id}`">{{ item.num ? `${item.num}. ` : '' }}{{ item.label }}</a>
          </li>
        </ol>
      </details>

      <div class="lg-layout">
        <aside class="lg-toc-wrap">
          <nav class="lg-toc" aria-label="Содержание">
            <p class="lg-toc__title">Содержание</p>
            <ol>
              <li v-for="item in numbered" :key="item.id">
                <a :href="`#${item.id}`" :class="{ on: active === item.id }" :aria-current="active === item.id ? 'true' : undefined">
                  <span class="lg-toc__num">{{ item.num || '★' }}</span>
                  <span>{{ item.label }}</span>
                </a>
              </li>
            </ol>
            <a href="#top" class="lg-toc__top">↑ Наверх</a>
          </nav>
        </aside>

        <article class="lg-doc">
          <slot />
          <footer class="lg-foot">
            <RouterLink to="/" class="lg-btn lg-btn--ghost">← На главную</RouterLink>
            <div class="lg-foot__links">
              <RouterLink
                v-for="tab in legalTabs.filter((x) => x.to !== route.path)"
                :key="tab.to"
                :to="tab.to"
                class="lg-btn"
              >
                {{ tab.label }} →
              </RouterLink>
            </div>
          </footer>
        </article>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lg-page {
  --lg-surface: #0c0d13;
  --lg-surface-2: rgba(255, 255, 255, 0.03);
  --lg-line: rgba(255, 255, 255, 0.08);
  --lg-line-2: rgba(255, 255, 255, 0.14);
  --lg-text: #f3f4f8;
  --lg-body: #d3d6e4;
  --lg-muted: #8e94aa;
  padding-block: 24px 80px;
}

.lg-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  z-index: 50;
  pointer-events: none;
  background: transparent;
}
.lg-progress__bar {
  height: 100%;
  background: linear-gradient(90deg, var(--acc, #8b5cf6), var(--acc-pale, #c4b5fd));
  transition: width 0.12s ease-out;
}

.lg { max-width: 1140px; color: var(--lg-text); }

/* 3-document switcher */
.lg-switcher {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px;
  margin-bottom: 18px;
  border-radius: 14px;
  border: 1px solid var(--lg-line);
  background: var(--lg-surface);
}
.lg-switch {
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--lg-muted);
  text-decoration: none;
  transition: color 0.15s, background-color 0.15s;
}
.lg-switch:hover { color: var(--lg-text); background: rgba(255, 255, 255, 0.05); }
.lg-switch.is-active {
  color: var(--acc-contrast, #fff);
  background: linear-gradient(135deg, var(--acc, #8b5cf6), var(--acc-deep, #6d28d9));
  box-shadow: 0 6px 18px -8px rgba(var(--acc-rgb, 139, 92, 246), 0.8);
}

/* Hero card */
.lg-head {
  position: relative;
  padding: 26px 28px;
  margin-bottom: 26px;
  border-radius: 22px;
  border: 1px solid var(--lg-line);
  background:
    radial-gradient(60% 120% at 100% 0%, rgba(var(--acc-rgb, 139, 92, 246), 0.16), transparent 65%),
    var(--lg-surface);
}
.lg-head__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.lg-kicker {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--acc-pale, #c4b5fd);
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.15);
  border: 1px solid rgba(var(--acc-rgb, 139, 92, 246), 0.35);
}
.lg-title {
  margin: 12px 0 0;
  max-width: 28ch;
  font-family: var(--font-display);
  font-size: clamp(1.7rem, 1.2rem + 1.6vw, 2.45rem);
  font-weight: 900;
  line-height: 1.12;
  letter-spacing: -0.025em;
  color: #fff;
}
.lg-lead {
  margin: 12px 0 0;
  max-width: 70ch;
  font-size: 1rem;
  line-height: 1.65;
  color: #b4b9ce;
}
.lg-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 20px 0 0;
}
.lg-meta__pill {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 14px;
  border-radius: 12px;
  border: 1px solid var(--lg-line);
  background: rgba(255, 255, 255, 0.025);
}
.lg-meta dt { font-size: 0.75rem; font-weight: 600; color: var(--lg-muted); }
.lg-meta dd { margin: 0; font-size: 0.92rem; font-weight: 700; color: var(--lg-text); }
.lg-meta dd a {
  color: var(--acc-pale, #c4b5fd);
  text-decoration: underline;
  text-decoration-color: rgba(var(--acc-rgb, 139, 92, 246), 0.5);
  text-underline-offset: 3px;
}

.lg-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  padding: 0 14px;
  border-radius: 11px;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--lg-text);
  text-decoration: none;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--lg-line-2);
  cursor: pointer;
  transition: background-color 0.15s, border-color 0.15s;
}
.lg-btn svg { width: 15px; height: 15px; fill: currentColor; opacity: 0.85; }
.lg-btn:hover { background: rgba(255, 255, 255, 0.11); border-color: rgba(255, 255, 255, 0.22); }
.lg-btn--ghost { background: transparent; }
.lg-btn:focus-visible, .lg-toc a:focus-visible, .lg-toc-mobile summary:focus-visible, .lg-switch:focus-visible {
  outline: 2px solid var(--acc-pale, #c4b5fd);
  outline-offset: 2px;
}

.lg-layout {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 32px;
  align-items: start;
}
.lg-toc-wrap {
  position: sticky;
  top: 92px;
}
.lg-toc {
  max-height: calc(100vh - 116px);
  overflow-y: auto;
  padding: 16px 14px;
  border-radius: 18px;
  border: 1px solid var(--lg-line);
  background: var(--lg-surface);
}
.lg-toc__title {
  margin: 0 0 10px;
  padding-inline: 8px;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--lg-muted);
}
.lg-toc ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.lg-toc a {
  display: flex;
  gap: 9px;
  align-items: baseline;
  padding: 7px 10px;
  border-radius: 9px;
  border-left: 2px solid transparent;
  font-size: 0.85rem;
  line-height: 1.35;
  color: var(--lg-muted);
  text-decoration: none;
  transition: color 0.15s, background-color 0.15s, border-color 0.15s;
}
.lg-toc a:hover { color: var(--lg-text); background: rgba(255, 255, 255, 0.04); }
.lg-toc a.on {
  color: #fff;
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.14);
  border-left-color: var(--acc, #8b5cf6);
}
.lg-toc__num {
  min-width: 18px;
  font-size: 0.76rem;
  font-weight: 800;
  color: #6b718a;
  font-variant-numeric: tabular-nums;
}
.lg-toc a.on .lg-toc__num { color: var(--acc-pale, #c4b5fd); }
.lg-toc__top {
  margin-top: 12px;
  padding-top: 10px !important;
  border-top: 1px solid var(--lg-line);
  border-left: 0 !important;
  border-radius: 0 !important;
  font-weight: 700;
  color: var(--acc-pale, #c4b5fd) !important;
}

.lg-toc-mobile {
  display: none;
  margin-bottom: 20px;
  border-radius: 16px;
  border: 1px solid var(--lg-line);
  background: var(--lg-surface);
}
.lg-toc-mobile summary { padding: 14px 16px; font-weight: 800; cursor: pointer; }
.lg-toc-mobile ol { list-style: none; margin: 0; padding: 0 10px 12px; }
.lg-toc-mobile a { display: block; padding: 8px 10px; border-radius: 8px; font-size: 0.9rem; color: var(--lg-body); text-decoration: none; }
.lg-toc-mobile a:hover { background: rgba(255, 255, 255, 0.05); }

.lg-doc {
  min-width: 0;
  padding: 28px 32px;
  border-radius: 22px;
  border: 1px solid var(--lg-line);
  background: var(--lg-surface);
}
.lg-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 32px;
  padding-top: 22px;
  border-top: 1px solid var(--lg-line);
}
.lg-foot__links { display: flex; flex-wrap: wrap; gap: 8px; }

/* Document typography for the slotted sections */
.lg-doc :slotted(section) { scroll-margin-top: 96px; padding: 26px 0; border-top: 1px solid var(--lg-line); }
.lg-doc :slotted(section:first-child) { border-top: 0; padding-top: 0; }
.lg-doc :slotted(h2) {
  margin: 0 0 14px;
  font-size: 1.28rem;
  font-weight: 850;
  letter-spacing: -0.015em;
  color: #fff;
}
.lg-doc :slotted(p) { margin: 0 0 12px; font-size: 0.98rem; line-height: 1.75; color: var(--lg-body); }
.lg-doc :slotted(p:last-child) { margin-bottom: 0; }
.lg-doc :slotted(ul) { margin: 6px 0 14px; padding-left: 1.35rem; list-style: disc; }
.lg-doc :slotted(li) { margin: 7px 0; padding-left: 4px; font-size: 0.97rem; line-height: 1.68; color: var(--lg-body); }
.lg-doc :slotted(li::marker) { color: var(--acc, #8b5cf6); }
.lg-doc :slotted(a) {
  color: var(--acc-pale, #c4b5fd);
  text-decoration: underline;
  text-decoration-color: rgba(var(--acc-rgb, 139, 92, 246), 0.45);
  text-underline-offset: 3px;
}
.lg-doc :slotted(a:hover) { color: #fff; }
.lg-doc :slotted(strong) { color: #fff; font-weight: 700; }
.lg-doc :slotted(code) {
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 0.88em;
  color: var(--acc-pale, #c4b5fd);
  background: rgba(var(--acc-rgb, 139, 92, 246), 0.14);
  border: 1px solid rgba(var(--acc-rgb, 139, 92, 246), 0.25);
}
.lg-doc :slotted(section.lg-summary) {
  margin-bottom: 8px;
  padding: 20px 22px !important;
  border-radius: 16px;
  border: 1px solid rgba(var(--acc-rgb, 139, 92, 246), 0.35);
  background: linear-gradient(135deg, rgba(var(--acc-rgb, 139, 92, 246), 0.11), rgba(255, 255, 255, 0.02));
}
.lg-doc :slotted(.lg-summary h2) { font-size: 1.12rem; margin-bottom: 10px; color: #fff; }
.lg-doc :slotted(.lg-note) { margin-top: 12px; font-size: 0.88rem; color: var(--lg-muted); }

@media (max-width: 1000px) {
  .lg-layout { grid-template-columns: minmax(0, 1fr); }
  .lg-toc-wrap { display: none; }
  .lg-toc-mobile { display: block; }
  .lg-head { padding: 20px; }
  .lg-doc { padding: 22px 18px; }
}
@media (max-width: 640px) {
  .lg-page { padding-block: 16px 64px; }
  .lg-switcher { width: 100%; }
  .lg-switch { flex: 1 1 auto; justify-content: center; }
  .lg-meta__pill { flex: 1 1 140px; }
}
@media print {
  .lg-progress, .lg-switcher, .lg-toc-wrap, .lg-toc-mobile, .lg-btn--print, .lg-foot { display: none !important; }
  .lg-layout { grid-template-columns: 1fr; }
  .lg-head, .lg-doc { border: 0 !important; background: none !important; padding: 0 !important; }
  .lg, .lg-title, .lg-doc :slotted(h2), .lg-doc :slotted(p), .lg-doc :slotted(li), .lg-lead, .lg-meta dd { color: #000 !important; }
}
</style>
