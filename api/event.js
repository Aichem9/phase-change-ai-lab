import { handler, rpc, readToken, HttpError } from './_lib.js';

const ACTS = ['act1', 'act2', 'act3'];

// 활동 기록은 작은 JSON만 받는다(깊이·길이 제한)
function tidy(v, depth = 0) {
  if (depth > 3) return null;
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  if (typeof v === 'string') return v.slice(0, 1500);
  if (Array.isArray(v)) return v.slice(0, 20).map(x => tidy(x, depth + 1));
  if (typeof v === 'object') {
    const o = {};
    Object.keys(v).slice(0, 30).forEach(k => { o[String(k).slice(0, 30)] = tidy(v[k], depth + 1); });
    return o;
  }
  return null;
}

export default handler(async (body) => {
  const t = readToken(body.token, 's');
  if (!ACTS.includes(body.activity)) throw new HttpError(400, '활동 이름이 올바르지 않습니다.');
  const data = tidy(body.data || {});
  if (JSON.stringify(data).length > 8000) throw new HttpError(400, '기록이 너무 깁니다.');
  const id = await rpc('pc_api_save_event', { p_sid: t.sid, p_activity: body.activity, p_data: data });
  return { id };
});
