/* EROOM CINEMA 학생용 키오스크 */
(() => {
  const { sb, esc, won, parts, uuid, ticketHTML, receiptHTML, bookingReceipt, snackReceipt, loadSettings, RATING, posterHTML, SUPABASE_URL, SUPABASE_KEY } = window.EROOM;
  const $ = (s) => document.querySelector(s);
  const main = $('#main');

  /* ---------------- 상태 ---------------- */
  const C = { movies: [], screens: [], showtimes: [], snacks: [], students: [], settings: {}, loaded: false };
  let S = fresh();
  function fresh() {
    return { screen: 'home', flow: null, student: null, teacherTab: 'all', movie: null, screenSel: null, date: null,
      showtime: null, token: null, seatMap: null, holdExp: null, cat: 'set', cart: [], card: '', booking: null, order: null,
      receipts: [], upload: null, history: [] };
  }

  /* ---------------- 소리 안내 (TTS) ---------------- */
  let ttsOn = true;
  try { ttsOn = localStorage.getItem('eroom-tts') !== 'off'; } catch (e) {}
  function say(text) {
    if (!ttsOn || !('speechSynthesis' in window) || !text) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR'; u.rate = 0.95;
      const v = speechSynthesis.getVoices().find((x) => x.lang && x.lang.startsWith('ko'));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function updateTtsBtn() { $('#ttsBtn').classList.toggle('off', !ttsOn); $('#ttsBtn').textContent = ttsOn ? '🔊' : '🔇'; }

  /* ---------------- 효과음 ---------------- */
  let actx;
  function beep(kind = 'tap') {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const notes = { tap: [[660, 0.05]], ok: [[660, 0.1], [880, 0.12], [1175, 0.18]], bad: [[300, 0.15], [220, 0.22]] }[kind];
      let t = actx.currentTime;
      notes.forEach(([f, d]) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.frequency.value = f; o.type = 'sine';
        g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
        o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d); t += d;
      });
    } catch (e) {}
  }

  /* ---------------- 알림 ---------------- */
  let toastTimer;
  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
    if (bad) beep('bad');
    say(msg);
  }
  function modal(html) { const o = $('#overlay'); o.innerHTML = html; o.classList.remove('hidden'); }
  function closeModal() { const o = $('#overlay'); o.classList.add('hidden'); o.innerHTML = ''; }
  function msgModal(icon, title, text, buttons) {
    modal(`<div class="modal msg-modal"><div class="ic">${icon}</div><h2>${esc(title)}</h2><p>${text}</p>
      <div class="modal-actions">${buttons}</div></div>`);
  }

  /* ---------------- 데이터 ---------------- */
  async function loadCatalog() {
    const since = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
    const until = new Date(Date.now() + 15 * 86400 * 1000).toISOString();
    const [mv, sc, st, sn, stu, set] = await Promise.all([
      sb.from('movies').select('*').eq('is_showing', true).order('sort').order('created_at'),
      sb.from('screens').select('*').order('sort').order('name'),
      sb.from('showtimes').select('*').eq('active', true).gte('starts_at', since).lte('starts_at', until).order('starts_at'),
      sb.from('snacks').select('*').eq('on_sale', true).order('sort').order('created_at'),
      sb.rpc('kiosk_students'),
      loadSettings(),
    ]);
    if (mv.error || sc.error || st.error || sn.error || stu.error) throw (mv.error || sc.error || st.error || sn.error || stu.error);
    C.movies = mv.data; C.screens = sc.data; C.showtimes = st.data; C.snacks = sn.data; C.students = stu.data; C.settings = set;
    C.loaded = true;
    // 지금 보고 있는 항목이 사라졌으면 처리
    if (S.movie && !C.movies.find((m) => m.id === S.movie.id) && ['movies', 'screens', 'times'].includes(S.screen)) {
      toast('이 영화는 지금 예매할 수 없어요.', true); S.movie = null; go('movies', false);
      return;
    }
    if (['home', 'student', 'movies', 'screens', 'times', 'snacks'].includes(S.screen)) render();
  }

  /* ---------------- 화면 이동 ---------------- */
  const MOVIE_STEPS = [['movies', '영화'], ['screens', '상영관'], ['times', '시간'], ['seats', '좌석'], ['pay', '결제']];
  const SNACK_STEPS = [['snacks', '메뉴'], ['confirm', '주문 확인'], ['pay', '결제']];

  function go(screen, push = true) {
    if (push && S.screen !== screen) S.history.push(S.screen);
    S.screen = screen;
    closeModal();
    render();
    bump();
  }

  async function back() {
    beep();
    if (S.screen === 'home') return;
    const prev = S.history.pop();
    if (S.screen === 'seats') await releaseAll();
    if (S.screen === 'pay' && S.flow === 'movie') { /* 좌석은 유지 */ }
    if (['result', 'done'].includes(S.screen)) return goHome();
    if (!prev) return goHome();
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
    let list = null;
    if (S.flow === 'movie') list = MOVIE_STEPS;
    if (S.flow === 'snack') list = SNACK_STEPS;
    if (!list || ['home', 'student', 'result', 'done'].includes(S.screen)) { el.innerHTML = ''; return; }
    const idx = list.findIndex(([k]) => k === S.screen);
    el.innerHTML = list.map(([k, label], i) => `<li class="${i < idx ? 'done' : i === idx ? 'now' : ''}">${i < idx ? '✓ ' : ''}${label}</li>`).join('');
  }

  function render() {
    setSteps();
    $('#who').textContent = S.student ? `${S.student.avatar} ${S.student.name}` : '';
    $('#backBtn').disabled = S.screen === 'home';
    const fn = SCREENS[S.screen] || SCREENS.home;
    main.innerHTML = `<section class="screen ${S.screen}">${fn()}</section>`;
    after[S.screen] && after[S.screen]();
    clearInterval(holdTimer);
    if (['seats', 'pay'].includes(S.screen) && S.flow === 'movie') { tickHold(); holdTimer = setInterval(tickHold, 1000); }
  }

  /* ---------------- 각 화면 ---------------- */
  const SCREENS = {
    home() {
      return `<div class="home-title"><div class="t1"><b>EROOM</b> CINEMA</div><div class="t2">무엇을 할까요? 큰 그림을 눌러 주세요.</div></div>
      <div class="menu-grid">
        <button class="menu-card" data-act="flow" data-v="movie">
          <div class="menu-art movie"><span class="deco" style="left:8%;top:12%">⭐</span><span class="deco" style="right:10%;bottom:14%">🎞️</span>🎬</div>
          <div class="menu-label">영화 예매<small>영화를 보러 가요</small></div>
        </button>
        <button class="menu-card" data-act="flow" data-v="snack">
          <div class="menu-art snack"><span class="deco" style="left:10%;bottom:14%">🥤</span><span class="deco" style="right:10%;top:12%">✨</span>🍿</div>
          <div class="menu-label">스낵 구매<small>팝콘과 음료를 사요</small></div>
        </button>
      </div>`;
    },

    student() {
      if (!C.loaded) return `<div class="loading">불러오는 중…</div>`;
      const teachers = [...new Set(C.students.map((s) => s.teacher_name).filter(Boolean))];
      const list = C.students.filter((s) => S.teacherTab === 'all' || s.teacher_name === S.teacherTab);
      return `<h1 class="h1">내 <em>이름</em>을 눌러 주세요</h1>
      ${teachers.length > 1 ? `<div class="tabs"><button class="tab ${S.teacherTab === 'all' ? 'on' : ''}" data-act="ttab" data-v="all">모두</button>
        ${teachers.map((t) => `<button class="tab ${S.teacherTab === t ? 'on' : ''}" data-act="ttab" data-v="${esc(t)}">${esc(t)} 선생님 반</button>`).join('')}</div>` : '<p class="lead">이름을 찾아 눌러 보세요.</p>'}
      <div class="scroll">${list.length ? `<div class="student-grid">${list.map((s) => `
        <button class="student" data-act="pickStudent" data-id="${s.id}"><span class="av">${esc(s.avatar)}</span><span class="nm">${esc(s.name)}</span>${s.teacher_name ? `<span class="tc">${esc(s.teacher_name)} 선생님</span>` : ''}</button>`).join('')}</div>`
        : `<div class="empty">아직 등록된 학생이 없어요.<br>선생님께 말씀해 주세요.</div>`}</div>`;
    },

    movies() {
      return `<h1 class="h1">보고 싶은 <em>영화</em>를 눌러 주세요</h1>
      <div class="scroll">${C.movies.length ? `<div class="movie-grid">${C.movies.map((m) => {
        const r = RATING[m.rating] || RATING.ALL;
        return `<button class="movie" data-act="openMovie" data-id="${m.id}">
          <div class="poster">${posterHTML(m)}<span class="rate" style="background:${r.color}">${r.label}</span></div>
          <div class="mt">${esc(m.title)}</div><div class="mp">${won(m.price)}원</div></button>`;
      }).join('')}</div>` : `<div class="empty">지금 상영하는 영화가 없어요.</div>`}</div>`;
    },

    screens() {
      const m = S.movie;
      const now = Date.now();
      return `${miniMovie(m)}<h1 class="h1"><em>상영관</em>을 골라 주세요</h1><p class="lead">영화를 보는 방이에요.</p>
      <div class="scroll"><div class="choice-grid">${C.screens.map((sc) => {
        const n = C.showtimes.filter((s) => s.movie_id === m.id && s.screen_id === sc.id && new Date(s.starts_at).getTime() > now).length;
        return `<button class="choice" data-act="pickScreen" data-id="${sc.id}" ${n ? '' : 'disabled'}>
          <span class="ci">🚪</span><span class="cn">${esc(sc.name)}</span><span class="cs">${n ? `상영 ${n}회` : '이 영화 상영 없음'}</span></button>`;
      }).join('') || '<div class="empty">상영관이 없어요.</div>'}</div></div>`;
    },

    times() {
      const m = S.movie, sc = S.screenSel;
      const list = C.showtimes.filter((s) => s.movie_id === m.id && s.screen_id === sc.id);
      const dates = [...new Set(list.map((s) => parts(s.starts_at).date))].filter((d) => d >= window.EROOM.todayKST()).slice(0, 7);
      if (!S.date || !dates.includes(S.date)) S.date = dates[0];
      const today = window.EROOM.todayKST();
      const times = list.filter((s) => parts(s.starts_at).date === S.date);
      return `${miniMovie(m, sc.name)}<h1 class="h1">영화 <em>시간</em>을 골라 주세요</h1>
      <div class="date-tabs">${dates.map((d) => {
        const p = parts(`${d}T12:00:00+09:00`);
        return `<button class="date-tab ${d === S.date ? 'on' : ''}" data-act="pickDate" data-v="${d}"><span class="dd">${Number(p.m)}/${Number(p.d)}</span><span class="dw">${d === today ? '오늘' : p.w + '요일'}</span></button>`;
      }).join('')}</div>
      <div class="scroll">${times.length ? `<div class="time-grid">${times.map((s) => {
        const ended = new Date(s.starts_at).getTime() <= Date.now();
        return `<button class="time" data-act="pickTime" data-id="${s.id}" ${ended ? 'disabled' : ''}><div class="tt">${parts(s.starts_at).time}</div><div class="ts">${ended ? '상영 종료' : esc(sc.name)}</div></button>`;
      }).join('')}</div>` : '<div class="empty">상영 시간이 없어요.</div>'}</div>`;
    },

    seats() {
      const m = S.movie;
      const st = S.showtime;
      const p = parts(st.starts_at);
      const mine = mySeats();
      return `<div class="seat-wrap">
        <div class="seat-area" id="seatArea"><div class="screen-bar">SCREEN</div><div class="seat-grid" id="seatGrid">${seatGridHTML()}</div></div>
        <div class="seat-side">
          <div class="legend">
            <div class="lg"><i style="background:#3d5a99;border:2px solid #5d7cc2"></i>고를 수 있어요</div>
            <div class="lg"><i style="background:var(--mine)"></i>내가 고른 자리</div>
            <div class="lg"><i style="background:#4a4f5c"></i>이미 예매됨</div>
            <div class="lg"><i style="background:var(--obstruct)"></i>시야가림석</div>
            <div class="lg"><i style="background:#1c2440;border:2px dashed #3a466c"></i>고를 수 없어요</div>
          </div>
          <div class="sel-box">
            <div class="lbl">${esc(m.title)} · ${esc(S.screenSel.name)} · ${Number(p.m)}/${Number(p.d)} ${p.time}</div>
            <div class="lbl">내가 고른 좌석 (${mine.length}명)</div>
            <div class="sel-seats" id="selSeats">${mine.length ? mine.join(', ') : '<span style="color:var(--muted);font-size:20px">좌석을 눌러 주세요</span>'}</div>
            <div class="timer" id="holdTimer" ${S.holdExp ? '' : 'style="display:none"'}></div>
            <div class="sel-price" id="selPrice">${won(m.price * mine.length)}원</div>
          </div>
          <button class="big-btn" data-act="toPay" ${mine.length ? '' : 'disabled'}>결제하기 ▶</button>
        </div></div>`;
    },

    snacks() {
      const cats = [['set', '세트', '🎁'], ['popcorn', '팝콘', '🍿'], ['drink', '음료', '🥤']];
      const list = C.snacks.filter((s) => s.category === S.cat);
      const total = cartTotal();
      return `<div class="snack-wrap">
        <div class="cat-tabs">${cats.map(([k, l, e]) => `<button class="cat ${S.cat === k ? 'on' : ''}" data-act="cat" data-v="${k}"><span class="ce">${e}</span>${l}</button>`).join('')}</div>
        <div class="scroll">${list.length ? `<div class="snack-grid">${list.map((s) => {
          const inCart = S.cart.find((c) => c.id === s.id);
          return `<button class="snack" data-act="addSnack" data-id="${s.id}">${inCart ? `<span class="badge">${inCart.qty}</span>` : ''}
            <div class="ph">${s.photo_url ? `<img src="${esc(s.photo_url)}" alt="">` : esc(s.emoji)}</div>
            <div class="sn">${esc(s.name)}</div><div class="sp">${won(s.price)}원</div></button>`;
        }).join('')}</div>` : '<div class="empty">이 메뉴는 지금 준비 중이에요.</div>'}</div>
        <div class="order-panel">
          <div class="order-list">${S.cart.length ? S.cart.map((c) => `
            <div class="oi"><button class="oi-del" data-act="delSnack" data-id="${c.id}" aria-label="빼기">✕</button>
              <div class="oi-top"><div class="oi-ph">${c.photo_url ? `<img src="${esc(c.photo_url)}" alt="">` : esc(c.emoji)}</div>
              <div><div class="oi-nm">${esc(c.name)}</div><div class="oi-up">1개 ${won(c.price)}원</div></div></div>
              <div class="qty"><button class="qbtn" data-act="qty" data-id="${c.id}" data-v="-1">−</button><span class="qnum">${c.qty}</span><button class="qbtn" data-act="qty" data-id="${c.id}" data-v="1">+</button>
              <span class="oi-amt">${won(c.price * c.qty)}원</span></div></div>`).join('')
            : '<div class="order-empty">먹고 싶은 메뉴를 눌러 주세요 👆</div>'}</div>
          <div class="order-sum"><div><div class="os1">총 주문 금액</div><div class="os2">${won(total)}원</div></div>
            <button class="big-btn" data-act="toConfirm" ${S.cart.length ? '' : 'disabled'}>주문하기 ▶</button></div>
        </div></div>`;
    },

    confirm() {
      return `<h1 class="h1"><em>주문 내용</em>을 확인해 주세요</h1><p class="lead">맞으면 ‘결제하러 가기’, 고치려면 ‘다시 고르기’를 눌러요.</p>
      <div class="scroll"><div class="confirm-list">${S.cart.map((c) => `
        <div class="cl-row"><div class="oi-ph">${c.photo_url ? `<img src="${esc(c.photo_url)}" alt="">` : esc(c.emoji)}</div>
        <div>${esc(c.name)}<div class="q" style="font-size:17px">${won(c.price)}원 × ${c.qty}개</div></div><span class="q">${c.qty}개</span><b>${won(c.price * c.qty)}원</b></div>`).join('')}
        <div class="cl-total"><span>총 결제 금액</span><strong>${won(cartTotal())}원</strong></div></div>
        <div class="bottom-actions"><button class="big-btn ghost" data-act="back">✏️ 다시 고르기</button><button class="big-btn" data-act="toPay">결제하러 가기 ▶</button></div></div>`;
    },

    pay() {
      let summary = '';
      if (S.flow === 'movie') {
        const m = S.movie, p = parts(S.showtime.starts_at), seats = mySeats();
        summary = `<div class="summary"><h3>예매 내용</h3>
          <div class="sum-movie"><div class="poster">${posterHTML(m)}</div><b>${esc(m.title)}</b></div>
          <div class="sum-row"><span>상영관</span><span>${esc(S.screenSel.name)}</span></div>
          <div class="sum-row"><span>상영 시간</span><span>${Number(p.m)}월 ${Number(p.d)}일 (${p.w}) ${p.time}</span></div>
          <div class="sum-row"><span>좌석</span><span>${seats.join(', ')}</span></div>
          <div class="sum-row"><span>인원 × 가격</span><span>${seats.length}명 × ${won(m.price)}원</span></div>
          <div class="timer" id="holdTimer"></div>
          <div class="sum-total"><span>총 결제 금액</span><strong>${won(m.price * seats.length)}원</strong></div></div>`;
      } else {
        summary = `<div class="summary"><h3>주문 내용</h3>
          ${S.cart.map((c) => `<div class="sum-row"><span>${esc(c.emoji)} ${esc(c.name)} × ${c.qty}</span><span>${won(c.price * c.qty)}원</span></div>`).join('')}
          <div class="sum-total"><span>총 결제 금액</span><strong>${won(cartTotal())}원</strong></div></div>`;
      }
      return `<div class="pay-wrap">${summary}
        <div class="keypad-box">
          <div class="card-visual"><div class="cv1"><span>EROOM 멤버십 카드</span><span>💳</span></div>
            <div class="card-number" id="cardNum">${cardDisplay()}</div></div>
          <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="key" data-act="key" data-v="${n}">${n}</button>`).join('')}
            <button class="key fn" data-act="key" data-v="clear">전체 지우기</button><button class="key" data-act="key" data-v="0">0</button><button class="key fn" data-act="key" data-v="del">⌫ 지우기</button></div>
          <button class="big-btn pay-btn" data-act="doPay" id="payBtn" ${S.card.length >= 4 ? '' : 'disabled'}>💳 결제하기</button>
        </div></div>`;
    },

    result() {
      const isMovie = S.flow === 'movie';
      const total = isMovie ? S.booking.total : S.order.total;
      return `<div class="screen result" style="flex:1"><div class="ic">✅</div><div class="rt">결제가 완료되었어요!</div>
        <div class="rs">${won(total)}원을 멤버십 카드로 결제했어요.</div>
        <div class="ask-box"><div class="q">영수증을 발급하시겠습니까?</div>
          <div class="ask-btns"><button class="big-btn" data-act="receipt" data-v="yes">🧾 발급하기<small>${isMovie ? '티켓과 영수증을 저장해요' : '영수증을 저장해요'}</small></button>
          <button class="big-btn ghost" data-act="receipt" data-v="no">🙅 발급하지 않기<small>${isMovie ? '티켓만 볼게요' : '그냥 끝낼게요'}</small></button></div></div></div>`;
    },

    done() {
      const isMovie = S.flow === 'movie';
      const set = C.settings;
      let papers = '';
      if (isMovie) {
        papers = ticketHTML(S.booking, set);
        if (S.upload) papers += receiptHTML(bookingReceipt(S.booking), set);
      } else {
        papers = S.upload ? receiptHTML(snackReceipt(S.order), set) : '';
      }
      let status = '';
      if (S.upload === 'busy') status = `<div class="status-card"><div class="spin"></div><div><b>저장하고 있어요…</b>영수증을 구글 드라이브에 보내는 중이에요. 잠깐만 기다려 주세요.</div></div>`;
      else if (S.upload === 'ok') status = `<div class="status-card ok"><div class="si">✅</div><div><b>저장 완료!</b>${isMovie ? '티켓과 영수증을' : '영수증을'} 선생님 구글 드라이브에 저장했어요.</div></div>`;
      else if (S.upload === 'fail') status = `<div class="status-card bad"><div class="si">⚠️</div><div><b>저장하지 못했어요</b>‘다시 시도’를 눌러 주세요. 계속 안 되면 선생님께 말씀해 주세요.</div></div>
        <button class="big-btn" data-act="retryUpload">🔄 다시 시도</button>`;
      const finished = !S.upload || S.upload === 'ok';
      const title = isMovie ? (finished ? '예매 <em>완료</em>!' : '예매는 되었어요') : (finished ? '구매 <em>완료</em>!' : '구매는 되었어요');
      const sub = isMovie ? `상영 시간에 맞춰 ${esc(S.booking.screen_name)}으로 가요. 좌석은 <b style="color:var(--gold)">${esc(S.booking.seats.join(', '))}</b>예요.` : (S.upload ? '매점에서 영수증을 보여 주세요.' : '매점에서 주문한 간식을 받아요.');
      return `<div class="done-wrap">
        ${papers ? `<div class="papers" id="papers">${papers}</div>` : `<div class="papers" style="font-size:150px">🍿</div>`}
        <div class="done-side"><div class="done-title">${title}</div><div style="font-size:22px;line-height:1.6">${sub}</div>
          ${status}
          ${isMovie ? '<button class="big-btn ghost" data-act="saveImage">🖼️ 티켓 사진으로 저장</button>' : ''}
          ${finished ? '<button class="big-btn" data-act="home">🏠 처음으로</button>' : ''}</div></div>`;
    },
  };

  const after = {
    seats() { sizeSeats(); },
  };

  function miniMovie(m, extra) {
    return `<div class="mini-movie"><div class="poster">${posterHTML(m)}</div><b>${esc(m.title)}</b>${extra ? `<b style="color:var(--gold)">· ${esc(extra)}</b>` : ''}</div>`;
  }

  /* ---------------- 좌석 ---------------- */
  function mySeats() { return (S.seatMap?.seats || []).filter((x) => x.s === 'mine').map((x) => x.c); }
  function aisles(cols) { return cols >= 10 ? [2, cols - 2] : cols >= 6 ? [Math.floor(cols / 2)] : []; }
  function seatGridHTML() {
    const map = S.seatMap;
    if (!map) return '<div class="loading">좌석을 불러오는 중…</div>';
    const ai = aisles(map.cols);
    let html = '';
    for (let r = 1; r <= map.rows; r++) {
      const L = String.fromCharCode(64 + r);
      html += `<div class="seat-row"><span class="row-label">${L}</span>`;
      for (let c = 1; c <= map.cols; c++) {
        const code = L + c;
        const st = map.seats[(r - 1) * map.cols + (c - 1)]?.s || 'locked';
        html += `<button class="seat ${st}" data-act="seat" data-v="${code}" aria-label="${code}">${st === 'obstructed' ? '👁' : st === 'taken' ? '' : c}</button>`;
        if (ai.includes(c)) html += '<span class="aisle"></span>';
      }
      html += `<span class="row-label">${L}</span></div>`;
    }
    return html;
  }
  function sizeSeats() {
    const area = $('#seatArea'), grid = $('#seatGrid');
    if (!area || !grid || !S.seatMap) return;
    const { rows, cols } = S.seatMap;
    const units = cols + 2 + aisles(cols).length * 0.45;
    const gap = 6;
    const w = area.clientWidth - 20, h = area.clientHeight - 70;
    const ss = Math.max(24, Math.min(62, Math.floor((w - gap * (cols + 3)) / units), Math.floor((h - gap * rows) / rows)));
    grid.style.setProperty('--ss', ss + 'px');
    grid.style.setProperty('--sg', (ss > 44 ? 7 : 5) + 'px');
  }
  window.addEventListener('resize', () => { if (S.screen === 'seats') sizeSeats(); });

  async function refreshSeats() {
    if (!S.showtime || !S.student) return;
    const { data, error } = await sb.rpc('kiosk_seat_map', { p_showtime: S.showtime.id, p_student: S.student.id, p_token: S.token });
    if (error || !data?.ok) return;
    const before = mySeats().join(',');
    S.seatMap = data;
    S.holdExp = data.hold_expires_at ? new Date(data.hold_expires_at).getTime() : null;
    if (S.screen === 'seats') {
      $('#seatGrid').innerHTML = seatGridHTML();
      sizeSeats();
      updateSelBox();
    }
    if (S.screen === 'pay' && S.flow === 'movie' && before && !mySeats().length) holdExpired();
  }
  function updateSelBox() {
    const mine = mySeats();
    const el = $('#selSeats'); if (!el) return;
    el.innerHTML = mine.length ? mine.join(', ') : '<span style="color:var(--muted);font-size:20px">좌석을 눌러 주세요</span>';
    $('#selPrice').textContent = won(S.movie.price * mine.length) + '원';
    const btn = document.querySelector('[data-act="toPay"]'); if (btn) btn.disabled = !mine.length;
    const lbl = document.querySelectorAll('.sel-box .lbl')[1]; if (lbl) lbl.textContent = `내가 고른 좌석 (${mine.length}명)`;
  }

  const SEAT_MSG = {
    taken: '이미 다른 친구가 고른 자리예요. 다른 자리를 골라 주세요.',
    obstructed: '이 자리는 화면이 잘 보이지 않는 시야가림석이에요.',
    locked: '이 자리는 고를 수 없어요. 선생님이 정해 준 자리를 골라 주세요.',
    too_many: '',
    showtime_closed: '이 영화 시간은 예매가 끝났어요.',
  };
  let seatBusy = false;
  async function tapSeat(code) {
    if (seatBusy) return;
    const cell = S.seatMap.seats.find((x) => x.c === code);
    if (!cell) return;
    if (cell.s === 'mine') {
      beep();
      cell.s = 'available';
      $('#seatGrid').innerHTML = seatGridHTML(); sizeSeats(); updateSelBox();
      await sb.rpc('kiosk_release_seats', { p_token: S.token, p_seat: code });
      return refreshSeats();
    }
    if (cell.s !== 'available') return toast(SEAT_MSG[cell.s] || '고를 수 없는 자리예요.', true);
    const max = S.seatMap.max_seats || 4;
    if (mySeats().length >= max) return toast(`좌석은 ${max}개까지 고를 수 있어요.`, true);
    seatBusy = true;
    beep();
    const btn = document.querySelector(`.seat[data-v="${code}"]`);
    if (btn) btn.classList.add('pending');
    if (!S.token) S.token = uuid();
    try {
      const { data, error } = await sb.rpc('kiosk_hold_seat', { p_showtime: S.showtime.id, p_student: S.student.id, p_seat: code, p_token: S.token });
      if (error) throw error;
      if (!data.ok) {
        if (data.code === 'too_many') toast(`좌석은 ${max}개까지 고를 수 있어요.`, true);
        else toast(SEAT_MSG[data.code] || '자리를 고르지 못했어요. 다시 눌러 주세요.', true);
      } else {
        say(`${code[0]}열 ${code.slice(1)}번 자리를 골랐어요.`);
      }
    } catch (e) {
      toast('인터넷 연결을 확인해 주세요.', true);
    }
    seatBusy = false;
    await refreshSeats();
  }

  let holdTimer;
  function tickHold() {
    const el = $('#holdTimer');
    if (!el) return;
    if (!S.holdExp) { el.style.display = 'none'; return; }
    const left = Math.max(0, Math.round((S.holdExp - Date.now()) / 1000));
    el.style.display = '';
    el.textContent = `⏱ 좌석을 잡아 둔 시간 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} 남음`;
    el.classList.toggle('warn', left <= 60);
    if (left <= 0) holdExpired();
  }
  function holdExpired() {
    clearInterval(holdTimer);
    S.holdExp = null;
    S.card = '';
    msgModal('⏰', '시간이 지났어요', '좌석을 잡아 둔 시간이 끝나서 자리가 풀렸어요.<br>좌석을 다시 골라 주세요.',
      `<button class="big-btn" data-act="reseat">좌석 다시 고르기</button>`);
    beep('bad'); say('시간이 지나서 좌석이 풀렸어요. 좌석을 다시 골라 주세요.');
  }

  /* ---------------- 스낵 ---------------- */
  const cartTotal = () => S.cart.reduce((a, c) => a + c.price * c.qty, 0);
  function addSnack(id) {
    const s = C.snacks.find((x) => x.id === id); if (!s) return;
    const c = S.cart.find((x) => x.id === id);
    if (c) { if (c.qty >= 20) return toast('한 번에 20개까지 살 수 있어요.', true); c.qty++; }
    else S.cart.push({ id: s.id, name: s.name, price: s.price, emoji: s.emoji, photo_url: s.photo_url, qty: 1 });
    beep(); say(`${s.name} 담았어요.`);
    render();
  }

  /* ---------------- 결제 ---------------- */
  function cardDisplay() {
    if (!S.card) return '<span class="ph">카드 번호를 눌러 주세요</span>';
    return S.card.replace(/(\d{4})(?=\d)/g, '$1-');
  }
  function pressKey(v) {
    beep();
    if (v === 'del') S.card = S.card.slice(0, -1);
    else if (v === 'clear') S.card = '';
    else if (S.card.length < 16) S.card += v;
    $('#cardNum').innerHTML = cardDisplay();
    $('#payBtn').disabled = S.card.length < 4;
  }
  const PAY_MSG = {
    card_invalid: ['등록되지 않은 카드예요', '카드 번호를 다시 확인하고 처음부터 눌러 주세요.'],
    card_other: ['다른 친구의 카드예요', '내 멤버십 카드 번호를 눌러 주세요.'],
    card_short: ['카드 번호가 짧아요', '카드 번호를 끝까지 눌러 주세요.'],
    sold_out: ['다 팔린 메뉴가 있어요', '주문을 다시 확인해 주세요.'],
    showtime_closed: ['예매가 끝난 시간이에요', '다른 시간을 골라 주세요.'],
  };
  let paying = false;
  async function doPay() {
    if (paying) return;
    paying = true;
    modal(`<div class="modal msg-modal"><div class="ic"><div class="spin" style="width:80px;height:80px;margin:10px auto;border-width:9px"></div></div><h2>결제하고 있어요…</h2><p>잠깐만 기다려 주세요.</p></div>`);
    try {
      let res;
      if (S.flow === 'movie') {
        res = await sb.rpc('kiosk_pay_booking', { p_token: S.token, p_showtime: S.showtime.id, p_student: S.student.id, p_card: S.card });
      } else {
        res = await sb.rpc('kiosk_pay_snack', { p_student: S.student.id, p_items: S.cart.map((c) => ({ id: c.id, qty: c.qty })), p_card: S.card });
      }
      if (res.error) throw res.error;
      const data = res.data;
      if (!data.ok) {
        paying = false;
        if (data.code === 'hold_expired') return holdExpired();
        const [t, d] = PAY_MSG[data.code] || ['결제하지 못했어요', '다시 한 번 해 볼까요?'];
        S.card = '';
        msgModal('❌', '결제 실패: ' + t, d, `<button class="big-btn" data-act="closeModal">다시 입력하기</button>`);
        beep('bad'); say(`결제하지 못했어요. ${t}. ${d}`);
        return;
      }
      if (S.flow === 'movie') { S.booking = data.booking; S.token = null; S.holdExp = null; }
      else S.order = data.order;
      S.card = '';
      paying = false;
      beep('ok');
      S.history = [];
      go('result', false);
    } catch (e) {
      paying = false;
      msgModal('📶', '연결이 끊겼어요', '인터넷 연결을 확인하고 다시 결제해 주세요.', `<button class="big-btn" data-act="closeModal">확인</button>`);
      beep('bad');
    }
  }

  /* ---------------- 영수증 발급 ---------------- */
  async function chooseReceipt(issue) {
    const kind = S.flow === 'movie' ? 'booking' : 'snack';
    const id = S.flow === 'movie' ? S.booking.id : S.order.id;
    try {
      const { data, error } = await sb.rpc('kiosk_receipt_choice', { p_kind: kind, p_id: id, p_issue: issue });
      if (error || !data.ok) throw error || new Error(data.code);
      S.receipts = data.receipts || [];
    } catch (e) {
      return toast('연결이 끊겼어요. 다시 눌러 주세요.', true);
    }
    if (!issue) {
      S.upload = null;
      if (S.flow === 'snack') { go('done', false); return; }
      go('done', false);
      return;
    }
    S.upload = 'busy';
    go('done', false);
    upload();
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
    } catch (e) {
      S.upload = 'fail';
    }
    if (S.screen === 'done') {
      render();
      if (S.upload === 'ok') { beep('ok'); say(S.flow === 'movie' ? '예매가 완료되었어요. 즐거운 영화 관람 되세요!' : '구매가 완료되었어요. 맛있게 드세요!'); }
      else { beep('bad'); say('영수증을 저장하지 못했어요. 다시 시도를 눌러 주세요.'); }
    }
  }
  async function saveImage() {
    const el = document.querySelector('.paper.ticket');
    if (!el || !window.html2canvas) return toast('사진으로 저장할 수 없어요.', true);
    try {
      const canvas = await html2canvas(el, { backgroundColor: '#ffffff', scale: 2 });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${S.booking.booking_no}_영화티켓.png`;
      document.body.appendChild(a); a.click(); a.remove();
      toast('티켓 사진을 저장했어요.');
    } catch (e) { toast('사진으로 저장하지 못했어요.', true); }
  }

  /* ---------------- 이벤트 ---------------- */
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.tagName === 'A') return;
    const act = b.dataset.act, v = b.dataset.v, id = b.dataset.id;
    switch (act) {
      case 'home': beep(); goHome(); break;
      case 'back': back(); break;
      case 'tts':
        ttsOn = !ttsOn; try { localStorage.setItem('eroom-tts', ttsOn ? 'on' : 'off'); } catch (er) {}
        updateTtsBtn(); if (ttsOn) say('소리 안내를 켰어요.'); else speechSynthesis && speechSynthesis.cancel();
        break;
      case 'flow':
        beep(); S.flow = v; go('student');
        say('내 이름을 찾아서 눌러 주세요.');
        break;
      case 'ttab': beep(); S.teacherTab = v; render(); break;
      case 'pickStudent': {
        beep();
        S.student = C.students.find((s) => s.id === id);
        if (S.flow === 'movie') { go('movies'); say(`${S.student.name}, 반가워요. 보고 싶은 영화를 눌러 주세요.`); }
        else { go('snacks'); say(`${S.student.name}, 반가워요. 먹고 싶은 메뉴를 눌러 주세요.`); }
        break;
      }
      case 'openMovie': {
        beep();
        const m = C.movies.find((x) => x.id === id); if (!m) return;
        const r = RATING[m.rating] || RATING.ALL;
        modal(`<div class="modal"><div class="modal-movie"><div class="poster">${posterHTML(m)}<span class="rate" style="background:${r.color}">${r.label}</span></div>
          <div><h2>${esc(m.title)}</h2><p class="desc">${esc(m.description || '')}</p>
          <div class="info-line"><span class="rate" style="background:${r.color}">${r.label}</span>${r.text}</div>
          ${m.running_min ? `<div class="info-line">⏱ ${m.running_min}분</div>` : ''}
          <div class="info-line">🎟️ 1명 <b style="color:var(--gold);font-size:22px">${won(m.price)}원</b></div></div></div>
          <div class="modal-actions"><button class="big-btn ghost" data-act="closeModal">닫기</button><button class="big-btn" data-act="bookMovie" data-id="${m.id}">예매하기 ▶</button></div></div>`);
        say(`${m.title}. ${m.description || ''}`);
        break;
      }
      case 'closeModal': beep(); closeModal(); break;
      case 'bookMovie':
        beep(); S.movie = C.movies.find((x) => x.id === id); S.screenSel = null; go('screens'); say('상영관을 골라 주세요.');
        break;
      case 'pickScreen':
        beep(); S.screenSel = C.screens.find((x) => x.id === id); S.date = null; go('times'); say('영화 시간을 골라 주세요.');
        break;
      case 'pickDate': beep(); S.date = v; render(); break;
      case 'pickTime': {
        beep();
        const st = C.showtimes.find((x) => x.id === id);
        if (!st || new Date(st.starts_at).getTime() <= Date.now()) return toast('이 시간은 예매가 끝났어요.', true);
        await releaseAll();
        S.showtime = st; S.seatMap = null; S.token = uuid();
        go('seats');
        say('앉고 싶은 자리를 눌러 주세요. 다 고르면 결제하기를 눌러요.');
        refreshSeats();
        break;
      }
      case 'seat': tapSeat(v); break;
      case 'reseat':
        closeModal(); S.card = '';
        if (!S.token) S.token = uuid();
        S.history = S.history.filter((x) => x !== 'seats');
        S.screen = 'seats'; render(); refreshSeats();
        break;
      case 'toPay':
        beep();
        if (S.flow === 'movie' && !mySeats().length) return;
        S.card = ''; go('pay');
        say('멤버십 카드 번호를 누르고 결제하기를 눌러 주세요.');
        break;
      case 'key': pressKey(v); break;
      case 'doPay': doPay(); break;
      case 'cat': beep(); S.cat = v; render(); break;
      case 'addSnack': addSnack(id); break;
      case 'qty': {
        const c = S.cart.find((x) => x.id === id); if (!c) return;
        beep(); c.qty += Number(v);
        if (c.qty > 20) { c.qty = 20; toast('한 번에 20개까지 살 수 있어요.', true); }
        if (c.qty <= 0) S.cart = S.cart.filter((x) => x.id !== id);
        render(); break;
      }
      case 'delSnack': beep(); S.cart = S.cart.filter((x) => x.id !== id); render(); break;
      case 'toConfirm': beep(); go('confirm'); say('주문 내용을 확인해 주세요.'); break;
      case 'receipt': beep(); chooseReceipt(v === 'yes'); break;
      case 'retryUpload': beep(); upload(); break;
      case 'saveImage': saveImage(); break;
    }
  });

  /* ---------------- 자동 처음으로 ---------------- */
  let lastAct = Date.now(), idleWarn = false;
  let idleSec = 90;
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true }));
  function bump() { lastAct = Date.now(); }
  setInterval(() => {
    idleSec = Number(C.settings.idle_seconds) || 90;
    if (S.screen === 'home') return;
    if (S.upload === 'busy' || paying) { lastAct = Date.now(); return; }
    const idle = (Date.now() - lastAct) / 1000;
    if (!idleWarn && idle > idleSec) {
      idleWarn = true;
      let n = 10;
      msgModal('🙋', '아직 사용하고 있나요?', `<span class="count" id="idleCount">${n}</span><br>계속하려면 아래 버튼을 눌러 주세요.`, `<button class="big-btn" data-act="stay">네, 계속할게요</button>`);
      say('아직 사용하고 있나요? 계속하려면 버튼을 눌러 주세요.');
      const t = setInterval(() => {
        if (!idleWarn) return clearInterval(t);
        n--;
        const el = $('#idleCount'); if (el) el.textContent = n;
        if (n <= 0) { clearInterval(t); idleWarn = false; goHome(); }
      }, 1000);
    }
  }, 1000);
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="stay"]')) { idleWarn = false; lastAct = Date.now(); closeModal(); }
  });

  /* ---------------- 실시간 동기화 ---------------- */
  let catTimer;
  sb.channel('kiosk-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_updates' }, (p) => {
      const ch = p.new && p.new.channel;
      if (ch === 'catalog') { clearTimeout(catTimer); catTimer = setTimeout(() => loadCatalog().catch(() => {}), 400); }
      else if (S.showtime && ch === `showtime:${S.showtime.id}` && ['seats', 'pay'].includes(S.screen)) refreshSeats();
    })
    .subscribe();
  // 실시간 연결이 끊겨도 맞도록 주기적으로 확인
  setInterval(() => { if (['seats', 'pay'].includes(S.screen) && S.flow === 'movie') refreshSeats(); }, 12000);
  setInterval(() => { if (['home', 'student', 'movies', 'screens', 'times', 'snacks'].includes(S.screen)) loadCatalog().catch(() => {}); }, 60000);

  // 창을 닫을 때 잡아 둔 좌석 풀기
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
  updateTtsBtn();
  render();
  loadCatalog().catch(() => {
    main.innerHTML = `<section class="screen"><div class="empty">⚠️ 영화관 정보를 불러오지 못했어요.<br>인터넷 연결을 확인해 주세요.<br><br><button class="big-btn" onclick="location.reload()">다시 불러오기</button></div></section>`;
  });
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
})();
