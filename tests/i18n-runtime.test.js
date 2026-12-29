// Verify real dictionary lookups and persistent language switching bootstrap.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
let languageListener = null;
const sendText = { nodeType: 3, nodeValue: '보내기', parentElement: { closest: () => null } };
const personalText = { nodeType: 3, nodeValue: '개인정보', parentElement: { closest: () => null } };
const document = {
  documentElement: { dataset: { i18nPage: 'chat' }, lang: 'ko' },
  body: { nodeType: 1, dataset: {}, childNodes: [sendText, personalText], matches: () => false, hasAttribute: () => false },
  title: '',
};
const window = {
  api: {
    getSettings: async () => ({ language: 'en' }),
    onLanguageChanged: (cb) => { languageListener = cb; },
  },
};
class MutationObserver { constructor(cb) { this.cb = cb; } observe() {} }
vm.runInNewContext(source, { window, document, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 }, MutationObserver });
(async () => {
  await window.appI18n.ready;
  assert.strictEqual(window.appI18n.getLanguage(), 'en');
  assert.strictEqual(sendText.nodeValue, 'Send', 'visible page text must switch to English');
  assert.strictEqual(personalText.nodeValue, '개인정보', 'short translations must not corrupt longer words');
  assert.strictEqual(window.appI18n.translate('타이머 · 스톱워치'), 'Timer · Stopwatch');
  assert.strictEqual(window.appI18n.translate('보내기'), 'Send');
  assert.strictEqual(window.appI18n.translate('개인정보'), '개인정보', 'short Korean syllables must not be replaced inside other words');
  assert.strictEqual(window.appI18n.translate('분'), 'min');
  assert.strictEqual(window.appI18n.translate('2시간 30분 5초'), '2 hr 30 min 5 sec');
  assert.strictEqual(window.appI18n.translate('켜진 지 1일 2시간 30분'), 'Uptime 1 days 2 hr 30 min');
  assert.strictEqual(window.appI18n.translate('3개 중 2개 연결됨'), '3 of 2 items connected');
  assert.strictEqual(document.title, 'Claude Pet Chat');
  languageListener('ko');
  assert.strictEqual(window.appI18n.getLanguage(), 'ko');
  assert.strictEqual(sendText.nodeValue, '보내기', 'visible page text must restore Korean');
  assert.strictEqual(window.appI18n.translate('보내기'), '보내기');
  console.log('i18n runtime OK');
})().catch((e) => { console.error(e); process.exitCode = 1; });
