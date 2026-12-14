import { json, createSessionCookie, clearSessionCookie, type Env } from '../_auth';

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const body = (await context.request.json().catch(() => ({}))) as { password?: string };
    const expected = context.env.ADMIN_PASSWORD || '';
    if (!expected || !body.password || body.password !== expected) {
      return json({ ok: false, error: 'Invalid admin password.' }, 401);
    }
    const cookie = await createSessionCookie(context.env.SESSION_SECRET || 'fallback_dev_secret');
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  } catch {
    return json({ ok: false, error: 'Login error.' }, 400);
  }
};

export const onRequestDelete = async () => {
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
};
