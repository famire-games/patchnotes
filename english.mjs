// 한국어 공지를 읽어 오는 게임의 "같은 글 공식 영어판" 찾기 (update.mjs 가 요약 직전에 부름)
// 왜: 한국어 원문만 주고 영어까지 쓰게 하면 AI 가 이름을 지어냄(2026-12-30 와우 · 하스스톤 · 롤 · 원신 · 스타레일 글이 거의 다 그랬음, 스팀 글은 원문이 영어라 괜찮음)
// 못 찾거나 받지 못하면 '' → 예전처럼 한국어만 보고 요약함. 우리 글 번호(gid)로 찾고, 날짜별로 나눈 글은 같은 날짜 구역만 돌려줌
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/158.0' };
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const got = new Map();   // 한 번 도는 동안 같은 주소는 한 번만 받음(와우는 글 하나에 날짜가 여럿)
const load = (u, kind = 'text') => { if (!got.has(u)) got.set(u, fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }).then(r => { if (!r.ok) throw new Error(r.status + ' ' + u); return r[kind](); })); return got.get(u); };
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', trade: '™', reg: '®', times: '×', eacute: 'é', bull: '•' };
export const enText = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&#x([0-9a-f]+);/gi, (m, d) => String.fromCodePoint(parseInt(d, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&([a-z]+);/gi, (m, d) => ENT[d.toLowerCase()] ?? m)
  .replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
// 태그 하나의 안쪽만(글 본문 뒤에 딸려 오는 다른 글 목록을 뺌)
export function inside(html, mark) {
  const i = html.indexOf(mark); if (i < 0) return html;
  const re = /<\/?(?:div|section|article)\b[^>]*>/g, a = re.lastIndex = html.lastIndexOf('<', i); let d = 0, m;
  while ((m = re.exec(html))) if (!(d += m[0][1] === '/' ? -1 : 1)) return html.slice(a, m.index);
  return html.slice(a);
}
// 글 속 날짜 "December 21, 2026" → 2026-12-21
const dayOf = t => { const m = t.match(new RegExp(`(${MON.join('|')}) (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d\\d)`)); return m ? `${m[3]}-${String(MON.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : ''; };
const move = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const nums = s => new Set(s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2').match(/\d+(?:\.\d+)?/g) || []);
// 우리 글의 날짜는 한국 날짜 → 미국 날짜는 하루 앞이거나 같은 날. 둘 다 있으면 적힌 숫자와 길이가 더 비슷한 쪽(엇비슷하면 하루 앞)
function sameDay(parts, day, ko) {
  const c = [move(day, -1), day].flatMap(d => parts.filter(p => p.day === d)); if (c.length < 2) return c[0]?.t || '';
  const K = nums(ko), like = t => { const E = nums(t), n = [...K].filter(x => E.has(x)).length, r = t.length / (ko.length * 1.9); return n / (K.size + E.size - n || 1) + 0.3 * Math.min(r, 1 / r); };
  return c.map((p, k) => [like(p.t) - k * 0.05, p.t]).sort((a, b) => b[0] - a[0])[0][1];
}
// 날짜(나 빌드 번호)가 적힌 제목 줄마다 글을 나눔. 제목이 h2~h4 면 같은 높이의 다음 제목에서 끊음
const split = (html, head) => {
  const H = [...html.matchAll(head)].map(m => ({ at: m.index, end: m.index + m[0].length, lv: +m[0][2] || 0, t: enText(m[0]).replace(/\s+/g, ' ') })), D = H.filter(x => dayOf(x.t) || /#\d+/.test(x.t));
  return D.map((x, k) => { const z = (x.lv ? H.find(y => y.at > x.at && y.lv <= x.lv) : D[k + 1])?.at ?? html.length; return { head: x.t, day: dayOf(x.t), t: x.t + '\n' + enText(html.slice(x.end, z)) }; });
};

async function blizzard(g, n) {
  const [, id, day, build] = n.gid.match(/^\w+:(\d+)(?:-(20\d\d-\d\d-\d\d))?(?:-(\d+))?$/) || []; if (!id) return '';
  const list = await load('https://news.blizzard.com/en-us/' + { wow: 'world-of-warcraft', d4: 'diablo4', hs: 'hearthstone', hsbg: 'hearthstone' }[g.appid]);
  const h = await load('https://news.blizzard.com' + (list.match(new RegExp(`/en-us/article/${id}/[^"]*`))?.[0] || `/en-us/article/${id}/`)), a = inside(h, 'class="blog"');
  if (day && g.appid === 'wow') return sameDay(split(a, /<p\b[^>]*>(?:(?!<\/p>)[\s\S]){4,300}<\/p>/g).filter(x => x.head.length < 24), day, n.contents);
  if (day && g.appid === 'd4') { const S = split(a, /<div class="panel-title">[\s\S]{4,400}?<\/div>/g); return build && S.find(x => x.head.includes('#' + build))?.t || sameDay(S, day, n.contents); }
  if (g.appid !== 'hs' && g.appid !== 'hsbg') return enText(a);
  // 하스스톤: 전장(Battlegrounds) 부분과 나머지 (update.mjs 와 같은 나누기)
  let main = '', bg = '';
  for (const sec of a.split(/(?=<h2[\s>])/)) {
    if (/Battlegrounds/.test(enText(sec.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] || ''))) { bg += sec; continue; }
    for (const sub of sec.split(/(?=<h3[\s>])/)) (/^<h3[^>]*>(?:(?!<\/h3>)[\s\S])*Battlegrounds/.test(sub) ? (bg += sub) : (main += sub));
  }
  return enText(g.appid === 'hs' ? main : enText(bg).length > 200 ? bg : a);
}
async function riot(g, n) {
  const day = n.gid.match(/-(20\d\d-\d\d-\d\d)$/)?.[1], h = await load(n.url.replace('/ko-kr/', '/en-us/'));
  const a = riotBody(h); return day ? sameDay(split(a, /<h([2-4])\b[^>]*>(?:(?!<\/h\1>)[\s\S]){4,300}<\/h\1>/g), day, n.contents) : enText(a);
}
// 라이엇 글의 본문 (맨 끝에 딸려 오는 "관련 글" = 지난 패치들의 소개 글은 뺌)
export const riotBody = h => (h.match(/<main[\s\S]*<\/main>/)?.[0] || h).split(/<[^>]+data-testid="article-card-carousel"/)[0];
async function hoyo(g, n) {
  const [k, a, C] = { genshin: ['a1b1f9d3315447cc', 32, [397, 398]], hsr: ['113fe6d3b4514cdd', 34, [250, 251]] }[g.appid], id = n.gid.split(':')[1];
  for (const c of C) { const j = await load(`https://sg-public-api-static.hoyoverse.com/content_v2_user/app/${k}/getContentList?iAppId=${a}&iChanId=${c}&iPageSize=20&iPage=1&sLangKey=en-us`, 'json'), x = (j.data?.list || []).find(x => String(x.iInfoId) === id); if (x) return x.sTitle + '\n' + enText(x.sContent || ''); }
  return '';
}
async function overwatch(g, n) {
  const [, y, m, d, add] = n.gid.match(/^ow2:(\d+)-(\d+)-(\d+)(-add)?$/) || []; if (!y) return '';
  const h = await load('https://overwatch.blizzard.com/en-us/news/patch-notes/'), day = [y, m.padStart(2, '0'), d.padStart(2, '0')].join('-');
  const P = h.split('class="PatchNotes-patch PatchNotes-live').slice(1).map(p => { const t = enText(p.match(/PatchNotes-patchTitle[^>]*>([^<]*)/)?.[1] || ''); return { head: t, day: dayOf(t), t: enText('<div' + p) }; });
  return sameDay(P.filter(x => /patch notes/i.test(x.head) && /addendum/i.test(x.head) === !!add), day, n.contents);
}
const BY = { wow: blizzard, d4: blizzard, hs: blizzard, hsbg: blizzard, lol: riot, val: riot, tft: riot, genshin: hoyo, hsr: hoyo, ow2: overwatch };
export const EN_GAMES = new Set(Object.keys(BY));
export async function englishOf(g, n) {
  const f = BY[g.appid]; if (!f || /-maint:/.test(n.gid) || (String(n.contents).match(/[가-힣]/g) || []).length < 40) return '';   // 한글이 거의 없으면 이미 영어 원문
  try { const t = (await f(g, n)).slice(0, 30000); return t.length > 60 && !/[가-힣]{2}/.test(t.slice(0, 400)) ? t : ''; } catch (e) { console.error('  영어판을 못 받음', n.gid, e.message); return ''; }
}

// 영어 요약에 쓴 이름 가운데 공식 영어판에 없는 것 (한국어를 소리나 뜻대로 옮겨 지어낸 이름). 문장 첫 낱말과 제목은 원래 대문자라 안 봄
const nm = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘`´]/g, "'").replace(/[-–—/]/g, ' ').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/'(?![a-z])|(?<![a-z])'/g, ' ').replace(/\s+/g, ' ').trim();
const one = w => w.replace(/'s$|s$/, ''), PLAIN = new Set('korea korean english japanese chinese january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday steam xbox playstation nintendo switch android windows blizzard update patch version event server buff nerf buffed nerfed notes season mode bug fixes hotfix hotfixes players various'.split(' ').map(one));
const TITLE = { wow: 'World of Warcraft: Forever, Midnight, Classic', d4: 'Diablo IV', hs: 'Hearthstone Battlegrounds', hsbg: 'Hearthstone Battlegrounds', lol: 'League of Legends', val: 'VALORANT', tft: 'Teamfight Tactics', genshin: 'Genshin Impact', hsr: 'Honkai: Star Rail', ow2: 'Overwatch' };
export function strangeNames(o, en, appid) {
  const T = ' ' + nm(en + ' ' + (TITLE[appid] || '')) + ' ', words = new Set(T.split(' ').map(one)), out = new Map();
  for (const l of [o?.summary, ...['highlights', 'buffs', 'nerfs', 'fixes'].flatMap(f => o?.[f] || [])]) for (const m of String(l ?? '').matchAll(/(?<=[a-z0-9,;)] )["“'‘([]?([A-Z][A-Za-z'’\u00C0-\u024F-]+(?:(?: (?:of|the|and|to|in|for|on|with|a))* [A-Z][A-Za-z'’\u00C0-\u024F-]+)*)/g)) {
    const x = nm(m[1]); if (T.includes(' ' + x + ' ') || T.includes(' ' + x + 's ')) continue;
    if (x.split(' ').some(w => w.length > 3 && !PLAIN.has(one(w)) && !words.has(one(w)))) out.set(x, m[1].replace(/['’]+$/, ''));
  }
  return [...out.values()];
}
