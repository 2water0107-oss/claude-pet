// Full application i18n wiring regression tests.
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
for (const page of ['settings.html', 'chat.html', 'index.html', 'bubble.html']) {
  const html = read(page);
  assert(html.includes('data-i18n-page='), `${page} must identify its page`);
  assert(html.includes('src="i18n.js"'), `${page} must load the shared translator`);
}
for (const preload of ['preload-settings.js', 'preload-panel.js', 'preload-pet.js', 'preload-bubble.js']) {
  const code = read(preload);
  assert(code.includes('onLanguageChanged'), `${preload} must receive live language updates`);
}
assert(read('preload-bubble.js').includes("getSettings: inv('settings:get')"), 'bubble window must read saved language');
assert(read('main.js').includes('broadcastLanguage(s.language)'), 'language changes must be broadcast');
assert(read('main.js').includes('const mainText ='), 'native dialog text must use the selected language');
assert(read('main.js').includes("tr('거부', 'Deny')"), 'native confirmation buttons must be localized');
assert(read('lib/google.js').includes("settings.get().language === 'en'"), 'Google OAuth callback page must follow the app language');
assert(read('chat.js').includes("noI18n = (kind === 'user' || kind === 'bot')"), 'user and AI conversation content must remain unchanged by default');
assert(read('panels.js').includes("pet.addMsg('bot', r, true, false)"), 'system-generated tool results must be translated');
assert(read('chat.js').includes('GREETING_EN'), 'chat greeting must use the selected language');
assert(read('i18n.js').includes('window.appI18n.ready = ready'), 'renderer must expose language bootstrap readiness');
assert(read('panels.js').includes("!['app', 'timer', 'alarm', 'system'].includes(h.source)"), 'external notification history must remain unchanged');
assert(read('bubble.js').includes("!['app', 'timer', 'alarm', 'system'].includes(card.source)"), 'external notification content must remain unchanged');
const pkg = JSON.parse(read('package.json'));
assert(pkg.build.files.includes('i18n.js'), 'packaged app must include the translator');
assert(read('build-exe.bat').includes('fx.js i18n.js theme.js sound.js index.html'), 'portable fallback build must include the translator, theme and sound scripts');
assert(read('build-exe.bat').includes('settings.css theme.css package.json'), 'portable fallback build must include theme.css');
const i18n = read('i18n.js');
for (const phrase of ['Claude Pet Chat', 'Clipboard AI', 'Start stopwatch', 'Settings']) assert(i18n.includes(phrase), `missing expected translation ${phrase}`);
console.log('Full app i18n wiring OK');
