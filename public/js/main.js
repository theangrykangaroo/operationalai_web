/* ─── Nav scroll behavior ────────────────────────────────────── */
const nav = document.getElementById('nav');

function updateNav() {
  nav.classList.toggle('scrolled', window.scrollY > 20);
}

window.addEventListener('scroll', updateNav, { passive: true });
updateNav();

/* ─── Hamburger / mobile menu ────────────────────────────────── */
const hamburger  = document.getElementById('hamburger');
const mobileMenu = document.getElementById('mobileMenu');

hamburger.addEventListener('click', () => {
  const open = hamburger.classList.toggle('open');
  hamburger.setAttribute('aria-expanded', String(open));
  mobileMenu.classList.toggle('open', open);
  mobileMenu.setAttribute('aria-hidden', String(!open));
});

// Close mobile menu when a link is clicked
mobileMenu.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => {
    hamburger.classList.remove('open');
    hamburger.setAttribute('aria-expanded', 'false');
    mobileMenu.classList.remove('open');
    mobileMenu.setAttribute('aria-hidden', 'true');
  });
});

/* ─── Textarea character counter ─────────────────────────────── */
const messageField = document.getElementById('message');
const charCount    = document.getElementById('charCount');

if (messageField && charCount) {
  messageField.addEventListener('input', () => {
    const n = messageField.value.length;
    charCount.textContent = n;
    charCount.style.color = n > 450 ? '#b91c1c' : '';
  });
}

/* ─── Contact form submission ─────────────────────────────────── */
const form      = document.getElementById('contactForm');
const submitBtn = document.getElementById('submitBtn');
const formError = document.getElementById('formError');
const formSuccess = document.getElementById('formSuccess');

function showError(msg) {
  formError.textContent = msg;
  formError.hidden = false;
  formSuccess.hidden = true;
}

function clearFeedback() {
  formError.hidden = true;
  formSuccess.hidden = true;
  formError.textContent = '';
}

function markFieldError(field, hasError) {
  field.classList.toggle('error', hasError);
}

if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFeedback();

    const name    = form.name.value.trim();
    const company = form.company.value.trim();
    const email   = form.email.value.trim();
    const message = form.message.value.trim();

    // Client-side validation
    let hasError = false;

    [
      [form.name,    !name],
      [form.company, !company],
      [form.email,   !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)],
      [form.message, !message]
    ].forEach(([field, invalid]) => {
      markFieldError(field, invalid);
      if (invalid) hasError = true;
    });

    if (hasError) {
      showError('Please fill in all required fields with valid information.');
      return;
    }

    // Get hCaptcha token
    let captchaToken = '';
    if (typeof hcaptcha !== 'undefined') {
      captchaToken = hcaptcha.getResponse();
      if (!captchaToken) {
        showError('Please complete the human verification below.');
        return;
      }
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
      const body = {
        name:    form.name.value.trim(),
        company: form.company.value.trim(),
        email:   form.email.value.trim(),
        industry: form.industry.value.trim(),
        tools:   form.tools.value.trim(),
        message: form.message.value.trim(),
        website: form.website.value,          // honeypot
        'h-captcha-response': captchaToken
      };

      const res  = await fetch('/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      const data = await res.json();

      if (res.ok && data.success) {
        form.reset();
        charCount.textContent = '0';
        formSuccess.hidden = false;
        if (typeof hcaptcha !== 'undefined') hcaptcha.reset();
      } else {
        showError(data.error || 'Something went wrong. Please try again or email us directly.');
        if (typeof hcaptcha !== 'undefined') hcaptcha.reset();
      }
    } catch {
      showError('Network error. Please try again or email us directly at contact@operationalai4u2.com');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send My Note';
    }
  });

  // Clear error state when user edits a field
  ['name', 'company', 'email', 'message'].forEach(fieldName => {
    const field = form[fieldName];
    if (field) {
      field.addEventListener('input', () => markFieldError(field, false));
    }
  });
}
