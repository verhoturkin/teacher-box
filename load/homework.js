// S2, homework submissions (load/README.md §5): UPLOADERS students hand in 1–3 files of 2–5 MB to their
// open tasks for DURATION while the teacher reviews the queue (returning, so tasks open again), with
// the peak (S1) alongside. Read p95 of the peak during the uploads: http_req_duration{scenario:peak}.
import { sleep } from 'k6';
import crypto from 'k6/crypto';
import exec from 'k6/execution';
import { Counter } from 'k6/metrics';
import {
  STATS, STUDENTS, between, call, get, pick, student, summary, targets, teacher, writes,
} from './lib/api.js';
import { RAMP, peakStudents, peakTargets, peakTeacher } from './peak.js';

export { studentPeak, teacherPeak } from './peak.js';

const UPLOADERS = Number(__ENV.UPLOADERS || 30);
const DURATION = __ENV.DURATION || '10m';
const MAX_MB = Number(__ENV.MAX_MB || 5);
const MIN_MB = Number(__ENV.MIN_MB || 2);

const uploaded = new Counter('uploaded_bytes');

export const options = {
  scenarios: {
    peak: peakStudents(Number(__ENV.VUS || 50), DURATION),
    teacher: peakTeacher(DURATION),
    uploads: { executor: 'constant-vus', exec: 'upload', vus: UPLOADERS, duration: DURATION, startTime: RAMP },
    review: { executor: 'constant-vus', exec: 'review', vus: 1, duration: DURATION, startTime: RAMP },
  },
  thresholds: {
    ...peakTargets(),
    ...targets([], 'uploads'),
    ...targets([], 'review'),
    ...writes(['me/homework/submit', 'teacher/homework/review']),
  },
  summaryTrendStats: STATS,
};

let me;
let bytes;

export function upload() {
  // From the last student down, so that uploaders and the peak's first VUs are other students.
  me ??= student(STUDENTS - ((exec.vu.idInTest - 1) % STUDENTS));
  bytes ??= new Uint8Array(crypto.randomBytes(MAX_MB * 1024 * 1024));
  const open = get(me, '/api/me/homework', 'me/homework').json()
    .filter((task) => task.status === 'ASSIGNED' || task.status === 'RETURNED');
  if (open.length === 0) {
    sleep(10);
    return;
  }
  const parts = [['text', 'My answer']];
  for (let i = Math.ceil(between(0, 3)); i > 0; i--) {
    const size = Math.round(between(MIN_MB, MAX_MB) * 1024 * 1024);
    const content = bytes.slice(0, size);
    const tag = `${exec.vu.idInTest}:${Date.now()}:${i}`;
    for (let k = 0; k < tag.length; k++) content[size - 1 - k] = tag.charCodeAt(k);
    parts.push(['files', content, `photo-${i}.jpg`]);
    uploaded.add(size);
  }
  call(me, 'POST', `/api/me/homework/tasks/${pick(open).taskId}/submissions`, multipart(parts), {
    contentType: `multipart/form-data; boundary=${BOUNDARY}`,
    name: 'me/homework/submit',
  });
  sleep(between(10, 30));
}

const BOUNDARY = 'k6-load-boundary';
const CRLF = String.fromCharCode(13, 10);

/** A multipart body by hand: k6's object form cannot repeat the `files` field. Names are ASCII. */
function multipart(parts) {
  const chunks = [];
  let length = 0;
  const add = (chunk) => {
    let bytes = chunk;
    if (typeof chunk === 'string') {
      bytes = new Uint8Array(chunk.length);
      for (let i = 0; i < chunk.length; i++) bytes[i] = chunk.charCodeAt(i);
    }
    chunks.push(bytes);
    length += bytes.length;
  };
  for (const [name, value, filename] of parts) {
    add(`--${BOUNDARY}${CRLF}Content-Disposition: form-data; name="${name}"`);
    add(filename ? `; filename="${filename}"${CRLF}Content-Type: image/jpeg${CRLF}${CRLF}` : CRLF + CRLF);
    add(value);
    add(CRLF);
  }
  add(`--${BOUNDARY}--${CRLF}`);
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body.buffer;
}

let boss;

export function review() {
  boss ??= teacher();
  const queue = get(boss, '/api/teacher/homework/review-queue', 'teacher/homework/review-queue').json();
  if (queue.length > 0) {
    const { taskId } = pick(queue);
    get(boss, `/api/teacher/homework/tasks/${taskId}`, 'teacher/homework/task');
    call(boss, 'POST', `/api/teacher/homework/tasks/${taskId}/review`, { decision: 'RETURN', comment: 'Again' }, {
      name: 'teacher/homework/review',
    });
  }
  sleep(between(5, 10));
}

export const handleSummary = summary('homework');
