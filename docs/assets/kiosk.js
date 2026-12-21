/* EROOM CINEMA 학생용 키오스크 */
(() => {
  const { sb, esc, won, parts, uuid, ticketHTML, receiptHTML, bookingReceipt, snackReceipt, loadSettings, RATING, posterHTML, SUPABASE_URL, SUPABASE_KEY } = window.EROOM;
  const $ = (s) => document.querySelector(s);
  const main = $('#main');

  /* ---------------- 상태 ---------------- */
  const C = { movies: [], screens: [], showtimes: [], snacks: [], settings: {}, loaded: false };
  let S = fresh();
  function fresh() {
    return { screen: 'home', flow: null, movie: null, screenSel: null, date: null, showtime: null, token: null,
      seatMap: null, holdExp: null, adults: 0, children: 0, moving: null, member: null, memberCard: '', cat: 'set', cart: [], card: '', booking: null, order: null, receipts: [], upload: null, history: [] };
  }

  const beep = () => {};

  /* ---------------- 알림 ---------------- */
  let toastTimer;
  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
    if (bad) beep('bad');
  }
  function modal(html) { const o = $('#overlay'); o.innerHTML = html; o.classList.remove('hidden'); }
  function closeModal() { const o = $('#overlay'); o.classList.add('hidden'); o.innerHTML = ''; }
  function msgModal(icon, title, text, buttons) {
    modal(`<div class="modal msg-modal"><div class="ic">${icon}</div><h2>${esc(title)}</h2><p>${text}</p>
      <div class="modal-actions">${buttons}</div></div>`);
  }

  /* ---------------- 시계 ---------------- */
  function tickClock() { const p = parts(new Date().toISOString()); $('#clock').textContent = `${Number(p.m)}월 ${Number(p.d)}일 (${p.w}) ${p.time}`; }
  tickClock(); setInterval(tickClock, 15000);

  /* ---------------- 데이터 ---------------- */
  async function loadCatalog() {
    const since = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
    const until = new Date(Date.now() + 15 * 86400 * 1000).toISOString();
    const [mv, sc, st, sn, set] = await Promise.all([
      sb.from('movies').select('*').eq('is_showing', true).order('sort').order('created_at'),
      sb.from('screens').select('*').order('sort').order('name'),
      sb.from('showtimes').select('*').eq('active', true).gte('starts_at', since).lte('starts_at', until).order('starts_at'),
      sb.from('snacks').select('*').eq('on_sale', true).order('sort').order('created_at'),
      loadSettings(),
    ]);
    if (mv.error || sc.error || st.error || sn.error) throw (mv.error || sc.error || st.error || sn.error);
    C.movies = mv.data; C.screens = sc.data; C.showtimes = st.data; C.snacks = sn.data; C.settings = set;
    C.loaded = true;
    if (S.movie && !C.movies.find((m) => m.id === S.movie.id) && ['movies', 'screens', 'times'].includes(S.screen)) {
      toast('현재 예매할 수 없는 영화입니다.', true); S.movie = null; go('movies', false);
      return;
    }
    if (['movies', 'screens', 'times', 'snacks'].includes(S.screen)) render();
  }

  /* ---------------- 화면 이동 ---------------- */
  const MOVIE_STEPS = [['movies', '영화'], ['screens', '상영관'], ['times', '시간'], ['people', '인원'], ['member', '회원 확인'], ['seats', '좌석'], ['pay', '결제']];
  const SNACK_STEPS = [['snacks', '메뉴'], ['confirm', '주문 확인'], ['pay', '결제']];

  function go(screen, push = true) {
    if (push && S.screen !== screen) S.history.push(S.screen);
    S.screen = screen;
    closeModal();
    render();
    lastAct = Date.now();
  }
  async function back() {
    beep();
    if (S.screen === 'home') return;
    const prev = S.history.pop();
    if (S.screen === 'seats') { await releaseAll(); S.moving = null; }
    if (S.screen === 'member') { S.card = ''; }
    if (S.booking && !S.order && prev === 'result') { S.flow = 'movie'; S.snackAsked = false; S.cart = []; S.screen = 'result'; S.history = []; closeModal(); return render(); }
    if (['result', 'done'].includes(S.screen) || !prev) return goHome();
    S.screen = prev;
    closeModal();
    render();
  }
  async function goHome() {
    await releaseAll();
    S = fresh();
    closeModal();
    render();
  }
  async function releaseAll() {
    if (!S.token) return;
    const t = S.token;
    S.token = null; S.seatMap = null; S.holdExp = null;
    try { await sb.rpc('kiosk_release_seats', { p_token: t, p_seat: null }); } catch (e) {}
  }
  function setSteps() {
    const el = $('#steps');
    const list = S.flow === 'movie' ? MOVIE_STEPS : S.flow === 'snack' ? SNACK_STEPS : null;
    if (!list || ['home', 'result', 'done'].includes(S.screen)) { el.innerHTML = ''; return; }
    const idx = list.findIndex(([k]) => k === S.screen);
    el.innerHTML = list.map(([k, label], i) => `<li class="${i < idx ? 'done' : i === idx ? 'now' : ''}">${i < idx ? '✓ ' : ''}${label}</li>`).join('');
  }
  let holdTimer;
  function render() {
    setSteps();
    $('#backBtn').disabled = S.screen === 'home';
    const fn = SCREENS[S.screen] || SCREENS.home;
    main.innerHTML = `<section class="screen ${S.screen}">${fn()}</section>`;
    if (S.screen === 'seats') sizeSeats();
    clearInterval(holdTimer);
    if (['seats', 'pay'].includes(S.screen) && S.flow === 'movie') { tickHold(); holdTimer = setInterval(tickHold, 1000); }
    focusScan();
  }

  const loadingHTML = '<div class="loading">불러오는 중…</div>';

  /* ---------------- 각 화면 ---------------- */
  const SCREENS = {
    home() {
      return `<div class="home-title"><b>EROOM</b> CINEMA</div>
      <div class="menu-grid">
        <button class="menu-card" data-act="flow" data-v="movie"><div class="menu-art art-movie">🎬</div><div class="menu-label">영화 예매</div></button>
        <button class="menu-card" data-act="flow" data-v="snack"><div class="menu-art art-snack">🍿</div><div class="menu-label">스낵 구매</div></button>
      </div>`;
    },

    movies() {
      if (!C.loaded) return loadingHTML;
      return `<h1 class="h1">영화 선택</h1>
      <div class="scroll">${C.movies.length ? `<div class="movie-grid">${C.movies.map((m) => {
        const r = RATING[m.rating] || RATING.ALL;
        return `<button class="movie" data-act="openMovie" data-id="${m.id}">
          <div class="poster">${posterHTML(m)}<span class="rate" style="background:${r.color}">${r.label}</span></div>
          <div class="mt">${esc(m.title)}</div><div class="mp">${won(m.price)}원</div></button>`;
      }).join('')}</div>` : '<div class="empty">상영 중인 영화가 없습니다.</div>'}</div>`;
    },

    screens() {
      const m = S.movie, now = Date.now();
      return `${miniMovie(m)}<h1 class="h1">상영관 선택</h1>
      <div class="scroll"><div class="choice-grid">${C.screens.map((sc) => {
        const n = C.showtimes.filter((s) => s.movie_id === m.id && s.screen_id === sc.id && new Date(s.starts_at).getTime() > now).length;
        return `<button class="choice" data-act="pickScreen" data-id="${sc.id}" ${n ? '' : 'disabled'}>
          <span class="cn">${esc(sc.name)}</span><span class="cs">${n ? `상영 ${n}회` : '상영 없음'}</span></button>`;
      }).join('') || '<div class="empty">상영관이 없습니다.</div>'}</div></div>`;
    },

    times() {
      const m = S.movie, sc = S.screenSel;
      const today = window.EROOM.todayKST();
      const list = C.showtimes.filter((s) => s.movie_id === m.id && s.screen_id === sc.id);
      const dates = [...new Set(list.map((s) => parts(s.starts_at).date))].filter((d) => d >= today).slice(0, 7);
      if (!S.date || !dates.includes(S.date)) S.date = dates[0];
      const times = list.filter((s) => parts(s.starts_at).date === S.date);
      return `${miniMovie(m, sc.name)}<h1 class="h1">상영 시간 선택</h1>
      <div class="date-tabs">${dates.map((d) => {
        const p = parts(`${d}T12:00:00+09:00`);
        return `<button class="date-tab ${d === S.date ? 'on' : ''}" data-act="pickDate" data-v="${d}"><span class="dd">${Number(p.m)}/${Number(p.d)}</span><span class="dw">${d === today ? '오늘' : p.w + '요일'}</span></button>`;
      }).join('')}</div>
      <div class="scroll">${times.length ? `<div class="time-grid">${times.map((s) => {
        const ended = new Date(s.starts_at).getTime() <= Date.now();
        return `<button class="time" data-act="pickTime" data-id="${s.id}" ${ended ? 'disabled' : ''}><div class="tt">${parts(s.starts_at).time}</div><div class="ts">${ended ? '상영 종료' : esc(sc.name)}</div></button>`;
      }).join('')}</div>` : '<div class="empty">상영 시간이 없습니다.</div>'}</div>`;
    },

    people() {
      const m = S.movie, p = parts(S.showtime.starts_at), max = maxPeople();
      const total = S.adults + S.children, cp = childPrice(m);
      const row = (key, label, price) => `<div class="pp-row"><div class="pp-label">${label}<small>${won(price)}원</small></div>
        <div class="pp-ctrl"><button class="pp-btn" data-act="ppl" data-k="${key}" data-v="-1" ${S[key] ? '' : 'disabled'}>−</button>
        <span class="pp-num">${S[key]}</span><button class="pp-btn" data-act="ppl" data-k="${key}" data-v="1" ${total >= max ? 'disabled' : ''}>+</button></div></div>`;
      return `${miniMovie(m, `${S.screenSel.name} · ${Number(p.m)}/${Number(p.d)} ${p.time}`)}<h1 class="h1">인원 선택</h1>
      <div class="pp-box">${row('adults', '성인', m.price)}${row('children', '어린이', cp)}
        <div class="pp-total"><span>총 ${total}명 <small>(최대 ${max}명)</small></span><strong>${won(m.price * S.adults + cp * S.children)}원</strong></div></div>
      <div class="bottom-actions"><button class="big-btn" data-act="toSeats" ${total ? '' : 'disabled'}>다음</button></div>`;
    },

    member() {
      const m = S.movie, p = parts(S.showtime.starts_at);
      return `<div class="pay-wrap"><div class="summary"><h3>예매 정보</h3>
          <div class="sum-movie"><div class="poster">${posterHTML(m)}</div><b>${esc(m.title)}</b></div>
          <div class="sum-row"><span>상영관</span><span>${esc(S.screenSel.name)}</span></div>
          <div class="sum-row"><span>상영 일시</span><span>${Number(p.m)}월 ${Number(p.d)}일 (${p.w}) ${p.time}</span></div>
          <div class="sum-row"><span>인원</span><span>${peopleLabel()}</span></div></div>
        <div class="keypad-box"><div class="kp-title">바코드를 스캔하거나 멤버십 바코드 스캔 또는 번호 입력</div>
          <input id="scanIn" class="scan-in" inputmode="none" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="바코드 스캔">
          <div class="card-visual"><div class="cv1"><span>EROOM 멤버십 카드</span><span>💳</span></div>
            <div class="card-number" id="cardNum">${cardDisplay()}</div></div>
          ${keypadHTML()}
          <button class="big-btn pay-btn" data-act="checkMember" id="payBtn" ${S.card.length >= 1 ? '' : 'disabled'}>확인</button>
        </div></div>`;
    },

    seats() {
      const m = S.movie, p = parts(S.showtime.starts_at), mine = mySeats();
      return `<div class="seat-wrap">
        <div class="seat-area" id="seatArea"><div class="screen-bar">무대 · SCREEN</div><div class="seat-grid" id="seatGrid">${seatGridHTML()}</div></div>
        <div class="seat-bar">
          <div class="legend">
            <span class="lg"><i style="background:#fff;border:2px solid #b9b9c4"></i>선택 가능</span>
            <span class="lg"><i style="background:var(--red)"></i>선택 좌석</span>
            <span class="lg"><i style="background:#8e8e98"></i>예매 완료</span>
            <span class="lg"><i style="background:var(--obstruct)"></i>시야가림석</span>
            <span class="lg"><i style="background:#e6e6ea;border:2px dashed #c4c4cc"></i>선택 불가</span>
          </div>
          <div class="sel-box">
            <div class="lbl">${esc(m.title)} · ${esc(S.screenSel.name)} · ${Number(p.m)}/${Number(p.d)} ${p.time}</div>
            <div class="sel-line"><span class="lbl" id="selCount">${selCountText()}</span><span class="sel-seats" id="selSeats">${mine.length ? mine.join(', ') : '-'}</span></div>
          </div>
          <div class="timer" id="holdTimer" ${S.holdExp ? '' : 'style="display:none"'}></div>
          <div class="sel-price" id="selPrice">${won(peopleTotal())}원</div>
          <button class="big-btn" data-act="toPay" ${mine.length === peopleCount() ? '' : 'disabled'}>결제하기</button>
        </div></div>`;
    },

    snacks() {
      if (!C.loaded) return loadingHTML;
      const cats = [['set', '세트', '🎁'], ['popcorn', '팝콘', '🍿'], ['drink', '음료', '🥤']];
      const list = C.snacks.filter((s) => s.category === S.cat);
      return `<div class="snack-wrap">
        <div class="cat-tabs">${cats.map(([k, l, e]) => `<button class="cat ${S.cat === k ? 'on' : ''}" data-act="cat" data-v="${k}"><span class="ce">${e}</span>${l}</button>`).join('')}</div>
        <div class="scroll">${list.length ? `<div class="snack-grid">${list.map((s) => {
          const inCart = S.cart.filter((c) => c.id === s.id).reduce((a, c) => a + c.qty, 0);
          return `<button class="snack" data-act="addSnack" data-id="${s.id}">${inCart ? `<span class="badge">${inCart}</span>` : ''}
            <div class="ph">${s.photo_url ? `<img src="${esc(s.photo_url)}" alt="">` : esc(s.emoji)}</div>
            <div class="sn">${esc(s.name)}</div><div class="sp">${won(s.price)}원</div></button>`;
        }).join('')}</div>` : '<div class="empty">준비 중입니다.</div>'}</div>
        <div class="order-panel">
          <div class="order-list">${S.cart.length ? S.cart.map((c) => `
            <div class="oi"><button class="oi-del" data-act="delSnack" data-id="${esc(c.key)}" aria-label="삭제">✕</button>
              <div class="oi-top"><div class="oi-ph">${c.photo_url ? `<img src="${esc(c.photo_url)}" alt="">` : esc(c.emoji)}</div>
              <div><div class="oi-nm">${esc(c.name)}</div><div class="oi-up">${won(c.price)}원</div></div></div>
              <div class="qty"><button class="qbtn" data-act="qty" data-id="${esc(c.key)}" data-v="-1">−</button><span class="qnum">${c.qty}</span><button class="qbtn" data-act="qty" data-id="${esc(c.key)}" data-v="1">+</button>
              <span class="oi-amt">${won(c.price * c.qty)}원</span></div></div>`).join('')
            : '<div class="order-empty">선택한 메뉴가 없습니다.</div>'}</div>
          <div class="order-sum"><div><div class="os1">총 주문 금액</div><div class="os2">${won(cartTotal())}원</div></div>
            <button class="big-btn" data-act="toConfirm" ${S.cart.length ? '' : 'disabled'}>주문하기</button></div>
        </div></div>`;
    },

    confirm() {
      return `<h1 class="h1">주문 내역 확인</h1>
      <div class="scroll"><div class="confirm-list">${S.cart.map((c) => `
        <div class="cl-row"><div class="oi-ph">${c.photo_url ? `<img src="${esc(c.photo_url)}" alt="">` : esc(c.emoji)}</div>
        <div>${esc(c.name)}<div class="q" style="font-size:17px">${won(c.price)}원</div></div><span class="q">${c.qty}개</span><b>${won(c.price * c.qty)}원</b></div>`).join('')}
        <div class="cl-total"><span>총 결제 금액</span><strong>${won(cartTotal())}원</strong></div></div>
        <div class="bottom-actions"><button class="big-btn ghost" data-act="back">메뉴 수정</button><button class="big-btn" data-act="toPay">결제하기</button></div></div>`;
    },

    pay() {
      let summary;
      if (S.flow === 'movie') {
        const m = S.movie, p = parts(S.showtime.starts_at), seats = mySeats();
        summary = `<div class="summary"><h3>예매 정보</h3>
          <div class="sum-movie"><div class="poster">${posterHTML(m)}</div><b>${esc(m.title)}</b></div>
          <div class="sum-row"><span>상영관</span><span>${esc(S.screenSel.name)}</span></div>
          <div class="sum-row"><span>상영 일시</span><span>${Number(p.m)}월 ${Number(p.d)}일 (${p.w}) ${p.time}</span></div>
          <div class="sum-row"><span>좌석</span><span>${seats.join(', ')}</span></div>
          ${S.adults ? `<div class="sum-row"><span>성인</span><span>${S.adults}명 × ${won(m.price)}원</span></div>` : ''}
          ${S.children ? `<div class="sum-row"><span>어린이</span><span>${S.children}명 × ${won(childPrice(m))}원</span></div>` : ''}
          <div class="timer" id="holdTimer"></div>
          <div class="sum-total"><span>총 결제 금액</span><strong>${won(peopleTotal())}원</strong></div></div>`;
      } else {
        summary = `<div class="summary"><h3>주문 정보</h3>
          ${S.cart.map((c) => `<div class="sum-row"><span>${esc(c.name)} × ${c.qty}</span><span>${won(c.price * c.qty)}원</span></div>`).join('')}
          <div class="sum-total"><span>총 결제 금액</span><strong>${won(cartTotal())}원</strong></div></div>`;
      }
      return `<div class="pay-wrap">${summary}
        <div class="keypad-box"><div class="kp-title">바코드를 스캔하거나 멤버십 바코드 스캔 또는 번호 입력</div>
          <input id="scanIn" class="scan-in" inputmode="none" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="바코드 스캔">
          <div class="card-visual"><div class="cv1"><span>EROOM 멤버십 카드</span><span>💳</span></div>
            <div class="card-number" id="cardNum">${cardDisplay()}</div></div>
          ${keypadHTML()}
          <button class="big-btn pay-btn" data-act="doPay" id="payBtn" ${S.card.length >= 1 ? '' : 'disabled'}>결제하기</button>
        </div></div>`;
    },

    result() {
      const total = S.flow === 'movie' ? S.booking.total : S.order.total;
      const askSnack = S.flow === 'movie' && !S.snackAsked;
      return `<div class="screen result" style="flex:1"><div class="ic">✅</div><div class="rt">결제가 완료되었습니다</div>
        <div class="rs">결제 금액 ${won(total)}원</div>
        ${askSnack ? `<div class="ask-box"><div class="q">스낵을 구매하시겠습니까?</div>
          <div class="ask-btns"><button class="big-btn" data-act="snackYes">구매하기</button>
          <button class="big-btn ghost" data-act="snackNo">구매하지 않기</button></div></div></div>` : `<div class="ask-box"><div class="q">영수증을 발급하시겠습니까?</div>
          <div class="ask-btns"><button class="big-btn" data-act="receipt" data-v="yes">발급하기</button>
          <button class="big-btn ghost" data-act="receipt" data-v="no">발급하지 않기</button></div></div></div>`}`;
    },

    done() {
      const isMovie = !!S.booking, set = C.settings;
      let papers = '';
      if (isMovie) papers = ticketHTML(S.booking, set);          // 영화는 입장권만 화면에 보여요
      else if (S.upload) papers = receiptHTML(snackReceipt(S.order), set);
      let status = '';
      if (S.upload === 'busy') status = '<div class="status-card"><div class="spin"></div><b>영수증 발급 중…</b></div>';
      else if (S.upload === 'ok') status = '<div class="status-card ok"><div class="si">✅</div><b>영수증 발급 완료</b></div>';
      else if (S.upload === 'fail') status = '<div class="status-card bad"><div class="si">⚠️</div><b>영수증 발급에 실패했습니다</b></div><button class="big-btn" data-act="retryUpload">다시 시도</button>';
      const finished = !S.upload || S.upload === 'ok';
      const title = isMovie ? (finished ? '예매가 <em>완료</em>되었습니다' : '예매가 완료되었습니다') : (finished ? '구매가 <em>완료</em>되었습니다' : '구매가 완료되었습니다');
      return `<div class="done-wrap">
        ${papers ? `<div class="papers">${papers}</div>` : '<div class="papers" style="font-size:150px;padding:30px 50px">🍿</div>'}
        <div class="done-side"><div class="done-title">${title}</div>
          ${isMovie ? `<div style="font-size:22px;line-height:1.6">${esc(S.booking.screen_name)} · 좌석 <b style="color:var(--red)">${esc(S.booking.seats.join(', '))}</b>${S.order ? `<br>스낵 ${esc(S.order.items.map((i) => `${i.name} ${i.qty}개`).join(', '))}` : ''}</div>` : ''}
          ${S.order && S.order.pickup_no ? `<div class="pickup-big"><span>주문번호</span><strong>${esc(S.order.pickup_no)}</strong></div>` : ''}
          ${status}
          ${isMovie ? '<button class="big-btn ghost" data-act="saveImage">티켓 이미지 저장</button>' : ''}
          ${finished ? '<button class="big-btn" data-act="home">처음으로</button>' : ''}</div></div>`;
    },
  };

  function miniMovie(m, extra) {
    return `<div class="mini-movie"><div class="poster">${posterHTML(m)}</div><b>${esc(m.title)}</b>${extra ? `<b style="color:var(--red)">· ${esc(extra)}</b>` : ''}</div>`;
  }

  /* ---------------- 좌석 ---------------- */
  function mySeats() { return (S.seatMap?.seats || []).filter((x) => x.s === 'mine').map((x) => x.c); }
  function seatGridHTML() {
    const map = S.seatMap;
    if (!map) return loadingHTML;
    const st = {}; map.seats.forEach((x) => (st[x.c] = x.s));
    return window.EROOM.seatRows(map).map((row) => `<div class="seat-row"><span class="row-label">${row.label}</span>${row.cells.map((c) => {
      if (c.t === 'a') return '<span class="aisle"></span>';
      if (c.t === 'g') return '<span class="gap"></span>';
      const s = st[c.code] || 'locked';
      return `<button class="seat ${s}${S.moving === c.code ? ' moving' : ''}" data-act="seat" data-v="${c.code}" aria-label="${c.code}">${s === 'obstructed' ? '✕' : s === 'taken' ? '' : c.num}</button>`;
    }).join('')}<span class="row-label">${row.label}</span></div>`).join('');
  }
  function sizeSeats() {
    const area = $('#seatArea'), grid = $('#seatGrid');
    if (!area || !grid || !S.seatMap) return;
    const rows = window.EROOM.seatRows(S.seatMap);
    const units = Math.max(...rows.map((r) => r.cells.reduce((a, c) => a + (c.t === 'a' ? 0.9 : 1), 0))) + 2;
    const cellsPerRow = Math.max(...rows.map((r) => r.cells.length)) + 2;
    const gap = 4;
    const w = area.clientWidth - 24, h = area.clientHeight - 64;
    const ss = Math.max(20, Math.min(60, Math.floor((w - gap * cellsPerRow) / units), Math.floor((h - gap * rows.length) / rows.length)));
    grid.style.setProperty('--ss', ss + 'px');
    grid.style.setProperty('--sg', (ss > 40 ? 6 : 4) + 'px');
  }
  window.addEventListener('resize', () => { if (S.screen === 'seats') sizeSeats(); });

  async function refreshSeats() {
    if (!S.showtime) return;
    const { data, error } = await sb.rpc('kiosk_seat_map', { p_showtime: S.showtime.id, p_student: S.member ? S.member.student_id : null, p_token: S.token });
    if (error || !data?.ok) return;
    const before = mySeats().length;
    S.seatMap = data;
    S.holdExp = data.hold_expires_at ? new Date(data.hold_expires_at).getTime() : null;
    if (S.screen === 'seats') { $('#seatGrid').innerHTML = seatGridHTML(); sizeSeats(); updateSelBox(); }
    if (S.screen === 'pay' && S.flow === 'movie' && before && !mySeats().length && !paying) holdExpired();
  }
  const keypadHTML = () => `<div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="key" data-act="key" data-v="${n}">${n}</button>`).join('')}
    <button class="key fn" data-act="key" data-v="clear">전체 삭제</button><button class="key" data-act="key" data-v="0">0</button><button class="key fn" data-act="key" data-v="del">⌫</button></div>`;
  const classLabel = (n) => !n ? '' : /^\d+$/.test(String(n)) ? `이룸${n}반` : `${n}반`;
  const peopleLabel = () => [S.adults ? `성인 ${S.adults}명` : '', S.children ? `어린이 ${S.children}명` : ''].filter(Boolean).join(', ');
  const maxPeople = () => Number(C.settings.max_seats) || 4;
  const childPrice = (m) => (m.child_price === null || m.child_price === undefined ? m.price : m.child_price);
  const peopleCount = () => S.adults + S.children;
  const peopleTotal = () => S.movie ? S.movie.price * S.adults + childPrice(S.movie) * S.children : 0;
  const selCountText = () => `${[S.adults ? `성인 ${S.adults}` : '', S.children ? `어린이 ${S.children}` : ''].filter(Boolean).join(' · ')} | 선택 ${mySeats().length}/${peopleCount()}석`;
  function updateSelBox() {
    const mine = mySeats();
    if (!$('#selSeats')) return;
    $('#selSeats').textContent = mine.length ? mine.join(', ') : '-';
    $('#selPrice').textContent = won(peopleTotal()) + '원';
    $('#selCount').textContent = selCountText();
    const btn = document.querySelector('[data-act="toPay"]'); if (btn) btn.disabled = mine.length !== peopleCount();
  }

  const SEAT_MSG = {
    taken: '이미 선택된 좌석입니다.',
    obstructed: '시야가림석은 선택할 수 없습니다.',
    locked: '선택할 수 없는 좌석입니다.',
    showtime_closed: '예매가 마감된 시간입니다.',
  };
  let seatBusy = false;
  function redrawSeats() { $('#seatGrid').innerHTML = seatGridHTML(); sizeSeats(); updateSelBox(); }
  async function holdSeat(code) {
    const { data, error } = await sb.rpc('kiosk_hold_seat', { p_showtime: S.showtime.id, p_student: S.member ? S.member.student_id : null, p_seat: code, p_token: S.token });
    if (error) throw error;
    return data;
  }
  async function tapSeat(code) {
    if (seatBusy || !S.seatMap) return;
    const cell = S.seatMap.seats.find((x) => x.c === code);
    if (!cell) return;
    const need = peopleCount(), mine = mySeats();
    if (!S.token) S.token = uuid();

    // 1) 바꾸려고 고른 좌석이 있을 때
    if (S.moving) {
      const from = S.moving;
      if (code === from) {                       // 같은 좌석을 한 번 더 누르면 선택 취소
        beep(); S.moving = null; cell.s = 'available'; redrawSeats();
        await sb.rpc('kiosk_release_seats', { p_token: S.token, p_seat: code });
        return refreshSeats();
      }
      if (cell.s === 'mine') { beep(); S.moving = code; return redrawSeats(); }
      if (cell.s !== 'available') return toast(SEAT_MSG[cell.s] || '선택할 수 없는 좌석입니다.', true);
      seatBusy = true; beep();
      try {
        await sb.rpc('kiosk_release_seats', { p_token: S.token, p_seat: from });
        const r = await holdSeat(code);
        if (!r.ok) { await holdSeat(from); toast(SEAT_MSG[r.code] || '좌석을 바꾸지 못했습니다.', true); }
        else S.moving = null;
      } catch (e) { toast('네트워크 연결을 확인해 주세요.', true); }
      seatBusy = false;
      return refreshSeats();
    }

    // 2) 이미 고른 좌석
    if (cell.s === 'mine') {
      beep();
      if (mine.length >= need) { S.moving = code; return redrawSeats(); }
      cell.s = 'available'; redrawSeats();
      await sb.rpc('kiosk_release_seats', { p_token: S.token, p_seat: code });
      return refreshSeats();
    }

    // 3) 새 좌석
    if (cell.s !== 'available') return toast(SEAT_MSG[cell.s] || '선택할 수 없는 좌석입니다.', true);
    if (mine.length >= need) return toast(`선택하신 인원(${need}명)의 좌석을 모두 선택했습니다.`, true);
    seatBusy = true; beep();
    const btn = document.querySelector(`.seat[data-v="${code}"]`);
    if (btn) btn.classList.add('pending');
    try {
      const r = await holdSeat(code);
      if (!r.ok) toast(SEAT_MSG[r.code] || '좌석을 선택하지 못했습니다.', true);
    } catch (e) { toast('네트워크 연결을 확인해 주세요.', true); }
    seatBusy = false;
    await refreshSeats();
  }

  function tickHold() {
    const el = $('#holdTimer');
    if (!el) return;
    if (!S.holdExp) { el.style.display = 'none'; return; }
    const left = Math.max(0, Math.round((S.holdExp - Date.now()) / 1000));
    el.style.display = '';
    el.textContent = `남은 시간 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    el.classList.toggle('warn', left <= 60);
    if (left <= 0) holdExpired();
  }
  function holdExpired() {
    clearInterval(holdTimer);
    S.holdExp = null; S.card = '';
    msgModal('⏰', '선택 시간이 초과되었습니다', '좌석을 다시 선택해 주세요.', '<button class="big-btn" data-act="reseat">좌석 다시 선택</button>');
    beep('bad');
  }

  /* ---------------- 스낵 ---------------- */
  const cartTotal = () => S.cart.reduce((a, c) => a + c.price * c.qty, 0);
  const optsOf = (s) => (Array.isArray(s.options) ? s.options : []).filter((g) => g && g.choices && g.choices.length);
  function putInCart(s, picks) {
    const groups = optsOf(s);
    const add = picks.reduce((a, p, i) => a + (Number((groups[i].choices.find((c) => c.name === p) || {}).add) || 0), 0);
    const key = s.id + '|' + picks.join('|');
    const c = S.cart.find((x) => x.key === key);
    if (c) { if (c.qty >= 20) return toast('최대 20개까지 주문할 수 있습니다.', true); c.qty++; }
    else S.cart.push({ key, id: s.id, opts: picks, name: s.name + (picks.length ? ` (${picks.join('/')})` : ''), price: s.price + add, emoji: s.emoji, photo_url: s.photo_url, qty: 1 });
    beep();
    closeModal();
    render();
  }
  let optState = null;
  function addSnack(id) {
    const s = C.snacks.find((x) => x.id === id); if (!s) return;
    const groups = optsOf(s);
    if (!groups.length) return putInCart(s, []);
    beep();
    optState = { s, picks: groups.map(() => null) };
    renderOptModal();
  }
  function renderOptModal() {
    const { s, picks } = optState, groups = optsOf(s);
    const add = picks.reduce((a, p, i) => a + (p ? Number((groups[i].choices.find((c) => c.name === p) || {}).add) || 0 : 0), 0);
    const ready = picks.every(Boolean);
    modal(`<div class="modal opt-modal">
      <div class="opt-head"><div class="opt-ph">${s.photo_url ? `<img src="${esc(s.photo_url)}" alt="">` : esc(s.emoji)}</div>
        <div><h2>${esc(s.name)}</h2><div class="opt-price">${won(s.price + add)}원</div></div></div>
      ${groups.map((g, gi) => `<div class="opt-group"><div class="opt-gname">${esc(g.name)}</div><div class="opt-choices">${g.choices.map((c) => `
        <button class="opt ${picks[gi] === c.name ? 'on' : ''}" data-act="pickOpt" data-g="${gi}" data-v="${esc(c.name)}">${esc(c.name)}${Number(c.add) ? `<small>+${won(c.add)}원</small>` : ''}</button>`).join('')}</div></div>`).join('')}
      <div class="modal-actions"><button class="big-btn ghost" data-act="closeModal">취소</button><button class="big-btn" data-act="optDone" ${ready ? '' : 'disabled'}>담기</button></div></div>`);
  }

  /* ---------------- 결제 ---------------- */
  function cardDisplay() {
    if (!S.card) return '<span class="ph">바코드 스캔 또는 번호 입력</span>';
    return S.card.replace(/(\d{4})(?=\d)/g, '$1-');
  }
  function pressKey(v) {
    beep();
    if (v === 'del') S.card = S.card.slice(0, -1);
    else if (v === 'clear') S.card = '';
    else if (S.card.length < 16) S.card += v;
    $('#cardNum').innerHTML = cardDisplay();
    $('#payBtn').disabled = S.card.length < 1;
  }
  const PAY_MSG = {
    card_invalid: '등록되지 않은 카드입니다.',
    card_short: '카드 번호를 확인해 주세요.',
    sold_out: '판매가 종료된 메뉴가 있습니다.',
    need_option: '메뉴 선택을 다시 확인해 주세요.',
    people_mismatch: '인원 수와 좌석 수가 다릅니다.',
    bad_people: '인원을 다시 선택해 주세요.',
    showtime_closed: '예매가 마감된 시간입니다.',
  };
  let paying = false;
  async function doPay() {
    if (paying) return;
    paying = true;
    modal('<div class="modal msg-modal"><div class="ic"><div class="spin" style="width:80px;height:80px;margin:10px auto;border-width:9px"></div></div><h2>결제 중입니다</h2></div>');
    try {
      const res = S.flow === 'movie'
        ? await sb.rpc('kiosk_pay_booking', { p_token: S.token, p_showtime: S.showtime.id, p_card: S.card, p_adults: S.adults, p_children: S.children })
        : await sb.rpc('kiosk_pay_snack', { p_items: S.cart.map((c) => ({ id: c.id, qty: c.qty, opts: c.opts })), p_card: S.card });
      if (res.error) throw res.error;
      const data = res.data;
      paying = false;
      if (!data.ok) {
        S.card = '';
        if (data.code === 'hold_expired') return holdExpired();
        if (data.code === 'seat_not_allowed') {
          msgModal('❌', '결제 실패', `선택할 수 없는 좌석입니다. (${esc((data.seats || []).join(', '))})`, '<button class="big-btn" data-act="reseat">좌석 다시 선택</button>');
          beep('bad'); return;
        }
        msgModal('❌', '결제 실패', esc(PAY_MSG[data.code] || '결제에 실패했습니다.'), '<button class="big-btn" data-act="closeModal">확인</button>');
        beep('bad'); return;
      }
      if (S.flow === 'movie') { S.booking = data.booking; S.token = null; S.holdExp = null; }
      else S.order = data.order;
      S.card = '';
      beep('ok');
      S.history = [];
      go('result', false);
    } catch (e) {
      paying = false;
      msgModal('📶', '네트워크 오류', '잠시 후 다시 시도해 주세요.', '<button class="big-btn" data-act="closeModal">확인</button>');
      beep('bad');
    }
  }

  /* ---------------- 영수증 ---------------- */
  async function chooseReceipt(issue) {
    const jobs = [];
    if (S.booking) jobs.push(['booking', S.booking.id]);   // 영화 입장권 + 영화 영수증
    if (S.order) jobs.push(['snack', S.order.id]);         // 스낵 영수증 (영화와 함께 샀으면 같이)
    try {
      S.receipts = [];
      for (const [kind, id] of jobs) {
        const { data, error } = await sb.rpc('kiosk_receipt_choice', { p_kind: kind, p_id: id, p_issue: issue });
        if (error || !data.ok) throw error || new Error(data.code);
        S.receipts.push(...(data.receipts || []));
      }
    } catch (e) {
      return toast('네트워크 연결을 확인해 주세요.', true);
    }
    S.upload = issue ? 'busy' : null;
    go('done', false);
    if (issue) upload();
  }
  async function upload() {
    S.upload = 'busy';
    if (S.screen === 'done') render();
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/issue-receipts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
        body: JSON.stringify({ receipt_ids: S.receipts }),
      });
      const data = await res.json();
      S.upload = data.ok ? 'ok' : 'fail';
    } catch (e) { S.upload = 'fail'; }
    if (S.screen === 'done') { render(); beep(S.upload === 'ok' ? 'ok' : 'bad'); }
  }
  async function saveImage() {
    const el = document.querySelector('.paper.ticket');
    if (!el || !window.html2canvas) return toast('이미지로 저장할 수 없습니다.', true);
    try {
      const canvas = await html2canvas(el, { backgroundColor: '#ffffff', scale: 2 });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${S.booking.booking_no}_영화티켓.png`;
      document.body.appendChild(a); a.click(); a.remove();
      toast('저장되었습니다.');
    } catch (e) { toast('저장에 실패했습니다.', true); }
  }

  /* ---------------- 이벤트 ---------------- */
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.tagName === 'A') return;
    const act = b.dataset.act, v = b.dataset.v, id = b.dataset.id;
    switch (act) {
      case 'home': beep(); goHome(); break;
      case 'back': back(); break;
      case 'stay': idleWarn = false; lastAct = Date.now(); closeModal(); break;
      case 'flow': beep(); S.flow = v; go(v === 'movie' ? 'movies' : 'snacks'); break;
      case 'openMovie': {
        beep();
        const m = C.movies.find((x) => x.id === id); if (!m) return;
        const r = RATING[m.rating] || RATING.ALL;
        modal(`<div class="modal"><div class="modal-movie"><div class="poster">${posterHTML(m)}<span class="rate" style="background:${r.color}">${r.label}</span></div>
          <div><h2>${esc(m.title)}</h2><p class="desc">${esc(m.description || '')}</p>
          <div class="info-line"><span class="rate" style="background:${r.color}">${r.label}</span>${r.text}</div>
          ${m.running_min ? `<div class="info-line">⏱ ${m.running_min}분</div>` : ''}
          <div class="info-line">🎟️ <b style="color:var(--red);font-size:22px">${won(m.price)}원</b></div></div></div>
          <div class="modal-actions"><button class="big-btn ghost" data-act="closeModal">닫기</button><button class="big-btn" data-act="bookMovie" data-id="${m.id}">예매하기</button></div></div>`);
        break;
      }
      case 'closeModal': beep(); closeModal(); break;
      case 'bookMovie': beep(); S.movie = C.movies.find((x) => x.id === id); S.screenSel = null; go('screens'); break;
      case 'pickScreen': beep(); S.screenSel = C.screens.find((x) => x.id === id); S.date = null; go('times'); break;
      case 'pickDate': beep(); S.date = v; render(); break;
      case 'pickTime': {
        beep();
        const st = C.showtimes.find((x) => x.id === id);
        if (!st || new Date(st.starts_at).getTime() <= Date.now()) return toast('예매가 마감된 시간입니다.', true);
        await releaseAll();
        S.showtime = st; S.seatMap = null; S.adults = 0; S.children = 0; S.moving = null;
        go('people');
        break;
      }
      case 'ppl': {
        const k = b.dataset.k, d = Number(v);
        if (d > 0 && S.adults + S.children >= maxPeople()) return toast(`최대 ${maxPeople()}명까지 선택할 수 있습니다.`, true);
        beep(); S[k] = Math.max(0, S[k] + d); render(); break;
      }
      case 'toSeats': {
        if (!peopleCount()) return;
        beep(); await releaseAll(); S.member = null; S.card = ''; S.moving = null;
        go('member');
        break;
      }
      case 'checkMember': {
        if (S.card.length < 1) return;
        beep();
        const { data, error } = await sb.rpc('kiosk_card_check', { p_card: S.card, p_showtime: S.showtime.id });
        if (error) return toast('네트워크 연결을 확인해 주세요.', true);
        if (!data.ok) { S.card = ''; render(); return msgModal('❌', '회원 확인 실패', esc(PAY_MSG[data.code] || '카드 번호를 확인해 주세요.'), '<button class="big-btn" data-act="closeModal">확인</button>'); }
        S.member = { student_id: data.student_id, name: data.name, class_name: data.class_name };
        S.memberCard = S.card;
        await releaseAll(); S.token = uuid(); S.seatMap = null; S.moving = null;
        go('seats'); refreshSeats();
        break;
      }
      case 'seat': tapSeat(v); break;
      case 'reseat':
        closeModal(); S.card = S.memberCard || ''; S.moving = null;
        if (!S.token) S.token = uuid();
        S.history = S.history.filter((x) => x !== 'seats');
        S.screen = 'seats'; render(); refreshSeats();
        break;
      case 'toPay':
        beep();
        if (S.flow === 'movie' && mySeats().length !== peopleCount()) return toast(`좌석 ${peopleCount()}석을 선택해 주세요.`, true);
        S.card = (S.flow === 'movie' || S.booking) ? (S.memberCard || '') : ''; go('pay');
        break;
      case 'key': pressKey(v); break;
      case 'doPay': doPay(); break;
      case 'cat': beep(); S.cat = v; render(); break;
      case 'addSnack': addSnack(id); break;
      case 'qty': {
        const c = S.cart.find((x) => x.key === id); if (!c) return;
        beep(); c.qty += Number(v);
        if (c.qty > 20) { c.qty = 20; toast('최대 20개까지 주문할 수 있습니다.', true); }
        if (c.qty <= 0) S.cart = S.cart.filter((x) => x.key !== id);
        render(); break;
      }
      case 'delSnack': beep(); S.cart = S.cart.filter((x) => x.key !== id); render(); break;
      case 'pickOpt': beep(); optState.picks[Number(b.dataset.g)] = v; renderOptModal(); break;
      case 'optDone': if (optState && optState.picks.every(Boolean)) putInCart(optState.s, optState.picks); break;
      case 'toConfirm': beep(); go('confirm'); break;
      case 'receipt': beep(); chooseReceipt(v === 'yes'); break;
      case 'snackNo': S.snackAsked = true; render(); break;
      case 'snackYes':
        S.snackAsked = true; S.flow = 'snack'; S.cart = []; S.cat = 'set'; S.card = '';
        S.history = ['result']; S.screen = 'snacks'; render();
        break;
      case 'retryUpload': beep(); upload(); break;
      case 'saveImage': saveImage(); break;
    }
  });

  /* ---------------- 바코드 리더기 (블루투스 키보드 방식) ----------------
     리더기는 바코드 내용을 키보드처럼 빠르게 입력하고 Enter 를 보내요.
     카드 바코드 내용: ER + 카드 번호 (예: ER001 → 1번 카드) */
  let scanBuf = '', scanLast = 0;
  function cardFromScan(raw) {
    const t = String(raw).trim().toUpperCase();
    const m = t.match(/^ER0*(\d+)$/);
    if (m) return m[1];
    const d = t.replace(/\D/g, '');
    return d;
  }
  function applyScan(raw) {
    const num = cardFromScan(raw);
    if (!num) return;
    if (S.screen === 'member') {
      S.card = num.slice(0, 19); render(); beep();
      document.querySelector('[data-act="checkMember"]').click();
    } else if (S.screen === 'pay') {
      S.card = num.slice(0, 19);
      $('#cardNum').innerHTML = cardDisplay(); $('#payBtn').disabled = false;
      beep(); doPay();
    }
  }
  // 바코드 리더기 입력칸: 화면 키보드는 뜨지 않고(inputmode=none) 리더기 입력만 받아요
  function focusScan() {
    const el = document.getElementById('scanIn');
    if (el && document.activeElement !== el && !document.querySelector('.modal-bg, .modal')) el.focus({ preventScroll: true });
  }
  function scanChar(ch) {
    const now = Date.now();
    if (now - scanLast > 300) scanBuf = '';
    scanLast = now;
    if (!/[0-9A-Za-z-]/.test(ch)) return;
    scanBuf += ch;
    if (/\d/.test(ch) && S.card.length < 19) { S.card += ch; $('#cardNum').innerHTML = cardDisplay(); $('#payBtn').disabled = false; }
    if (/[A-Za-z]/.test(ch)) { S.card = ''; $('#cardNum').innerHTML = cardDisplay(); }
  }
  function scanEnter() {
    const b = scanBuf; scanBuf = '';
    if (b.length >= 2 && Date.now() - scanLast < 300) applyScan(b);   // 리더기로 빠르게 들어온 값
    else if ($('#payBtn') && !$('#payBtn').disabled) $('#payBtn').click(); // 직접 누른 번호 + Enter
  }
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'scanIn') return;
    const v = e.target.value; e.target.value = '';
    for (const ch of v) { if (ch === '\n' || ch === '\r') scanEnter(); else scanChar(ch); }
  });
  document.addEventListener('pointerup', () => { if (['member', 'pay'].includes(S.screen)) setTimeout(focusScan, 0); });
  document.addEventListener('keydown', (e) => {
    if (!['member', 'pay'].includes(S.screen)) return;
    const inScan = e.target.id === 'scanIn';
    if (!inScan && e.target.closest && e.target.closest('input, textarea')) return;
    if (inScan && e.key.length === 1) return;   // 글자는 input 이벤트에서 처리해요
    const now = Date.now();
    if (now - scanLast > 300) scanBuf = '';
    scanLast = now;
    if (e.key === 'Enter') {
      e.preventDefault();
      const b = scanBuf; scanBuf = '';
      if (b.length >= 2) applyScan(b);                       // 리더기로 빠르게 들어온 값
      else if (!$('#payBtn').disabled) $('#payBtn').click(); // 직접 누른 번호 + Enter
      return;
    }
    if (e.key.length === 1 && /[0-9A-Za-z-]/.test(e.key)) {
      scanBuf += e.key;
      // 숫자 키는 화면 키패드처럼 바로 보이게
      if (/\d/.test(e.key) && S.card.length < 19) {
        S.card += e.key; $('#cardNum').innerHTML = cardDisplay(); $('#payBtn').disabled = false;
      }
      if (/[A-Za-z]/.test(e.key)) { S.card = ''; $('#cardNum').innerHTML = cardDisplay(); }
    } else if (e.key === 'Backspace') { pressKey('del'); }
  });

  /* ---------------- 자동 처음으로 ---------------- */
  let lastAct = Date.now(), idleWarn = false;
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true }));
  setInterval(() => {
    const idleSec = Number(C.settings.idle_seconds) || 90;
    if (S.screen === 'home') return;
    if (S.upload === 'busy' || paying) { lastAct = Date.now(); return; }
    if (!idleWarn && (Date.now() - lastAct) / 1000 > idleSec) {
      idleWarn = true;
      let n = 10;
      msgModal('⏳', '계속 이용하시겠습니까?', `<span class="count" id="idleCount">${n}</span>`, '<button class="big-btn" data-act="stay">계속하기</button>');
      const t = setInterval(() => {
        if (!idleWarn) return clearInterval(t);
        n--;
        const el = $('#idleCount'); if (el) el.textContent = n;
        if (n <= 0) { clearInterval(t); idleWarn = false; goHome(); }
      }, 1000);
    }
  }, 1000);

  /* ---------------- 실시간 동기화 ---------------- */
  let catTimer;
  sb.channel('kiosk-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_updates' }, (p) => {
      const ch = p.new && p.new.channel;
      if (ch === 'catalog') { clearTimeout(catTimer); catTimer = setTimeout(() => loadCatalog().catch(() => {}), 400); }
      else if (S.showtime && ch === `showtime:${S.showtime.id}` && ['seats', 'pay'].includes(S.screen)) refreshSeats();
    })
    .subscribe();
  setInterval(() => { if (['seats', 'pay'].includes(S.screen) && S.flow === 'movie') refreshSeats(); }, 12000);
  setInterval(() => { if (['home', 'movies', 'screens', 'times', 'snacks'].includes(S.screen)) loadCatalog().catch(() => {}); }, 60000);

  window.addEventListener('pagehide', () => {
    if (!S.token) return;
    try {
      fetch(`${SUPABASE_URL}/rest/v1/rpc/kiosk_release_seats`, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
        body: JSON.stringify({ p_token: S.token, p_seat: null }),
      });
    } catch (e) {}
  });

  /* ---------------- 시작 ---------------- */
  render();
  loadCatalog().catch(() => {
    main.innerHTML = '<section class="screen"><div class="empty">⚠️ 정보를 불러오지 못했습니다.<br><br><button class="big-btn" onclick="location.reload()">다시 불러오기</button></div></section>';
  });
})();
