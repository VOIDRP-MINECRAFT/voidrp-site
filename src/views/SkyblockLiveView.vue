<script setup>
import { computed, onMounted, ref } from 'vue'

const loading = ref(true)
const error = ref('')
const tab = ref('islands')
const query = ref('')
const data = ref({ updated_at: 0, online_players: 0, islands: [], auction: [] })

async function load() {
  loading.value = true
  error.value = ''
  try {
    const res = await fetch(`/data/skyblock-live.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    data.value = await res.json()
  } catch (e) {
    error.value = 'Не удалось загрузить живые данные SkyBlock. Попробуй обновить через минуту.'
  } finally {
    loading.value = false
  }
}

onMounted(load)

const filteredIslands = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = data.value.islands || []
  if (!q) return list
  return list.filter(
    (i) =>
      String(i.name || '').toLowerCase().includes(q) ||
      String(i.owner || '').toLowerCase().includes(q) ||
      (i.members || []).some((m) => String(m).toLowerCase().includes(q)),
  )
})

const filteredAuction = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = data.value.auction || []
  if (!q) return list
  return list.filter(
    (a) =>
      String(a.material || '').toLowerCase().includes(q) ||
      String(a.seller || '').toLowerCase().includes(q),
  )
})

function fmt(n) {
  return new Intl.NumberFormat('ru-RU').format(Number(n || 0))
}

function fmtMaterial(m) {
  return String(m || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

const updatedLabel = computed(() => {
  if (!data.value.updated_at) return ''
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(
    new Date(data.value.updated_at),
  )
})
</script>

<template>
  <section class="sb-page">
    <div class="container-shell">
      <header class="sb-head">
        <div>
          <span class="sb-kicker">VOIDRP: SKYBLOCK · LIVE</span>
          <h1 class="sb-title">Острова и Аукцион</h1>
          <p class="sb-sub">
            Живой рейтинг островов и активные лоты игрового аукциона <code>/ah</code>. Обновляется каждую минуту.
          </p>
        </div>

        <div class="sb-head__meta">
          <span v-if="updatedLabel" class="sb-pill">Обновлено в {{ updatedLabel }}</span>
          <button type="button" class="sb-btn" :disabled="loading" @click="load">
            {{ loading ? 'Обновляем…' : 'Обновить' }}
          </button>
        </div>
      </header>

      <div class="sb-bar">
        <div class="sb-tabs">
          <button type="button" class="sb-tab" :class="{ 'is-active': tab === 'islands' }" @click="tab = 'islands'">
            Топ островов <span class="sb-count">{{ data.islands?.length || 0 }}</span>
          </button>
          <button type="button" class="sb-tab" :class="{ 'is-active': tab === 'auction' }" @click="tab = 'auction'">
            Аукцион /ah <span class="sb-count">{{ data.auction?.length || 0 }}</span>
          </button>
        </div>

        <input
          v-model="query"
          type="search"
          class="sb-search"
          :placeholder="tab === 'islands' ? 'Поиск по острову или нику…' : 'Поиск по предмету или продавцу…'"
        />
      </div>

      <div v-if="error" class="sb-empty">{{ error }}</div>

      <template v-else-if="tab === 'islands'">
        <div v-if="!filteredIslands.length" class="sb-empty">
          Островов пока нет — зайди на сервер и создай первый через <code>/is</code>!
        </div>
        <div v-else class="sb-grid">
          <article v-for="isl in filteredIslands" :key="isl.id" class="sb-card">
            <div class="sb-card__top">
              <span class="sb-rank" :class="isl.rank <= 3 ? `is-top-${isl.rank}` : ''">#{{ isl.rank }}</span>
              <div class="sb-card__title-wrap">
                <h2 class="sb-card__title">{{ isl.name }}</h2>
                <p class="sb-card__owner">
                  Владелец: <strong>{{ isl.owner }}</strong>
                  <span v-if="isl.members_count > 1" class="sb-team"> · команда {{ isl.members_count }}</span>
                </p>
              </div>
              <span class="sb-level">Ур. {{ fmt(isl.level) }}</span>
            </div>

            <div class="sb-badges">
              <span class="sb-badge" :class="isl.mode === 'oneblock' ? 'is-ob' : 'is-cl'">
                {{ isl.mode_label }}
              </span>
              <span v-if="isl.phase" class="sb-badge">{{ isl.phase }}</span>
              <span v-if="isl.mode === 'oneblock'" class="sb-badge">{{ fmt(isl.blocks_broken) }} бл.</span>
              <span v-if="isl.pvp_enabled" class="sb-badge is-pvp">PvP-арена</span>
              <span v-if="isl.public_visit" class="sb-badge is-open">Открыт (/is visit)</span>
            </div>
          </article>
        </div>
      </template>

      <template v-else>
        <div v-if="!filteredAuction.length" class="sb-empty">
          На аукционе пока пусто — выстави первый предмет в игре командой <code>/ah sell &lt;цена&gt;</code>!
        </div>
        <div v-else class="sb-grid">
          <article v-for="lot in filteredAuction" :key="lot.id" class="sb-card">
            <div class="sb-card__top">
              <div class="sb-card__title-wrap">
                <h2 class="sb-card__title">{{ fmtMaterial(lot.material) }} ×{{ lot.amount }}</h2>
                <p class="sb-card__owner">Продавец: <strong>{{ lot.seller }}</strong></p>
              </div>
              <span class="sb-price">{{ fmt(lot.price) }} ⛃</span>
            </div>
            <div v-if="lot.enchantments?.length" class="sb-badges">
              <span v-for="ench in lot.enchantments" :key="ench" class="sb-badge is-ob">{{ ench }}</span>
            </div>
          </article>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.sb-page { padding: 112px 0 80px; min-height: 82vh; }
.sb-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 18px; margin-bottom: 24px; }
.sb-kicker { font-family: var(--font-mono, monospace); font-size: 11px; font-weight: 700; letter-spacing: 0.16em; color: #10b981; }
.sb-title { font-size: clamp(28px, 3.6vw, 40px); font-weight: 800; margin: 6px 0 6px; color: #fff; }
.sb-sub { color: rgba(255, 255, 255, 0.68); font-size: 14px; }
.sb-head__meta { display: flex; align-items: center; gap: 10px; }
.sb-pill { font-family: monospace; font-size: 12px; color: rgba(255, 255, 255, 0.65); padding: 7px 12px; border-radius: 10px; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.1); }
.sb-btn { padding: 8px 16px; border-radius: 11px; font-weight: 700; font-size: 13px; background: #10b981; color: #04130d; border: none; cursor: pointer; }
.sb-btn:disabled { opacity: 0.6; cursor: wait; }

.sb-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
.sb-tabs { display: flex; gap: 8px; }
.sb-tab { display: inline-flex; align-items: center; gap: 8px; padding: 9px 16px; border-radius: 12px; font-weight: 700; font-size: 13px; color: rgba(255, 255, 255, 0.72); background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.1); cursor: pointer; }
.sb-tab.is-active { background: rgba(16, 185, 129, 0.18); border-color: rgba(16, 185, 129, 0.55); color: #fff; }
.sb-count { font-family: monospace; font-size: 11px; padding: 2px 7px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); }
.sb-search { min-width: 260px; padding: 9px 14px; border-radius: 12px; background: rgba(10, 14, 24, 0.8); border: 1px solid rgba(255, 255, 255, 0.14); color: #fff; font-size: 13px; }

.sb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 14px; }
.sb-card { padding: 16px; border-radius: 16px; background: rgba(12, 16, 28, 0.76); border: 1px solid rgba(255, 255, 255, 0.1); backdrop-filter: blur(12px); }
.sb-card__top { display: flex; align-items: center; gap: 12px; }
.sb-rank { font-family: monospace; font-weight: 800; font-size: 15px; color: rgba(255, 255, 255, 0.6); min-width: 32px; }
.sb-rank.is-top-1 { color: #fbbf24; }
.sb-rank.is-top-2 { color: #e2e8f0; }
.sb-rank.is-top-3 { color: #f97316; }
.sb-card__title-wrap { min-width: 0; flex: 1; }
.sb-card__title { font-size: 15px; font-weight: 800; color: #fff; margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sb-card__owner { font-size: 12px; color: rgba(255, 255, 255, 0.62); margin: 2px 0 0; }
.sb-team { color: #34d399; }
.sb-level { font-family: monospace; font-weight: 800; font-size: 13px; padding: 5px 10px; border-radius: 10px; background: rgba(16, 185, 129, 0.16); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.35); }
.sb-price { font-family: monospace; font-weight: 800; font-size: 14px; padding: 5px 10px; border-radius: 10px; background: rgba(251, 191, 36, 0.16); color: #fde68a; border: 1px solid rgba(251, 191, 36, 0.35); }
.sb-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.sb-badge { font-family: monospace; font-size: 11px; padding: 3px 8px; border-radius: 8px; background: rgba(255, 255, 255, 0.06); color: rgba(255, 255, 255, 0.78); border: 1px solid rgba(255, 255, 255, 0.08); }
.sb-badge.is-ob { background: rgba(168, 85, 247, 0.16); color: #d8b4fe; border-color: rgba(168, 85, 247, 0.3); }
.sb-badge.is-cl { background: rgba(245, 158, 11, 0.15); color: #fcd34d; border-color: rgba(245, 158, 11, 0.3); }
.sb-badge.is-pvp { background: rgba(239, 68, 68, 0.16); color: #fca5a5; border-color: rgba(239, 68, 68, 0.3); }
.sb-badge.is-open { background: rgba(16, 185, 129, 0.14); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.28); }
.sb-empty { padding: 42px 24px; text-align: center; border-radius: 16px; background: rgba(12, 16, 28, 0.65); border: 1px solid rgba(255, 255, 255, 0.1); color: rgba(255, 255, 255, 0.7); }
</style>
