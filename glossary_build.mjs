// 공식 이름표: 게임 속 고유 이름(기술·특성·포켓몬 · 챔피언·스킬 · 카드 …)의 언어별 공식 이름 → glossary/<게임>.json
// 요약할 때 원문에 나온 이름만 골라 프롬프트에 붙이고, 요약 뒤 원문에 없는 공식 이름이 나오면 다시 쓰게 함(summ.mjs).
// 한 줄 = [en, ko, ja, zh, pt, 종류, 다른 표기…]  (빈 칸 = 그 언어 공식 이름 없음, pt 가 없으면 en)
// 종류: 포켓몬 m 기술 · a 특성 · p 포켓몬 · i 도구 · t 타입 / 롤 c 챔피언 · s 스킬 · i 아이템 · r 룬 · u 소환사 주문 / TFT C 챔피언 · T 특성 · I 아이템 · G 증강 / 하스스톤 h 카드
// 사용: node glossary_build.mjs   (원본이 그대로면(ETag · 버전) 다시 받지 않고, 결과가 같으면 파일도 안 고침)
import fs from 'node:fs';
const DIR = new URL('glossary/', import.meta.url);
fs.mkdirSync(DIR, { recursive: true });
const UA = { 'user-agent': 'patchnotes-glossary' };
const read = n => { try { return JSON.parse(fs.readFileSync(new URL(n + '.json', DIR), 'utf8')); } catch { return null; } };
const tidy = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
async function get(url, type = 'json', headers = {}) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, { headers: { ...UA, ...headers } });
      if (r.status === 304) return { status: 304 };
      if (!r.ok) throw new Error(r.status);
      return { status: 200, etag: r.headers.get('etag') || '', body: type === 'json' ? await r.json() : await r.text() };
    } catch (e) { if (k >= 2) throw new Error(url + ' ' + e.message); await new Promise(f => setTimeout(f, 2000 * (k + 1))); }
  }
}
function save(name, meta, rows) {
  const seen = new Set(), terms = [];
  for (const r of rows) {
    const t = r.map(tidy); while (t.length > 6 && !t[t.length - 1]) t.pop();
    if (!t[0] && !t[1]) continue;
    if (!t[4]) t[4] = t[0];
    const alts = [...new Set(t.slice(6).filter(x => x && !t.slice(0, 5).includes(x)))];
    const row = [...t.slice(0, 6), ...alts], k = row.join('|');
    if (seen.has(k)) continue; seen.add(k); terms.push(row);
  }
  terms.sort((a, b) => (a[0] || a[1]).localeCompare(b[0] || b[1], 'en') || a.join('|').localeCompare(b.join('|'), 'en'));
  const s = '{' + Object.entries(meta).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',') + ',"terms":[\n' + terms.map(t => JSON.stringify(t)).join(',\n') + '\n]}\n';
  const f = new URL(name + '.json', DIR);
  if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') === s) return console.log(name, '그대로', terms.length);
  fs.writeFileSync(f, s); console.log(name, '저장', terms.length);
}

// ── 포켓몬: PokeAPI 이름표 CSV (모든 기술·특성·도구·포켓몬·타입, 언어 id: en 9 · ko 3 · ja 11(가나 1) · zh-Hans 12(번체 4) · pt-BR 13)
async function pkc() {
  const B = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';
  const F = { m: 'move_names', a: 'ability_names', i: 'item_names', p: 'pokemon_species_names', t: 'type_names' };
  const old = read('pkc'), tags = {}; let same = !!old?.etag;
  for (const [k, f] of Object.entries(F)) {
    const r = await get(B + f + '.csv', 'text', old?.etag?.[k] ? { 'if-none-match': old.etag[k] } : {});
    if (r.status !== 304) same = false;
  }
  if (same) return console.log('pkc 원본 그대로');
  const rows = [];
  for (const [k, f] of Object.entries(F)) {
    const r = await get(B + f + '.csv', 'text'); tags[k] = r.etag;
    const by = new Map();
    for (const line of r.body.split(/\r?\n/).slice(1)) {
      const c = csv(line); if (c.length < 3) continue;
      const [id, lang, name] = c;
      if (!by.has(id)) by.set(id, {}); by.get(id)[lang] = name;
    }
    for (const n of by.values()) {
      if (!n[9] || k === 'i' && /^(TM|TR|HM)\d|Data Card|^\?\?\?$/.test(n[9])) continue;
      rows.push([n[9], n[3], n[11] || n[1], n[12] || n[4], n[13] || n[9], k, n[1], n[4]]);
    }
  }
  save('pkc', { source: 'PokeAPI (pokeapi/pokeapi data/v2/csv)', etag: tags }, rows);
}
function csv(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur); return out;
}

// ── 롤 · TFT: Riot Data Dragon (버전이 바뀔 때만)
const LOC = { en: 'en_US', ko: 'ko_KR', ja: 'ja_JP', zh: 'zh_CN', pt: 'pt_BR' };
const L5 = ['en', 'ko', 'ja', 'zh', 'pt'];
async function riot() {
  const V = (await get('https://ddragon.leagueoflegends.com/api/versions.json')).body[0];
  if (read('lol')?.v === V && read('tft')?.v === V) return console.log('롤 · TFT 버전 그대로', V);
  const dd = async (L, f) => (await get(`https://ddragon.leagueoflegends.com/cdn/${V}/data/${LOC[L]}/${f}.json`)).body;
  const D = {};
  for (const L of L5) D[L] = { full: await dd(L, 'championFull'), item: await dd(L, 'item'), rune: await dd(L, 'runesReforged'), sum: await dd(L, 'summoner'),
    tc: await dd(L, 'tft-champion'), tt: await dd(L, 'tft-trait'), ti: await dd(L, 'tft-item'), tg: await dd(L, 'tft-augments') };
  const row = (f, k) => [...L5.map(L => { try { return f(L); } catch { return ''; } }), k];
  const lol = [];
  for (const id of Object.keys(D.en.full.data)) {
    const c = L => D[L].full.data[id];
    lol.push(row(L => c(L).name, 'c'), row(L => c(L).passive.name, 's'));
    for (let k = 0; k < 4; k++) lol.push(row(L => c(L).spells[k].name, 's'));
  }
  for (const id of Object.keys(D.en.item.data)) lol.push(row(L => D[L].item.data[id].name, 'i'));
  const runes = L => new Map(D[L].rune.flatMap(t => [[t.id, t.name], ...t.slots.flatMap(s => s.runes.map(r => [r.id, r.name]))]));
  const RN = Object.fromEntries(L5.map(L => [L, runes(L)]));
  for (const id of RN.en.keys()) lol.push(row(L => RN[L].get(id), 'r'));
  for (const id of Object.keys(D.en.sum.data)) lol.push(row(L => D[L].sum.data[id].name, 'u'));
  save('lol', { source: 'Riot Data Dragon', v: V }, lol);
  const tft = [];
  const bad = s => !s || /[@{}]|^tft/i.test(s) || /^(Unknown|Missing|Debug)/i.test(s);
  for (const [f, k] of [['tc', 'C'], ['tt', 'T'], ['ti', 'I'], ['tg', 'G']])
    for (const id of Object.keys(D.en[f].data)) { const r = row(L => D[L][f].data[id].name, k); if (!bad(r[0])) tft.push(r); }
  save('tft', { source: 'Riot Data Dragon (TFT)', v: V }, tft);
}

// ── 하스스톤: HearthstoneJSON 카드 (정규 카드 + 전장 영웅 · 영웅 능력 · 하수인 · 주문 · 장신구 · 변칙 …)
async function hs() {
  const HL = { en: 'enUS', ko: 'koKR', ja: 'jaJP', zh: 'zhCN', pt: 'ptBR' };
  const old = read('hs');
  const first = await get('https://api.hearthstonejson.com/v1/latest/enUS/cards.json', 'json', old?.etag ? { 'if-none-match': old.etag } : {});
  if (first.status === 304) return console.log('하스스톤 원본 그대로');
  const C = { en: new Map(first.body.map(c => [c.dbfId, c])) };
  for (const L of L5.slice(1)) C[L] = new Map((await get(`https://api.hearthstonejson.com/v1/latest/${HL[L]}/cards.json`)).body.map(c => [c.dbfId, c]));
  const heroPowers = new Set([...C.en.values()].filter(c => c.battlegroundsHero).map(c => c.heroPowerDbfId));
  const rows = [];
  for (const c of C.en.values()) {
    if (!(c.collectible || c.isBattlegroundsPoolMinion || c.isBattlegroundsPoolSpell || c.battlegroundsHero || c.battlegroundsTimewarpCard
      || heroPowers.has(c.dbfId) || /^BATTLEGROUND_/.test(c.type || ''))) continue;
    rows.push([...L5.map(L => C[L].get(c.dbfId)?.name || ''), 'h']);
  }
  save('hs', { source: 'HearthstoneJSON', etag: first.etag }, rows);
}

for (const [n, f] of [['포켓몬', pkc], ['롤 · TFT', riot], ['하스스톤', hs]])
  try { await f(); } catch (e) { console.error(n, '이름표 실패', e.message); process.exitCode = 1; }
