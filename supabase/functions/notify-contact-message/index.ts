import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const TO_EMAIL = "vickywise27@gmail.com";
const FROM_EMAIL = "BigV Portfolio <onboarding@resend.dev>";
const ADMIN_URL = "https://bigv-seven.vercel.app/admin";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch] || ch));
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Connection": "keep-alive" }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!resendKey) return json({ error: "RESEND_API_KEY secret is not configured" }, 503);
  if (!supabaseUrl || !serviceKey) return json({ error: "Missing Supabase env" }, 500);

  let messageId = "";
  try {
    const body = await req.json();
    messageId = String(body?.message_id ?? body?.record?.id ?? "").trim();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  if (!UUID_RE.test(messageId)) return json({ error: "Invalid message_id" }, 400);

  const dbHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json"
  };
  const rowUrl = `${supabaseUrl}/rest/v1/contact_messages?id=eq.${encodeURIComponent(messageId)}`;

  // Atomically claim the row so each inquiry sends at most one email
  const claimRes = await fetch(`${rowUrl}&notified_at=is.null`, {
    method: "PATCH",
    headers: { ...dbHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ notified_at: new Date().toISOString() })
  });

  if (!claimRes.ok) {
    const detail = await claimRes.text();
    return json({ error: "Failed to query message", detail }, 502);
  }

  const rows = await claimRes.json();
  const msg = Array.isArray(rows) ? rows[0] : null;
  if (!msg) return json({ ok: true, skipped: true });

  const subject = `New BigV inquiry: ${msg.service} — ${msg.name}`;
  const textBody = [
    "You have a new message on your BigV portfolio.",
    "",
    `Name: ${msg.name}`,
    `Email: ${msg.email}`,
    `Service: ${msg.service}`,
    "",
    "Message:",
    msg.message,
    "",
    `Open Admin Inbox: ${ADMIN_URL}`
  ].join("\n");

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #0a0a0a; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e5e5e5; border-radius: 14px;">
      <p style="font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #6a6a6a; margin: 0 0 8px;">BigV Portfolio Inquiry</p>
      <h2 style="margin: 0 0 18px; font-size: 22px; letter-spacing: -0.02em;">${esc(msg.service)}</h2>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #6a6a6a; width: 90px;">From</td><td style="padding: 6px 0;"><strong>${esc(msg.name)}</strong></td></tr>
        <tr><td style="padding: 6px 0; color: #6a6a6a;">Email</td><td style="padding: 6px 0;"><a href="mailto:${esc(msg.email)}" style="color: #0a0a0a;">${esc(msg.email)}</a></td></tr>
        <tr><td style="padding: 6px 0; color: #6a6a6a;">Service</td><td style="padding: 6px 0;">${esc(msg.service)}</td></tr>
      </table>
      <div style="background: #f5f5f5; border: 1px solid #e5e5e5; border-radius: 10px; padding: 14px 16px; white-space: pre-wrap; font-size: 15px; line-height: 1.55; margin-bottom: 20px;">${esc(msg.message)}</div>
      <a href="${ADMIN_URL}" style="display: inline-block; background: #0a0a0a; color: #ffffff; text-decoration: none; padding: 11px 20px; border-radius: 99px; font-size: 14px; font-weight: 600;">Open Admin Inbox &rarr;</a>
      <p style="color: #6a6a6a; font-size: 12px; margin: 18px 0 0;">Tip: Hit Reply in Gmail to respond directly to ${esc(msg.name)}.</p>
    </div>
  `;

  const emailRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: [TO_EMAIL],
      reply_to: msg.email,
      subject,
      text: textBody,
      html: htmlBody
    })
  });

  if (!emailRes.ok) {
    // Release claim so a retry can deliver it once the issue is fixed
    await fetch(rowUrl, {
      method: "PATCH",
      headers: dbHeaders,
      body: JSON.stringify({ notified_at: null })
    });
    const detail = await emailRes.text();
    return json({ error: "Resend rejected email", detail }, 502);
  }

  const sent = await emailRes.json();
  return json({ ok: true, id: sent?.id ?? null });
});
