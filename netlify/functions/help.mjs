// 困ったときの一次受付（/help）。送信元IPを付けて checkin@ の Apps Script（AIの回答・LINE連絡の本体）へ中継する。
// 合言葉は本人確認と同じ環境変数 VERIFY_SHARED_SECRET。
const GAS_URL = process.env.VERIFY_GAS_URL ||
  'https://script.google.com/macros/s/AKfycby8FZlKGEZ3byWibRLpDdkNq2jhG4QFDNwxrykjLK3W58yOUyDdp2RH2N2ldJQLo9QF/exec';
const cut = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export default async (req, context) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  const secret = process.env.VERIFY_SHARED_SECRET;
  if (!secret) return Response.json({ ok: false, error: 'not configured' }, { status: 500 });
  let b;
  try { b = await req.json(); } catch { return Response.json({ ok: false, error: 'bad request' }, { status: 400 }); }
  if (!['ask', 'staff', 'poll'].includes(b.step)) return Response.json({ ok: false, error: 'bad step' }, { status: 400 });
  try {
    const res = await fetch(GAS_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow',
      body: JSON.stringify({
        action: 'help', step: b.step, sid: cut(b.sid, 40), lang: cut(b.lang, 5), room: cut(b.room, 3),
        text: cut(b.text, 500), name: cut(b.name, 60), from: cut(b.from, 1), secret, ip: context.ip
      })
    });
    return Response.json(JSON.parse(await res.text()));
  } catch {
    return Response.json({ ok: false, error: 'upstream' }, { status: 502 });
  }
};

export const config = { path: '/api/help' };
