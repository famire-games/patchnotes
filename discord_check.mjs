// 게임별 공지 채널을 봇이 찾는지 · 글을 쓸 수 있는지 확인 (읽기만 함, Actions 'discord-check' 에서 손으로 실행)
import fs from 'node:fs';
const H = { authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN };
const get = async p => { const r = await fetch('https://discord.com/api/v10' + p, { headers: H }); if (!r.ok) throw new Error(p + ' ' + r.status + ' ' + (await r.text()).slice(0, 200)); return r.json(); };
const { guild } = JSON.parse(fs.readFileSync('discord_roles.json', 'utf8'));
const nick = JSON.parse(fs.readFileSync('games.json', 'utf8')).filter(g => g.nick);
const me = await get('/users/@me'), mem = await get(`/guilds/${guild}/members/${me.id}`), roles = await get(`/guilds/${guild}/roles`), chs = await get(`/guilds/${guild}/channels`);
const P = { '채널 보기': 1n << 10n, '메시지 보내기': 1n << 11n, '링크 첨부': 1n << 14n };
const perms = (c, ids, uid) => {
  let p = roles.filter(r => r.id === guild || ids.includes(r.id)).reduce((a, r) => a | BigInt(r.permissions), 0n);
  if (p & 8n) return ~0n;
  const ow = c.permission_overwrites || [], ap = l => { for (const o of l) p &= ~BigInt(o.deny); for (const o of l) p |= BigInt(o.allow); };
  ap(ow.filter(o => o.id === guild)); ap(ow.filter(o => ids.includes(o.id))); ap(ow.filter(o => o.id === uid));
  return p;
};
const show = p => Object.entries(P).map(([k, b]) => k + (p & b ? ' O' : ' X')).join(', ');
let bad = 0;
for (const g of nick) {
  const c = chs.find(c => c.type === 5 && c.name.includes(g.nick));
  if (!c) { console.log('확인:', g.nick, '공지 채널 없음'); bad++; continue; }
  const b = perms(c, mem.roles, me.id);
  console.log('확인:', c.name, '| 봇:', show(b), '| 일반 사람:', show(perms(c, [], '')));
  if (Object.values(P).some(x => !(b & x))) bad++;
}
process.exit(bad ? 1 : 0);
