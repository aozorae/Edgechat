<script setup lang="ts">
import { useI18n } from '../../i18n.js';
import {
  APPEARANCE_PREFERENCES,
  appearancePreference,
  setAppearancePreference,
  type AppearancePreference
} from '../../appearance.ts';

const { t } = useI18n();
const labels: Record<AppearancePreference, string> = {
  auto: 'settings.appearanceAuto',
  light: 'settings.appearanceLight',
  dark: 'settings.appearanceDark'
};
</script>

<template>
  <section>
    <h2>{{ t('settings.appearanceTitle') }}</h2>
    <div class="appearance-options" role="group" :aria-label="t('settings.appearanceTitle')">
      <button
        v-for="option in APPEARANCE_PREFERENCES"
        :key="option"
        type="button"
        :aria-pressed="appearancePreference === option"
        :class="{ active: appearancePreference === option }"
        @click="setAppearancePreference(option)"
      >
        {{ t(labels[option]) }}
      </button>
    </div>
    <p class="appearance-description">{{ t('settings.appearanceHint') }}</p>
  </section>
</template>

<style scoped>
h2 {
  margin: 0;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(var(--site-brand-rgb, 91, 141, 191), 0.08);
  color: var(--auth-ink, #2c4a6e);
  font-size: 14px;
  font-weight: 700;
}

.appearance-options {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  margin-top: 12px;
  padding: 4px;
  border-radius: 12px;
  background: rgba(var(--site-brand-rgb, 91, 141, 191), 0.08);
}

.appearance-options button {
  min-height: 40px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--auth-muted, #6b7c93);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.appearance-options button.active {
  background: var(--chat-paper, #fff);
  color: var(--auth-ink, #2c4a6e);
  font-weight: 700;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
}

.appearance-description {
  margin: 10px 0 0;
  color: var(--auth-muted, #6b7c93);
  font-size: 13px;
  line-height: 1.6;
}
</style>
