<script setup>
// Быстрые действия с телефона в Bento-стиле палитры команд:
// круглая кнопка внизу справа открывает стеклянную шторку с главными действиями и 2-колоночной сеткой разделов.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { authState, hasPermission } from '../../stores/authStore'
import { activeServer, fetchServers } from '../../stores/serverStore'
import { confirmDialog } from '../../composables/useConfirm'
import { toastError, toastSuccess } from '../../services/toast'
import { updateServer } from '../../services/adminServersApi'
import { serverPowerAction } from '../../services/adminServerOpsApi'

const router = useRouter()
const emit = defineEmits(['feed'])
const open = ref(false)
const busy = ref('')
const srv = computed(() => activeServer.value)
const canMaint = computed(() => hasPermission('servers.manage'))
const canPower = computed(() => hasPermission('monitoring.restart') && srv.value && !srv.value.is_external)

const ICONS = {
  terminal: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  shield: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  users: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  feed: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
}

const LINKS = computed(() => [
  { label: 'Консоль и лог', hint: 'RCON, TPS', to: '/admin/monitoring', perm: 'monitoring.view', icon: ICONS.terminal },
  { label: 'Наказания', hint: 'Бан / мут', to: '/admin/punishments', perm: 'punishments.view', icon: ICONS.shield },
  { label: 'Игроки', hint: 'База и поиск', to: '/admin/players', perm: 'players.view', icon: ICONS.users },
  { label: 'Обращения', hint: 'Тикеты', to: '/admin/feedback', perm: 'feedback.view', icon: ICONS.mail },
].filter((l) => hasPermission(l.perm)))

async function toggleMaintenance() {
  if (!srv.value) return
  const on = !srv.value.maintenance
  if (on && !(await confirmDialog({ title: 'Включить техработы?', message: `Игроки не смогут зайти на «${srv.value.name}», пока техработы не выключат. Админы заходят.`, confirmLabel: 'Включить' }))) return
  busy.value = 'maint'
  try {
    await updateServer(authState.accessToken, srv.value.id, { maintenance: on })
    await fetchServers({ force: true })
    toastSuccess(on ? 'Техработы включены' : 'Техработы выключены')
  } catch (e) { toastError(e?.message || 'Не удалось переключить') } finally { busy.value = '' }
}

async function restart() {
  if (!(await confirmDialog({ title: 'Перезапустить сервер?', message: `«${srv.value.name}» сохранит мир, предупредит игроков в чате и перезапустится через 10 секунд.`, confirmLabel: 'Перезапустить', danger: true }))) return
  busy.value = 'restart'
  try {
    await serverPowerAction(authState.accessToken, 'restart', 10)
    toastSuccess('Перезапуск начат — сервер вернётся через пару минут')
  } catch (e) { toastError(e?.message || 'Не удалось перезапустить') } finally { busy.value = '' }
}

function go(to) { open.value = false; router.push(to) }
</script>

<template>
  <div class="mqa">
    <button type="button" class="mqa__fab" aria-label="Быстрые действия" :aria-expanded="open" @click="open = true">
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" /></svg>
    </button>

    <Transition name="mqa-fade">
      <div v-if="open" class="mqa__backdrop" @click="open = false" />
    </Transition>

    <Transition name="mqa-up">
      <div v-if="open" class="mqa__sheet" role="dialog" aria-label="Быстрые действия">
        <div class="mqa__glow" aria-hidden="true" />
        <div class="mqa__grip" />

        <div class="mqa__head">
          <span class="mqa__dot" :class="srv?.status?.online ? 'is-on' : 'is-off'" />
          <div class="mqa__srv-wrap">
            <span class="mqa__srv-name">{{ srv?.name || 'Сервер' }}</span>
            <span class="mqa__srv-kicker">БЫСТРЫЕ ДЕЙСТВИЯ</span>
          </div>
          <span class="mqa__pill" :class="srv?.maintenance ? 'is-warn' : srv?.status?.online ? 'is-ok' : 'is-err'">
            {{ srv?.maintenance ? 'техработы' : srv?.status?.online ? `${srv.status.players_online ?? 0} онлайн` : 'офлайн' }}
          </span>
        </div>

        <div v-if="canMaint || canPower" class="mqa__big">
          <button v-if="canMaint" type="button" class="mqa__act" :class="{ 'mqa__act--on': srv?.maintenance }" :disabled="busy === 'maint'" @click="toggleMaintenance">
            <span class="mqa__act-ico" :class="srv?.maintenance ? 'is-warn' : 'is-acc'">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
            </span>
            <span class="mqa__act-title">{{ srv?.maintenance ? 'Выключить техработы' : 'Включить техработы' }}</span>
            <span class="mqa__act-sub">{{ srv?.maintenance ? 'пустить игроков' : 'закрыть вход' }}</span>
          </button>

          <button v-if="canPower" type="button" class="mqa__act mqa__act--danger" :disabled="busy === 'restart'" @click="restart">
            <span class="mqa__act-ico is-err">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </span>
            <span class="mqa__act-title">{{ busy === 'restart' ? 'Перезапускаю…' : 'Перезапустить' }}</span>
            <span class="mqa__act-sub">с сохранением мира</span>
          </button>
        </div>

        <div class="mqa__grid">
          <button v-for="l in LINKS" :key="l.to" type="button" class="mqa__tile" @click="go(l.to)">
            <span class="mqa__tile-ico" v-html="l.icon" />
            <span class="mqa__tile-body">
              <span class="mqa__tile-title">{{ l.label }}</span>
              <span class="mqa__tile-hint">{{ l.hint }}</span>
            </span>
          </button>

          <button type="button" class="mqa__tile mqa__tile--wide" @click="open = false; emit('feed')">
            <span class="mqa__tile-ico" v-html="ICONS.feed" />
            <span class="mqa__tile-body">
              <span class="mqa__tile-title">Лента событий</span>
              <span class="mqa__tile-hint">Живые логи действий и алертов</span>
            </span>
            <span class="mqa__tile-arr">›</span>
          </button>
        </div>

        <button type="button" class="mqa__close" @click="open = false">Закрыть</button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.mqa { display: none; }
@media (max-width: 899px) { .mqa { display: block; } }

.mqa__fab {
  position: fixed;
  right: 0.85rem;
  bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
  z-index: 44;
  width: 2.85rem;
  height: 2.85rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: linear-gradient(145deg, rgba(var(--adm-acc-rgb), 0.94), rgba(var(--adm-acc-rgb), 0.76));
  color: #fff;
  display: grid;
  place-items: center;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 8px 22px rgba(var(--adm-acc-rgb), 0.38);
  cursor: pointer;
}

.mqa__backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  background: rgba(4, 5, 10, 0.72);
  backdrop-filter: blur(6px);
}

.mqa__sheet {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 71;
  overflow: hidden;
  padding: 0.65rem 1rem calc(1.1rem + env(safe-area-inset-bottom, 0px));
  border-radius: 24px 24px 0 0;
  background: linear-gradient(180deg, rgba(18, 21, 34, 0.96), rgba(10, 12, 20, 0.98));
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 -16px 48px rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(24px);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  max-height: 86vh;
  overflow-y: auto;
}

.mqa__glow {
  position: absolute;
  top: -40px;
  left: 50%;
  transform: translateX(-50%);
  width: 280px;
  height: 110px;
  background: radial-gradient(ellipse at center, rgba(var(--adm-acc-rgb), 0.28), transparent 72%);
  pointer-events: none;
}

.mqa__grip {
  width: 2.6rem;
  height: 4px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.18);
  align-self: center;
  position: relative;
}

.mqa__head {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  position: relative;
}
.mqa__dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.mqa__dot.is-on { background: #34d399; box-shadow: 0 0 10px rgba(52, 211, 153, 0.7); }
.mqa__dot.is-off { background: #f87171; box-shadow: 0 0 10px rgba(248, 113, 113, 0.5); }
.mqa__srv-wrap { display: flex; flex-direction: column; min-width: 0; }
.mqa__srv-name { font-size: 0.96rem; font-weight: 800; color: var(--adm-text); line-height: 1.15; }
.mqa__srv-kicker { font-size: 0.62rem; font-weight: 700; letter-spacing: 0.1em; color: var(--adm-faint); margin-top: 2px; }

.mqa__pill {
  margin-left: auto;
  font-family: var(--adm-mono);
  font-size: 0.7rem;
  font-weight: 700;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  border: 1px solid transparent;
}
.mqa__pill.is-ok { background: rgba(52, 211, 153, 0.12); border-color: rgba(52, 211, 153, 0.28); color: #6ee7b7; }
.mqa__pill.is-warn { background: rgba(251, 191, 36, 0.12); border-color: rgba(251, 191, 36, 0.3); color: #fcd34d; }
.mqa__pill.is-err { background: rgba(248, 113, 113, 0.12); border-color: rgba(248, 113, 113, 0.28); color: #fca5a5; }

.mqa__big { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; position: relative; }
.mqa__act {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  align-items: flex-start;
  padding: 0.85rem;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.035);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
  color: var(--adm-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;
}
.mqa__act:only-child { grid-column: 1 / -1; }
.mqa__act--on {
  border-color: rgba(251, 191, 36, 0.42);
  background: linear-gradient(155deg, rgba(251, 191, 36, 0.14), rgba(255, 255, 255, 0.02));
}
.mqa__act--danger {
  border-color: rgba(248, 113, 113, 0.24);
  background: linear-gradient(155deg, rgba(248, 113, 113, 0.1), rgba(255, 255, 255, 0.02));
}
.mqa__act--danger .mqa__act-title { color: #fecaca; }
.mqa__act:disabled { opacity: 0.55; }

.mqa__act-ico {
  width: 2rem;
  height: 2rem;
  border-radius: 10px;
  display: grid;
  place-items: center;
  margin-bottom: 0.25rem;
}
.mqa__act-ico.is-acc { background: var(--adm-acc-soft); color: var(--adm-acc-text); }
.mqa__act-ico.is-warn { background: rgba(251, 191, 36, 0.16); color: #fcd34d; }
.mqa__act-ico.is-err { background: rgba(248, 113, 113, 0.16); color: #fca5a5; }
.mqa__act-title { font-weight: 800; font-size: 0.86rem; line-height: 1.2; }
.mqa__act-sub { font-size: 0.72rem; color: var(--adm-dim); }

.mqa__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  position: relative;
}
.mqa__tile {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.72rem 0.78rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.03);
  color: var(--adm-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s, border-color 0.15s;
}
.mqa__tile:active { background: rgba(255, 255, 255, 0.08); border-color: var(--adm-acc-line); }
.mqa__tile--wide { grid-column: 1 / -1; }
.mqa__tile-ico {
  width: 2rem;
  height: 2rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.07);
  color: var(--adm-mut);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.mqa__tile-body { display: flex; flex-direction: column; min-width: 0; }
.mqa__tile-title { font-size: 0.82rem; font-weight: 700; color: var(--adm-text); line-height: 1.2; }
.mqa__tile-hint { font-size: 0.69rem; color: var(--adm-dim); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mqa__tile-arr { margin-left: auto; color: var(--adm-faint); font-size: 1.1rem; }

.mqa__close {
  width: 100%;
  padding: 0.72rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: rgba(255, 255, 255, 0.04);
  color: var(--adm-mut);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}
.mqa__close:active { background: rgba(255, 255, 255, 0.09); color: #fff; }

.mqa-fade-enter-active, .mqa-fade-leave-active { transition: opacity 0.2s; }
.mqa-fade-enter-from, .mqa-fade-leave-to { opacity: 0; }
.mqa-up-enter-active, .mqa-up-leave-active { transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1); }
.mqa-up-enter-from, .mqa-up-leave-to { transform: translateY(100%); }
@media (prefers-reduced-motion: reduce) { .mqa-up-enter-active, .mqa-up-leave-active, .mqa-fade-enter-active, .mqa-fade-leave-active { transition: none; } }
</style>
