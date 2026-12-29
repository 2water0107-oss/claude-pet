// 오류를 "무슨 일인지 / 원인 / 해결 방법"으로 풀어서 보여 주기
const RULES = [
  [(m) => /ALL_KEYS_REST/.test(m),
    ['등록된 모든 API 키를 지금은 쓸 수 없습니다', '모든 키의 사용 한도가 소진되었거나 키가 거부되었습니다.', '설정 > 연결에서 각 키의 상태와 재시도 시각을 확인하고, 새 키를 추가하거나 한도가 풀릴 때까지 기다리십시오.']],
  [(m, s) => s === 401 || s === 403 || /invalid x-api-key|api key not valid|permission_denied|authentication|unauthorized|API_KEY_INVALID/i.test(m),
    ['API 키가 거부되었습니다', '키가 잘못되었거나 만료·정지되었거나, 해당 모델 사용 권한이 없습니다.', '설정 > 연결에서 키를 다시 확인해 입력하십시오. (AI Studio 키는 AQ. 로 시작하는 전체 문자열을, 그 밖의 키도 앞뒤 빈칸·따옴표 없이 전체를 그대로 복사해야 합니다. 서비스 종류가 맞는지도 확인하십시오.)']],
  [(m, s) => s === 429 || /rate.?limit|quota|RESOURCE_EXHAUSTED|too many requests/i.test(m),
    ['사용 한도를 넘었습니다', '짧은 시간에 요청이 많거나 계정의 사용 한도(크레딧·무료 할당량)가 소진되었습니다.', '잠시 뒤 다시 시도하거나, 해당 서비스 콘솔에서 한도와 결제 상태를 확인하십시오.']],
  [(m, s) => s === 404 || /model.*not found|not found.*model|is not found for API|unknown model|decommissioned/i.test(m),
    ['모델을 찾을 수 없습니다', '설정한 모델 이름이 없거나 더 이상 제공되지 않습니다.', '설정 > 연결에서 모델 이름을 최신 이름으로 바꾸십시오.']],
  [(m, s) => s >= 500 || /overloaded|internal error|service unavailable|bad gateway/i.test(m),
    ['서비스가 일시적으로 불안정합니다', '서비스 쪽 서버가 혼잡하거나 장애 중입니다. 자동으로 다시 시도했지만 실패했습니다.', '몇 분 뒤 다시 시도하십시오.']],
  [(m) => /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ETIMEDOUT|network|getaddrinfo/i.test(m),
    ['인터넷에 연결하지 못했습니다', '네트워크가 끊겼거나 방화벽·프록시·보안 프로그램이 접속을 막고 있을 수 있습니다.', '인터넷 연결을 확인하고, 설정 > 문제 해결에서 진단을 실행하십시오.']],
  [(m) => /timeout|시간이 초과|응답 시간/i.test(m),
    ['응답이 너무 늦습니다', '서버나 도구가 제한 시간 안에 답하지 않았습니다.', '다시 시도하십시오. 반복되면 더 짧게 나누어 요청하거나 연결 방식을 바꿔 보십시오.']],
  [(m) => /claude 명령을 찾을 수 없|claude.*not recognized|claude: command not found/i.test(m),
    ['Claude Code를 찾지 못했습니다', '컴퓨터에 claude 명령이 설치되어 있지 않거나 PATH에 없습니다.', 'Claude Code를 설치하거나, 설정에서 API 키를 입력해 API 방식으로 연결하십시오.']],
  [(m) => /npx.*(not recognized|not found|ENOENT)|'npx'|spawn npx/i.test(m),
    ['npx를 실행하지 못했습니다', 'Node.js가 설치되어 있지 않거나 PATH에 없습니다.', 'https://nodejs.org 에서 Node.js를 설치한 뒤 프로그램을 다시 실행하십시오.']],
  [(m) => /uvx.*(not recognized|not found|ENOENT)|'uvx'|spawn uvx/i.test(m),
    ['uvx를 실행하지 못했습니다', 'Python 도구 uv가 설치되어 있지 않습니다.', 'https://docs.astral.sh/uv 에서 uv를 설치하십시오.']],
  [(m) => /서버가 종료되었습니다/.test(m),
    ['MCP 서버가 시작 직후 종료되었습니다', '패키지 이름·필수 환경변수(API 키)가 잘못되었거나 서버가 이 환경에서 동작하지 않습니다.', '아래 종료 메시지를 확인하고 키 입력값을 다시 확인하십시오.']],
  [(m) => /spawn .* ENOENT|is not recognized|command not found|No such file or directory/i.test(m),
    ['실행할 명령을 찾지 못했습니다', '명령 이름의 철자가 틀렸거나, 해당 프로그램이 설치되어 있지 않습니다.', '철자를 확인하고, 필요한 프로그램(Node.js, uv, 서버 프로그램)을 설치한 뒤 다시 연결하십시오.']],
  [(m) => /EACCES|EPERM|permission denied|access is denied/i.test(m),
    ['권한이 없습니다', '해당 파일·폴더에 접근할 권한이 없거나 다른 프로그램이 사용 중입니다.', '다른 프로그램을 닫거나 접근 가능한 위치의 파일로 시도하십시오.']],
  [(m) => /거부했습니다|blockReason|SAFETY/i.test(m),
    ['답변이 차단되었습니다', '서비스의 안전 정책이 이 요청에 대한 답변을 거부했습니다.', '요청 내용을 바꾸어 다시 시도하십시오.']],
  [(m) => /NO_BACKEND/.test(m),
    ['연결 설정이 없습니다', 'Claude Code와 등록된 API 키 중 쓸 수 있는 것이 없습니다.', '설정 > 연결에서 API 키를 입력하거나 Claude Code를 설치하십시오.']],
];

function explain(e) {
  const m = String((e && e.message) || e || '');
  const s = e && e.status;
  if (e && (e.name === 'AbortError' && e.cancelled)) return { title: '취소했습니다', cause: '', fix: '', cancelled: true };
  if (/^취소했습니다/.test(m)) return { title: '취소했습니다', cause: '', fix: '', cancelled: true };
  for (const [test, [title, cause, fix]] of RULES) if (test(m, s)) return { title, cause, fix, raw: m.slice(0, 300) };
  return { title: '알 수 없는 오류가 발생했습니다', cause: m.slice(0, 200) || '자세한 정보가 없습니다.', fix: '다시 시도하십시오. 계속되면 설정 > 문제 해결에서 진단을 실행하십시오.', raw: m.slice(0, 300) };
}
function format(x) {
  if (x.cancelled) return x.title + '.';
  return `${x.title}\n원인: ${x.cause}\n해결: ${x.fix}` + (x.raw && x.raw !== x.cause && /종료되었습니다/.test(x.title + x.raw) ? `\n상세: ${x.raw}` : '');
}
const text = (e) => format(explain(e));
const oneLine = (e) => { const x = explain(e); return x.cancelled ? x.title : `${x.title} — 원인: ${x.cause} 해결: ${x.fix}`; };

module.exports = { explain, format, text, oneLine };
