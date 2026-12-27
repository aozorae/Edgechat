<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue';
import { computed } from 'vue';
import { resolvedAppearance, setAppearancePreference } from '../../appearance.ts';
import { useI18n } from '../../i18n.js';
import LanguageSwitch from './LanguageSwitch.vue';

const { t } = useI18n();
// 跟随系统时也以当前画面为准，图标和读屏提示始终指向点击后的模式。
const isDark = computed(() => resolvedAppearance.value === 'dark');
const label = computed(() => t(isDark.value ? 'appearance.switchLight' : 'appearance.switchDark'));
</script>

<template>
  <div class="header-preferences">
    <button
      type="button"
      class="header-preference-button appearance-toggle"
      :title="label"
      :aria-label="label"
      @click="setAppearancePreference(isDark ? 'light' : 'dark')"
    >
      <Sun v-if="isDark" :size="21" aria-hidden="true" />
      <Moon v-else :size="21" aria-hidden="true" />
    </button>
    <LanguageSwitch />
  </div>
</template>

<style>
.header-preferences {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* 两个按钮共享触控尺寸，语言菜单仍由 LanguageSwitch 自己定位。 */
.header-preference-button {
  width: var(--preference-width, 44px);
  flex-shrink: 0;
  height: 44px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 1px solid rgba(88, 107, 124, 0.22);
  border-radius: 8px;
  background: var(--night-glass-bg, rgba(255, 255, 255, 0.72));
  color: inherit;
  box-shadow: inset 0 1px 0 var(--night-glass-border, rgba(255, 255, 255, 0.72));
  cursor: pointer;
  touch-action: manipulation;
  transition: background 180ms ease, border-color 180ms ease, transform 180ms ease;
}

.header-preference-button:hover {
  border-color: var(--night-accent, rgba(45, 156, 151, 0.42));
  background: var(--night-hover, rgba(255, 255, 255, 0.94));
}

.header-preference-button:active {
  transform: scale(0.96);
}

.header-preference-button:focus-visible {
  outline: 2px solid var(--night-accent, #08766a);
  outline-offset: 2px;
}

.appearance-toggle {
  color: var(--night-accent, var(--auth-ink, #2c4a6e));
}

@media (prefers-reduced-motion: reduce) {
  .header-preference-button {
    transition: none;
  }
}
</style>
