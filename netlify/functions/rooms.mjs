// 空室検索（トップの検索欄）：部屋ごとの空きと、清掃費・サービス費込みの合計を返す。
// Beds24の予約ページ自身が使っている公開の窓口を中継する（認証なし・公式仕様書にはない）。
// 取れないときは 502 を返し、画面側はBeds24の一覧へのリンクを出す。
// 部屋を増減したら ROOMS を直す（部屋ID → 施設ID。index.html の予約リンクの propid と対応）。
const ROOMS = { 521227: '247512', 521221: '247506', 521225: '247510', 521229: '247514', 521226: '247511' };
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

async function ask(start, nights, guests) {
  const q = new URLSearchParams({ ci: iso(start), co: iso(start + nights * DAY), na: guests, nc: 0, pt: 1, la: 'en', cu: '' });
  const res = await fetch('https://beds24.com/api/ajax/getroomprice.php?' + q, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'or=' + encodeURIComponent(JSON.stringify(Object.keys(ROOMS).map((id) => 'roomprice-1-' + id))),
    signal: AbortSignal.timeout(7000)
  });
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('unexpected response');
  const out = {};
  for (const r of rows) {
    const prop = ROOMS[r.roomid];
    if (!prop) continue;
    const warn = String(r.warn || '');
    const min = warn.match(/minimum\D*(\d+)/i);
    if (r.roomprice > 0 && !warn) out[prop] = { state: 'free', total: Math.round(r.roomprice) };
    else if (min) out[prop] = { state: 'min', min: +min[1] };
    else out[prop] = { state: /occupancy/i.test(warn) ? 'capacity' : 'full' };
  }
  if (Object.keys(out).length !== Object.keys(ROOMS).length) throw new Error('missing rooms');
  return out;
}

export default async (req) => {
  const p = new URL(req.url).searchParams;
  const checkin = p.get('checkin') || '';
  const start = /^\d{4}-\d{2}-\d{2}$/.test(checkin) ? Date.parse(checkin + 'T00:00:00Z') : NaN;
  const nights = Number(p.get('nights')), guests = Number(p.get('guests'));
  const today = Date.parse(iso(Date.now() + 9 * 3600000) + 'T00:00:00Z');  // 日本の今日
  if (!(start >= today - DAY && start <= today + 730 * DAY) || iso(start) !== checkin ||
      !Number.isInteger(nights) || nights < 1 || nights > 180 ||
      !Number.isInteger(guests) || guests < 1 || guests > 8) {
    return Response.json({ ok: false, error: 'bad request' }, { status: 400 });
  }
  try {
    const rooms = await ask(start, nights, guests);
    // Beds24は満室の部屋にも「最低○泊」を返すので、その泊数で本当に空いているかを確かめる
    const mins = Object.values(rooms).filter((r) => r.state === 'min').map((r) => r.min);
    if (mins.length) {
      const more = {};
      await Promise.all([...new Set(mins)].map(async (n) => { more[n] = await ask(start, n, guests); }));
      for (const [prop, r] of Object.entries(rooms)) {
        if (r.state === 'min' && more[r.min][prop].state !== 'free') rooms[prop] = { state: 'full' };
      }
    }
    return Response.json({ ok: true, rooms }, {
      headers: { 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': 'public, s-maxage=60', 'Netlify-Vary': 'query' }
    });
  } catch {
    return Response.json({ ok: false, error: 'upstream' }, { status: 502 });
  }
};

export const config = { path: '/api/rooms' };
