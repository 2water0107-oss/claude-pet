// 알림 소리: 파일 없이 만든 짧은 소리 4가지 (차임 · 부드럽게 · 종소리 · 톡). 말풍선 창과 설정 창의 '미리듣기'가 함께 씁니다.
(() => {
  'use strict';
  // f: 높이(Hz) · at: 시작(초) · len: 길이(초) · wave: 파형 · g: 상대 크기
  const PATTERNS = {
    chime: [{ f: 880, at: 0, len: 0.14, wave: 'square', g: 1 }, { f: 1175, at: 0.11, len: 0.14, wave: 'square', g: 1 }],
    soft: [{ f: 523, at: 0, len: 0.32, wave: 'sine', g: 1 }, { f: 659, at: 0.16, len: 0.36, wave: 'sine', g: 1 }, { f: 784, at: 0.32, len: 0.5, wave: 'sine', g: 0.9 }],
    bell: [{ f: 1046, at: 0, len: 0.9, wave: 'sine', g: 1 }, { f: 2093, at: 0, len: 0.5, wave: 'sine', g: 0.35 }, { f: 1568, at: 0, len: 0.7, wave: 'sine', g: 0.25 }],
    pop: [{ f: 520, at: 0, len: 0.09, wave: 'triangle', g: 1 }, { f: 780, at: 0.07, len: 0.11, wave: 'triangle', g: 1 }],
  };
  let audio = null;

  function play(type, volume) {
    const v = Number(volume);
    const vol = Math.max(0, Math.min(100, Number.isFinite(v) ? v : 60));
    if (vol === 0) return false;
    const peak = Math.max(0.0002, (vol / 100) * 0.1);      // 60 → 0.06 (예전 기본 소리 크기)
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      audio = audio || new AC();
      if (audio.state === 'suspended') audio.resume();
      const t0 = audio.currentTime;
      for (const n of PATTERNS[type] || PATTERNS.chime) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = n.wave; o.frequency.value = n.f;
        const p = peak * n.g;
        g.gain.setValueAtTime(0.0001, t0 + n.at);
        g.gain.exponentialRampToValueAtTime(p, t0 + n.at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len);
        o.connect(g); g.connect(audio.destination);
        o.start(t0 + n.at); o.stop(t0 + n.at + n.len + 0.02);
      }
      return true;
    } catch { return false; }                              // 소리를 못 내도 알림은 계속
  }
  window.appSound = { play, TYPES: Object.keys(PATTERNS) };
})();
