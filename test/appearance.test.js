import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  normalizeAppearancePreference,
  resolveAppearance
} from '../frontend/src/appearance.ts';

test('外观偏好白名单：只接受 auto/light/dark，非法值回退跟随系统', () => {
  for (const value of [undefined, null, '', 'pink', {}, ['dark'], '<style>']) {
    assert.equal(normalizeAppearancePreference(value), 'auto');
  }
  for (const value of ['auto', 'light', 'dark']) {
    assert.equal(normalizeAppearancePreference(value), value);
  }
});

test('外观解析：auto 跟随系统，手动档不受系统影响', () => {
  assert.equal(resolveAppearance('auto', true), 'dark');
  assert.equal(resolveAppearance('auto', false), 'light');
  assert.equal(resolveAppearance('light', true), 'light');
  assert.equal(resolveAppearance('dark', false), 'dark');
});

const css = readFileSync(new URL('../frontend/src/styles/appearance.css', import.meta.url), 'utf8');
const tokens = Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2]]));
function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (values[1] + 0.05) / (values[0] + 0.05);
}

test('夜间配色：黑底分层，正文与强调色保持至少 4.5:1 对比度', () => {
  assert.equal(tokens['--bg'], '#000000');
  assert.equal(tokens['--chat-canvas'], '#000000');
  for (const [fg, bg] of [
    ['--text', '--bg'],
    ['--text-soft', '--bg'],
    ['--chat-ink', '--chat-canvas'],
    ['--chat-muted', '--chat-canvas'],
    ['--chat-ink', '--chat-outgoing'],
    ['--chat-ink', '--chat-selected'],
    ['--chat-muted', '--chat-selected'],
    ['--chat-danger', '--chat-selected'],
    ['--site-on-action', '--site-action-solid'],
    ['--admin-text', '--admin-panel'],
    ['--admin-muted', '--admin-panel']
  ]) assert.ok(contrast(tokens[fg], tokens[bg]) >= 4.5, `${fg} on ${bg}`);
});

test('夜间覆盖范围与站点预设同等：site/auth/chat/admin 变量齐全', () => {
  for (const prefix of ['--site-', '--auth-', '--chat-', '--admin-']) {
    assert.ok(Object.keys(tokens).some(name => name.startsWith(prefix)), prefix);
  }
  assert.match(css, /color-scheme:\s*dark/);
});

test('首屏和应用使用相同外观，包括禁用本地存储的浏览器', () => {
  const html = readFileSync(new URL('../frontend/index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?edgechat\.appearance[\s\S]*?)<\/script>/)[1];
  // 执行真实内联脚本，避免两处各自解析偏好时首屏和挂载后的颜色不一致。
  for (const stored of [null, 'invalid', 'auto', 'light', 'dark', undefined]) {
    for (const matches of [false, true]) {
      const root = { dataset: {}, style: {} };
      const meta = { content: '#fefdf8' };
      runInNewContext(script, {
        document: { documentElement: root, querySelector: () => meta },
        localStorage: { getItem(key) {
          if (stored === undefined) throw new Error('Storage disabled');
          return key === 'edgechat.appearance' ? stored : null;
        } },
        matchMedia: query => ({ matches: query === '(prefers-color-scheme: dark)' && matches })
      });
      const expected = resolveAppearance(normalizeAppearancePreference(stored), matches);
      assert.equal(root.dataset.appearance, expected);
      assert.equal(root.style.colorScheme, expected);
      assert.equal(meta.content, expected === 'dark' ? '#000000' : '#fefdf8');
    }
  }
});

test('设置页提供外观入口', () => {
  const settings = readFileSync(new URL('../frontend/src/pages/SettingsPage.vue', import.meta.url), 'utf8');
  assert.match(settings, /AppearanceSettings/);
});
