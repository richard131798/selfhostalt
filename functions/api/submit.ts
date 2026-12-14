import { json, type Env } from './_auth';
import { loadPaymentProviders } from './_payments';

let subRefMigrated = false;

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const body = (await context.request.json()) as Record<string, string>;
    const toolName = (body.tool_name || '').trim().slice(0, 100);
    const websiteUrl = (body.website_url || '').trim().slice(0, 250);
    const sourceUrl = (body.source_url || '').trim().slice(0, 250);
    const category = (body.category || 'General').trim().slice(0, 80);
    const description = (body.description || '').trim().slice(0, 500);
    const contactEmail = (body.contact_email || '').trim().slice(0, 120);
    const plan = body.plan === 'featured' ? 'featured' : 'free';
    const referrer = (body.referrer || '').trim().slice(0, 200);
    const sid = String(body.sid || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
    const country = context.request.headers.get('CF-IPCountry') || '';

    if (!toolName || !websiteUrl || !contactEmail) {
      return json({ ok: false, error: 'Tool name, website URL, and email are required.' }, 400);
    }

    let featuredPrice = 99;

    if (context.env.DB) {
      if (!subRefMigrated) {
        try { await context.env.DB.prepare("ALTER TABLE submissions ADD COLUMN referrer TEXT DEFAULT ''").run(); } catch {}
        try { await context.env.DB.prepare("ALTER TABLE events ADD COLUMN sid TEXT DEFAULT ''").run(); } catch {}
        subRefMigrated = true;
      }

      const priceRow = await context.env.DB.prepare("SELECT value FROM settings WHERE key = 'featured_price_usd'").first();
      if (priceRow?.value && Number(priceRow.value) > 0) featuredPrice = Number(priceRow.value);

      const providers = await loadPaymentProviders(context.env.DB);
      const activeList = providers.filter((p) => p.enabled && p.checkoutUrl);
      const chosenObj =
        activeList.find((p) => p.id === body.payment_provider) ||
        activeList.find((p) => p.is_primary) ||
        activeList[0];
      const chosen = chosenObj ? chosenObj.id : 'stripe';
      const checkoutUrl = chosenObj ? chosenObj.checkoutUrl : '';

      const amount = plan === 'featured' ? featuredPrice : 0;
      let inserted: any;
      try {
        inserted = await context.env.DB.prepare(
          'INSERT INTO submissions (tool_name, website_url, source_url, category, description, contact_email, plan, amount_usd, status, referrer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
          .bind(toolName, websiteUrl, sourceUrl, category, description, contactEmail, plan, amount, 'pending', referrer)
          .run();
      } catch {
        inserted = await context.env.DB.prepare(
          'INSERT INTO submissions (tool_name, website_url, source_url, category, description, contact_email, plan, amount_usd, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
          .bind(toolName, websiteUrl, sourceUrl, category, description, contactEmail, plan, amount, 'pending')
          .run();
      }

      if (plan === 'featured') {
        try {
          await context.env.DB.prepare(
            "INSERT INTO events (type, path, partner, referrer, country, sid) VALUES ('checkout_click', '/submit', ?, ?, ?, ?)"
          )
            .bind(toolName.slice(0, 64), referrer, country, sid)
            .run();
        } catch {}
      }

      return json({
        ok: true,
        id: inserted.meta?.last_row_id,
        plan,
        provider: chosen,
        checkoutUrl: plan === 'featured' ? checkoutUrl : null,
      });
    }

    return json({ ok: false, error: 'Database not configured.' }, 500);
  } catch (e: any) {
    return json({ ok: false, error: e?.message || 'Submission failed.' }, 500);
  }
};
