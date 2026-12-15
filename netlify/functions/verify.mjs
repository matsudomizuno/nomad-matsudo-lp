// 本人確認（方式イ）の受付。ゲストのスマホから届いた内容に送信元IPを付けて、
// checkin@ の Apps Script（判定と保存の本体）へ中継する。合言葉は環境変数 VERIFY_SHARED_SECRET。
// URLは公開しても困らない（合言葉が無い送信は Apps Script 側で拒否する）。差し替えたいときは環境変数で上書きする。
const GAS_URL = process.env.VERIFY_GAS_URL ||
  'https://script.google.com/macros/s/AKfycby8FZlKGEZ3byWibRLpDdkNq2jhG4QFDNwxrykjLK3W58yOUyDdp2RH2N2ldJQLo9QF/exec';

export default async (req, context) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  const secret = process.env.VERIFY_SHARED_SECRET;
  if (!secret || !GAS_URL) return Response.json({ ok: false, error: 'not configured' }, { status: 500 });

  let body;
  try { body = await req.json(); } catch { return Response.json({ ok: false, error: 'bad request' }, { status: 400 }); }
  if (!/^TF\d{3}$/.test(String(body.room || ''))) return Response.json({ ok: false, error: 'bad room' }, { status: 400 });
  if (!['check', 'submit', 'status', 'beacon'].includes(body.action)) return Response.json({ ok: false, error: 'bad action' }, { status: 400 });

  const payload = {
    action: body.action,
    room: body.room,
    name: body.name,
    face: body.face,
    passport: body.passport,
    geo: body.geo,
    capturedAt: body.capturedAt,
    key: typeof body.key === 'string' ? body.key.slice(0, 60) : undefined, // 見張り端末（beacon.html）の鍵
    id: typeof body.id === 'string' ? body.id.slice(0, 40) : undefined,
    secret,
    ip: context.ip,
    ua: req.headers.get('user-agent') || ''
  };
  const res = await fetch(GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    redirect: 'follow'
  });
  const text = await res.text();
  try {
    return Response.json(JSON.parse(text));
  } catch {
    return Response.json({ ok: false, error: 'upstream' }, { status: 502 });
  }
};

export const config = { path: '/api/verify' };
