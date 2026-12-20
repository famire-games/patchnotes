// 디스코드 게임별 알림 설정 (GitHub Actions 'discord-setup' 에서 손으로 실행)
// 1) 게임마다 역할(멘션 가능)을 만듦 — 이미 있으면 그대로
// 2) 서버 온보딩(채널 및 역할 고르기)에 "알림 받을 게임" 질문을 25개씩 나눠 넣음 — 다른 질문은 그대로 둠
// 3) #패치노트 채널 초대 링크(만료 없음)
// 결과 = discord_roles.json { guild, invite, roles: { 게임: 역할id } } → update.mjs 가 새 글에 그 역할을 멘션
import fs from 'node:fs';
const BOT = process.env.DISCORD_BOT_TOKEN, WP = process.env.DISCORD_WEBHOOK_PATCH;
if (!BOT || !WP) { console.error('DISCORD_BOT_TOKEN · DISCORD_WEBHOOK_PATCH 필요'); process.exit(1); }
const API = 'https://discord.com/api/v10';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function call(method, path, body) {
  for (let t = 0; t < 5; t++) {
    const r = await fetch(API + path, { method, headers: { authorization: 'Bot ' + BOT, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (r.status === 429) { const j = await r.json(); await sleep((j.retry_after || 1) * 1000 + 200); continue; }
    const txt = await r.text();
    if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${txt.slice(0, 400)}`);
    return txt ? JSON.parse(txt) : null;
  }
  throw new Error('429 반복');
}

const hook = await (await fetch(WP)).json();
const guild = hook.guild_id, patchCh = hook.channel_id;
console.log('서버', guild, '채널', patchCh);

const OUT = 'discord_roles.json';
const saved = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { roles: {} };
const games = [...new Set(JSON.parse(fs.readFileSync('site/data.json', 'utf8')).items.map(i => i.game).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
console.log('게임', games.length);

// 1) 역할
const roles = await call('GET', `/guilds/${guild}/roles`);
const byId = new Map(roles.map(r => [r.id, r])), byName = new Map(roles.map(r => [r.name, r]));
const map = {};
for (const g of games) {
  let r = (saved.roles[g] && byId.get(saved.roles[g])) || byName.get(g);
  if (!r) { r = await call('POST', `/guilds/${guild}/roles`, { name: g.slice(0, 100), mentionable: true, permissions: '0' }); console.log('역할 만듦', g); await sleep(300); }
  map[g] = r.id;
}

// 2) 온보딩 질문 (🔔 로 시작하는 질문만 우리 것 — 바꿔 끼움)
const MARK = '🔔 ';
let sf = (BigInt(Date.now()) - 1420070400000n) << 22n; const nid = () => String(sf++);   // 새 질문 · 선택지 id (디스코드 snowflake 꼴)
const chunks = []; for (let i = 0; i < games.length; i += 50) chunks.push(games.slice(i, i + 50));   // 선택지 최대 50
let onboardingOk = false;
try {
  const ob = await call('GET', `/guilds/${guild}/onboarding`);
  const others = (ob.prompts || []).filter(p => !p.title.startsWith(MARK)); console.log("기존 질문", others.length);
  const mine = chunks.map((c, k) => ({
    id: nid(), type: 1, title: `${MARK}알림 받을 게임 (${c[0].slice(0, 6)} ~ ${c[c.length - 1].slice(0, 6)})`.slice(0, 100),
    single_select: false, required: false, in_onboarding: true,
    options: c.map(g => ({ id: nid(), title: g.slice(0, 50), description: '새 패치 · 점검 · 쿠폰 글이 올라오면 멘션', role_ids: [map[g]], channel_ids: [] })),
  }));
  await call('PUT', `/guilds/${guild}/onboarding`, {
    prompts: [...others, ...mine], default_channel_ids: ob.default_channel_ids, enabled: ob.enabled, mode: ob.mode,
  });
  onboardingOk = true; console.log('온보딩 질문', mine.length, '개 넣음');
} catch (e) { console.error('온보딩 실패 —', e.message); }

// 3) 초대 링크
let invite = saved.invite;
if (!invite) {
  try { const iv = await call('POST', `/channels/${patchCh}/invites`, { max_age: 0, max_uses: 0, unique: false }); invite = 'https://discord.gg/' + iv.code; }
  catch (e) { console.error('초대 링크 실패 —', e.message); }
}
fs.writeFileSync(OUT, JSON.stringify({ guild, invite, onboarding: onboardingOk, roles: map }, null, 1));
console.log('저장', OUT, '초대', invite);
