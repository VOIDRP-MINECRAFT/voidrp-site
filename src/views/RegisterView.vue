<script setup>
import { attribution } from '../services/attribution'
import {computed, onMounted, reactive, ref, watch} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { previewReferralCode } from '../services/referralApi'
import { registerAndOptionallyStay } from '../stores/authStore'
import { toastError, toastInfo } from '../services/toast'

const { t } = useI18n()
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
const showPassword = ref(false)
const showPasswordRepeat = ref(false)
const errorMessage = ref('')
const referralMessage = ref('')
const referralError = ref('')
const referralPreview = ref(null)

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
    await resolveReferralCode(refCode)
  }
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

          <form class="mt-8 grid gap-4 md:grid-cols-2" @submit.prevent="submit">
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

            <div class="md:col-span-2 rounded-[1.5rem] border border-white/10 bg-slate-950/65 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
              <div class="flex flex-col gap-3 md:flex-row md:items-end">
                <label class="flex-1">
                  <span class="field-label">{{ t('register.referralLabel') }}</span>
                  <input
                    v-model="form.referral_code"
                    class="input"
                    :placeholder="t('register.referralPlaceholder')"
                  />
                </label>

                <button
                  type="button"
                  class="btn btn-outline md:min-w-[12.5rem]"
                  :disabled="isCheckingReferral || !form.referral_code.trim()"
                  @click="resolveReferralCode(form.referral_code)"
                >
                  <span v-if="isCheckingReferral" class="spinner"></span>
                  <span>{{ isCheckingReferral ? t('register.checkingReferral') : t('register.checkReferral') }}</span>
                </button>
              </div>

              <p class="helper-text mt-3">
                {{ t('register.referralHelper') }}
              </p>
            </div>

            <div class="md:col-span-2 grid gap-2">
              <label class="flex cursor-pointer items-start gap-3 rounded-[1.1rem] border border-white/10 bg-slate-950/45 px-4 py-3">
                <input v-model="agreedToTerms" type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-violet-500" />
                <span class="text-xs leading-5 text-slate-400">
                  {{ t('register.agreeOfferPre') }}
                  <RouterLink to="/offer" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.offerGen') }}</RouterLink>
                </span>
              </label>
              <label class="flex cursor-pointer items-start gap-3 rounded-[1.1rem] border border-white/10 bg-slate-950/45 px-4 py-3">
                <input v-model="agreedToConsent" type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-violet-500" />
                <span class="text-xs leading-5 text-slate-400">
                  {{ t('register.agreeConsentPre') }}
                  <RouterLink to="/consent" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.consentDoc') }}</RouterLink>
                  {{ t('register.agreeConsentMid') }}
                  <RouterLink to="/privacy" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.privacy') }}</RouterLink>
                </span>
              </label>
              <fieldset class="rounded-[1.1rem] border border-white/10 bg-slate-950/45 px-4 py-3">
                <legend class="px-1 text-xs font-bold text-slate-300">{{ t('register.distributionTitle') }}</legend>
                <p class="text-xs leading-5 text-slate-500">
                  {{ t('register.distributionHint') }}
                  <RouterLink to="/distribution" target="_blank" class="font-bold text-violet-300 transition hover:text-violet-200">{{ t('register.distributionDoc') }}</RouterLink>
                </p>
                <label v-for="key in ['profile', 'map', 'purchases']" :key="key" class="mt-2 flex cursor-pointer items-start gap-3">
                  <input v-model="distribution[key]" type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-violet-500" />
                  <span class="text-xs leading-5 text-slate-400">{{ t(`register.distribution.${key}`) }}</span>
                </label>
              </fieldset>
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
