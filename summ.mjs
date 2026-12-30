// 글 하나 요약 (update.mjs 가 씀): 공식 이름표 → 프롬프트 → Gemini → 원문 대조 → 문제가 있으면 한 번 다시
// ① 공식 이름표(glossary/*.json, glossary_build.mjs)에서 원문에 나온 이름만 골라 프롬프트에 붙임
// ③ 한국어 공지를 읽는 게임(와우 · 하스스톤 · 롤 · 원신 등)은 공식 영어판(english.mjs)을 보고 이름을 바로잡음 → worldwide()
// ② 요약 뒤 대조: 원문에 없는 숫자(패치 내용 줄) · 원문에 없는 공식 이름(다른 기술 이름 등으로 잘못 옮긴 것)
//    → 문제를 알려 주고 한 번 다시 요약. 그래도 남으면 글은 그대로 올리고 chk 에 적어 둠(버리지 않음)
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { strangeNames } from './english.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEY = process.env.GEMINI_API_KEY;
const MODELS = (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest,gemini-3.8-flash').split(',');

// 문단 · 목록 · 제목 태그는 줄바꿈으로 (예전엔 그냥 지워서 "…90s)WhispersWhile within" 처럼 앞뒤 낱말이 붙었음)
// 글에 쓴 대괄호는 스팀이 \[이름] 처럼 적어 줌 → 꾸밈표가 아니므로 남김. 예전엔 [Oroberyl] ×900 · [Si] 같은 한 낱말 이름이 통째로 지워져 요약에 빈 자리가 났음
const TAGS = /\[\/?(?:b|i|u|s|c|p|h[1-6]|hr|url|img|video|code|color|size|font|center|left|right|strike|spoiler|noparse|quote|sticker|emoticon|carousel|expand|o?list|\*|tr|t[dh]|table|previewyoutube|dynamiclink)(?:=[^\]]*|\s+[\w-]+=[^\]]*)?\]/gi;
export function clean(s) {
  return s.replace(/\\\[/g, '\u0001').replace(/\[img[^\]]*\][^\[]*\[\/img\]/gi, '').replace(/\[\*\]/g, '\n- ').replace(/\[\/?(?:p|\*|o?list|h[1-6]|tr|table|hr|quote|carousel|expand)(?:[=\s][^\]]*)?\]/gi, '\n').replace(/\[\/t[dh]\]/gi, ' | ')
    .replace(TAGS, '')
    .replace(/<[^>]+>/g, '').replace(/\{STEAM_CLAN_IMAGE\}\S*/g, '').replace(/\u0001/g, '[').replace(/[ \t]*\n\s*\n+/g, '\n').replace(/\n- *\n+(?!- )/g, '\n- ').trim();
}

// 무료 한도(429)가 다 차면 그날은 더 부르지 않음 (헛도는 시간 줄이기)
let QUOTA_OUT = false;
export const quotaOut = () => QUOTA_OUT;   // 한도나 크레딧이 없어서 못 한 것은 글 탓이 아니므로 실패로 세지 않게
export const usage = {};   // 모델별 { n 번, i 넣은 토큰, o 나온 토큰(생각 포함) } — 실행 끝에 적어 둠(비용 확인용)
// ===== 돈 막기: 이 PC 에서 손으로 돌릴 때만 (GitHub 에서 저절로 도는 것은 그대로) =====
// · 금액을 정해 줘야만 AI 를 부름: WON=300 → 오늘 이 PC 에서 쓴 돈이 300원에 닿으면 멈춤 (여러 개를 함께 돌려도 장부 하나로 셈)
// · 같은 물음은 저장해 둔 답을 다시 씀 → 다시 돌려도 달라진 글만 돈이 듦 (한 번 도는 동안 같은 물음을 또 하면 다시 해 보라는 뜻이라 새로 부름)
const HERE = !process.env.GITHUB_ACTIONS, WON = +process.env.WON || 0, BOX = new URL('.cache/ai/', import.meta.url), asked = {};
const ledger = () => new URL(`won_${new Date(Date.now() + 324e5).toISOString().slice(0, 10)}.txt`, BOX);
export const spentToday = () => { try { return fs.readFileSync(ledger(), 'utf8').split('\n').reduce((a, x) => a + (+x || 0), 0); } catch { return 0; } };
const pay = w => { if (HERE) { fs.mkdirSync(BOX, { recursive: true }); fs.appendFileSync(ledger(), w.toFixed(2) + '\n'); } };
const price = (m, i, o) => (/lite/.test(m) ? i * 0.3 + o * 2.5 : i * 1.5 + o * 9) * 0.0015; // 100만 토큰 값($) x 1,500원, 넉넉히 잡음
// schema = 답 모양(있으면 그 모양으로만 답함 → JSON 이 깨지지 않음), think = 'low' 면 생각을 짧게(빠르고 쌈)
// images = [{ mimeType, data(base64) }] 를 글 앞에 붙임
export async function gemini(prompt, models = MODELS, { schema, think, images = [] } = {}) {
  const id = HERE && createHash('sha256').update(JSON.stringify([models, prompt, schema, think, images])).digest('hex').slice(0, 32), saved = id && new URL(`${id}_${asked[id] = (asked[id] || 0) + 1}.json`, BOX);
  if (saved && fs.existsSync(saved)) return JSON.parse(fs.readFileSync(saved, 'utf8'));
  if (QUOTA_OUT) throw new Error('quota out');
  let last, q429 = 0;
  for (const m of models) for (let k = 0; k < 2; k++) {
    const hold = price(m, prompt.length / 2 + images.length * 1100, 6000);   // 부르기 전에 먼저 적어 두고, 답이 오면 실제 값으로 바꿈
    if (HERE && spentToday() + hold > WON) { QUOTA_OUT = true; console.error(WON ? `정한 금액 ${WON}원에 닿아 멈춤 (오늘 이 PC 에서 약 ${Math.round(spentToday())}원)` : '금액을 안 정해서 AI 를 부르지 않음 (예: WON=300)'); throw new Error('quota out'); }
    pay(hold);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(120000),
        headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [...images.map(d => ({ inlineData: d })), { text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3, ...(schema && { responseSchema: schema }), ...(think && { thinkingConfig: { thinkingLevel: think } }) } }) });
      if (!r.ok) pay(-hold);   // 실패한 호출은 돈이 안 듦
      if (r.status === 402) { QUOTA_OUT = true; console.error('Gemini 크레딧이 바닥남 — 충전하면 다음 실행부터 이어서 함'); throw new Error('quota out'); }
      if (!r.ok) { if (r.status === 429) q429++; throw new Error(m + ' ' + r.status); }
      const j = await r.json(), u = j.usageMetadata || {}, c = usage[m] = usage[m] || { n: 0, i: 0, o: 0 };
      c.n++; c.i += u.promptTokenCount || 0; c.o += (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
      pay(price(m, u.promptTokenCount || 0, (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0)) - hold);
      const ans = JSON.parse(j.candidates[0].content.parts.map(p => p.text || '').join(''));
      if (saved) fs.writeFileSync(saved, JSON.stringify(ans));
      return ans;
    } catch (e) { if (QUOTA_OUT) throw e; last = e; await sleep(3000); }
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

// ===== 점검 시각 =====
// AI 는 원문에 적힌 시각과 시간대만 그대로 뽑고, UTC 로 바꾸는 것은 여기서 함 (AI 가 바꾸면 PT · UTC+8 을 자주 틀렸음)
const AREA = { P: ['America/Los_Angeles', -8], M: ['America/Denver', -7], C: ['America/Chicago', -6], E: ['America/New_York', -5], CE: ['Europe/Paris', 1], EE: ['Europe/Helsinki', 2], UK: ['Europe/London', 0], AU: ['Australia/Sydney', 10] };
const FIXED = { UTC: 0, GMT: 0, Z: 0, KST: 9, JST: 9, SGT: 8, HKT: 8, PHT: 8, WIB: 7, ICT: 7, MSK: 3, TRT: 3, BRT: -3, ART: -3, PET: -5 };
const NAMED = [[/pacific/i, 'P'], [/mountain/i, 'M'], [/central europ/i, 'CE'], [/eastern europ/i, 'EE'], [/central/i, 'C'], [/eastern/i, 'E'], [/korea|한국/i, 9], [/japan|日本/i, 9], [/china|beijing|北京/i, 8], [/singapore/i, 8], [/turk|istanbul/i, 3], [/brazil|brasil/i, -3], [/peru/i, -5]];
// 시간대 글 → UTC 와의 차이(시간) 후보들. t = 그 시각(서머타임을 따지려고). 모르면 []
//   PST · CET 처럼 적은 것은 여름에 그 고장 시각(서머타임)일 수도, 글자 그대로 표준시일 수도 있어 둘 다 돌려줌(앞의 것 = 그 고장 시각)
export function zoneHours(z, t) {
  z = String(z || '').normalize('NFKC').replace(/[\u2212\u2013\u2014]/g, '-').trim(); if (!z) return [];
  const m = z.match(/(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?([0-5]\d))?(?!\d)/i); if (m && +m[2] <= 14) return [(m[1] === '-' ? -1 : 1) * (+m[2] + (+m[3] || 0) / 60)];
  let a = null, w; for (w of z.toUpperCase().match(/[A-Z]+/g) || []) {
    if (w in FIXED) return [FIXED[w]];
    const k = w.match(/^([PMCE])[SD]?T$/)?.[1] || (/^CES?T$/.test(w) ? 'CE' : /^EES?T$/.test(w) ? 'EE' : w === 'BST' ? 'UK' : /^AE[SD]?T$/.test(w) ? 'AU' : ''); if (k) { a = k; break; }
  }
  if (a === null) { w = ''; for (const [r, v] of NAMED) if (r.test(z)) { a = v; break; } }
  if (a === null) return []; if (typeof a === 'number') return [a];
  const o = new Intl.DateTimeFormat('en-US', { timeZone: AREA[a][0], timeZoneName: 'longOffset' }).formatToParts(new Date(t)).find(p => p.type === 'timeZoneName').value.match(/([+-])(\d+):(\d+)/);
  const local = o ? (o[1] === '-' ? -1 : 1) * (+o[2] + o[3] / 60) : 0, std = /^([PMCE]|AE)ST$|^CET$|^EET$/.test(w) ? AREA[a][1] : /^([PMCE]|AE)DT$|^CEST$|^EEST$|^BST$/.test(w) ? AREA[a][1] + 1 : local;
  return [...new Set([local, std])];
}
// AI 가 적은 시간대가 원문에 정말 있나 (한국 시간이라고 적힌 글에 UTC 라고 답하곤 함)
export function zoneIn(z, src) {
  z = String(z || '').normalize('NFKC').replace(/[\u2212\u2013\u2014]/g, '-'); const t = src.normalize('NFKC').replace(/[\u2212\u2013\u2014]/g, '-'), m = z.match(/([+-])\s*0?(\d{1,2})/);
  if (m) return new RegExp('\\' + m[1] + '\\s*0?' + m[2] + '(?!\\d)').test(t) || m[1] === '+' && m[2] === '8' && /\bCST\b|beijing|北京/i.test(t) || +m[2] === 0 && /\b(?:UTC|GMT)\b/.test(t);
  if (/\b(?:UTC|GMT)\b/i.test(z)) return /\b(?:UTC|GMT)\b|\d Z\b|\dZ\b/i.test(t);
  return (z.match(/[A-Za-z]{2,}|[가-힣]{2,}|[\u3040-\u30ff\u4e00-\u9fff]{2,}/g) || []).some(w => t.toLowerCase().includes(w.toLowerCase()));
}
// 원문에 적힌 하루 중 시각(분) 모음: 21:00 · 9 PM · 3-7 PM · 오전 9시 30분 · 0900 UTC · midnight. 오전 · 오후가 안 적힌 12시 이하는 둘 다 넣음
export function timesIn(src) {
  const S = new Set(), t = src.normalize('NFKC'), PM = /p|오후|午後|下午|낮|저녁|밤/i, AM = /a|오전|午前|上午|새벽|아침/i;
  const add = (h, m, ap) => { h = +h; m = +m || 0; if (h > 24 || m > 59) return; if (ap && h <= 12 && (PM.test(ap) || AM.test(ap))) S.add((h % 12 + (PM.test(ap) ? 12 : 0)) * 60 + m); else { S.add(h % 24 * 60 + m); if (h <= 12) S.add((h + 12) % 24 * 60 + m); } };
  const KO = '(오전|오후|午前|午後|上午|下午|새벽|아침|낮|저녁|밤)?\\s*', EN = '([ap]\\.?\\s?m\\b)?';
  for (const m of t.matchAll(new RegExp(KO + '(\\d{1,2})\\s*:\\s*([0-5]\\d)(?:\\s*:\\s*[0-5]\\d)?\\s*' + EN, 'gi'))) add(m[2], m[3], m[4] || m[1]);
  for (const m of t.matchAll(/(\d{1,2})(?::([0-5]\d))?\s*(?:-|\u2013|~|to|until)\s*\d{1,2}(?::[0-5]\d)?\s*([ap]\.?m\b)/gi)) add(m[1], m[2], m[3]);
  for (const m of t.matchAll(/(\d{1,2})\s*([ap]\.?m\b)/gi)) add(m[1], 0, m[2]);
  for (const m of t.matchAll(new RegExp(KO + '(\\d{1,2})\\s*(?:시|時|点)(?!간|間)\\s*(?:(\\d{1,2})\\s*(?:분|分)|(반|半))?', 'g'))) add(m[2], m[4] ? 30 : m[3], m[1]);
  for (const m of t.matchAll(/\b([01]\d|2[0-4])([0-5]\d)\s*(?:UTC|GMT)\b/gi)) add(m[1], m[2]);
  if (/\bmidnight\b|자정/i.test(t)) S.add(0); if (/\bnoon\b|정오/i.test(t)) S.add(720);
  return S;
}
// 이벤트 · 쿠폰 날짜: 적힌 날짜(와 시각 · 시간대) → UTC ISO. 날짜만 있거나 시간대를 모르면 그날 낮 12시(UTC)로 적어, 어느 나라에서 봐도 같은 날짜로 보이게 함(쿠폰은 그날 끝)
export function dayUTC(v, zone, src, date, last = false) {
  const r = String(v || '').match(/(?:(\d{4}|\d{2})\s*[-/.]\s*)?(\d{1,2})\s*[-/.]\s*(\d{1,2})(?!\d)(?:[T ]+(\d{1,2}):(\d{2}))?/); if (!r || +r[2] > 12 || +r[3] > 31) return null; if (r[1]?.length === 2) r[1] = '20' + r[1]; else if (r[1] && !String(src).includes(r[1])) r[1] = ''; // 원문에 없는 해는 지어낸 것 → 올린 날에서 가까운 해
  const at = (date || Date.now() / 1000) * 1000, Y = new Date(at).getUTCFullYear(), y = +r[1] || [Y - 1, Y, Y + 1].sort((a, b) => Math.abs(Date.UTC(a, r[2] - 1, r[3]) - at) - Math.abs(Date.UTC(b, r[2] - 1, r[3]) - at))[0], d = Date.UTC(y, r[2] - 1, r[3]);
  if (r[4] !== undefined && timesIn(src).has(r[4] % 24 * 60 + +r[5])) {
    const t = d + (+r[4] * 60 + +r[5]) * 6e4; let z = zoneIn(zone, src) ? zoneHours(zone, t) : []; if (!z.length && (src.match(/[가-힣]/g) || []).length > 20 && !/server|서버/i.test(zone || '')) z = [9];
    if (z.length) return new Date(t - z[0] * 36e5).toISOString();
  }
  return new Date(d + (last ? 864e5 - 1000 : 432e5)).toISOString();
}
// AI 가 뽑은 { times: [{ start, end, zone }], hours } → { start, end } (UTC ISO). date = 글을 올린 때(초)
//   같은 점검을 여러 시간대로 적은 글이 많음 → 시간대마다 UTC 로 바꿔 보고 가장 많이 맞는 시각을 씀(제목 21:00 EST, 본문은 EST 20:00 · PET 20:00 · Turkey 04:00 같은 글)
//   원문에 없는 시각이거나 시간대를 모르면 null (한국어 원문에 시간대가 없으면 한국 시간)
export function maintUTC(m, src, date) {
  if (!m || !/maintenance|down ?time|offline|servers?\b|realms?\b|inaccessible|점검|서버|접속.{0,8}(?:불가|제한|어려)|メンテ|サーバ|维护|服务器/i.test(src)) return null;   // 점검 얘기가 아예 없는 글(매칭 설정 변경 등)
  const H = 36e5, T = timesIn(src), ko = (src.match(/[가-힣]/g) || []).length > 20, votes = new Map(), Y = new Date((date || Date.now() / 1000) * 1000).getUTCFullYear();
  // 해는 자주 잘못 적음(2022 · 2030) → 글을 올린 날에서 가장 가까운 해로
  const wall = v => { const r = String(v || '').match(/(?:\d{4}\s*[-/.]\s*)?(\d{1,2})\s*[-/.]\s*(\d{1,2})[T ]+(\d{1,2}):(\d{2})/); if (!r) return null; const at = date ? date * 1000 : Date.now(); return { min: r[3] % 24 * 60 + +r[4], t: [Y - 1, Y, Y + 1].map(y => Date.UTC(y, r[1] - 1, r[2], r[3], r[4])).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0] }; };
  for (const x of (Array.isArray(m?.times) ? m.times : []).slice(0, 12)) {
    const a = wall(x?.start); if (!a || !T.has(a.min)) continue;
    let zs = zoneIn(x.zone, src) ? zoneHours(x.zone, a.t) : []; if (!zs.length && ko && !/server|서버/i.test(x.zone || '')) zs = [9];
    const c = String(x.end || '').match(/(\d{1,2}):(\d{2})/), b = wall(x.end); let e = null;
    if (c && T.has(c[1] % 24 * 60 + +c[2])) { e = b && b.t > a.t && b.t - a.t <= 72 * H ? b.t : Math.floor(a.t / 864e5) * 864e5 + (+c[1] * 60 + +c[2]) * 6e4; if (e <= a.t) e += 864e5; }
    for (const z of zs) { const k = a.t - z * H, v = votes.get(k) || { n: 0, e: null }; v.n++; if (v.e === null && e !== null) v.e = e - z * H; votes.set(k, v); }
  }
  const best = [...votes].sort((a, b) => b[1].n - a[1].n)[0]; if (!best) return null;
  const s = best[0], e = best[1].e ?? (+m.hours > 0 && m.hours <= 72 ? s + m.hours * H : null);
  if (date && (e ?? s + 12 * H) < date * 1000 - 864e5) return null;   // 글보다 하루 넘게 먼저 끝난 점검(지난 공지 글귀가 그대로 남은 것)
  return { start: new Date(s).toISOString(), end: e === null ? null : new Date(e).toISOString() };
}

// ===== 다른 나라 글자가 섞인 말 =====
// 일본어 요약 속 한글, "어nihilation" 같은 깨진 낱말이 든 말만 골라 다시 씀(그 말 하나만 물어서 쌈). 그래도 남으면 그대로 둠
// 태국 · 아랍 · 히브리 · 인도 · 러시아 글자는 다섯 말 어디에도 안 씀 (예: "클로ปิด 베타", "モดの")
const ODD = '\\u0e00-\\u0e7f\\u0600-\\u06ff\\u0590-\\u05ff\\u0900-\\u0dff\\u0400-\\u052f', KANA = '\\u3041-\\u3096\\u30a1-\\u30fa', MIXED = { ko: new RegExp(`[가-힣][a-z]{2,}|[가-힣] [a-z]{4,} ?[가-힣]|(?<![A-Za-z0-9])u[0-9a-f]{4}[가-힣]|[${KANA}${ODD}]`), en: new RegExp(`[가-힣${KANA}\\u4e00-\\u9fff${ODD}]`), ja: new RegExp(`[가-힣${ODD}]`), zh: new RegExp(`[가-힣${KANA}${ODD}]`), pt: new RegExp(`[가-힣${KANA}\\u4e00-\\u9fff${ODD}]`) };
// "R-74М2" 의 М 처럼 영어 글자와 똑같이 생긴 러시아 글자는 AI 를 부르지 않고 영어 글자로 바꿈
const LOOK = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x' }, sameLook = x => typeof x === 'string' ? x.replace(/(?<=[A-Za-z0-9-])[АВЕКМНОРСТХаеорсух]|[АВЕКМНОРСТХаеорсух](?=[A-Za-z0-9-])/g, c => LOOK[c]) : x;
const LNAME = { ko: 'Korean', en: 'English', ja: 'Japanese', zh: 'Simplified Chinese', pt: 'Brazilian Portuguese' };
const PARTS = ['title', 'summary', 'highlights', 'buffs', 'nerfs', 'fixes'];
// 한국어가 통째로 깨진 글 (2026-12-17 에이펙스 "조치림을 밒회소다", "7,539걼의"): 잘 안 쓰는 글자(KS X 1001 의 2,350자 밖)가 두 가지 넘게 나옴. "궨트" 처럼 하나만 있는 글은 괜찮음
const COMMON = new Set(); try { const d = new TextDecoder('euc-kr'); for (let a = 0xb0; a <= 0xc8; a++) for (let b = 0xa1; b <= 0xfe; b++) COMMON.add(d.decode(Uint8Array.of(a, b))); } catch { }
export const broken = o => COMMON.size > 2000 && new Set((PARTS.flatMap(f => [o?.[f]].flat()).join(' ').match(/[가-힣]/g) || []).filter(c => !COMMON.has(c))).size >= 2;
export const mixed = (o, L) => PARTS.flatMap(f => [o?.[f]].flat()).some(x => typeof x === 'string' && MIXED[L].test(x)) || L === 'ko' && broken(o);
export async function unmix(s, game, names) {
  for (const L of L5) for (const f of PARTS) if (s[L]?.[f]) s[L][f] = Array.isArray(s[L][f]) ? s[L][f].map(sameLook) : sameLook(s[L][f]);
  for (const L of L5) for (let t = L === 'ko' && broken(s.ko) ? 1 : 0; t < 2 && s[L]?.title && mixed(s[L], L); t++) try {   // 한 번 고쳐 보고, 그래도 남으면(깨진 글은 바로) 다른 말에서 새로 옮김
    const base = L === 'en' || mixed(s.en, 'en') ? 'ko' : 'en', pick = x => Object.fromEntries(PARTS.map(f => [f, x?.[f] ?? (f === 'title' || f === 'summary' ? '' : [])])), o = pick(t ? s[base] : s[L]);
    const rule = `same keys, same number of items in the same order, same meaning and numbers. Use the official ${LNAME[L]} names of the game, characters and items; if you do not know one, write it ${L === 'ja' ? 'in katakana or in English letters' : L === 'ko' ? '한글로' : 'in English letters'}. ${L === 'ko' ? '' : 'Never write Korean letters. '}${callIt(names, [L]).trim()} Answer with JSON only.`;
    const r = await gemini(t ? `Translate this patch-notes summary for the game "${game}" into natural ${LNAME[L]}: ${rule}\n\n${JSON.stringify(o)}` : `This JSON is the ${LNAME[L]} version of a patch-notes summary for the game "${game}", but some words were left in another language or script. Write it again completely in natural ${LNAME[L]}: ${rule}

${LNAME[L]} version to correct:
${JSON.stringify(o)}

${LNAME[base]} version for reference:
${JSON.stringify(pick(s[base]))}`, undefined, { think: 'low' });
    if (r?.title && r.summary && !mixed(r, L) && PARTS.slice(2).every(f => (r[f] || []).length === o[f].length)) { s[L] = r; console.log('  섞인 글자 고침:', L); }
    else console.log('  섞인 글자가 남음:', L);
  } catch (e) { console.error('  섞인 글자 고치기 실패', L, e.message); }
  return s;
}

// ===== 요약 한 건 =====
// 게임 이름을 제멋대로 옮기지 않게 공식 이름을 알려 줌 (update.mjs 가 g.names 로 넘김)
// 스팀 글은 원문이 영어라 영어 · 포르투갈어 이름은 원문에서 그대로 옴 → 일본어 · 중국어만
const callIt = (names, langs, steam) => { const a = langs.filter(L => (steam ? /ja|zh/ : /en|ja|zh|pt/).test(L) && (names?.[L] || names?.en)).map(L => `"${names[L] || names.en}" in ${L}`); return a.length ? ` The game itself is called ${a.join(', ')}; never translate its name yourself.` : ''; };
export function promptOf(g, n, body, hits = [], langs = ['ko', 'en', 'ja', 'zh', 'pt']) {
  const F = '{"title":"short title: the version number or date first if there is one, then the main change","summary":"2-3 sentence summary","highlights":["key changes, max 6"],"buffs":["buffs, [] if none"],"nerfs":["nerfs, [] if none"],"fixes":["bug fixes, max 5"]}';
  return `Below is the official patch announcement for the game "${g.name}". Summarize it for gamers.
Never invent anything not in the source.
First decide "post": does this belong on a patch-notes site?
post=true if it contains any of these: patch notes, an update, a hotfix, balance or system changes (released or scheduled), or a list of known issues; a server maintenance or downtime notice, even a short one that lists no changes; a new season, expansion or DLC with new playable content; an in-game event, limited-time mode, login event or in-game collaboration that players can take part in; a coupon / redeem / gift code, also when it is only a reminder.
post=false if it is only: a sale or discount, an offer of items, cosmetics or bundles, merchandise, esports, streams, Twitch drops, contests, award votes, lists of winners or banned players, trailers and teasers, surveys, community news, or a developer diary without concrete changes.
If it announces an in-game event, giveaway or limited-time campaign, set "event" to its period: {"start":"YYYY-MM-DD HH:MM","end":"YYYY-MM-DD HH:MM","zone":"UTC"}. Copy the dates and times exactly as the source writes them (24-hour clock) and never convert them to another time zone; leave out HH:MM if the source gives only a date; start or end is null if it is not given; "zone" is the time zone written with them, null if none is written. The release date of an update, season or DLC is not an event. Otherwise "event":null.
If it contains coupon / redeem / gift codes, list every code exactly as written in "coupons": [{"code":"EXACTCODE","expires":"YYYY-MM-DD HH:MM copied as written, or null","zone":"the time zone written with it, or null","reward":{"ko":"","en":"","ja":"","zh":"","pt":""}}] (reward = short description of what it gives, per language); otherwise "coupons":[]. Never make up codes.
If it announces server maintenance or downtime and states the time of day it starts, set "maint" to {"times":[{"start":"YYYY-MM-DD HH:MM","end":"YYYY-MM-DD HH:MM","zone":"UTC"}],"hours":null}. Copy the times exactly as the source writes them (24-hour clock) and never convert them to another time zone. "end" is null if no end time is given. "zone" is the time zone written with that time (UTC, UTC+8, PT, PST, EST, CET, KST, Turkey ...; write CST as UTC+8 if it means China), null if none is written. If the source lists the same maintenance in several time zones, or the title and the text give different times, add one entry to "times" for each of them. "hours" is the expected length in hours if the source gives a length instead of an end time, else null. If there are several maintenances, use the first one that belongs to this announcement (the PC one if platforms differ). Otherwise "maint":null, also when the source gives only a date without a time of day, or when it is a hotfix or a setting change applied without server maintenance. For a maintenance notice, the title should say it is maintenance and the summary should say when and what is affected.
Write the same summary in ${langs.length} languages: ${langs.map(L => `${L} (${LNAME[L]})`).join(', ')}.
Use each language's official/common names for the game, characters and items.${callIt(g.names, langs, typeof g.appid === 'number')} Copy every number exactly as the source gives it. If the source gives a date without a year, do not write a year (in date fields use the year that fits the posting date). Write times of day with the time zone the source gives; do not convert them.
If the source title names an edition, server or platform (WoW: Forever, Classic, PTB, test server, console, mobile ...), keep it in the title.
If the source includes a Korean version of the notice, use its exact wording for all names and terms in "ko".
${glossaryText(hits)}${HOUSE[g.appid] ? `Korean terms for this game (English = Korean): ${HOUSE[g.appid]}${newNames(g.appid)}\n` : ''}Answer with JSON only:
{"post":bool,"maint":null,"event":null,"coupons":[],${langs.map(L => `"${L}":${F}`).join(',')}}

Title: ${n.title}
Posted: ${n.date ? new Date(n.date * 1000).toISOString().slice(0, 10) : 'unknown'}
Source:
${body}`;
}
// full.mjs 가 정해 둔 새 이름(공식 번역이 아직 없는 지도 · 캐릭터)도 같은 말로
const newNames = a => { try { return Object.entries(JSON.parse(fs.readFileSync(new URL('glossary/new_names.json', import.meta.url), 'utf8'))[a] || {}).map(([e, k]) => `; ${e} = ${k}`).join(''); } catch { return ''; } };
// 공식 영어판이 있는 글: 영어 요약의 이름을 영어판에 적힌 대로 바로잡고, 일본어 · 중국어 · 포르투갈어는 바로잡은 영어에서 옮김(한국어에서 옮기면 "포에버" → "ポエバー" 처럼 소리대로 적음)
// 한 번에 다 시키면 요약이 짧아져서(2026-12-30 시험) 요약과 나눔. 줄 수가 달라지거나 두 번 다 실패하면 false → 예전 방식으로
const KO_DAY = /(20\d\d)년 (\d{1,2})월 (\d{1,2})일/, EN_MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], PT_MON = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export async function worldwide(s, g, n, en, hits = []) {
  const pick = x => Object.fromEntries(PARTS.map(f => [f, x?.[f] ?? (f === 'title' || f === 'summary' ? '' : [])])), base = pick(s.en), odd = strangeNames(base, en, g.appid), F = '{"title":"","summary":"","highlights":[],"buffs":[],"nerfs":[],"fixes":[]}';
  const prompt = `Below is a summary of an official patch notice for the game "${g.name}" in Korean ("ko") and English ("en"). The English was translated from Korean, so many names in it are wrong. The official English version of the same notice is given after it.
Write the summary again in 4 languages: en (English), ja (Japanese), zh (Simplified Chinese), pt (Brazilian Portuguese).
en: for each line find the passage of the official English version it is about, and write every name and term (characters, skills, items, sets, bosses, places, modes, events, features) exactly as it is written there. Change nothing else.${odd.length ? ` The official version does not have these words of the current "en", so check each of them: ${odd.join(', ')}.` : ''}
ja, zh, pt: translate the corrected English, not the Korean, with all ordinary words (in the title too) in that language. Use the game's official names in that language; if you do not know one, keep the English name. Never write a Korean word by its sound.${callIt(g.names, ['ja', 'zh', 'pt'])}
In every language keep the same number of items in the same order, every number and all details; add nothing and leave nothing out. Write dates in en and pt the way the official English version writes them.
${glossaryText(hits)}Answer with JSON only: {"en":${F},"ja":${F},"zh":${F},"pt":${F}}

Summary:
${JSON.stringify({ ko: pick(s.ko), en: base })}

Official English version:
${en}`;
  let best = null, bad = null;
  for (let t = 0; t < 2; t++) try {
    const r = await gemini(prompt + (bad ? `\n\nThese names in your previous "en" are not in the official English version: ${bad.join(', ')}. Find the right names there and use them (in ja, zh and pt too).` : ''));
    const ok = ['en', 'ja', 'zh', 'pt'].every(L => r?.[L]?.title && r[L].summary && PARTS.slice(2).every(f => (r[L][f] || []).length === base[f].length)); if (!ok) { console.log('  영어판 대조: 줄 수가 달라 다시'); continue; }
    const x = strangeNames(r.en, en, g.appid); if (!best || x.length < best.x.length) best = { r, x };
    if (x.length < 2) break; bad = x.slice(0, 12); await sleep(1500);   // 하나쯤은 이름이 아닌 낱말일 때가 많음
  } catch (e) { console.error('  영어판 대조 실패', e.message); if (QUOTA_OUT) break; await sleep(1500); }
  if (!best) return false;
  console.log('  영어판에 없는 이름', odd.length, '→', best.x.length, best.x.join(', '));
  for (const L of ['en', 'ja', 'zh', 'pt']) s[L] = pick(best.r[L]);
  // 미국 공지의 날짜는 한국보다 하루 빠름 → 영어 · 포르투갈어 글에 적힌 패치 날짜를 영어판과 같게
  const a = n.title.match(KO_DAY), b = en.slice(0, 300).match(new RegExp(`(${EN_MON.join('|')}) (\\d{1,2}), (20\\d\\d)`));
  if (a && b) { const k = +a[2] - 1, sub = (o, re, to) => { for (const f of PARTS) o[f] = Array.isArray(o[f]) ? o[f].map(x => x.replace(re, to)) : o[f].replace(re, to); };
    for (const L of ['en', 'pt']) sub(s[L], new RegExp(`${EN_MON[k]} ${+a[3]}(?!\\d)(, ${a[1]})?`, 'g'), (m, y) => `${b[1]} ${b[2]}${y ? ', ' + b[3] : ''}`); sub(s.pt, new RegExp(`(?<!\\d)${+a[3]} de ${PT_MON[k]}( de ${a[1]})?`, 'gi'), (m, y) => `${b[2] === '1' ? '1º' : b[2]} de ${PT_MON[EN_MON.indexOf(b[1])]}${y ? ' de ' + b[3] : ''}`); }
  return true;
}
// 스팀에 공식 한국어판이 따로 있는 글: 영어를 옮기며 지어낸 한국어 이름을 공식 이름으로 바꿈 (2026-12-30: 그런 글 237개에서 따옴표로 적은 이름 4개 중 3개가 공식 이름과 달랐음)
// AI 는 "이 글자 → 공식 글자" 목록만 답하고, 바꾸는 것은 코드가 함: 공식 한국어판에 있는 글자로만 · 숫자는 그대로 · 이미 공식 이름이면 안 건드림 · 뒤의 조사도 맞춤 → 요약이 짧아지거나 내용이 바뀔 수 없음
const flat = s => String(s).toLowerCase().replace(/[^0-9a-z\u00c0-\u024f가-힣\u3041-\u30ff\u4e00-\u9fff]+/g, ''), digits = s => (String(s).match(/\d+/g) || []).join();
const JOSA = ['은|는', '이|가', '을|를', '과|와', '으로|로', '이나|나', '이라|라', '이랑|랑'], TAIL = '(?:은|는|이|가|을|를|과|와|으로|로|이나|나|이라|라|이랑|랑|의|에|에서|에게|도|만|까지|부터|처럼|보다|용|들|별|및)?';
const batchim = s => { const c = s.replace(/[^0-9A-Za-z가-힣]+$/, '').slice(-1); if (/[가-힣]/.test(c)) { const k = (c.charCodeAt(0) - 0xac00) % 28; return k === 8 ? 2 : k ? 1 : 0; } return /\d/.test(c) ? ({ 0: 1, 1: 2, 3: 1, 6: 1, 7: 2, 8: 2 })[c] || 0 : /[lr]/i.test(c) ? 2 : /[mn]/i.test(c) ? 1 : 0; };   // 0 받침 없음 · 1 있음 · 2 ㄹ
export function swapNames(o, list, official) {
  const F = flat(official), all = PARTS.flatMap(f => o[f] || []), use = new Map();
  for (const [a, b] of list) { const x = String(a ?? '').trim(), y = String(b ?? '').trim();
    if (x.length < 2 || !y || y.length > 80 || x === y || digits(x) !== digits(y) || !/[0-9A-Za-z가-힣]/.test(y) || !F.includes(flat(y)) || F.includes(flat(x)) || !all.some(l => l.includes(x))) continue; use.set(x, y); }
  if (!use.size) return [];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), keys = [...use.keys()].sort((a, b) => b.length - a.length), done = new Set();
  const re = new RegExp(`(?<![0-9A-Za-z가-힣])(${keys.map(esc).join('|')})(?=(['’"”」』》〉)\\]]*)${TAIL}(?![0-9A-Za-z가-힣]))(['’"”」』》〉)\\]]*)(${JOSA.join('|')})?(?![0-9A-Za-z가-힣])?`, 'g');
  const fix = l => l.replace(re, (m, a, _, close, josa, at) => { const b = use.get(a), k = batchim(b), next = l[at + m.length]; done.add(a); let j = josa || '';
    if (j && !/[0-9A-Za-z가-힣]/.test(next || '')) { const p = JOSA.find(x => x.split('|').includes(j)).split('|'); j = p[0] === '으로' ? (k === 1 ? '으로' : '로') : k ? p[0] : p[1]; } return b + (close || '') + j; });
  for (const f of PARTS) if (o[f]) o[f] = Array.isArray(o[f]) ? o[f].map(fix) : fix(o[f]);
  return [...done].map(a => [a, use.get(a)]);
}
export async function officialKo(s, g, kr) {
  const pick = x => Object.fromEntries(PARTS.map(f => [f, x?.[f] ?? (f === 'title' || f === 'summary' ? '' : [])])), F = flat(kr);
  const prompt = `"ko" below is a Korean summary of an official notice of the game "${g.name}". It was translated from the English notice, so many Korean names in it are made up. The official Korean version of the same notice is given after it.
Find every name and game term in "ko" (characters, skills, items, skins, sets, places, modes, events, currencies, systems, quests) that the official Korean version writes differently. "en" is the same summary in English and has the right English names; use it to find which official Korean name belongs to which.
Answer with JSON only: {"fix":[{"from":"the name exactly as it is written in ko","to":"the name exactly as it is written in the official Korean version"}]}
"from" and "to" are only the name itself, without quotation marks and without the particle after it. "to" must be copied letter by letter from the official Korean version. Leave out names that are already right, ordinary words, whole sentences, and names that the official Korean version does not have. If nothing is wrong, answer {"fix":[]}.

Summary:
${JSON.stringify({ ko: pick(s.ko), en: pick(s.en) })}

Official Korean version:
${kr.slice(0, 15000)}`;
  const r = await gemini(prompt, undefined, { schema: { type: 'OBJECT', properties: { fix: { type: 'ARRAY', items: { type: 'OBJECT', properties: { from: { type: 'STRING' }, to: { type: 'STRING' } }, required: ['from', 'to'] } } }, required: ['fix'] } });
  const list = (r?.fix || []).map(x => [x.from, x.to]), done = swapNames(s.ko, list, kr); console.log('  공식 한국어판 이름', list.length, '→ 바꿈', done.length, done.slice(0, 8).map(x => x.join('→')).join(', ')); return done;
}
export async function summarize(g, n, body, en = '', kr = '') {   // en = 같은 글의 공식 영어판(english.mjs, 없으면 ''), kr = 스팀에 따로 있는 공식 한국어판
  n = { ...n, appid: g.appid };
  const terms = termsOf(g.appid), src = n.title + '\n' + body;
  const hits = terms.length ? found(terms, src, g.appid) : [];
  const prompt = promptOf(g, n, body, hits, en ? ['ko', 'en'] : undefined);
  const ask = async p => { const s = await gemini(p); if (s) { s.isPatch = !!(s.post ?? s.isPatch); s.maint = s.maint ? maintUTC(s.maint, src, n.date) : null;
    if (s.event) { const z = s.event.zone; s.event = { start: dayUTC(s.event.start, z, src, n.date), end: dayUTC(s.event.end, z, src, n.date) }; if (!s.event.start && !s.event.end) s.event = null; }
    // 블리자드 게임은 한국 날짜가 미국보다 하루 뒤(미국 아침 = 한국 다음 날 새벽) → 시각이 안 적힌 날짜는 미국 아침 시각으로 적어 어느 나라에서 봐도 그 나라 공지와 같은 날짜로 보이게
    if (s.event && en && /^(?:wow|d4|hs|hsbg|ow2)$/.test(g.appid)) for (const k of ['start', 'end']) if (/T12:00:00\.000Z$/.test(s.event[k] || '')) s.event[k] = new Date(Date.parse(s.event[k]) - 17 * 36e5).toISOString();
    for (const c of Array.isArray(s.coupons) ? s.coupons : []) c.expires = dayUTC(c.expires, c.zone, src, n.date, true); } return s; };
  let s = await ask(prompt);
  // 점검 공지 · 쿠폰 번호가 든 글을 가끔 아니라고 답함 → 알려 주고 한 번 더 물음
  const must = /maintenance|downtime|점검|メンテナンス|维护/i.test(n.title) ? 'a server maintenance notice' : /(?:coupon|redeem|gift|promo)\w*\s+code\s*[:：]\s*[A-Z0-9]{4}/i.test(body) ? 'an announcement with a coupon code' : '';
  if (s && !s.isPatch && must) { console.log('  다시 물음:', must); await sleep(1500); s = await ask(prompt + `\n\nThis is ${must}, so "post" must be true. Answer with the complete JSON.`); }
  let chk = s?.isPatch ? problems(s, src, terms, hits, n) : [];
  if (hits.length) console.log('  이름표', hits.length, '개');
  if (chk.length) {
    console.log('  대조 → 다시 요약:', chk.join(' / '));
    try {
      await sleep(1500);
      const s2 = await ask(prompt + `\n\nYour previous answer had these problems:\n- ${chk.join('\n- ')}\nFix them and answer with the complete JSON again. Use only numbers that are written in the source. For game terms, use the official names listed above, and only for terms that really appear in the source.`);
      const c2 = s2?.isPatch ? problems(s2, src, terms, hits, n) : null;
      if (c2 && c2.length <= chk.length) { if (!s.maint) s2.maint = null; s = s2; chk = c2; }
    } catch (e) { console.error('  다시 요약 실패', e.message); }
    if (chk.length) console.log('  남은 문제(chk):', chk.join(' / '));
  }
  if (s?.isPatch && en && s.en?.title && !await worldwide(s, g, n, en, hits)) { console.log('  영어판 없이 다시'); if (!QUOTA_OUT) { const o = await ask(promptOf(g, n, body, hits)).catch(() => null); for (const L of ['ja', 'zh', 'pt']) if (o?.[L]?.title) s[L] = o[L]; } }
  if (s?.isPatch && kr && s.ko?.title) await officialKo(s, g, kr).catch(e => console.error('  공식 한국어판 대조 실패', e.message));   // 실패해도 글은 그대로 올림
  if (s?.isPatch) await unmix(s, g.name, g.names);
  return { s, chk };
}
