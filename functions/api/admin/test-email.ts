import { isAuthenticated, json, type Env } from '../_auth';

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  const body = (await context.request.json().catch(() => ({}))) as { to?: string };
  const to = String(body.to || '').trim();
  if (!to || !to.includes('@')) {
    return json({ ok: false, error: '请输入有效的收件邮箱地址。' }, 400);
  }

  const settings: Record<string, string> = {};
  if (context.env.DB) {
    const rows = await context.env.DB.prepare('SELECT key, value FROM settings').all();
    for (const row of rows.results || []) {
      settings[row.key] = row.value;
    }
  }

  const apiKey = (settings.resend_api_key_override || '').trim() || context.env.RESEND_API_KEY || '';
  if (!apiKey) {
    return json({ ok: false, error: '未配置 RESEND_API_KEY（请绑定 Worker Secret 或在下方填写覆盖 Key）。' }, 400);
  }
  const from = (settings.resend_from || '').trim() || 'SelfHostAlt <hello@selfhostalt.com>';

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: '[Test] SelfHostAlt Resend 发信测试成功',
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
        <h3 style="margin:0 0 8px;color:#0f172a;">Resend 发信配置正常 ✓</h3>
        <p style="font-size:14px;color:#475569;line-height:1.6;">这是一封来自 <strong>SelfHostAlt</strong> 管理后台的测试邮件，用于验证独立域名发信通道工作正常。</p>
        <p style="font-size:12px;color:#94a3b8;">From: ${from}</p>
      </div>`,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    return json({ ok: false, error: data.message || `Resend HTTP ${res.status}` }, 502);
  }
  return json({ ok: true, id: data.id || '' });
};
