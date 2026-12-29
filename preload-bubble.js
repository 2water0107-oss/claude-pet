const { contextBridge, ipcRenderer } = require('electron');
// 이 창에 꼭 필요한 기능만 화면 코드에 열어 줍니다 (창마다 preload 파일이 따로 있음)
const on = (ch, cb) => ipcRenderer.on(ch, (_e, ...a) => cb(...a));
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const snd = (ch) => (...a) => ipcRenderer.send(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  onLanguageChanged: (cb) => on('language-changed', cb), onThemeChanged: (cb) => on('theme-changed', cb),
  onAdd: (cb) => on('bubble-add', cb), onClear: (cb) => on('bubble-clear', cb), onLayout: (cb) => on('overlay-layout', cb),
  getSettings: inv('settings:get'),
  ready: snd('bubble:ready'), size: snd('bubble:size'), gone: snd('bubble:gone'), action: snd('bubble:action'), snooze: snd('bubble:snooze'),
});
