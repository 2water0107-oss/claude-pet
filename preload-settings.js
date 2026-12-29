const { contextBridge, ipcRenderer } = require('electron');
// 이 창에 꼭 필요한 기능만 화면 코드에 열어 줍니다 (창마다 preload 파일이 따로 있음)
const on = (ch, cb) => ipcRenderer.on(ch, (_e, ...a) => cb(...a));
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const snd = (ch) => (...a) => ipcRenderer.send(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  onLanguageChanged: (cb) => on('language-changed', cb), onThemeChanged: (cb) => on('theme-changed', cb),
  onSection: (cb) => on('settings-section', cb), onAiStatus: (cb) => on('ai-status', cb), onMcpChanged: (cb) => on('mcp-changed', cb),
  onKeysChanged: (cb) => on('keys-changed', cb), onSkillsChanged: (cb) => on('skills-changed', cb),
  toggleFull: inv('settings:full'), aiStatus: inv('ai:status'), aiTest: inv('ai:test'), resetChat: inv('chat:reset'), chatSizeReset: inv('chat:size-reset'),
  keysList: inv('keys:list'), keysAdd: inv('keys:add'), keysRemove: inv('keys:remove'), keysMove: inv('keys:move'), keysRename: inv('keys:rename'), keysReset: inv('keys:reset'),
  getSettings: inv('settings:get'), saveSettings: inv('settings:save'), dataClear: inv('data:clear'), diag: inv('diag:run'),
  migFind: inv('migrate:find'), migPick: inv('migrate:pick'), migPreview: inv('migrate:preview'), migApply: inv('migrate:apply'),
  relaunch: inv('app:relaunch'), settingsExport: inv('settings:export'),
  mcpSearch: inv('mcp:search'), mcpInspect: inv('mcp:inspect'), mcpPreview: inv('mcp:preview'), mcpServers: inv('mcp:servers'), mcpAdd: inv('mcp:add'),
  mcpToggle: inv('mcp:toggle'), mcpRemove: inv('mcp:remove'), mcpMaster: inv('mcp:master'),
  gStatus: inv('google:status'), gClient: inv('google:client'), gImport: inv('google:import'), gSetup: inv('google:setup'),
  gLogin: inv('google:login'), gApply: inv('google:apply'), gCancel: inv('google:cancel'), gLogout: inv('google:logout'), gForget: inv('google:forget'),
  notifyGet: inv('notify:get'), notifySave: inv('notify:save'), notifyTest: inv('notify:test'), notifyState: inv('notify:state'), notifyDnd: inv('notify:dnd'),
  notifyHistory: inv('notify:history'), notifyClear: inv('notify:clear'),
  skillsList: inv('skills:list'), skillsSave: inv('skills:save'), skillsTest: inv('skills:test'), skillsTriggers: inv('skills:triggers'),
  skillsCustomList: inv('skills:custom-list'), skillsCustomSave: inv('skills:custom-save'), skillsCustomRemove: inv('skills:custom-remove'),
  skillsCustomRun: inv('skills:custom-run'), skillsImport: inv('skills:import'),
  hotkeysGet: inv('hotkeys:get'), hotkeysSet: inv('hotkeys:set'),
  fsStatus: inv('fs:status'), fsGet: inv('fs:get'), fsSave: inv('fs:save'), fsPickDb: inv('fs:pick-db'), fsSearch: inv('fs:search'), fsOpen: inv('fs:open'), fsReveal: inv('fs:reveal'), fsLaunch: inv('fs:launch'), fsQuick: inv('fs:quick'),
  appInfo: inv('app:info'), openData: inv('app:open-data'), openLog: inv('app:open-log'), copyText: snd('copy:text'),
});
