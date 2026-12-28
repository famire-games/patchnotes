// 새 글 알림: update.mjs 가 남긴 .fresh.json 의 글을 디스코드 · 텔레그램 · 블루스카이로 보냄
// 사이트가 새 글을 담고 배포된 뒤에 보냄(WAIT_DEPLOY=1 이면 사이트의 ver.json 이 이번 data.json 으로 바뀔 때까지 최대 8분 기다림)
// → 알림 링크를 눌렀을 때 글이 바로 보이게. 사용: node notify.mjs (키는 GitHub Secrets)
import fs from 'node:fs';
const DIR = new URL('.', import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fresh = [];
try { fresh = JSON.parse(fs.readFileSync(new URL('.fresh.json', DIR), 'utf8')).gids || []; } catch {}
if (!fresh.length) { console.log('알릴 새 글 없음'); process.exit(0); }
const db = JSON.parse(fs.readFileSync(new URL('site/data.json', DIR), 'utf8'));
if (process.env.WAIT_DEPLOY === '1') {
  const t0 = Date.now(); let ok = false;
  while (Date.now() - t0 < 8 * 60e3) {
    try { const v = await (await fetch('https://patchworkgg.pages.dev/ver.json?t=' + Date.now(), { cache: 'no-store' })).json(); if (v.updated >= db.updated) { ok = true; break; } } catch {}
    await sleep(15000);
  }
  console.log(ok ? '사이트 배포 확인 ' + Math.round((Date.now() - t0) / 1000) + '초' : '사이트 배포 확인 못 함(8분) — 그래도 보냄');
}
// ===== 디스코드 알림: 새 글 → 공식 서버 채널 웹훅 (주소는 GitHub Secrets 에만 둠) =====
// DISCORD_WEBHOOK_PATCH = 모든 새 글(패치·점검), DISCORD_WEBHOOK_EVENT = 쿠폰·이벤트 글만
{
  const WP = process.env.DISCORD_WEBHOOK_PATCH, WE = process.env.DISCORD_WEBHOOK_EVENT;
  const BOT = process.env.DISCORD_BOT_TOKEN;
  // 게임별 알림 역할 (discord_setup.mjs 가 만든 discord_roles.json) — 그 게임 새 글에 멘션
  let ROLES = {}; try { ROLES = JSON.parse(fs.readFileSync(new URL('discord_roles.json', DIR), 'utf8')).roles || {}; } catch {}
  const news = fresh.map(g => db.items.find(i => i.gid === g)).filter(Boolean).slice(0, 25);
  const PIDd = i => String(i.gid || i.url).replace(/[\/.#$\[\]]/g, '_').slice(0, 500);
  const day = t => t ? new Date(t * 1000).toISOString().slice(0, 10) : '?';
  const embed = i => ({
    title: (`[${i.game}] ${i.title}`).slice(0, 250),
    url: i.full?.ko ? 'https://patchworkgg.pages.dev/ko/p/' + PIDd(i).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120) : 'https://patchworkgg.pages.dev/?lang=ko&p=' + encodeURIComponent(PIDd(i)),
    description: [i.maint && `🛠 점검 ${new Date(i.maint.s * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`,
      i.ev && `📅 이벤트 ${day(i.ev.s)} ~ ${day(i.ev.e)}`, i.summary, i.full?.ko && `📋 바뀐 점 전체 ${i.full.ko}개를 한국어로 정리했습니다`].filter(Boolean).join('\n').slice(0, 1500),
    color: i.coupons ? 0x2fbf71 : i.ev ? 0x9b6cff : i.maint ? 0xe0a030 : 0x5aa9ff,
    ...(i.coupons && { fields: i.coupons.slice(0, 10).map(c => ({ name: '🎁 ' + c.code, value: ((c.reward.ko || c.reward.en || '-') + (c.exp ? ` (~${day(c.exp)})` : '')).slice(0, 200), inline: false })) }),
    ...(i.img && { thumbnail: { url: i.img } }),
    footer: { text: 'Patchwork' }, timestamp: new Date(i.date * 1000).toISOString() });
  const post = async (hook, i, ping) => {
    try { const r = await fetch(hook + (hook.includes('?') ? '&' : '?') + 'wait=true', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ embeds: [embed(i)], ...(ping && ROLES[i.game] && { content: '<@&' + ROLES[i.game] + '>', allowed_mentions: { roles: [ROLES[i.game]] } }) }) });
      if (!r.ok) console.error('디스코드 실패', r.status, (await r.text()).slice(0, 200));
      // 공지 채널이면 봇이 "발행" → 팔로우한 다른 서버로 전달 (웹훅은 스스로 발행 못 함, 채널당 시간당 10개 제한)
      else if (BOT) { const m = await r.json();
        const c = await fetch(`https://discord.com/api/v10/channels/${m.channel_id}/messages/${m.id}/crosspost`, { method: 'POST', headers: { authorization: 'Bot ' + BOT } });
        if (!c.ok) console.error('디스코드 발행 실패', c.status, (await c.text()).slice(0, 200)); }
    } catch (e) { console.error('디스코드 실패', e.message); }
    await sleep(1200);
  };
  // 게임별 공지 채널: 서버에 "타르코프-패치" 처럼 게임 별명(games.json nick)이 들어간 공지 채널이 있으면 그 게임 새 글을 거기에도 올리고 발행
  // → 다른 서버가 그 채널만 팔로우하면 그 게임 소식만 받아 감. 채널은 사용자가 만들고, 여기서는 이름으로 찾기만 함
  const GCH = {};
  if (BOT && news.length) try {
    const nick = JSON.parse(fs.readFileSync(new URL('games.json', DIR), 'utf8')).filter(g => g.nick), guild = JSON.parse(fs.readFileSync(new URL('discord_roles.json', DIR), 'utf8')).guild;
    if (news.some(i => nick.some(g => g.name === i.game))) {
      const r = await fetch(`https://discord.com/api/v10/guilds/${guild}/channels`, { headers: { authorization: 'Bot ' + BOT } });
      if (r.ok) for (const c of await r.json()) { const g = c.type === 5 && nick.find(g => c.name.includes(g.nick)); if (g) GCH[g.name] = c.id; }
      else console.error('디스코드 채널 목록 실패', r.status);
    }
  } catch (e) { console.error('디스코드 게임 채널 찾기 실패', e.message); }
  const postCh = async (ch, i) => {
    try {
      const H = { 'content-type': 'application/json', authorization: 'Bot ' + BOT }, A = `https://discord.com/api/v10/channels/${ch}/messages`;
      const r = await fetch(A, { method: 'POST', headers: H, body: JSON.stringify({ embeds: [embed(i)] }) });
      if (!r.ok) return console.error('디스코드 게임 채널 실패', r.status, (await r.text()).slice(0, 200));
      const c = await fetch(`${A}/${(await r.json()).id}/crosspost`, { method: 'POST', headers: H });
      if (!c.ok) console.error('디스코드 게임 채널 발행 실패', c.status, (await c.text()).slice(0, 200)); else console.log('디스코드 게임 채널 발행', i.game);
    } catch (e) { console.error('디스코드 게임 채널 실패', e.message); }
    await sleep(1200);
  };
  for (const i of news) {
    if (GCH[i.game]) await postCh(GCH[i.game], i);
    if (WP) await post(WP, i, true);   // 멘션은 #패치노트에서만 (두 번 울리지 않게)
    if (WE && (i.ev || i.coupons)) await post(WE, i, !WP);
  }
  if (news.length && (WP || WE)) console.log('디스코드 알림', news.length);
}

// ===== 해외 알림: Telegram 채널 · Bluesky 계정에 새 글을 영어로 (키는 GitHub Secrets) =====
// TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID(@채널이름), BSKY_HANDLE + BSKY_APP_PASSWORD
{
  const TG = process.env.TELEGRAM_BOT_TOKEN, TGC = process.env.TELEGRAM_CHAT_ID;
  const BH = process.env.BSKY_HANDLE, BP = process.env.BSKY_APP_PASSWORD;
  const news = fresh.map(g => db.items.find(i => i.gid === g)).filter(Boolean).slice(0, 15);
  if (news.length && ((TG && TGC) || (BH && BP))) {
    const FILEo = i => String(i.gid || i.url).replace(/[\/.#$\[\]]/g, '_').slice(0, 500).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);
    const en = i => i.i18n?.en?.title ? i.i18n.en : null;
    const one = i => {
      const t = en(i) || i, L = en(i) ? '' : '/ko';
      const g = (en(i) && db.names?.[i.game]?.en) || i.game;
      return { g, title: t.title, summary: t.summary || '', url: `https://patchworkgg.pages.dev${L}/p/${FILEo(i)}` };
    };
    let bsky = null;
    if (BH && BP) try {
      const r = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: BH, password: BP }) });
      bsky = r.ok ? await r.json() : (console.error('Bluesky 로그인 실패', r.status), null);
    } catch (e) { console.error('Bluesky 로그인 실패', e.message); }
    const cut = (s, n) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };
    for (const i of news) {
      const m = one(i), tag = '#' + m.g.replace(/[^\p{L}\p{N}]/gu, '');
      if (TG && TGC) try {
        const h = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
        const r = await fetch(`https://api.telegram.org/bot${TG}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: TGC, parse_mode: 'HTML', text: `<b>${h(m.g)}</b> · ${h(m.title)}\n\n${h(cut(m.summary, 600))}\n\n<a href="${m.url}">Read the summary on Patchwork</a>` }) });
        if (!r.ok) console.error('Telegram 실패', r.status, (await r.text()).slice(0, 200));
      } catch (e) { console.error('Telegram 실패', e.message); }
      if (bsky) try {
        const text = cut(`${m.g}: ${m.title}`, 250) + `\n\n${tag} #patchnotes`;
        const enc = new TextEncoder(), facets = [];
        for (const t of [tag, '#patchnotes']) { const at = text.lastIndexOf(t), s = enc.encode(text.slice(0, at)).length;
          if (at >= 0 && t.length > 1) facets.push({ index: { byteStart: s, byteEnd: s + enc.encode(t).length }, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: t.slice(1) }] }); }
        const r = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + bsky.accessJwt },
          body: JSON.stringify({ repo: bsky.did, collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.post', text, facets, langs: [en(i) ? 'en' : 'ko'], createdAt: new Date().toISOString(),
            embed: { $type: 'app.bsky.embed.external', external: { uri: m.url, title: cut(`${m.g} – ${m.title}`, 200), description: cut(m.summary, 280) } } } }) });
        if (!r.ok) console.error('Bluesky 실패', r.status, (await r.text()).slice(0, 200));
      } catch (e) { console.error('Bluesky 실패', e.message); }
      await sleep(1500);
    }
    console.log('해외 알림', news.length, TG ? 'telegram' : '', bsky ? 'bluesky' : '');
  }
}

