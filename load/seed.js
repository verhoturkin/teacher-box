// The large instance of load/README.md §3, made through the API: one teacher, STUDENTS students
// (s001…, the last 30 in 5 groups of 6), WEEKS weeks of lessons, charges, payments, homework with
// files, boards, Telegram links and web push subscriptions. Refuses to run on a portal that has
// students. Smoke: -e STUDENTS=12 -e WEEKS=2 -e FILE_KB=10
import exec from 'k6/execution';
import http from 'k6/http';
import { fail } from 'k6';
import crypto from 'k6/crypto';
import encoding from 'k6/encoding';
import {
  BASE,
  MOCK,
  PASSWORD,
  STATS,
  STUDENTS,
  call,
  day,
  element,
  get,
  monday,
  student,
  studentLogin,
  summary,
  teacher,
} from './lib/api.js';

const WEEKS = Number(__ENV.WEEKS || 104);
const AHEAD = 4;
const FILE_KB = Number(__ENV.FILE_KB || 1024);
const IMAGE_KB = Number(__ENV.IMAGE_KB || 500);
const ELEMENTS = 300;
const GROUPS = Math.min(5, Math.floor(STUDENTS / 6));
const PRICE = 150000;
const BOT_TOKEN = '123456:e2e-token';
/** A valid P-256 public key (the curve's generator) for every subscription: the mock decrypts nothing. */
const P256DH = 'BGsX0fLhLEJH-Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU';

export const options = {
  setupTimeout: '30m',
  scenarios: {
    seed: {
      executor: 'shared-iterations',
      vus: Number(__ENV.CONCURRENCY || 20),
      iterations: STUDENTS + GROUPS,
      maxDuration: '12h',
    },
  },
  thresholds: { server_errors: ['count==0'] },
  summaryTrendStats: STATS,
};

export function setup() {
  const me = teacher();
  if (get(me, '/api/teacher/students').json().length > 0) fail('The portal has students already');
  call(me, 'POST', '/api/teacher/portal/setup', null, { ok: [409] });
  call(me, 'PUT', '/api/teacher/billing/default-price', { lessonPrice: PRICE });
  call(me, 'PUT', '/api/teacher/notifications/channels/TELEGRAM', { token: BOT_TOKEN });
  const ids = {};
  for (let n = 1; n <= STUDENTS; n++) {
    const created = call(me, 'POST', '/api/teacher/students', { displayName: `Load ${studentLogin(n)}` });
    const token = created.json('invite.token');
    const accepted = http.post(
      `${BASE}/api/auth/invites/${token}/accept`,
      JSON.stringify({ login: studentLogin(n), password: PASSWORD }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    if (accepted.status !== 200) fail(`Invite of ${studentLogin(n)}: ${accepted.status}`);
    ids[n] = created.json('student.id');
  }
  const groups = [];
  for (let g = 0; g < GROUPS; g++) {
    const members = [];
    for (let i = 0; i < 6; i++) members.push(STUDENTS - GROUPS * 6 + 1 + g * 6 + i);
    const group = call(me, 'POST', '/api/teacher/groups', {
      name: `Load group ${g + 1}`,
      memberIds: members.map((n) => ids[n]),
    });
    groups.push({ id: group.json('id'), members });
  }
  return { ids, groups };
}

export default function (data) {
  const unit = exec.scenario.iterationInTest;
  const me = teacher();
  if (unit < STUDENTS) {
    seedStudent(me, unit + 1, data);
  } else {
    seedGroup(me, data.groups[unit - STUDENTS], unit, data.ids);
  }
}

function seedStudent(me, n, { ids, groups }) {
  const id = ids[n];
  const inGroup = groups.some((group) => group.members.includes(n));
  if (!inGroup) lessons(me, { studentId: id }, n);
  const pupil = student(n);
  homework(me, pupil, id, n);
  for (let month = Math.ceil((WEEKS * 7) / 30); month > 0; month--) {
    call(me, 'POST', '/api/teacher/billing/payments', {
      studentId: id,
      amount: 4 * PRICE,
      paidOn: day(-month * 30),
    }, { name: 'seed/payment' });
  }
  board(me, { studentIds: [id] }, n);
  // After the history, so that the past does not flood the mock.
  const code = call(pupil, 'POST', '/api/me/channels/TELEGRAM/link-code').json('code');
  http.post(`${MOCK}/inject`, JSON.stringify({ text: code, chatId: n }), {
    headers: { 'Content-Type': 'application/json' },
  });
  call(pupil, 'POST', '/api/me/push/subscriptions', {
    endpoint: `https://telegram:8443/push/${n}`,
    keys: { p256dh: P256DH, auth: encoding.b64encode(crypto.randomBytes(16), 'rawurl') },
  });
}

function seedGroup(me, group, unit, ids) {
  lessons(me, { groupId: group.id }, unit + 1, group.members.map((n) => ids[n]));
  board(me, { groupIds: [group.id] }, unit + 1);
}

/**
 * One a week at the unit's own slot, WEEKS back and AHEAD on; the past ones are held (charged): a
 * group's by everyone's attendance.
 */
function lessons(me, who, n, members = []) {
  for (let week = -WEEKS; week < AHEAD; week++) {
    const startsAt = new Date(monday(week).getTime() + ((n % 5) * 24 + 8 + (n % 10)) * 3600000);
    const lesson = call(me, 'POST', '/api/teacher/schedule/lessons', {
      ...who,
      startsAt: startsAt.toISOString(),
      durationMinutes: 60,
      allowOverlap: true,
    }, { name: 'seed/lesson' });
    if (startsAt.getTime() + 3600000 >= Date.now()) continue;
    const path = `/api/teacher/schedule/lessons/${lesson.json('id')}`;
    if (who.groupId) {
      const marks = Object.fromEntries(members.map((id) => [id, 'ATTENDED']));
      call(me, 'PUT', `${path}/attendance`, { marks }, { name: 'seed/attendance' });
    } else {
      call(me, 'PUT', `${path}/outcome`, { outcome: 'CONDUCTED' }, { name: 'seed/outcome' });
    }
  }
}

/** Weekly assignments; 7 of 10 submitted with a unique file and accepted. */
function homework(me, pupil, id, n) {
  const file = randomFile(FILE_KB);
  for (let week = -WEEKS; week < 0; week++) {
    const assignment = call(me, 'POST', '/api/teacher/homework/assignments', {
      title: `Week ${week}`,
      description: 'Exercises 1-5',
      dueAt: monday(week + 1).toISOString(),
      studentIds: [id],
    }, { name: 'seed/assignment' });
    if ((week + WEEKS) % 10 >= 7) continue;
    const taskId = assignment.json('tasks.0.taskId');
    unique(file, n, week);
    call(pupil, 'POST', `/api/me/homework/tasks/${taskId}/submissions`, {
      text: 'Done',
      files: http.file(file.buffer, 'answer.jpg', 'image/jpeg'),
    }, { name: 'seed/submission' });
    call(me, 'POST', `/api/teacher/homework/tasks/${taskId}/review`, { decision: 'ACCEPT', grade: '5' }, {
      name: 'seed/review',
    });
  }
}

/** A board with ELEMENTS elements, two of them images of IMAGE_KB. */
function board(me, members, n) {
  const id = call(me, 'POST', '/api/teacher/boards', { kind: 'EXCALIDRAW', title: `Board ${n}`, ...members })
    .json('id');
  const elements = [];
  for (let i = 0; i < 2; i++) {
    const fileId = `img-${n}-${i}`;
    const image = randomFile(IMAGE_KB);
    image.set([0xff, 0xd8, 0xff]);
    unique(image, n, i + 1000);
    call(me, 'PUT', `/api/boards/${id}/files/${fileId}`, image.buffer, {
      contentType: 'image/jpeg',
      name: 'seed/board-file',
    });
    elements.push(element(`image-${i}`, { type: 'image', fileId, status: 'saved' }));
  }
  while (elements.length < ELEMENTS) elements.push(element(`el-${elements.length}`));
  call(me, 'PUT', `/api/boards/${id}/scene`, { elements, appState: {}, baseVersion: 0 }, { name: 'seed/scene' });
}

function randomFile(kb) {
  return new Uint8Array(crypto.randomBytes(kb * 1024));
}

/** Files are stored once by SHA-256: a few bytes make each upload a file of its own. */
function unique(bytes, n, k) {
  const tag = `${n}:${k}:${Date.now()}`;
  for (let i = 0; i < tag.length; i++) bytes[bytes.length - 1 - i] = tag.charCodeAt(i);
}

export const handleSummary = summary('seed');
