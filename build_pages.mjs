// 검색 등록용 정적 페이지: 패치마다 한 장(언어별), 게임마다 목록 한 장, sitemap.xml·RSS(feed.xml)
// 영어 = 기본(/p/, /g/), 다른 언어 = /ko/p/ 처럼 앞에 언어. 번역이 있는 언어만 만든다.
import fs from 'fs';
process.env.TZ = 'UTC';   // 날짜 표시를 서버(Actions)와 같게 — 내 PC(한국 시간)에서 만들면 날짜가 하루씩 달라져 페이지가 전부 바뀜
const DIR = new URL('./site/', import.meta.url);
const BASE = 'https://patchworkgg.com';
const db = JSON.parse(fs.readFileSync(new URL('data.json', DIR)));
const LANGS = ['en', 'ko', 'ja', 'zh', 'pt'];
const HL = { en: 'en', ko: 'ko', ja: 'ja', zh: 'zh-Hans', pt: 'pt-BR' };
const UI = {
  en: { pn: 'Patch Notes', sum: 'Summary', hl: 'Key changes', buff: 'Buffs', nerf: 'Nerfs', fix: 'Bug fixes', cp: 'Coupon codes', src: 'Official announcement', open: 'Rate & discuss on Patchwork', all: 'All patch notes', latest: 'Latest {g} patch notes, summarized: buffs, nerfs and bug fixes at a glance.', home: 'Home' },
  ko: { pn: '패치노트', sum: '요약', hl: '주요 변경', buff: '상향', nerf: '하향', fix: '버그 수정', cp: '쿠폰 코드', src: '공식 공지 원문', open: 'Patchwork에서 평가·댓글 보기', all: '전체 패치노트', latest: '{g} 최신 패치노트 요약: 상향·하향·버그 수정을 한눈에.', home: '홈' },
  ja: { pn: 'パッチノート', sum: '概要', hl: '主な変更', buff: '上方修正', nerf: '下方修正', fix: 'バグ修正', cp: 'クーポンコード', src: '公式告知', open: 'Patchworkで評価・コメント', all: 'すべてのパッチノート', latest: '{g}の最新パッチノート要約：上方・下方修正、バグ修正をひと目で。', home: 'ホーム' },
  zh: { pn: '更新公告', sum: '摘要', hl: '主要改动', buff: '加强', nerf: '削弱', fix: '错误修复', cp: '兑换码', src: '官方公告', open: '在 Patchwork 评分和讨论', all: '全部更新公告', latest: '{g} 最新更新公告摘要：加强、削弱与错误修复一目了然。', home: '首页' },
  pt: { pn: 'Notas de atualização', sum: 'Resumo', hl: 'Principais mudanças', buff: 'Buffs', nerf: 'Nerfs', fix: 'Correções', cp: 'Códigos de cupom', src: 'Anúncio oficial', open: 'Avalie e comente no Patchwork', all: 'Todas as notas', latest: 'Últimas notas de atualização de {g} resumidas: buffs, nerfs e correções.', home: 'Início' },
};
const PID = i => String(i.gid || i.url).replace(/[\/.#$\[\]]/g, '_').slice(0, 500);
const FILE = i => PID(i).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);
const GAMES = JSON.parse(fs.readFileSync(new URL('games.json', import.meta.url))), NICK = new Map(GAMES.filter(g => g.nick).map(g => [g.appid, g.nick]));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GN = (g, L) => L === 'ko' ? g : (db.names?.[g]?.[L] || db.names?.[g]?.en || g);
const gslug = i => String(typeof i.appid === 'number' ? 'steam-' + i.appid : i.appid).replace(/[^A-Za-z0-9_-]/g, '_');
const pre = L => L === 'en' ? '' : '/' + L;
const TX = (i, L) => L === 'ko' ? i : i.i18n?.[L];
// 원문 링크: 한국어 공지를 읽은 글(와우 · 롤 · 원신 등)도 다른 언어 화면에서는 공식 영어 페이지로(주소만 다르고 글 번호가 같음, 2026-12-30 에 101개 전부 열리는 것 확인). 영어판이 없는 곳(넥슨 등)과 한국에만 올라온 글(koOnly)은 그대로
const ENPAGE = /^(https:\/\/(?:(?:news|overwatch|hearthstone)\.blizzard|(?:www|teamfighttactics)\.leagueoflegends|playvalorant|(?:hsr|genshin)\.hoyoverse)\.com\/)(?:ko-kr|(ko))(?=\/)/;
const SRC = (i, L) => { const m = L !== 'ko' && !i.koOnly && ENPAGE.exec(i.url); return m ? { url: i.url.replace(ENPAGE, m[2] ? '$1en' : '$1en-us'), name: TX(i, 'en')?.title || i.origTitle } : { url: i.url, name: i.origTitle }; };
const langsOf = i => LANGS.filter(L => TX(i, L)?.title);
const day = (t, L) => new Date(t * 1000).toLocaleDateString({ en: 'en-US', ko: 'ko-KR', ja: 'ja-JP', zh: 'zh-CN', pt: 'pt-BR' }[L], { year: 'numeric', month: 'long', day: 'numeric' });
const iso = t => new Date(t * 1000).toISOString();

const CSS = `:root{--bg:#0f1115;--card:#171a21;--line:#262a33;--tx:#e6e8ec;--mute:#8a909c;--acc:#5aa9ff;--up:#4cc38a;--down:#ef6b6b}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.7 system-ui,"Malgun Gothic",sans-serif}
header{border-bottom:1px solid var(--line)}.wrap{max-width:820px;margin:0 auto;padding:0 16px}.top{display:flex;gap:12px;align-items:center;padding:12px 16px}
.top a{color:inherit;text-decoration:none;font-weight:700;font-size:19px}.top b{color:var(--acc)}.lg{margin-left:auto;font-size:13px}.lg a{color:var(--mute);font-size:13px;font-weight:400;margin-left:8px}
main{padding:20px 16px 40px}h1{font-size:24px;line-height:1.35;margin:6px 0}.meta{color:var(--mute);font-size:13px}.meta a{color:var(--acc)}
h2{font-size:16px;margin:24px 0 6px}.up{color:var(--up)}.down{color:var(--down)}li{color:#cfd3da}.hero{width:100%;border-radius:10px;margin:14px 0}
.btn{display:inline-block;background:var(--acc);color:#071425;padding:9px 16px;border-radius:8px;font-weight:600;text-decoration:none;margin:22px 0}
.list a{display:block;padding:10px 0;border-bottom:1px solid var(--line);color:var(--tx);text-decoration:none}.list a:hover{color:var(--acc)}.list small{color:var(--mute);display:block}`;
const AD = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2407147539092560" crossorigin="anonymous"></script>';

// 게임 글 · 목록 페이지를 열면 그 게임 조회 수 +1 (익명 합계, patchnotes-tick Worker) → 많이 보는 게임을 더 자주 확인
const HIT = a => a == null ? '' : `<script>try{navigator.sendBeacon('https://patchnotes-tick.famire-patchnotes.workers.dev/hit',JSON.stringify({a:${JSON.stringify(String(a))}}))}catch(e){}</script>`;
// 전체 정리(site/full/<글>.json, full.mjs 가 만듦): 공식 공지의 항목을 빠짐없이 옮긴 한국어 목록. 항목 앞 탭 수 = 들여쓰기
const FULL = i => { try { const f = JSON.parse(fs.readFileSync(new URL(`full/${FILE(i)}.json`, DIR), 'utf8')); return f.ko?.length ? f : null; } catch { return null; } };
const FULLCSS = 'main{word-break:keep-all;overflow-wrap:anywhere}.toc{display:flex;flex-wrap:wrap;gap:4px 16px;margin:10px 0 0;padding:0;font-size:14px}.toc a{color:var(--acc);text-decoration:none}h3{font-size:15px;margin:22px 0 4px;scroll-margin-top:12px}main ul ul{margin:2px 0 6px}main li{margin:3px 0}button.btn{border:0;font:inherit;font-weight:600;cursor:pointer;margin:10px 0 4px}';
// 글 복사 단추: 전체 정리를 커뮤니티에 그대로 붙여 넣을 글로 만들어 복사 (제목 · 요약 · 바뀐 점 전부 · 맨 아래 원문과 이 페이지 주소)
const COPY = `<script>(()=>{const b=document.getElementById('cp'),o=b.textContent;b.onclick=async()=>{const L=[b.dataset.t,'',document.querySelector('main>p:not(.meta)').textContent],w=(u,d)=>{for(const l of u.children){L.push('  '.repeat(d)+'- '+l.firstChild.textContent);for(const c of l.children)if(c.tagName==='UL')w(c,d+1)}};
for(const e of document.querySelectorAll('#all~h3,#all~ul')){if(e.tagName==='H3')L.push('','■ '+e.textContent);else w(e,0)}
L.push('','원문: '+b.dataset.u,'한국어 정리: '+document.querySelector('link[rel=canonical]').href,'※ AI로 번역해 정리한 글입니다. 뜻이 다르게 읽히면 원문이 맞습니다.');const x=L.join('\\n');let ok=true;
try{await navigator.clipboard.writeText(x)}catch{const a=document.createElement('textarea');a.value=x;a.style.cssText='position:fixed;top:0;opacity:0';document.body.append(a);a.select();ok=document.execCommand('copy');a.remove()}
b.textContent=ok?'복사했습니다':'복사하지 못했습니다';setTimeout(()=>b.textContent=o,2500)}})()</script>`;
const tree = items => { let h = '', d = -1; for (const x of items) { const t = x.replace(/^\t+/, ''), k = Math.min(x.length - t.length, d + 1); if (k > d) h += '<ul>'; else h += '</li>' + '</ul></li>'.repeat(d - k); h += '<li>' + esc(t); d = k; } return h + '</li></ul>'.repeat(d + 1); };
const fullHtml = (f, i, copyTitle) => `<h2 id="all">바뀐 점 전체 (${f.n}개)</h2><p class="meta">공식 공지의 항목을 빠짐없이 한국어로 옮기고 숫자와 이름을 원문과 대조했습니다.${f.miss ? ` 확인하지 못해 뺀 항목이 ${f.miss}개 있습니다.` : ''} 뜻이 다르게 읽히면 <a href="${esc(i.url)}" rel="nofollow noopener" target="_blank">원문</a>이 맞습니다.</p><button class="btn" id="cp" data-t="${esc(copyTitle)}" data-u="${esc(i.url)}">글 복사 (커뮤니티에 붙여 넣기)</button>${f.ko.length > 4 ? `<nav class="toc">${f.ko.map((s, k) => s.h ? `<a href="#s${k + 1}">${esc(s.h)}</a>` : '').join('')}</nav>` : ''}${f.ko.map((s, k) => `${s.h ? `<h3 id="s${k + 1}">${esc(s.h)}</h3>` : ''}${tree(s.items)}`).join('')}${COPY}`;
function page({ L, path, alts, title, desc, body, ld, img, app, css = '' }) {
  const links = alts.map(a => `<link rel="alternate" hreflang="${HL[a]}" href="${BASE}${pre(a)}${path}">`).join('\n')
    + (alts.includes('en') ? `\n<link rel="alternate" hreflang="x-default" href="${BASE}${path}">` : '');
  return `<!doctype html>
<html lang="${HL[L]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc).slice(0, 300)}">
<link rel="canonical" href="${BASE}${pre(L)}${path}">
${links}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc).slice(0, 300)}"><meta property="og:type" content="article"><meta property="og:site_name" content="Patchwork"><meta property="og:image" content="${esc(img || BASE + '/og.png')}">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="Patchwork" href="${BASE}${pre(L)}/feed.xml">
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}
${AD}
<style>${CSS}${css}</style>
</head>
<body>
<header><div class="wrap top"><a href="/?lang=${L}">Patch<b>work</b></a><span class="lg">${alts.filter(a => a !== L).map(a => `<a href="${pre(a)}${path}">${a.toUpperCase()}</a>`).join('')}</span></div></header>
<main class="wrap">${body}</main>
<script>window.LANG=${JSON.stringify(L)}</script><script src="/i18n.js"></script><script src="/foot.js"></script>${HIT(app)}
</body>
</html>`;
}

const out = (rel, s) => { const u = new URL('.' + rel, DIR); fs.mkdirSync(new URL('./', u), { recursive: true }); fs.writeFileSync(u, s); };
const outP = (rel, s) => out(rel + '.html', s);
// 예전 생성물 지우고 새로
for (const L of LANGS) for (const d of ['p', 'g']) fs.rmSync(new URL(`.${pre(L)}/${d}/`, DIR), { recursive: true, force: true });

const items = db.items.filter(i => i.title).sort((a, b) => b.date - a.date);
const urls = []; // [path, alts, lastmod]
let n = 0;
// 이벤트 · 쿠폰 날짜: 첫 화면(보는 사람 시간)과 같게 그 언어를 쓰는 곳의 시간으로. 날짜만 있는 것(0시 · 23:59 UTC)은 적힌 날짜 그대로
const ZONE = { ko: 'Asia/Seoul', ja: 'Asia/Tokyo', zh: 'Asia/Shanghai', pt: 'America/Sao_Paulo', en: 'UTC' };
const evd = (t, L) => t ? new Date(t * 1000).toLocaleDateString(L === 'ko' ? 'ko-KR' : L === 'ja' ? 'ja-JP' : L === 'zh' ? 'zh-CN' : L === 'pt' ? 'pt-BR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: t % 86400 === 0 || t % 86400 >= 86340 ? 'UTC' : ZONE[L] }) : '';
for (const i of items) {
  const alts = langsOf(i), path = `/p/${FILE(i)}`;
  for (const L of alts) {
    const t = TX(i, L), U = UI[L], g = GN(i.game, L);
    const sec = (h, a, c = '') => a?.length ? `<h2 class="${c}">${h}</h2><ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    const f = L === 'ko' && i.full?.ko ? FULL(i) : null, nick = L === 'ko' && NICK.get(i.appid);
    const title = f ? `${nick && !t.title.includes(nick) ? nick + ' ' : ''}${t.title} (바뀐 점 전체 ${f.n}개) – ${g} ${U.pn}` : `${t.title} – ${g} ${U.pn}`;
    const body = `<div class="meta"><a href="${pre(L)}/g/${gslug(i)}">${esc(g)}</a> · <time datetime="${iso(i.date)}">${day(i.date, L)}</time></div>
<h1>${esc(t.title)}</h1>${i.maint ? `<p class="meta"><b>UTC ${new Date(i.maint.s * 1000).toISOString().slice(0, 16).replace("T", " ")} ~${i.maint.e ? " " + new Date(i.maint.e * 1000).toISOString().slice(11, 16) : ""}</b></p>` : ""}${i.img ? `<img class="hero" src="${esc(i.img)}" alt="${esc(g)}" loading="lazy">` : ''}
${i.ev ? `<p class="meta"><b>${evd(i.ev.s, L)} ~ ${evd(i.ev.e, L)}</b></p>` : ''}${i.coupons ? `<h2>🎁 ${U.cp}</h2><ul>${i.coupons.map(c => `<li><b><code>${esc(c.code)}</code></b> ${esc(c.reward[L] || c.reward.en || '')}${c.exp ? ' (~' + evd(c.exp, L) + ')' : ''}</li>`).join('')}</ul>` : ''}
<p>${esc(t.summary)}</p>${sec(U.hl, t.highlights)}${sec(U.buff, t.buffs, 'up')}${sec(U.nerf, t.nerfs, 'down')}${sec(U.fix, t.fixes)}${f ? fullHtml(f, i, `[${nick || g}] ${t.title} (바뀐 점 ${f.n}개 전체)`) : ''}
<a class="btn" href="/?lang=${L}&p=${encodeURIComponent(PID(i))}">${U.open}</a>
<p class="meta">${U.src}: <a href="${esc(SRC(i, L).url)}" rel="nofollow noopener" target="_blank">${esc(SRC(i, L).name)}</a></p>`;
    outP(pre(L) + path, page({ L, path, alts, title, desc: t.summary, body, img: i.img, app: i.appid, css: f ? FULLCSS : '',
      ld: { '@context': 'https://schema.org', '@type': 'Article', headline: t.title.slice(0, 110), datePublished: iso(i.date), ...(i.mod && { dateModified: iso(i.mod) }), description: t.summary, about: { '@type': 'VideoGame', name: g }, ...(i.img && { image: i.img }), publisher: { '@type': 'Organization', name: 'Patchwork' } } }));
    n++;
  }
  if (alts.length) urls.push([path, alts, iso(Math.max(i.date, i.mod || 0))]);
}
// 게임별 목록
const byGame = new Map();
for (const i of items) { const k = gslug(i); if (!byGame.has(k)) byGame.set(k, []); byGame.get(k).push(i); }
for (const [slug, list] of byGame) {
  const alts = LANGS.filter(L => list.some(i => TX(i, L)?.title)), path = `/g/${slug}`;
  for (const L of alts) {
    const U = UI[L], g = GN(list[0].game, L), mine = list.filter(i => TX(i, L)?.title);
    const body = `<h1>${esc(g)} ${U.pn}</h1><p class="meta">${esc(U.latest.replace('{g}', g))}</p><div class="list">${mine.map(i => `<a href="${pre(L)}/p/${FILE(i)}">${esc(TX(i, L).title)}<small>${day(i.date, L)}</small></a>`).join('')}</div>
<a class="btn" href="/?lang=${L}&game=${encodeURIComponent(list[0].game)}">${U.all}</a>`;
    outP(pre(L) + path, page({ L, path, alts, title: `${g} ${U.pn} | Patchwork`, desc: U.latest.replace('{g}', g), body, app: list[0].appid,
      ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${g} ${U.pn}`, about: { '@type': 'VideoGame', name: g } } }));
  }
  urls.push([path, alts, iso(list[0].date)]);
}
// 언어별 게임 모음(/games, /ko/games …): 첫 화면(JS)에서 못 찾는 게임 목록을 검색엔진이 따라가게
{
  const games = [...byGame].map(([slug, list]) => [slug, list]);
  const alts = LANGS.filter(L => games.some(([, l]) => l.some(i => TX(i, L)?.title))), path = '/games';
  for (const L of alts) {
    const U = UI[L], mine = games.filter(([, l]) => l.some(i => TX(i, L)?.title)).sort((a, b) => b[1][0].date - a[1][0].date);
    const body = `<h1>${U.all}</h1><p class="meta">${esc(U.latest.replace('{g}', '').trim())}</p><div class="list">${mine.map(([slug, l]) => `<a href="${pre(L)}/g/${slug}">${esc(GN(l[0].game, L))} ${U.pn}<small>${day(l[0].date, L)}</small></a>`).join('')}</div>`;
    outP(pre(L) + path, page({ L, path, alts, title: `${U.all} | Patchwork`, desc: U.latest.replace('{g}', '').trim(), body,
      ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `Patchwork – ${U.all}` } }));
  }
  urls.push([path, alts, iso(items[0].date)]);
}
// RSS (언어별 최신 50개)
for (const L of LANGS) {
  const its = items.filter(i => TX(i, L)?.title).slice(0, 50);
  if (!its.length) continue;
  const x = s => esc(s).replace(/'/g, '&apos;');
  out(pre(L) + '/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Patchwork – ${UI[L].pn}</title><link>${BASE}/?lang=${L}</link><description>${x(UI[L].latest.replace('{g}', '').trim())}</description><language>${HL[L]}</language>
${its.map(i => `<item><title>${x(GN(i.game, L) + ': ' + TX(i, L).title)}</title><link>${BASE}${pre(L)}/p/${FILE(i)}</link><guid>${BASE}${pre(L)}/p/${FILE(i)}</guid><pubDate>${new Date(i.date * 1000).toUTCString()}</pubDate><description>${x(TX(i, L).summary)}</description></item>`).join('\n')}
</channel></rss>`);
}
// sitemap: 기존 고정 페이지 + 생성 페이지
const fixed = ['/', '/board', '/about', '/info', '/lol', '/hs', '/pkc', '/privacy'];
const now = new Date(db.updated || Date.now()).toISOString();
const SM = new URL('sitemap.xml', DIR);
const oldLocs = new Set(fs.existsSync(SM) ? [...fs.readFileSync(SM, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]) : []);
const ent = (path, alts, mod, q = L => `${BASE}${pre(L)}${path}`) => alts.map(L => `  <url><loc>${q(L)}</loc><lastmod>${mod}</lastmod>
${alts.map(a => `    <xhtml:link rel="alternate" hreflang="${HL[a]}" href="${q(a)}"/>`).join('\n')}
  </url>`).join('\n');
// 고정 페이지(JS로 언어 바꿈)는 주소 하나만: ?lang= 꼴은 canonical 이 같아 hreflang 이 무시되고 중복으로 잡힘
fs.writeFileSync(SM, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${fixed.map(p => `  <url><loc>${BASE}${p}</loc><lastmod>${now}</lastmod></url>`).join('\n')}
${urls.map(([p, a, m]) => ent(p, a, m)).join('\n')}
</urlset>
`);
console.log('정적 페이지', n, '게임 목록', byGame.size, 'sitemap URL', urls.reduce((s, u) => s + u[1].length, 0) + fixed.length);
// 첫 화면(index.html) · info.html 이 읽는 언어별 가벼운 목록 /d/<언어>.json: 그 언어 글만(없으면 영어 → 한국어).
// data.json 은 다섯 언어가 다 들어 4MB(받는 양 1.3MB)라 처음 열 때 느림 → 1/4. 글 하나가 한 줄(겹친 커밋을 git 이 줄로 합침)
for (const L of LANGS) {
  const one = ({ i18n, chk, mod, manual, split, koOnly, ...i }) => { const t = L === 'ko' ? i : i18n?.[L] || i18n?.en || i, src = SRC({ ...i, i18n, koOnly }, L); i.url = src.url; i.origTitle = src.name;
    for (const k of ['title', 'summary', 'highlights', 'buffs', 'nerfs', 'fixes']) i[k] = t[k] ?? (k === 'title' || k === 'summary' ? '' : []);
    if (L !== 'ko') delete i.full; if (i.coupons) i.coupons = i.coupons.map(c => ({ ...c, reward: { [L]: c.reward[L] || c.reward.en || c.reward.ko || '' } })); return i; };
  out(`/d/${L}.json`, `{"updated":${db.updated || 0},"icons":${JSON.stringify(db.icons || {})},"names":${JSON.stringify(Object.fromEntries(Object.entries(db.names || {}).map(([g, n]) => [g, L === 'ko' || !n[L] || n[L] === n.en ? { en: n.en } : { en: n.en, [L]: n[L] }])))},"items":[\n${items.map(i => JSON.stringify(one(i))).join(',\n')}\n]}\n`);
}
// 배포 확인용 작은 파일 (notify.mjs 가 이 값이 바뀌면 사이트에 새 글이 올라갔다고 봄)
fs.writeFileSync(new URL('ver.json', DIR), JSON.stringify({ updated: db.updated || 0, n: items.length }));
// 이번에 새로 생긴 주소(옛 sitemap 에 없던 것)만 IndexNow 로 Bing·네이버에 바로 알림 (Actions 에서만: INDEXNOW=1)
if (process.env.INDEXNOW) {
  const KEY = 'c873a8ede0ab23209b77dc951359c790';
  const fresh = oldLocs.size ? urls.flatMap(([p, a]) => a.map(L => `${BASE}${pre(L)}${p}`)).filter(u => !oldLocs.has(u)) : [];
  if (fresh.length) for (const ep of ['https://api.indexnow.org/indexnow', 'https://searchadvisor.naver.com/indexnow'])
    try { const r = await fetch(ep, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: 'patchworkgg.com', key: KEY, keyLocation: `${BASE}/${KEY}.txt`, urlList: fresh }) }); console.log('IndexNow', ep, r.status, fresh.length); } catch (e) { console.error('IndexNow', e.message); }
}
