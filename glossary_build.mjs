// 공식 이름표: 게임 속 고유 이름(기술·특성·포켓몬 · 챔피언·스킬 · 카드 …)의 언어별 공식 이름 → glossary/<게임>.json
// 요약할 때 원문에 나온 이름만 골라 프롬프트에 붙이고, 요약 뒤 원문에 없는 공식 이름이 나오면 다시 쓰게 함(summ.mjs).
// 한 줄 = [en, ko, ja, zh, pt, 종류, 다른 표기…]  (빈 칸 = 그 언어 공식 이름 없음, pt 가 없으면 en)
// 종류: 포켓몬 m 기술 · a 특성 · p 포켓몬 · i 도구 · t 타입 / 롤 c 챔피언 · s 스킬 · i 아이템 · r 룬 · u 소환사 주문 / TFT C 챔피언 · T 특성 · I 아이템 · G 증강 / 하스스톤 h 카드
//       타르코프 M 지도 · R 상인 · q 퀘스트 · e 아이템 · H 은신처 / 데바데 k 살인마 · v 생존자 · P 기술 · i 아이템 · d 애드온 · o 오퍼링 · M 지도 · w 능력 용어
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

// ── 타르코프(tarkov.dev JSON) · 데드 바이 데이라이트(dbd.tricky.lol): 게임 속 공식 번역. 새 패치 이름이 들어오게 하루에 한 번만 다시 받음
const DAYOLD = o => o?.at && Date.now() / 1000 - o.at < 86000;
const now = () => Math.floor(Date.now() / 1000);
async function many(list) { const out = {}; for (let k = 0; k < list.length; k += 5) await Promise.all(list.slice(k, k + 5).map(async ([key, url]) => { out[key] = (await get(url)).body; })); return out; }
// 이름표가 그대로면 받은 날짜만 바뀌므로 파일을 다시 쓰지 않음 → 날짜는 파일이 바뀔 때만 · 확인한 날짜는 .cache 에
const CK = new URL('../.cache/', DIR), ckf = n => new URL('gl_' + n + '.txt', CK);
const checked = n => { try { return DAYOLD({ at: +fs.readFileSync(ckf(n), 'utf8') }); } catch { return false; } };
const mark = n => { fs.mkdirSync(CK, { recursive: true }); fs.writeFileSync(ckf(n), String(now())); };
async function eft() {
  if (read('eft') && checked('eft')) return console.log('타르코프 하루 안에 확인함');
  const K = ['maps', 'traders', 'tasks', 'items', 'hideout'], T = { maps: 'M', traders: 'R', tasks: 'q', items: 'e', hideout: 'H' };
  const D = await many(K.flatMap(k => L5.map(L => [k + L, 'https://json.tarkov.dev/regular/' + k + '_' + L])));
  const cut = (s, en) => { s = tidy(s); const e = '(' + en + ')'; return s.toLowerCase().endsWith(e.toLowerCase()) ? s.slice(0, -e.length).trim() : s; };   // "물품 보관함 (Item case)" → "물품 보관함"
  const rows = [];
  for (const k of K) for (const [id, v] of Object.entries(D[k + 'en'].data)) {
    if (!/ (?:name|nickname)$/i.test(id) || typeof v !== 'string') continue;
    const en = tidy(v); if (en.length < 3 || en.length > 90 || / Default$/.test(en)) continue;
    if (k === 'tasks' && en.split(' ').length < 2 && en !== 'Collector') continue;   // 한 낱말 퀘스트 이름(Checking · Supplier)은 보통 낱말과 헷갈림
    const r = L5.map(L => cut(D[k + L].data[id] || '', en)); r[0] = en;
    if (r.slice(1).every(x => !x || x === en)) continue;                             // 번역이 없는 이름은 넣을 필요 없음
    rows.push([...r, T[k]]);
  }
  if (rows.length < 1000) throw new Error('이름이 너무 적음 ' + rows.length);
  save('eft', { source: 'tarkov.dev (json.tarkov.dev)' }, rows); mark('eft');
}
// 능력 용어 — 게임 속 설명문(영어 · 한국어)을 나란히 보고 고른 것 (dbd.tricky.lol 에는 이름만 따로 있지 않음)
const DBD_TERMS = `Feral Frenzy=음산한 광기; Feral Slash=음산한 베기; Divine Light=신성한 빛; Zealous=열정; Night Shroud=밤의 장막; Blood Fury=핏빛 분노; Yamaoka's Haunting=야마오카의 원혼;
Chainsaw Sprint=전기톱 질주; Chainsaw Sweep=전기톱 싹쓸이; Tantrum=울부짖음; Overdrive=증속 구동; Blink=점멸; Bear Trap=곰덫; Bear Traps=곰덫; Phantasm Trap=환영 덫; Static Blast=정전기 폭발; Illusionary Red Stain=환영 같은 붉은 불빛;
Affliction of Calm=침착함의 고통; Affliction of Order=질서의 고통; Affliction of Discipline=징계의 고통; Dream Projection=꿈 투영; Dream Snare=꿈 올가미; Jump Scare=깜짝 폴짝; Ambush=매복; Afterpiece Antidote=특제 해독제;
Vile Purge=끔찍한 숙청; Corrupt Purge=부정한 숙청; Ingest Corruption=부패 흡수; Fountain of Devotion=헌신의 웅덩이; Pool of Devotion=헌신의 웅덩이; The Redeemer=구속자; Reel=감기; Punishment of the Damned=지옥의 처벌; Cage of Atonement=속죄의 우리; Final Judgment=최종 판결;
Lethal Rush=치명적인 질주; Slam=충돌; Pounce=덮치기; Crushing Victor=달라붙어있는 빅터; Victor=빅터; Charlotte=샬롯; Summons of Pain=고통의 소환; Dire Crow=절망의 까마귀; Dire Crows=절망의 까마귀; Birds of Torment=절망의 까마귀;
Condemned=죽음의 선고; Manifestation=실체화; Projection=투영; Nightfall=나이트폴; Remnant=잔류물; Virulent Bound=악성 속박; Uroboros Infection=우로보로스 감염; First Aid Spray=응급 처치 스프레이; Intestinal Whip=창자 채찍; Slaughtering Strike=살육 공격;
Slice & Dice=쓱싹쓱싹; Hidey-Ho Mode=만나서 반가워 모드; Headlong Flight=황급한 도주; Leech Meter=거머리 미터기; Leeching Gland=거머리샘; Omnipresent Evil=편재한 악; Evil Incarnate=인간의 모습을 한 악; Pursuer=추적자; Stalker=스토커; Stalk=미행;
Bat Form=박쥐 형태; Wolf Form=늑대 형태; Shapeshift=변신; Scent Orb=향기 구체; Houndsense=사냥개의 감각; Kagune Leap=카구네 도약; Kagune Leaps=카구네 도약; Enraged Mode=분노 모드; Fire Axe=불 도끼; Security Doors=경비실 문; Security System=보안 시스템; Glowing Fungi=발광 곰팡이;
Corporeal Weave=살결의 직조; Moonlight Burrow=월광 굴; Mist Clouds=안개 구름; Blighted Generator=황폐화된 발전기; Blighted Hook=황폐화된 갈고리; Regurgitate=역류; Laceration=열상; Snap Out Of It=정신 가다듬기;
Bag of Toys=장난감 주머니; Acid Bottle=산성 병; Acid Puddle=산성 웅덩이; Flamethrower=화염방사기; Handgun=권총; Flail=철퇴; Bike Horn=자전거 경음기; Torture=고문; Tortured=고문; Deadliness=살상력; Terrified=공포; Taunt=조롱;
Power Struggle=힘찬 발버둥; Fast Locker Entry=빠른 캐비닛 입장; Fast Locker Exit=빠른 캐비닛 퇴장; Fragile Pallet=부서지기 쉬운 판자; Scourge Hook=재앙의 갈고리; Scourge Hooks=재앙의 갈고리; Killer Instinct=살인마의 본능; Terror Radius=공포 범위; Red Stain=붉은 불빛;
Haste=이동 속도 증가; Hindered=근육 손상; Exhausted=탈진; Oblivious=인지 불가능; Exposed=약점 노출; Broken=치료 불능; Mangled=깊은 상흔; Hemorrhage=출혈; Haemorrhage=출혈; Blindness=실명; Undetectable=감지 불가능; Endurance=인내; Incapacitated=불구화; Deep Wound=심각한 부상; Bloodlust=분노`;
async function dbd() {
  if (read('dbd') && checked('dbd')) return console.log('데바데 하루 안에 확인함');
  const K = ['characters', 'perks', 'items', 'addons', 'offerings', 'maps'], T = { perks: 'P', items: 'i', addons: 'd', offerings: 'o', maps: 'M' }, Q = { en: 'en', ko: 'ko', ja: 'ja', pt: 'pt-BR' };
  const D = await many(K.flatMap(k => Object.keys(Q).map(L => [k + L, 'https://dbd.tricky.lol/api/' + k + '?locale=' + Q[L]])));
  const rows = [];
  for (const k of K) for (const [id, o] of Object.entries(D[k + 'en'])) {
    const en = tidy(o.name); if (en.length < 3 || en.startsWith('@')) continue;
    const r = L5.map(L => tidy(D[k + L]?.[id]?.name)); if (r.slice(1).every(x => !x || x === en)) continue;
    rows.push([...r, k === 'characters' ? (o.role === 'killer' ? 'k' : 'v') : T[k]]);
  }
  const have = new Set(rows.map(r => r[0]));
  for (const x of DBD_TERMS.split(';')) { const [e, w] = x.split('=').map(t => t.trim()); if (e && w && !have.has(e)) rows.push([e, w, '', '', '', 'w']); }
  if (rows.length < 800) throw new Error('이름이 너무 적음 ' + rows.length);
  save('dbd', { source: 'dbd.tricky.lol' }, rows); mark('dbd');
}

for (const [n, f] of [['포켓몬', pkc], ['롤 · TFT', riot], ['하스스톤', hs], ['타르코프', eft], ['데바데', dbd]])
  try { await f(); } catch (e) { console.error(n, '이름표 실패', e.message); process.exitCode = 1; }
