// 날씨 알림 (Open-Meteo: 키 없이 무료). 매일 정해진 시각에 요약 + 곧 비가 오면 우산 알림
'use strict';
const { fill } = require('./util');

const WMO = { 0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림', 45: '안개', 48: '안개', 51: '가랑비', 53: '이슬비', 55: '이슬비', 56: '언 이슬비', 57: '언 이슬비', 61: '비', 63: '비', 65: '강한 비', 66: '얼음비', 67: '얼음비', 71: '눈', 73: '눈', 75: '많은 눈', 77: '싸락눈', 80: '소나기', 81: '소나기', 82: '강한 소나기', 85: '소낙눈', 86: '소낙눈', 95: '뇌우', 96: '우박 동반 뇌우', 99: '우박 동반 뇌우' };
const icon = (c) => (c === 0 || c === 1 ? '☀️' : c === 2 ? '🌤' : c === 3 ? '☁️' : c === 45 || c === 48 ? '🌫' : c >= 95 ? '⛈' : c >= 71 && c <= 86 && c !== 80 && c !== 81 && c !== 82 ? '❄️' : '🌧');

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`날씨 서버 오류 (${r.status})`);
  return r.json();
}
async function geocode(city, cache) {
  const key = 'geo:' + city;
  if (cache && cache.get(key)) return cache.get(key);
  const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=ko`);
  const g = j.results && j.results[0];
  if (!g) throw new Error(`"${city}" 도시를 찾지 못했습니다. 다른 이름(예: Seoul)으로 입력해 보십시오.`);
  const v = { lat: g.latitude, lon: g.longitude, name: g.name };
  if (cache) cache.set(key, v);
  return v;
}
// 현재 · 오늘 · 앞으로 몇 시간의 강수확률
async function fetchWeather(city, cache) {
  const g = await geocode(city, cache);
  const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&current=temperature_2m,apparent_temperature,weather_code&hourly=precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`);
  const cur = j.current || {}, d = j.daily || {};
  const nowIso = (cur.time || '').slice(0, 13);
  const idx = Math.max(0, (j.hourly.time || []).findIndex((t) => t.slice(0, 13) >= nowIso));
  const next = (j.hourly.precipitation_probability || []).slice(idx, idx + 4);
  const w = {
    city: g.name, code: cur.weather_code, text: WMO[cur.weather_code] || '알 수 없음', icon: icon(cur.weather_code),
    temp: Math.round(cur.temperature_2m), feels: Math.round(cur.apparent_temperature),
    min: Math.round(d.temperature_2m_min[0]), max: Math.round(d.temperature_2m_max[0]), rainToday: d.precipitation_probability_max[0] || 0,
    rainNext: Math.max(0, ...next.filter((x) => x != null)),
  };
  w.summary = `${w.city} ${w.text}, 지금 ${w.temp}° (체감 ${w.feels}°) · 오늘 ${w.min}°~${w.max}° · 강수확률 ${w.rainToday}%`;
  return w;
}

module.exports = {
  id: 'weather', name: '날씨 알림', icon: '🌤', needs: null,
  desc: '매일 정한 시각에 날씨를 알려 주고, 곧 비가 올 것 같으면 우산을 챙기라고 알려 줍니다. (Open-Meteo, 키 필요 없음)',
  fields: [
    { key: 'city', label: '도시 이름', type: 'text', def: '서울', hint: '한글 또는 영어 (예: 수원, Busan, Tokyo)' },
    { key: 'daily', label: '매일 날씨 알려 주기', type: 'bool', def: true },
    { key: 'at', label: '알릴 시각', type: 'time', def: '08:00' },
    { key: 'rainAlert', label: '곧 비가 올 것 같으면 알리기', type: 'bool', def: true },
    { key: 'rainPct', label: '비 알림 기준 (강수확률 %)', type: 'number', def: 60, min: 30, max: 100 },
  ],
  fetchWeather,
  create(ctx) {
    const geo = new Map();
    async function show(test) {
      const c = ctx.cfg(); const w = await fetchWeather(c.city, geo);
      ctx.shared.weather = w;
      const lines = [w.summary];
      if (w.rainToday >= c.rainPct || w.rainNext >= c.rainPct) lines.push('☔ 우산을 챙기십시오.');
      else if (w.min <= 0) lines.push('🧣 춥습니다. 따뜻하게 입으십시오.');
      else if (w.max >= 30) lines.push('🥵 덥습니다. 물을 자주 드십시오.');
      ctx.notify({ title: `${w.icon} 날씨`, lines, key: test ? undefined : 'weather-daily', ttl: 15000 });
      return w;
    }
    async function rainCheck() {
      const c = ctx.cfg(); if (!c.rainAlert) return;
      const w = await fetchWeather(c.city, geo); ctx.shared.weather = w;
      ctx.setStatus('ok', `${w.summary}`);
      const last = ctx.state.get('rainAt', 0);
      if (w.rainNext >= c.rainPct && Date.now() - last > 6 * 3600000) {
        ctx.state.set('rainAt', Date.now());
        ctx.notify({ title: '☔ 비 소식', lines: [`${w.city}에 앞으로 몇 시간 안에 비가 올 수 있습니다. (강수확률 ${w.rainNext}%)`, '우산을 챙기십시오.'], key: 'weather-rain', level: 'warn' });
      }
    }
    return {
      start() {
        ctx.setStatus('wait', '확인 준비 중…');
        if (ctx.cfg().daily) ctx.at(ctx.cfg().at, () => show(false).then((w) => ctx.setStatus('ok', w.summary)), { catchUp: 180 });
        ctx.every(30 * 60000, rainCheck);
      },
      stop() {},
      async test() { try { const w = await show(true); return { ok: true, text: w.summary }; } catch (e) { return { ok: false, text: String(e.message || e) }; } },
    };
  },
};
