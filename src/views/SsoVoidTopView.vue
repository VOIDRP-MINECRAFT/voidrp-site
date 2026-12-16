<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authState, bootstrapAuth, getIsAuthenticated } from '../stores/authStore'
import { issueVoidTopSsoTicket } from '../services/authApi'

const route = useRoute()
const router = useRouter()
const error = ref('')

function safeReturnTo(raw) {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/sso-')) return s
  return '/cabinet'
}

async function runBridge() {
  error.value = ''
  const returnTo = safeReturnTo(route.query.return_to)

  await bootstrapAuth()
  if (!getIsAuthenticated()) {
    await router.replace({
      path: '/login',
      query: { redirect: route.fullPath, from: 'voidtop' },
    })
    return
  }

  try {
    const res = await issueVoidTopSsoTicket(authState.accessToken)
    const ticket = res?.ticket
    if (!ticket) throw new Error('Не удалось получить SSO-тикет')
    window.location.href = `https://monitoring.void-rp.ru/sso-callback?ticket=${encodeURIComponent(ticket)}&return_to=${encodeURIComponent(returnTo)}`
  } catch (err) {
    error.value = err?.message || 'Не удалось выполнить переход в VoidTop'
  }
}

onMounted(runBridge)
</script>

<template>
  <section class="py-16">
    <div class="container-shell max-w-md">
      <div class="surface-card p-8 text-center">
        <div class="mb-4 flex items-center justify-center gap-3.5" aria-hidden="true">
          <img src="/logo.jpg" alt="" class="h-11 w-11 rounded-xl border border-amber-400/35 object-cover" />
          <span class="text-lg font-extrabold text-violet-400">→</span>
          <img src="/voidtop-logo.png" alt="" class="h-11 w-11 object-contain drop-shadow-[0_0_12px_rgba(168,85,247,0.5)]" />
        </div>
        <div class="section-kicker">VoidRP ID → VoidTop</div>
        <template v-if="!error">
          <h1 class="mt-3 text-xl font-black text-white">Переходим на VoidTop...</h1>
          <p class="mt-2 text-sm text-slate-400">
            Подписываем безопасный одноразовый билет для входа в ваш кабинет мониторинга.
          </p>
          <div class="mt-6 flex justify-center">
            <span class="spinner" />
          </div>
        </template>
        <template v-else>
          <h1 class="mt-3 text-xl font-black text-white">Не удалось войти</h1>
          <p class="mt-2 text-sm text-rose-300">{{ error }}</p>
          <div class="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" class="btn btn-primary" @click="runBridge">Повторить</button>
            <a href="https://monitoring.void-rp.ru/" class="btn btn-secondary">На VoidTop</a>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
