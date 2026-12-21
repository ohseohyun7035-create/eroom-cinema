/* EROOM CINEMA 공통 코드 (학생 키오스크 + 교사 관리자) */
window.EROOM = (() => {
  const SUPABASE_URL = 'https://gstvxbvjwuhlpzsyihtp.supabase.co';
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdzdHZ4YnZqd3VobHB6c3lpaHRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0MDc0ODIsImV4cCI6MjExMjk4MzQ4Mn0.usL-O7w2gfhccJxhaRzhK4YLkwgCKYe7hMBa3NDMgU4';

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, storageKey: 'eroom-cinema-auth' },
    realtime: { params: { eventsPerSecond: 5 } },
  });

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = (n) => Number(n || 0).toLocaleString('ko-KR');

  const parts = (iso) => {
    const d = new Date(iso);
    const f = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, weekday: 'short' });
    const o = {};
    f.formatToParts(d).forEach((p) => (o[p.type] = p.value));
    const hour = o.hour === '24' ? '00' : o.hour;
    return {
      y: o.year, m: o.month, d: o.day, H: hour, M: o.minute, S: o.second, w: o.weekday,
      date: `${o.year}-${o.month}-${o.day}`,
      time: `${hour}:${o.minute}`,
      full: `${o.year}-${o.month}-${o.day} ${hour}:${o.minute}:${o.second}`,
    };
  };
  const todayKST = () => parts(new Date().toISOString()).date;
  // "2026-12-16" + "10:00" (서울 시각) -> ISO
  const kstToISO = (date, time) => new Date(`${date}T${time}:00+09:00`).toISOString();
  const addDays = (date, n) => {
    const d = new Date(`${date}T12:00:00+09:00`);
    d.setUTCDate(d.getUTCDate() + n);
    return parts(d.toISOString()).date;
  };

  const uuid = () => {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };

  /* ---------- Code128-B 바코드 (SVG) ---------- */
  const C128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
  function barcodeSVG(text, height = 56) {
    const clean = String(text).replace(/[^\x20-\x7e]/g, '');
    let vals;
    if (/^\d+$/.test(clean) && clean.length >= 4 && clean.length % 2 === 0) {
      // 숫자만 있으면 Code128-C (두 자리씩 → 바코드가 짧고 굵어져 잘 읽혀요)
      vals = [105];
      for (let i = 0; i < clean.length; i += 2) vals.push(Number(clean.slice(i, i + 2)));
    } else {
      vals = [104];
      for (const ch of clean) vals.push(ch.charCodeAt(0) - 32);
    }
    let sum = vals[0];
    for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
    vals.push(sum % 103, 106);
    let x = 10, rects = '';
    let bar = true;
    for (const v of vals) for (const w of C128[v]) {
      const n = Number(w);
      if (bar) rects += `<rect x="${x}" y="0" width="${n}" height="${height}"/>`;
      x += n; bar = !bar;
    }
    const total = x + 10;
    return `<svg class="barcode" viewBox="0 0 ${total} ${height}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="바코드 ${esc(clean)}"><rect width="${total}" height="${height}" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
  }

  /* ---------- 한글 이름 → 영문 (국어의 로마자 표기법 + 흔한 성씨 표기) ---------- */
  const SURNAME = { 김: 'Kim', 이: 'Lee', 박: 'Park', 최: 'Choi', 정: 'Jung', 강: 'Kang', 조: 'Cho', 윤: 'Yoon', 장: 'Jang', 임: 'Lim', 한: 'Han', 오: 'Oh', 서: 'Seo', 신: 'Shin', 권: 'Kwon', 황: 'Hwang', 안: 'Ahn', 송: 'Song', 류: 'Ryu', 유: 'Yoo', 홍: 'Hong', 전: 'Jeon', 고: 'Ko', 문: 'Moon', 양: 'Yang', 손: 'Son', 배: 'Bae', 백: 'Baek', 허: 'Heo', 남: 'Nam', 심: 'Shim', 노: 'Noh', 하: 'Ha', 곽: 'Kwak', 성: 'Sung', 차: 'Cha', 주: 'Joo', 우: 'Woo', 구: 'Koo', 민: 'Min', 진: 'Jin', 나: 'Na', 지: 'Ji', 엄: 'Eom', 채: 'Chae', 원: 'Won', 천: 'Cheon', 방: 'Bang', 공: 'Kong', 현: 'Hyun', 함: 'Ham', 변: 'Byun', 염: 'Yeom', 여: 'Yeo', 추: 'Choo', 도: 'Do', 소: 'So', 석: 'Seok', 선: 'Sun', 설: 'Seol', 마: 'Ma', 길: 'Gil', 연: 'Yeon', 위: 'Wi', 표: 'Pyo', 명: 'Myung', 기: 'Ki', 반: 'Ban', 왕: 'Wang', 금: 'Keum', 옥: 'Ok', 육: 'Yook', 인: 'In', 맹: 'Maeng', 제: 'Je', 모: 'Mo', 탁: 'Tak', 국: 'Kook', 어: 'Eo', 은: 'Eun', 편: 'Pyeon', 용: 'Yong', 예: 'Ye', 경: 'Kyung', 봉: 'Bong', 사: 'Sa', 부: 'Boo', 황보: 'Hwangbo', 남궁: 'Namgung', 제갈: 'Jegal', 선우: 'Sunwoo', 독고: 'Dokgo', 사공: 'Sagong', 서문: 'Seomun' };
  const R_INI = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
  const R_MED = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
  const R_FIN = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
  function romanizeSyl(str) {
    let out = '';
    for (const ch of str) {
      const c = ch.charCodeAt(0) - 0xac00;
      if (c < 0 || c > 11171) { out += ch; continue; }
      const ini = Math.floor(c / 588), med = Math.floor((c % 588) / 28), fin = c % 28;
      let first = R_INI[ini];
      if (ini === 5 && out && /[lr]$/.test(out)) first = 'l';
      out += first + R_MED[med] + R_FIN[fin];
    }
    return out;
  }
  function romanizeName(name) {
    const n = String(name || '').replace(/\s/g, '');
    if (!/^[가-힣]{2,5}$/.test(n)) return '';
    let sur = n.length >= 4 && SURNAME[n.slice(0, 2)] ? n.slice(0, 2) : n[0];
    const given = n.slice(sur.length);
    const S = SURNAME[sur] || (romanizeSyl(sur).charAt(0).toUpperCase() + romanizeSyl(sur).slice(1));
    const g = romanizeSyl(given);
    return `${S} ${g.charAt(0).toUpperCase()}${g.slice(1)}`;
  }

  /* ---------- 화면용 티켓 / 영수증 ---------- */
  function ticketHTML(bk, set = {}) {
    const buy = parts(bk.created_at), show = parts(bk.starts_at);
    const name = set.cinema_name || 'EROOM CINEMA';
    return `<div class="paper ticket">
      <div class="p-title">${esc(name)}</div>
      <div class="p-sub">영화입장권</div>
      <div class="p-dash"></div>
      <div class="p-row"><span>구매일시</span><b>:</b><span>${buy.full}</span></div>
      <div class="p-row"><span>예매번호</span><b>:</b><span>${esc(bk.booking_no)}</span></div>
      <div class="p-dash"></div>
      <div class="p-movie">${esc(bk.movie_title)}</div>
      <div class="p-row"><span>상영날짜</span><b>:</b><span>${show.date} (${show.w})</span></div>
      <div class="p-row"><span>상영시간</span><b>:</b><span class="p-strong">${show.time}</span></div>
      <div class="p-row"><span>상영관</span><b>:</b><span class="p-strong">${esc(bk.screen_name)}</span></div>
      <div class="p-row"><span>좌석번호</span><b>:</b><span class="p-strong">${esc((bk.seats || []).join(', '))}</span></div>
      <div class="p-row"><span>관람인원</span><b>:</b><span>${peopleText(bk)}</span></div>
      <div class="p-row"><span>관람객</span><b>:</b><span>${esc(bk.student_name)}</span></div>
      <div class="p-dash"></div>
      <div class="p-total"><span>총 결제금액 :</span><strong>${won(bk.total)}원</strong></div>
      <div class="p-dash"></div>
      <div class="p-msg">${esc(set.ticket_message || '즐거운 영화 관람 되세요!')}<br><small>상영 시작 10분 전까지 입장해 주세요.</small><br>${esc(name)}</div>
      ${barcodeSVG(String(bk.booking_no).replace('-', ''))}
    </div>`;
  }

  function receiptHTML(o, set = {}) {
    const t = parts(o.at);
    const name = set.cinema_name || 'EROOM CINEMA';
    const rows = o.items.map((it, i) => `<tr><td>${i + 1}</td><td class="l">${esc(it.name)}</td><td>${won(it.price)}</td><td>${it.qty}</td><td>${won(it.amount)}</td></tr>`).join('');
    return `<div class="paper receipt">
      <div class="p-title">${esc(name)}</div>
      <div class="p-sub sm">영 수 증</div>
      <div class="p-addr">${esc(set.address || '')}</div>
      <div class="p-dash"></div>
      ${o.pickup ? `<div class="p-pickup"><span>주문번호</span><strong>${esc(o.pickup)}</strong></div><div class="p-dash"></div>` : ''}
      <div class="p-row"><span>판매일시</span><b>:</b><span>${t.full}</span></div>
      <div class="p-row"><span>거래번호</span><b>:</b><span>${esc(o.no)}</span></div>
      ${o.title ? `<div class="p-row"><span>영화제목</span><b>:</b><span>${esc(o.title)}</span></div>` : ''}
      <div class="p-dash"></div>
      <table class="p-table"><thead><tr><th>NO</th><th class="l">상품명</th><th>단가</th><th>수량</th><th>금액</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <div class="p-dash"></div>
      <div class="p-row2"><span>할인금액</span><span>${won(o.discount)}</span></div>
      <div class="p-total"><span>TOTAL</span><strong>${won(o.total)}</strong></div>
      <div class="p-dash"></div>
      <div class="p-row"><span>결제수단</span><b>:</b><span>멤버십 카드</span></div>
      <div class="p-row"><span>카드번호</span><b>:</b><span>****-****-****-${esc(o.last4)}</span></div>
      <div class="p-msg">${esc(set.receipt_message || 'EROOM CINEMA를 찾아주셔서 감사합니다!')}</div>
      ${barcodeSVG(String(o.no).replace('-', ''))}
    </div>`;
  }
  const peopleText = (bk) => {
    const a = bk.adults || 0, c = bk.children || 0;
    if (!a && !c) return `${bk.people}명`;
    return [a ? `성인 ${a}명` : '', c ? `어린이 ${c}명` : ''].filter(Boolean).join(', ');
  };
  const bookingItems = (bk) => {
    const a = bk.adults || 0, c = bk.children || 0;
    if (!a && !c) return [{ name: `영화관람권(${bk.screen_name})`, price: bk.unit_price, qty: bk.people, amount: bk.amount }];
    const out = [];
    if (a) out.push({ name: `일반(성인) ${bk.screen_name}`, price: bk.unit_price, qty: a, amount: bk.unit_price * a });
    if (c) out.push({ name: `어린이 ${bk.screen_name}`, price: bk.child_price, qty: c, amount: bk.child_price * c });
    return out;
  };
  const bookingReceipt = (bk) => ({ no: bk.booking_no, at: bk.created_at, title: bk.movie_title,
    items: bookingItems(bk), discount: bk.discount, total: bk.total, last4: bk.card_last4 });
  const snackReceipt = (od) => ({ pickup: od.pickup_no, no: od.order_no, at: od.created_at, items: od.items, discount: od.discount, total: od.total, last4: od.card_last4 });

  async function loadSettings() {
    const { data } = await sb.from('settings').select('*');
    const s = {};
    (data || []).forEach((r) => (s[r.key] = r.value));
    return s;
  }

  const RATING = { ALL: { label: 'ALL', text: '전체 관람가', color: '#2e9e4f' }, 12: { label: '12', text: '12세 관람가', color: '#e0a100' }, 15: { label: '15', text: '15세 관람가', color: '#e06a00' }, 19: { label: '19', text: '청소년 관람불가', color: '#d0302a' } };

  const posterHTML = (m) => m.poster_url
    ? `<img src="${esc(m.poster_url)}" alt="${esc(m.title)} 포스터" loading="lazy">`
    : `<div class="poster-fallback" style="background:linear-gradient(160deg, ${esc(m.poster_color || '#2b4c7e')}, #0b1226)"><span class="pf-icon">🎬</span><span class="pf-title">${esc(m.title)}</span></div>`;

  /* ---------- 좌석 배치 ----------
     layout 글자: S = 좌석, _ = 빈칸, | = 통로. 좌석 번호는 줄마다 왼쪽부터 1, 2, 3…
     layout 이 없으면 rows × cols 직사각형(통로 자동) */
  const EROOM_LAYOUT = [
    'SSSSSSSSSSSSSS|SSSSSSSSSSSSS', 'SSSSSSSSSSSSSS|SSSSSSSSSSSSS',
    '___SSSSSSSSSSS|SSSSSSSSSSSSS', '___SSSSSSSSSSS|SSSSSSSSSSSSS',
    'SSSSSSSSSSSSSS|SSSSSSSSSSSSS', 'SSSSSSSSSSSSSS|SSSSSSSSSSSSS', 'SSSSSSSSSSSSSS|SSSSSSSSSSSSS',
    'SSSSSSSSSSSSSS|SSSSSSSSSSSSS', 'SSSSSSSSSSSSSS|SSSSSSSSSSSSS', 'SSSSSSSSSSSSSS|SSSSSSSSSSSSS',
    'SSSSSSSSSSSSSS|SSSSSSSSSSSSS', '___SSSSSSSSSSS|_____SSSSSSSS', '___SSSSSSSSSSS|_____SSSSSSSS'];
  const EROOM_OBSTRUCTED = ['F14', 'G13', 'G14', 'H12', 'H13', 'H14', 'I11', 'I12', 'I13', 'I14', 'I15', 'I16',
    'J10', 'J11', 'J12', 'J13', 'J14', 'J15', 'J16', 'K8', 'K9', 'K10', 'K11', 'K12', 'K13', 'K14', 'K15', 'K16',
    'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11'];
  function seatRows(scr) {
    const out = [];
    if (scr.layout && scr.layout.length) {
      scr.layout.forEach((line, i) => {
        const L = String.fromCharCode(65 + i);
        let k = 0;
        const cells = [...line].map((ch) => ch === 'S' ? { t: 's', num: ++k, code: L + k } : ch === '|' ? { t: 'a' } : { t: 'g' });
        out.push({ label: L, cells });
      });
      return out;
    }
    const cols = scr.cols, ai = cols >= 10 ? [2, cols - 2] : cols >= 6 ? [Math.floor(cols / 2)] : [];
    for (let r = 1; r <= scr.rows; r++) {
      const L = String.fromCharCode(64 + r), cells = [];
      for (let c = 1; c <= cols; c++) { cells.push({ t: 's', num: c, code: L + c }); if (ai.includes(c)) cells.push({ t: 'a' }); }
      out.push({ label: L, cells });
    }
    return out;
  }
  const seatCount = (scr) => seatRows(scr).reduce((a, r) => a + r.cells.filter((c) => c.t === 's').length, 0);

  return { romanizeName, peopleText, seatRows, seatCount, EROOM_LAYOUT, EROOM_OBSTRUCTED, sb, SUPABASE_URL, SUPABASE_KEY, esc, won, parts, todayKST, kstToISO, addDays, uuid, barcodeSVG, ticketHTML, receiptHTML, bookingReceipt, snackReceipt, loadSettings, RATING, posterHTML };
})();
