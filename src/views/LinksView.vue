<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { siteConfig } from '../config.site'
import { activeServer, fetchServers, serverState } from '../stores/serverStore'

const { t } = useI18n()

const serversWithMap = computed(() =>
  (serverState.list || []).filter((s) => Boolean(s?.features?.map) && Boolean(s?.map_url)),
)

const selectedMapSlug = ref('')

watch(
  [serversWithMap, activeServer],
  ([list, active]) => {
    if (!list.length) {
      selectedMapSlug.value = ''
      return
    }
    if (selectedMapSlug.value && list.some((s) => s.slug === selectedMapSlug.value)) return
    const activeMatch = active && list.find((s) => s.slug === active.slug)
    selectedMapSlug.value = (activeMatch || list[0]).slug
  },
  { immediate: true },
)

const selectedMapServer = computed(() =>
  serversWithMap.value.find((s) => s.slug === selectedMapSlug.value) || serversWithMap.value[0] || null,
)

onMounted(() => {
  fetchServers().catch(() => {})
})

const links = computed(() => {
  const items = [
    {
      key: 'launcher',
      title: t('links.launcherTitle'),
      description: t('links.launcherDesc'),
      internal: '/download-launcher',
      button: t('links.launcherBtn'),
      tag: t('links.launcherTag'),
    },
  ]

  if (serversWithMap.value.length > 0 && selectedMapServer.value) {
    items.push({
      key: 'map',
      isMap: true,
      title: t('links.mapTitle'),
      description: t('links.mapDesc'),
      url: selectedMapServer.value.map_url,
      button:
        serversWithMap.value.length === 1
          ? `${t('links.mapBtn')} · ${selectedMapServer.value.name}`
          : t('links.mapBtn'),
      tag: t('links.mapTag'),
    })
  }

  items.push(
    {
      key: 'discord',
      title: t('links.discordTitle'),
      description: t('links.discordDesc'),
      url: siteConfig.discordUrl,
      button: t('links.discordBtn'),
      tag: t('links.discordTag'),
    },
    {
      key: 'telegram',
      title: t('links.telegramTitle'),
      description: t('links.telegramDesc'),
      url: siteConfig.telegramUrl,
      button: t('links.telegramBtn'),
      tag: t('links.telegramTag'),
    },
    {
      key: 'site',
      title: t('links.siteTitle'),
      description: t('links.siteDesc'),
      internal: '/',
      button: t('links.siteBtn'),
      tag: t('links.siteTag'),
    },
  )

  return items
})
</script>

<template>
  <section class="py-5 md:py-6">
    <div class="container-shell space-y-4">
      <section class="surface-card p-4 md:p-5">
        <div class="max-w-3xl">
          <div class="section-kicker !mb-2">{{ t('links.kicker') }}</div>
          <h1 class="text-2xl font-black tracking-tight text-slate-50 md:text-3xl">
            {{ t('links.title') }}
          </h1>
          <p class="mt-3 text-sm leading-6 text-slate-400 md:text-[14px]">
            {{ t('links.desc') }}
          </p>
        </div>
      </section>

      <section class="grid gap-3 page-entry md:grid-cols-2 xl:grid-cols-3">
        <article
          v-for="item in links"
          :key="item.key"
          class="surface-card flex flex-col p-4 md:p-5"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="section-kicker !mb-0">{{ item.tag }}</div>
            <div class="footer-chip">{{ t('links.quickLink') }}</div>
          </div>

          <h2 class="mt-3 text-lg font-black tracking-tight text-slate-50 md:text-xl">
            {{ item.title }}
          </h2>
          <p class="mt-2 text-sm leading-6 text-slate-400">
            {{ item.description }}
          </p>

          <div v-if="item.isMap && serversWithMap.length > 1" class="mt-3 flex flex-wrap gap-1.5">
            <button
              v-for="srv in serversWithMap"
              :key="srv.slug"
              type="button"
              class="rounded-lg border px-2.5 py-1 text-xs font-bold transition"
              :class="
                selectedMapSlug === srv.slug
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:text-white'
              "
              @click="selectedMapSlug = srv.slug"
            >
              {{ srv.name }}
            </button>
          </div>

          <div class="mt-auto pt-4">
            <RouterLink
              v-if="item.internal"
              :to="item.internal"
              class="btn btn-primary w-full sm:w-auto"
            >
              {{ item.button }}
            </RouterLink>

            <a
              v-else
              :href="item.url"
              target="_blank"
              rel="noreferrer"
              class="btn btn-primary w-full sm:w-auto"
            >
              {{ item.button }}
            </a>
          </div>
        </article>
      </section>
    </div>
  </section>
</template>
