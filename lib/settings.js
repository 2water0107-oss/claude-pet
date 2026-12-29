// 설정 저장. 비밀 값(API 키, MCP 키)은 윈도우 암호화(safeStorage)로만 디스크에 저장합니다.
// 암호화를 쓸 수 없으면 디스크에 평문으로 남기지 않고, 이번 실행 동안만 메모리에 보관합니다.
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const defaults = {
  language: 'en',                 // ko | en (설정 화면 표시 언어)
  mode: 'auto',                    // auto | cli | api | gemini | (OpenAI 호환 서비스 이름)
  model: 'claude-haiku-5-5',       // Claude API 모델
  geminiModel: 'gemini-2.5-flash', // Gemini 모델
  oaModels: {}, customUrl: '',     // OpenAI 호환 서비스별 모델 / '직접 입력' 서비스 주소
  chatW: 360, chatH: 430,          // 대화창 크기(끌어서 조절)
  alwaysOnTop: true, autoWalk: true, gravity: true,
  edgeDock: true,                  // 캐릭터를 화면 왼쪽/오른쪽 벽에 붙이면 벽 안쪽으로 숨고 화살표만 남김
  clipOn: false,                   // 클립보드 기록: 기본 꺼짐
  breakOn: false, breakMin: 30,
  redact: true,                    // AI에 보내기 전 개인정보 가리기
  saveChat: true,                  // 대화 기록 저장 (암호화)
  fileTools: true, fileRoots: [],  // 파일 찾기·수정 도구 / 허용 폴더(비면 내 사용자 폴더)
  mcpServers: [], mcpOn: true, mcpConfirm: 'write',   // all | write | never
  claudeKeys: [], geminiKeys: [],   // 등록한 API 키 목록(이름·끝 4자리만. 키 자체는 암호화 금고에)
  vault: {}, pos: null, notes: [],
  todos: [], alarms: [],           // 할 일 / 알람
  petColor: '#d97757', petItems: [],   // 캐릭터 색 / 걸친 소품
  eyeGap: 4, eyeDy: 0,             // 눈 간격(양쪽으로 벌어지는 칸 수, -8~8) / 눈 높이(-8~8)
  google: { email: '', services: [] },   // 구글 계정 연결 상태(토큰은 암호화 금고)
  theme: 'dark',                   // dark(다크) | light(화이트) | system(윈도우 설정 따라가기)
  notify: {
    on: true, dnd: false, dndUntil: 0, quiet: { on: false, from: '22:00', to: '07:00' }, sound: true, speak: false, ttl: 12, toast: 'hidden',
    place: 'bottom-right',         // 알림이 뜨는 곳: pet(캐릭터 옆) | bottom-right | bottom-left | top-right | top-left | top-center (화면 구석)
    snoozeMin: 10,                 // 알림의 '다시 알림(스누즈)' 버튼 시간(분). 0 이면 버튼 숨김
    soundType: 'chime', volume: 60,   // 알림 소리 종류 / 크기(0~100)
    allow: [],                     // 방해 금지 중에도 알릴 스킬 id 목록
    autoQuiet: false,              // 전체화면(게임·영상)·발표 중에는 자동 방해 금지 (Windows)
    focusQuiet: true,              // 포모도로 '집중' 중에는 자동 방해 금지
  },
  skills: {}, customSkills: [],    // 스킬: 내장 스킬별 설정 / 내가 만든·가져온 스킬
  fileSearch: { dbPath: '', mode: 'hybrid', topN: 20 },  // AI 파일 검색 연동 설정
  hotkeys: { chat: 'CommandOrControl+Alt+C', clip: 'CommandOrControl+Alt+V', settings: 'CommandOrControl+Alt+S' },
  ver: 7,
};
let s = { ...defaults };
const session = {};                // 암호화 불가일 때만 쓰는 메모리 보관소
let timer = null;
const file = () => path.join(app.getPath('userData'), 'settings.json');

function encrypt(value) {
  try {
    if (safeStorage.isEncryptionAvailable()) return { enc: true, v: safeStorage.encryptString(value).toString('base64') };
  } catch { /* 암호화 불가 */ }
  return null;
}
function decrypt(o) {
  if (!o || !o.v || !o.enc) return '';
  try { return safeStorage.decryptString(Buffer.from(o.v, 'base64')); } catch { return ''; }
}
const encryptionAvailable = () => { try { return !!safeStorage.isEncryptionAvailable(); } catch { return false; } };

function load() {
  try { s = { ...defaults, ...JSON.parse(fs.readFileSync(file(), 'utf8')) }; }
  catch (e) {
    s = { ...defaults };
    if (e && e.code !== 'ENOENT') { try { fs.copyFileSync(file(), file() + '.broken'); } catch { /* 백업 실패는 무시 */ } }   // 파일이 깨졌으면 지우기 전에 사본을 남김
  }
  for (const k of ['todos', 'alarms', 'notes', 'petItems']) if (!Array.isArray(s[k])) s[k] = [];
  if (!s.vault || typeof s.vault !== 'object') s.vault = {};
  if (!s.oaModels || typeof s.oaModels !== 'object') s.oaModels = {};
  for (const k of ['notify', 'hotkeys', 'fileSearch']) s[k] = { ...defaults[k], ...(s[k] && typeof s[k] === 'object' ? s[k] : {}) };   // 새로 생긴 항목은 기본값으로 채움
  s.notify.quiet = { ...defaults.notify.quiet, ...(s.notify.quiet || {}) };
  s.notify.allow = Array.isArray(s.notify.allow) ? s.notify.allow.filter((x) => typeof x === 'string').slice(0, 30) : [];
  if (!['dark', 'light', 'system'].includes(s.theme)) s.theme = 'dark';
  if (!s.skills || typeof s.skills !== 'object') s.skills = {};
  if (!Array.isArray(s.customSkills)) s.customSkills = [];
  if (s.breakOn && !(s.skills.habits && s.skills.habits.on)) s.skills.habits = { ...(s.skills.habits || {}), on: true, stretch: true, stretchMin: Number(s.breakMin) || 30 };   // 예전 '휴식 알림'을 습관 알림으로 이어받음
  s.breakOn = false; s.ver = 7;
  if (s.groqModel) { s.oaModels.groq = s.oaModels.groq || s.groqModel; delete s.groqModel; }   // 예전 설정 이전
  // 예전 버전의 평문/개별 키를 금고로 옮기고, 평문은 디스크에서 지움
  for (const k of ['apiKey', 'geminiKey']) {
    const o = s[k]; delete s[k];
    if (o && o.v && !s.vault[k]) { const val = o.enc ? decrypt(o) : o.v; if (val) putSecret(k, val); }
  }
  for (const [k, o] of Object.entries(s.vault)) {          // 평문으로 남은 항목이 있으면 암호화하거나 제거
    if (o && o.enc === false) { const e = encrypt(o.v); if (e) s.vault[k] = e; else { session[k] = o.v; delete s.vault[k]; } }
  }
  flush();
}
function flush() {
  clearTimeout(timer); timer = null;
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(s, null, 2), { mode: 0o600 });
  } catch (e) { console.error('설정 저장 실패', e); }
}
function save() { clearTimeout(timer); timer = setTimeout(flush, 300); }   // 잦은 저장을 모아서 한 번에

// ── 비밀 값 ──
function putSecret(key, value) {
  delete s.vault[key]; delete session[key];
  if (!value) return { persisted: true };
  const e = encrypt(value);
  if (e) { s.vault[key] = e; return { persisted: true }; }
  session[key] = value;           // 디스크에는 남기지 않음
  return { persisted: false };
}
function getSecret(key) { return session[key] || decrypt(s.vault[key]); }
const hasSecret = (key) => !!getSecret(key);
const secretPersisted = (key) => !!s.vault[key];

module.exports = {
  get: () => s, defaults, load, save, flush, encrypt, decrypt, encryptionAvailable,
  putSecret, getSecret, hasSecret, secretPersisted,
  setSecret: (k, v) => putSecret(k, v),          // 예전 이름 호환
  reset() { s = { ...defaults, notify: { ...defaults.notify, allow: [], quiet: { ...defaults.notify.quiet } }, hotkeys: { ...defaults.hotkeys }, fileSearch: { ...defaults.fileSearch }, skills: {}, customSkills: [], vault: {}, mcpServers: [], notes: [], todos: [], alarms: [], claudeKeys: [], geminiKeys: [], google: { email: '', services: [] }, pos: s.pos }; for (const k of Object.keys(session)) delete session[k]; flush(); },
};
