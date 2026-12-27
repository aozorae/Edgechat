import { computed, ref } from 'vue';

// 每人外观偏好：仅存本机，不进后端；auto 跟随系统深色。
export const APPEARANCE_PREFERENCES = ['auto', 'light', 'dark'] as const;
export type AppearancePreference = typeof APPEARANCE_PREFERENCES[number];
export type ResolvedAppearance = 'light' | 'dark';

const storageKey = 'edgechat.appearance';
const preference = ref<AppearancePreference>('auto');
const systemDark = ref(false);

export function normalizeAppearancePreference(value: unknown): AppearancePreference {
  return APPEARANCE_PREFERENCES.includes(value as AppearancePreference)
    ? value as AppearancePreference
    : 'auto';
}

export function resolveAppearance(
  value: AppearancePreference,
  prefersDark: boolean
): ResolvedAppearance {
  return value === 'auto' ? (prefersDark ? 'dark' : 'light') : value;
}

export const appearancePreference = computed(() => preference.value);
export const resolvedAppearance = computed(() =>
  resolveAppearance(preference.value, systemDark.value)
);

function apply() {
  const resolved = resolvedAppearance.value;
  const root = document.documentElement;
  root.dataset.appearance = resolved;
  root.style.colorScheme = resolved;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', resolved === 'dark' ? '#000000' : '#fefdf8');
}

export function setAppearancePreference(value: AppearancePreference) {
  preference.value = normalizeAppearancePreference(value);
  apply();
  try {
    if (preference.value === 'auto') localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, preference.value);
  } catch {
    // 浏览器禁止存储时仍允许当前页面切换，偏好不应阻塞聊天。
  }
}

export function initAppearance() {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  try {
    preference.value = normalizeAppearancePreference(localStorage.getItem(storageKey));
  } catch {
    preference.value = 'auto';
  }

  function syncSystem() {
    systemDark.value = media.matches;
    apply();
  }

  function onStorage(event: StorageEvent) {
    if (event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null)) return;
    preference.value = normalizeAppearancePreference(event.newValue);
    apply();
  }

  media.addEventListener('change', syncSystem);
  window.addEventListener('storage', onStorage);
  syncSystem();

  return () => {
    media.removeEventListener('change', syncSystem);
    window.removeEventListener('storage', onStorage);
  };
}
