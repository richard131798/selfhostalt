import { json, isAuthenticated, type Env } from '../_auth';

export const onRequestPatch = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  const db = context.env.DB;
  const body = (await context.request.json().catch(() => ({}))) as { id?: number; status?: string };
  const allowed = new Set(['pending', 'paid', 'approved', 'rejected']);
  if (!body.id || !body.status || !allowed.has(body.status)) {
    return json({ ok: false, error: 'Invalid id or status' }, 400);
  }
  await db.prepare('UPDATE submissions SET status = ? WHERE id = ?').bind(body.status, body.id).run();
  return json({ ok: true });
};

export const onRequestDelete = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  const db = context.env.DB;
  const url = new URL(context.request.url);
  const id = Number(url.searchParams.get('id'));
  if (!id) return json({ ok: false, error: 'Missing id' }, 400);
  await db.prepare('DELETE FROM submissions WHERE id = ?').bind(id).run();
  return json({ ok: true });
};
