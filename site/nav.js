// 하위 페이지(롤·하스스톤·준비 중) 공용 위쪽 줄: ☰ 메뉴(즐겨찾기 목록) + 로그인. 메인(index.html)은 자체 구현.
(function () {
  const css = `
.nv-menu{background:none;border:0;color:var(--tx,#e6e8ec);cursor:pointer;padding:4px;border-radius:8px;display:flex;margin-right:4px}.nv-menu:hover{background:#ffffff12}
.nv-login{margin-left:auto;border:1px solid var(--line,#262a33);border-radius:999px;padding:4px 12px;font:inherit;font-size:13px;color:var(--tx,#e6e8ec);background:none;cursor:pointer;display:flex;gap:6px;align-items:center}
#nvDrawer{position:fixed;top:0;left:0;bottom:0;width:270px;background:#12151b;border-right:1px solid var(--line,#262a33);transform:translateX(-100%);transition:transform .18s;z-index:60;padding:16px;overflow:auto;color:var(--tx,#e6e8ec);font-size:15px}
#nvDrawer.open{transform:none}#nvShade{position:fixed;inset:0;background:#0007;display:none;z-index:59}#nvShade.open{display:block}
#nvDrawer h3{margin:4px 0 10px;font-size:15px}#nvDrawer h3 a{color:inherit;text-decoration:none}#nvDrawer h3 a:hover{color:var(--acc,#5aa9ff)}
#nvDrawer .who{color:var(--mute,#8a909c);font-size:13px;margin-bottom:14px}#nvDrawer .who a{color:var(--acc,#5aa9ff)}
.nv-fav{display:block;padding:6px 8px 6px 30px;border-radius:8px;color:var(--tx,#e6e8ec);text-decoration:none;font-size:14px}.nv-fav:hover{background:#ffffff0d}
#nvDrawer .pcard{border:1px solid var(--line,#262a33);border-radius:12px;padding:14px 12px 10px;background:#171a21;font-size:13px;color:var(--mute,#8a909c)}#nvDrawer .pcard .pr{display:flex;align-items:center;gap:12px}
#nvDrawer .pcard .av{position:relative;width:52px;height:52px;border-radius:50%;background:var(--acc,#5aa9ff);color:#071425;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:21px;flex:0 0 auto;cursor:pointer;overflow:visible}
#nvDrawer .pcard .av img{width:100%;height:100%;border-radius:50%;object-fit:cover}#nvDrawer .pcard .av .cam{position:absolute;right:-3px;bottom:-3px;width:20px;height:20px;border-radius:50%;background:#2a2f3a;border:2px solid #171a21;display:flex;align-items:center;justify-content:center;font-size:10px}
#nvDrawer .pcard .nm{color:var(--tx,#e6e8ec);font-weight:700;font-size:16px;line-height:1.3;word-break:break-all;display:flex;align-items:center;gap:4px;flex-wrap:wrap}
#nvDrawer .pcard .ed{background:none;border:0;color:var(--mute,#8a909c);cursor:pointer;font-size:13px;padding:2px 4px;border-radius:6px}#nvDrawer .pcard .ed:hover{color:var(--tx,#e6e8ec);background:#ffffff12}
#nvDrawer .pcard .ft{display:flex;justify-content:flex-end;gap:12px;margin-top:12px;padding-top:8px;border-top:1px solid var(--line,#262a33);font-size:12px}#nvDrawer .pcard .ft a{color:var(--mute,#8a909c);text-decoration:none}#nvDrawer .pcard .ft a:hover{color:var(--tx,#e6e8ec)}
#nvDrawer .pcard .lbtn,#nvDrawer .pcard .pf button{display:block;width:100%;margin-top:8px;background:var(--acc,#5aa9ff);color:#071425;border:0;border-radius:8px;padding:8px;font:inherit;font-weight:600;cursor:pointer}
#nvDrawer .pcard .pf{margin-top:12px;display:flex;flex-direction:column;gap:4px}#nvDrawer .pcard .pf input{background:#0f1115;border:1px solid var(--line,#262a33);color:var(--tx,#e6e8ec);border-radius:8px;padding:7px 9px;font:inherit;font-size:14px}
#nvDrawer .msec{font-size:12px;color:var(--mute,#8a909c);margin:16px 4px 4px;padding-top:12px;border-top:1px solid var(--line,#262a33)}
#nvDrawer .mi{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:8px;color:var(--tx,#e6e8ec);text-decoration:none;font-size:14px}#nvDrawer .mi:hover{background:#ffffff0d;color:var(--acc,#5aa9ff)}#nvDrawer .mi .ic{width:18px;text-align:center}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const top = document.querySelector('header .top') || document.querySelector('header .wrap');
  if (!top) return;
  if (!top.classList.contains('top')) { top.style.display = 'flex'; top.style.alignItems = 'center'; top.style.gap = '10px'; }
  const menu = document.createElement('button');
  menu.className = 'nv-menu'; menu.title = T('menu');
  menu.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  top.insertBefore(menu, top.firstChild);
  const login = document.createElement('button');
  login.className = 'nv-login';
  login.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg><span>' + T('login') + '</span>';
  // 각 게임 정보 페이지 → 그 게임 패치노트로 돌아가는 버튼 (검색 줄 오른쪽 끝)
  const GAME = { 'lol.html': '리그 오브 레전드', 'hs.html': '하스스톤 (전장)', 'pkc.html': '포켓몬 챔피언스' }[location.pathname.split('/').pop()];
  const bar = document.querySelector('header .bar');
  if (bar) {
    const inp = bar.querySelector('input'); if (inp) inp.style.maxWidth = '520px';
    if (GAME) {
      const pn = document.createElement('a');
      pn.href = 'index.html?game=' + encodeURIComponent(GAME); pn.textContent = T('nav_patch');
      pn.style.cssText = 'background:var(--acc,#5aa9ff);color:#071425;border-radius:8px;padding:8px 16px;font-weight:600;text-decoration:none;white-space:nowrap;margin-left:auto';
      bar.appendChild(pn);
    }
  }
  // 오른쪽 끝(기존 링크·버튼 뒤)에 둔다
  top.appendChild(langPicker()); top.appendChild(login);

  const shade = document.createElement('div'); shade.id = 'nvShade';
  const drawer = document.createElement('aside'); drawer.id = 'nvDrawer';
  drawer.innerHTML = '<h3>☰ ' + T('menu') + '</h3><div id="nvWho"></div>'
    + '<a class="mi" href="index.html"><span class="ic">📋</span>' + T('nav_all') + '</a>'
    + '<a class="mi" href="index.html?fav=1">' + T('favlist') + '</a><div id="nvFavs"></div>'
    + '<div class="msec">' + T('boards') + '</div>'
    + '<a class="mi" href="board.html"><span class="ic">📢</span>' + T('nav_notice') + '</a>'
    + '<a class="mi" href="board.html?t=req"><span class="ic">💡</span>' + T('nav_req') + '</a>';
  document.body.appendChild(shade); document.body.appendChild(drawer);
  const open = () => { drawer.classList.add('open'); shade.classList.add('open'); };
  const close = () => { drawer.classList.remove('open'); shade.classList.remove('open'); };
  menu.onclick = open; shade.onclick = close;

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let user = null;
  login.onclick = () => {
    if (user) { open(); return; }
    if (!window.FB) { alert(T('login_loading')); return; }
    FB.login().catch(e => alert(T('login_fail') + (e.code || e.message)));
  };
  function draw(u, list) {
    user = u;
    login.querySelector('span').textContent = u ? ((window.FB && FB.profile().nick) || T('set_nick')) : T('login');
    const who = document.getElementById('nvWho');
    const P = u && window.FB ? FB.profile() : {}, nk = P.nick || T('set_nick');
    who.innerHTML = u
      ? '<div class="pcard"><div class="pr"><label class="av" title="' + T('photo_t') + '">' + (P.photo ? '<img src="' + P.photo + '" alt="">' : esc((P.nick || '?').slice(0, 1).toUpperCase())) + '<span class="cam">📷</span><input type="file" id="nvPic" accept="image/*" hidden></label>'
        + '<div class="nm">' + (P.country && window.FLAG ? FLAG(P.country) : '') + esc(nk) + '<button class="ed" id="nvEdit" title="' + T('edit_nick') + '">✎</button></div></div>'
        + '<div class="pf" id="nvPf"' + (P.nick ? ' hidden' : '') + '><input id="nvNick" maxlength="20" placeholder="' + T('nick_ph') + '" value="' + esc(P.nick || '') + '"><button id="nvSave">' + T('save') + '</button><small id="nvMsg"></small></div>'
        + '<div class="ft"><a href="#" id="nvOut">' + T('logout') + '</a>' + (FB.isAdmin() ? '<a href="admin.html">' + T('admin_page') + '</a>' : '') + '</div></div>'
      : '<div class="pcard">' + T('login_for_fav') + '<button class="lbtn" id="nvIn">' + T('login') + '</button></div>';
    const out = document.getElementById('nvOut'); if (out) out.onclick = e => { e.preventDefault(); FB.logout(); };
    const ed = document.getElementById('nvEdit'); if (ed) ed.onclick = e => { e.preventDefault(); const f = document.getElementById('nvPf'); f.hidden = !f.hidden; };
    const li = document.getElementById('nvIn'); if (li) li.onclick = () => login.click();
    const pic = document.getElementById('nvPic');
    if (pic) pic.onchange = async () => { const fl = pic.files[0]; if (!fl) return; try { await FB.savePhoto(fl); draw(user, list); } catch (e) { console.error(e); alert(T('photo_fail')); } };
    const sv = document.getElementById('nvSave');
    if (sv) sv.onclick = async () => {
      const n = document.getElementById('nvNick').value.trim(), m = document.getElementById('nvMsg'), cur = FB.profile().nick;
      if (n === cur) { document.getElementById('nvPf').hidden = true; return; }
      if (n.length < 2 || n.length > 20) { m.textContent = T('nick_len'); return; }
      if (/admin/i.test(n)) { m.textContent = T('nick_bad'); return; }
      if (cur && FB.nickNext()) { m.textContent = T('nick_wait', new Date(FB.nickNext()).toLocaleDateString(window.LOC)); return; }
      if (cur && !FB.isAdmin() && !confirm(T('nick_confirm'))) return;
      try { await FB.saveProfile(n); draw(user, list); if (window.onNickChange) window.onNickChange(); }
      catch (e) { console.error(e); m.textContent = e.message === 'taken' ? T('nick_taken') : e.message === 'wait' ? T('nick_wait', new Date(FB.nickNext()).toLocaleDateString(window.LOC)) : T('save_fail'); }
    };
    const favs = (list || []).slice().sort();
    document.getElementById('nvFavs').innerHTML = !u ? '' : favs.length
      ? favs.map(n => `<a class="nv-fav" href="index.html?game=${encodeURIComponent(n)}">${esc(GN(n))}</a>`).join('')
      : '';
  }
  window.onUserChange = draw;
  if (window.__fbUser) draw(...window.__fbUser);
  const s = document.createElement('script'); s.type = 'module'; s.src = 'fb.js'; document.body.appendChild(s);
})();
