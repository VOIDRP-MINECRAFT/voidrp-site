<script setup>
import { attribution } from '../services/attribution'
import {computed, onMounted, reactive, ref, watch} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { previewReferralCode } from '../services/referralApi'
import { exchangeVoidTopSsoTicket } from '../services/authApi'
import { registerAndOptionallyStay } from '../stores/authStore'
import { toastError, toastInfo } from '../services/toast'

const { t, locale } = useI18n()
const isEn = computed(() => locale.value === 'en')
const route = useRoute()
const router = useRouter()

const form = reactive({
  site_login: '',
  minecraft_nickname: '',
  email: '',
  password: '',
  password_repeat: '',
  referral_code: '',
})

const isSubmitting = ref(false)
const agreedToTerms = ref(false)
// Consent to personal data processing is a separate checkbox, apart from the offer (152-FZ art. 9).
const agreedToConsent = ref(false)
// Consent to make data public (152-FZ art. 10.1): optional, each category chosen explicitly.
const distribution = reactive({ profile: false, map: false, purchases: false })
const isCheckingReferral = ref(false)
const showReferral = ref(false)
const showDistribution = ref(false)
const showPassword = ref(false)
const showPasswordRepeat = ref(false)
const errorMessage = ref('')
const referralMessage = ref('')
const referralError = ref('')
const referralPreview = ref(null)
const voidTopBanner = ref('')
const voidTopNeedRfEmail = ref(false)
const voidTopLoading = ref(false)

function goVoidTopBridge() {
  window.location.href = 'https://monitoring.void-rp.ru/sso-bridge?target=register'
}

async function applyVoidTopPrefill(data) {
  if (!data) return
  if (data.exists) {
    try {
      sessionStorage.setItem('voidtop_sso_prefill_login', JSON.stringify(data))
    } catch { /* ignore */ }
    await router.replace('/login')
    return
  }

  if (data.username && !form.site_login) form.site_login = data.username
  if ((data.mc_nickname || data.username) && !form.minecraft_nickname) {
    form.minecraft_nickname = data.mc_nickname || data.username
  }
  if (data.email_allowed_rf && data.email) {
    form.email = data.email
    voidTopNeedRfEmail.value = false
    voidTopBanner.value = isEn.value
      ? 'Prefilled from VoidTop! Just set a password and accept the agreements.'
      : 'Данные из VoidTop подставлены! Осталось придумать пароль и отметить согласия.'
  } else {
    voidTopNeedRfEmail.value = true
    voidTopBanner.value = isEn.value
      ? 'Login & nickname prefilled from VoidTop! Enter a Russian email (@mail.ru, @yandex.ru, etc.), password and accept the agreements.'
      : 'Логин и ник подставлены из VoidTop! Укажите российскую почту (@mail.ru, @yandex.ru и др.), пароль и отметьте согласия.'
  }
  toastInfo(voidTopBanner.value, 'VoidTop')
}

const distributionSelectedCount = computed(
  () => Number(distribution.profile) + Number(distribution.map) + Number(distribution.purchases),
)

// Регистрация разрешена только с российских почтовых сервисов.
// Основание: Федеральный закон от 31.07.2023 № 406-ФЗ (изменения в ст. 10
// ФЗ-149 «Об информации, информационных технологиях и о защите информации») —
// с 01.01.2025 регистрация на российских сайтах через иностранную почту запрещена.
const ALLOWED_EMAIL_DOMAINS = [
  // mail.ru group
  'mail.ru', 'bk.ru', 'inbox.ru', 'list.ru', 'internet.ru', 'mail.ua',
  // yandex
  'yandex.ru', 'ya.ru', 'yandex.com', 'yandex.by', 'yandex.kz', 'yandex.ua',
  // rambler group
  'rambler.ru', 'lenta.ru', 'autorambler.ru', 'myrambler.ru', 'ro.ru', 'rambler.ua',
  // прочие российские провайдеры
  'vk.com', 'xmail.ru',
]

function isAllowedEmail(email) {
  const at = (email || '').trim().toLowerCase().lastIndexOf('@')
  if (at < 0) return false
  const domain = email.trim().toLowerCase().slice(at + 1)
  return ALLOWED_EMAIL_DOMAINS.includes(domain)
}

const referralPreviewLabel = computed(() => {
  const payload = referralPreview.value
  if (!payload) return ''

  return (
    payload.display_name ||
    payload.inviter_display_name ||
    payload.minecraft_nickname ||
    payload.site_login ||
    payload.code ||
    ''
  )
})

async function resolveReferralCode(code) {
  const normalized = (code || '').trim()
  referralPreview.value = null
  referralMessage.value = ''
  referralError.value = ''

  if (!normalized) {
    return
  }

  isCheckingReferral.value = true
  try {
    const payload = await previewReferralCode(normalized)
    referralPreview.value = payload
    referralMessage.value = referralPreviewLabel.value
      ? t('register.referralFound', { name: referralPreviewLabel.value })
      : t('register.referralFoundGeneric')
  } catch (error) {
    referralError.value = error.message || t('register.referralError')
  } finally {
    isCheckingReferral.value = false
  }
}

async function submit() {
  errorMessage.value = ''
  if (!agreedToTerms.value || !agreedToConsent.value) return

  if (!isAllowedEmail(form.email)) {
    errorMessage.value = t('register.emailDomainError')
    return
  }

  isSubmitting.value = true

  try {
    await registerAndOptionallyStay({
      site_login: form.site_login,
      minecraft_nickname: form.minecraft_nickname,
      email: form.email,
      password: form.password,
      password_repeat: form.password_repeat,
      referral_code: form.referral_code.trim() || null,
      accept_offer: agreedToTerms.value,
      accept_personal_data: agreedToConsent.value,
      distribution_profile: distribution.profile,
      distribution_map: distribution.map,
      distribution_purchases: distribution.purchases,
      ...attribution(),
    })

    await router.push({
      path: '/download-launcher',
      query: {
        justRegistered: '1',
        email: form.email,
        redirect: typeof route.query.redirect === 'string' ? route.query.redirect : '',
      },
    })
  } catch (error) {
    errorMessage.value = error.message || t('register.createError')
  } finally {
    isSubmitting.value = false
  }
}

watch(
  () => form.referral_code,
  () => {
    referralPreview.value = null
    referralMessage.value = ''
    referralError.value = ''
  },
)

onMounted(async () => {
  const refFromQuery =
    typeof route.query.ref === 'string' && route.query.ref.trim().length > 0
      ? route.query.ref.trim()
      : ''

  let refCode = refFromQuery
  if (!refCode) {
    try { refCode = (localStorage.getItem('voidrp_ref_code') || '').trim() } catch { /* ignore */ }
  }
  if (refCode) {
    form.referral_code = refCode
    showReferral.value = true
    await resolveReferralCode(refCode)
  }

  const ticket = typeof route.query.voidtop_ticket === 'string' ? route.query.voidtop_ticket.trim() : ''
  if (ticket) {
    voidTopLoading.value = true
    const cleanQuery = { ...route.query }
    delete cleanQuery.voidtop_ticket
    router.replace({ query: cleanQuery })
    try {
      const data = await exchangeVoidTopSsoTicket(ticket)
      await applyVoidTopPrefill(data)
    } catch (err) {
      errorMessage.value = err?.message || 'Не удалось получить данные из VoidTop.'
    } finally {
      voidTopLoading.value = false
    }
    return
  }

  try {
    const raw = sessionStorage.getItem('voidtop_sso_prefill')
    if (raw) {
      sessionStorage.removeItem('voidtop_sso_prefill')
      await applyVoidTopPrefill(JSON.parse(raw))
    }
  } catch { /* ignore */ }
})
watch(errorMessage, (value) => { if (value) toastError(value) })
watch(referralError, (value) => { if (value) toastError(value, t('register.referralTitle')) })
watch(referralMessage, (value) => { if (value) toastInfo(value, t('register.referralTitle')) })
</script>

<template>
  <section class="py-12 md:py-20 auth-page">
    <div class="container-shell max-w-6xl">
      <div class="grid gap-6 page-entry lg:grid-cols-[1.08fr_0.92fr]">
        <div class="surface-card void-corners auth-card p-6 md:p-8 lg:p-10">
          <div class="section-kicker">{{ t('register.kicker') }}</div>
          <h1 class="section-title">{{ t('register.title') }}</h1>
          <p class="section-subtitle max-w-3xl">
            {{ t('register.subtitle') }}
          </p>

          <div v-if="voidTopBanner" class="vt-sso-banner mt-4" :class="{ 'is-warn': voidTopNeedRfEmail }">
            <span class="vt-sso-banner__badge"><img src="/voidtop-logo.png" alt="" width="28" height="28" /></span>
            <span>{{ voidTopBanner }}</span>
          </div>
          <button
            v-else
            type="button"
            class="vt-sso-strip mt-4"
            :disabled="voidTopLoading"
            @click="goVoidTopBridge"
          >
            <span class="vt-sso-strip__badge"><img src="/voidtop-logo.png" alt="" width="28" height="28" /></span>
            <span class="vt-sso-strip__txt">
              <strong>{{ isEn ? 'Have a VoidTop account?' : 'Есть аккаунт на VoidTop?' }}</strong>
              <span>{{ isEn ? 'Prefill login & nickname' : 'Подставить логин и ник — останется пароль и согласия' }}</span>
            </span>
            <span class="vt-sso-strip__arr">→</span>
          </button>

          <form class="mt-5 grid gap-4 md:grid-cols-2" @submit.prevent="submit">
            <label>
              <span class="field-label">{{ t('register.loginLabel') }}</span>
              <input v-model="form.site_login" class="input" required />
            </label>

            <label>
              <span class="field-label">{{ t('register.nicknameLabel') }}</span>
              <input v-model="form.minecraft_nickname" class="input" required />
            </label>

            <label class="md:col-span-2">
              <span class="field-label">{{ t('register.emailLabel') }}</span>
              <input v-model="form.email" type="email" class="input" required />
              <p class="helper-text mt-2">{{ t('register.emailDomainNotice') }}</p>
            </label>

            <label>
              <span class="field-label">{{ t('register.passwordLabel') }}</span>
              <div class="relative">
                <input
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  class="input"
                  style="padding-right: 2.75rem;"
                  required
                />
                <button
                  type="button"
                  @click="showPassword = !showPassword"
                  style="position: absolute; right: 0.75rem; top: 50%; transform: translateY(-50%); background: transparent; border: none; cursor: pointer; padding: 0; color: rgb(100 116 139);"
                  @mouseenter="$event.currentTarget.style.color = 'rgb(203 213 225)'"
                  @mouseleave="$event.currentTarget.style.color = 'rgb(100 116 139)'"
                >
                  <svg v-if="!showPassword" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  <svg v-else xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                </button>
              </div>
            </label>

            <label>
              <span class="field-label">{{ t('register.passwordRepeatLabel') }}</span>
              <div class="relative">
                <input
                  v-model="form.password_repeat"
                  :type="showPasswordRepeat ? 'text' : 'password'"
                  class="input"
                  style="padding-right: 2.75rem;"
                  required
                />
                <button
                  type="button"
                  @click="showPasswordRepeat = !showPasswordRepeat"
                  style="position: absolute; right: 0.75rem; top: 50%; transform: translateY(-50%); background: transparent; border: none; cursor: pointer; padding: 0; color: rgb(100 116 139);"
                  @mouseenter="$event.currentTarget.style.color = 'rgb(203 213 225)'"
                  @mouseleave="$event.currentTarget.style.color = 'rgb(100 116 139)'"
                >
                  <svg v-if="!showPasswordRepeat" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  <svg v-else xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                </button>
              </div>
            </label>

            <!-- Collapsible Referral Code -->
            <div class="md:col-span-2 reg-fold">
              <button
                type="button"
                class="reg-fold__head"
                :aria-expanded="showReferral"
                @click="showReferral = !showReferral"
              >
                <span class="reg-fold__title">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
                  <span>{{ t('register.referralLabel') }}</span>
                  <span v-if="referralPreviewLabel" class="reg-fold__badge reg-fold__badge--ok">✓ {{ referralPreviewLabel }}</span>
                  <span v-else-if="form.referral_code.trim()" class="reg-fold__badge">{{ form.referral_code.trim() }}</span>
                  <span v-else class="reg-fold__opt">{{ isEn ? 'optional' : 'необязательно' }}</span>
                </span>
                <svg class="reg-fold__chev" :class="{ 'is-open': showReferral }" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
              </button>

              <div v-if="showReferral" class="reg-fold__body">
                <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <input
                    v-model="form.referral_code"
                    class="input flex-1"
                    :placeholder="t('register.referralPlaceholder')"
                  />
                  <button
                    type="button"
                    class="btn btn-outline sm:min-w-[10.5rem]"
                    :disabled="isCheckingReferral || !form.referral_code.trim()"
                    @click="resolveReferralCode(form.referral_code)"
                  >
                    <span v-if="isCheckingReferral" class="spinner"></span>
                    <span>{{ isCheckingReferral ? t('register.checkingReferral') : t('register.checkReferral') }}</span>
                  </button>
                </div>
                <p class="helper-text mt-2">{{ t('register.referralHelper') }}</p>
              </div>
            </div>

            <!-- Compact Legal Consents + Collapsible Optional Publicity -->
            <div class="md:col-span-2 reg-legal">
              <label class="reg-chk">
                <input v-model="agreedToTerms" type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-violet-500" />
                <span class="text-xs leading-5 text-slate-300">
                  {{ t('register.agreeOfferPre') }}
                  <RouterLink to="/offer" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.offerGen') }}</RouterLink>
                </span>
              </label>

              <label class="reg-chk reg-chk--sep">
                <input v-model="agreedToConsent" type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-violet-500" />
                <span class="text-xs leading-5 text-slate-300">
                  {{ t('register.agreeConsentPre') }}
                  <RouterLink to="/consent" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.consentDoc') }}</RouterLink>
                  {{ t('register.agreeConsentMid') }}
                  <RouterLink to="/privacy" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.privacy') }}</RouterLink>
                </span>
              </label>

              <div class="reg-pub">
                <button
                  type="button"
                  class="reg-fold__head reg-fold__head--inner"
                  :aria-expanded="showDistribution"
                  @click="showDistribution = !showDistribution"
                >
                  <span class="reg-fold__title">
                    <span>{{ t('register.distributionTitle') }}</span>
                    <span class="reg-fold__badge" :class="{ 'reg-fold__badge--ok': distributionSelectedCount > 0 }">
                      {{ distributionSelectedCount }}/3
                    </span>
                  </span>
                  <svg class="reg-fold__chev" :class="{ 'is-open': showDistribution }" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                </button>

                <div v-if="showDistribution" class="reg-pub__body">
                  <p class="text-xs leading-5 text-slate-500">
                    {{ t('register.distributionHint') }}
                    <RouterLink to="/distribution" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.distributionDoc') }}</RouterLink>
                  </p>
                  <label v-for="key in ['profile', 'map', 'purchases']" :key="key" class="mt-2 flex cursor-pointer items-start gap-2.5">
                    <input v-model="distribution[key]" type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-violet-500" />
                    <span class="text-xs leading-5 text-slate-400">{{ t(`register.distribution.${key}`) }}</span>
                  </label>
                </div>
              </div>
            </div>

            <div class="md:col-span-2 flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <button type="submit" class="btn btn-primary" :disabled="isSubmitting || !agreedToTerms || !agreedToConsent">
                <span v-if="isSubmitting" class="spinner"></span>
                <span>{{ isSubmitting ? t('register.submitting') : t('register.submit') }}</span>
              </button>
              <RouterLink to="/login" class="text-sm font-semibold text-violet-300 transition hover:text-violet-200">
                {{ t('register.alreadyRegistered') }}
              </RouterLink>
            </div>
          </form>
        </div>

        <aside class="gradient-panel auth-portal void-corners p-6 md:p-8">
          <div class="auth-portal__grid" aria-hidden="true" />
          <div class="auth-portal__head">
            <div class="auth-portal__copy">
              <div class="section-kicker section-kicker--light">{{ t('register.asideKicker') }}</div>
              <h2 class="auth-portal__title">{{ t('register.asideTitle') }}</h2>
            </div>
            <img
              src="/worlds/voxel-portal.webp"
              alt=""
              class="auth-portal__golem"
              width="104"
              height="104"
              loading="eager"
              aria-hidden="true"
            />
          </div>
          <p class="mt-4 text-sm md:text-base leading-7 text-white/78">
            {{ t('register.asideDesc') }}
          </p>

          <div class="mt-7 grid gap-3">
            <div class="dark-list-card auth-tip">
              <span class="auth-tip__idx">01</span>
              <div>
                <p class="text-sm font-black text-white">{{ t('register.benefit1title') }}</p>
                <p class="mt-1 text-sm leading-6 text-white/74">
                  {{ t('register.benefit1desc') }}
                </p>
              </div>
            </div>
            <div class="dark-list-card auth-tip">
              <span class="auth-tip__idx">02</span>
              <div>
                <p class="text-sm font-black text-white">{{ t('register.benefit2title') }}</p>
                <p class="mt-1 text-sm leading-6 text-white/74">
                  {{ t('register.benefit2desc') }}
                </p>
              </div>
            </div>
            <div class="dark-list-card auth-tip">
              <span class="auth-tip__idx">03</span>
              <div>
                <p class="text-sm font-black text-white">{{ t('register.benefit3title') }}</p>
                <p class="mt-1 text-sm leading-6 text-white/74">
                  {{ t('register.benefit3desc') }}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  </section>
</template>

<style scoped>
.auth-portal {
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(ellipse 90% 60% at 88% 8%, rgba(167, 139, 250, 0.24), transparent 62%),
    radial-gradient(ellipse 70% 55% at 10% 95%, rgba(56, 189, 248, 0.14), transparent 60%),
    linear-gradient(160deg, rgba(22, 16, 44, 0.94), rgba(10, 11, 18, 0.96));
  border: 1px solid rgba(167, 139, 250, 0.26);
}
.auth-portal__grid {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.22;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px);
  background-size: 28px 28px;
  mask-image: radial-gradient(ellipse 85% 75% at 70% 20%, #000, transparent 80%);
}
.auth-portal__head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.9rem;
}
.auth-portal__copy {
  min-width: 0;
  flex: 1;
}
.auth-portal__title {
  font-family: var(--font-display);
  font-size: clamp(1.6rem, 2.8vw, 2.25rem);
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.025em;
  color: #fff;
  margin: 0.35rem 0 0;
}
.auth-portal__golem {
  width: 96px;
  height: 96px;
  object-fit: contain;
  flex-shrink: 0;
  filter: drop-shadow(0 12px 24px rgba(139, 92, 246, 0.45));
  animation: authGolemFloat 5.2s ease-in-out infinite;
}
@keyframes authGolemFloat {
  0%, 100% { transform: translateY(0) rotate(-1deg); }
  50% { transform: translateY(-7px) rotate(1.5deg); }
}
.auth-tip {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  gap: 0.8rem;
  border-color: rgba(167, 139, 250, 0.16);
  transition: border-color 0.2s ease, transform 0.2s ease;
}
.auth-tip:hover {
  border-color: rgba(167, 139, 250, 0.38);
  transform: translateY(-1px);
}
.auth-tip__idx {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 800;
  color: #c4b5fd;
  background: rgba(139, 92, 246, 0.16);
  border: 1px solid rgba(167, 139, 250, 0.32);
}
.auth-card {
  position: relative;
  border-color: rgba(167, 139, 250, 0.18);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.reg-fold,
.reg-legal {
  border-radius: 1rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(6, 9, 18, 0.55);
  overflow: hidden;
}
.reg-fold__head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  padding: 0.7rem 0.95rem;
  background: transparent;
  border: none;
  color: #cbd5e1;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}
.reg-fold__head:hover {
  background: rgba(255, 255, 255, 0.035);
  color: #fff;
}
.reg-fold__head--inner {
  padding: 0.62rem 0.95rem;
  font-size: 0.76rem;
  color: #94a3b8;
}
.reg-fold__title {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  text-align: left;
}
.reg-fold__opt {
  font-size: 0.7rem;
  font-weight: 500;
  color: #64748b;
}
.reg-fold__badge {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.07);
  color: #94a3b8;
}
.reg-fold__badge--ok {
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
}
.reg-fold__chev {
  flex-shrink: 0;
  color: #64748b;
  transition: transform 0.18s ease;
}
.reg-fold__chev.is-open {
  transform: rotate(180deg);
  color: #c4b5fd;
}
.reg-fold__body {
  padding: 0.1rem 0.95rem 0.9rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  padding-top: 0.75rem;
}
.reg-chk {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.65rem 0.95rem;
  cursor: pointer;
}
.reg-chk--sep,
.reg-pub {
  border-top: 1px solid rgba(255, 255, 255, 0.07);
}
.reg-pub__body {
  padding: 0 0.95rem 0.8rem;
}
.vt-sso-strip {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.58rem 0.82rem;
  border-radius: 12px;
  border: 1px solid rgba(139, 92, 246, 0.28);
  background: rgba(139, 92, 246, 0.08);
  color: #fff;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s, background 0.16s, transform 0.16s;
}
.vt-sso-strip:hover {
  border-color: rgba(167, 139, 250, 0.58);
  background: rgba(139, 92, 246, 0.14);
  transform: translateY(-1px);
}
.vt-sso-strip__badge,
.vt-sso-banner__badge {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.vt-sso-strip__badge img,
.vt-sso-banner__badge img {
  width: 28px;
  height: 28px;
  object-fit: contain;
  filter: drop-shadow(0 0 10px rgba(168, 85, 247, 0.45));
  transition: transform 0.2s ease, filter 0.2s ease;
}
.vt-sso-strip:hover .vt-sso-strip__badge img {
  transform: scale(1.07);
  filter: drop-shadow(0 0 14px rgba(192, 132, 252, 0.68));
}
.vt-sso-strip__txt {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.2rem 0.55rem;
  flex: 1;
  min-width: 0;
  font-size: 0.82rem;
}
.vt-sso-strip__txt strong {
  font-weight: 800;
  color: #f8fafc;
}
.vt-sso-strip__txt span {
  font-size: 0.76rem;
  color: rgba(203, 213, 225, 0.78);
}
.vt-sso-strip__arr {
  color: #c4b5fd;
  font-weight: 800;
  font-size: 0.9rem;
}
.vt-sso-banner {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.7rem 0.88rem;
  border-radius: 12px;
  border: 1px solid rgba(139, 92, 246, 0.38);
  background: rgba(139, 92, 246, 0.12);
  color: #e9d5ff;
  font-size: 0.82rem;
  line-height: 1.45;
}
.vt-sso-banner.is-warn {
  border-color: rgba(251, 191, 36, 0.42);
  background: rgba(251, 191, 36, 0.1);
  color: #fde68a;
}
@media (max-width: 520px) {
  .auth-portal__golem {
    width: 70px;
    height: 70px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .auth-portal__golem { animation: none; }
}
</style>
