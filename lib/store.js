// 파일 저장: 대화 기록은 암호화해서, 타이머/스톱워치 상태는 일반 파일로 저장
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const settings = require('./settings');

const p = (n) => path.join(app.getPath('userData'), n);

function readEnc(name) {
  try { return JSON.parse(settings.decrypt(JSON.parse(fs.readFileSync(p(name), 'utf8')))); } catch { return null; }
}
// 암호화할 수 없으면 저장하지 않음 (false 반환)
function writeEnc(name, obj) {
  const e = settings.encrypt(JSON.stringify(obj));
  if (!e) return false;
  try { fs.writeFileSync(p(name), JSON.stringify(e), { mode: 0o600 }); return true; } catch { return false; }
}
function readPlain(name) { try { return JSON.parse(fs.readFileSync(p(name), 'utf8')); } catch { return null; } }
function writePlain(name, obj) { try { fs.writeFileSync(p(name), JSON.stringify(obj), { mode: 0o600 }); } catch { /* 무시 */ } }
function remove(name) { try { fs.unlinkSync(p(name)); } catch { /* 없음 */ } }
function patchState(patch) { writePlain('state.json', { ...(readPlain('state.json') || {}), ...patch }); }

module.exports = { readEnc, writeEnc, readPlain, writePlain, remove, patchState, dir: () => app.getPath('userData') };
