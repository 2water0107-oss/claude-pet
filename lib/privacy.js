// 개인정보 가리기: AI 서비스로 보내기 전에 민감한 값을 자리표시자로 바꿉니다.
const luhn = (d) => {
  let sum = 0, alt = false;
  for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } sum += n; alt = !alt; }
  return sum % 10 === 0;
};
const RULES = [
  { kind: 'API 키', re: /\b(?:sk-ant-[\w-]{20,}|sk-[A-Za-z0-9_-]{20,}|AIza[\w-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[\w]{30,}|xox[baprs]-[\w-]{10,}|AKIA[0-9A-Z]{16})\b/g, to: '[API키]' },
  { kind: '비밀번호', re: /((?:비밀번호|패스워드|password|passwd|pwd)\s*(?:은|는|:|=|이)?\s*)(\S{4,})/gi, to: '$1[비밀번호]' },
  { kind: '주민등록번호', re: /\b\d{6}[-\s]?[1-4]\d{6}\b/g, to: '[주민번호]' },
  { kind: '카드번호', re: /\b(?:\d[ -]?){12,18}\d\b/g, to: '[카드번호]', check: (m) => { const d = m.replace(/\D/g, ''); return d.length >= 13 && d.length <= 19 && luhn(d); } },
  { kind: '이메일', re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, to: '[이메일]' },
  { kind: '전화번호', re: /\b0(?:1[016-9]|2|[3-6][1-5])[-.\s]?\d{3,4}[-.\s]?\d{4}\b/g, to: '[전화번호]' },
];

function redact(text) {
  let out = String(text), count = 0;
  const kinds = new Set();
  for (const r of RULES) {
    out = out.replace(r.re, (...a) => {
      if (r.check && !r.check(a[0])) return a[0];
      count++; kinds.add(r.kind);
      return r.to.replace(/\$(\d)/g, (_, i) => a[+i] || '');
    });
  }
  return { text: out, count, kinds: [...kinds] };
}

module.exports = { redact };
