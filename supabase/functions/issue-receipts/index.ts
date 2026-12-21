import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

// ---------- helpers ----------
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const won = (n: number) => Number(n || 0).toLocaleString('ko-KR');
const kst = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`,
    time: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`,
    full: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`,
    dow: ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()],
  };
};

// Code 128-B
const C128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
function barcodeModules(text: string): number[] {
  const vals = [104];
  for (const ch of text) vals.push(Math.min(Math.max(ch.charCodeAt(0) - 32, 0), 94));
  let sum = 104;
  for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
  vals.push(sum % 103);
  vals.push(106);
  const widths: number[] = [];
  for (const v of vals) for (const w of C128[v]) widths.push(Number(w));
  return widths; // alternating bar, space, bar...
}
function barcodeHtml(text: string) {
  const w = barcodeModules(text.replace(/[^\x20-\x7e]/g, ''));
  const unit = 1.6;
  const cells = w
    .map((m, i) => `<td width="${(m * unit).toFixed(1)}" style="width:${(m * unit).toFixed(1)}px;height:46px;padding:0;${i % 2 === 0 ? 'background:#000;' : 'background:#fff;'}" bgcolor="${i % 2 === 0 ? '#000000' : '#ffffff'}"></td>`)
    .join('');
  return `<table cellspacing="0" cellpadding="0" align="center" style="border-collapse:collapse;margin:8px auto 2px;"><tr>${cells}</tr></table>
  <p style="text-align:center;font-size:10px;letter-spacing:2px;margin:0;">${esc(text)}</p>`;
}

const dash = '<p style="margin:6px 0;color:#000;font-size:11px;white-space:nowrap;overflow:hidden;">- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -</p>';
const page = (inner: string) => `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>body{font-family:'Noto Sans KR','Malgun Gothic',sans-serif;color:#000;margin:0;}
td{font-size:12px;vertical-align:top;} .wrap{width:300px;margin:20px auto;border:1px solid #bbb;padding:18px 20px;}</style>
</head><body><div class="wrap">${inner}</div></body></html>`;
const row = (k: string, v: string) =>
  `<tr><td style="width:78px;font-size:13px;">${esc(k)}</td><td style="width:14px;font-size:13px;">:</td><td style="font-size:13px;">${esc(v)}</td></tr>`;

function peopleText(bk: any) {
  const a = bk.adults || 0, c = bk.children || 0;
  if (!a && !c) return `${bk.people}명`;
  return [a ? `성인 ${a}명` : '', c ? `어린이 ${c}명` : ''].filter(Boolean).join(', ');
}
function bookingItems(bk: any) {
  const a = bk.adults || 0, c = bk.children || 0;
  if (!a && !c) return [{ name: `영화관람권(${bk.screen_name})`, price: bk.unit_price, qty: bk.people, amount: bk.amount }];
  const out: any[] = [];
  if (a) out.push({ name: `일반(성인) ${bk.screen_name}`, price: bk.unit_price, qty: a, amount: bk.unit_price * a });
  if (c) out.push({ name: `어린이 ${bk.screen_name}`, price: bk.child_price, qty: c, amount: bk.child_price * c });
  return out;
}

function ticketHtml(bk: any, set: Record<string, any>) {
  const buy = kst(bk.created_at), show = kst(bk.starts_at);
  return page(`
  <p style="text-align:center;font-size:26px;font-weight:bold;margin:0;">${esc(set.cinema_name || 'EROOM CINEMA')}</p>
  <p style="text-align:center;font-size:24px;font-weight:bold;margin:4px 0 0;">영화입장권</p>
  ${dash}
  <table cellspacing="0" cellpadding="1">${row('구매일시', buy.full)}${row('예매번호', bk.booking_no)}</table>
  ${dash}
  <p style="font-size:20px;font-weight:bold;margin:8px 0 6px;">${esc(bk.movie_title)}</p>
  <table cellspacing="0" cellpadding="2">
    ${row('상영날짜', `${show.date} (${show.dow})`)}
    ${row('상영시간', show.time)}
    ${row('상영관', bk.screen_name)}
    ${row('좌석번호', (bk.seats || []).join(', '))}
    ${row('관람인원', peopleText(bk))}
    ${row('관람객', bk.student_name)}
  </table>
  ${dash}
  <table cellspacing="0" cellpadding="0" width="100%"><tr>
    <td style="font-size:15px;font-weight:bold;">총 결제금액 :</td>
    <td style="font-size:22px;font-weight:bold;text-align:right;" align="right">${won(bk.total)}원</td></tr></table>
  ${dash}
  <p style="text-align:center;font-size:14px;margin:8px 0 0;">${esc(set.ticket_message || '즐거운 영화 관람 되세요!')}</p>
  <p style="text-align:center;font-size:13px;margin:2px 0 0;">상영 시작 10분 전까지 입장해 주세요.</p>
  <p style="text-align:center;font-size:14px;margin:2px 0 4px;">${esc(set.cinema_name || 'EROOM CINEMA')}</p>
  ${barcodeHtml(String(bk.booking_no).replace('-', ''))}`);
}

function receiptHtml(opts: { pickup?: string; no: string; at: string; items: { name: string; price: number; qty: number; amount: number }[]; discount: number; total: number; last4: string; title?: string }, set: Record<string, any>) {
  const t = kst(opts.at);
  const items = opts.items
    .map((it, i) => `<tr><td style="width:22px;">${i + 1}</td><td>${esc(it.name)}</td>
      <td style="text-align:right;" align="right">${won(it.price)}</td>
      <td style="text-align:center;width:34px;" align="center">${it.qty}</td>
      <td style="text-align:right;width:58px;" align="right">${won(it.amount)}</td></tr>`)
    .join('');
  return page(`
  <p style="text-align:center;font-size:26px;font-weight:bold;margin:0;">${esc(set.cinema_name || 'EROOM CINEMA')}</p>
  <p style="text-align:center;font-size:18px;font-weight:bold;letter-spacing:6px;margin:4px 0 0;">영 수 증</p>
  <p style="text-align:center;font-size:12px;margin:2px 0 0;">${esc(set.address || '')}</p>
  ${dash}
  ${opts.pickup ? `<p style="text-align:center;font-size:14px;font-weight:bold;letter-spacing:2px;margin:2px 0 0;">주문번호</p>
  <p style="text-align:center;font-size:44px;font-weight:bold;margin:0 0 2px;line-height:1.1;">${esc(opts.pickup)}</p>${dash}` : ''}
  <table cellspacing="0" cellpadding="1">${row('판매일시', t.full)}${row('거래번호', opts.no)}${opts.title ? row('영화제목', opts.title) : ''}</table>
  ${dash}
  <table cellspacing="0" cellpadding="2" width="100%">
    <tr><td style="font-weight:bold;">NO</td><td style="font-weight:bold;">상품명</td>
    <td style="font-weight:bold;text-align:right;" align="right">단가</td>
    <td style="font-weight:bold;text-align:center;" align="center">수량</td>
    <td style="font-weight:bold;text-align:right;" align="right">금액</td></tr>
  </table>
  ${dash}
  <table cellspacing="0" cellpadding="2" width="100%">${items}</table>
  ${dash}
  <table cellspacing="0" cellpadding="1" width="100%">
    <tr><td style="font-size:13px;">할인금액</td><td style="font-size:13px;text-align:right;" align="right">${won(opts.discount)}</td></tr>
    <tr><td style="font-size:20px;font-weight:bold;">TOTAL</td><td style="font-size:22px;font-weight:bold;text-align:right;" align="right">${won(opts.total)}</td></tr>
  </table>
  ${dash}
  <table cellspacing="0" cellpadding="1">${row('결제수단', '멤버십 카드')}${row('카드번호', `****-****-****-${opts.last4}`)}${row('승인금액', `${won(opts.total)}원`)}</table>
  <p style="text-align:center;font-size:13px;margin:12px 0 2px;">${esc(set.receipt_message || 'EROOM CINEMA를 찾아주셔서 감사합니다!')}</p>
  ${barcodeHtml(opts.no.replace('-', ''))}`);
}

async function postToDrive(url: string, secret: string, fileName: string, html: string, subfolder: string) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret, fileName, html, subfolder }),
    redirect: 'follow',
  });
  const text = await res.text();
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error(`구글 응답을 읽을 수 없어요 (HTTP ${res.status}) ${text.slice(0, 120)}`); }
  if (!data.ok) throw new Error(data.error || 'upload_failed');
  return data as { ok: true; id: string; url: string };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  let body: any = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: 'bad_json' }, 400); }

  const { data: cfg, error: cfgErr } = await db.rpc('service_drive_config');
  if (cfgErr) return json({ ok: false, error: cfgErr.message }, 500);
  const settings: Record<string, any> = cfg.settings || {};

  // connection test (teachers only)
  if (body.action === 'test') {
    const jwt = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: u } = await db.auth.getUser(jwt);
    const { data: me } = u?.user ? await db.from('teachers').select('id').eq('id', u.user.id).maybeSingle() : { data: null };
    if (!me) return json({ ok: false, error: 'not_teacher' }, 403);
    if (!cfg.url) return json({ ok: false, error: '구글 드라이브 주소가 아직 등록되지 않았어요.' });
    const now = new Date().toISOString();
    try {
      const r = await postToDrive(cfg.url, cfg.secret, `연결테스트_${kst(now).full.replace(/[: ]/g, '')}.pdf`,
        page(`<p style="text-align:center;font-size:24px;font-weight:bold;">EROOM CINEMA</p><p style="text-align:center;">구글 드라이브 연결 테스트 성공</p><p style="text-align:center;">${kst(now).full}</p>${barcodeHtml('EROOMTEST')}`),
        '연결테스트');
      await db.rpc('service_drive_result', { p_ok: true, p_error: null });
      return json({ ok: true, url: r.url });
    } catch (e) {
      await db.rpc('service_drive_result', { p_ok: false, p_error: String((e as Error).message) });
      return json({ ok: false, error: String((e as Error).message) });
    }
  }

  const ids: string[] = Array.isArray(body.receipt_ids) ? body.receipt_ids.slice(0, 5) : [];
  if (!ids.length) return json({ ok: false, error: 'no_ids' }, 400);
  const { data: rows, error } = await db.from('receipts').select('*').in('id', ids);
  if (error) return json({ ok: false, error: error.message }, 500);

  const results: any[] = [];
  for (const rc of rows || []) {
    if (rc.status === 'uploaded') { results.push({ id: rc.id, kind: rc.kind, status: 'uploaded', url: rc.drive_url }); continue; }
    if (rc.attempts >= 10) { results.push({ id: rc.id, kind: rc.kind, status: 'failed', error: '재시도 횟수를 넘었어요. 선생님께 알려 주세요.' }); continue; }
    if (!cfg.url) {
      await db.from('receipts').update({ status: 'failed', error: '구글 드라이브가 아직 연결되지 않았어요.', attempts: rc.attempts + 1, updated_at: new Date().toISOString() }).eq('id', rc.id);
      results.push({ id: rc.id, kind: rc.kind, status: 'failed', error: 'drive_not_configured' });
      continue;
    }
    await db.from('receipts').update({ status: 'uploading', attempts: rc.attempts + 1, updated_at: new Date().toISOString() }).eq('id', rc.id);
    try {
      let html = '', at = '';
      if (rc.booking_id) {
        const { data: bk } = await db.from('bookings').select('*').eq('id', rc.booking_id).single();
        at = bk.created_at;
        html = rc.kind === 'ticket'
          ? ticketHtml(bk, settings)
          : receiptHtml({ no: bk.booking_no, at: bk.created_at, title: bk.movie_title,
              items: bookingItems(bk),
              discount: bk.discount, total: bk.total, last4: bk.card_last4 }, settings);
      } else {
        const { data: od } = await db.from('snack_orders').select('*').eq('id', rc.order_id).single();
        at = od.created_at;
        html = receiptHtml({ pickup: od.pickup_no, no: od.order_no, at: od.created_at, items: od.items, discount: od.discount, total: od.total, last4: od.card_last4 }, settings);
      }
      const r = await postToDrive(cfg.url, cfg.secret, rc.file_name, html, kst(at).date);
      await db.from('receipts').update({ status: 'uploaded', drive_file_id: r.id, drive_url: r.url, error: null, updated_at: new Date().toISOString() }).eq('id', rc.id);
      await db.rpc('service_drive_result', { p_ok: true, p_error: null });
      results.push({ id: rc.id, kind: rc.kind, status: 'uploaded', url: r.url });
    } catch (e) {
      const msg = String((e as Error).message || e).slice(0, 300);
      await db.from('receipts').update({ status: 'failed', error: msg, updated_at: new Date().toISOString() }).eq('id', rc.id);
      await db.rpc('service_drive_result', { p_ok: false, p_error: msg });
      results.push({ id: rc.id, kind: rc.kind, status: 'failed', error: msg });
    }
  }
  return json({ ok: results.every((r) => r.status === 'uploaded'), results });
});
