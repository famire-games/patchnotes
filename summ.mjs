// 글 하나 요약 (update.mjs 가 씀): 공식 이름표 → 프롬프트 → Gemini → 원문 대조 → 문제가 있으면 한 번 다시
// ① 공식 이름표(glossary/*.json, glossary_build.mjs)에서 원문에 나온 이름만 골라 프롬프트에 붙임
// ② 요약 뒤 대조: 원문에 없는 숫자(패치 내용 줄) · 원문에 없는 공식 이름(다른 기술 이름 등으로 잘못 옮긴 것)
//    → 문제를 알려 주고 한 번 다시 요약. 그래도 남으면 글은 그대로 올리고 chk 에 적어 둠(버리지 않음)
import fs from 'node:fs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEY = process.env.GEMINI_API_KEY;
const MODELS = (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest,gemini-3.8-flash').split(',');

export function clean(s) {
  return s.replace(/\[img[^\]]*\][^\[]*\[\/img\]/gi, '').replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, '')
    .replace(/<[^>]+>/g, '').replace(/\{STEAM_CLAN_IMAGE\}\S*/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

// 무료 한도(429)가 다 차면 그날은 더 부르지 않음 (헛도는 시간 줄이기)
let QUOTA_OUT = false;
export async function gemini(prompt) {
  if (QUOTA_OUT) throw new Error('quota out');
  let last, q429 = 0;
  for (const m of MODELS) for (let k = 0; k < 2; k++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(120000),
        headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }) });
      if (!r.ok) { if (r.status === 429) q429++; throw new Error(m + ' ' + r.status); }
      const j = await r.json();
      return JSON.parse(j.candidates[0].content.parts.map(p => p.text || '').join(''));
    } catch (e) { last = e; await sleep(3000); }
  }
  if (q429 >= MODELS.length * 2) { QUOTA_OUT = true; console.error('Gemini 한도 소진 — 나머지는 다음 실행에서'); }
  throw last;
}

// ===== 공식 이름표 =====
const FILES = { pkc: ['pkc'], lol: ['lol'], tft: ['tft', 'lol'], hs: ['hs'], hsbg: ['hs'] };
const CHECKED = new Set(['m', 'a', 'p', 'c', 's', 'C', 'T']); // 잘못 옮긴 이름을 찾을 종류 (도구 · 아이템 · 증강 · 카드 이름은 흔한 낱말이 많아 빼고 넣기만)
const GL = {};
const load = f => {
  if (!(f in GL)) try { GL[f] = JSON.parse(fs.readFileSync(new URL(`glossary/${f}.json`, import.meta.url), 'utf8')).terms; } catch { GL[f] = []; }
  return GL[f];
};
export const termsOf = appid => (FILES[appid] || []).flatMap(load);
const L5 = ['en', 'ko', 'ja', 'zh', 'pt'];
const forms = t => [...t.slice(0, 5), ...t.slice(6)].filter(Boolean);
const latin = s => /^[\x20-\x7E\u00C0-\u024F\u2018\u2019\u2013\u2014]+$/.test(s);
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new Map();
// 이름이 글 속에 있나: 한 · 중 · 일 글자는 그대로 포함, 라틴 문자는 낱말 단위
// loose(원문 쪽) = 대소문자 무시 + 복수 · 소유격(substitutes, Rotom's) 허용 → 원문에 나온 이름은 넉넉히 잡고, 요약 쪽 검사는 엄격하게
function has(text, name, loose = false, low = '') {
  if (!name || name.length < 2) return false;
  if (!latin(name)) return text.includes(name);
  if (!(loose ? low.includes(name.toLowerCase()) : text.includes(name))) return false;
  const key = (loose ? 'L' : 'S') + name;
  let r = RE.get(key);
  if (!r) RE.set(key, r = new RegExp('(?:^|[^A-Za-z0-9\u00C0-\u024F])' + reEsc(name) + (loose ? "(?:s|es|'s|\u2019s)?" : '') + '(?![A-Za-z0-9\u00C0-\u024F])', loose ? 'i' : ''));
  return r.test(text);
}
export const found = (terms, src) => { const s = src.normalize('NFKC'), low = s.toLowerCase(); return terms.filter(t => forms(t).some(n => has(s, n, true, low))); };
function glossaryText(hits) {
  if (!hits.length) return '';
  const rows = hits.slice(0, 300).map(t => L5.map((L, k) => t[k] || t[0]).join(' | '));
  return `Official names of game terms that appear in the source (en | ko | ja | zh | pt). When you mention one of these, write exactly its official name for each language; never replace it with a different official name:\n${rows.join('\n')}\n`;
}

// ===== 대조 =====
const NUM = s => s.normalize('NFKC').replace(/(\d),(\d{3})(?!\d)/g, '$1$2').match(/\d+(?:\.\d+)?/g) || [];
const MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?';
const DATES = [/\d{4}\s*[-./年년]\s*\d{1,2}\s*[-./月월]\s*\d{1,2}\s*[日일]?/g, /\d{1,2}\s*[月월]\s*\d{1,2}\s*[日일]?/g, /\d{1,2}\s*[:：]\s*\d{2}/g,
  /\d{1,2}\s*(?:시|時|点|h\b)/g, /\b(?:19|20)\d\d\b/g, /\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g, new RegExp(MON + '\\s+\\d{1,2}(?:st|nd|rd|th)?', 'gi'),
  new RegExp('\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MON, 'gi'), /UTC\s*[+-]\s*\d+/gi, /\d{1,2}\s*(?:am|pm)\b/gi];
// 패치 내용 줄의 숫자 중 원문에 없는 것 (날짜 · 시각 · 한 자리 수는 빼고 봄)
function badNumbers(src, lines) {
  const S = new Set(NUM(src).map(n => String(+n)));
  let t = lines.join('\n').normalize('NFKC'); for (const r of DATES) t = t.replace(r, ' ');
  return [...new Set(NUM(t))].filter(n => n.replace('.', '').length >= 2 && !S.has(String(+n)));
}
// 요약에 나온 공식 이름 중 원문에 없는 것 = 다른 이름으로 잘못 옮겼을 가능성
function wrongNames(terms, hits, txt) {
  const ok = new Set(hits), bad = [];
  for (const L of ['ko', 'en', 'ja', 'zh']) {
    let t = (txt[L] || '').normalize('NFKC');
    for (const h of hits) for (const n of forms(h)) if (n.length >= 2) t = t.split(n).join(' '); // 원문에 나온 이름은 먼저 지움(긴 이름 속 짧은 이름 오탐 막기)
    const k = L5.indexOf(L);
    for (const e of terms) {
      if (ok.has(e) || !CHECKED.has(e[5])) continue;
      const n = e[k]; if (!n || (latin(n) ? n.length < 5 : [...n].length < 3)) continue;
      if (has(t, n)) bad.push({ L, n, en: e[0] });
    }
  }
  return bad;
}
// 원문에 나온 이름을 한 · 일 · 중 요약에서 영어 그대로 쓴 것 (공식 현지 이름이 있는데)
function untranslated(hits, txt) {
  const bad = [];
  for (const L of ['ko', 'ja', 'zh']) {
    const t = (txt[L] || '').normalize('NFKC'), k = L5.indexOf(L);
    for (const h of hits) if (h[k] && h[k] !== h[0] && latin(h[0]) && h[0].length >= 4 && has(t, h[0]) && !t.includes(h[k])) bad.push({ L, en: h[0], n: h[k] });
  }
  return bad;
}
function problems(s, src, terms, hits) {
  const out = [], lines = L => { const o = s[L] || {}; return [o.highlights, o.buffs, o.nerfs, o.fixes].flat().filter(x => typeof x === 'string'); };
  if (!s.maint && !s.event) for (const L of ['ko', 'en']) {
    const b = badNumbers(src, lines(L)); if (b.length) out.push(`${L}: numbers not in the source: ${b.slice(0, 8).join(', ')}`);
  }
  if (terms.length) {
    const txt = {}; for (const L of ['ko', 'en', 'ja', 'zh']) txt[L] = [s[L]?.title, s[L]?.summary, ...lines(L)].filter(x => typeof x === 'string').join('\n');
    for (const w of wrongNames(terms, hits, txt).slice(0, 8)) out.push(`${w.L}: "${w.n}" is the official name of "${w.en}", which is not in the source`);
    for (const w of untranslated(hits, txt).slice(0, 8)) out.push(`${w.L}: write the official ${w.L} name "${w.n}" instead of "${w.en}"`);
  }
  return out;
}

// ===== 요약 한 건 =====
export function promptOf(g, n, body, hits = []) {
  const F = '{"title":"short title","summary":"2-3 sentence summary","highlights":["key changes, max 6"],"buffs":["buffs, [] if none"],"nerfs":["nerfs, [] if none"],"fixes":["bug fixes, max 5"]}';
  return `Below is the official patch announcement for the game "${g.name}". Summarize it for gamers.
Never invent anything not in the source. If it is neither patch/update content, a server maintenance/downtime notice, an in-game event/sale/giveaway, nor a coupon/redeem-code announcement, isPatch=false.
If it announces an in-game event, sale, giveaway or limited-time campaign, set "event" to its period in UTC ISO 8601 ({"start":"...","end":"..."}, either null if unknown); otherwise "event":null.
If it contains coupon / redeem / gift codes, list every code exactly as written in "coupons": [{"code":"EXACTCODE","expires":"UTC ISO 8601 or null","reward":{"ko":"","en":"","ja":"","zh":"","pt":""}}] (reward = short description of what it gives, per language); otherwise "coupons":[]. Never make up codes.
If it announces server maintenance or downtime, set "maint" to the scheduled window converted to UTC ISO 8601 ({"start":"2026-01-31T02:00:00Z","end":"2026-01-31T06:00:00Z"}, end null if unknown); otherwise "maint":null. For a maintenance notice, the title should say it is maintenance and the summary should say when and what is affected.
Write the same summary in 5 languages: ko (Korean), en (English), ja (Japanese), zh (Simplified Chinese), pt (Brazilian Portuguese).
Use each language's official/common names for the game, characters and items. Copy every number exactly as the source gives it.
${glossaryText(hits)}Answer with JSON only:
{"isPatch":bool,"maint":null,"event":null,"coupons":[],"ko":${F},"en":${F},"ja":${F},"zh":${F},"pt":${F}}

Title: ${n.title}
Source:
${body}`;
}
export async function summarize(g, n, body) {
  const terms = termsOf(g.appid), src = n.title + '\n' + body;
  const hits = terms.length ? found(terms, src) : [];
  const prompt = promptOf(g, n, body, hits);
  let s = await gemini(prompt), chk = s?.isPatch ? problems(s, src, terms, hits) : [];
  if (hits.length) console.log('  이름표', hits.length, '개');
  if (chk.length) {
    console.log('  대조 → 다시 요약:', chk.join(' / '));
    try {
      await sleep(1500);
      const s2 = await gemini(prompt + `\n\nYour previous answer had these problems:\n- ${chk.join('\n- ')}\nFix them and answer with the complete JSON again. Use only numbers that are written in the source. For game terms, use the official names listed above, and only for terms that really appear in the source.`);
      const c2 = s2?.isPatch ? problems(s2, src, terms, hits) : null;
      if (c2 && c2.length <= chk.length) { s = s2; chk = c2; }
    } catch (e) { console.error('  다시 요약 실패', e.message); }
    if (chk.length) console.log('  남은 문제(chk):', chk.join(' / '));
  }
  return { s, chk };
}
