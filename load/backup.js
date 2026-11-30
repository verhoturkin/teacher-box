// S5, backup and restore (load/README.md §5), with the peak (S1) alongside.
//   S5a (default): a backup under load — its time, size and trial restore — then COPIES-1 more after a
//                  few writes each; the size of the kept copies.
//   S5b (-e MODE=restore): restore of the newest copy; the backend restarts itself
//                  (TEACHERBOX_BACKUP_RESTART). Downtime, and the counts before and after.
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { BASE, STATS, TEACHER_PASSWORD, call, day, get, summary, targets, teacher, writes } from './lib/api.js';
import { RAMP, peakStudents, peakTargets, peakTeacher } from './peak.js';

export { studentPeak, teacherPeak } from './peak.js';

const RESTORE = __ENV.MODE === 'restore';
const COPIES = Number(__ENV.COPIES || 15);
const DURATION = __ENV.DURATION || '15m';

const took = new Trend('backup_duration', true);
const size = new Trend('backup_bytes');
const broken = new Counter('backups_broken');
const kept = new Counter('backups_kept_bytes');
const downtime = new Trend('restore_downtime', true);
const lost = new Counter('restore_count_mismatch');

const s1 = peakTargets();
export const options = {
  scenarios: {
    peak: peakStudents(Number(__ENV.VUS || 50), DURATION),
    teacher: peakTeacher(DURATION),
    backup: { executor: 'per-vu-iterations', exec: RESTORE ? 'restore' : 'backup', vus: 1, iterations: 1,
      startTime: RAMP, maxDuration: '2h' },
  },
  // S5b: 5xx are expected while the backend restarts; they are reported, not a threshold.
  thresholds: RESTORE
    ? { ...Object.fromEntries(Object.entries(s1).filter(([key]) => !key.startsWith('server_errors'))),
      restore_count_mismatch: ['count==0'] }
    : { ...s1, ...targets([], 'backup'), ...writes(['backups/create']), backups_broken: ['count==0'] },
  summaryTrendStats: STATS,
};

export function backup() {
  const me = teacher();
  for (let i = 0; i < COPIES; i++) {
    if (i > 0) {
      const [s] = get(me, '/api/teacher/students').json();
      call(me, 'POST', '/api/teacher/billing/payments', { studentId: s.id, amount: 100, paidOn: day() });
    }
    const started = Date.now();
    const info = call(me, 'POST', '/api/teacher/backups', null, {
      name: 'backups/create',
      timeout: '5m', // the first copy of a large instance stores every file (≈2 min for 15 GB); nginx allows 180 s
    }).json();
    took.add(Date.now() - started);
    size.add(info.size);
  }
  // The trial restore marks a failed copy broken (ADR-0075 §3).
  sleep(30);
  const list = get(me, '/api/teacher/backups', 'backups').json();
  list.filter((b) => b.broken).forEach(() => broken.add(1));
  list.forEach((b) => kept.add(b.size));
  console.log(`${list.length} copies kept, ${list.reduce((sum, b) => sum + b.size, 0)} bytes`);
}

export function restore() {
  const me = teacher();
  const before = counts(me);
  const [newest] = get(me, '/api/teacher/backups', 'backups').json()
    .filter((b) => !b.broken)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  call(me, 'POST', `/api/teacher/backups/${newest.name}/restore`, { password: TEACHER_PASSWORD }, {
    name: 'backups/restore',
    timeout: '5m', // it first makes a BEFORE_RESTORE copy (≈40 s on the large instance)
  });
  let down = 0;
  const deadline = Date.now() + 15 * 60000;
  while (Date.now() < deadline) {
    const up = http.get(`${BASE}/api/public/portal`, { tags: { name: 'restore/probe' } }).status === 200;
    if (!up && !down) down = Date.now();
    if (up && down) break;
    sleep(1);
  }
  if (down) downtime.add(Date.now() - down);
  const after = counts(teacher());
  if (JSON.stringify(after) !== JSON.stringify(before)) lost.add(1);
  console.log(`restored ${newest.name}: down ${down ? Date.now() - down : 0} ms, before ${JSON.stringify(before)}, `
    + `after ${JSON.stringify(after)}`);
}

/** Students and lessons of the seed's two years (and the weeks ahead). */
function counts(me) {
  let lessons = 0;
  // The schedule gives at most 400 days per request.
  for (let from = -800; from <= 60; from += 400) {
    lessons += get(me, `/api/teacher/schedule/lessons?from=${day(from)}&to=${day(from + 399)}`, 'restore/lessons')
      .json().length;
  }
  return { students: get(me, '/api/teacher/students', 'teacher/students').json().length, lessons };
}

export const handleSummary = summary(RESTORE ? 'restore' : 'backup');
