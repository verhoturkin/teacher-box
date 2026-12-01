// Settings generator (install.html): everything is made in the browser, nothing is sent anywhere.
// build() is pure and tested by scripts/site-install.test.mjs; the rest wires the form.

const INSTALLER = 'https://raw.githubusercontent.com/verhoturkin/teacher-box/main/scripts/install.sh';
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

// random(length): letters and digits, no modulo bias (bytes ≥ 248 are dropped).
export function random(length) {
  let out = '';
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < 248 && out.length < length) out += ALNUM[byte % 62];
    }
  }
  return out;
}

export function secrets() {
  const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  return { password: random(16), backupKey: key, livekitSecret: random(48) };
}

// domain(text): the host of whatever was typed (scheme, path, IDN → punycode), '' when empty,
// null when it is not a domain name the certificate can be issued for.
export function domain(text) {
  const raw = text.trim();
  if (!raw) return '';
  let host;
  try {
    host = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`).hostname;
  } catch {
    return null;
  }
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+(xn--[a-z0-9-]+|[a-z]{2,})$/.test(host) ? host : null;
}

// build({ target: 'vps' | 'env', domain, proxy, calls }, secrets): the VPS start-up script or the .env.
export function build(o, s) {
  if (o.target === 'vps') {
    const flags = ['--yes'];
    if (o.domain) flags.push('--domain', o.domain);
    if (o.domain && o.proxy) flags.push('--no-caddy');
    flags.push(o.calls ? '--calls' : '--no-calls');
    return [
      '#!/bin/bash',
      `export TEACHERBOX_IDENTITY_TEACHER_PASSWORD='${s.password}'`,
      `export TEACHERBOX_BACKUP_KEY='${s.backupKey}'`,
      `curl -fsSL ${INSTALLER} | bash -s -- ${flags.join(' ')}`,
      '',
    ].join('\n');
  }
  const profiles = [o.domain && !o.proxy ? 'https' : '', o.calls ? 'calls' : ''].filter(Boolean);
  const lines = [];
  if (o.domain) lines.push(`TEACHERBOX_DOMAIN=${o.domain}`, 'TEACHERBOX_HTTP_PORT=127.0.0.1:8080');
  lines.push(
    `COMPOSE_PROFILES=${profiles.join(',')}`,
    `TEACHERBOX_IDENTITY_TEACHER_PASSWORD=${s.password}`,
    `TEACHERBOX_BACKUP_KEY=${s.backupKey}`,
  );
  if (o.calls) {
    lines.push('TEACHERBOX_MEETINGS_LIVEKIT_API_KEY=teacherbox', `TEACHERBOX_MEETINGS_LIVEKIT_API_SECRET=${s.livekitSecret}`);
  }
  return lines.join('\n') + '\n';
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('generator');
  const out = document.getElementById('output');
  const domainError = document.getElementById('domain-error');
  const s = secrets();
  document.getElementById('password').textContent = s.password;
  document.getElementById('backup-key').textContent = s.backupKey;

  const update = () => {
    const target = form.target.value;
    const host = domain(form.domain.value);
    domainError.hidden = host !== null;
    form.domain.setAttribute('aria-invalid', String(host === null));
    for (const radio of form.proxy) radio.disabled = !host;
    for (const el of document.querySelectorAll('[data-target]')) el.hidden = el.dataset.target !== target;
    out.textContent = build({ target, domain: host || '', proxy: form.proxy.value === 'yes', calls: form.calls.checked }, s);
  };
  form.addEventListener('input', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  update();

  for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).textContent.trim());
      const label = button.textContent;
      button.textContent = button.dataset.done;
      setTimeout(() => (button.textContent = label), 2000);
    });
  }
  document.getElementById('download').addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([out.textContent], { type: 'text/plain' }));
    link.download = 'teacherbox.env'; // browsers rename a file that starts with a dot
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
}
