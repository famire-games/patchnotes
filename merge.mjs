// 같은 업데이트를 두 번 알린 글만 하나로 합침 (update.mjs 가 씀)
//   예전 규칙 = "버전 번호가 같으면 하나만 남김" → 같은 버전의 핫픽스 · 버그 수정 · 번호 붙은 패치가 줄줄이 지워졌음(원스 휴먼 3.2.3, 소울마스크 1.0 Patch #22~28)
//   지금 규칙 = 원래 제목을 보고 글의 종류를 나눔
//     sep  핫픽스 · 버그 수정 · 밸런스 조정 · #번호 · 점검 · 이벤트 → 다른 소식이므로 합치지 않음
//     (종류와 상관없이, 날짜나 버전이 든 제목까지 똑같은 글이 며칠 안에 또 올라오면 다시 올린 글로 보고 하나만)
//     pre  예고(일정 · 티저 · 미리보기 · 개발 영상)            → 본 글이 나오면 짧은 것만 뺌
//     rel  출시 알림("Out now")                             → 며칠 안에 본 글이 있으면 짧은 것만 뺌
//     main 패치 본 글                                       → 제목이 사실상 같은 글("Update 2.1" · "Update 2.1 Patch Notes")이나 다른 언어 글만 하나로
const DAY = 86400;
export const verOf = t => (t.match(/(?<![\d.])\d+\.\d+(?:\.\d+)*[a-z]?\d*(?![\d.]*%)/i) || [])[0]?.toLowerCase();
const SEP = /hot\s?-?fix|bug\s?-?fix|\bfix(?:es|ed)?\b|compatib|known issue|server issue|compensation|balance (?:adjust|post|change|patch|update)|#\s?\d+|maintenance|downtime|\bevent|giveaway|redeem|coupon|\bcodes?\b|\bsale\b|% off|reward|\bq\s?&\s?a\b|\bfaq\b|핫픽스|버그|수정|밸런스|점검|이벤트|쿠폰|보상|할인/i;
const PRE = /schedule|teaser|preview|coming|arriv(?:es|ing)|to release|releases? on|dev(?:eloper)?'?s?\s+(?:vision|video|blog|diary|update|stream|insight)|livestream|redstream|behind the|highlights? of|overview|what'?s next|sneak peek|roadmap|this month|recap|예고|미리|일정|로드맵|개발자/i;
const REL = /out now|available now|now (?:available|live)|is (?:here|live|out)|has (?:arrived|launched)|begins? today|출시/i;
export const kindOf = t => SEP.test(t) ? 'sep' : PRE.test(t) ? 'pre' : REL.test(t) ? 'rel' : 'main';
const plain = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const sizeOf = i => [i.highlights, i.buffs, i.nerfs, i.fixes].reduce((n, a) => n + (a || []).length, 0) + (i.summary || '').length / 100;
const TEST = /PTB|PTR|PTU|public test|테스트|beta|베타|closed test|work in progress|\bwip\b/i;   // 시험 서버 글은 본 글과 따로
// 제목에 날짜나 버전이 있나 — 없으면("Team Fortress 2 Update Released") 제목이 같아도 매번 다른 패치
const DATED = /\b20\d\d\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\d+\s*월\s*\d+\s*일|\b\d{6,8}\b/i;

// 제목이 사실상 같은가: 짧은 쪽 낱말이 긴 쪽에 다 들어 있고, 긴 쪽에만 있는 숫자가 없음("version 2" 같은 다음 판은 다른 글). 시즌 번호는 빼고 봄
const words = t => new Set(plain(t.replace(/season\s*\d+/ig, ' ')).split(' ').filter(w => w && w !== 'live'));
const cjk = t => /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(t);
function sameTitle(a, b) {
  if (cjk(a) !== cjk(b)) return true;   // 같은 버전을 다른 언어로 올린 글
  let x = words(a), y = words(b); if (x.size > y.size) [x, y] = [y, x];
  return [...x].every(w => y.has(w)) && [...y].every(w => x.has(w) || !/\d/.test(w));
}

// items → 빼도 되는 글들 [{ drop, keep, why }]
export function duplicates(items) {
  const out = [], gone = new Set(), by = new Map();
  for (const i of items) if (typeof i.appid === 'number' && !i.manual) { if (!by.has(i.appid)) by.set(i.appid, []); by.get(i.appid).push(i); }  // 스팀 글만(공식 홈페이지 글은 같은 버전이라도 다른 글)
  const drop = (d, k, why) => { if (gone.has(d) || gone.has(k)) return; gone.add(d); out.push({ drop: d, keep: k, why }); };
  for (const list of by.values()) {
    const L = list.map(i => ({ i, t: i.origTitle || '', v: verOf(i.origTitle || ''), k: kindOf(i.origTitle || ''), p: plain(i.origTitle || ''), test: TEST.test(i.origTitle || ''), n: sizeOf(i) })).sort((a, b) => a.i.date - b.i.date);
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
      const A = L[a], B = L[b], d = (B.i.date - A.i.date) / DAY; if (d > 21) break;   // A 가 먼저 나온 글
      if (A.p === B.p && d <= 3 && (A.v || DATED.test(A.t))) { A.n > B.n ? drop(B.i, A.i, '같은 제목') : drop(A.i, B.i, '같은 제목'); continue; }
      if (!A.v || A.v !== B.v || A.test !== B.test || A.k === 'sep' || B.k === 'sep') continue;
      if (A.k === 'main' && B.k === 'main') { if (d <= 4 && sameTitle(A.t, B.t)) A.n >= B.n ? drop(B.i, A.i, '같은 버전 본 글') : drop(A.i, B.i, '같은 버전 본 글'); continue; }
      const [m, s] = B.k === 'main' ? [B, A] : A.k === 'main' ? [A, B] : B.k === 'rel' && A.k === 'pre' ? [B, A] : [];   // m = 본 글, s = 예고 · 출시 알림
      if (m && s.n < 8 && (s === A || d <= 7)) m.n >= 3 ? drop(s.i, m.i, s.k === 'pre' ? '예고' : '출시 알림') : 0;
    }
  }
  return out;
}
