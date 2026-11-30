// What every load script shares (load/README.md §1): sign-in, requests with tags, the 5xx counter,
// thresholds of the targets and the summary file.
import http from 'k6/http';
import { fail, sleep } from 'k6';
import { Counter } from 'k6/metrics';

export const BASE = __ENV.BASE_URL || 'http://frontend:8080';
export const MOCK = __ENV.MOCK_URL || 'http://telegram:8099';
export const TEACHER_PASSWORD = __ENV.LOAD_TEACHER_PASSWORD || 'load-teacher-pass';
export const PASSWORD = __ENV.LOAD_PASSWORD || 'load-student-pass';
/** Students of the seed; fewer for a smoke run. */
export const STUDENTS = Number(__ENV.STUDENTS || 200);

export const serverErrors = new Counter('server_errors');

/** The access token lives 15 minutes; a new sign-in a little before that. */
const RELOGIN_MS = 13 * 60 * 1000;

export const studentLogin = (n) => `s${String(n).padStart(3, '0')}`;

/** Sign-ins of one user at the same moment conflict (409, the user row's version): tried again. */
export function login(name, password) {
  let res;
  for (let attempt = 0; attempt < 5; attempt++) {
    res = http.post(`${BASE}/api/auth/login`, JSON.stringify({ login: name, password }), {
      headers: { 'Content-Type': 'application/json' },
      tags: { kind: 'write', name: 'auth/login' },
      responseCallback: http.expectedStatuses(200, 409),
    });
    count(res);
    if (res.status !== 409) break;
    sleep(Math.random());
  }
  if (res.status !== 200) fail(`${name} cannot sign in: ${res.status} ${res.body}`);
  return { name, password, token: res.json('accessToken'), at: Date.now() };
}

export const teacher = () => login('teacher', TEACHER_PASSWORD);
export const student = (n) => login(studentLogin(n), PASSWORD);

/**
 * A request as `session`. `body`: an object (JSON), a multipart object or a raw ArrayBuffer (then
 * `contentType`). `name` groups the endpoint in the metrics; `kind` is read for GET, else write.
 * Statuses other than 2xx fail the script unless listed in `ok`. `timeout` replaces k6's 60 s.
 */
export function call(session, method, path, body, { name, contentType, ok = [], timeout = '60s' } = {}) {
  if (Date.now() - session.at > RELOGIN_MS) Object.assign(session, login(session.name, session.password));
  const headers = { Authorization: `Bearer ${session.token}` };
  let payload = body;
  if (body !== undefined && body !== null && !(body instanceof ArrayBuffer) && !isMultipart(body)) {
    payload = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  if (contentType) headers['Content-Type'] = contentType;
  const res = http.request(method, `${BASE}${path}`, payload, {
    headers,
    timeout,
    tags: { kind: method === 'GET' ? 'read' : 'write', name: name || path },
    responseCallback: http.expectedStatuses({ min: 200, max: 299 }, ...ok),
  });
  count(res);
  if ((res.status < 200 || res.status > 299) && !ok.includes(res.status)) {
    // A down backend (S5b) would otherwise be hammered by VUs starting their next iteration at once.
    if (res.status >= 500 || res.status === 0) sleep(1);
    fail(`${method} ${path}: ${res.status} ${String(res.body).slice(0, 300)}`);
  }
  return res;
}

export const get = (session, path, name) => call(session, 'GET', path, null, { name });

function isMultipart(body) {
  return Object.values(body).some((value) => value && value.filename !== undefined);
}

function count(res) {
  if (res.status >= 500 || res.status === 0) serverErrors.add(1);
}

/**
 * Thresholds of the targets (§4): p95 < 500 ms for every read group of `names`, no 5xx; with
 * `scenario`, only for the requests of that k6 scenario.
 */
export function targets(names, scenario) {
  const where = scenario ? `,scenario:${scenario}` : '';
  const thresholds = {};
  thresholds[scenario ? `server_errors{scenario:${scenario}}` : 'server_errors'] = ['count==0'];
  thresholds[`http_req_duration{kind:read${where}}`] = ['p(95)<500'];
  for (const name of names) thresholds[`http_req_duration{kind:read,name:${name}${where}}`] = ['p(95)<500'];
  return thresholds;
}

/**
 * Writes have no target (§4); their thresholds only make k6 put their p50/p95/p99 in the summary.
 */
export function writes(names, scenario) {
  const where = scenario ? `,scenario:${scenario}` : '';
  return Object.fromEntries(names.map((name) => [`http_req_duration{kind:write,name:${name}${where}}`, ['max>=0']]));
}

/** The statistics of every trend in the summary. */
export const STATS = ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max', 'count'];

/** `handleSummary`: the whole summary to results/<scenario>.json, the thresholds to the console. */
export function summary(scenario) {
  return (data) => {
    const lines = Object.entries(data.metrics)
      .filter(([, metric]) => metric.thresholds)
      .map(([key, metric]) => {
        const passed = Object.values(metric.thresholds).every((t) => t.ok);
        const value = metric.values['p(95)'] ?? metric.values.count ?? metric.values.max ?? 0;
        return `${passed ? 'ok  ' : 'FAIL'} ${key} = ${Math.round(value * 10) / 10}`;
      });
    return {
      [`/load/results/${scenario}.json`]: JSON.stringify(data, null, 2),
      stdout: `\n${scenario}\n${lines.sort().join('\n')}\n`,
    };
  };
}

/** `yyyy-mm-dd` of a day `days` from today (UTC). */
export function day(days = 0) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

/** Monday of the week `weeks` from this one (UTC, 00:00). */
export function monday(weeks = 0) {
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(start - ((now.getUTCDay() + 6) % 7) * 86400000 + weeks * 7 * 86400000);
}

/** An Excalidraw element as the server checks it (id, version, versionNonce), at a random place. */
export function element(id, extra = {}) {
  const x = Math.round(Math.random() * 2000);
  const y = Math.round(Math.random() * 1500);
  return {
    id,
    type: 'freedraw',
    x,
    y,
    width: 120,
    height: 80,
    angle: 0,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    roughness: 1,
    opacity: 100,
    seed: Math.floor(Math.random() * 2 ** 31),
    version: 1,
    versionNonce: Math.floor(Math.random() * 2 ** 31),
    isDeleted: false,
    updated: Date.now(),
    points: [[0, 0], [40, 20], [80, 60], [120, 80]],
    ...extra,
  };
}

export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const between = (min, max) => min + Math.random() * (max - min);
