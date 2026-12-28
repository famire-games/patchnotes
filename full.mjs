// "전체 정리": 한국어 공식 공지가 없는 게임(games.json 의 "full": true)의 긴 패치 글을 항목 하나도 빠짐없이 한국어로 정리 → site/full/<글>.json
//   ① 스팀 글을 제목 · 항목 · 문단으로 나눠 번호를 붙임  ② 번호마다 짧은 한국어로(공식 이름표 붙여서)  ③ 번호마다 대조
//      (빠진 번호 · 숫자가 원문과 다름 · 이전/이후 값이 뒤바뀜 · 공식 이름을 안 씀 · 영어가 그대로 남음) → 틀린 줄만 더 좋은 모델로 다시
//   ④ 그래도 틀리면 그 줄은 빼고 miss 에 셈(페이지에 "빠진 항목 n개, 원문 확인"으로 보임). 빠진 게 5% 를 넘으면 아예 만들지 않음
// 시험: node full.mjs <appid> <gid> [결과 파일]
import fs from 'node:fs';
import { gemini, termsOf, found, has, usage, HOUSE } from './summ.mjs';
const FIRST = (process.env.FULL_MODEL || 'gemini-flash-lite-latest').split(','), BETTER = (process.env.FULL_MODEL2 || 'gemini-3.8-flash').split(',');

// ===== ① 나누기 =====
export function parse(raw) {
  const out = []; let depth = 0, li = false;
  const s = raw.replace(/\r/g, '').replace(/\{STEAM_CLAN_IMAGE\}\S*/g, '')
    .replace(/\[(img|previewyoutube|video|dynamiclink)[^\]]*\](?:[^\[]*\[\/\1\])?/gi, '')
    .replace(/\[\/?(?:url|u|i|strike|spoiler|noparse|carousel|color|c|center|right|left|quote|code|expand)(?:[=\s][^\]]*)?\]/gi, '')
    .replace(/\[hr\]\s*(?:\[\/hr\])?/gi, '\n').replace(/\[\/?table[^\]]*\]|\[\/tr\]/gi, '\n').replace(/\[tr[^\]]*\]/gi, '\n[*]').replace(/\[\/t[dh]\]\s*\[t[dh][^\]]*\]/gi, ' | ').replace(/\[\/?t[dh][^\]]*\]/gi, '')
    .replace(/<br\s*\/?>/gi, '\n');
  const parts = s.split(/(\[\/?(?:h[1-6]|p|b|list|olist|\*)(?:[=\s][^\]]*)?\]|\n)/i);
  let kind = '', buf = '', bold = true, any = false;
  const flush = () => {
    const t = buf.replace(/\\([\[\]])/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
    buf = '';
    if (!/[\p{L}\p{N}]/u.test(t)) { any = false; bold = true; return; }
    const dash = !li && /^[-•·●▪■◆★☆–]\s*/.test(t), x = t.replace(/^[-•·●▪■◆–]\s*/, '');
    if (kind) out.push({ k: 'H', lv: +kind, t: x });
    else if (li) { out.push({ k: 'L', d: Math.max(0, depth - 1), t: x }); }
    else if (dash) out.push({ k: 'L', d: 0, t: x });
    else if (any && bold && x.length < 90 && !/[.!?:]$/.test(x)) out.push({ k: 'H', lv: 4, t: x });   // 굵은 글씨만 있는 한 줄 = 작은 제목
    else out.push({ k: 'P', t: x });
    any = false; bold = true;
  };
  let inB = false;
  for (const p of parts) {
    if (!p) continue;
    const m = p.match(/^\[(\/?)(h[1-6]|p|b|list|olist|\*)/i);
    if (p === '\n') { flush(); continue; }
    if (!m) { buf += p; if (/[\p{L}\p{N}]/u.test(p)) { any = true; if (!inB) bold = false; } continue; }
    const [, cl, tag] = m, T = tag.toLowerCase();
    if (T[0] === 'h') { flush(); kind = cl ? '' : T[1]; }
    else if (T === 'b') inB = !cl;
    else if (T === 'list' || T === 'olist') { flush(); depth += cl ? -1 : 1; if (depth <= 0) { depth = 0; li = false; } }
    else if (T === '*') { flush(); li = !cl && depth > 0 || !cl; if (cl) li = depth > 1; }
    else flush();   // [p] [/p]
  }
  flush();
  // 목록을 여는 짧은 줄("New Killer Perks:")도 작은 제목으로
  out.forEach((o, i) => { if (o.k === 'P' && o.t.length < 60 && /:$/.test(o.t) && out[i + 1]?.k === 'L' && !/^dev/i.test(o.t)) { o.k = 'H'; o.lv = 5; o.t = o.t.slice(0, -1); } });
  out.forEach((o, i) => { if (o.k === 'P' && out[i + 1]?.k === 'L') o.lead = true; });
  return out.map((o, i) => ({ id: i + 1, ...o }));
}
// 전체 정리할 글인가: 패치 글이고(개발 일지 · 이벤트 · 할인은 빼고) 항목이 12줄 이상
const YES = /patch|update|hotfix|bug ?fix|balanc|changelog|release notes|PTB|\d+\.\d+/i, NO = /developer update|dev(?:eloper)?.?s? (?:diary|blog|vision|insight)|road ?map|event|sale|code|maintenance|schedule|teaser|early access/i;
export const wantFull = n => YES.test(n.title) && !NO.test(n.title) && parse(n.contents || '').filter(l => l.k !== 'H').length >= 12;
export const plainLen = raw => parse(raw).reduce((n, l) => n + l.t.length, 0);

// ===== ③ 대조 =====
const NUM = s => (s.normalize('NFKC').replace(/(\d),(\d{3})(?!\d)/g, '$1$2').match(/\d+(?:\.\d+)?/g) || []).map(n => String(+n));
const SMALL = { one: 1, once: 1, single: 1, first: 1, two: 2, twice: 2, second: 2, both: 2, three: 3, third: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
// "to 14s (was 13s)" · "from 13 to 14" · "13 → 14" → [이전, 이후]
function pairs(t) {
  const s = t.normalize('NFKC').replace(/(\d),(\d{3})(?!\d)/g, '$1$2'), out = [], N = '(\\d+(?:\\.\\d+)?)';
  for (const m of s.matchAll(new RegExp(N + '[^\\d().]{0,24}\\((?:was|previously|from|down from|up from)\\D{0,14}' + N, 'gi'))) out.push([+m[2], +m[1]]);
  for (const m of s.matchAll(new RegExp('\\bfrom\\D{0,10}' + N + '[^\\d.]{0,24}?\\bto\\D{0,10}' + N, 'gi'))) out.push([+m[1], +m[2]]);
  for (const m of s.matchAll(new RegExp(N + '[^\\d→>.]{0,12}(?:→|->|=>|>)\\s*\\D{0,6}' + N, 'g'))) out.push([+m[1], +m[2]]);
  return out;
}
// "increased by 10%" = 10% 증가, "increased to 10%" = 10%로 증가 — 둘을 바꿔 쓰면 뜻이 달라짐
const RUN = '(\\d+(?:\\.\\d+)?(?:%?/\\d+(?:\\.\\d+)?)*)';
function byTo(src, t) {
  const key = x => x.replace(/%/g, ''), S = { by: new Set(), to: new Set() };
  for (const m of src.matchAll(new RegExp('\\b(by|to)\\s+(?:an additional\\s+)?' + RUN, 'gi'))) S[m[1].toLowerCase()].add(key(m[2]));
  if (/→/.test(t)) return '';
  for (const m of t.matchAll(new RegExp(RUN + '\\s*(?:%|m/s|m|초|분|시간|미터|개|회|레벨|포인트|점)?\\s*(으로|로)?\\s*(증가|감소|상향|하향|단축|연장)', 'g'))) {
    const n = key(m[1]);
    if (m[2] && S.by.has(n) && !S.to.has(n)) return `meaning: the source says "by ${m[1]}" (the amount of change), so write "${m[1]} … ${m[3]}" without "로"`;
    if (!m[2] && S.to.has(n) && !S.by.has(n)) return `meaning: the source says "to ${m[1]}" (the new value), so write "${m[1]}로 ${m[3]}"`;
  }
  return '';
}
const THANKS = /\b(?:thank|thanks|welcome|we hope|stay tuned|see you|good luck|follow us|join us|check out|read more|greetings|dear)\b/i;
const DEV = /^\W*(?:dev(?:eloper|s)?(?:'s|s'|\.)?\s*(?:note|comment)s?|designer'?s? notes?)\b/i;
function wrong(l, t, hits, L) {
  if (t === undefined || t === null) return 'missing';
  t = String(t).trim();
  if (!t) return l.k === 'H' ? 'empty heading' : l.lead ? 'empty: this line introduces the list below it, say what the list is about' : l.k === 'L' && l.t.length > 12 || l.t.length > 60 && !THANKS.test(l.t) ? 'empty (allowed only when the line says nothing about how the game works or changed)' : '';
  if (l.k === 'H') { const up = ' ' + l.t.toUpperCase().replace(/[^\p{L}\p{N}']+/gu, ' ') + ' ', m = hits.filter(h => h[0].length > 3 && up.includes(' ' + h[0].toUpperCase().replace(/[^\p{L}\p{N}']+/gu, ' ').trim() + ' ') && !t.replace(/\s/g, '').includes(h[1].replace(/\s/g, '')) && !hits.some(o => o !== h && o[0].includes(h[0]) && up.includes(o[0].toUpperCase()))); return m.length ? 'use the official names: ' + m.slice(0, 3).map(h => `${h[0]} = ${h[1]}`).join(', ') : ''; }
  if (L === 'ko' && /[가-힣]니다(?:[.!)\s]|$)/.test(t)) return 'style: use the noun-style ending, never "~니다"';
  if (l.k === 'P' && DEV.test(l.t) && (!t.startsWith('개발자 설명:') || t.length > 150)) return 'style: a developer note must be ONE sentence starting with "개발자 설명:" and at most 130 characters';
  if (l.k === 'P' && t.length > 230) return 'style: at most two short sentences';
  const a = NUM(l.t), b = NUM(t), A = new Set(a), B = new Set(b);
  for (const w of l.t.toLowerCase().match(/[a-z]+/g) || []) { if (SMALL[w]) A.add(String(SMALL[w])); const k = MON.indexOf(w.slice(0, 3)); if (k >= 0) A.add(String(k + 1)); }
  const extra = b.filter(n => !A.has(n)); if (extra.length) return 'numbers not in the source line: ' + [...new Set(extra)].join(', ');
  if (l.k === 'L') { const lost = a.filter(n => !B.has(n)); if (lost.length) return 'numbers missing: ' + [...new Set(lost)].join(', '); }
  const src = pairs(l.t);
  if (src.length) for (const [x, y] of pairs(t)) if (!src.some(p => p[0] === x && p[1] === y) && src.some(p => p[0] === y && p[1] === x)) return `old and new values are swapped: must be ${y} → ${x}`;
  const bt = L === 'ko' && byTo(l.t, t); if (bt) return bt;
  const lat = t.replace(/\([^)]*\)/g, ' ').match(/\b[a-z]{2,}(?:\s+[a-z]{2,}){3,}/); if (L === 'ko' && lat) return 'English left untranslated: ' + lat[0].slice(0, 60);
  const one = t.replace(/\([^)]*\)|"[^"]*"|'[^']*'/g, ' ').match(/(?<![A-Za-z][\s'’.\/_-]{0,2})(?<![A-Za-z\d])[a-z]{4,}(?![A-Za-z\d])(?![\s'’.\/_-]{0,2}[A-Za-z])/); if (L === 'ko' && one) return `style: write "${one[0]}" in Korean`;
  if (L === 'ko' && !/[가-힣]/.test(t) && /[a-z]{3,}\s+[a-z]{3,}/.test(l.t) && l.t.split(' ').length > 5) return 'not translated';
  const miss = hits.filter(h => h[1] && h[1] !== h[0] && has(l.t, h[0]) && !t.replace(/\s/g, '').includes(h[1].replace(/\s/g, '')) && !hits.some(o => o !== h && o[0].includes(h[0]) && has(l.t, o[0])));
  if (l.k === 'L' && miss.length) return 'use the official names: ' + miss.slice(0, 4).map(h => `${h[0]} = ${h[1]}`).join(', ');
  if (t.length > l.t.length * 1.3 + 30) return 'too long';
  return '';
}

// ===== ② 옮기기 =====
const RULES = `You turn an official patch announcement into a complete, compact Korean change list for players.
Input lines have an id and a kind: H = heading, L = list entry (a leading "·" per nesting level), P = paragraph.
Return Korean for EVERY id, in the same order. Rules:
- H: a short Korean section title. Keep patch numbers.
- L: what changed, in your own concise Korean, one line, noun-style ending ("~ 추가", "~로 증가", "~던 문제 수정"), no polite endings (no "~습니다").
- Value changes: write old value first, like "재충전 시간: 13초 → 14초". Keep every number of the line exactly; never calculate or add numbers. Write seconds as 초, minutes as 분, hours as 시간; keep m, m/s and %.
- P: only the facts a player needs, at most two short sentences in the same noun style.
- Developer notes: exactly one sentence starting with "개발자 설명:" that gives the reason, at most 130 characters. Do not repeat the change itself.
- Return "" only for lines without information about the game (greetings, thanks, hype, "see below", links, lore). A paragraph that explains how something works or will work is information. A paragraph right above a list says what the list is about.
- Use the Korean names listed below exactly. Other names stay in English. Never invent names.
- Do not merge lines, do not skip lines, do not add anything that is not in the line.
- Plain Korean a gamer would write. No marketing tone, no exclamation marks.`;
const unit = t => t.replace(/(\d(?:\.\d+)?)\s?(?:c|charges?)\/s(?![A-Za-z])/gi, '초당 $1').replace(/(\d)\s?(?:s|sec|secs|seconds?)(?![A-Za-z])/g, '$1초').replace(/(\d)\s?(?:min|mins|minutes?)(?![A-Za-z])/g, '$1분');
const show = l => `${l.id}\t${l.k}\t${l.k === 'L' ? '·'.repeat((l.d || 0) + 1) + ' ' : ''}${l.t}`;
const LIST = (key, props) => ({ type: 'OBJECT', properties: { [key]: { type: 'ARRAY', items: { type: 'OBJECT', properties: props, required: Object.keys(props) } } }, required: [key] });
async function ask(g, title, part, ctx, hits, notes, models) {
  const src = part.map(l => l.t).join('\n'), use = hits.filter(h => has(src, h[0]) || has(src, h[0] + 's') || has(src, h[0] + "'s"));
  const names = (HOUSE[g.appid] ? `\nTerms for this game: ${HOUSE[g.appid]}\n` : '') + (use.length ? `\nKorean names (English = Korean):\n${use.slice(0, 250).map(h => `${h[0]} = ${h[1]}`).join('\n')}\n` : '');
  const r = await gemini(`${RULES}
Game: ${g.name}   Announcement: ${title}${ctx ? `\nThe lines come under: ${ctx}` : ''}${names}${notes ? `\nA previous attempt had these problems, fix them:\n${notes}\n` : ''}
Answer with JSON only: {"items":[{"id":1,"t":"..."}]}

Lines (id<TAB>kind<TAB>text):
${part.map(show).join('\n')}`, models, { schema: LIST('items', { id: { type: 'INTEGER' }, t: { type: 'STRING' } }), ...(models === BETTER && { think: 'low' }) });
  const m = new Map(); for (const x of Array.isArray(r) ? r : r.items || []) if (x && x.id != null) m.set(+x.id, typeof x.t === 'string' ? unit(x.t.replace(/^[·•\-\s]+/, '').trim()) : undefined);
  return m;
}
// 공식 번역이 없는 이름(새 지도 · 새 캐릭터 …)을 먼저 한 번에 정해 둠 → 묶음마다 다르게 옮기는 일이 없게
const NF = new URL('glossary/new_names.json', import.meta.url);
let NEW = null;
const newBook = () => NEW ??= fs.existsSync(NF) ? JSON.parse(fs.readFileSync(NF, 'utf8')) : {};
export const saveNames = () => { if (NEW) fs.writeFileSync(NF, JSON.stringify(NEW, null, 1)); };
async function newNames(g, n, lines, hits) {
  try {
    const src = lines.map(l => l.t).join('\n').slice(0, 40000);
    const r = await gemini(`From the patch announcement of the game "${g.name}" below, list the proper names of places, characters, abilities, modes, events and items that have NO official Korean name in the list, and appear at least twice or in a heading. For each give the Korean rendering Korean players would use (transliteration or plain translation). Skip brand names, model numbers, people's names in thanks, common words, UI labels and plain descriptions like "Halloween event". "look" = true only for a NEW map, character, ability, item or event that players would search for by its English name.
Already official (do not return these): ${hits.map(h => h[0]).slice(0, 300).join(', ')}
${HOUSE[g.appid] ? 'Terms already fixed: ' + HOUSE[g.appid] : ''}
Answer with JSON only: {"names":[{"en":"","ko":"","look":false}]}

${src}`, BETTER, { schema: LIST('names', { en: { type: 'STRING' }, ko: { type: 'STRING' }, look: { type: 'BOOLEAN' } }), think: 'low' });
    return (r.names || []).filter(x => x?.en && x?.ko && x.en.length >= 3 && /[가-힣]/.test(x.ko) && has(src, x.en) && !hits.some(h => h[0] === x.en)).slice(0, 60).map(x => [x.en, x.ko, '', '', '', x.look ? 'X' : 'x']);
  } catch (e) { console.error('  새 이름 정하기 실패', e.message); return []; }
}
export async function makeFull(g, n, L = 'ko') {
  const lines = parse(n.contents), total = lines.filter(l => l.k !== 'H').length; if (total < 8) return null;
  const terms = termsOf(g.appid), hits = terms.length ? found(terms, lines.map(l => l.t).join('\n'), g.appid).filter(h => h[1] && h[1] !== h[0]) : [];
  const book = newBook()[g.appid] ??= {}, all = lines.map(l => l.t).join('\n'), old = Object.entries(book).filter(([en]) => has(all, en) && !hits.some(h => h[0] === en)).map(([en, ko]) => [en, ko, '', '', '', 'x']); hits.push(...old);
  const add = lines.length > 60 ? await newNames(g, n, lines, hits) : []; hits.push(...add); for (const [en, ko] of add) book[en] = ko;
  const fresh = add.filter(h => h[5] === 'X');
  // 제목에서 끊어 묶음 만들기 (한 묶음 45줄 · 5,500자까지)
  const parts = [], path = []; let cur = [], size = 0;
  for (const l of lines) {
    if (cur.length && (cur.length >= 45 || size > 5500 || (l.k === 'H' && l.lv <= 2 && size > 2500))) { parts.push(cur); cur = []; size = 0; }
    if (l.k === 'H') { while (path.length && path[path.length - 1].lv >= l.lv) path.pop(); path.push(l); }
    if (!cur.length) l.ctx = path.filter(p => p !== l).map(p => p.t).join(' > ');
    cur.push(l); size += l.t.length;
  }
  if (cur.length) parts.push(cur);
  const got = new Map();
  for (let k = 0; k < parts.length; k += 4) await Promise.all(parts.slice(k, k + 4).map(async p => { let m; try { m = await ask(g, n.title, p, p[0].ctx, hits, '', FIRST); } catch (e) { console.error('  묶음 다시:', e.message.slice(0, 120)); m = await ask(g, n.title, p, p[0].ctx, hits, '', BETTER); }
    for (const [id, t] of m) got.set(id, t); }));
  // 틀린 줄만 다시 (좋은 모델로 두 번까지). 앞뒤 줄도 같이 보여 줘서 뜻이 안 끊기게
  let bad = lines.map(l => [l, wrong(l, got.get(l.id), hits, L)]).filter(x => x[1]); const first = bad.length;
  for (let r = 0; r < 2 && bad.length; r++) {
    const B = []; for (let i = 0; i < bad.length; i += 30) B.push(bad.slice(i, i + 30));
    await Promise.all(B.map(async b => { try {
      const m = await ask(g, n.title, b.map(x => x[0]), '', hits, b.map(([l, w]) => `id ${l.id}: ${w}${lines[l.id - 2] ? ` (previous line in the source: "${lines[l.id - 2].t.slice(0, 80)}")` : ''}`).join('\n'), BETTER);
      for (const [l] of b) if (m.has(l.id)) { const t = m.get(l.id); if (!wrong(l, t, hits, L) || wrong(l, got.get(l.id), hits, L)) got.set(l.id, t); }
    } catch (e) { console.error('  다시 정리 실패', e.message); } }));
    bad = lines.map(l => [l, wrong(l, got.get(l.id), hits, L)]).filter(x => x[1]);
  }
  // 두 번째에도 "빈 줄"이라고 한 것은 정말 바뀐 내용이 없는 줄로 봄
  bad = bad.filter(([l, w]) => !/^empty/.test(w));
  const drop = new Set(bad.filter(([l, w]) => !/^too long|^use the official|^style/.test(w)).map(([l]) => l.id));
  if (drop.size > Math.max(2, total * 0.05)) { console.error('  전체 정리 포기: 확인 못 한 줄', drop.size, '/', total, bad.slice(0, 5).map(([l, w]) => l.id + ' ' + w).join(' | ')); return null; }
  // 구역으로 묶기: 항목이 없는 윗제목은 아랫제목 앞에 붙임
  const secs = [], head = []; let sec = null;
  for (const l of lines) {
    const t = drop.has(l.id) ? '' : (got.get(l.id) || '').trim();
    if (l.k === 'H') { while (head.length && head[head.length - 1].lv >= l.lv) head.pop(); head.push({ lv: l.lv, t: t || l.t, used: false }); sec = null; continue; }
    if (!t) continue;
    if (!sec) { const own = head[head.length - 1], up = head.slice(0, -1).filter(h => !h.used); secs.push(sec = { h: own ? [...up.map(h => h.t), own.t].join(' › ') : '', items: [] }); for (const h of head) h.used = true; }
    sec.items.push('\t'.repeat(l.k === 'L' ? Math.min(2, l.d || 0) : 0) + t);
  }
  // 이번에 새로 나온 지도 · 캐릭터 · 능력은 처음 나올 때 영어를 같이 적음(영어로 찾아보는 이름이라)
  for (const [en, ko] of fresh) one: for (const s of secs) { if ((s.h + s.items.join('\n')).includes(en)) break; for (let k = 0; k < s.items.length; k++) if (s.items[k].includes(ko)) { s.items[k] = s.items[k].replace(ko, () => ko + '(' + en + ')'); break one; } }
  const count = secs.reduce((a, s) => a + s.items.length, 0);
  console.log('  전체 정리', total + '줄 →', count + '항목 · 처음 틀린 줄', first, '· 남은', bad.length, drop.size ? '· 뺀 줄 ' + [...drop].join(',') : '');
  return { v: 1, gid: n.gid, by: 'auto', n: count, ...(drop.size && { miss: drop.size }), [L]: secs };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/full.mjs') && process.argv[2]) {
  const [, , appid, gid, file] = process.argv;
  const g = JSON.parse(fs.readFileSync(new URL('games.json', import.meta.url))).find(x => String(x.appid) === appid);
  const j = await (await fetch(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${appid}&count=60&maxlength=0&feeds=steam_community_announcements`)).json();
  const n = j.appnews.newsitems.find(x => x.gid === gid), t0 = Date.now();
  const f = await makeFull(g, n); if (file && f) fs.writeFileSync(file, JSON.stringify(f, null, 1)); if (process.env.SAVE_NAMES) saveNames();
  console.log(Math.round((Date.now() - t0) / 1000) + '초', JSON.stringify(usage));
}
