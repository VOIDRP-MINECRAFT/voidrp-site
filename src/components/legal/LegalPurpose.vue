<script setup>
// One processing purpose of the privacy policy, described by the same fixed set of parameters
// (goal, subjects, data, legal basis, actions, recipients, term, destruction), so each purpose can
// be read on its own.
defineProps({
  id: { type: String, default: undefined },
  number: { type: String, required: true },
  title: { type: String, required: true },
  rows: { type: Object, required: true },
})

const LABELS = [
  ['goal', 'Цель'],
  ['subjects', 'Чьи данные'],
  ['data', 'Какие данные'],
  ['basis', 'Правовое основание'],
  ['actions', 'Действия и способ'],
  ['recipients', 'Кто получает доступ'],
  ['term', 'Срок обработки и хранения'],
  ['destroy', 'Прекращение и уничтожение'],
]
</script>

<template>
  <div :id="id" class="lp">
    <h3 class="lp__title"><span class="lp__num">{{ number }}</span>{{ title }}</h3>
    <dl class="lp__grid">
      <template v-for="[key, label] in LABELS" :key="key">
        <div v-if="rows[key]" class="lp__row">
          <dt>{{ label }}</dt>
          <dd>{{ rows[key] }}</dd>
        </div>
      </template>
    </dl>
  </div>
</template>

<style scoped>
.lp { margin: 18px 0 0; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.02); overflow: hidden; scroll-margin-top: 96px; }
.lp__title { display: flex; gap: 10px; align-items: center; margin: 0; padding: 14px 18px; font-size: 1rem; font-weight: 800; line-height: 1.35; color: #fff; background: rgba(var(--acc-rgb, 139, 92, 246), 0.11); border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
.lp__num { flex: none; display: inline-grid; place-items: center; min-width: 28px; height: 24px; padding: 0 7px; border-radius: 999px; font-size: 0.78rem; font-weight: 800; color: var(--acc-pale, #c4b5fd); background: rgba(var(--acc-rgb, 139, 92, 246), 0.22); font-variant-numeric: tabular-nums; }
.lp__grid { margin: 0; }
.lp__row { display: grid; grid-template-columns: 195px minmax(0, 1fr); gap: 4px 16px; padding: 11px 18px; border-top: 1px solid rgba(255, 255, 255, 0.06); }
.lp__row:first-child { border-top: 0; }
.lp__row dt { font-size: 0.85rem; font-weight: 700; line-height: 1.55; color: #8e94aa; }
.lp__row dd { margin: 0; font-size: 0.94rem; line-height: 1.65; color: #d3d6e4; }
@media (max-width: 640px) {
  .lp__row { grid-template-columns: minmax(0, 1fr); }
}
@media print {
  .lp { border-color: #999; background: none; }
  .lp__title, .lp__row dd { color: #000 !important; background: none; }
  .lp__row dt { color: #333 !important; }
}
</style>
