// S4, a reminder burst (load/README.md §5): one lesson per student, all at the same minute just past the
// longest reminder lead, so that one run of LessonReminders (every 5 min) reminds every student at once
// in Telegram and web push; the peak (S1) runs alongside. Measured from the mock: the time from the
// first reminder to the last one, and the reminders that never came.
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { MOCK, STATS, call, get, summary, targets, teacher } from './lib/api.js';
import { peakStudents, peakTargets, peakTeacher } from './peak.js';

export { studentPeak, teacherPeak } from './peak.js';

/** Long enough for the lessons to enter the reminder window and one job run after that. */
const WAIT_S = Number(__ENV.WAIT_S || 900);

const burst = new Trend('reminder_burst', true);
const missing = new Counter('reminders_missing');

export const options = {
  setupTimeout: '10m',
  scenarios: {
    peak: peakStudents(Number(__ENV.VUS || 50), `${WAIT_S}s`),
    teacher: peakTeacher(`${WAIT_S}s`),
    burst: { executor: 'per-vu-iterations', exec: 'watch', vus: 1, iterations: 1, maxDuration: `${WAIT_S + 300}s` },
  },
  thresholds: {
    ...peakTargets(),
    ...targets([], 'burst'),
    reminder_burst: ['max<120000'],
    reminders_missing: ['count==0'],
  },
  summaryTrendStats: STATS,
};

const delivered = () => ({
  telegram: http.get(`${MOCK}/sent`).json().length,
  push: http.get(`${MOCK}/push`).json('total'),
});

export function setup() {
  const me = teacher();
  const lead = Math.max(...get(me, '/api/teacher/schedule/settings').json('reminderMinutes'));
  const startsAt = new Date(Math.ceil((Date.now() + (lead + 6) * 60000) / 60000) * 60000).toISOString();
  const students = get(me, '/api/teacher/students').json();
  for (const s of students) {
    call(me, 'POST', '/api/teacher/schedule/lessons', {
      studentId: s.id, startsAt, durationMinutes: 60, allowOverlap: true,
    }, { name: 'reminders/lesson' });
  }
  // The "new lesson" notices of the lessons above go out first: the baseline is taken after them.
  sleep(30);
  return { expected: students.length, before: delivered(), startsAt };
}

export function watch({ expected, before, startsAt }) {
  let first = 0;
  let last = 0;
  let seen = { telegram: 0, push: 0 };
  const deadline = Date.now() + WAIT_S * 1000;
  while (Date.now() < deadline) {
    const now = delivered();
    const got = { telegram: now.telegram - before.telegram, push: now.push - before.push };
    if (got.telegram + got.push > seen.telegram + seen.push) {
      first ||= Date.now();
      last = Date.now();
    }
    seen = got;
    if (got.telegram >= expected && got.push >= expected) break;
    sleep(2);
  }
  if (first) burst.add(last - first);
  missing.add(Math.max(0, expected - seen.telegram) + Math.max(0, expected - seen.push));
  console.log(`lessons at ${startsAt}: ${seen.telegram} Telegram and ${seen.push} push of ${expected} each, `
    + `burst ${first ? last - first : '-'} ms`);
}

export const handleSummary = summary('reminders');
