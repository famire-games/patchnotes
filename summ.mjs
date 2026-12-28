// 글 하나 요약 (update.mjs 가 씀): 공식 이름표 → 프롬프트 → Gemini → 원문 대조 → 문제가 있으면 한 번 다시
// ① 공식 이름표(glossary/*.json, glossary_build.mjs)에서 원문에 나온 이름만 골라 프롬프트에 붙임
// ② 요약 뒤 대조: 원문에 없는 숫자(패치 내용 줄) · 원문에 없는 공식 이름(다른 기술 이름 등으로 잘못 옮긴 것)
//    → 문제를 알려 주고 한 번 다시 요약. 그래도 남으면 글은 그대로 올리고 chk 에 적어 둠(버리지 않음)
import fs from 'node:fs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEY = process.env.GEMINI_API_KEY;
const MODELS = (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest,gemini-3.8-flash').split(',');

// 문단 · 목록 · 제목 태그는 줄바꿈으로 (예전엔 그냥 지워서 "…90s)WhispersWhile within" 처럼 앞뒤 낱말이 붙었음)
export function clean(s) {
  return s.replace(/\[img[^\]]*\][^\[]*\[\/img\]/gi, '').replace(/\[\*\]/g, '\n- ').replace(/\[\/?(?:p|\*|o?list|h[1-6]|tr|table|hr|quote|carousel|expand)(?:[=\s][^\]]*)?\]/gi, '\n').replace(/\[\/t[dh]\]/gi, ' | ')
    .replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, '')
    .replace(/<[^>]+>/g, '').replace(/\{STEAM_CLAN_IMAGE\}\S*/g, '').replace(/[ \t]*\n\s*\n+/g, '\n').replace(/\n- *\n+(?!- )/g, '\n- ').trim();
}

// 무료 한도(429)가 다 차면 그날은 더 부르지 않음 (헛도는 시간 줄이기)
let QUOTA_OUT = false;
export const usage = {};   // 모델별 { n 번, i 넣은 토큰, o 나온 토큰(생각 포함) } — 실행 끝에 적어 둠(비용 확인용)
// schema = 답 모양(있으면 그 모양으로만 답함 → JSON 이 깨지지 않음), think = 'low' 면 생각을 짧게(빠르고 쌈)
export async function gemini(prompt, models = MODELS, { schema, think } = {}) {
  if (QUOTA_OUT) throw new Error('quota out');
  let last, q429 = 0;
  for (const m of models) for (let k = 0; k < 2; k++) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(120000),
        headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3, ...(schema && { responseSchema: schema }), ...(think && { thinkingConfig: { thinkingLevel: think } }) } }) });
      if (!r.ok) { if (r.status === 429) q429++; throw new Error(m + ' ' + r.status); }
      const j = await r.json(), u = j.usageMetadata || {}, c = usage[m] = usage[m] || { n: 0, i: 0, o: 0 };
      c.n++; c.i += u.promptTokenCount || 0; c.o += (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
      return JSON.parse(j.candidates[0].content.parts.map(p => p.text || '').join(''));
    } catch (e) { last = e; await sleep(3000); }
  }
  if (q429 >= models.length * 2) { QUOTA_OUT = true; console.error('Gemini 한도 소진 — 나머지는 다음 실행에서'); }
  throw last;
}

// ===== 공식 이름표 =====
// 게임별 용어(게임 속 공식 번역에서 확인한 것 + 우리 글에서 쓰는 말)
export const HOUSE = {
  3932890: 'modifier = 모디파이어; task / quest = 퀘스트; location = 지도; raid = 레이드; extract = 탈출구; stash = 창고; hideout = 은신처; container = 보관함; secure container = 보안 컨테이너; magazine = 탄창; reputation = 우호도; loyalty level = 우호도 레벨; trader = 상인; trader offers = 상인 판매품; barter = 물물교환; flea market = 플리마켓; context menu = 우클릭 메뉴; group = 파티; airdrop = 공중 보급; Scav = 스캐브; Cultist = 광신도; Boss = 보스; insurance = 보험; Handbook = 핸드북; Prestige = 프레스티지; reticle = 레티클; softlock = 멈춤',
  381210: 'Haste = 이동 속도 증가; Hindered = 근육 손상; Exhausted = 탈진; Oblivious = 인지 불가능; Exposed = 약점 노출; Broken = 치료 불능; Mangled = 깊은 상흔; Blindness = 실명; Undetectable = 감지 불가능; Incapacitated = 불구화; Endurance = 인내; Hemorrhage = 출혈; Deep Wound = 심각한 부상; dying state = 빈사 상태; Killer = 살인마; Survivor = 생존자; Killer Instinct = 살인마의 본능; Terror Radius = 공포 범위; Red Stain = 붉은 불빛; Aura = 오라; Skill Check = 스킬 체크; Token = 토큰; Generator = 발전기; Pallet = 판자; Hook = 갈고리; Scourge Hook = 재앙의 갈고리; Locker = 캐비닛; Totem = 토템; Hex = 주술; Boon = 호재; Exit Gate = 출구; Hatch = 비상탈출구; Bloodlust = 분노; Scratch Marks = 발자국; Obsession = 집착 대상; Trial = 희생제; Bloodpoints = 블러드포인트; Med-Kit = 구급상자; Toolbox = 공구상자; Flashlight = 손전등; Chest = 상자; rummage = 뒤지기; vault = 뛰어넘기; Window = 창문; cooldown = 재사용 대기 시간; basic attack = 기본 공격; lunge attack = 돌진 공격; perk = 기술; Power = 능력; add-on = 애드온; offering = 공물; basekit = 기본 성능; Mori = 모리; PTB = PTB; map = 맵; loop / tile = 루프 구간; infection cooldown (The Mastermind) = 감염당 재사용 대기 시간 감소량; keep these perk names in English: Down to the Last, Will to Live, Keep Them Waiting, See How They Run',
};
const FILES = { pkc: ['pkc'], lol: ['lol'], tft: ['tft', 'lol'], hs: ['hs'], hsbg: ['hs'], 3932890: ['eft'], 381210: ['dbd'] };
// 흔한 낱말이 이름인 게임(데바데 기술 Hope · Agitation 등)은 원문에서도 대문자까지 같을 때만 이름으로 봄
const STRICT = new Set([3932890, 381210]);
const CHECKED = new Set(['m', 'a', 'p', 'c', 's', 'C', 'T', 'k', 'P']); // 잘못 옮긴 이름을 찾을 종류 (도구 · 아이템 · 증강 · 카드 이름은 흔한 낱말이 많아 빼고 넣기만)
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
export function has(text, name, loose = false, low = '') {
  if (!name || name.length < 2) return false;
  if (!latin(name)) return text.includes(name);
  if (!(loose ? low.includes(name.toLowerCase()) : text.includes(name))) return false;
  const key = (loose ? 'L' : 'S') + name;
  let r = RE.get(key);
  if (!r) RE.set(key, r = new RegExp('(?:^|[^A-Za-z0-9\u00C0-\u024F])' + reEsc(name) + (loose ? "(?:s|es|'s|\u2019s)?" : '') + '(?![A-Za-z0-9\u00C0-\u024F])', loose ? 'i' : ''));
  return r.test(text);
}
export const found = (terms, src, appid) => { const s = src.normalize('NFKC'), low = s.toLowerCase(), strict = STRICT.has(appid); return terms.filter(t => (strict ? [t[0]] : forms(t)).some(n => strict ? has(s, n) || has(s, n + 's') || has(s, n + "'s") : has(s, n, true, low))); };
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
// 연도가 틀렸나: 원문에도 없고 글을 올린 해(연말 · 연초면 다음 해 · 지난해도)도 아닌 연도 · 점검/이벤트 날짜가 올린 날에서 너무 먼 것
function badYears(s, src, n) {
  if (!n?.date) return [];
  const d = new Date(n.date * 1000), y = d.getUTCFullYear(), ok = new Set([y, ...(d.getUTCMonth() >= 9 ? [y + 1] : []), ...(d.getUTCMonth() <= 1 ? [y - 1] : [])].map(String)), out = [];
  for (const L of ['ko', 'en']) { const t = JSON.stringify(s[L] || {}), b = [...new Set(t.match(/(?<![\d.,])20[12]\d(?![\d.,]*\d)/g) || [])].filter(v => !ok.has(v) && !src.includes(v)); if (b.length) out.push(`${L}: year ${b.join(', ')} is not in the source (the announcement was posted on ${d.toISOString().slice(0, 10)})`); }
  for (const [k, v] of [['maint', s.maint?.start], ['event', s.event?.start]]) { const t = Date.parse(v || ''); if (t && Math.abs(t / 1000 - n.date) > 200 * 86400) out.push(`${k}.start ${v} is far from the posting date ${d.toISOString().slice(0, 10)}: check the year`); }
  return out;
}
// 영어 요약에는 공식 이름이 나오는데 같은 자리의 한국어 요약에는 그 한국어 이름이 없는 것 ("The Legion" → "리전" 처럼 소리대로 적은 것)
function misnamed(s, hits) {
  const out = new Map(), K = s.ko || {}, E = s.en || {};
  const cmp = (e, k) => { if (typeof e !== 'string' || typeof k !== 'string') return; for (const h of hits) if (h[1] && h[1] !== h[0] && h[0].length > 3 && has(e, h[0]) && !k.replace(/\s/g, '').includes(h[1].replace(/\s/g, '')) && !hits.some(o => o !== h && o[0].includes(h[0]) && has(e, o[0]))) out.set(h[0], h[1]); };
  cmp(E.title, K.title); cmp(E.summary, K.summary); for (const f of ['highlights', 'buffs', 'nerfs', 'fixes']) if (E[f]?.length === K[f]?.length) (E[f] || []).forEach((x, i) => cmp(x, K[f][i]));
  return [...out].slice(0, 12).map(([e, k]) => `ko: "${e}" must be written "${k}"`);
}
function problems(s, src, terms, hits, n) {
  const out = badYears(s, src, n), lines = L => { const o = s[L] || {}; return [o.highlights, o.buffs, o.nerfs, o.fixes].flat().filter(x => typeof x === 'string'); };
  if (!s.maint && !s.event) for (const L of ['ko', 'en']) {
    const b = badNumbers(src, lines(L)); if (b.length) out.push(`${L}: numbers not in the source: ${b.slice(0, 8).join(', ')}`);
  }
  if (STRICT.has(n?.appid)) out.push(...misnamed(s, hits));
  if (terms.length) {
    const txt = {}; for (const L of ['ko', 'en', 'ja', 'zh']) txt[L] = [s[L]?.title, s[L]?.summary, ...lines(L)].filter(x => typeof x === 'string').join('\n');
    for (const w of wrongNames(terms, hits, txt).slice(0, 8)) out.push(`${w.L}: "${w.n}" is the official name of "${w.en}", which is not in the source`);
    for (const w of untranslated(hits, txt).slice(0, 8)) out.push(`${w.L}: write the official ${w.L} name "${w.n}" instead of "${w.en}"`);
  }
  return out;
}

// 점검 · 이벤트 · 쿠폰 날짜의 연도를 잘못 적은 것 바로잡기(원문에 연도가 없으면 모델이 2023 · 2025 처럼 지어내곤 함) → 글을 올린 날에서 가장 가까운 해로
//   점검이 올린 날과 30일 넘게 떨어져 있으면 지어낸 날짜로 보고 뺌. i = data.json 의 글(고친 게 있으면 true)
export function fixDates(i) {
  const was = JSON.stringify([i.maint, i.ev, i.coupons]), DAY = 86400, far = t => Math.abs(t - i.date) > 200 * DAY;
  const near = t => { const d = new Date(t * 1000), Y = new Date(i.date * 1000).getUTCFullYear(); return [Y - 1, Y, Y + 1].map(y => { const x = new Date(d); x.setUTCFullYear(y); return x.getTime() / 1000; }).sort((a, b) => Math.abs(a - i.date) - Math.abs(b - i.date))[0]; };
  if (i.maint?.s) {
    let { s, e } = i.maint; if (far(s)) s = near(s); if (e && far(e)) e = near(e); if (e && e < s) e = null;
    if (Math.abs(s - i.date) > 30 * DAY) delete i.maint; else i.maint = { s, e: e || null };
  }
  if (i.ev) {
    let { s, e } = i.ev; const moved = s && far(s); if (moved) s = near(s);
    if (e && (moved && far(e) || e < i.date - 200 * DAY)) e = near(e); if (s && e && e < s) { const x = new Date(e * 1000); x.setUTCFullYear(x.getUTCFullYear() + 1); e = x.getTime() / 1000 - s < 200 * DAY ? x.getTime() / 1000 : null; }
    i.ev = { s: s || null, e: e || null };
  }
  for (const c of i.coupons || []) if (c.exp && c.exp < i.date - DAY) { c.exp = near(c.exp); if (c.exp < i.date - DAY) { const x = new Date(c.exp * 1000); x.setUTCFullYear(x.getUTCFullYear() + 1); c.exp = x.getTime() / 1000; } }
  return JSON.stringify([i.maint, i.ev, i.coupons]) !== was;
}

// ===== 요약 한 건 =====
export function promptOf(g, n, body, hits = []) {
  const F = '{"title":"short title: the version number or date first if there is one, then the main change","summary":"2-3 sentence summary","highlights":["key changes, max 6"],"buffs":["buffs, [] if none"],"nerfs":["nerfs, [] if none"],"fixes":["bug fixes, max 5"]}';
  return `Below is the official patch announcement for the game "${g.name}". Summarize it for gamers.
Never invent anything not in the source. If it is neither patch/update content, a server maintenance/downtime notice, an in-game event/sale/giveaway, nor a coupon/redeem-code announcement, isPatch=false.
If it announces an in-game event, sale, giveaway or limited-time campaign, set "event" to its period in UTC ISO 8601 ({"start":"...","end":"..."}, either null if unknown); otherwise "event":null.
If it contains coupon / redeem / gift codes, list every code exactly as written in "coupons": [{"code":"EXACTCODE","expires":"UTC ISO 8601 or null","reward":{"ko":"","en":"","ja":"","zh":"","pt":""}}] (reward = short description of what it gives, per language); otherwise "coupons":[]. Never make up codes.
If it announces server maintenance or downtime, set "maint" to the scheduled window converted to UTC ISO 8601 ({"start":"2026-01-31T02:00:00Z","end":"2026-01-31T06:00:00Z"}, end null if unknown); otherwise "maint":null. For a maintenance notice, the title should say it is maintenance and the summary should say when and what is affected.
Write the same summary in 5 languages: ko (Korean), en (English), ja (Japanese), zh (Simplified Chinese), pt (Brazilian Portuguese).
Use each language's official/common names for the game, characters and items. Copy every number exactly as the source gives it. If the source gives a date without a year, do not write a year (in ISO fields use the year that fits the posting date).
${glossaryText(hits)}${HOUSE[g.appid] ? `Korean terms for this game (English = Korean): ${HOUSE[g.appid]}${newNames(g.appid)}\n` : ''}Answer with JSON only:
{"isPatch":bool,"maint":null,"event":null,"coupons":[],"ko":${F},"en":${F},"ja":${F},"zh":${F},"pt":${F}}

Title: ${n.title}
Posted: ${n.date ? new Date(n.date * 1000).toISOString().slice(0, 10) : 'unknown'}
Source:
${body}`;
}
// full.mjs 가 정해 둔 새 이름(공식 번역이 아직 없는 지도 · 캐릭터)도 같은 말로
const newNames = a => { try { return Object.entries(JSON.parse(fs.readFileSync(new URL('glossary/new_names.json', import.meta.url), 'utf8'))[a] || {}).map(([e, k]) => `; ${e} = ${k}`).join(''); } catch { return ''; } };
export async function summarize(g, n, body) {
  n = { ...n, appid: g.appid };
  const terms = termsOf(g.appid), src = n.title + '\n' + body;
  const hits = terms.length ? found(terms, src, g.appid) : [];
  const prompt = promptOf(g, n, body, hits);
  let s = await gemini(prompt), chk = s?.isPatch ? problems(s, src, terms, hits, n) : [];
  if (hits.length) console.log('  이름표', hits.length, '개');
  if (chk.length) {
    console.log('  대조 → 다시 요약:', chk.join(' / '));
    try {
      await sleep(1500);
      const s2 = await gemini(prompt + `\n\nYour previous answer had these problems:\n- ${chk.join('\n- ')}\nFix them and answer with the complete JSON again. Use only numbers that are written in the source. For game terms, use the official names listed above, and only for terms that really appear in the source.`);
      const c2 = s2?.isPatch ? problems(s2, src, terms, hits, n) : null;
      if (c2 && c2.length <= chk.length) { s = s2; chk = c2; }
    } catch (e) { console.error('  다시 요약 실패', e.message); }
    if (chk.length) console.log('  남은 문제(chk):', chk.join(' / '));
  }
  return { s, chk };
}
