// S3, a group board live (load/README.md §5): ROOMS group boards × PER_ROOM open editors for DURATION.
// A group has 6 students, so a room is the teacher and its members, each in several tabs (the server
// keeps one peer per channel). DRAWERS per room send elements every 100 ms and save the scene every
// 2 s; everyone sends the cursor every 50 ms (POINTER_INTERVAL_MS of board-live.ts), pings every 30 s
// and polls the scene every 30 s. Fan-out latency: a drawer's Date.now() in customData.sentAt,
// subtracted by the receivers in the same k6 process (one clock).
import { WebSocket } from 'k6/websockets';
import exec from 'k6/execution';
import { Counter, Trend } from 'k6/metrics';
import { BASE, STATS, STUDENTS, call, get, student, summary, targets, teacher, writes } from './lib/api.js';
import { element } from './lib/api.js';

const ROOMS = Number(__ENV.ROOMS || 1);
const PER_ROOM = Number(__ENV.PER_ROOM || 15);
const DRAWERS = Number(__ENV.DRAWERS || 3);
const DURATION_S = Number(__ENV.DURATION_S || 300);

const fanout = new Trend('fanout_latency', true);
const wsErrors = new Counter('ws_errors');
const wsCloses = new Counter('ws_closes');
const conflicts = new Counter('scene_conflicts');

export const options = {
  scenarios: {
    live: {
      executor: 'per-vu-iterations',
      vus: ROOMS * PER_ROOM,
      iterations: 1,
      maxDuration: `${DURATION_S + 120}s`,
    },
  },
  thresholds: {
    ...targets(['boards/scene']),
    fanout_latency: ['p(95)<200'],
    ws_errors: ['count==0'],
    ...writes(['boards/scene-save', 'boards/live']),
  },
  summaryTrendStats: STATS,
};

/** The rooms: each group board with the logins of its members. */
export function setup() {
  const me = teacher();
  const groups = get(me, '/api/teacher/groups').json();
  const boards = get(me, '/api/teacher/boards').json()
    .filter((board) => board.kind === 'EXCALIDRAW' && board.members.some((m) => m.type === 'GROUP'));
  if (boards.length < ROOMS) throw new Error(`${ROOMS} rooms need ${ROOMS} group boards, found ${boards.length}`);
  const logins = get(me, '/api/teacher/students').json().reduce((all, s) => ({ ...all, [s.id]: s.login }), {});
  return boards.slice(0, ROOMS).map((board) => {
    const group = groups.find((g) => g.id === board.members.find((m) => m.type === 'GROUP').id);
    return { id: board.id, members: group.members.map((m) => Number(logins[m.id].slice(1))) };
  });
}

export default function (rooms) {
  const index = exec.vu.idInTest - 1;
  const room = rooms[Math.floor(index / PER_ROOM)];
  const slot = index % PER_ROOM;
  const me = slot === 0 ? teacher() : student(room.members[(slot - 1) % room.members.length] || STUDENTS);
  const ticket = call(me, 'POST', `/api/boards/${room.id}/live`, null, { name: 'boards/live' }).json('ticket');
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/api/public/boards/live?ticket=${ticket}`);
  const mine = [];
  let sceneVersion = get(me, `/api/boards/${room.id}/scene?since=0`, 'boards/scene').json('sceneVersion');
  const timers = [];

  ws.onopen = () => {
    timers.push(setInterval(() => ws.send(JSON.stringify({ type: 'ping' })), 30000));
    timers.push(setInterval(() => ws.send(JSON.stringify({
      type: 'pointer', x: Math.random() * 2000, y: Math.random() * 1500, tool: 'pointer', button: 'up',
    })), 50));
    timers.push(setInterval(() => {
      const res = call(me, 'GET', `/api/boards/${room.id}/scene?since=${sceneVersion}`, null, { name: 'boards/scene' });
      if (res.status === 200) sceneVersion = res.json('sceneVersion');
    }, 30000));
    if (slot < DRAWERS) {
      timers.push(setInterval(() => {
        const stroke = element(`vu${exec.vu.idInTest}-${mine.length % 50}`, { customData: { sentAt: Date.now() } });
        mine[mine.length % 50] = stroke;
        ws.send(JSON.stringify({ type: 'elements', elements: [stroke] }));
      }, 100));
      timers.push(setInterval(() => {
        const res = call(me, 'PUT', `/api/boards/${room.id}/scene`,
          { elements: mine, appState: {}, baseVersion: sceneVersion },
          { name: 'boards/scene-save', ok: [409] });
        if (res.status === 409 || (res.json('rejectedElementIds') || []).length > 0) conflicts.add(1);
        if (res.status === 200) sceneVersion = res.json('sceneVersion');
      }, 2000));
    }
    setTimeout(() => {
      timers.forEach(clearInterval);
      ws.close();
    }, DURATION_S * 1000);
  };
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'saved') sceneVersion = Math.max(sceneVersion, message.sceneVersion);
    if (message.type !== 'elements') return;
    for (const el of message.elements) {
      if (el.customData && el.customData.sentAt) fanout.add(Date.now() - el.customData.sentAt);
    }
  };
  ws.onerror = () => wsErrors.add(1);
  ws.onclose = () => {
    wsCloses.add(1);
    timers.forEach(clearInterval);
  };
}

export const handleSummary = summary('boards');
