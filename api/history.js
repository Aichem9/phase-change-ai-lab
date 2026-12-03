import { handler, rpc, readToken, getClassById, classAi } from './_lib.js';

export default handler(async (body) => {
  const t = readToken(body.token, 's');
  const [hist, c] = await Promise.all([rpc('pc_api_my_history', { p_sid: t.sid }), getClassById(t.cid)]);
  const ai = classAi(c);
  const used = (hist?.reflections || []).filter(r => Date.now() - new Date(r.created_at).getTime() < 24 * 3600 * 1000).length;
  return { ...hist, title: c.title, ai: { ready: Boolean(ai.enabled && ai.apiKey), enabled: ai.enabled, remaining: Math.max(0, ai.limit - used), limit: ai.limit } };
});
