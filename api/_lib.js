// 공용 도우미: Supabase RPC, 서명 토큰, 암호화, Claude API 호출
import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const env = (k) => {
  const v = process.env[k];
  if (!v) throw new HttpError(500, `서버 설정(${k})이 비어 있습니다.`);
  return v;
};

export async function rpc(fn, args) {
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_KEY'), Authorization: `Bearer ${env('SUPABASE_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_secret: env('APP_SECRET'), ...args })
  });
  const text = await res.text();
  if (!res.ok) {
    console.error('rpc error', fn, res.status, text.slice(0, 300));
    throw new HttpError(502, '데이터베이스 요청에 실패했습니다.');
  }
  return text ? JSON.parse(text) : null;
}

// ---------- 서명 토큰 (학생: r='s', 교사: r='t') ----------
const sign = (data) => crypto.createHmac('sha256', env('SESSION_SECRET')).update(data).digest('base64url');

export function makeToken(payload, hours = 12) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + hours * 3600 * 1000 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readToken(token, role) {
  const fail = role === 't' ? '교사 접속이 끝났습니다. 다시 들어와 주세요.' : '다시 수업 코드로 들어와 주세요.';
  if (typeof token !== 'string' || !token.includes('.')) throw new HttpError(401, fail);
  const [body, sig] = token.split('.');
  const good = sign(body);
  if (!sig || sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) throw new HttpError(401, fail);
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (p.r !== role || Date.now() > p.exp) throw new HttpError(401, fail);
  return p;
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export const hashPw = (pw, salt = crypto.randomBytes(16).toString('base64url')) =>
  `${salt}.${crypto.scryptSync(String(pw), salt, 32).toString('base64url')}`;
export const checkPw = (pw, stored) => Boolean(stored) && safeEqual(hashPw(pw, String(stored).split('.')[0]), stored);

// ---------- 요청 처리 ----------
export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  return raw ? JSON.parse(raw) : {};
}

export function handler(fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST만 받습니다.' }); return; }
    try {
      const out = await fn(await readBody(req), req);
      res.status(200).json(out);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e);
      res.status(status).json({ error: e.status ? e.message : '서버 오류가 발생했습니다.' });
    }
  };
}

export const clean = (s, n) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, n);

// ---------- 수업 정보 ----------
export async function getClassById(id) {
  const c = await rpc('pc_api_class_get_by_id', { p_id: id });
  if (!c) throw new HttpError(404, '수업을 찾을 수 없습니다. 선생님께 확인해 주세요.');
  return c;
}

export const MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'];
const aesKey = () => crypto.createHash('sha256').update(`${env('SESSION_SECRET')}:anthropic-key`).digest();

export function encryptText(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', aesKey(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64url')).join('.');
}

export function decryptText(blob) {
  try {
    const [iv, tag, enc] = String(blob).split('.').map(s => Buffer.from(s, 'base64url'));
    const d = crypto.createDecipheriv('aes-256-gcm', aesKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
  } catch (_) { return null; }
}

export function classAi(c) {
  const apiKey = c.anthropic_key_enc ? decryptText(c.anthropic_key_enc) : null;
  return {
    apiKey,
    keyHint: apiKey ? `…${apiKey.slice(-4)}` : '',
    enabled: c.ai_enabled !== false,
    model: MODELS.includes(c.ai_model) ? c.ai_model : MODELS[0],
    limit: Math.min(100, Math.max(1, Number(c.feedback_limit) || 10))
  };
}

export async function callClaude({ apiKey, model, system, user, maxTokens = 700 }) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] })
  });
  if (!resp.ok) {
    const t = (await resp.text()).slice(0, 300);
    console.error('anthropic', resp.status, t);
    const why = resp.status === 401 ? 'API 키가 올바르지 않습니다.'
      : resp.status === 429 ? '요청이 많거나 사용 한도에 걸렸습니다.'
      : resp.status === 404 ? '선택한 모델을 쓸 수 없습니다.'
      : resp.status === 400 && /credit/i.test(t) ? 'API 크레딧이 부족합니다.'
      : `Claude API 오류(${resp.status})`;
    throw new HttpError(502, why);
  }
  const data = await resp.json();
  return (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
}
