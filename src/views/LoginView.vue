<script setup>
import {computed, reactive, ref, watch} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { loginWithPassword } from '../stores/authStore'
import { toastError, toastSuccess } from '../services/toast'

const { t } = useI18n()

const route = useRoute()
const router = useRouter()

const form = reactive({
  login: '',
  password: '',
  device_name: 'VoidRP Site',
})

const isSubmitting = ref(false)
const errorMessage = ref('')
const showPassword = ref(false)

const redirectTarget = computed(() =>
  typeof route.query.redirect === 'string' && route.query.redirect.length > 0
    ? route.query.redirect
    : '/profile',
)

async function submit() {
  errorMessage.value = ''
  isSubmitting.value = true

  try {
    await loginWithPassword(form)
    toastSuccess('Вход выполнен. Аккаунт готов к игре.', 'С возвращением')
    await router.push(redirectTarget.value)
  } catch (error) {
    errorMessage.value = error?.message || 'Не удалось войти в аккаунт.'
  } finally {
    isSubmitting.value = false
  }
}
watch(errorMessage, (value) => { if (value) toastError(value) })
</script>

<template>
  <section class="py-10 md:py-16 auth-page">
    <div class="container-shell max-w-6xl">
      <div class="grid gap-6 page-entry lg:grid-cols-[0.92fr_1.08fr]">
        <aside class="gradient-panel auth-portal void-corners order-last p-6 md:p-8 lg:order-first">
          <div class="auth-portal__grid" aria-hidden="true" />
          <div class="auth-portal__head">
            <div class="auth-portal__copy">
              <div class="section-kicker section-kicker--light">{{ t('login.kicker') }}</div>
              <h1 class="auth-portal__title">
                {{ t('login.headline') }}
              </h1>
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
            {{ t('login.subtext') }}
          </p>

          <div class="mt-7 grid gap-3">
            <div class="dark-list-card auth-tip">
              <span class="auth-tip__idx">01</span>
              <div>
                <p class="text-sm font-black text-white">{{ t('login.tip1title') }}</p>
                <p class="mt-1 text-sm leading-6 text-white/74">{{ t('login.tip1desc') }}</p>
              </div>
            </div>
            <div class="dark-list-card auth-tip">
              <span class="auth-tip__idx">02</span>
              <div>
                <p class="text-sm font-black text-white">{{ t('login.tip2title') }}</p>
                <p class="mt-1 text-sm leading-6 text-white/74">{{ t('login.tip2desc') }}</p>
              </div>
            </div>
            <div class="dark-list-card auth-tip">
              <span class="auth-tip__idx">03</span>
              <div>
                <p class="text-sm font-black text-white">{{ t('login.tip3title') }}</p>
                <p class="mt-1 text-sm leading-6 text-white/74">{{ t('login.tip3desc') }}</p>
              </div>
            </div>
          </div>
        </aside>

        <div class="surface-card void-corners auth-card p-6 md:p-8 lg:p-10">
          <div class="section-kicker">{{ t('login.formKicker') }}</div>
          <h2 class="section-title">{{ t('login.formTitle') }}</h2>
          <p class="section-subtitle">{{ t('login.formSubtitle') }}</p>

          <div v-if="route.query.redirect" class="alert alert-info mt-6">
            {{ t('login.redirectHint') }}
          </div>

          <form class="mt-8 grid gap-4" @submit.prevent="submit">
            <label>
              <span class="field-label">{{ t('login.loginLabel') }}</span>
              <input v-model="form.login" class="input" autocomplete="username" required />
            </label>

            <label>
              <span class="field-label">{{ t('login.passwordLabel') }}</span>
              <div class="relative">
                <input
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  class="input"
                  style="padding-right: 2.75rem;"
                  autocomplete="current-password"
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

            
            <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
              <span v-if="isSubmitting" class="spinner"></span>
              <span>{{ isSubmitting ? t('login.submitting') : t('login.submit') }}</span>
            </button>
          </form>

          <div class="mt-6 flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <RouterLink to="/forgot-password" class="text-slate-300 transition hover:text-white">
              {{ t('login.forgotPassword') }}
            </RouterLink>
            <RouterLink to="/register" class="text-slate-300 transition hover:text-white">
              {{ t('login.noAccount') }}
            </RouterLink>
          </div>
        </div>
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
  font-size: clamp(1.7rem, 3vw, 2.45rem);
  font-weight: 800;
  line-height: 1.1;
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


