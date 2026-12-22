/* EROOM CINEMA 교사 관리자 페이지 */
(() => {
  const E = window.EROOM;
  const { sb, esc, won, parts, todayKST, kstToISO, addDays, uuid, RATING, posterHTML, SUPABASE_URL, SUPABASE_KEY } = E;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = $('#root');

  let ME = null;            // 로그인한 교사
  let PAGE = 'dash';
  const D = { classes: [], teachers: [], students: [], movies: [], screens: [], snacks: [], settings: {} };

  /* ---------------- 공통 UI ---------------- */
  let tt;
  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : '');
    clearTimeout(tt); tt = setTimeout(() => t.classList.add('hidden'), 3200);
  }
  function openModal(html, wide = false) {
    const m = $('#modal');
    m.innerHTML = `<div class="mbox ${wide ? 'wide' : ''}">${html}</div>`;
    m.classList.remove('hidden');
    return m.firstElementChild;
  }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  const modalOpen = () => !$('#modal').classList.contains('hidden');
  function confirmBox(title, text, okLabel = '확인', danger = true) {
    return new Promise((res) => {
      const box = openModal(`<h3>${esc(title)}</h3><p style="line-height:1.6">${text}</p>
        <div class="mfoot"><button class="btn ghost" data-x="no">취소</button><button class="btn ${danger ? 'red' : 'gold'}" data-x="ok">${esc(okLabel)}</button></div>`);
      box.addEventListener('click', (e) => {
        const x = e.target.closest('[data-x]'); if (!x) return;
        closeModal(); res(x.dataset.x === 'ok');
      });
    });
  }
  const errMsg = (e) => {
    const m = (e && (e.message || e.error_description || e.error)) || String(e);
    if (/duplicate key/.test(m)) return '이미 같은 정보가 있어요.';
    if (/row-level security|permission denied|not allowed/i.test(m)) return '권한이 없어요. 다시 로그인해 주세요.';
    return m;
  };
  async function must(p, okMsg) {
    const r = await p;
    if (r.error) { toast(errMsg(r.error), true); throw r.error; }
    if (okMsg) toast(okMsg);
    return r.data;
  }
  const fmt = (iso) => { const p = parts(iso); return `${p.m}/${p.d} ${p.time}`; };
  const fmtFull = (iso) => parts(iso).full;
  const EMOJIS = ['🙂', '😀', '😎', '🐻', '🐰', '🐱', '🐶', '🦊', '🐼', '🐯', '🦁', '🐸', '🐧', '🐥', '🦄', '🐬', '🦖', '🚀', '⚽', '🌟', '🌈', '🍀', '🍓', '🎈'];
  const SNACK_EMOJI = ['🍿', '🥤', '🧃', '🎁', '🌭', '🍫', '🍪', '🧋', '🍦', '🥨', '🍬', '🧸'];
  const CAT = { set: '세트', popcorn: '팝콘', drink: '음료' };

  /* ---------------- 이미지 업로드 (자동 축소) ---------------- */
  async function uploadImage(file, folder) {
    const img = await new Promise((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file);
    });
    const max = 900;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
    const path = `${folder}/${uuid()}.jpg`;
    const { error } = await sb.storage.from('media').upload(path, blob, { contentType: 'image/jpeg' });
    if (error) throw error;
    return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
  }

  /* ---------------- 로그인 ---------------- */
  const emailOf = (u) => `${u.trim().toLowerCase()}@eroom-cinema.app`;
  async function callAdmin(body) {
    const { data: s } = await sb.auth.getSession();
    const token = s.session ? s.session.access_token : SUPABASE_KEY;
    const res = await fetch(`${SUPABASE_URL}/functions/v1/teacher-admin`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return res.json();
  }

  async function boot() {
    root.innerHTML = '<div class="login"><div class="login-box">불러오는 중…</div></div>';
    const { data } = await sb.auth.getSession();
    if (data.session) {
      const { data: t } = await sb.from('teachers').select('*').eq('id', data.session.user.id).maybeSingle();
      if (t) { ME = t; return startApp(); }
      await sb.auth.signOut();
    }
    let st = { needs_setup: false };
    try { st = await callAdmin({ action: 'status' }); } catch (e) {}
    if (st.needs_setup) renderSetup(); else renderLogin();
  }

  function renderLogin() {
    root.innerHTML = `<div class="login"><form class="login-box" id="lf">
      <div class="brand"><div class="mk">E</div><div><b>EROOM CINEMA</b><small>교사 관리자 로그인</small></div></div>
      <div class="field"><label>아이디</label><input type="text" id="lu" autocomplete="username" autocapitalize="off" placeholder="예: teacher1" required></div>
      <div class="field"><label>비밀번호</label><input type="password" id="lp" autocomplete="current-password" required></div>
      <div class="err" id="le"></div>
      <button class="btn gold full" type="submit">로그인</button>
      <p class="small muted" style="text-align:center;margin-top:16px"><a href="../">← 학생 키오스크로 돌아가기</a></p>
    </form></div>`;
    $('#lf').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('#le').textContent = '';
      const { data, error } = await sb.auth.signInWithPassword({ email: emailOf($('#lu').value), password: $('#lp').value });
      if (error) { $('#le').textContent = '아이디 또는 비밀번호가 맞지 않아요.'; return; }
      const { data: t } = await sb.from('teachers').select('*').eq('id', data.user.id).maybeSingle();
      if (!t) { await sb.auth.signOut(); $('#le').textContent = '교사 계정이 아니에요.'; return; }
      ME = t; startApp();
    });
  }

  function renderSetup() {
    const rows = [1].map((i) => `<div class="card" style="margin-bottom:10px"><h2>교사 계정</h2>
      <div class="two"><div class="field"><label>아이디 (영문 소문자·숫자)</label><input type="text" name="u${i}" value="teacher" autocapitalize="off" ${i === 1 ? 'required' : ''}></div>
      <div class="field"><label>화면에 보일 이름</label><input type="text" name="n${i}" value="이룸반 선생님"></div></div>
      <div class="field"><label>비밀번호 (6자 이상)</label><input type="password" name="p${i}" autocomplete="new-password" ${i === 1 ? 'required' : ''}></div></div>`).join('');
    root.innerHTML = `<div class="login"><form class="login-box wide" id="sf">
      <div class="brand"><div class="mk">E</div><div><b>EROOM CINEMA 처음 설정</b><small>교사 계정을 만들어요. 이 화면은 처음 한 번만 나와요.</small></div></div>
      ${rows}
      <div class="err" id="se"></div>
      <button class="btn gold full" type="submit">계정 만들기</button></form></div>`;
    $('#sf').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const teachers = [1].map((i) => ({ username: String(f.get('u' + i) || '').trim().toLowerCase(), display_name: String(f.get('n' + i) || '').trim(), password: String(f.get('p' + i) || '') }))
        .filter((t, i) => i === 0 || t.password);
      for (const t of teachers) {
        if (!/^[a-z0-9_]{3,20}$/.test(t.username)) return ($('#se').textContent = `아이디 ‘${t.username}’는 영문 소문자·숫자 3~20자로 써 주세요.`);
        if (t.password.length < 6) return ($('#se').textContent = `${t.username}의 비밀번호를 6자 이상으로 해 주세요.`);
      }
      if (new Set(teachers.map((t) => t.username)).size !== teachers.length) return ($('#se').textContent = '아이디가 겹쳐요.');
      $('#se').textContent = '만드는 중…';
      const r = await callAdmin({ action: 'setup', teachers });
      if (!r.ok) return ($('#se').textContent = '만들지 못했어요: ' + (r.error || ''));
      toast('계정을 만들었어요. 로그인해 주세요.');
      renderLogin();
      $('#lu').value = teachers[0].username;
    });
  }

  /* ---------------- 메인 화면 ---------------- */
  const MENU = [
    ['dash', '📊', '대시보드'], ['movies', '🎬', '영화 관리'], ['shows', '🕒', '상영관 및 상영 시간'], ['seats', '💺', '좌석 관리'],
    ['students', '🧒', '반·학생 관리'], ['cards', '💳', '멤버십 카드 관리'], ['snacks', '🍿', '스낵 관리'], ['orders', '🍿', '스낵 주문 현황'], ['history', '🧾', '예매 및 결제 내역'],
    ['receipts', '📄', '영수증 발급 내역'], ['drive', '☁️', '구글 드라이브 설정'], ['accounts', '👥', '계정 관리'],
  ];

  async function loadBase() {
    const [t, s, m, sc, sn, set, cl] = await Promise.all([
      sb.from('teachers').select('*').order('created_at'),
      sb.from('students').select('*').order('sort').order('name'),
      sb.from('movies').select('*').order('sort').order('created_at'),
      sb.from('screens').select('*').order('sort').order('name'),
      sb.from('snacks').select('*').order('category').order('sort').order('created_at'),
      E.loadSettings(),
      sb.from('classes').select('*').order('sort').order('name'),
    ]);
    D.classes = cl.data || [];
    D.teachers = t.data || []; D.students = s.data || []; D.movies = m.data || []; D.screens = sc.data || []; D.snacks = sn.data || []; D.settings = set;
    const me = D.teachers.find((x) => x.id === ME.id); if (me) ME = me;
  }
  const tName = (id) => (D.teachers.find((t) => t.id === id) || {}).display_name || '미지정';
  const sName = (id) => (D.students.find((t) => t.id === id) || {}).name || '-';

  async function startApp() {
    await loadBase();
    const h = location.hash.replace('#', '');
    if (MENU.find((m) => m[0] === h)) PAGE = h;
    root.innerHTML = `<div class="layout"><aside class="side">
      <div class="brand"><div class="mk">E</div><div><b>EROOM CINEMA</b><small>교사 관리자</small></div></div>
      ${MENU.map(([k, i, l, adm]) => `<button class="nav" data-nav="${k}"><span class="ni">${i}</span>${l}${adm ? '<span class="lock">관리자</span>' : ''}</button>`).join('')}
      <div class="side-foot"><div class="me">👩‍🏫 ${esc(ME.display_name)}</div>
        <a href="../" target="_blank" style="color:var(--gold)">🖥️ 학생 키오스크 열기</a>
        <button class="btn ghost sm" data-act="logout">로그아웃</button></div>
    </aside><main class="content"><div class="mobile-me"><span>👩‍🏫 ${esc(ME.display_name)}</span><span><a href="../" target="_blank">키오스크</a> · <a href="#" data-act="logout">로그아웃</a></span></div><div id="page"></div></main></div>`;
    if (!startApp.bound) {
      startApp.bound = true;
      root.addEventListener('click', async (e) => {
        const n = e.target.closest('[data-nav]');
        if (n) { PAGE = n.dataset.nav; location.hash = PAGE; show(); return; }
        if (e.target.closest('[data-act="logout"]')) { e.preventDefault(); await sb.auth.signOut(); location.reload(); }
      });
      window.addEventListener('hashchange', () => {
        const h = location.hash.replace('#', '');
        if (h !== PAGE && MENU.find((m) => m[0] === h)) { PAGE = h; closeModal(); show(); }
      });
      subscribe();
    }
    show();
  }

  async function show() {
    $$('.nav').forEach((n) => n.classList.toggle('on', n.dataset.nav === PAGE));
    const el = $('#page');
    try { await PAGES[PAGE](el); }
    catch (e) { console.error(e); el.innerHTML = `<div class="card">⚠️ 불러오지 못했어요: ${esc(errMsg(e))} <button class="btn sm" onclick="location.reload()">새로고침</button></div>`; }
  }

  // 다른 선생님이 바꾼 내용도 바로 반영
  let liveT;
  function subscribe() {
    sb.channel('admin-live').on('postgres_changes', { event: '*', schema: 'public', table: 'live_updates' }, (p) => {
      const ch = p.new && p.new.channel;
      if (!ch) return;
      clearTimeout(liveT);
      liveT = setTimeout(async () => {
        if (ch === 'catalog') await loadBase();
        if (modalOpen() || busyEditing) return;
        if (ch === 'catalog' || ch === 'admin' || (ch.startsWith('showtime:') && PAGE === 'seats')) refreshPage();
      }, 600);
    }).subscribe();
  }
  let busyEditing = false;
  const refreshers = {};
  function refreshPage() { if (refreshers[PAGE]) refreshers[PAGE](); else show(); }

  const head = (title, desc, actions = '') => `<div class="page-h"><div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div><div class="row">${actions}</div></div>`;
  const avatarOpts = (cur) => `<div class="emoji-pick">${EMOJIS.map((e) => `<button type="button" data-emo="${e}" class="${e === cur ? 'on' : ''}">${e}</button>`).join('')}</div>`;
  const bindEmoji = (box, input) => box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-emo]'); if (!b) return;
    $$('[data-emo]', b.parentElement).forEach((x) => x.classList.remove('on')); b.classList.add('on'); $(input, box).value = b.dataset.emo;
  });

  /* ================= 페이지 ================= */
  const PAGES = {};

  /* ---------- 1. 대시보드 ---------- */
  PAGES.dash = async (el) => {
    const today = todayKST();
    const from = kstToISO(today, '00:00'), to = kstToISO(addDays(today, 1), '00:00');
    const [sh, bc, sc, rb, rr] = await Promise.all([
      sb.from('showtimes').select('*').gte('starts_at', from).lt('starts_at', to).order('starts_at'),
      sb.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'paid'),
      sb.from('snack_orders').select('id', { count: 'exact', head: true }).gte('created_at', from).lt('created_at', to),
      sb.from('bookings').select('*').order('created_at', { ascending: false }).limit(6),
      sb.from('receipts').select('*').order('created_at', { ascending: false }).limit(6),
    ]);
    const mv = (id) => D.movies.find((m) => m.id === id) || {};
    const scn = (id) => (D.screens.find((m) => m.id === id) || {}).name || '';
    el.innerHTML = head(`안녕하세요, ${esc(ME.display_name)} 선생님 👋`, `오늘은 ${today} 이에요.`, '<a class="btn gold" href="../" target="_blank">🖥️ 학생 키오스크 열기</a>') + `
      <div class="grid g4" style="margin-bottom:16px">
        <div class="stat"><span class="si">🎬</span><div class="sl">등록된 영화</div><div class="sv">${D.movies.length}</div><div class="small muted">상영 중 ${D.movies.filter((m) => m.is_showing).length}편</div></div>
        <div class="stat"><span class="si">🕒</span><div class="sl">오늘 상영</div><div class="sv">${(sh.data || []).length}</div><div class="small muted">회</div></div>
        <div class="stat"><span class="si">🎟️</span><div class="sl">전체 예매</div><div class="sv">${bc.count ?? 0}</div><div class="small muted">건 (취소 제외)</div></div>
        <div class="stat"><span class="si">🍿</span><div class="sl">오늘 스낵 구매</div><div class="sv">${sc.count ?? 0}</div><div class="small muted">건</div></div>
      </div>
      <div class="grid g2">
        <div class="card"><h2>🕒 오늘의 상영 일정</h2>${(sh.data || []).length ? `<table class="t"><tr><th>시간</th><th>영화</th><th>상영관</th><th>상태</th></tr>${sh.data.map((s) => `<tr><td><b>${parts(s.starts_at).time}</b></td><td>${esc(mv(s.movie_id).title || '')}</td><td>${esc(scn(s.screen_id))}</td><td>${!s.active ? '<span class="badge b-off">닫힘</span>' : new Date(s.starts_at) < new Date() ? '<span class="badge b-off">종료</span>' : '<span class="badge b-ok">예매 가능</span>'}</td></tr>`).join('')}</table>` : '<div class="empty-s">오늘 상영 일정이 없어요. ‘상영관 및 상영 시간’에서 추가해 주세요.</div>'}</div>
        <div class="card"><h2>🎟️ 최근 예매</h2>${(rb.data || []).length ? `<table class="t"><tr><th>시각</th><th>학생</th><th>영화</th><th>좌석</th><th>금액</th></tr>${rb.data.map((b) => `<tr><td>${fmt(b.created_at)}</td><td>${esc(b.student_name)}</td><td>${esc(b.movie_title)}</td><td>${esc(b.seats.join(', '))}</td><td>${b.status === 'cancelled' ? '<span class="badge b-off">취소</span>' : won(b.total) + '원'}</td></tr>`).join('')}</table>` : '<div class="empty-s">아직 예매가 없어요.</div>'}</div>
      </div>
      <div class="card"><h2>📄 최근 영수증 발급</h2>${receiptTable(rr.data || [], false)}</div>`;
  };

  /* ---------- 2. 영화 관리 ---------- */
  PAGES.movies = async (el) => {
    el.innerHTML = head('🎬 영화 관리', '포스터, 제목, 소개, 관람 등급, 가격을 등록해요. ‘상영 안 함’으로 두면 학생 화면에 보이지 않아요.', '<button class="btn gold" data-a="add">＋ 영화 등록</button>') +
      (D.movies.length ? `<div class="items">${D.movies.map((m) => {
        const r = RATING[m.rating] || RATING.ALL;
        return `<div class="item ${m.is_showing ? '' : 'off'}"><div class="poster">${posterHTML(m)}<span class="rate" style="background:${r.color}">${r.label}</span></div>
          <div class="ib"><div class="in">${esc(m.title)}</div><div class="small muted">성인 ${won(m.price)}원 · 어린이 ${won(m.child_price ?? m.price)}원${m.running_min ? ' · ' + m.running_min + '분' : ''}</div>
          <div>${m.is_showing ? '<span class="badge b-ok">상영 중</span>' : '<span class="badge b-off">상영 안 함</span>'}</div>
          <div class="ia"><button class="btn ghost sm" data-a="edit" data-id="${m.id}">수정</button><button class="btn ghost sm" data-a="toggle" data-id="${m.id}">${m.is_showing ? '숨기기' : '상영하기'}</button><button class="btn red sm" data-a="del" data-id="${m.id}">삭제</button></div></div></div>`;
      }).join('')}</div>` : '<div class="card empty-s">등록된 영화가 없어요.</div>');
    el.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const m = D.movies.find((x) => x.id === b.dataset.id);
      if (b.dataset.a === 'add') movieForm();
      if (b.dataset.a === 'edit') movieForm(m);
      if (b.dataset.a === 'toggle') { await must(sb.from('movies').update({ is_showing: !m.is_showing }).eq('id', m.id), '바꿨어요.'); await loadBase(); show(); }
      if (b.dataset.a === 'del') {
        if (!(await confirmBox('영화 삭제', `‘${esc(m.title)}’을(를) 삭제할까요?<br>이 영화의 상영 시간도 함께 지워져요. 지난 예매 기록은 남아요.`, '삭제'))) return;
        await must(sb.from('movies').delete().eq('id', m.id), '삭제했어요.'); await loadBase(); show();
      }
    };
  };
  function movieForm(m = {}) {
    const box = openModal(`<h3>${m.id ? '영화 수정' : '영화 등록'}</h3><form id="mf">
      <div class="field"><label>포스터 사진</label><div class="img-pick"><div class="img-prev tall" id="pv">${m.poster_url ? `<img src="${esc(m.poster_url)}">` : '🎬'}</div>
        <div style="flex:1;min-width:0"><input type="file" accept="image/*" id="pf">
          <div class="paste-zone" id="pz" contenteditable="true" spellcheck="false" data-ph="📋 여기를 누르고 붙여넣기 (Ctrl+V · 길게 눌러 ‘붙여넣기’)"></div>
          <input type="url" id="purl" placeholder="또는 이미지 주소(https://…jpg) 붙여넣기" style="margin-top:6px">
          <div class="hint">인터넷에서 포스터 사진을 <b>마우스 오른쪽 › 이미지 복사</b>(휴대기기는 길게 눌러 ‘복사’)한 뒤 위 칸에 붙여넣으세요. 세로 포스터(2:3)가 가장 잘 보여요.</div>
          ${m.poster_url ? '<label class="check small"><input type="checkbox" id="pdel"> 포스터 지우기</label>' : ''}</div></div></div>
      <div class="field"><label>영화 제목</label><input type="text" name="title" value="${esc(m.title || '')}" required maxlength="40"></div>
      <div class="field"><label>영화 소개</label><textarea name="description" maxlength="300">${esc(m.description || '')}</textarea></div>
      <div class="two"><div class="field"><label>관람 등급</label><select name="rating">${Object.entries(RATING).map(([k, r]) => `<option value="${k}" ${String(m.rating || 'ALL') === k ? 'selected' : ''}>${r.text}</option>`).join('')}</select></div>
        <div class="field"><label>성인 가격</label><input type="number" name="price" min="0" step="500" value="${m.price ?? 12000}" required></div></div>
      <div class="two"><div class="field"><label>어린이 가격</label><input type="number" name="child_price" min="0" step="500" value="${m.child_price ?? (m.price != null ? Math.max(m.price - 3000, 0) : 9000)}" required></div><div></div></div>
      <div class="two"><div class="field"><label>상영 시간(분)</label><input type="number" name="running_min" min="0" value="${m.running_min ?? ''}"></div>
        <div class="field"><label>포스터 대신 보일 색</label><input type="color" name="poster_color" value="${m.poster_color || '#2b4c7e'}" style="height:46px;width:100%"></div></div>
      <div class="two"><label class="check"><input type="checkbox" name="is_showing" ${m.is_showing !== false ? 'checked' : ''}> 학생 화면에 보이기(상영 중)</label>
        <div class="field"><label>보이는 순서 (작을수록 앞)</label><input type="number" name="sort" value="${m.sort ?? 0}"></div></div>
      <div class="mfoot"><button type="button" class="btn ghost" data-x>취소</button><button class="btn gold" type="submit" id="msave">저장</button></div></form>`);
    $('[data-x]', box).onclick = closeModal;
    let pasted = null;       // 붙여넣은 이미지 파일(Blob)
    let pastedUrl = null;    // 붙여넣은 이미지 주소
    const showPrev = (src) => { $('#pv', box).innerHTML = `<img src="${esc(src)}">`; };
    $('#pf', box).onchange = (e) => { const f = e.target.files[0]; if (f) { pasted = null; pastedUrl = null; showPrev(URL.createObjectURL(f)); } };
    const useUrl = (u) => {
      u = String(u || '').trim();
      if (!/^https?:\/\//i.test(u)) return false;
      pasted = null; pastedUrl = u; $('#pf', box).value = ''; showPrev(u);
      toast('사진 주소를 넣었어요.');
      return true;
    };
    const onPaste = (e) => {
      const cd = e.clipboardData; if (!cd) return;
      const item = [...cd.items].find((it) => it.kind === 'file' && it.type.startsWith('image/'));
      if (item) {
        e.preventDefault();
        pasted = item.getAsFile(); pastedUrl = null; $('#pf', box).value = '';
        showPrev(URL.createObjectURL(pasted)); toast('사진을 붙여넣었어요.');
      } else {
        const html = cd.getData('text/html');
        const m2 = html && html.match(/<img[^>]+src=["']([^"']+)["']/i);
        const text = cd.getData('text/plain');
        if ((m2 && useUrl(m2[1])) || useUrl(text)) e.preventDefault();
        else if (e.target.id === 'pz') { e.preventDefault(); toast('사진을 찾지 못했어요. ‘이미지 복사’로 다시 복사해 주세요.', true); }
      }
      if (e.target.id === 'pz') setTimeout(() => { $('#pz', box).innerHTML = ''; }, 0);
    };
    box.addEventListener('paste', (e) => { if (e.target.closest('textarea, input[type=text], input[type=number]')) return; onPaste(e); });
    $('#pz', box).addEventListener('input', () => {
      const img = $('#pz img', box);
      if (img && img.src) {
        if (img.src.startsWith('data:')) fetch(img.src).then((r) => r.blob()).then((b) => { pasted = b; pastedUrl = null; showPrev(img.src); toast('사진을 붙여넣었어요.'); });
        else useUrl(img.src);
      }
      $('#pz', box).innerHTML = '';
    });
    $('#purl', box).addEventListener('change', (e) => { if (!useUrl(e.target.value)) toast('https:// 로 시작하는 사진 주소를 넣어 주세요.', true); });
    $('#mf', box).onsubmit = async (e) => {
      e.preventDefault();
      $('#msave').disabled = true;
      const f = new FormData(e.target);
      const row = { title: f.get('title').trim(), description: f.get('description').trim(), rating: f.get('rating'), price: Number(f.get('price')) || 0, child_price: Number(f.get('child_price')) || 0,
        running_min: f.get('running_min') ? Number(f.get('running_min')) : null, poster_color: f.get('poster_color'), is_showing: !!f.get('is_showing'), sort: Number(f.get('sort')) || 0 };
      try {
        const file = $('#pf', box).files[0] || pasted;
        if (file) row.poster_url = await uploadImage(file, 'posters');
        else if (pastedUrl) {
          // 가능하면 사진을 받아서 우리 저장소에 올리고, 막혀 있으면 주소를 그대로 써요
          try {
            const r = await fetch(pastedUrl, { mode: 'cors' });
            const b = await r.blob();
            if (!r.ok || !b.type.startsWith('image/')) throw new Error('not image');
            row.poster_url = await uploadImage(b, 'posters');
          } catch (er2) { row.poster_url = pastedUrl; }
        }
        else if ($('#pdel', box) && $('#pdel', box).checked) row.poster_url = null;
        if (m.id) await must(sb.from('movies').update(row).eq('id', m.id), '저장했어요.');
        else await must(sb.from('movies').insert(row), '영화를 등록했어요.');
        closeModal(); await loadBase(); show();
      } catch (er) { $('#msave').disabled = false; toast(errMsg(er), true); }
    };
  }

  /* ---------- 3. 상영관 및 상영 시간 ---------- */
  let showDate = null;
  PAGES.shows = async (el) => {
    showDate = showDate || todayKST();
    const from = kstToISO(showDate, '00:00'), to = kstToISO(addDays(showDate, 1), '00:00');
    const { data: list } = await sb.from('showtimes').select('*').gte('starts_at', from).lt('starts_at', to).order('starts_at');
    const { data: bcount } = await sb.from('bookings').select('showtime_id').eq('status', 'paid').in('showtime_id', (list || []).map((s) => s.id).concat(['00000000-0000-0000-0000-000000000000']));
    const cnt = {}; (bcount || []).forEach((b) => (cnt[b.showtime_id] = (cnt[b.showtime_id] || 0) + 1));
    const mv = (id) => (D.movies.find((m) => m.id === id) || {}).title || '(삭제된 영화)';
    el.innerHTML = head('🕒 상영관 및 상영 시간', '상영관을 만들고, 영화별·상영관별로 날짜와 시간을 정해요.') + `
      <div class="card"><h2>🚪 상영관 <button class="btn gold sm" data-a="addScreen" style="margin-left:auto">＋ 상영관 추가</button></h2>
        ${D.screens.length ? `<table class="t"><tr><th>이름</th><th>좌석</th><th>순서</th><th></th></tr>${D.screens.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${s.layout ? `EROOM 배치도 (${s.layout.length}열)` : `${s.rows}열 × ${s.cols}석`} · 총 ${E.seatCount(s)}석</td><td>${s.sort}</td>
          <td class="row end"><button class="btn ghost sm" data-a="editScreen" data-id="${s.id}">수정</button><button class="btn red sm" data-a="delScreen" data-id="${s.id}">삭제</button></td></tr>`).join('')}</table>` : '<div class="empty-s">상영관이 없어요.</div>'}
      </div>
      <div class="card"><h2>🗓️ 상영 시간표 <button class="btn gold sm" data-a="addShow" style="margin-left:auto">＋ 상영 시간 추가</button></h2>
        <div class="row" style="margin-bottom:12px"><button class="btn ghost sm" data-a="prev">◀</button><input type="date" id="sd" value="${showDate}" style="width:auto"><button class="btn ghost sm" data-a="next">▶</button><button class="btn ghost sm" data-a="today">오늘</button></div>
        ${(list || []).length ? `<table class="t"><tr><th>시간</th><th>영화</th><th>상영관</th><th>예매</th><th>상태</th><th></th></tr>${list.map((s) => {
          const ended = new Date(s.starts_at) <= new Date();
          return `<tr><td><b style="font-size:17px">${parts(s.starts_at).time}</b></td><td>${esc(mv(s.movie_id))}</td><td>${esc((D.screens.find((x) => x.id === s.screen_id) || {}).name || '')}</td><td>${cnt[s.id] || 0}건</td>
          <td>${!s.active ? '<span class="badge b-off">비활성</span>' : ended ? '<span class="badge b-off">상영 종료</span>' : '<span class="badge b-ok">예매 가능</span>'}</td>
          <td class="row end"><button class="btn ghost sm" data-a="editShow" data-id="${s.id}">시간 수정</button><button class="btn ghost sm" data-a="toggleShow" data-id="${s.id}" data-v="${s.active}">${s.active ? '닫기' : '열기'}</button><button class="btn red sm" data-a="delShow" data-id="${s.id}" data-c="${cnt[s.id] || 0}">삭제</button></td></tr>`;
        }).join('')}</table>` : '<div class="empty-s">이 날은 상영 시간이 없어요.</div>'}
        <p class="small muted">상영 시작 시각이 지나면 학생은 그 시간을 고를 수 없어요. ‘닫기’를 누르면 시작 전이어도 고를 수 없어요.</p></div>`;
    $('#sd').onchange = (e) => { showDate = e.target.value || todayKST(); show(); };
    el.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a, id = b.dataset.id;
      if (a === 'prev') { showDate = addDays(showDate, -1); show(); }
      if (a === 'next') { showDate = addDays(showDate, 1); show(); }
      if (a === 'today') { showDate = todayKST(); show(); }
      if (a === 'addScreen' || a === 'editScreen') screenForm(D.screens.find((s) => s.id === id));
      if (a === 'delScreen') {
        const s = D.screens.find((x) => x.id === id);
        if (!(await confirmBox('상영관 삭제', `‘${esc(s.name)}’을(를) 삭제할까요?<br>이 상영관의 상영 시간과 좌석 설정이 모두 지워져요.`, '삭제'))) return;
        await must(sb.from('screens').delete().eq('id', id), '삭제했어요.'); await loadBase(); show();
      }
      if (a === 'addShow') showForm();
      if (a === 'editShow') {
        const { data: s } = await sb.from('showtimes').select('*').eq('id', id).single();
        const p = parts(s.starts_at);
        const box = openModal(`<h3>상영 시간 수정</h3><div class="two"><div class="field"><label>날짜</label><input type="date" id="ed" value="${p.date}"></div><div class="field"><label>시간</label><input type="time" id="et" value="${p.time}"></div></div>
          <div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="es">저장</button></div>`);
        $('[data-x]', box).onclick = closeModal;
        $('#es', box).onclick = async () => { await must(sb.from('showtimes').update({ starts_at: kstToISO($('#ed').value, $('#et').value) }).eq('id', id), '바꿨어요.'); closeModal(); show(); };
      }
      if (a === 'toggleShow') { await must(sb.from('showtimes').update({ active: b.dataset.v !== 'true' }).eq('id', id), '바꿨어요.'); show(); }
      if (a === 'delShow') {
        const c = Number(b.dataset.c);
        if (!(await confirmBox('상영 시간 삭제', c ? `이 시간에 예매가 ${c}건 있어요. 삭제하면 좌석이 모두 풀려요(예매 기록은 남아요). 삭제할까요?` : '이 상영 시간을 삭제할까요?', '삭제'))) return;
        await must(sb.from('showtimes').delete().eq('id', id), '삭제했어요.'); show();
      }
    };
  };
  function screenForm(s = {}) {
    const isNew = !s.id;
    const curType = s.id ? (s.layout ? 'eroom' : 'rect') : 'eroom';
    const box = openModal(`<h3>${isNew ? '상영관 추가' : '상영관 수정'}</h3>
      <div class="field"><label>상영관 이름</label><input type="text" id="sn" value="${esc(s.name || `${D.screens.length + 1}관`)}"></div>
      <div class="field"><label>좌석 배치</label><select id="st">
        <option value="eroom" ${curType === 'eroom' ? 'selected' : ''}>EROOM 배치도 (A~M열, 무대 쪽 A열 · 왼쪽 14석 | 오른쪽 13석, 329석)</option>
        <option value="rect" ${curType === 'rect' ? 'selected' : ''}>직사각형 (열 수 × 좌석 수 직접 입력)</option></select></div>
      <div class="two" id="rectBox"><div class="field"><label>열 수 (A~)</label><input type="number" id="sr" min="1" max="15" value="${s.layout ? 10 : s.rows || 10}"></div>
      <div class="field"><label>한 열의 좌석 수</label><input type="number" id="sc" min="1" max="20" value="${s.layout ? 12 : s.cols || 12}"></div></div>
      <div class="field"><label>보이는 순서</label><input type="number" id="so" value="${s.sort ?? D.screens.length + 1}"></div>
      <p class="small muted" id="stHint"></p>
      <div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="ss">저장</button></div>`);
    const sync = () => {
      const t = $('#st', box).value;
      $('#rectBox', box).style.display = t === 'rect' ? '' : 'none';
      $('#stHint', box).textContent = t === 'eroom' ? 'EROOM 배치도를 고르면 회색 X 자리(44석)가 시야가림석으로 자동 지정돼요.' : '';
    };
    $('#st', box).onchange = sync; sync();
    $('[data-x]', box).onclick = closeModal;
    $('#ss', box).onclick = async () => {
      const t = $('#st', box).value;
      const row = { name: $('#sn').value.trim() || '상영관', sort: Number($('#so').value) || 0 };
      if (t === 'eroom') Object.assign(row, { layout: E.EROOM_LAYOUT, rows: 13, cols: 27 });
      else Object.assign(row, { layout: null, rows: Math.min(15, Math.max(1, Number($('#sr').value) || 10)), cols: Math.min(20, Math.max(1, Number($('#sc').value) || 12)) });
      const layoutChanged = isNew || t !== curType || (t === 'rect' && (row.rows !== s.rows || row.cols !== s.cols));
      if (!isNew && layoutChanged && !(await confirmBox('좌석 배치 바꾸기', '좌석 배치를 바꾸면 이 상영관의 시야가림석·선택 불가·학생 전용 좌석 설정이 처음 상태로 돌아가요. 이미 예매된 좌석 번호는 그대로 남아요. 바꿀까요?', '바꾸기'))) return;
      let id = s.id;
      if (s.id) await must(sb.from('screens').update(row).eq('id', s.id));
      else id = (await must(sb.from('screens').insert(row).select().single())).id;
      if (layoutChanged) {
        if (!isNew) {
          await must(sb.from('seat_settings').delete().eq('screen_id', id));
          await must(sb.from('class_seats').delete().eq('screen_id', id));
        }
        if (t === 'eroom') await must(sb.from('seat_settings').upsert(E.EROOM_OBSTRUCTED.map((c) => ({ screen_id: id, seat_code: c, kind: 'obstructed' }))));
      }
      toast(isNew ? '상영관을 추가했어요.' : '저장했어요.');
      closeModal(); await loadBase(); show();
    };
  }
  function showForm() {
    if (!D.movies.length || !D.screens.length) return toast('먼저 영화와 상영관을 등록해 주세요.', true);
    const presets = ['09:00', '10:00', '11:30', '13:00', '14:30', '16:00'];
    const box = openModal(`<h3>상영 시간 추가</h3>
      <div class="two"><div class="field"><label>영화</label><select id="am">${D.movies.map((m) => `<option value="${m.id}">${esc(m.title)}${m.is_showing ? '' : ' (상영 안 함)'}</option>`).join('')}</select></div>
      <div class="field"><label>상영관</label><select id="as">${D.screens.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div></div>
      <div class="two"><div class="field"><label>시작 날짜</label><input type="date" id="ad" value="${showDate || todayKST()}"></div>
      <div class="field"><label>며칠 동안 반복할까요?</label><select id="an">${[1, 2, 3, 5, 7, 14].map((n) => `<option value="${n}">${n === 1 ? '하루만' : n + '일 동안 매일'}</option>`).join('')}</select></div></div>
      <div class="field"><label>시간 고르기 (여러 개 가능)</label><div class="chips" id="ac">${presets.map((t) => `<button type="button" class="chip" data-t="${t}">${t}</button>`).join('')}</div>
        <div class="row" style="margin-top:8px"><input type="time" id="at" style="width:auto"><button type="button" class="btn ghost sm" id="aa">＋ 직접 추가</button></div></div>
      <div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="asave">추가하기</button></div>`);
    $('[data-x]', box).onclick = closeModal;
    $('#ac', box).onclick = (e) => { const c = e.target.closest('.chip'); if (c) c.classList.toggle('on'); };
    $('#aa', box).onclick = () => {
      const t = $('#at').value; if (!t) return;
      if (!$(`[data-t="${t}"]`, box)) $('#ac', box).insertAdjacentHTML('beforeend', `<button type="button" class="chip on" data-t="${t}">${t}</button>`);
      else $(`[data-t="${t}"]`, box).classList.add('on');
    };
    $('#asave', box).onclick = async () => {
      const times = $$('.chip.on', box).map((c) => c.dataset.t);
      if (!times.length) return toast('시간을 하나 이상 골라 주세요.', true);
      const rows = [];
      for (let i = 0; i < Number($('#an').value); i++) {
        const d = addDays($('#ad').value, i);
        times.forEach((t) => rows.push({ movie_id: $('#am').value, screen_id: $('#as').value, starts_at: kstToISO(d, t) }));
      }
      await must(sb.from('showtimes').insert(rows), `상영 시간 ${rows.length}개를 추가했어요.`);
      showDate = $('#ad').value; closeModal(); show();
    };
  }

  /* ---------- 4. 좌석 관리 ---------- */
  const SEATS = { tab: 'layout', screen: null, tool: 'class', cls: null, date: null, showtime: null, moving: null };
  PAGES.seats = async (el) => {
    if (!D.screens.length) { el.innerHTML = head('💺 좌석 관리') + '<div class="card empty-s">먼저 상영관을 만들어 주세요.</div>'; return; }
    if (!SEATS.screen || !D.screens.find((s) => s.id === SEATS.screen)) SEATS.screen = D.screens[0].id;
    el.innerHTML = head('💺 좌석 관리', '반 좌석, 시야가림석, 예매된 좌석을 관리해요.') + `
      <div class="tabs-s"><button data-tab="layout" class="${SEATS.tab === 'layout' ? 'on' : ''}">좌석 설정 (반 좌석·시야가림)</button><button data-tab="booked" class="${SEATS.tab === 'booked' ? 'on' : ''}">예매 좌석 관리</button></div>
      <div id="seatPane"></div>`;
    el.onclick = (e) => { const t = e.target.closest('[data-tab]'); if (t) { SEATS.tab = t.dataset.tab; SEATS.moving = null; show(); } };
    if (SEATS.tab === 'layout') await seatLayout($('#seatPane'));
    else await seatBooked($('#seatPane'));
  };
  refreshers.seats = () => { if (SEATS.tab === 'layout') seatLayout($('#seatPane')); else seatBooked($('#seatPane')); };

  const CLASS_COLORS = ['#f0a35e', '#9b8fd6', '#6fb7e0', '#7cc98f', '#e57f8f', '#e0c14f', '#5db5a8', '#c78bd1', '#8aa1e6', '#d98b5f'];
  const classColor = (cid) => CLASS_COLORS[Math.max(0, D.classes.findIndex((c) => c.id === cid)) % CLASS_COLORS.length];
  const clsLabel = (n) => !n ? '' : /^\d+$/.test(String(n)) ? `이룸${n}반` : `${n}반`;
  const className = (cid) => (D.classes.find((c) => c.id === cid) || {}).name || '';
  const normClass = (n) => String(n || '').trim().replace(/^이룸\s*/, '').replace(/\s*반$/, '').replace(/\s/g, '').replace('–', '-');
  async function seatLayout(pane) {
    const scr = D.screens.find((s) => s.id === SEATS.screen);
    const [{ data: settings }, { data: assigned }] = await Promise.all([
      sb.from('seat_settings').select('*').eq('screen_id', scr.id),
      sb.from('class_seats').select('*').eq('screen_id', scr.id),
    ]);
    const kind = {}; (settings || []).forEach((x) => (kind[x.seat_code] = x.kind));
    const owner = {}; (assigned || []).forEach((x) => (owner[x.seat_code] = x.class_id));
    if (SEATS.tool === 'class' && (!SEATS.cls || !D.classes.find((c) => c.id === SEATS.cls))) SEATS.cls = D.classes[0] ? D.classes[0].id : null;
    const rows = E.seatRows(scr);
    let grid = '';
    rows.forEach((row, ri) => {
      grid += `<div class="srow"><button class="slabel" data-row="${row.label}" title="${row.label}열 전체에 적용">${row.label}</button>`;
      row.cells.forEach((cell, ci) => {
        if (cell.t === 'a') { grid += '<span class="saisle"></span>'; return; }
        if (cell.t === 'g') { grid += '<span class="sgap"></span>'; return; }
        const code = cell.code;
        let cls = '', label = cell.num, style = '';
        if (kind[code] === 'obstructed') { cls = 'obstructed'; label = '✕'; }
        else if (kind[code] === 'closed') { cls = 'closed'; label = '—'; }
        else if (owner[code]) {
          cls = 'stu'; style = `background:${classColor(owner[code])};border-color:rgba(0,0,0,.15);color:#1b1b1b`;
          if (SEATS.tool === 'class' && SEATS.cls && owner[code] !== SEATS.cls) style += ';opacity:.45';
          label = esc(/^\d+$/.test(className(owner[code])) ? className(owner[code]) + '반' : className(owner[code]));
        }
        grid += `<button class="s ${cls}" data-seat="${code}" data-ri="${ri}" data-ci="${ci}" style="${style}" title="${code}${owner[code] ? ' · ' + esc(clsLabel(className(owner[code]))) : ''}">${label}</button>`;
      });
      grid += `<button class="slabel" data-row="${row.label}">${row.label}</button></div>`;
    });
    const counts = {}; (assigned || []).forEach((x) => (counts[x.class_id] = (counts[x.class_id] || 0) + 1));
    const stuCount = (cid) => D.students.filter((x) => x.class_id === cid && x.active).length;
    const summary = D.classes.length ? D.classes.map((c) => `<span class="badge" style="background:${classColor(c.id)};color:#1b1b1b">${esc(clsLabel(c.name))} · 학생 ${stuCount(c.id)}명 · 좌석 ${counts[c.id] || 0}석</span>`).join(' ')
      : '<span class="muted small">아직 반이 없어요. ‘반·학생 관리’에서 반과 명단을 먼저 올려 주세요.</span>';
    pane.innerHTML = `<div class="card">
      <div class="row" style="margin-bottom:12px"><label class="muted" style="font-weight:800">상영관</label><select id="scrSel" style="width:auto">${D.screens.map((x) => `<option value="${x.id}" ${x.id === scr.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <span class="muted small">바꿀 종류를 고른 뒤 좌석을 누르거나, 누른 채로 끌어서 여러 칸을 한 번에 지정하세요. 열 이름(A, B…)을 누르면 한 줄 전체가 바뀌어요.</span></div>
      <div class="seat-tools">
        <button class="tool ${SEATS.tool === 'class' ? 'on' : ''}" data-tool="class"><i style="background:#f0a35e"></i>반 좌석 지정</button>
        <button class="tool ${SEATS.tool === 'obstructed' ? 'on' : ''}" data-tool="obstructed"><i style="background:var(--purple)"></i>시야가림석</button>
        <button class="tool ${SEATS.tool === 'closed' ? 'on' : ''}" data-tool="closed"><i style="background:#e6e6ea;border:2px dashed #c4c4cc"></i>선택 불가(닫기)</button>
        <button class="tool ${SEATS.tool === 'common' ? 'on' : ''}" data-tool="common"><i style="background:#fff;border:2px solid #b9b9c4"></i>지정 해제(공통 좌석)</button>
      </div>
      ${SEATS.tool === 'class' ? (D.classes.length ? `<div class="row" style="margin-bottom:12px;background:#fdecec;padding:10px 12px;border-radius:12px">
        <b>반</b><div class="chips">${D.classes.map((c) => `<button class="chip ${c.id === SEATS.cls ? 'on' : ''}" data-cls="${c.id}" style="border-left:10px solid ${classColor(c.id)}">${esc(clsLabel(c.name))} (${stuCount(c.id)}명)</button>`).join('')}</div>
        ${SEATS.cls && counts[SEATS.cls] ? '<button class="btn red sm" data-a="clearCls">이 반 좌석 모두 해제</button>' : ''}</div>
        <p class="small muted" style="margin-top:-4px">좌석을 누를 때마다 이 반 좌석으로 넣었다 뺐다 해요. 반 좌석이 정해진 상영관에서는 그 반 학생 카드로 <b>자기 반 좌석만</b> 결제돼요. 다른 반 학생이 고르면 결제할 때 막혀요.</p>`
        : '<div class="card" style="background:#fdecec">먼저 ‘반·학생 관리’에서 반과 학생 명단을 올려 주세요.</div>') : ''}
      <div class="seat-board" id="board" style="touch-action:none"><div class="screen-line">무대 · SCREEN</div>${grid}</div>
      <div class="legend-s"><span><i style="background:#fff;border:2px solid #b9b9c4"></i>공통 좌석 (반 좌석이 없는 학생)</span><span><i style="background:var(--purple)"></i>시야가림석 (✕)</span><span><i style="background:#e6e6ea;border:2px dashed #c4c4cc"></i>선택 불가</span><span><i style="background:#f0a35e"></i>반 좌석 (반 이름 표시)</span></div>
      <div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap">${summary}</div></div>`;

    $('#scrSel').onchange = (e) => { SEATS.screen = e.target.value; seatLayout(pane); };
    const apply = async (codes, isRow) => {
      if (!codes.length) return;
      busyEditing = true;
      try { await applySeatTool(scr.id, codes, kind, owner, isRow); } finally { busyEditing = false; }
      seatLayout(pane);
    };
    pane.onclick = async (e) => {
      const tool = e.target.closest('[data-tool]');
      if (tool) { SEATS.tool = tool.dataset.tool; return seatLayout(pane); }
      const ch = e.target.closest('[data-cls]');
      if (ch) { SEATS.cls = ch.dataset.cls; return seatLayout(pane); }
      if (e.target.closest('[data-a="clearCls"]')) {
        if (!(await confirmBox('반 좌석 해제', `${esc(clsLabel(className(SEATS.cls)))}의 ${esc(scr.name)} 좌석 지정을 모두 해제할까요?`, '해제'))) return;
        await must(sb.from('class_seats').delete().eq('class_id', SEATS.cls).eq('screen_id', scr.id), '해제했어요.');
        return seatLayout(pane);
      }
      const row = e.target.closest('[data-row]');
      if (row) apply((rows.find((x) => x.label === row.dataset.row) || { cells: [] }).cells.filter((c) => c.t === 's').map((c) => c.code), true);
    };
    // 누른 채로 끌어서 여러 칸 지정
    const board = $('#board');
    let start = null, cur = null;
    const rect = () => {
      const r0 = Math.min(start.ri, cur.ri), r1 = Math.max(start.ri, cur.ri), c0 = Math.min(start.ci, cur.ci), c1 = Math.max(start.ci, cur.ci);
      return $$('[data-seat]', board).filter((b) => +b.dataset.ri >= r0 && +b.dataset.ri <= r1 && +b.dataset.ci >= c0 && +b.dataset.ci <= c1);
    };
    const paint = () => { $$('.s.pick', board).forEach((b) => b.classList.remove('pick')); rect().forEach((b) => b.classList.add('pick')); };
    board.onpointerdown = (e) => {
      const b = e.target.closest('[data-seat]'); if (!b) return;
      e.preventDefault();
      start = cur = { ri: +b.dataset.ri, ci: +b.dataset.ci };
      paint();
    };
    board.onpointermove = (e) => {
      if (!start) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const b = el && el.closest && el.closest('[data-seat]');
      if (b && (+b.dataset.ri !== cur.ri || +b.dataset.ci !== cur.ci)) { cur = { ri: +b.dataset.ri, ci: +b.dataset.ci }; paint(); }
    };
    const end = () => {
      if (!start) return;
      const codes = rect().map((b) => b.dataset.seat);
      const multi = codes.length > 1;
      start = cur = null;
      apply(codes, multi);
    };
    board.onpointerup = end; board.onpointerleave = end; board.onpointercancel = () => { start = cur = null; paint(); };
  }
  async function applySeatTool(screenId, codes, kind, owner, multi) {
    const t = SEATS.tool;
    if (t === 'obstructed' || t === 'closed') {
      const allSame = codes.every((c) => kind[c] === t);
      if (allSame) await must(sb.from('seat_settings').delete().eq('screen_id', screenId).in('seat_code', codes));
      else {
        await must(sb.from('class_seats').delete().eq('screen_id', screenId).in('seat_code', codes));
        await must(sb.from('seat_settings').upsert(codes.map((c) => ({ screen_id: screenId, seat_code: c, kind: t }))));
      }
    } else if (t === 'common') {
      await must(sb.from('seat_settings').delete().eq('screen_id', screenId).in('seat_code', codes));
      await must(sb.from('class_seats').delete().eq('screen_id', screenId).in('seat_code', codes));
    } else if (t === 'class') {
      if (!SEATS.cls) return toast('반을 먼저 골라 주세요.', true);
      const usable = codes.filter((c) => !kind[c]);
      if (usable.length < codes.length && !multi) return toast('시야가림석·닫힌 좌석은 반 좌석으로 정할 수 없어요.', true);
      const allMine = usable.length && usable.every((c) => owner[c] === SEATS.cls);
      if (allMine) await must(sb.from('class_seats').delete().eq('screen_id', screenId).eq('class_id', SEATS.cls).in('seat_code', usable));
      else if (usable.length) await must(sb.from('class_seats').upsert(usable.map((c) => ({ screen_id: screenId, seat_code: c, class_id: SEATS.cls }))));
    }
  }

  async function seatBooked(pane) {
    SEATS.date = SEATS.date || todayKST();
    const from = kstToISO(SEATS.date, '00:00'), to = kstToISO(addDays(SEATS.date, 1), '00:00');
    const { data: shows } = await sb.from('showtimes').select('*').gte('starts_at', from).lt('starts_at', to).order('starts_at');
    if (!shows.find((s) => s.id === SEATS.showtime)) SEATS.showtime = shows[0] ? shows[0].id : null;
    const st = shows.find((s) => s.id === SEATS.showtime);
    let board = '<div class="empty-s">이 날은 상영이 없어요.</div>', list = '';
    if (st) {
      const scr = D.screens.find((s) => s.id === st.screen_id);
      const [{ data: locks }, { data: settings }] = await Promise.all([
        sb.rpc('teacher_seat_locks', { p_showtime: st.id }),
        sb.from('seat_settings').select('*').eq('screen_id', st.screen_id),
      ]);
      const L = {}; (locks || []).forEach((l) => (L[l.seat_code] = l));
      const kind = {}; (settings || []).forEach((s) => (kind[s.seat_code] = s.kind));
      board = `<div class="seat-board"><div class="screen-line">무대 · SCREEN</div>`;
      for (const row of E.seatRows(scr)) {
        const R = row.label;
        board += `<div class="srow"><span class="slabel">${R}</span>`;
        for (const cell of row.cells) {
          if (cell.t === 'a') { board += '<span class="saisle"></span>'; continue; }
          if (cell.t === 'g') { board += '<span class="sgap"></span>'; continue; }
          const code = cell.code, l = L[code];
          let cls = kind[code] || '', label = kind[code] === 'obstructed' ? '✕' : kind[code] === 'closed' ? '—' : cell.num;
          if (l) { cls = l.status === 'booked' ? 'booked' : 'held'; label = esc((l.student_name || '').slice(0, 2)); }
          if (SEATS.moving && SEATS.moving.seat === code) cls += ' pick';
          board += `<button class="s ${cls}" data-bseat="${code}" title="${code}${l ? ' · ' + esc(l.student_name || '') : ''}">${label}</button>`;
        }
        board += `<span class="slabel">${R}</span></div>`;
      }
      board += `</div><div class="legend-s"><span><i style="background:#e3262f"></i>예매 완료</span><span><i style="background:#f6b93b"></i>학생이 고르는 중(임시)</span><span><i style="background:#fff;border:2px solid #b9b9c4"></i>빈 좌석</span></div>`;
      const booked = (locks || []).filter((l) => l.status === 'booked');
      const byBk = {}; booked.forEach((l) => { (byBk[l.booking_id] = byBk[l.booking_id] || { no: l.booking_no, name: l.student_name, seats: [] }).seats.push(l.seat_code); });
      list = Object.entries(byBk).length ? `<table class="t" style="margin-top:14px"><tr><th>예매번호</th><th>학생</th><th>좌석</th><th></th></tr>${Object.entries(byBk).map(([id, b]) => `<tr><td>${esc(b.no)}</td><td>${esc(b.name)}</td><td>${esc(b.seats.join(', '))}</td><td class="row end"><button class="btn red sm" data-cancel="${id}">예매 취소</button></td></tr>`).join('')}</table>` : '<p class="muted">아직 예매된 좌석이 없어요.</p>';
      pane._L = L;
    }
    pane.innerHTML = `<div class="card"><div class="row" style="margin-bottom:12px">
        <input type="date" id="bd" value="${SEATS.date}" style="width:auto">
        <select id="bs" style="width:auto">${shows.map((s) => `<option value="${s.id}" ${s.id === SEATS.showtime ? 'selected' : ''}>${parts(s.starts_at).time} · ${esc((D.movies.find((m) => m.id === s.movie_id) || {}).title || '')} · ${esc((D.screens.find((x) => x.id === s.screen_id) || {}).name || '')}</option>`).join('')}</select>
        <button class="btn ghost sm" data-a="reload">🔄 새로고침</button></div>
      ${SEATS.moving ? `<div class="row" style="background:#fdecec;padding:10px;border-radius:12px;margin-bottom:10px"><b>${esc(SEATS.moving.seat)}</b> 좌석을 옮길 빈자리를 누르세요. <button class="btn ghost sm" data-a="cancelMove">그만두기</button></div>` : '<p class="small muted" style="margin-top:0">예매된 좌석(빨강)을 누르면 예매를 취소하거나 다른 자리로 옮길 수 있어요.</p>'}
      ${board}${list}</div>`;
    $('#bd').onchange = (e) => { SEATS.date = e.target.value || todayKST(); SEATS.showtime = null; SEATS.moving = null; seatBooked(pane); };
    if ($('#bs')) $('#bs').onchange = (e) => { SEATS.showtime = e.target.value; SEATS.moving = null; seatBooked(pane); };
    pane.onclick = async (e) => {
      const a = e.target.closest('[data-a]');
      if (a && a.dataset.a === 'reload') return seatBooked(pane);
      if (a && a.dataset.a === 'cancelMove') { SEATS.moving = null; return seatBooked(pane); }
      const c = e.target.closest('[data-cancel]');
      if (c) return cancelBooking(c.dataset.cancel, () => seatBooked(pane));
      const s = e.target.closest('[data-bseat]'); if (!s) return;
      const code = s.dataset.bseat, l = (pane._L || {})[code];
      if (SEATS.moving) {
        if (l) return toast('빈자리를 눌러 주세요.', true);
        const r = await must(sb.rpc('teacher_change_seat', { p_booking: SEATS.moving.booking, p_old: SEATS.moving.seat, p_new: code }));
        if (!r.ok) toast('옮기지 못했어요: ' + (r.code === 'taken' ? '이미 누가 고른 자리예요.' : r.code), true); else toast(`${SEATS.moving.seat} → ${code} 로 옮겼어요.`);
        SEATS.moving = null; return seatBooked(pane);
      }
      if (!l) return;
      if (l.status === 'held') return toast(`${l.student_name} 학생이 지금 고르는 중인 좌석이에요.`);
      const box = openModal(`<h3>${esc(code)} 좌석</h3><p><b>${esc(l.student_name)}</b> 학생 · 예매번호 ${esc(l.booking_no)}</p>
        <div class="mfoot"><button class="btn ghost" data-x="close">닫기</button><button class="btn" data-x="move">다른 자리로 옮기기</button><button class="btn red" data-x="cancel">예매 취소</button></div>`);
      box.onclick = async (ev) => {
        const x = ev.target.closest('[data-x]'); if (!x) return;
        closeModal();
        if (x.dataset.x === 'move') { SEATS.moving = { booking: l.booking_id, seat: code }; seatBooked(pane); }
        if (x.dataset.x === 'cancel') cancelBooking(l.booking_id, () => seatBooked(pane));
      };
    };
  }
  async function cancelBooking(id, after) {
    if (!(await confirmBox('예매 취소', '이 예매를 취소할까요? 좌석이 다시 빈자리가 돼요.', '예매 취소'))) return;
    await must(sb.rpc('teacher_cancel_booking', { p_booking: id }), '예매를 취소했어요.');
    after && after();
  }

  /* ---------- 5. 학생 관리 ---------- */
  let clsFilter = 'all';
  PAGES.students = async (el) => {
    const { data: cards } = await sb.from('cards').select('student_id,active');
    const cc = {}; (cards || []).filter((c) => c.active).forEach((c) => (cc[c.student_id] = (cc[c.student_id] || 0) + 1));
    if (clsFilter !== 'all' && clsFilter !== 'none' && !D.classes.find((c) => c.id === clsFilter)) clsFilter = 'all';
    const list = D.students.filter((s) => clsFilter === 'all' || (clsFilter === 'none' ? !s.class_id : s.class_id === clsFilter));
    const noCard = list.filter((s) => s.active && !cc[s.id]);
    const cur = D.classes.find((c) => c.id === clsFilter);
    el.innerHTML = head('🧒 반·학생 관리', '반을 만들고 학생 명단을 올려요. 학생은 결제할 때 넣는 멤버십 카드 번호로 확인돼요.',
      '<button class="btn ghost" data-a="addClass">＋ 반 만들기</button><button class="btn gold" data-a="upload">📋 명단 올리기</button>') + `
      <div class="tabs-s"><button data-f="all" class="${clsFilter === 'all' ? 'on' : ''}">전체 (${D.students.length})</button>
        ${D.classes.map((c) => `<button data-f="${c.id}" class="${clsFilter === c.id ? 'on' : ''}" style="border-left:8px solid ${classColor(c.id)}">${esc(clsLabel(c.name))} (${D.students.filter((x) => x.class_id === c.id).length})</button>`).join('')}
        ${D.students.some((x) => !x.class_id) ? `<button data-f="none" class="${clsFilter === 'none' ? 'on' : ''}">반 없음 (${D.students.filter((x) => !x.class_id).length})</button>` : ''}</div>
      ${cur ? `<div class="row" style="margin-bottom:12px"><b style="font-size:18px">${esc(clsLabel(cur.name))}</b>
        <button class="btn ghost sm" data-a="renameClass">반 이름 바꾸기</button><button class="btn ghost sm" data-a="classSeats">이 반 좌석 지정하기</button><button class="btn red sm" data-a="delClass">반 삭제</button></div>` : ''}
      ${noCard.length ? `<div class="card" style="background:#fff8e6;border-color:#f3d28a"><div class="row"><span>💳 멤버십 카드가 없는 학생이 <b>${noCard.length}명</b> 있어요. 카드가 있어야 결제할 수 있어요.</span>
        <button class="btn gold sm" data-a="bulkCards">카드 번호 주기 (1, 2, 3…)</button></div></div>` : ''}
      ${list.some((x) => !x.english_name) ? `<div class="row" style="margin-bottom:12px"><span class="muted">영문 이름이 없는 학생이 있어요.</span><button class="btn ghost sm" data-a="autoEn">영문 이름 자동으로 채우기</button></div>` : ''}
      <div class="card tw">${list.length ? `<table class="t"><tr><th></th><th>이름</th><th>영문 이름</th><th>반</th><th>멤버십 카드</th><th>메모</th><th>상태</th><th></th></tr>${list.map((s) => `<tr>
        <td style="font-size:26px">${esc(s.avatar)}</td><td><b>${esc(s.name)}</b></td><td class="small">${s.english_name ? esc(s.english_name) : '<span class="muted">-</span>'}</td>
        <td>${s.class_id ? `<span class="badge" style="background:${classColor(s.class_id)};color:#1b1b1b">${esc(clsLabel(className(s.class_id)))}</span>` : '<span class="muted small">없음</span>'}</td>
        <td>${cc[s.id] ? `<span class="badge b-ok">${cc[s.id]}장</span>` : '<span class="badge b-bad">없음</span>'}</td>
        <td class="small muted">${esc(s.note || '')}</td><td>${s.active ? '<span class="badge b-ok">사용</span>' : '<span class="badge b-off">사용 안 함</span>'}</td>
        <td class="row end"><button class="btn ghost sm" data-a="card" data-id="${s.id}">카드</button><button class="btn ghost sm" data-a="edit" data-id="${s.id}">수정</button><button class="btn red sm" data-a="del" data-id="${s.id}">삭제</button></td></tr>`).join('')}</table>`
        : '<div class="empty-s">학생이 없어요. ‘명단 올리기’로 한 번에 넣어 보세요.</div>'}</div>`;
    el.onclick = async (e) => {
      const f = e.target.closest('[data-f]'); if (f) { clsFilter = f.dataset.f; return show(); }
      const b = e.target.closest('[data-a]'); if (!b) return;
      const s = D.students.find((x) => x.id === b.dataset.id);
      const a = b.dataset.a;
      if (a === 'addClass' || a === 'renameClass') {
        const box = openModal(`<h3>${a === 'addClass' ? '반 만들기' : '반 이름 바꾸기'}</h3><div class="field"><label>반 이름</label><input type="text" id="cn" value="${a === 'renameClass' ? esc(cur.name) : ''}" placeholder="예: 1 (이룸1반은 1)"></div>
          <div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="cs">저장</button></div>`);
        $('[data-x]', box).onclick = closeModal;
        $('#cs', box).onclick = async () => {
          const name = normClass($('#cn').value); if (!name) return;
          if (a === 'addClass') { const d = await must(sb.from('classes').insert({ name, sort: D.classes.length + 1 }).select().single(), '반을 만들었어요.'); clsFilter = d.id; }
          else await must(sb.from('classes').update({ name }).eq('id', cur.id), '바꿨어요.');
          closeModal(); await loadBase(); show();
        };
      }
      if (a === 'delClass') {
        if (!(await confirmBox('반 삭제', `${esc(clsLabel(cur.name))}을 삭제할까요?<br>이 반의 좌석 지정은 지워지고, 학생들은 ‘반 없음’으로 남아요.`, '삭제'))) return;
        await must(sb.from('classes').delete().eq('id', cur.id), '삭제했어요.'); clsFilter = 'all'; await loadBase(); show();
      }
      if (a === 'classSeats') { SEATS.tab = 'layout'; SEATS.tool = 'class'; SEATS.cls = cur.id; PAGE = 'seats'; location.hash = 'seats'; show(); }
      if (a === 'upload') uploadRoster(cur ? cur.id : null);
      if (a === 'bulkCards') bulkCards(noCard);
      if (a === 'autoEn') {
        const todo = D.students.filter((x) => !x.english_name && E.romanizeName(x.name));
        for (const x of todo) await sb.from('students').update({ english_name: E.romanizeName(x.name) }).eq('id', x.id);
        toast(`${todo.length}명의 영문 이름을 채웠어요. 틀린 건 ‘수정’에서 고칠 수 있어요.`); await loadBase(); show();
      }
      if (a === 'edit') studentForm(s);
      if (a === 'card') cardForm(s.id);
      if (a === 'del') {
        if (!(await confirmBox('학생 삭제', `${esc(s.name)} 학생을 삭제할까요?<br>카드도 함께 지워져요. 지난 예매·구매 기록은 이름으로 남아요.`, '삭제'))) return;
        await must(sb.from('students').delete().eq('id', s.id), '삭제했어요.'); await loadBase(); show();
      }
    };
  };

  /* 명단 올리기: 붙여넣기 또는 엑셀·CSV 파일 */
  function parseRoster(rows, defaultClass) {
    const out = [];
    rows.forEach((cells) => {
      cells = cells.map((x) => String(x ?? '').trim()).filter((x) => x !== '');
      if (!cells.length) return;
      if (cells.some((x) => /^(이름|성명|학생|반|학년반|번호)$/.test(x))) return; // 머리글 줄
      // 반 이름처럼 보이는 칸: 이룸1반, 1반, 5-6, 5학년 6반, (반을 고르지 않았을 때) 1
      const classLike = (x) => /^이룸\s*\d+\s*반?$/.test(x) || /^\d+\s*반$/.test(x) || /^\d+\s*[-–]\s*\d+$/.test(x) || /^\d+\s*학년\s*\d+\s*반$/.test(x) || (!defaultClass && /^\d{1,2}$/.test(x));
      let cls = defaultClass, name;
      if (cells.length >= 2 && classLike(cells[0])) {
        cls = normClass(cells[0].replace(/\s*학년\s*/, '-'));
        name = /^\d+$/.test(cells[1]) && cells[2] ? cells[2] : cells[1];
      } else name = /^\d+$/.test(cells[0]) && cells[1] ? cells[1] : cells[0];
      if (name && !/^\d+$/.test(name)) out.push({ cls, name: name.slice(0, 20) });
    });
    return out;
  }
  function uploadRoster(classId) {
    const box = openModal(`<h3>📋 학생 명단 올리기</h3>
      <div class="field"><label>어느 반 명단인가요?</label><select id="rc"><option value="">파일·글에 적힌 반을 따를게요</option>${D.classes.map((c) => `<option value="${esc(c.name)}" ${c.id === classId ? 'selected' : ''}>${esc(clsLabel(c.name))}</option>`).join('')}<option value="__new">＋ 새 반 이름 직접 입력</option></select>
        <input type="text" id="rcNew" placeholder="예: 1 (이룸1반은 1)" style="display:none;margin-top:6px"></div>
      <div class="field"><label>방법 1. 이름 붙여넣기 (한 줄에 한 명)</label><textarea id="rt" style="min-height:140px" placeholder="홍길동\n김민준\n이서연\n\n여러 반을 한 번에 올릴 때는 반 번호를 앞에 써요.\n1 홍길동  (이룸1반)\n2 김민준  (이룸2반)"></textarea></div>
      <div class="field"><label>방법 2. 엑셀·CSV 파일</label><input type="file" id="rf" accept=".xlsx,.xls,.csv,.txt">
        <div class="hint">첫 번째 열에 이름, 또는 <b>반 | 이름</b> 두 열(반은 1, 2, 3 또는 이룸1반)로 된 파일이면 돼요. 머리글 줄(반, 이름)은 자동으로 건너뛰어요.</div></div>
      <div id="rp" class="small"></div>
      <div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="rs">올리기</button></div>`, true);
    $('[data-x]', box).onclick = closeModal;
    $('#rc', box).onchange = (e) => { $('#rcNew', box).style.display = e.target.value === '__new' ? '' : 'none'; preview(); };
    let fileRows = [];
    const getDefault = () => { const v = $('#rc', box).value; return v === '__new' ? normClass($('#rcNew', box).value) : v; };
    const collect = () => {
      const textRows = $('#rt', box).value.split(/\n/).map((l) => l.split(/[\t,]|\s+/));
      return parseRoster(textRows.concat(fileRows), getDefault());
    };
    const preview = () => {
      const list = collect();
      const byCls = {};
      list.forEach((x) => (byCls[x.cls || '(반 없음)'] = (byCls[x.cls || '(반 없음)'] || 0) + 1));
      $('#rp', box).innerHTML = list.length ? '올릴 학생: ' + Object.entries(byCls).map(([k, v]) => `<b>${k.startsWith('(') ? esc(k) : esc(clsLabel(k))}</b> ${v}명`).join(', ') : '';
    };
    $('#rt', box).oninput = preview; $('#rcNew', box).oninput = preview;
    $('#rf', box).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        if (/\.(xlsx|xls)$/i.test(f.name)) {
          if (!window.XLSX) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
          const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
          fileRows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false });
        } else {
          const text = await f.text();
          fileRows = text.split(/\r?\n/).map((l) => l.split(/[\t,]/));
        }
        preview();
      } catch (er) { toast('파일을 읽지 못했어요.', true); }
    };
    $('#rs', box).onclick = async () => {
      const list = collect();
      if (!list.length) return toast('올릴 이름이 없어요.', true);
      $('#rs', box).disabled = true;
      try {
        const names = [...new Set(list.map((x) => x.cls).filter(Boolean))];
        const missing = names.filter((n) => !D.classes.find((c) => c.name === n));
        if (missing.length) await must(sb.from('classes').insert(missing.map((n, i) => ({ name: n, sort: D.classes.length + i + 1 }))));
        await loadBase();
        const idOf = (n) => (D.classes.find((c) => c.name === n) || {}).id || null;
        const exists = new Set(D.students.map((s) => `${s.class_id}|${s.name}`));
        const rows = []; let skip = 0;
        list.forEach((x) => {
          const cid = x.cls ? idOf(x.cls) : null, key = `${cid}|${x.name}`;
          if (exists.has(key)) { skip++; return; }
          exists.add(key);
          rows.push({ name: x.name, english_name: E.romanizeName(x.name) || null, class_id: cid, avatar: EMOJIS[Math.floor(Math.random() * EMOJIS.length)], sort: rows.length });
        });
        if (rows.length) await must(sb.from('students').insert(rows));
        toast(`${rows.length}명을 올렸어요.${skip ? ` (이미 있는 ${skip}명은 건너뛰었어요)` : ''}`);
        closeModal(); await loadBase();
        if (names.length === 1) clsFilter = idOf(names[0]);
        show();
        const added = D.students.filter((s) => rows.find((r) => r.name === s.name && r.class_id === s.class_id));
        if (added.length && await confirmBox('멤버십 카드', `올린 학생 ${added.length}명의 멤버십 카드 번호를 지금 한꺼번에 만들까요?`, '카드 만들기', false)) bulkCards(added);
      } catch (er) { $('#rs', box).disabled = false; }
    };
  }

  /* 카드 번호 한꺼번에 만들기 (만든 번호는 이때 한 번만 보여요) */
  async function bulkCards(students) {
    if (!students.length) return;
    const r = await must(sb.rpc('teacher_number_cards', { p_mode: 'missing', p_class: null }));
    toast(`${(r || []).length}명에게 카드 번호를 줬어요. ‘멤버십 카드 관리’에서 확인·인쇄할 수 있어요.`);
    show();
  }

  function studentForm(s = {}) {
    const box = openModal(`<h3>${s.id ? '학생 정보 수정' : '학생 등록'}</h3><form id="stf">
      <div class="field"><label>이름</label><input type="text" name="name" value="${esc(s.name || '')}" required maxlength="20"></div>
      <div class="field"><label>영문 이름 (카드 이름·서명)</label><div class="row"><input type="text" name="english_name" value="${esc(s.english_name || E.romanizeName(s.name || ''))}" placeholder="Hong Gildong" style="flex:1"><button type="button" class="btn ghost sm" id="enAuto">한글 이름으로 만들기</button></div></div>
      <div class="field"><label>반</label><select name="class_id"><option value="">반 없음</option>${D.classes.map((c) => `<option value="${c.id}" ${s.class_id === c.id ? 'selected' : ''}>${esc(clsLabel(c.name))}</option>`).join('')}</select></div>
      <div class="field"><label>프로필 그림</label><input type="hidden" name="avatar" value="${esc(s.avatar || '🙂')}">${avatarOpts(s.avatar || '🙂')}</div>
      <div class="field"><label>메모 (교사만 봐요)</label><input type="text" name="note" value="${esc(s.note || '')}" placeholder="예: 통로 쪽 좌석 선호"></div>
      <label class="check"><input type="checkbox" name="active" ${s.active !== false ? 'checked' : ''}> 사용 (이 학생 카드로 결제 가능)</label>
      <div class="mfoot"><button type="button" class="btn ghost" data-x>취소</button><button class="btn gold" type="submit">저장</button></div></form>`);
    bindEmoji(box, '[name=avatar]');
    $('[data-x]', box).onclick = closeModal;
    $('#enAuto', box).onclick = () => { $('[name=english_name]', box).value = E.romanizeName($('[name=name]', box).value); };
    $('[name=name]', box).addEventListener('input', () => { if (!s.english_name) $('[name=english_name]', box).value = E.romanizeName($('[name=name]', box).value); });
    $('#stf', box).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const row = { name: f.get('name').trim(), english_name: f.get('english_name').trim() || E.romanizeName(f.get('name')) || null, class_id: f.get('class_id') || null, avatar: f.get('avatar'), note: f.get('note').trim() || null, active: !!f.get('active') };
      if (s.id) await must(sb.from('students').update(row).eq('id', s.id), '저장했어요.');
      else await must(sb.from('students').insert(row), '학생을 등록했어요.');
      closeModal(); await loadBase(); show();
    };
  }

  /* ---------- 6. 멤버십 카드 ---------- */
  const CARD_W = 85.6, CARD_H = 53.98;   // 실제 신용카드 크기(mm)
  const DEFAULT_TPL = {
    bg_url: null, bg_color: '#e3262f', height: CARD_H,
    fields: {
      title: { x: 6, y: 5, size: 4.2, color: '#ffffff', bold: true, show: true, text: 'EROOM CINEMA 멤버십' },
      number: { x: 6, y: 14, size: 8, color: '#ffffff', bold: true, show: true },
      longno: { x: 6, y: 24, size: 3.6, color: '#ffffff', bold: true, show: false },
      class: { x: 6, y: 34, size: 3.8, color: '#ffffff', bold: false, show: true },
      name: { x: 6, y: 40, size: 6, color: '#ffffff', bold: true, show: true },
      ename: { x: 6, y: 47, size: 3.2, color: '#ffffff', bold: true, show: false },
      sign: { x: 6, y: 47, size: 4.5, color: '#2a3550', bold: false, show: false },
      barcode: { x: 44, y: 34, w: 36, h: 14, show: true, box: true },
    },
  };
  const FIELD_NAMES = { title: '제목 글자', number: '카드 번호(짧게)', longno: '카드 번호 16자리', class: '반', name: '이름(한글)', ename: '영문 이름', sign: '영문 서명', barcode: '바코드' };
  const fmtCard = (c) => String(c || '').replace(/(\d{4})(?=\d)/g, '$1-');
  const shortNo = (c) => String(c || '').length > 4 ? String(c).slice(-4) : String(c || '');
  const getTpl = () => {
    const t = D.settings.card_template && D.settings.card_template.fields ? D.settings.card_template : {};
    const out = JSON.parse(JSON.stringify(DEFAULT_TPL));
    Object.assign(out, { bg_url: t.bg_url ?? null, bg_color: t.bg_color || out.bg_color, height: t.height || CARD_H });
    Object.keys(out.fields).forEach((k) => Object.assign(out.fields[k], (t.fields || {})[k] || {}));
    return out;
  };
  const barcodeValue = (code) => String(code).length >= 8 ? String(code) : 'ER' + String(code).padStart(3, '0');
  // 카드 한 장 (mm 단위, scale = 화면용 배율)
  function cardFaceHTML(tpl, st, scale = 1, editable = false) {
    const u = (mm) => `${(mm * scale).toFixed(3)}${scale === 1 ? 'mm' : 'px'}`;
    const f = tpl.fields;
    const fit = (k, value) => f[k].w ? Math.min(f[k].size, f[k].w / Math.max(1, String(value).length * (k === 'sign' ? 0.48 : 0.62))) : f[k].size;
    const txt = (k, value) => !f[k] || !f[k].show || value === '' || value == null ? '' : `<div class="cf-field ${k === 'sign' ? 'cf-sign' : ''}" data-f="${k}" style="left:${u(f[k].x)};top:${u(f[k].y)};font-size:${u(fit(k, value))};color:${esc(f[k].color)};font-weight:${f[k].bold ? 900 : 600};${f[k].w ? `width:${u(f[k].w)};text-align:center;` : ''}">${esc(value)}</div>`;
    const bc = !f.barcode.show ? '' : `<div class="cf-field cf-bc" data-f="barcode" style="left:${u(f.barcode.x)};top:${u(f.barcode.y)};width:${u(f.barcode.w)};height:${u(f.barcode.h)};${f.barcode.box ? `background:#fff;padding:${u(1)};border-radius:${u(1.2)};` : ''}">
      ${E.barcodeSVG(barcodeValue(st.code), 50)}<div class="cf-bctext" style="font-size:${u(Math.min(2.4, f.barcode.h * 0.2))}">회원번호 ${esc(fmtCard(st.code))}</div></div>`;
    return `<div class="cf ${editable ? 'edit' : ''} ${tpl.bg_url ? 'has-bg' : ''}" style="width:${u(CARD_W)};height:${u(tpl.height || CARD_H)};border-radius:${tpl.bg_url ? 0 : u(3.18)};background:${tpl.bg_url ? `url('${esc(tpl.bg_url)}') center/100% 100% no-repeat, #fff` : esc(tpl.bg_color)}">
      ${txt('title', f.title.text || '')}${txt('number', shortNo(st.code))}${String(st.code).length > 4 ? txt('longno', fmtCard(st.code)) : ''}${txt('class', st.cls)}${txt('name', st.name)}${txt('ename', String(st.ename || '').toUpperCase())}${txt('sign', st.ename || '')}${bc}</div>`;
  }
  const CARD_CSS = `.cf{position:relative;overflow:hidden;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:'Pretendard',sans-serif}
    .cf-field{position:absolute;white-space:nowrap;line-height:1.1}
    .cf-bc{display:flex;flex-direction:column;box-sizing:border-box}
    .cf-bc svg{width:100%;flex:1;min-height:0;display:block}
    .cf-bctext{text-align:center;font-family:monospace;color:#000;letter-spacing:.3px;line-height:1.1}
    .cf-sign{font-family:'Dancing Script','Brush Script MT',cursive;font-weight:700!important;transform:rotate(-3deg);transform-origin:left center}`;
  const SIGN_FONT = 'https://cdn.jsdelivr.net/npm/@fontsource/dancing-script@5.1.0/latin-700.css';
  (function () { if (!document.querySelector('#signFont')) { const l = document.createElement('link'); l.id = 'signFont'; l.rel = 'stylesheet'; l.href = SIGN_FONT; document.head.appendChild(l); } })();

  let cardTab = 'list';
  PAGES.cards = async (el) => {
    try { D.settings = await E.loadSettings(); } catch (e) { /* 그대로 */ }
    const { data: cards } = await sb.from('cards').select('id,student_id,last4,code,label,active,created_at');
    const byStu = {}; (cards || []).forEach((c) => { if (c.active) byStu[c.student_id] = c; });
    const noCard = D.students.filter((s) => s.active && !byStu[s.id]).length;
    const sorted = [...D.students].sort((a, b) => {
      const ca = D.classes.findIndex((c) => c.id === a.class_id), cb = D.classes.findIndex((c) => c.id === b.class_id);
      return (ca < 0 ? 999 : ca) - (cb < 0 ? 999 : cb) || (Number((byStu[a.id] || {}).code) || 9e9) - (Number((byStu[b.id] || {}).code) || 9e9) || a.name.localeCompare(b.name);
    });
    el.innerHTML = head('💳 멤버십 카드 관리', '학생마다 카드 번호(1, 2, 3…)를 주고, 바코드 카드를 디자인해서 인쇄해요.') + `
      <div class="tabs-s"><button data-t="list" class="${cardTab === 'list' ? 'on' : ''}">카드 번호</button><button data-t="design" class="${cardTab === 'design' ? 'on' : ''}">카드 디자인(시안)</button><button data-t="print" class="${cardTab === 'print' ? 'on' : ''}">🖨️ 카드 인쇄</button></div>
      <div id="cardPane"></div>`;
    const pane = $('#cardPane');
    el.onclick = (e) => { const t = e.target.closest('[data-t]'); if (t) { cardTab = t.dataset.t; show(); } };
    if (cardTab === 'design') return cardDesigner(pane);
    if (cardTab === 'print') return cardPrintPane(pane, sorted, byStu);

    pane.innerHTML = `<div class="card"><h2>🔢 카드 번호 주기</h2>
        <p class="muted" style="margin-top:0">학생이 키오스크에서 누르거나 바코드로 찍는 번호예요. 반 순서대로 1, 2, 3… 이렇게 주고, <b>바코드 사용 반</b>은 16자리(OOOO-OOOO-OOOO-OOOO)로 줘요.</p>
        <div class="row"><button class="btn gold" data-a="numMissing" ${noCard ? '' : 'disabled'}>카드 없는 학생 ${noCard}명에게 번호 주기</button>
        <button class="btn red" data-a="numAll">모든 학생 번호를 1부터 다시 주기</button></div></div>
      <div class="card"><h2>📶 바코드 카드 사용 반</h2>
        <p class="muted" style="margin-top:0">체크한 반은 카드 번호가 16자리(OOOO-OOOO-OOOO-OOOO)가 되고, ‘카드 인쇄’에서 먼저 선택돼요. 체크를 바꾸면 그 반 학생 번호를 새로 줘요.</p>
        <div class="row">${D.classes.length ? D.classes.map((c) => `<label class="check" style="border:2px solid var(--line);border-radius:12px;padding:8px 12px"><input type="checkbox" data-bc="${c.id}" ${c.barcode ? 'checked' : ''}> ${esc(clsLabel(c.name))}</label>`).join('') : '<span class="muted">반이 없어요.</span>'}</div></div>
      <div class="card tw">${sorted.length ? `<table class="t"><tr><th>반</th><th>학생</th><th>카드 번호</th><th>바코드</th><th>상태</th><th></th></tr>${sorted.map((s) => {
        const c = byStu[s.id];
        return `<tr><td>${s.class_id ? esc(clsLabel(className(s.class_id))) : '-'}</td><td><b>${esc(s.avatar)} ${esc(s.name)}</b></td>
          <td style="font-size:${c && c.code && c.code.length > 4 ? 16 : 20}px;font-weight:900;font-family:monospace">${c ? (c.code ? esc(fmtCard(c.code)) : `<span class="small muted">****${esc(c.last4)}</span>`) : '<span class="badge b-bad">없음</span>'}</td>
          <td class="small" style="font-family:monospace">${c && c.code ? esc(barcodeValue(c.code)) : '-'}</td>
          <td>${!s.active ? '<span class="badge b-off">사용 안 함</span>' : c ? '<span class="badge b-ok">사용 중</span>' : ''}</td>
          <td class="row end"><button class="btn ghost sm" data-a="setNum" data-id="${s.id}">${c ? '번호 바꾸기' : '번호 주기'}</button>${c ? `<button class="btn red sm" data-a="delCard" data-id="${c.id}">카드 삭제</button>` : ''}</td></tr>`;
      }).join('')}</table>` : '<div class="empty-s">학생이 없어요. ‘반·학생 관리’에서 명단을 먼저 올려 주세요.</div>'}</div>`;
    pane.onchange = async (e) => {
      const c = e.target.closest('[data-bc]'); if (!c) return;
      const cls = D.classes.find((x) => x.id === c.dataset.bc);
      const ok = await confirmBox('바코드 카드 설정', `${esc(clsLabel(cls.name))}을(를) ${c.checked ? '<b>바코드 카드 반</b>(16자리 번호)' : '<b>일반 카드 반</b>(1, 2, 3… 번호)'}으로 바꾸고, 이 반 학생들의 카드 번호를 새로 줄까요?<br>이미 인쇄한 이 반 카드는 쓸 수 없게 돼요.`, '바꾸기', false);
      if (!ok) { c.checked = !c.checked; return; }
      await must(sb.from('classes').update({ barcode: c.checked }).eq('id', c.dataset.bc));
      const r = await must(sb.rpc('teacher_number_cards', { p_mode: 'class', p_class: c.dataset.bc }));
      toast(`${clsLabel(cls.name)} ${(r || []).length}명의 카드 번호를 새로 줬어요.`); await loadBase(); show();
    };
    pane.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'numMissing' || a === 'numAll') {
        if (a === 'numAll' && !(await confirmBox('번호 다시 주기', '모든 학생의 카드를 지우고 반 순서대로 1번부터 새 번호를 줘요.<br>이미 인쇄한 카드는 쓸 수 없게 돼요. 계속할까요?', '다시 주기'))) return;
        const r = await must(sb.rpc('teacher_number_cards', { p_mode: a === 'numAll' ? 'all' : 'missing', p_class: null }));
        toast(`${(r || []).length}명에게 번호를 줬어요.`); show();
      }
      if (a === 'setNum') {
        const st = D.students.find((x) => x.id === b.dataset.id), c = byStu[st.id];
        const used = new Set((cards || []).filter((x) => x.code && x.student_id !== st.id).map((x) => Number(x.code)));
        let next = 1; while (used.has(next)) next++;
        const isBc = (D.classes.find((x) => x.id === st.class_id) || {}).barcode;
        if (isBc) { const a8 = new Uint32Array(4); crypto.getRandomValues(a8); next = String(1 + (a8[0] % 9)) + [...a8].map((x) => String(x % 100000).padStart(5, '0')).join('').slice(0, 15); }
        const box = openModal(`<h3>${esc(st.name)} 카드 번호</h3><div class="field"><label>카드 번호 (숫자)</label><input type="text" id="nn" inputmode="numeric" value="${c && c.code ? esc(fmtCard(c.code)) : fmtCard(next)}" style="font-size:24px;font-weight:900;width:${isBc ? 330 : 160}px;font-family:monospace"></div>
          <p class="small muted">${isBc ? '바코드 반이라 16자리 번호를 새로 만들었어요.' : `비어 있는 가장 작은 번호: <b>${next}</b>.`} 번호를 바꾸면 예전 번호(카드)로는 결제할 수 없어요.</p>
          <div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="ns">저장</button></div>`);
        $('[data-x]', box).onclick = closeModal;
        $('#ns', box).onclick = async () => {
          const r = await must(sb.rpc('teacher_set_card_number', { p_student: st.id, p_number: $('#nn').value }));
          if (!r.ok) return toast(r.code === 'card_duplicate' ? '다른 학생이 쓰는 번호예요.' : '숫자로 넣어 주세요.', true);
          toast('저장했어요.'); closeModal(); show();
        };
      }
      if (a === 'delCard') { if (await confirmBox('카드 삭제', '이 카드를 삭제할까요? 이 번호로는 더 이상 결제할 수 없어요.', '삭제')) { await must(sb.from('cards').delete().eq('id', b.dataset.id), '삭제했어요.'); show(); } }
    };
  };
  function cardForm(studentId) {
    PAGE = 'cards'; cardTab = 'list'; location.hash = 'cards'; show();
    if (studentId) setTimeout(() => { const b = document.querySelector(`[data-a="setNum"][data-id="${studentId}"]`); if (b) b.click(); }, 500);
  }

  /* 카드 디자인(시안) 편집기 */
  async function cardDesigner(pane) {
    try { D.settings = await E.loadSettings(); } catch (e) { /* 그대로 */ }
    const tpl = getTpl();
    let SC = 4; // 화면 배율(1mm = SC px), 화면 폭에 맞춰 다시 정해요
    let sel = 'number';
    const sample = { code: '1234567890123456', cls: '이룸1반', name: '홍길동', ename: 'Hong Gildong' };
    pane.innerHTML = `<style>${CARD_CSS} .cf.edit .cf-field{cursor:move;outline:1px dashed rgba(0,0,0,.25)} .cf.edit .cf-field.sel{outline:2px solid #1b1b1f;outline-offset:1px}</style>
      <div class="grid g2 cd-grid">
        <div class="card" id="cfCard" style="min-width:0"><h2>미리보기 <span class="small muted">(글자·바코드를 끌어서 옮겨요)</span></h2>
          <div style="text-align:center"><div id="cfBox" style="touch-action:none;display:inline-block;box-shadow:0 4px 14px rgba(0,0,0,.18);line-height:0"></div></div>
          <p class="small muted" id="cfSize"></p>
          <label class="check small"><input type="checkbox" id="twoFace" ${tpl.height > CARD_H + 1 ? 'checked' : ''}> 앞·뒷면 접는 카드 (시안 사진에 앞면과 뒷면이 위아래로 있을 때)</label></div>
        <div class="card"><h2>시안(배경) 사진</h2>
          <div class="img-pick"><div class="img-prev" id="pv" style="width:150px;height:95px">${tpl.bg_url ? `<img src="${esc(tpl.bg_url)}">` : '💳'}</div>
            <div style="flex:1;min-width:0">${pasteFieldsHTML('가로 카드(85.6×54mm 비율) 사진이 가장 잘 맞아요.')}
            <div class="row" style="margin-top:6px"><label class="small">사진이 없을 때 바탕색 <input type="color" id="bgc" value="${esc(tpl.bg_color)}"></label>${tpl.bg_url ? '<button class="btn red sm" id="bgDel">시안 사진 지우기</button>' : ''}</div></div></div>
          <h2 style="margin-top:16px">보일 항목</h2>
          <div class="chips" id="fChips">${Object.keys(FIELD_NAMES).map((k) => `<label class="chip ${tpl.fields[k].show ? 'on' : ''}"><input type="checkbox" data-show="${k}" ${tpl.fields[k].show ? 'checked' : ''} style="display:none">${FIELD_NAMES[k]}</label>`).join('')}</div>
          <div id="fProps" style="margin-top:12px"></div>
          <div class="row" style="margin-top:16px"><button class="btn gold" id="tplSave">디자인 저장</button><button class="btn ghost" id="tplReset">처음 디자인으로</button></div></div></div>`;
    const img = setupImagePaste(pane);
    const fitScale = () => {
      const card = $('#cfCard', pane); if (!card) return;
      const avail = card.clientWidth - 44;
      const maxH = Math.max(320, window.innerHeight - 260);
      SC = Math.max(2, Math.min(5, avail / CARD_W, maxH / (tpl.height || CARD_H)));
    };
    const draw = () => {
      fitScale();
      $('#cfSize', pane).textContent = tpl.height > CARD_H + 1 ? `앞면+뒷면 접는 카드 · 실제 크기 85.6 × ${tpl.height.toFixed(2)}mm (접으면 신용카드 크기)` : '실제 크기 85.6 × 53.98mm (신용카드와 같아요)';
      $('#cfBox', pane).innerHTML = cardFaceHTML(tpl, sample, SC, true);
      $$('.cf-field', pane).forEach((x) => x.classList.toggle('sel', x.dataset.f === sel));
      const f = tpl.fields[sel];
      $('#fProps', pane).innerHTML = `<b>${FIELD_NAMES[sel]}</b> <span class="small muted">(미리보기에서 눌러 고르기)</span><div class="row" style="margin-top:6px">
        <label class="small">왼쪽 <input type="number" step="0.5" data-p="x" value="${f.x}" style="width:80px"> mm</label>
        <label class="small">위 <input type="number" step="0.5" data-p="y" value="${f.y}" style="width:80px"> mm</label>
        ${sel === 'barcode' ? `<label class="small">너비 <input type="number" step="0.5" data-p="w" value="${f.w}" style="width:80px"> mm</label><label class="small">높이 <input type="number" step="0.5" data-p="h" value="${f.h}" style="width:80px"> mm</label>
          <label class="check small"><input type="checkbox" data-p="box" ${f.box ? 'checked' : ''}> 흰 바탕</label>`
        : `<label class="small">글자 크기 <input type="number" step="0.2" data-p="size" value="${f.size}" style="width:80px"> mm</label><label class="small">색 <input type="color" data-p="color" value="${esc(f.color)}"></label>
          <label class="check small"><input type="checkbox" data-p="bold" ${f.bold ? 'checked' : ''}> 굵게</label>`}
        ${sel === 'title' ? `<label class="small" style="flex-basis:100%">글자 <input type="text" data-p="text" value="${esc(f.text || '')}"></label>` : ''}</div>`;
    };
    draw();
    window.onresize = () => { if (document.body.contains(pane) && $('#cfBox', pane)) draw(); };
    new MutationObserver(() => { const im = $('#pv img', pane); if (im) { tpl.bg_url = im.src; draw(); } }).observe($('#pv', pane), { childList: true });
    $('#bgc', pane).oninput = (e) => { tpl.bg_color = e.target.value; draw(); };
    $('#twoFace', pane).onchange = (e) => { tpl.height = e.target.checked ? CARD_H * 2 : CARD_H; draw(); };
    if ($('#bgDel', pane)) $('#bgDel', pane).onclick = () => { tpl.bg_url = null; img.file = null; img.url = null; $('#pv', pane).innerHTML = '💳'; draw(); };
    $('#fChips', pane).onchange = (e) => { const k = e.target.dataset.show; if (!k) return; tpl.fields[k].show = e.target.checked; e.target.parentElement.classList.toggle('on', e.target.checked); if (e.target.checked) sel = k; draw(); };
    $('#fProps', pane).oninput = (e) => {
      const p = e.target.dataset.p; if (!p) return;
      const f = tpl.fields[sel];
      f[p] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value) : e.target.value;
      $('#cfBox', pane).innerHTML = cardFaceHTML(tpl, sample, SC, true);
      $$('.cf-field', pane).forEach((x) => x.classList.toggle('sel', x.dataset.f === sel));
    };
    // 끌어서 옮기기
    let drag = null;
    $('#cfBox', pane).onpointerdown = (e) => {
      const fEl = e.target.closest('.cf-field'); if (!fEl) return;
      e.preventDefault();
      sel = fEl.dataset.f; const f = tpl.fields[sel];
      drag = { sx: e.clientX, sy: e.clientY, x: f.x, y: f.y };
      $$('.cf-field', pane).forEach((x) => x.classList.toggle('sel', x.dataset.f === sel));
    };
    $('#cfBox', pane).onpointermove = (e) => {
      if (!drag) return;
      const f = tpl.fields[sel];
      f.x = Math.round((drag.x + (e.clientX - drag.sx) / SC) * 2) / 2;
      f.y = Math.round((drag.y + (e.clientY - drag.sy) / SC) * 2) / 2;
      const el2 = $(`.cf-field[data-f="${sel}"]`, pane); el2.style.left = f.x * SC + 'px'; el2.style.top = f.y * SC + 'px';
    };
    const endDrag = () => { if (drag) { drag = null; draw(); } };
    $('#cfBox', pane).onpointerup = endDrag; $('#cfBox', pane).onpointerleave = endDrag;
    $('#tplReset', pane).onclick = async () => {
      if (!(await confirmBox('처음 디자인으로', '글자·바코드 위치를 처음 상태로 되돌릴까요? (시안 사진은 그대로예요)', '되돌리기', false))) return;
      const bg = tpl.bg_url; Object.assign(tpl, JSON.parse(JSON.stringify(DEFAULT_TPL)), { bg_url: bg }); draw();
    };
    $('#tplSave', pane).onclick = async () => {
      $('#tplSave', pane).disabled = true;
      try {
        const up = await img.resolve('cards');
        if (up !== undefined) tpl.bg_url = up;
        if (tpl.bg_url && tpl.bg_url.startsWith('blob:')) tpl.bg_url = null;
        await must(sb.from('settings').upsert({ key: 'card_template', value: tpl }), '카드 디자인을 저장했어요.');
        await loadBase(); show();
      } catch (er) { $('#tplSave', pane).disabled = false; }
    };
  }

  /* 카드 인쇄 (A4, 실제 카드 크기, 한 장에 10명) */
  const cardItem = (s, byStu) => ({ code: byStu[s.id].code, cls: s.class_id ? clsLabel(className(s.class_id)) : '', name: s.name, ename: s.english_name || E.romanizeName(s.name) });
  function cardPrintPane(pane, sorted, byStu) {
    const picked = new Set(D.classes.filter((c) => c.barcode).map((c) => c.id));
    if (!picked.size) D.classes.forEach((c) => picked.add(c.id));
    const skip = new Set();   // 인쇄하지 않을 학생
    const draw = () => {
      const inCls = sorted.filter((s) => s.active && byStu[s.id] && byStu[s.id].code && (picked.has(s.class_id) || (picked.has('none') && !s.class_id)));
      const list = inCls.filter((s) => !skip.has(s.id));
      const noCode = sorted.filter((s) => s.active && byStu[s.id] && !byStu[s.id].code && (picked.has(s.class_id))).length;
      const tplH = getTpl().height || CARD_H, perPage = 2 * Math.max(1, Math.floor((297 - 6 + 2) / (tplH + 2)));
      const pages = Math.ceil(list.length / perPage);
      pane.innerHTML = `<style>${CARD_CSS}</style><div class="card"><h2>어느 반 카드를 인쇄할까요?</h2>
        <div class="row">${D.classes.map((c) => `<label class="check" style="border:2px solid var(--line);border-radius:12px;padding:8px 12px"><input type="checkbox" data-pc="${c.id}" ${picked.has(c.id) ? 'checked' : ''}> ${esc(clsLabel(c.name))}${c.barcode ? ' <span class="badge b-blue">바코드</span>' : ''}</label>`).join('')}
          ${sorted.some((s) => !s.class_id) ? `<label class="check" style="border:2px solid var(--line);border-radius:12px;padding:8px 12px"><input type="checkbox" data-pc="none" ${picked.has('none') ? 'checked' : ''}> 반 없음</label>` : ''}</div>
        <p style="font-size:17px"><b>${list.length}명</b> · A4 <b>${pages}장</b> (한 장에 최대 ${perPage}명, 2칸 × ${perPage / 2}줄${tplH > CARD_H + 1 ? ' · 앞·뒷면 접는 카드' : ''})</p>
        ${noCode ? `<p class="small" style="color:var(--bad)">예전 방식(긴 번호) 카드 ${noCode}명은 번호를 알 수 없어 빠졌어요. ‘카드 번호’ 탭에서 번호를 다시 주세요.</p>` : ''}
        <div class="row" style="margin:8px 0 12px;gap:8px">${inCls.map((s) => `<label class="chip ${skip.has(s.id) ? '' : 'on'}"><input type="checkbox" data-ps="${s.id}" ${skip.has(s.id) ? '' : 'checked'} style="display:none">${esc(s.name)}</label>`).join('')}</div>
        <button class="btn gold" id="doPrint" ${list.length ? '' : 'disabled'}>🖨️ ${list.length}명 카드 인쇄하기</button>
        <p class="small muted">인쇄 창에서 <b>배율 100%(실제 크기)</b>, 용지 A4, 여백 ‘없음’, ‘배경 그래픽’ 켜기로 인쇄하면 실제 신용카드(85.6 × 53.98mm)와 같은 크기로 나와요.${tplH > CARD_H + 1 ? ' 바깥 테두리를 따라 오린 뒤 가운데 선에서 반으로 접어 붙여요.' : ''}</p></div>
        <div class="card"><h2>미리보기 <span class="small muted">(학생마다 카드 번호·바코드·영문 이름·서명이 자동으로 들어가요)</span></h2><div style="display:flex;flex-wrap:wrap;gap:14px">${list.map((s) => `<div style="text-align:center"><div style="box-shadow:0 2px 8px rgba(0,0,0,.18);line-height:0">${cardFaceHTML(getTpl(), cardItem(s, byStu), tplH > CARD_H + 1 ? 2.2 : 2.8)}</div><div class="small" style="margin-top:4px"><b>${esc(s.name)}</b> · ${esc(fmtCard(byStu[s.id].code))}</div></div>`).join('') || '<span class="muted">인쇄할 학생이 없어요.</span>'}</div></div>`;
      pane.onchange = (e) => {
        const st = e.target.closest('[data-ps]'); if (st) { st.checked ? skip.delete(st.dataset.ps) : skip.add(st.dataset.ps); return draw(); }
        const c = e.target.closest('[data-pc]'); if (!c) return; if (c.checked) picked.add(c.dataset.pc); else picked.delete(c.dataset.pc); draw();
      };
      $('#doPrint', pane).onclick = () => printCards(list.map((s) => cardItem(s, byStu)));
    };
    draw();
  }
  async function printCards(items) {
    const tpl = getTpl();
    const w = window.open('', '_blank');
    if (!w) return toast('팝업이 막혀 있어요. 팝업을 허용해 주세요.', true);
    w.document.write('<p style="font-family:sans-serif;padding:20px">카드를 준비하고 있어요…</p>'); w.document.close();
    // 시안 사진을 인쇄 창 안에 직접 넣어 두면 인쇄할 때 빠지지 않아요
    if (tpl.bg_url) {
      try {
        const blob = await fetch(tpl.bg_url).then((r) => { if (!r.ok) throw new Error(); return r.blob(); });
        tpl.bg_url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      } catch (e) { /* 주소 그대로 */ }
    }
    const H = tpl.height || CARD_H;
    const gap = 2, cols = 2, rows = Math.max(1, Math.floor((297 - 6 + gap) / (H + gap))), per = cols * rows;
    const mx = (210 - cols * CARD_W - (cols - 1) * gap) / 2, my = (297 - rows * H - (rows - 1) * gap) / 2;
    const pages = [];
    for (let i = 0; i < items.length; i += per) pages.push(items.slice(i, i + per));
    w.document.open();
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>EROOM 멤버십 카드 인쇄</title>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
      <link rel="stylesheet" href="${SIGN_FONT}">
      <style>@page{size:A4 portrait;margin:0} html,body{margin:0;padding:0} body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .page{width:210mm;height:297mm;position:relative;page-break-after:always;overflow:hidden}
      .page:last-child{page-break-after:auto}
      .slot{position:absolute}
      .slot .cf:not(.has-bg){outline:0.1mm dashed #bbb;outline-offset:0.6mm}
      ${CARD_CSS}
      @media screen{body{background:#888}.page{background:#fff;margin:10px auto;box-shadow:0 2px 10px rgba(0,0,0,.4)}}</style></head><body>
      ${pages.map((pg) => `<div class="page">${pg.map((it, i) => { const c = i % cols, r = Math.floor(i / cols);
        return `<div class="slot" style="left:${(mx + c * (CARD_W + gap)).toFixed(2)}mm;top:${(my + r * (H + gap)).toFixed(2)}mm">${cardFaceHTML(tpl, it, 1)}</div>`; }).join('')}</div>`).join('')}
      </body></html>`);
    w.document.close();
    // 시안 사진과 글꼴(영문 서명)이 다 준비되면 인쇄
    const d = w.document;
    const imgs = [...d.images].map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
    if (tpl.bg_url) imgs.push(new Promise((r) => { const im = new w.Image(); im.onload = im.onerror = r; im.src = tpl.bg_url; }));
    Promise.race([Promise.all(imgs).then(() => d.fonts.load('700 20px "Dancing Script"')).catch(() => {}).then(() => d.fonts.ready), new Promise((r) => setTimeout(r, 4000))])
      .then(() => setTimeout(() => w.print(), 400));
  }

  /* ---------- 7. 스낵 관리 ---------- */
  PAGES.snacks = async (el) => {
    el.innerHTML = head('🍿 스낵 관리', '세트·팝콘·음료 메뉴를 등록해요. 세부 메뉴(맛·종류)를 적으면 학생이 담을 때 고르게 돼요.', '<button class="btn gold" data-a="add">＋ 상품 등록</button>') +
      ['set', 'popcorn', 'drink'].map((cat) => {
        const list = D.snacks.filter((s) => s.category === cat);
        return `<div class="card"><h2>${CAT[cat]} <span class="muted small">${list.length}개</span></h2>${list.length ? `<div class="items">${list.map((s) => `<div class="item ${s.on_sale ? '' : 'off'}">
          <div class="ph">${s.photo_url ? `<img src="${esc(s.photo_url)}">` : esc(s.emoji)}</div>
          <div class="ib"><div class="in">${esc(s.name)}</div><div><b>${won(s.price)}원</b></div>${(s.options || []).map((g) => `<div class="small muted">${esc(g.name)}: ${g.choices.map((c) => esc(c.name)).join(', ')}</div>`).join('')}<div>${s.on_sale ? '<span class="badge b-ok">판매 중</span>' : '<span class="badge b-off">판매 안 함</span>'}</div>
          <div class="ia"><button class="btn ghost sm" data-a="edit" data-id="${s.id}">수정</button><button class="btn ghost sm" data-a="toggle" data-id="${s.id}">${s.on_sale ? '판매 중지' : '판매'}</button><button class="btn red sm" data-a="del" data-id="${s.id}">삭제</button></div></div></div>`).join('')}</div>` : '<div class="empty-s">상품이 없어요.</div>'}</div>`;
      }).join('');
    el.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const s = D.snacks.find((x) => x.id === b.dataset.id);
      if (b.dataset.a === 'add') snackForm();
      if (b.dataset.a === 'edit') snackForm(s);
      if (b.dataset.a === 'toggle') { await must(sb.from('snacks').update({ on_sale: !s.on_sale }).eq('id', s.id), '바꿨어요.'); await loadBase(); show(); }
      if (b.dataset.a === 'del') { if (await confirmBox('상품 삭제', `‘${esc(s.name)}’을(를) 삭제할까요?`, '삭제')) { await must(sb.from('snacks').delete().eq('id', s.id), '삭제했어요.'); await loadBase(); show(); } }
    };
  };
  function optionsToText(opts) {
    return (Array.isArray(opts) ? opts : []).map((g) => `${g.name}: ${g.choices.map((c) => c.name + (Number(c.add) ? `+${c.add}` : '')).join(', ')}`).join('\n');
  }
  function textToOptions(text) {
    return String(text || '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
      const i = line.indexOf(':');
      const name = i > 0 ? line.slice(0, i).trim() : '선택';
      const choices = (i > 0 ? line.slice(i + 1) : line).split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
        const m = x.match(/^(.*?)\s*\+\s*(\d+)$/);
        return m ? { name: m[1].trim(), add: Number(m[2]) } : { name: x, add: 0 };
      });
      return { name, choices };
    }).filter((g) => g.choices.length);
  }
  // 사진 붙여넣기 공통 기능 (스낵): #pv 미리보기, #pf 파일, #pz 붙여넣기 칸, #purl 주소 칸
  function setupImagePaste(box) {
    const st = { file: null, url: null };
    const showPrev = (src) => { $('#pv', box).innerHTML = `<img src="${esc(src)}">`; };
    const useUrl = (u) => {
      u = String(u || '').trim();
      if (!/^https?:\/\//i.test(u)) return false;
      st.file = null; st.url = u; $('#pf', box).value = ''; showPrev(u); toast('사진 주소를 넣었어요.');
      return true;
    };
    $('#pf', box).onchange = (e) => { const f = e.target.files[0]; if (f) { st.file = null; st.url = null; showPrev(URL.createObjectURL(f)); } };
    box.addEventListener('paste', (e) => {
      if (e.target.closest('textarea, input[type=text], input[type=number]')) return;
      const cd = e.clipboardData; if (!cd) return;
      const item = [...cd.items].find((it) => it.kind === 'file' && it.type.startsWith('image/'));
      if (item) {
        e.preventDefault();
        st.file = item.getAsFile(); st.url = null; $('#pf', box).value = '';
        showPrev(URL.createObjectURL(st.file)); toast('사진을 붙여넣었어요.');
      } else {
        const html = cd.getData('text/html');
        const m = html && html.match(/<img[^>]+src=["']([^"']+)["']/i);
        if ((m && useUrl(m[1])) || useUrl(cd.getData('text/plain'))) e.preventDefault();
        else if (e.target.id === 'pz') { e.preventDefault(); toast('사진을 찾지 못했어요. ‘이미지 복사’로 다시 복사해 주세요.', true); }
      }
      if (e.target.id === 'pz') setTimeout(() => { $('#pz', box).innerHTML = ''; }, 0);
    });
    $('#pz', box).addEventListener('input', () => {
      const img = $('#pz img', box);
      if (img && img.src) {
        if (img.src.startsWith('data:')) fetch(img.src).then((r) => r.blob()).then((b) => { st.file = b; st.url = null; showPrev(img.src); toast('사진을 붙여넣었어요.'); });
        else useUrl(img.src);
      }
      $('#pz', box).innerHTML = '';
    });
    $('#purl', box).addEventListener('change', (e) => { if (!useUrl(e.target.value)) toast('https:// 로 시작하는 사진 주소를 넣어 주세요.', true); });
    // 저장할 때: 새 사진 주소(올린 사진) 또는 undefined(바뀐 것 없음)
    st.resolve = async (folder) => {
      const f = $('#pf', box).files[0] || st.file;
      if (f) return uploadImage(f, folder);
      if (st.url) {
        try {
          const r = await fetch(st.url, { mode: 'cors' });
          const b = await r.blob();
          if (!r.ok || !b.type.startsWith('image/')) throw new Error('not image');
          return await uploadImage(b, folder);
        } catch (er) { return st.url; }
      }
      return undefined;
    };
    return st;
  }
  const pasteFieldsHTML = (hint) => `<input type="file" accept="image/*" id="pf">
    <div class="paste-zone" id="pz" contenteditable="true" spellcheck="false" data-ph="📋 여기를 누르고 붙여넣기 (Ctrl+V · 길게 눌러 ‘붙여넣기’)"></div>
    <input type="url" id="purl" placeholder="또는 이미지 주소(https://…jpg) 붙여넣기" style="margin-top:6px">
    <div class="hint">인터넷에서 사진을 <b>마우스 오른쪽 › 이미지 복사</b>(휴대기기는 길게 눌러 ‘복사’)한 뒤 위 칸에 붙여넣으세요. ${hint}</div>`;

  function snackForm(s = {}) {
    const box = openModal(`<h3>${s.id ? '상품 수정' : '상품 등록'}</h3><form id="snf">
      <div class="field"><label>상품 사진</label><div class="img-pick"><div class="img-prev" id="pv">${s.photo_url ? `<img src="${esc(s.photo_url)}">` : esc(s.emoji || '🍿')}</div>
        <div style="flex:1;min-width:0">${pasteFieldsHTML('사진이 없으면 아래 그림(이모지)으로 보여요.')}${s.photo_url ? '<label class="check small"><input type="checkbox" id="pdel"> 사진 지우기</label>' : ''}</div></div></div>
      <div class="field"><label>그림</label><input type="hidden" name="emoji" value="${esc(s.emoji || '🍿')}"><div class="emoji-pick">${SNACK_EMOJI.map((e) => `<button type="button" data-emo="${e}" class="${e === (s.emoji || '🍿') ? 'on' : ''}">${e}</button>`).join('')}</div></div>
      <div class="field"><label>상품명</label><input type="text" name="name" value="${esc(s.name || '')}" required maxlength="30"></div>
      <div class="two"><div class="field"><label>카테고리</label><select name="category">${Object.entries(CAT).map(([k, v]) => `<option value="${k}" ${s.category === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label>가격</label><input type="number" name="price" min="0" step="100" value="${s.price ?? 3000}" required></div></div>
      <div class="field"><label>세부 메뉴 (맛·종류)</label><textarea name="options" placeholder="맛: 오리지널, 달콤" style="min-height:80px">${esc(optionsToText(s.options))}</textarea>
        <div class="hint">한 줄에 하나씩 <b>고를 것: 선택지, 선택지</b> 로 써 주세요. 비워 두면 바로 담겨요.<br>예) 맛: 오리지널, 달콤 / 음료: 콜라, 사이다, 오렌지 주스+500 (추가 금액은 +숫자)</div></div>
      <div class="two"><label class="check"><input type="checkbox" name="on_sale" ${s.on_sale !== false ? 'checked' : ''}> 판매 중</label>
      <div class="field"><label>보이는 순서</label><input type="number" name="sort" value="${s.sort ?? 0}"></div></div>
      <div class="mfoot"><button type="button" class="btn ghost" data-x>취소</button><button class="btn gold" type="submit" id="ssave">저장</button></div></form>`);
    bindEmoji(box, '[name=emoji]');
    $('[data-x]', box).onclick = closeModal;
    const img = setupImagePaste(box);
    $('#snf', box).onsubmit = async (e) => {
      e.preventDefault();
      $('#ssave').disabled = true;
      const f = new FormData(e.target);
      const row = { name: f.get('name').trim(), category: f.get('category'), price: Number(f.get('price')) || 0, emoji: f.get('emoji'), on_sale: !!f.get('on_sale'), sort: Number(f.get('sort')) || 0, options: textToOptions(f.get('options')) };
      try {
        const newUrl = await img.resolve('snacks');
        if (newUrl !== undefined) row.photo_url = newUrl;
        else if ($('#pdel', box) && $('#pdel', box).checked) row.photo_url = null;
        if (s.id) await must(sb.from('snacks').update(row).eq('id', s.id), '저장했어요.');
        else await must(sb.from('snacks').insert(row), '상품을 등록했어요.');
        closeModal(); await loadBase(); show();
      } catch (er) { $('#ssave').disabled = false; toast(errMsg(er), true); }
    };
  }

  /* ---------- 8. 예매 및 결제 내역 ---------- */
  const H = { tab: 'movie', range: '7', student: '' };
  // 스낵 주문 현황: 반·이름·주문번호·주문 내역과 메뉴별 개수
  const OR = { date: '', cls: 'all' };
  PAGES.orders = async (el) => {
    if (!OR.date) OR.date = todayKST();
    let q = sb.from('snack_orders').select('*').eq('status', 'paid').order('created_at').limit(1000);
    if (OR.date !== 'all') q = q.gte('created_at', kstToISO(OR.date, '00:00')).lt('created_at', kstToISO(addDays(OR.date, 1), '00:00'));
    const all = (await q).data || [];
    const stu = (id) => D.students.find((x) => x.id === id) || {};
    const clsOf = (o) => stu(o.student_id).class_id || '';
    const clsRank = (cid) => { const i = D.classes.findIndex((c) => c.id === cid); return i < 0 ? 99 : i; };
    const pnum = (o) => Number(String(o.pickup_no || '').replace(/^\D-?/, '')) || 0;
    const isPractice = (o) => /^연습/.test(String(o.student_name || '').trim());   // 연습 학생 주문은 빼요
    const rows = all.filter((o) => !isPractice(o) && (OR.cls === 'all' || clsOf(o) === OR.cls))
      .sort((a, b) => clsRank(clsOf(a)) - clsRank(clsOf(b)) || a.created_at.slice(0, 10).localeCompare(b.created_at.slice(0, 10)) || pnum(a) - pnum(b));
    // 메뉴별 개수: 옵션을 고른 메뉴는 고른 맛·음료로, 옵션이 없는 메뉴는 이름으로 세요
    const cnt = new Map();
    const add = (k, n) => cnt.set(k, (cnt.get(k) || 0) + n);
    rows.forEach((o) => o.items.forEach((it) => {
      const base = String(it.name).replace(/\s*\(.*\)\s*$/, '');
      if (Array.isArray(it.opts) && it.opts.length) {
        it.opts.forEach((v) => add(/오리지널|달콤|카라멜|버터|치즈|어니언/.test(v) ? `${v} 팝콘` : v, it.qty));
      } else add(base, it.qty);
    }));
    const icon = (k) => (/팝콘/.test(k) ? '🍿' : /사과|복숭아|오렌지|포도|주스|에이드/.test(k) ? '🧃' : /콜라|사이다|음료|탄산/.test(k) ? '🥤' : '🍽️');
    const sumHTML = [...cnt.entries()].sort((a, b) => (/팝콘/.test(b[0]) - /팝콘/.test(a[0])) || b[1] - a[1])
      .map(([k, n]) => `<div class="sum-chip"><span>${icon(k)} ${esc(k)}</span><b>${n}</b></div>`).join('');
    const detail = (it) => {
      const base = String(it.name).replace(/\s*\(.*\)\s*$/, '');
      const opt = Array.isArray(it.opts) && it.opts.length ? it.opts.join(' · ') : '';
      return `<div class="od-line"><b>${esc(base)}</b>${opt ? ` <span class="od-opt">${esc(opt)}</span>` : ''} <span class="muted">× ${it.qty}</span></div>`;
    };
    const clsName = (cid) => (cid ? clsLabel(className(cid)) : '-');
    el.innerHTML = head('🍿 스낵 주문 현황', '학생이 고른 스낵을 반별로 모아 보여 줘요. 새 주문이 들어오면 바로 바뀌어요.',
      `<button class="btn ghost" data-a="print">🖨️ 인쇄</button>`) +
      `<div class="card"><div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <input type="date" id="odDate" value="${OR.date === 'all' ? '' : OR.date}" style="width:auto">
        <button class="btn ${OR.date === todayKST() ? 'gold' : 'ghost'} sm" data-d="today">오늘</button>
        <button class="btn ${OR.date === 'all' ? 'gold' : 'ghost'} sm" data-d="all">전체 기간</button>
        <span style="width:12px"></span>
        ${[['all', '전체 반'], ...D.classes.map((c) => [c.id, clsLabel(c.name)])].map(([k, v]) => `<button class="btn ${OR.cls === k ? 'gold' : 'ghost'} sm" data-c="${k}">${esc(v)}</button>`).join('')}
      </div>
      <h2 style="margin:6px 0 10px">메뉴별 개수 <span class="small muted">(주문 ${rows.length}건)</span></h2>
      <div class="sum-wrap">${sumHTML || '<span class="muted">주문이 없어요.</span>'}</div></div>
      <div class="card"><div class="tw">${rows.length ? `<table class="t od-t"><tr><th>주문번호</th><th>반</th><th>이름</th><th>주문 내역</th><th>금액</th><th>결제 시각</th></tr>
        ${rows.map((o) => `<tr><td><span class="od-no">${esc(o.pickup_no || '-')}</span></td><td>${esc(clsName(clsOf(o)))}</td><td><b>${esc(o.student_name)}</b></td>
          <td>${o.items.map(detail).join('')}</td><td>${won(o.total)}원</td><td class="small">${fmtFull(o.created_at)}</td></tr>`).join('')}</table>` : '<div class="empty-s">주문이 없어요.</div>'}</div></div>`;
    $('#odDate').onchange = (e) => { if (e.target.value) { OR.date = e.target.value; show(); } };
    el.onclick = (e) => {
      const d = e.target.closest('[data-d]'); if (d) { OR.date = d.dataset.d === 'all' ? 'all' : todayKST(); return show(); }
      const c = e.target.closest('[data-c]'); if (c) { OR.cls = c.dataset.c; return show(); }
      if (e.target.closest('[data-a="print"]')) {
        const w = window.open('', '_blank'); if (!w) return toast('팝업이 막혀 있어요. 팝업을 허용해 주세요.', true);
        const title = `스낵 주문 현황 · ${OR.date === 'all' ? '전체 기간' : OR.date}${OR.cls === 'all' ? '' : ' · ' + clsName(OR.cls)}`;
        w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
          <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
          <style>@page{size:A4;margin:12mm} body{font-family:Pretendard,sans-serif;font-size:13px;color:#111} h1{font-size:20px;margin:0 0 10px}
          .sum-wrap{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.sum-chip{border:1px solid #999;border-radius:8px;padding:4px 10px;display:flex;gap:10px}
          table{width:100%;border-collapse:collapse} th,td{border:1px solid #999;padding:5px 7px;text-align:left;vertical-align:top} th{background:#eee}
          .od-no{font-size:18px;font-weight:900} .od-opt{color:#c00;font-weight:700} .muted{color:#666} .small{font-size:11px}</style></head><body>
          <h1>${esc(title)}</h1><div class="sum-wrap">${sumHTML}</div>${el.querySelector('.od-t') ? el.querySelector('.od-t').outerHTML : '<p>주문이 없어요.</p>'}</body></html>`);
        w.document.close(); setTimeout(() => w.print(), 600);
      }
    };
  };
  refreshers.orders = () => { if (PAGE === 'orders') show(); };

  PAGES.history = async (el) => {
    const since = H.range === 'all' ? '2000-01-01T00:00:00Z' : kstToISO(addDays(todayKST(), -(Number(H.range) - 1)), '00:00');
    let rows;
    if (H.tab === 'movie') {
      let q = sb.from('bookings').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(500);
      if (H.student) q = q.eq('student_id', H.student);
      rows = (await q).data || [];
    } else {
      let q = sb.from('snack_orders').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(500);
      if (H.student) q = q.eq('student_id', H.student);
      rows = (await q).data || [];
    }
    const paid = rows.filter((r) => r.status === 'paid');
    const sum = paid.reduce((a, r) => a + r.total, 0);
    el.innerHTML = head('🧾 예매 및 결제 내역', '학생별 영화 예매와 스낵 구매 기록이에요. 행을 누르면 티켓·영수증을 볼 수 있어요.') + `
      <div class="tabs-s"><button data-t="movie" class="${H.tab === 'movie' ? 'on' : ''}">🎬 영화 예매</button><button data-t="snack" class="${H.tab === 'snack' ? 'on' : ''}">🍿 스낵 구매</button></div>
      <div class="card"><div class="row" style="margin-bottom:12px">
        <select id="hr" style="width:auto">${[['1', '오늘'], ['7', '최근 7일'], ['30', '최근 30일'], ['all', '전체']].map(([k, v]) => `<option value="${k}" ${H.range === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <select id="hs" style="width:auto"><option value="">모든 학생</option>${D.students.map((s) => `<option value="${s.id}" ${H.student === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
        <span style="margin-left:auto"><b>${paid.length}건</b> · 합계 <b>${won(sum)}원</b></span></div>
      <div class="tw">${rows.length ? (H.tab === 'movie' ? `<table class="t"><tr><th>예매번호</th><th>결제 일시</th><th>학생</th><th>영화</th><th>상영</th><th>인원</th><th>좌석</th><th>금액</th><th>영수증</th><th>상태</th><th></th></tr>${rows.map((b) => `<tr data-view="${b.id}" style="cursor:pointer">
          <td>${esc(b.booking_no)}</td><td>${fmtFull(b.created_at)}</td><td><b>${esc(b.student_name)}</b></td><td>${esc(b.movie_title)}</td><td>${esc(b.screen_name)} ${fmt(b.starts_at)}</td><td>${E.peopleText(b)}</td><td>${esc(b.seats.join(', '))}</td><td>${won(b.total)}원</td>
          <td>${b.receipt_choice === 'yes' ? '<span class="badge b-blue">발급</span>' : b.receipt_choice === 'no' ? '<span class="badge b-off">미발급</span>' : '-'}</td>
          <td>${b.status === 'paid' ? '<span class="badge b-ok">결제 완료</span>' : '<span class="badge b-off">취소</span>'}</td>
          <td>${b.status === 'paid' ? `<button class="btn red sm" data-cancel="${b.id}">취소</button>` : ''}</td></tr>`).join('')}</table>`
        : `<table class="t"><tr><th>주문번호</th><th>거래번호</th><th>결제 일시</th><th>학생</th><th>상품</th><th>금액</th><th>영수증</th></tr>${rows.map((o) => `<tr data-view="${o.id}" style="cursor:pointer">
          <td>${o.pickup_no ? `<b style="color:var(--red);font-size:17px">${esc(o.pickup_no)}</b>` : '-'}</td><td>${esc(o.order_no)}</td><td>${fmtFull(o.created_at)}</td><td><b>${esc(o.student_name)}</b></td><td>${o.items.map((i) => `${esc(i.name)}×${i.qty}`).join(', ')}</td><td>${won(o.total)}원</td>
          <td>${o.receipt_choice === 'yes' ? '<span class="badge b-blue">발급</span>' : o.receipt_choice === 'no' ? '<span class="badge b-off">미발급</span>' : '-'}</td></tr>`).join('')}</table>`)
        : '<div class="empty-s">기록이 없어요.</div>'}</div></div>`;
    $('#hr').onchange = (e) => { H.range = e.target.value; show(); };
    $('#hs').onchange = (e) => { H.student = e.target.value; show(); };
    el.onclick = (e) => {
      const t = e.target.closest('[data-t]'); if (t) { H.tab = t.dataset.t; return show(); }
      const c = e.target.closest('[data-cancel]'); if (c) { e.stopPropagation(); return cancelBooking(c.dataset.cancel, show); }
      const v = e.target.closest('[data-view]'); if (!v) return;
      const r = rows.find((x) => x.id === v.dataset.view);
      const html = H.tab === 'movie' ? E.ticketHTML(r, D.settings) + E.receiptHTML(E.bookingReceipt(r), D.settings) : E.receiptHTML(E.snackReceipt(r), D.settings);
      const box = openModal(`<h3>${H.tab === 'movie' ? '티켓 · 영수증 보기' : '영수증 보기'}</h3><div class="preview-papers">${html}</div><div class="mfoot"><button class="btn ghost" data-x>닫기</button></div>`, true);
      $('[data-x]', box).onclick = closeModal;
    };
  };

  /* ---------- 9. 영수증 발급 내역 ---------- */
  const KIND = { ticket: '영화 티켓', movie_receipt: '영화 결제 영수증', snack_receipt: '스낵 결제 영수증' };
  function receiptTable(list, actions = true, pick = null) {
    if (!list.length) return '<div class="empty-s">발급 기록이 없어요.</div>';
    const ck = pick ? `<th style="width:34px"><input type="checkbox" id="rAll" ${list.every((r) => pick.has(r.id)) ? 'checked' : ''}></th>` : '';
    return `<div class="tw"><table class="t"><tr>${ck}<th>발급 일시</th><th>학생</th><th>종류</th><th>파일 이름</th><th>드라이브 저장</th>${actions ? '<th></th>' : ''}</tr>${list.map((r) => `<tr>
      ${pick ? `<td><input type="checkbox" data-pick="${r.id}" ${pick.has(r.id) ? 'checked' : ''}></td>` : ''}
      <td>${fmtFull(r.created_at)}</td><td><b>${esc(r.student_name)}</b></td><td>${KIND[r.kind]}</td><td class="small">${esc(r.file_name)}</td>
      <td>${r.status === 'uploaded' ? `<span class="badge b-ok">저장 완료</span> ${r.drive_url ? `<a href="${esc(r.drive_url)}" target="_blank" class="small">열기</a>` : ''}` : r.status === 'failed' ? `<span class="badge b-bad">실패</span><div class="small muted">${esc(r.error || '')}</div>` : '<span class="badge b-wait">저장 중</span>'}</td>
      ${actions ? `<td>${r.status !== 'uploaded' ? `<button class="btn ghost sm" data-retry="${r.id}">🔄 다시 올리기</button>` : ''}</td>` : ''}</tr>`).join('')}</table></div>`;
  }
  const RP = { range: '1', student: '', kinds: { ticket: true, movie_receipt: true, snack_receipt: true }, pick: null, key: '' };
  PAGES.receipts = async (el) => {
    const since = RP.range === 'all' ? '2000-01-01T00:00:00Z' : kstToISO(addDays(todayKST(), -(Number(RP.range) - 1)), '00:00');
    let q = sb.from('receipts').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(500);
    const { data } = await q;
    const all = data || [];
    const list = all.filter((r) => RP.kinds[r.kind] && (!RP.student || r.student_name === RP.student));
    const key = [RP.range, RP.student, Object.values(RP.kinds).join()].join('|');
    if (!RP.pick || RP.key !== key) { RP.pick = new Set(list.map((r) => r.id)); RP.key = key; }
    const n = list.filter((r) => RP.pick.has(r.id)).length;
    const fail = all.filter((r) => r.status === 'failed').length;
    const names = [...new Set(all.map((r) => r.student_name))].sort();
    el.innerHTML = head('📄 영수증 발급 내역', '학생이 ‘발급하기’를 고른 티켓·영수증이에요. 골라서 A4 용지에 실제 영수증 크기(폭 80mm)로 모아 인쇄할 수 있어요.',
      `${fail ? `<button class="btn ghost" data-a="retryAll">실패한 ${fail}건 다시 올리기</button>` : ''}<button class="btn gold" data-a="print" ${n ? '' : 'disabled'}>🖨️ 선택한 ${n}장 A4로 인쇄</button>`) +
      `<div class="card"><div class="row" style="margin-bottom:12px;flex-wrap:wrap;gap:10px">
        <select id="rr" style="width:auto">${[['1', '오늘'], ['7', '최근 7일'], ['30', '최근 30일'], ['all', '전체']].map(([k, v]) => `<option value="${k}" ${RP.range === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <select id="rs" style="width:auto"><option value="">모든 학생</option>${names.map((v) => `<option ${RP.student === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
        ${Object.entries(KIND).map(([k, v]) => `<label class="check small"><input type="checkbox" data-kind="${k}" ${RP.kinds[k] ? 'checked' : ''}> ${v}</label>`).join('')}
        <span class="muted small" style="margin-left:auto">${list.length}장 중 ${n}장 선택</span></div>
      ${receiptTable(list, true, RP.pick)}</div>`;
    $('#rr').onchange = (e) => { RP.range = e.target.value; show(); };
    $('#rs').onchange = (e) => { RP.student = e.target.value; show(); };
    el.onchange = (e) => {
      const k = e.target.closest('[data-kind]'); if (k) { RP.kinds[k.dataset.kind] = k.checked; return show(); }
      const p = e.target.closest('[data-pick]'); if (p) { p.checked ? RP.pick.add(p.dataset.pick) : RP.pick.delete(p.dataset.pick); return show(); }
      if (e.target.id === 'rAll') { list.forEach((r) => (e.target.checked ? RP.pick.add(r.id) : RP.pick.delete(r.id))); show(); }
    };
    el.onclick = async (e) => {
      if (e.target.closest('[data-a="print"]')) return printReceipts(list.filter((r) => RP.pick.has(r.id)));
      const r = e.target.closest('[data-retry]');
      const allBtn = e.target.closest('[data-a="retryAll"]');
      const ids = r ? [r.dataset.retry] : allBtn ? all.filter((x) => x.status === 'failed').map((x) => x.id) : [];
      if (!ids.length) return;
      toast('다시 올리는 중…');
      for (const id of ids) await sb.rpc('teacher_retry_receipt', { p_id: id });
      for (let i = 0; i < ids.length; i += 5) {
        await fetch(`${SUPABASE_URL}/functions/v1/issue-receipts`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }, body: JSON.stringify({ receipt_ids: ids.slice(i, i + 5) }) }).catch(() => {});
      }
      show();
    };
  };

  // 실제 감열지 영수증 크기(폭 80mm)로 A4에 빈틈없이 모아 인쇄
  async function printReceipts(items) {
    if (!items.length) return;
    const w = window.open('', '_blank');
    if (!w) return toast('팝업이 막혀 있어요. 팝업을 허용해 주세요.', true);
    w.document.write('<p style="font-family:sans-serif;padding:20px">영수증을 준비하고 있어요…</p>'); w.document.close();
    const bIds = [...new Set(items.map((r) => r.booking_id).filter(Boolean))];
    const oIds = [...new Set(items.map((r) => r.order_id).filter(Boolean))];
    const [bk, od] = await Promise.all([
      bIds.length ? sb.from('bookings').select('*').in('id', bIds) : { data: [] },
      oIds.length ? sb.from('snack_orders').select('*').in('id', oIds) : { data: [] },
    ]);
    const B = Object.fromEntries((bk.data || []).map((x) => [x.id, x]));
    const O = Object.fromEntries((od.data || []).map((x) => [x.id, x]));
    const order = { ticket: 0, movie_receipt: 1, snack_receipt: 2 };
    const sorted = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at) || order[a.kind] - order[b.kind]);
    const papers = sorted.map((r) => {
      if (r.kind === 'ticket' && B[r.booking_id]) return E.ticketHTML(B[r.booking_id], D.settings);
      if (r.kind === 'movie_receipt' && B[r.booking_id]) return E.receiptHTML(E.bookingReceipt(B[r.booking_id]), D.settings);
      if (r.kind === 'snack_receipt' && O[r.order_id]) return E.receiptHTML(E.snackReceipt(O[r.order_id]), D.settings);
      return '';
    }).filter(Boolean);
    const paperCss = await fetch(new URL('../assets/paper.css?v=13', location.href)).then((r) => r.text()).catch(() => '');
    w.document.open();
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>EROOM CINEMA 영수증 인쇄</title>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
      <style>${paperCss}</style>
      <style>@page{size:A4 portrait;margin:0} html,body{margin:0;padding:0} body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      #src{position:absolute;left:-9999px;top:0}
      .page{width:210mm;height:297mm;position:relative;page-break-after:always;overflow:hidden}
      .page:last-child{page-break-after:auto}
      .slot{position:absolute;width:80mm}
      .paper{width:340px;max-width:none;box-sizing:border-box;zoom:${(80 / 25.4 * 96 / 340).toFixed(4)};box-shadow:none;border-radius:0;outline:0.5px dashed #aaa;margin:0}
      .paper::before,.paper::after{display:none}
      @media screen{body{background:#888}.page{background:#fff;margin:10px auto;box-shadow:0 2px 10px rgba(0,0,0,.4)}}</style></head><body>
      <div id="src">${papers.map((h) => `<div class="slot">${h}</div>`).join('')}</div>
      </body></html>`);
    w.document.close();
    // 글꼴이 준비되면 실제 높이를 재서 2열로 빈틈없이 배치
    const d = w.document;
    await Promise.race([d.fonts.ready, new Promise((r) => setTimeout(r, 3000))]);
    await new Promise((r) => setTimeout(r, 200));
    const MM = 96 / 25.4, PH = 297, M = 6, GAP = 3, COLW = 80, COLS = 2;
    const x0 = (210 - COLS * COLW - (COLS - 1) * GAP) / 2;
    const slots = [...d.querySelectorAll('#src .slot')];
    const hs = slots.map((sl) => sl.getBoundingClientRect().height / MM);
    let cur = null;
    const newPage = () => { cur = { el: d.createElement('div'), y: Array(COLS).fill(M) }; cur.el.className = 'page'; d.body.appendChild(cur.el); };
    newPage();
    slots.forEach((sl, k) => {
      let c = cur.y.indexOf(Math.min(...cur.y));
      if (cur.y[c] + hs[k] > PH - M) { newPage(); c = 0; }
      sl.style.left = `${x0 + c * (COLW + GAP)}mm`; sl.style.top = `${cur.y[c]}mm`;
      cur.el.appendChild(sl); cur.y[c] += hs[k] + GAP;
    });
    d.getElementById('src').remove();
    setTimeout(() => w.print(), 300);
  }

  /* ---------- 10. 구글 드라이브 설정 ---------- */
  function appsScript(secret) {
    return `// EROOM CINEMA 영수증 자동 저장 (Google Apps Script)
// 이 코드를 그대로 붙여넣으세요. 아래 비밀 키는 바꾸지 마세요.
const SECRET = '${secret}';
const FOLDER_NAME = 'EROOM CINEMA 영수증';

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.secret !== SECRET) return out_({ ok: false, error: '비밀 키가 맞지 않아요.' });
    const root = folder_(DriveApp.getRootFolder(), FOLDER_NAME);
    const target = body.subfolder ? folder_(root, String(body.subfolder)) : root;
    const blob = Utilities.newBlob(body.html, 'text/html', 'receipt.html')
      .getAs('application/pdf')
      .setName(String(body.fileName || 'receipt.pdf'));
    const file = target.createFile(blob);
    return out_({ ok: true, id: file.getId(), url: file.getUrl() });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return out_({ ok: true, message: 'EROOM CINEMA 영수증 저장소가 켜져 있어요.' });
}

// 처음 한 번 실행해서 구글 드라이브 권한을 허용해 주세요.
function 권한승인() {
  const f = folder_(DriveApp.getRootFolder(), FOLDER_NAME);
  Logger.log('준비 완료: ' + f.getUrl());
}

function folder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;
  }
  PAGES.drive = async (el) => {
    const { data: st } = await sb.rpc('teacher_drive_status');
    const status = `<div class="card"><h2>☁️ 연동 상태</h2>
      ${st && st.configured ? '<span class="badge b-ok" style="font-size:15px">연결됨</span>' : '<span class="badge b-bad" style="font-size:15px">아직 연결 안 됨</span>'}
      ${st && st.last_ok ? `<p class="small">마지막 저장 성공: ${esc(st.last_ok)}</p>` : ''}
      ${st && st.last_error ? `<p class="small" style="color:var(--bad)">마지막 오류: ${esc(st.last_error)}</p>` : ''}
      <p class="small muted">PDF는 연결한 구글 계정의 내 드라이브 › <b>EROOM CINEMA 영수증</b> › 날짜별 폴더에 저장돼요.</p></div>`;
    if (!ME.is_admin) { el.innerHTML = head('☁️ 구글 드라이브 설정') + status + '<div class="card">🔒 설정 변경은 관리자 교사만 할 수 있어요.</div>'; return; }
    const { data: cfg } = await sb.rpc('admin_drive_config');
    el.innerHTML = head('☁️ 구글 드라이브 설정', '처음 한 번만 설정하면 돼요. 약 5분 걸려요.') + status + `
      <div class="card"><h2>1️⃣ 구글 Apps Script 만들기</h2><ol class="steps">
        <li>영수증을 모을 구글 계정으로 로그인한 뒤 <a href="https://script.google.com/home/projects/create" target="_blank">script.google.com 새 프로젝트</a>를 열어요.</li>
        <li>왼쪽 위 제목을 <span class="kbd">EROOM CINEMA 영수증</span>으로 바꿔요.</li>
        <li>원래 있던 코드를 모두 지우고 아래 코드를 붙여넣은 뒤 💾 저장을 눌러요.</li></ol>
        <div class="row" style="margin:8px 0"><button class="btn gold" data-a="copy">📋 코드 복사하기</button><span class="small muted">코드 안의 비밀 키는 이 영화관 전용이에요. 다른 사람에게 보내지 마세요.</span></div>
        <pre class="code" id="code">${esc(appsScript(cfg.secret))}</pre></div>
      <div class="card"><h2>2️⃣ 권한 허용하기</h2><ol class="steps">
        <li>위쪽 함수 선택 칸에서 <span class="kbd">권한승인</span>을 고르고 <span class="kbd">▶ 실행</span>을 눌러요.</li>
        <li>‘권한 검토’ → 내 계정 선택 → (경고가 나오면) ‘고급’ → ‘EROOM CINEMA 영수증(으)로 이동’ → ‘허용’을 눌러요.</li></ol></div>
      <div class="card"><h2>3️⃣ 웹 앱으로 배포하기</h2><ol class="steps">
        <li>오른쪽 위 <span class="kbd">배포</span> → <span class="kbd">새 배포</span>를 눌러요.</li>
        <li>톱니바퀴(유형 선택)에서 <span class="kbd">웹 앱</span>을 골라요.</li>
        <li>‘다음 사용자 인증 정보로 실행’은 <span class="kbd">나</span>, ‘액세스 권한이 있는 사용자’는 <span class="kbd">모든 사용자</span>로 정하고 <span class="kbd">배포</span>를 눌러요.</li>
        <li>나오는 <b>웹 앱 URL</b>(https://script.google.com/macros/s/…/exec)을 복사해서 아래 칸에 붙여넣어요.</li></ol>
        <p class="small muted">‘모든 사용자’로 열어도 비밀 키가 맞아야만 저장되니 안전해요. 코드를 고친 뒤에는 ‘배포 관리’에서 새 버전으로 다시 배포해야 반영돼요.</p></div>
      <div class="card"><h2>4️⃣ 주소 저장하고 테스트하기</h2>
        <div class="field"><label>웹 앱 URL</label><input type="url" id="du" value="${esc(cfg.url || '')}" placeholder="https://script.google.com/macros/s/.../exec"></div>
        <div class="row"><button class="btn gold" data-a="save">저장</button><button class="btn" data-a="test">🧪 연결 테스트 (테스트 PDF 저장)</button><span id="dr" class="small"></span></div></div>`;
    el.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'copy') {
        const text = appsScript(cfg.secret);
        try { await navigator.clipboard.writeText(text); toast('코드를 복사했어요.'); }
        catch (er) { const r = document.createRange(); r.selectNodeContents($('#code')); getSelection().removeAllRanges(); getSelection().addRange(r); toast('코드를 선택했어요. 복사(Ctrl+C)해 주세요.'); }
      }
      if (b.dataset.a === 'save') {
        const r = await must(sb.rpc('admin_set_drive_url', { p_url: $('#du').value.trim() }));
        if (!r.ok) return toast('주소는 https://script.google.com/ 으로 시작해야 해요.', true);
        toast('저장했어요. 이제 연결 테스트를 눌러 보세요.'); cfg.url = $('#du').value.trim();
      }
      if (b.dataset.a === 'test') {
        $('#dr').textContent = '테스트 중…';
        const { data: s } = await sb.auth.getSession();
        try {
          const res = await fetch(`${SUPABASE_URL}/functions/v1/issue-receipts`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${s.session.access_token}` }, body: JSON.stringify({ action: 'test' }) });
          const r = await res.json();
          $('#dr').innerHTML = r.ok ? `✅ 성공! <a href="${esc(r.url)}" target="_blank">테스트 PDF 열기</a>` : `❌ 실패: ${esc(r.error || '')}`;
        } catch (er) { $('#dr').textContent = '❌ 연결하지 못했어요.'; }
      }
    };
  };

  /* ---------- 11. 계정 관리 ---------- */
  PAGES.accounts = async (el) => {
    const s = D.settings;
    el.innerHTML = head('👥 계정 관리', '교사 계정과 영화관 기본 설정이에요.') + `
      <div class="card"><h2>🙋 내 계정</h2><div class="two">
        <div class="field"><label>화면에 보일 이름</label><div class="row"><input type="text" id="mn" value="${esc(ME.display_name)}" style="flex:1"><button class="btn sm" data-a="myName">저장</button></div></div>
        <div class="field"><label>새 비밀번호 (6자 이상)</label><div class="row"><input type="password" id="mp" autocomplete="new-password" style="flex:1"><button class="btn sm" data-a="myPw">바꾸기</button></div></div></div>
        <p class="small muted">아이디: <b>${esc(ME.username)}</b></p></div>
      <div class="card"><h2>🎬 영화관 기본 설정 ${ME.is_admin ? '' : '<span class="small muted">(관리자만 바꿀 수 있어요)</span>'}</h2>
        <div class="two"><div class="field"><label>영화관 이름</label><input type="text" id="s_cinema_name" value="${esc(s.cinema_name || 'EROOM CINEMA')}"></div>
        <div class="field"><label>영수증 주소</label><input type="text" id="s_address" value="${esc(s.address || '')}"></div>
        <div class="field"><label>티켓 안내 문구</label><input type="text" id="s_ticket_message" value="${esc(s.ticket_message || '')}"></div>
        <div class="field"><label>영수증 안내 문구</label><input type="text" id="s_receipt_message" value="${esc(s.receipt_message || '')}"></div>
        <div class="field"><label>좌석 임시 점유 시간(분)</label><input type="number" id="s_hold_minutes" min="1" max="30" value="${esc(s.hold_minutes ?? 5)}"><span class="hint">좌석을 고른 뒤 이 시간 안에 결제하지 않으면 자리가 풀려요.</span></div>
        <div class="field"><label>자동으로 처음 화면 (초)</label><input type="number" id="s_idle_seconds" min="30" max="600" value="${esc(s.idle_seconds ?? 90)}"><span class="hint">이 시간 동안 아무것도 누르지 않으면 ‘계속할까요?’를 묻고 처음으로 돌아가요.</span></div>
        <div class="field"><label>한 번에 고를 수 있는 좌석 수</label><input type="number" id="s_max_seats" min="1" max="10" value="${esc(s.max_seats ?? 4)}"></div></div>
        ${ME.is_admin ? '<button class="btn gold" data-a="saveSet">설정 저장</button>' : ''}</div>`;
    el.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a, id = b.dataset.id;
      if (a === 'myName') { const r = await callAdmin({ action: 'update_self', display_name: $('#mn').value.trim() }); if (r.ok) { toast('저장했어요.'); await loadBase(); startApp(); } else toast(r.error, true); }
      if (a === 'myPw') {
        const p = $('#mp').value; if (p.length < 6) return toast('6자 이상으로 써 주세요.', true);
        const { error } = await sb.auth.updateUser({ password: p });
        if (error) toast(errMsg(error), true); else { toast('비밀번호를 바꿨어요.'); $('#mp').value = ''; }
      }
      if (a === 'addT') {
        const box = openModal(`<h3>선생님 추가</h3><div class="two"><div class="field"><label>아이디</label><input type="text" id="nu" autocapitalize="off" placeholder="teacher4"></div><div class="field"><label>이름</label><input type="text" id="nn"></div></div>
          <div class="field"><label>비밀번호 (6자 이상)</label><input type="password" id="np" autocomplete="new-password"></div><label class="check"><input type="checkbox" id="na"> 관리자 권한</label>
          <div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="ns">추가</button></div>`);
        $('[data-x]', box).onclick = closeModal;
        $('#ns', box).onclick = async () => {
          const r = await callAdmin({ action: 'create_teacher', username: $('#nu').value.trim().toLowerCase(), display_name: $('#nn').value.trim(), password: $('#np').value, is_admin: $('#na').checked });
          if (!r.ok) return toast('추가하지 못했어요: ' + (r.error === 'bad_input' ? '아이디(영문 소문자·숫자 3~20자)와 비밀번호(6자 이상)를 확인해 주세요.' : r.error), true);
          toast('선생님을 추가했어요.'); closeModal(); await loadBase(); show();
        };
      }
      if (a === 'renameT') {
        const t = D.teachers.find((x) => x.id === id);
        const box = openModal(`<h3>이름 바꾸기</h3><div class="field"><input type="text" id="rn" value="${esc(t.display_name)}"></div><div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="rs">저장</button></div>`);
        $('[data-x]', box).onclick = closeModal;
        $('#rs', box).onclick = async () => { const r = await callAdmin({ action: 'update_teacher', teacher_id: id, display_name: $('#rn').value.trim() }); if (!r.ok) return toast(r.error, true); closeModal(); await loadBase(); show(); };
      }
      if (a === 'pwT') {
        const t = D.teachers.find((x) => x.id === id);
        const box = openModal(`<h3>${esc(t.display_name)} 비밀번호 재설정</h3><div class="field"><label>새 비밀번호 (6자 이상)</label><input type="password" id="rp" autocomplete="new-password"></div><div class="mfoot"><button class="btn ghost" data-x>취소</button><button class="btn gold" id="rs">바꾸기</button></div>`);
        $('[data-x]', box).onclick = closeModal;
        $('#rs', box).onclick = async () => { const r = await callAdmin({ action: 'reset_password', teacher_id: id, password: $('#rp').value }); if (!r.ok) return toast('6자 이상으로 써 주세요.', true); toast('바꿨어요. 선생님께 새 비밀번호를 알려 주세요.'); closeModal(); };
      }
      if (a === 'adminT') { const r = await callAdmin({ action: 'set_admin', teacher_id: id, is_admin: b.dataset.v !== 'true' }); if (!r.ok) return toast(r.error, true); await loadBase(); show(); }
      if (a === 'delT') {
        const t = D.teachers.find((x) => x.id === id);
        if (!(await confirmBox('선생님 삭제', `${esc(t.display_name)} 선생님 계정을 삭제할까요?<br>담당 학생은 ‘미지정’으로 바뀌고, 학생 정보는 그대로 남아요.`, '삭제'))) return;
        const r = await callAdmin({ action: 'delete_teacher', teacher_id: id }); if (!r.ok) return toast(r.error, true); toast('삭제했어요.'); await loadBase(); show();
      }
      if (a === 'saveSet') {
        const keys = ['cinema_name', 'address', 'ticket_message', 'receipt_message', 'hold_minutes', 'idle_seconds', 'max_seats'];
        const num = ['hold_minutes', 'idle_seconds', 'max_seats'];
        const rows = keys.map((k) => ({ key: k, value: num.includes(k) ? Number($('#s_' + k).value) || 0 : $('#s_' + k).value.trim() }));
        await must(sb.from('settings').upsert(rows), '설정을 저장했어요. 모든 태블릿에 바로 반영돼요.'); await loadBase();
      }
    };
  };

  boot();
})();
