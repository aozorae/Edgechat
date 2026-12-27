import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const indexHtml = readFileSync(new URL("../frontend/index.html", import.meta.url), "utf8");
const chatPage = readFileSync(
	new URL("../frontend/src/pages/ChatPage.vue", import.meta.url),
	"utf8",
).replaceAll("\r\n", "\n");
const attachmentStyles = readFileSync(
	new URL("../frontend/src/styles/chat-attachments.css", import.meta.url),
	"utf8",
).replaceAll("\r\n", "\n");
const mobileDrawer = readFileSync(
	new URL("../frontend/src/components/chat/MobileNavigationDrawer.vue", import.meta.url),
	"utf8",
).replaceAll("\r\n", "\n");
const conversationList = readFileSync(
	new URL("../frontend/src/components/chat/ConversationList.vue", import.meta.url),
	"utf8",
).replaceAll("\r\n", "\n");
const messageComposer = readFileSync(
	new URL("../frontend/src/components/chat/MessageComposer.vue", import.meta.url),
	"utf8",
).replaceAll("\r\n", "\n");
const demoNavigator = readFileSync(
	new URL("../frontend/src/components/demo/DemoNavigator.vue", import.meta.url),
	"utf8",
).replaceAll("\r\n", "\n");

function getStyleRule(source, selector) {
	const marker = `${selector} {`;
	const start = source.indexOf(marker);
	assert.notEqual(start, -1, `聊天页缺少样式规则：${selector}`);
	const end = source.indexOf("}", start + marker.length);
	assert.notEqual(end, -1, `聊天页样式规则未闭合：${selector}`);
	return source.slice(start, end + 1);
}

test("聊天界面使用原始控件尺寸铺满整个视口", () => {
	const layout = getStyleRule(chatPage, ".chat-layout");
	assert.match(layout, /width:\s*100%;/);
	assert.match(layout, /height:\s*var\(--chat-viewport-height,\s*100dvh\);/);
	assert.match(layout, /position:\s*fixed;/);
	assert.match(layout, /top:\s*var\(--chat-viewport-offset-top,\s*0px\);/);
	assert.match(layout, /overflow:\s*hidden;/);
	assert.match(indexHtml, /interactive-widget=resizes-content/);
	assert.doesNotMatch(chatPage, /--chat-interface-scale/);
	assert.doesNotMatch(chatPage, /zoom\s*:/);
	assert.doesNotMatch(chatPage, /width:\s*80%;/);
	assert.doesNotMatch(chatPage, /height:\s*80vh;/);
});

test("移动端附件预览不会挤出发送按钮", () => {
	assert.match(messageComposer, /\.composer-attachment\s*{[^}]*min-width:\s*0;/s);
	assert.match(messageComposer, /\.composer-row\s*{[^}]*min-width:\s*0;/s);
	assert.match(messageComposer, /\.composer-btn,\s*\.composer-send\s*{[^}]*flex-shrink:\s*0;/s);
	assert.match(attachmentStyles, /\.pending-attachment\s*{[^}]*width:\s*100%;[^}]*min-width:\s*0;/s);
	assert.match(attachmentStyles, /\.pending-attachment__name\s*{[^}]*min-width:\s*0;[^}]*text-overflow:\s*ellipsis;/s);
});

test("移动端前台滚动区允许纵向触摸滑动", () => {
	assert.match(conversationList, /\.sidebar-list\s*{[^}]*overflow-y:\s*auto;[^}]*touch-action:\s*pan-y;/s);
	assert.match(chatPage, /\.chat-messages\s*{[^}]*overflow-y:\s*auto;[^}]*touch-action:\s*pan-y;/s);
	assert.match(mobileDrawer, /\.mobile-navigation-drawer\s*{[^}]*overflow-y:\s*auto;[^}]*touch-action:\s*pan-y;/s);
});

test("移动端聊天页只显示会话列表或当前聊天中的一个视图", () => {
	assert.match(chatPage, /'chat-layout--mobile-list': isMobileViewport && mobileView === 'list'/);
	assert.match(chatPage, /'chat-layout--mobile-chat': isMobileViewport && mobileView === 'chat'/);
	assert.match(
		chatPage,
		/\.chat-layout--mobile-list \.chat-main,\s*\.chat-layout--mobile-chat \.left-sidebar\s*{\s*display:\s*none;/s,
	);
	assert.match(chatPage, /class="chat-header__back"/);
	assert.match(chatPage, /@click="returnToMobileConversationList"/);
});

test("移动端主要操作保留四十四像素触控区域且文字发送按钮可自然扩展", () => {
	assert.match(chatPage, /\.mobile-menu-action\s*{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
	assert.match(chatPage, /\.chat-header__back\s*{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
	assert.match(chatPage, /\.chat-header__button\s*{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
	assert.match(messageComposer, /\.composer-btn,\s*\.composer-send\s*{[^}]*height:\s*44px;/s);
	assert.match(messageComposer, /\.composer-send\s*{[^}]*width:\s*auto;[^}]*min-width:\s*(?:44|[5-9]\d)px;/s);
	assert.match(messageComposer, /\.composer-send\s*{[^}]*white-space:\s*nowrap;/s);
	assert.match(messageComposer, /font-size:\s*16px;/);
});

test("窄屏演示导航避开输入区和聊天覆盖层", () => {
	assert.match(
		demoNavigator,
		/bottom:\s*calc\(116px \+ env\(safe-area-inset-bottom\)\);/,
	);
	for (const selector of [
		"body:has(.room-management-layer) .demo-navigator",
		"body:has(.composer-rich-editor) .demo-navigator",
		"body:has(.composer-attachment) .demo-navigator",
		"body:has(.composer-reply) .demo-navigator",
	]) {
		assert.ok(demoNavigator.includes(selector), `演示导航缺少避让规则：${selector}`);
	}
});

test("演示 Star 入口保留安全外链、无障碍标签与窄屏触控区域", () => {
	assert.match(demoNavigator, /class="demo-navigator__star"[^>]*href="https:\/\/github\.com\/aozorae\/Edgechat"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*:title="t\('demo\.star'\)"[^>]*:aria-label="t\('demo\.star'\)"/s);
	assert.match(demoNavigator, /<Star[^>]*aria-hidden="true"/);
	assert.match(getStyleRule(demoNavigator, ".demo-navigator__star:focus-visible"), /outline:\s*2px solid/);
	const mobileStyles = demoNavigator.slice(demoNavigator.indexOf("@media (max-width: 640px)"));
	assert.match(getStyleRule(mobileStyles, ".demo-navigator__star"), /width:\s*44px;\s*height:\s*44px;/);
	assert.match(getStyleRule(mobileStyles, ".demo-navigator__star span"), /display:\s*none;/);
});

test("聊天侧栏跟随全屏根节点且不污染后台根节点", () => {
	for (const selector of [
		".left-sidebar",
		".right-sidebar",
		".room-management-sidebar",
	]) {
		assert.match(getStyleRule(chatPage, selector), /height:\s*100%;/);
	}

	assert.doesNotMatch(chatPage, /(?:html|body|#app|\.admin-page)\s*{[^}]*zoom:/s);
});

test("桌面侧栏提供明确的个人设置入口并保留移动端入口", () => {
	const sidebar = chatPage.slice(chatPage.indexOf('<aside class="right-sidebar">'), chatPage.indexOf('<aside class="left-sidebar">'));
	assert.match(sidebar, /<button[^>]*class="[^"]*right-sidebar-action--settings[^>]*:data-tooltip="t\('nav\.personalSettings'\)"[^>]*:aria-label="t\('nav\.personalSettings'\)"[^>]*@click="openSettings"\s*>\s*<Settings :size="20" aria-hidden="true" \/>\s*<span class="right-sidebar-action__label">\{\{ t\('nav\.personalSettings'\) \}\}<\/span>/s);
	assert.match(chatPage, /function openSettings\(\) \{ router\.push\('\/settings'\); \}/);
	assert.match(getStyleRule(chatPage, ".right-sidebar-action--settings .right-sidebar-action__label"), /white-space:\s*normal;/);
	assert.match(sidebar, /class="right-sidebar-user tooltip"/);
	assert.match(mobileDrawer, /@click="emit\('settings'\)"/);
	assert.match(chatPage, /@settings="navigateFromMobileDrawer\(openSettings\)"/);
});

	test("桌面端管理后台入口在图标下方显示文字", () => {
		assert.match(chatPage, /class="right-sidebar-action right-sidebar-action--admin tooltip"/);
		assert.match(chatPage, /<span class="right-sidebar-action__label">\{\{ t\('nav\.admin'\) \}\}<\/span>/);
	assert.match(chatPage, /\.right-sidebar-action--admin\s*{[^}]*flex-direction:\s*column;/s);
		assert.match(chatPage, /\.right-sidebar-action__label\s*{[^}]*font-size:\s*11px;/s);
});

	test("GitHub 仓库入口位于添加人员左侧并复用相同按钮尺寸", () => {
		const githubLink = chatPage.indexOf('href="https://github.com/aozorae/Edgechat"');
		const addConversation = chatPage.indexOf(':title="t(\'chat.addPeople\')"');
	assert.notEqual(githubLink, -1);
	assert.ok(githubLink < addConversation);
	assert.match(chatPage, /src="\/github\.svg"/);
	assert.match(chatPage, /rel="noopener noreferrer"/);

	const headerAction = getStyleRule(chatPage, ".header-action");
		assert.match(headerAction, /flex:\s*0 0 var\(--chat-control\);/);
		assert.match(headerAction, /width:\s*var\(--chat-control\);/);
		assert.match(headerAction, /height:\s*var\(--chat-control\);/);
	});

	test("外观和语言切换入口位于聊天页右上区域且移动端保持可达", () => {
		const preferences = readFileSync(new URL("../frontend/src/components/ui/HeaderPreferences.vue", import.meta.url), "utf8");
		assert.match(preferences, /appearance-toggle[\s\S]*<LanguageSwitch \/>/);
		assert.match(mobileDrawer, /<HeaderPreferences \/>/);
		assert.doesNotMatch(chatPage, /right-sidebar-action--language/);
		assert.match(chatPage, /<HeaderPreferences class="chat-header__language-switch" \/>/);
		assert.match(chatPage, /<HeaderPreferences class="chat-empty__language-switch" \/>/);
		assert.match(chatPage, /<HeaderPreferences class="mobile-language-switch" \/>/);
		assert.match(chatPage, /\.chat-empty__language-switch\s*{[^}]*position:\s*absolute;[^}]*right:\s*16px;/s);
		});

test("聊天页面通过专用组件编排会话列表和消息输入区", () => {
	assert.match(chatPage, /<ConversationList/);
	assert.match(chatPage, /:is-room-muted="isRoomMuted"/);
	assert.match(chatPage, /<MessageComposer/);
	assert.match(chatPage, /v-model="composerText"/);
	assert.match(chatPage, /@upload="uploadAttachment"/);
});

test("消息输入区常驻独立的文字发送和语音按钮", () => {
	assert.match(messageComposer, /class="[^"]*composer-voice[^"]*"[\s\S]*class="composer-send"/);
	assert.match(messageComposer, /class="composer-send"[\s\S]*\{\{ t\('chat\.send'\) \}\}/);
	assert.doesNotMatch(
		messageComposer,
		/v-(?:if|else-if)="[^"]*modelValue[^"]*"[^>]*class="composer-(?:voice|send)"/,
	);
});

test("输入法 Enter 不发送，原生权限拒绝可打开设置且设置失败有专用错误", () => {
	assert.match(
		messageComposer,
		/if \(composing\.value \|\| event\.isComposing \|\| event\.keyCode === 229\) return;/,
	);
	assert.match(messageComposer, /@compositionstart="composing = true"/);
	assert.match(messageComposer, /@compositionend="composing = false"/);
	assert.match(messageComposer, /error\?\.message === "native_microphone_permission_denied"/);
	assert.match(messageComposer, /showPermissionSettings\.value = isCapacitorAndroid && permissionDenied;/);
	assert.match(messageComposer, /recordingError\.value = t\("voice\.settingsFailed"\);/);
});
