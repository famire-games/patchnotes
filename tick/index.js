// patchnotes-tick: ① 15분마다 수집 실행(workflow_dispatch) ② 게임별 조회 수(익명 합계) /hit · /top
// 조회 수는 (날짜, 게임 id, 횟수)만 저장한다. IP · 계정 · 쿠키는 저장하지 않음(같은 접속의 과한 요청만 메모리에서 잠깐 셈).
const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const okId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s);
const lim = new Map();

export default {
  async scheduled(ev, env, ctx) {
    const d = new Date(ev.scheduledTime);
    const mode = d.getUTCHours() % 3 === 0 && d.getUTCMinutes() < 15 ? 'full' : 'quick';
    if (!env.GH_TOKEN) console.error('GH_TOKEN 없음 — 대시보드에서 비밀 값을 넣어야 수집을 깨울 수 있음');
    else {
      const r = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/${env.WORKFLOW}/dispatches`, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + env.GH_TOKEN, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'patchnotes-tick', 'content-type': 'application/json' },
        body: JSON.stringify({ ref: 'main', inputs: { mode } }) });
      if (!r.ok) console.error('수집 깨우기 실패', r.status, (await r.text()).slice(0, 300));
      else console.log('수집 깨움', mode, '토큰 만료', r.headers.get('github-authentication-token-expiration') || '없음');
    }
    // 60일 지난 조회 수 지우기 (하루 한 번)
    if (d.getUTCHours() === 0 && d.getUTCMinutes() < 15) ctx.waitUntil(env.DB.prepare('DELETE FROM hits WHERE day < ?').bind(day(Date.now() - 60 * 864e5)).run());
  },

  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('origin') || '';
    const allowed = env.ORIGINS.split(',').includes(origin);
    const cors = { 'access-control-allow-origin': allowed ? origin : 'https://patchworkgg.pages.dev', vary: 'origin' };
    if (url.pathname === '/hit' && req.method === 'POST') {
      if (!allowed) return new Response(null, { status: 403 });
      // 같은 접속에서 1분에 40번까지 (이 서버 인스턴스 메모리에서만, 저장 안 함)
      const ip = req.headers.get('cf-connecting-ip') || '', now = Date.now(), w = lim.get(ip);
      if (lim.size > 5000) lim.clear();
      if (w && now - w[1] < 60e3) { if (++w[0] > 40) return new Response(null, { status: 429, headers: cors }); } else lim.set(ip, [1, now]);
      let a; try { a = JSON.parse((await req.text()).slice(0, 300))?.a; } catch { return new Response(null, { status: 400, headers: cors }); }
      const ids = [...new Set([].concat(a || []).map(String))].filter(okId).slice(0, 3);
      for (const id of ids) await env.DB.prepare('INSERT INTO hits (day, app, n) VALUES (?, ?, 1) ON CONFLICT(day, app) DO UPDATE SET n = n + 1').bind(day(), id).run();
      return new Response(null, { status: 204, headers: cors });
    }
    if (url.pathname === '/top') {
      const days = Math.min(60, Math.max(1, +url.searchParams.get('days') || 14));
      const { results } = await env.DB.prepare('SELECT app, SUM(n) AS n FROM hits WHERE day >= ? GROUP BY app ORDER BY n DESC LIMIT 300').bind(day(Date.now() - days * 864e5)).all();
      return new Response(JSON.stringify({ days, top: results.map(r => [r.app, r.n]) }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300', ...cors } });
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type' } });
    return new Response('patchnotes-tick', { status: 404 });
  },
};
