// The site's settings generator (site/install.js): node --test scripts/site-install.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build, domain, random, secrets } from '../site/install.js';

const s = { password: 'Pass1234Pass1234', backupKey: 'a+b/c=', livekitSecret: 'x'.repeat(48) };

test('secrets have the lengths the installer and the portal accept', () => {
  const made = secrets();
  assert.match(made.password, /^[A-Za-z0-9]{16}$/);
  assert.equal(Buffer.from(made.backupKey, 'base64').length, 32);
  assert.match(made.livekitSecret, /^[A-Za-z0-9]{48}$/);
  assert.notEqual(random(16), random(16));
});

test('domain keeps the host and refuses what is not a domain', () => {
  assert.equal(domain(''), '');
  assert.equal(domain(' https://School.Example.com/path '), 'school.example.com');
  assert.equal(domain('школа.рф'), 'xn--80atdl2c.xn--p1ai');
  assert.equal(domain('localhost'), null);
  assert.equal(domain('1.2.3.4'), null);
  assert.equal(domain('a b.com'), null);
});

test('the VPS script passes the choices to install.sh', () => {
  const script = build({ target: 'vps', domain: 'school.example.com', proxy: false, calls: true }, s);
  assert.match(script, /^#!\/bin\/bash\n/);
  assert.match(script, /export TEACHERBOX_IDENTITY_TEACHER_PASSWORD='Pass1234Pass1234'/);
  assert.match(script, /export TEACHERBOX_BACKUP_KEY='a\+b\/c='/);
  assert.match(script, /install\.sh \| bash -s -- --yes --domain school\.example\.com --calls\n$/);
  const own = build({ target: 'vps', domain: 'school.example.com', proxy: true, calls: false }, s);
  assert.match(own, /--domain school\.example\.com --no-caddy --no-calls/);
  assert.match(build({ target: 'vps', domain: '', proxy: true, calls: false }, s), /-- --yes --no-calls\n$/);
});

test('the .env matches what install.sh writes', () => {
  assert.equal(
    build({ target: 'env', domain: 'school.example.com', proxy: false, calls: true }, s),
    [
      'TEACHERBOX_DOMAIN=school.example.com',
      'TEACHERBOX_HTTP_PORT=127.0.0.1:8080',
      'COMPOSE_PROFILES=https,calls',
      'TEACHERBOX_IDENTITY_TEACHER_PASSWORD=Pass1234Pass1234',
      'TEACHERBOX_BACKUP_KEY=a+b/c=',
      'TEACHERBOX_MEETINGS_LIVEKIT_API_KEY=teacherbox',
      `TEACHERBOX_MEETINGS_LIVEKIT_API_SECRET=${'x'.repeat(48)}`,
      '',
    ].join('\n'),
  );
  const plain = build({ target: 'env', domain: '', proxy: false, calls: false }, s);
  assert.equal(plain, 'COMPOSE_PROFILES=\nTEACHERBOX_IDENTITY_TEACHER_PASSWORD=Pass1234Pass1234\nTEACHERBOX_BACKUP_KEY=a+b/c=\n');
  assert.match(build({ target: 'env', domain: 'school.example.com', proxy: true, calls: false }, s), /COMPOSE_PROFILES=\n/);
});
