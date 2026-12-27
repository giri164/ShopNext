/**
 * Email sending through Brevo HTTPS or SMTP: verification codes and order emails.
 * In development, when the selected email provider is not configured, the message is printed to the
 * console instead, so sign-up can be tried without a mail account. In production a
 * missing mail configuration is an error.
 */
let transporter;

// Select a single delivery method. Keep SMTP as the default for local development.
const emailProvider = () => (process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase();
const isEmailConfigured = () => {
  if (emailProvider() === 'brevo') {
    return Boolean(process.env.BREVO_API_KEY?.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((process.env.BREVO_SENDER_EMAIL || '').trim()));
  }
  if (emailProvider() !== 'smtp') return false;
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
};

// Brevo uses HTTPS, so it works with hosts that block outbound SMTP.
const sendWithBrevo = async ({ to, subject, html, text }) => {
  const body = {
    sender: { name: 'ShopNest', email: process.env.BREVO_SENDER_EMAIL.trim() },
    to: [{ email: to }],
    subject,
    ...(html ? { htmlContent: html } : { textContent: text }),
  };
  let response;
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY.trim(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
  } catch {
    throw new Error('Brevo email request failed or timed out');
  }
  if (!response.ok) {
    // Never log the provider response body, recipient, OTP or API key here.
    throw new Error(`Brevo email request failed (HTTP ${response.status})`);
  }
  const result = await response.json().catch(() => ({}));
  return { messageId: result.messageId };
};

// Create the SMTP connection once and reuse it.
const getTransporter = () => {
  if (!transporter) {
    const nodemailer = require('nodemailer');
    const port = Number(process.env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

// Escape user-provided text before placing it in an HTML email.
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The shared HTML frame (brand header, card, footer) of every email.
const layout = (title, body) => `
<div style="background:#f5f3ff;padding:32px 12px;font-family:Arial,Helvetica,sans-serif;color:#1e1b4b">
  <div style="max-width:520px;margin:auto;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #ede9fe">
    <div style="background:linear-gradient(135deg,#1e1b4b,#4c1d95);padding:22px 28px;color:#ffffff;font-size:22px;font-weight:800">Shop<span style="color:#f9a8d4">Nest</span></div>
    <div style="padding:28px">
      <h1 style="margin:0 0 12px;font-size:20px">${escapeHtml(title)}</h1>
      ${body}
      <p style="margin-top:28px;font-size:12px;color:#6b6894">You received this email because of activity on your ShopNest account. If this wasn't you, you can ignore it.</p>
    </div>
  </div>
</div>`;

// Send one email, or print it in development.
const sendMail = async ({ to, subject, html, text }) => {
  if (!isEmailConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      const error = new Error('Email service is not configured. Please contact support.');
      error.statusCode = 503;
      error.expose = true;
      throw error;
    }
    console.log(`[email:dev] to=${to} subject="${subject}" ${text}`);
    return { dev: true };
  }
  if (emailProvider() === 'brevo') return sendWithBrevo({ to, subject, html, text });
  return getTransporter().sendMail({
    from: process.env.EMAIL_FROM || process.env.MAIL_FROM || `ShopNest <${process.env.SMTP_USER}>`,
    to,
    subject,
    html,
    text,
  });
};

// Wording for each kind of code email.
const OTP_COPY = {
  verify: { subject: 'Verify your ShopNest email', title: 'Confirm your email address', intro: 'Use this code to finish creating your ShopNest account.' },
  login: { subject: 'Your ShopNest login code', title: 'Your one-time login code', intro: 'Use this code to log in to ShopNest.' },
  reset: { subject: 'Reset your ShopNest password', title: 'Reset your password', intro: 'Use this code to set a new password for your ShopNest account.' },
};

// Email a 6-digit code.
const sendOtpEmail = (to, purpose, code, minutes) => {
  const copy = OTP_COPY[purpose];
  const html = layout(copy.title, `
      <p style="margin:0 0 20px;color:#4b4870">${copy.intro}</p>
      <div style="font-size:34px;letter-spacing:10px;font-weight:800;background:#f5f3ff;border:1px dashed #c4b5fd;border-radius:14px;padding:16px;text-align:center;color:#5b21b6">${code}</div>
      <p style="margin:18px 0 0;color:#4b4870">This code expires in ${minutes} minutes. Never share it with anyone, including ShopNest staff.</p>`);
  return sendMail({ to, subject: copy.subject, html, text: `${copy.intro} Code: ${code} (expires in ${minutes} minutes)` });
};

// Format an amount as Indian rupees.
const formatINR = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

// Email an order update (placed, shipped, delivered ...) with the item list and total.
const sendOrderEmail = (to, name, order, heading) => {
  const rows = order.items.map((i) => `<tr><td style="padding:8px 0">${escapeHtml(i.name)} × ${i.qty}</td><td style="padding:8px 0;text-align:right">${formatINR(i.price * i.qty)}</td></tr>`).join('');
  const html = layout(heading, `
      <p style="margin:0 0 16px;color:#4b4870">Hi ${escapeHtml(name)}, thanks for shopping with us. Order <b>#${String(order._id).slice(-8).toUpperCase()}</b>.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}
        <tr><td style="padding:12px 0;border-top:1px solid #ede9fe;font-weight:800">Total</td><td style="padding:12px 0;border-top:1px solid #ede9fe;text-align:right;font-weight:800">${formatINR(order.totalPrice)}</td></tr>
      </table>
      <p style="margin:16px 0 0;color:#4b4870">Payment: ${escapeHtml(order.payment?.method === 'COD' ? 'Cash on Delivery' : order.payment?.method || 'Online')}</p>
      <p style="margin:6px 0 0;color:#4b4870">Delivering to: ${escapeHtml(`${order.shippingAddress.address}, ${order.shippingAddress.city} ${order.shippingAddress.postalCode}`)}</p>`);
  return sendMail({ to, subject: `${heading} – #${String(order._id).slice(-8).toUpperCase()}`, html, text: `${heading}. Total ${formatINR(order.totalPrice)}` });
};

module.exports = { sendMail, sendOtpEmail, sendOrderEmail, isEmailConfigured };
