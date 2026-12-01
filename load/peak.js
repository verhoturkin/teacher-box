// S1, the evening peak (load/README.md §5): VUS students in their cabinets and the teacher on the
// schedule, ramp 2 min, hold DURATION, then a stress step to STRESS_VUS (reported, not a target).
// S1-soak: -e DURATION=60m -e STRESS_VUS=0. homework.js, reminders.js and backup.js run it
// alongside. Smoke: -e VUS=2 -e RAMP_S=10 -e DURATION=30s -e STRESS_VUS=0.
import { sleep } from 'k6';
import exec from 'k6/execution';
import { STATS, STUDENTS, between, day, get, monday, pick, student, summary, targets, teacher } from './lib/api.js';

const VUS = Number(__ENV.VUS || 50);
const DURATION = __ENV.DURATION || '10m';
const STRESS_VUS = Number(__ENV.STRESS_VUS ?? 200);
/** The ramp; the other scripts start their own load after it. */
export const RAMP = `${Number(__ENV.RAMP_S || 120)}s`;

const STUDENT_READS = [
  'portal', 'me/billing/visible', 'me/homework/summary', 'me/schedule/summary', 'me/billing/summary',
  'me/schedule/lessons', 'me/billing', 'me/homework', 'me/homework/task', 'me/notifications',
  'me/notifications/unread-count', 'me/meetings/calls',
];
const TEACHER_READS = [
  'teacher/schedule/summary', 'teacher/billing/summary', 'teacher/homework/summary',
  'teacher/notifications/summary', 'teacher/schedule/unmarked', 'teacher/schedule/requests',
  'teacher/homework/review-queue', 'teacher/schedule/lessons', 'teacher/students', 'teacher/billing/overview',
  'teacher/billing/operations', 'teacher/homework/journal', 'teacher/meetings/calls',
];

/** The peak's student scenario, for the other scripts to run alongside. */
export function peakStudents(vus = VUS, duration = DURATION, startTime = '0s') {
  return {
    executor: 'ramping-vus',
    exec: 'studentPeak',
    startTime,
    stages: [
      { duration: RAMP, target: vus },
      { duration, target: vus },
    ],
  };
}

export function peakTeacher(duration = DURATION, startTime = '0s') {
  return { executor: 'constant-vus', exec: 'teacherPeak', vus: 1, duration: addRamp(duration), startTime };
}

const addRamp = (duration) => `${parseDuration(duration) + parseDuration(RAMP)}s`;
const parseDuration = (text) => {
  const [, value, unit] = /^(\d+)([smh])$/.exec(text);
  return Number(value) * { s: 1, m: 60, h: 3600 }[unit];
};

export const peakTargets = () => ({
  ...targets(STUDENT_READS, 'peak'),
  ...targets(TEACHER_READS, 'teacher'),
});

const scenarios = { peak: peakStudents(), teacher: peakTeacher() };
if (STRESS_VUS > 0) {
  scenarios.stress = {
    executor: 'ramping-vus',
    exec: 'studentPeak',
    startTime: addRamp(DURATION),
    stages: [
      { duration: '1m', target: STRESS_VUS },
      { duration: '5m', target: STRESS_VUS },
    ],
  };
}

// The stress step has no target; the always-true threshold only puts its numbers in the summary.
const stress = STRESS_VUS > 0 ? { 'http_req_duration{kind:read,scenario:stress}': ['max>=0'] } : {};
export const options = { scenarios, thresholds: { ...peakTargets(), ...stress }, summaryTrendStats: STATS };

let me;
let page = 'home';
let unreadAt = 0;

/** A student's page view with its background polls, then 5–15 s of reading. */
export function studentPeak() {
  me ??= student(((exec.vu.idInTest - 1) % STUDENTS) + 1);
  get(me, '/api/public/portal', 'portal');
  get(me, '/api/me/billing/visible', 'me/billing/visible');
  get(me, '/api/me/homework/summary', 'me/homework/summary');
  switch (page) {
    case 'home':
      get(me, '/api/me/schedule/summary', 'me/schedule/summary');
      get(me, '/api/me/billing/summary', 'me/billing/summary');
      break;
    case 'schedule':
      get(me, `/api/me/schedule/lessons?from=${iso(monday())}&to=${iso(monday(2))}`, 'me/schedule/lessons');
      break;
    case 'payments':
      get(me, '/api/me/billing', 'me/billing');
      break;
    case 'homework': {
      const tasks = get(me, '/api/me/homework', 'me/homework').json();
      if (tasks.length > 0) get(me, `/api/me/homework/tasks/${pick(tasks).taskId}`, 'me/homework/task');
      break;
    }
    default:
      get(me, '/api/me/notifications?page=0&size=20', 'me/notifications');
  }
  read(between(5, 15), page === 'home' ? () => get(me, '/api/me/meetings/calls', 'me/meetings/calls') : null);
  page = pick(['home', 'schedule', 'payments', 'homework', 'inbox']);
}

let boss;

export function teacherPeak() {
  boss ??= teacher();
  for (const part of ['schedule', 'billing', 'homework', 'notifications']) {
    get(boss, `/api/teacher/${part}/summary`, `teacher/${part}/summary`);
  }
  get(boss, '/api/teacher/schedule/unmarked', 'teacher/schedule/unmarked');
  get(boss, '/api/teacher/schedule/requests', 'teacher/schedule/requests');
  get(boss, '/api/teacher/homework/review-queue', 'teacher/homework/review-queue');
  read(between(5, 15), calls);
  get(boss, `/api/teacher/schedule/lessons?from=${iso(monday())}&to=${iso(monday(1))}`, 'teacher/schedule/lessons');
  read(between(5, 15), calls);
  get(boss, '/api/teacher/students', 'teacher/students');
  get(boss, '/api/teacher/billing/overview', 'teacher/billing/overview');
  get(boss, `/api/teacher/billing/operations?month=${day().slice(0, 7)}`, 'teacher/billing/operations');
  read(between(5, 15), calls);
  get(boss, `/api/teacher/homework/journal?from=${day(-28)}&to=${day()}`, 'teacher/homework/journal');
  read(between(5, 15), calls);
}

const calls = () => get(boss, '/api/teacher/meetings/calls', 'teacher/meetings/calls');

/** Sleeps `seconds`, polling `poll` every 10 s and the unread count every 60 s, as the frontend does. */
function read(seconds, poll) {
  let left = seconds;
  while (left > 0) {
    const step = Math.min(left, 10);
    sleep(step);
    left -= step;
    if (poll && step === 10) poll();
    if (me && Date.now() - unreadAt >= 60000) {
      unreadAt = Date.now();
      get(me, '/api/me/notifications/unread-count', 'me/notifications/unread-count');
    }
  }
}

const iso = (date) => date.toISOString().slice(0, 10);

export const handleSummary = summary('peak');
