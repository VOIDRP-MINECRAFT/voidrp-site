<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { siteConfig } from '../config.site'
import { setLocale, getLocale } from '../i18n'
import { openCookieSettings } from '../services/cookieConsent'
import { activeServer } from '../stores/serverStore'

const { t } = useI18n()
const currentLang = ref(getLocale())
const ipCopied = ref(false)

function switchLang(lang) {
  setLocale(lang)
  currentLang.value = lang
}

function feat(key) {
  const f = activeServer.value?.features
  return !f || f[key] !== false
}

const serverAddress = computed(() => {
  const s = activeServer.value
  if (!s) return siteConfig.serverIp
  return s.port && s.port !== 25565 ? `${s.host}:${s.port}` : s.host
})

const mapUrl = computed(() => activeServer.value?.map_url || siteConfig.bluemapUrl)

function copyIp() {
  navigator.clipboard?.writeText(serverAddress.value).then(() => {
    ipCopied.value = true
    setTimeout(() => { ipCopied.value = false }, 1800)
  })
}
</script>

<template>
  <footer class="vfoot">
    <div class="vfoot__glow" aria-hidden="true" />
    <div class="container-shell">
      <div class="vfoot__card">
        <div class="vfoot__grid">
          <!-- Brand + IP -->
          <div class="vfoot__brand-col">
            <RouterLink to="/" class="vfoot__brand">
              <img src="/logo.jpg" alt="VoidRP" class="vfoot__logo" />
              <span class="vfoot__brand-title">{{ siteConfig.serverName }}</span>
            </RouterLink>
            <p class="vfoot__desc">{{ t('footer.desc') }}</p>
            <button type="button" class="vfoot__ip" @click="copyIp">
              <span class="vfoot__ip-dot" :class="{ 'is-off': activeServer && !activeServer.status?.online }" />
              <span class="vfoot__ip-val">{{ ipCopied ? t('hero.copied') : serverAddress }}</span>
              <svg v-if="!ipCopied" viewBox="0 0 20 20" fill="currentColor" width="13" height="13" class="vfoot__ip-ic"><path d="M8 3a1 1 0 011-1h2a1 1 0 110 2H9a1 1 0 01-1-1z"/><path d="M6 3a2 2 0 00-2 2v11a2 2 0 002 2h8a2 2 0 002-2V5a2 2 0 00-2-2 3 3 0 01-3 3H9a3 3 0 01-3-3z"/></svg>
              <svg v-else viewBox="0 0 20 20" fill="currentColor" width="13" height="13" class="vfoot__ip-ic is-ok"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>
            </button>
          </div>

          <!-- Platform links -->
          <div class="vfoot__col">
            <div class="vfoot__col-h">{{ t('nav.servers') }}</div>
            <RouterLink to="/servers" class="vfoot__link">{{ t('servers.pageTitle') }}</RouterLink>
            <RouterLink to="/status" class="vfoot__link">{{ currentLang === 'en' ? 'Status' : 'Статус серверов' }}</RouterLink>
            <RouterLink to="/vote" class="vfoot__link">{{ currentLang === 'en' ? 'Vote' : 'Голосование' }}</RouterLink>
            <RouterLink v-if="feat('news')" to="/news" class="vfoot__link">{{ t('nav.news') }}</RouterLink>
            <RouterLink to="/server-guide" class="vfoot__link">{{ t('nav.guide') }}</RouterLink>
            <RouterLink to="/download-launcher" class="vfoot__link">{{ t('footer.launcher') }}</RouterLink>
          </div>

          <!-- World links -->
          <div class="vfoot__col">
            <div class="vfoot__col-h">{{ t('nav.factions') }}</div>
            <RouterLink v-if="feat('nations')" to="/nations" class="vfoot__link">{{ t('nav.nations') }}</RouterLink>
            <RouterLink v-if="feat('alliances')" to="/alliances" class="vfoot__link">{{ t('nav.alliances') }}</RouterLink>
            <RouterLink v-if="feat('economy')" to="/market" class="vfoot__link">{{ t('nav.market') }}</RouterLink>
            <RouterLink v-if="feat('shop')" to="/shop" class="vfoot__link">{{ t('nav.shop') }}</RouterLink>
            <RouterLink to="/partners" class="vfoot__link">{{ t('footer.partners') }}</RouterLink>
          </div>

          <!-- Community links -->
          <div class="vfoot__col">
            <div class="vfoot__col-h">Community</div>
            <a :href="siteConfig.discordUrl" target="_blank" rel="noreferrer" class="vfoot__link">Discord ↗</a>
            <a :href="siteConfig.telegramUrl" target="_blank" rel="noreferrer" class="vfoot__link">Telegram ↗</a>
            <a href="https://monitoring.void-rp.ru" target="_blank" rel="noopener" class="vfoot__link">{{ currentLang === 'en' ? 'VoidTop Monitoring' : 'Мониторинг VoidTop' }} ↗</a>
            <a v-if="feat('map')" :href="mapUrl" target="_blank" rel="noreferrer" class="vfoot__link">{{ t('footer.map') }} ↗</a>
            <a :href="siteConfig.siteUrl" target="_blank" rel="noreferrer" class="vfoot__link">{{ t('footer.site') }} ↗</a>
          </div>
        </div>
      </div>

      <div class="vfoot__bottom">
        <span class="vfoot__copy">© 2026 VoidRP</span>
        <span class="vfoot__sep">·</span>
        <RouterLink to="/privacy" class="vfoot__legal">{{ t('footer.privacy') }}</RouterLink>
        <span class="vfoot__sep">·</span>
        <RouterLink to="/offer" class="vfoot__legal">{{ t('footer.offer') }}</RouterLink>
        <span class="vfoot__sep">·</span>
        <RouterLink to="/paid-terms" class="vfoot__legal">{{ t('footer.paidTerms') }}</RouterLink>
        <span class="vfoot__sep">·</span>
        <button type="button" class="vfoot__legal vfoot__legal-btn" @click="openCookieSettings">
          {{ t('footer.cookieSettings') }}
        </button>

        <span class="vfoot__grow" />

        <div class="vfoot__lang">
          <button
            type="button"
            class="vfoot__lang-btn"
            :class="{ 'is-active': currentLang === 'ru' }"
            @click="switchLang('ru')"
          >
            <span>🇷🇺</span> RU
          </button>
          <button
            type="button"
            class="vfoot__lang-btn"
            :class="{ 'is-active': currentLang === 'en' }"
            @click="switchLang('en')"
          >
            <span>🇬🇧</span> EN
          </button>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.vfoot {
  position: relative;
  z-index: 2;
  margin-top: 4rem;
  padding-bottom: 2rem;
}

.vfoot__glow {
  height: 1px;
  width: min(92%, 1180px);
  margin: 0 auto 2rem;
  background: linear-gradient(90deg, transparent, rgba(var(--acc-rgb), 0.45), rgba(var(--site-gold-rgb), 0.25), transparent);
}

.vfoot__card {
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background:
    radial-gradient(ellipse 55% 80% at 0% 0%, rgba(var(--acc-rgb), 0.08), transparent 65%),
    rgba(11, 12, 17, 0.88);
  padding: 2rem;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.vfoot__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) repeat(3, minmax(0, 0.72fr));
  gap: 2rem;
}

.vfoot__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
}
.vfoot__logo {
  width: 2.3rem;
  height: 2.3rem;
  border-radius: 11px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.14);
}
.vfoot__brand-title {
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 800;
  color: #fff;
  letter-spacing: -0.02em;
}
.vfoot__desc {
  margin: 0.85rem 0 0;
  max-width: 24rem;
  font-size: 0.88rem;
  line-height: 1.65;
  color: var(--site-text-muted);
}

.vfoot__ip {
  margin-top: 1.15rem;
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.48rem 0.85rem;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.035);
  color: #e4e7f2;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.vfoot__ip:hover {
  border-color: rgba(var(--acc-rgb), 0.45);
  background: rgba(var(--acc-rgb), 0.1);
}
.vfoot__ip-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.75);
}
.vfoot__ip-dot.is-off {
  background: #94a3b8;
  box-shadow: none;
}
.vfoot__ip-ic { opacity: 0.6; }
.vfoot__ip-ic.is-ok { opacity: 1; color: #34d399; }

.vfoot__col {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.vfoot__col-h {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: var(--site-text-dim);
  margin-bottom: 0.25rem;
}
.vfoot__link {
  font-size: 0.88rem;
  font-weight: 500;
  color: var(--site-text-2);
  transition: color 0.15s ease, transform 0.15s ease;
  width: fit-content;
}
.vfoot__link:hover {
  color: #fff;
  transform: translateX(2px);
}

.vfoot__bottom {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.6rem;
  padding: 1rem 0.25rem 0;
  font-size: 0.76rem;
  color: var(--site-text-dim);
}
.vfoot__copy { color: var(--site-text-muted); font-weight: 600; }
.vfoot__sep { opacity: 0.35; }
.vfoot__grow { flex: 1; }

.vfoot__legal {
  color: var(--site-text-dim);
  transition: color 0.15s ease;
}
.vfoot__legal:hover { color: var(--site-text-2); }
.vfoot__legal-btn {
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
}

.vfoot__lang {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.18rem;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
}
.vfoot__lang-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.26rem 0.58rem;
  border-radius: 7px;
  border: 0;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--site-text-dim);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.vfoot__lang-btn:hover { color: var(--site-text-2); }
.vfoot__lang-btn.is-active {
  background: rgba(var(--acc-rgb), 0.2);
  color: var(--acc-pale);
}

@media (max-width: 900px) {
  .vfoot__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .vfoot__brand-col {
    grid-column: 1 / -1;
  }
}

@media (max-width: 560px) {
  .vfoot__card { padding: 1.35rem; }
  .vfoot__grid { grid-template-columns: 1fr; gap: 1.4rem; }
}
</style>
