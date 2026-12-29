const { contextBridge, ipcRenderer } = require('electron');
// 이 창에 꼭 필요한 기능만 화면 코드에 열어 줍니다 (창마다 preload 파일이 따로 있음)
const on = (ch, cb) => ipcRenderer.on(ch, (_e, ...a) => cb(...a));
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const snd = (ch) => (...a) => ipcRenderer.send(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  onLanguageChanged: (cb) => on('language-changed', cb), onThemeChanged: (cb) => on('theme-changed', cb),
  onShowTab: (cb) => on('show-tab', cb), onNewChat: (cb) => on('new-chat', cb), onAiStatus: (cb) => on('ai-status', cb),
  onToolLog: (cb) => on('tool-log', cb), onTimerTick: (cb) => on('timer-tick', cb), onTimerDone: (cb) => on('timer-done', cb),
  onAlarmFired: (cb) => on('alarm-fired', cb), onMigrateFound: (cb) => on('migrate-found', cb), onLayout: (cb) => on('overlay-layout', cb),
  onNotify: (cb) => on('notify', cb), onPanelShown: (cb) => on('panel-shown', cb), onPomoState: (cb) => on('pomo-state', cb), onSkillsChanged: (cb) => on('skills-changed', cb),
  panelReady: snd('panel:ready'), panelClose: snd('panel:close'), panelResize: inv('panel:resize'), panelFull: inv('panel:full'), chatSizeReset: inv('chat:size-reset'),
  openSettings: snd('settings:open'), petAct: inv('pet:act'), petReact: snd('pet:react'), copyText: snd('copy:text'),
  setTip: snd('tray-tip'), notify: (title, body) => ipcRenderer.send('notify', { title, body }),
  addon: inv('addon'), onAddon: (cb) => on('addon-event', cb),
  ask: inv('ask'), askCancel: snd('ask-cancel'), aiStatus: inv('ai:status'),
  chatLoad: inv('chat:load'), chatSave: inv('chat:save'), resetChat: inv('chat:reset'),
  getSettings: inv('settings:get'), saveSettings: inv('settings:save'),
  timerStart: inv('timer:start'), timerCancel: inv('timer:cancel'), timerStatus: inv('timer:status'),
  stateGet: inv('state:get'), stateStopwatch: snd('state:stopwatch'),
  stats: inv('stats:get'),
  clipList: inv('clip:list'), clipClear: inv('clip:clear'), clipRemove: inv('clip:remove'), clipCopy: inv('clip:copy'),
  notesList: inv('notes:list'), notesAdd: inv('notes:add'), notesRemove: inv('notes:remove'), launch: inv('launch'),
  todosList: inv('todos:list'), todosAdd: inv('todos:add'), todosToggle: inv('todos:toggle'), todosRemove: inv('todos:remove'), todosClearDone: inv('todos:clear-done'),
  alarmsList: inv('alarms:list'), alarmsAdd: inv('alarms:add'), alarmsRemove: inv('alarms:remove'), filesFind: inv('files:find'), filesUndo: inv('files:undo'),
  notifyState: inv('notify:state'), notifyHistory: inv('notify:history'), notifyClear: inv('notify:clear'), notifyRead: inv('notify:read'), notifyDnd: inv('notify:dnd'),
  skillsList: inv('skills:list'), skillsSave: inv('skills:save'), skillsRunByName: inv('skills:run-by-name'), skillsCustomList: inv('skills:custom-list'), skillsCustomRun: inv('skills:custom-run'),
  clipAi: inv('clip:ai'), pomoState: inv('pomo:state'), pomoCmd: inv('pomo:cmd'),
  fsStatus: inv('fs:status'), fsGet: inv('fs:get'), fsSearch: inv('fs:search'), fsOpen: inv('fs:open'), fsReveal: inv('fs:reveal'), fsLaunch: inv('fs:launch'), fsQuick: inv('fs:quick'),
});
