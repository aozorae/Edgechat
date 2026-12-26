<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { Bot, ExternalLink, Hash, LockKeyhole, RefreshCw } from '@lucide/vue';
import api from '../api.js';
import { t } from '../i18n.js';
import UiButton from '../components/ui/Button.vue';
import UiInput from '../components/ui/Input.vue';
import UiSurface from '../components/ui/Surface.vue';

type Room = { id: number; name: string; kind: 'private' | 'public'; joined: boolean };
type Settings = { rooms: Room[]; roomIds: number[]; enabled: boolean; panelUrl?: string;
  relay: { status: string; assistant?: { enabled: boolean; last_poll: number; pending: number } } };
const data = ref<Settings>();
const enabled = ref(false);
const ids = ref<number[]>([]);
const search = ref('');
const busy = ref(false);
const error = ref('');
const saved = ref(false);
const bot = computed(() => data.value?.relay.assistant);
const selected = computed(() => new Set(ids.value));
const dirty = computed(() => data.value && (enabled.value !== data.value.enabled ||
  ids.value.length !== data.value.roomIds.length || data.value.roomIds.some(id => !selected.value.has(id))));
const visible = computed(() => {
  const query = search.value.trim().toLowerCase();
  return data.value?.rooms.filter(r => r.name.toLowerCase().includes(query) || String(r.id) === query);
});
const panel = computed(() => {
  const url = data.value?.panelUrl;
  return url && URL.canParse(url) && new URL(url).protocol === 'https:' ? new URL('/#edgechat', url).href : '';
});
function reset() {
  ids.value = [...data.value.roomIds];
  enabled.value = data.value.enabled;
  saved.value = false;
  error.value = '';
}
async function load() {
  busy.value = true;
  error.value = '';
  try {
    const next = await api.adminMuse();
    const chosen = new Set(next.roomIds);
    next.rooms.sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)));
    data.value = next;
    reset();
  } catch { error.value = t('muse.loadError'); }
  finally { busy.value = false; }
}
async function save() {
  busy.value = true;
  error.value = '';
  try {
    await api.saveAdminMuse({ enabled: enabled.value, roomIds: ids.value });
    data.value.enabled = enabled.value;
    data.value.roomIds = [...ids.value];
    saved.value = true;
  } catch { error.value = t('muse.saveError'); }
  finally { busy.value = false; }
}
onBeforeRouteLeave(() => !dirty.value || confirm(t('muse.discard')));
onMounted(load);
</script>

<template>
  <div class="admin-section muse" :aria-busy="busy">
    <div class="bar">
      <div><h2>{{ t('muse.title') }}</h2><p>{{ t('muse.description') }}</p></div>
      <UiButton variant="secondary" :disabled="busy || dirty" @click="load"><RefreshCw :size="16"/>{{ t('common.refresh') }}</UiButton>
    </div>
    <p v-if="!data && busy" role="status">{{ t('common.loading') }}</p>
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>
    <div v-if="data" class="layout">
      <UiSurface class="panel access">
        <div class="bar">
          <h3>{{ t('muse.scope') }} · {{ ids.length }} / {{ data.rooms.length }}</h3>
          <label class="master"><input v-model="enabled" type="checkbox" role="switch" :disabled="busy" />{{ t(enabled ? 'muse.open' : 'muse.closed') }}</label>
        </div>
        <p>{{ t(enabled ? 'muse.warning' : 'muse.paused') }}</p>
        <UiInput v-model="search" type="search" :placeholder="t('muse.search')" :aria-label="t('muse.search')" />
        <div class="rooms">
          <label v-for="room in visible" :key="room.id" class="room" :class="{ chosen: selected.has(room.id) }">
            <component :is="room.kind === 'private' ? LockKeyhole : Hash" :size="18" aria-hidden="true"/>
            <span><strong>{{ room.name }}</strong><small>{{ t('muse.' + room.kind) }} · ID {{ room.id }}<template v-if="!room.joined"> · {{ t('muse.outside') }}</template></small></span>
            <input v-model="ids" type="checkbox" :value="room.id" :disabled="busy" />
          </label>
          <p v-if="!visible.length">{{ t(data.rooms.length ? 'muse.noResults' : 'muse.empty') }}</p>
        </div>
        <div class="bar footer">
          <p role="status">{{ t(dirty ? 'muse.unsaved' : saved ? 'muse.saved' : !ids.length ? 'muse.none' : 'muse.immediate') }}</p>
          <div class="buttons">
            <UiButton v-if="dirty" variant="secondary" :disabled="busy" @click="reset">{{ t('common.cancel') }}</UiButton>
            <UiButton :disabled="!dirty || busy" @click="save">{{ t(busy ? 'common.saving' : 'common.save') }}</UiButton>
          </div>
        </div>
      </UiSurface>
      <UiSurface class="panel info">
        <h3><Bot :size="21"/> Muse Relay</h3>
        <p class="signal" :class="{ ok: data.relay.status === 'connected' }">{{ t('muse.' + data.relay.status) }}</p>
        <template v-if="data.relay.status === 'connected'">
          <dl v-if="bot">
            <div><dt>{{ t('muse.assistant') }}</dt><dd>{{ t(bot.enabled ? 'muse.open' : 'muse.closed') }}</dd></div>
            <div><dt>{{ t('muse.pending') }}</dt><dd>{{ bot.pending }}</dd></div>
            <div><dt>{{ t('muse.poll') }}</dt><dd>{{ bot.last_poll ? new Date(bot.last_poll * 1000).toLocaleString() : t('muse.never') }}</dd></div>
          </dl>
          <p v-if="!bot || !bot.enabled || !bot.last_poll">{{ t(!bot ? 'muse.create' : !bot.enabled ? 'muse.resume' : 'muse.setup') }}</p>
          <p v-else>{{ t('muse.pollHint') }}</p>
        </template>
        <a v-if="panel" :href="panel" target="_blank" rel="noopener noreferrer">{{ t('muse.manage') }} <ExternalLink :size="14" /></a>
        <a v-else :href="t('muse.guideUrl')" target="_blank" rel="noopener noreferrer">{{ t('muse.guide') }} <ExternalLink :size="14" /></a>
        <div class="example"><strong>{{ t('muse.try') }}</strong><code>{{ t('muse.example') }}</code><p>{{ t('muse.text') }}</p></div>
      </UiSurface>
    </div>
  </div>
</template>

<style scoped>
.muse{display:grid;gap:20px;min-width:0;font-size:14px}
.layout{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(285px,1fr);gap:20px;align-items:start}
.muse .panel{display:grid;gap:16px;min-width:0;padding:22px}
.muse :is(h2,h3,p,dl,dd){margin:0}
.muse h2{font-size:24px;margin-bottom:6px}
.muse h3{display:flex;align-items:center;gap:8px;font-size:17px}
.muse p,dt,small{color:var(--admin-muted);line-height:1.65}
.muse .error-text{color:var(--admin-danger)}
.bar,.buttons,.master,.room,dl div{display:flex;align-items:center;gap:10px}
.bar,dl div{justify-content:space-between;flex-wrap:wrap}
.master,.room{cursor:pointer;min-height:44px}
.muse input[type=checkbox]{width:19px;height:19px;accent-color:var(--admin-brand);cursor:pointer;flex:none}
.rooms{max-height:48vh;overflow:auto}
.room{padding:10px 12px;border-bottom:1px solid var(--admin-border)}
.room span{flex:1;min-width:0;overflow-wrap:anywhere}
.room small{display:block;font-size:12px}
.room:hover{background:var(--admin-subtle)}
.room.chosen,.example code{background:var(--admin-selected);color:var(--admin-brand);border-radius:6px}
.footer,.example{border-top:1px solid var(--admin-border);padding-top:16px}
.footer p,.info p{font-size:13px}
.info .signal{font-weight:600;color:var(--admin-warning)}
.info .ok{color:var(--admin-success)}
.info dl{display:grid;gap:10px;font-variant-numeric:tabular-nums}
.info a{display:inline-flex;align-items:center;gap:6px;color:var(--admin-brand);font-weight:600;min-height:36px}
.example code{font:600 14px var(--admin-font);display:block;padding:12px;margin:10px 0}
@media(max-width:1120px){.layout{grid-template-columns:minmax(0,1fr)}.muse .panel{padding:16px}}
@media(max-width:520px){.buttons{width:100%;justify-content:flex-end}.muse button{min-height:44px}}
</style>
