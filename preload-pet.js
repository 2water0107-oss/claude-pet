const { contextBridge, ipcRenderer } = require('electron');
// 이 창에 꼭 필요한 기능만 화면 코드에 열어 줍니다 (창마다 preload 파일이 따로 있음)
const on = (ch, cb) => ipcRenderer.on(ch, (_e, ...a) => cb(...a));
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const snd = (ch) => (...a) => ipcRenderer.send(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  onLanguageChanged: (cb) => on('language-changed', cb),
  onCursor: (cb) => on('cursor', cb), onPetState: (cb) => on('pet-state', cb), onPetFace: (cb) => on('pet-face', cb),
  onPetStyle: (cb) => on('pet-style', cb), onPetEyes: (cb) => on('pet-eyes', cb), onPetThink: (cb) => on('pet-think', cb),
  onPetReact: (cb) => on('pet-react', cb), onPetBadge: (cb) => on('pet-badge', cb), onPanelOpen: (cb) => on('panel-open', cb),
  onPetDock: (cb) => on('pet-dock', cb), dockOut: snd('pet:dock-out'),
  moveTo: (x, y) => ipcRenderer.send('move-to', { x, y }),
  petGrab: snd('pet-grab'), petRelease: snd('pet-release'), setIgnore: snd('set-ignore'), petMenu: snd('pet-menu'), petClick: snd('pet:click'),
  batteryReport: snd('pet:battery'), getSettings: inv('settings:get'),
});
