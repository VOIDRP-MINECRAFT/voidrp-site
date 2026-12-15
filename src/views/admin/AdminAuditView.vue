<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { authState } from '../../stores/authStore'
import { getAuditLog } from '../../services/adminSecurityApi'
import { toastError } from '../../services/toast'
import { actionLabel, categoryClass, categoryLabel } from './auditLabels'

const token = () => authState.accessToken

const PAGE_SIZE = 50
const items = ref([])
const total = ref(0)
const categories = ref([])
const loading = ref(false)

const q = ref('')
const category = ref('')
const actor = ref('')
const actors = ref([])
const days = ref(30)
const page = ref(1)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const rangeFrom = computed(() => (total.value === 0 ? 0 : (page.value - 1) * PAGE_SIZE + 1))
const rangeTo = computed(() => Math.min(page.value * PAGE_SIZE, total.value))

let searchTimer = null
function onSearch() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { page.value = 1; load() }, 350)
}

async function load() {
  loading.value = true
  try {
    const res = await getAuditLog(token(), {
      q: q.value.trim(), category: category.value, actor: actor.value, days: days.value,
      limit: PAGE_SIZE, offset: (page.value - 1) * PAGE_SIZE,
    })
    items.value = res.items || []
    total.value = res.total || 0
    if (res.categories) categories.value = res.categories
    if (res.actors) actors.value = res.actors
  } catch (e) {
    toastError('Не удалось загрузить журнал')
  } finally {
    loading.value = false
  }
}

function goToPage(p) {
  const np = Math.min(Math.max(1, p), totalPages.value)
  if (np === page.value) return
  page.value = np
  load()
}

function cat(c) { return { label: categoryLabel(c), cls: categoryClass(c) } }
function fmtTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('ru', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}
function metaSummary(m) {
  if (!m) return ''
  const parts = []
  if (m.command) parts.push(`cmd: ${m.command}`)
  if (m.reason) parts.push(`причина: ${m.reason}`)
  if (m.duration_seconds) parts.push(`срок: ${Math.round(m.duration_seconds / 3600)}ч`)
  if (m.scope) parts.push(m.scope === 'global' ? 'глобально' : 'сервер')
  if (m.rcon_error) parts.push(`⚠ RCON: ${m.rcon_error}`)
  return parts.join(' · ')
}

let poll = null
function onVisibility() {
  if (document.hidden) { clearInterval(poll); poll = null }
  else if (!poll) { load(); poll = setInterval(load, 30000) }
}
onMounted(() => { load(); poll = setInterval(load, 30000); document.addEventListener('visibilitychange', onVisibility) })
onBeforeUnmount(() => { clearInterval(poll); document.removeEventListener('visibilitychange', onVisibility) })
</script>

<template>
  <div class="adm-page">
    <div class="adm-page__head">
      <div>
        <h1 class="adm-title">Журнал действий</h1>
        <p class="adm-sub">Кто из персонала что делал — баны, RCON, перезапуски, вердикты · всего {{ total.toLocaleString('ru') }}</p>
      </div>
      <div class="adm-head-actions">
        <span class="adm-updated">обновляется само</span>
      </div>
    </div>

    <div class="aud-filters">
      <input v-model="q" class="adm-input" placeholder="Поиск: кто · действие · цель…" @input="onSearch" />
      <select v-model="category" class="adm-select" @change="page = 1; load()">
        <option value="">Все категории</option>
        <option v-for="c in categories" :key="c" :value="c">{{ cat(c).label }}</option>
      </select>
      <select v-model="actor" class="adm-select" aria-label="Кто" @change="page = 1; load()">
        <option value="">Все сотрудники</option>
        <option v-for="a in actors" :key="a" :value="a">{{ a }}</option>
      </select>
      <select v-model.number="days" class="adm-select" @change="page = 1; load()">
        <option :value="1">Сутки</option>
        <option :value="7">7 дней</option>
        <option :value="30">30 дней</option>
        <option :value="90">90 дней</option>
        <option :value="0">Всё время</option>
      </select>
    </div>

    <div v-if="!items.length && !loading" class="adm-empty">
      <div class="adm-empty__title">Записей нет</div>
      <div class="adm-empty__sub">Действия персонала появятся здесь по мере работы в панели.</div>
    </div>

    <div v-else class="adm-table-wrap">
      <!-- Мобильные карточки журнала -->
      <div class="adm-mcards">
        <div v-for="it in items" :key="'m-' + it.id" class="adm-mcard">
          <div class="adm-mcard__top">
            <span class="adm-badge" :class="cat(it.category).cls">{{ cat(it.category).label }}</span>
            <span class="adm-num aud-time">{{ fmtTime(it.created_at) }}</span>
          </div>
          <div class="adm-mcard__title" style="white-space:normal">
            <button type="button" class="aud-who" @click="actor = it.actor_name; page = 1; load()">{{ it.actor_name }}</button>
            <span style="color:var(--adm-mut);font-weight:600"> · {{ actionLabel(it.action) }}</span>
          </div>
          <div v-if="it.target_label || it.target_id" class="adm-mcard__sub">
            Цель: <b style="color:var(--adm-text)">{{ it.target_label || it.target_id }}</b>
          </div>
          <div class="adm-mcard__foot">
            <span>{{ it.server_name || 'Платформа' }}</span>
            <span v-if="metaSummary(it.meta)" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%">{{ metaSummary(it.meta) }}</span>
          </div>
        </div>
      </div>

      <div class="adm-table-scroll adm-desktop-tbl">
        <table class="adm-table">
          <thead>
            <tr>
              <th>Время</th><th>Категория</th><th>Кто</th><th>Действие</th><th>Цель</th><th>Сервер</th><th>Детали</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="it in items" :key="it.id">
              <td class="adm-num aud-time">{{ fmtTime(it.created_at) }}</td>
              <td><span class="adm-badge" :class="cat(it.category).cls">{{ cat(it.category).label }}</span></td>
              <td class="aud-actor"><button type="button" class="aud-who" title="Показать только его действия" @click="actor = it.actor_name; page = 1; load()">{{ it.actor_name }}</button></td>
              <td class="aud-action" :title="it.action">{{ actionLabel(it.action) }}</td>
              <td class="aud-target">{{ it.target_label || it.target_id || '—' }}</td>
              <td class="aud-dim">{{ it.server_name || '—' }}</td>
              <td class="aud-meta">{{ metaSummary(it.meta) || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div v-if="totalPages > 1" class="adm-pager">
      <span class="adm-pager__info">{{ rangeFrom }}–{{ rangeTo }} из {{ total.toLocaleString('ru') }}</span>
      <div class="adm-head-actions">
        <button class="adm-btn adm-btn--sm" :disabled="page <= 1" @click="goToPage(page - 1)">← Назад</button>
        <span class="adm-pager__info">{{ page }} / {{ totalPages }}</span>
        <button class="adm-btn adm-btn--sm" :disabled="page >= totalPages" @click="goToPage(page + 1)">Вперёд →</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.aud-filters {
  display: grid;
  grid-template-columns: minmax(220px, 1.6fr) repeat(3, minmax(140px, 1fr));
  gap: 0.6rem;
  padding: 0.75rem;
  border-radius: var(--adm-r);
  border: 1px solid var(--adm-line);
  background: linear-gradient(180deg, rgba(22, 26, 42, 0.78), rgba(13, 16, 26, 0.88));
  box-shadow: var(--adm-highlight);
}
@media (max-width: 960px) { .aud-filters { grid-template-columns: 1fr 1fr; } }
@media (max-width: 560px) { .aud-filters { grid-template-columns: 1fr; } }
.aud-time { color: var(--adm-dim); white-space: nowrap; font-size: 0.76rem; }
.aud-actor { font-weight: 700; color: var(--adm-text); }
.aud-action { color: var(--adm-mut); }
.aud-target { color: var(--adm-text); max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aud-dim { color: var(--adm-dim); font-size: 0.76rem; }
.aud-meta { color: var(--adm-dim); font-size: 0.74rem; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aud-who { border: 0; background: none; padding: 0; font: inherit; font-weight: 700; color: var(--adm-text); cursor: pointer; }
.aud-who:hover { color: var(--adm-acc-text); text-decoration: underline; }
</style>
