import 'dotenv/config';
import express from 'express';
import { createTransport } from 'nodemailer';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "https://js.hcaptcha.com",
        "https://*.hcaptcha.com",
        // allow inline event handlers used by hcaptcha widget
        "'unsafe-inline'"
      ],
      styleSrc: ["'self'", "'unsafe-inline'"],
      frameSrc: ["https://newassets.hcaptcha.com", "https://*.hcaptcha.com"],
      connectSrc: ["'self'", "https://hcaptcha.com", "https://*.hcaptcha.com"],
      imgSrc: ["'self'", "data:", "https://*.hcaptcha.com"],
      fontSrc: ["'self'"],
    }
  }
}));

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

// Inject hCaptcha site key into the HTML before serving
let indexHtml;
try {
  indexHtml = readFileSync(join(__dirname, 'public', 'index.html'), 'utf-8')
    .replace('__HCAPTCHA_SITE_KEY__', process.env.HCAPTCHA_SITE_KEY || '');
} catch {
  indexHtml = '<h1>Site loading error</h1>';
}

app.get('/', (_req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(indexHtml);
});

app.use(express.static(join(__dirname, 'public')));

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions. Please try again in 15 minutes.' }
});

async function verifyHcaptcha(token) {
  const params = new URLSearchParams({
    secret: process.env.HCAPTCHA_SECRET_KEY || '',
    response: token
  });
  const res = await fetch('https://hcaptcha.com/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });
  const data = await res.json();
  return data.success === true;
}

function sanitize(str, maxLen = 500) {
  if (typeof str !== 'string') return '';
  return str.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

app.post('/contact', contactLimiter, async (req, res) => {
  const {
    name,
    company,
    email,
    industry,
    tools,
    message,
    website: honeypot,           // honeypot — bots fill this, humans don't
    'h-captcha-response': captchaToken
  } = req.body;

  // Silently discard honeypot triggers
  if (honeypot) {
    return res.json({ success: true });
  }

  if (!name || !company || !email || !message || !captchaToken) {
    return res.status(400).json({ error: 'Please fill in all required fields.' });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  try {
    const captchaValid = await verifyHcaptcha(captchaToken);
    if (!captchaValid) {
      return res.status(400).json({ error: 'Human verification failed. Please try again.' });
    }
  } catch {
    return res.status(500).json({ error: 'Verification service unavailable. Please try again.' });
  }

  const safeName     = sanitize(name, 100);
  const safeCompany  = sanitize(company, 100);
  const safeEmail    = email.trim().slice(0, 200);
  const safeIndustry = sanitize(industry, 100);
  const safeTools    = sanitize(tools, 200);
  const safeMessage  = sanitize(message, 1000);

  try {
    const transporter = createTransport({
      host:   process.env.SMTP_HOST,
      port:   parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });

    await transporter.sendMail({
      from:    `"OA4U2 Contact Form" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`,
      to:      process.env.CONTACT_EMAIL || 'contact@operationalai4u2.com',
      replyTo: safeEmail,
      subject: `New inquiry — ${safeName} @ ${safeCompany}`,
      text: [
        `Name:     ${safeName}`,
        `Company:  ${safeCompany}`,
        `Email:    ${safeEmail}`,
        `Industry: ${safeIndustry || 'not specified'}`,
        `Tools:    ${safeTools    || 'not specified'}`,
        '',
        'Message:',
        safeMessage
      ].join('\n'),
      html: `
        <table cellpadding="8" style="border-collapse:collapse;font-family:sans-serif;font-size:14px;color:#374151;">
          <tr><td style="font-weight:700;color:#6b7280;white-space:nowrap;">Name</td><td>${safeName}</td></tr>
          <tr><td style="font-weight:700;color:#6b7280;white-space:nowrap;">Company</td><td>${safeCompany}</td></tr>
          <tr><td style="font-weight:700;color:#6b7280;white-space:nowrap;">Email</td><td><a href="mailto:${safeEmail}">${safeEmail}</a></td></tr>
          <tr><td style="font-weight:700;color:#6b7280;white-space:nowrap;">Industry</td><td>${safeIndustry || '<em>not specified</em>'}</td></tr>
          <tr><td style="font-weight:700;color:#6b7280;white-space:nowrap;">Tools</td><td>${safeTools || '<em>not specified</em>'}</td></tr>
        </table>
        <h3 style="font-family:sans-serif;margin-top:24px;color:#111827;">Message</h3>
        <p style="font-family:sans-serif;font-size:14px;color:#374151;white-space:pre-wrap;max-width:600px;">${safeMessage}</p>
      `
    });

    return res.json({ success: true, message: "Thanks — we'll be in touch within one business day." });
  } catch (err) {
    console.error('Email send error:', err.message);
    return res.status(500).json({
      error: 'Failed to send your message. Please email us directly at contact@operationalai4u2.com'
    });
  }
});

app.get('*', (_req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(indexHtml);
});

app.listen(PORT, () => {
  console.log(`Operational AI 4u2 — listening on port ${PORT}`);
});
