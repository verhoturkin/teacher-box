// Imitation of the Telegram Bot API for the E2E run (no dependencies, Node 22).
//
//   /bot<token>/getMe | getUpdates | sendMessage  - the bot API; only MOCK_TOKEN is accepted,
//                                                   other methods (answerCallbackQuery, ...) succeed
//   POST /inject {"text": "...", "chatId": 777}     - a private message from a test user (chat 777 by default);
//                                                   with "document": {"name", "base64"} it carries a file
//                                                   (the text is its caption), served by getFile and /file/
//   POST /press {"data": "...", "chatId": 777}      - the user presses an inline button with the callback data
//   GET  /sent                                      - messages the bot has sent, with their buttons
//   GET  /health                                    - for docker compose --wait
//   POST /push/<id>                                 - a web push endpoint (load tests): answers 201 and counts;
//                                                   GET /push gives the counts. With PUSH_PFX (a PKCS#12 key
//                                                   and certificate) the same routes are also served on https
//                                                   PUSH_PORT, since push endpoints must be https
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';

const PORT = Number(process.env.MOCK_PORT ?? 8099);
const TOKEN = process.env.MOCK_TOKEN ?? '123456:e2e-token';
const BOT = process.env.MOCK_BOT ?? 'teacherbox_e2e_bot';
const MAX_POLL_MS = 2_000;

const queue = [];
const sent = [];
const files = new Map();
const pushed = new Map();
let updateId = 100;

function json(response, status, body) {
  const data = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(data),
  });
  response.end(data);
}

async function body(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (text === '') {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    return Object.fromEntries(new URLSearchParams(text));
  }
}

async function updates(response) {
  const deadline = Date.now() + MAX_POLL_MS;
  while (queue.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  json(response, 200, { ok: true, result: queue.splice(0, queue.length) });
}

/** Chat 777 is the teacher (@e2e_teacher), others are students. */
function user(chatId) {
  return {
    id: chatId,
    first_name: 'E2E',
    username: chatId === 777 ? 'e2e_teacher' : `e2e_${String(chatId)}`,
  };
}

async function handle(request, response) {
  const url = new URL(request.url ?? '/', 'http://mock');
  if (url.pathname === '/health') {
    return json(response, 200, { ok: true });
  }
  const push = /^\/push\/([\w-]+)$/.exec(url.pathname);
  if (push !== null && request.method === 'POST') {
    request.resume();
    pushed.set(push[1], (pushed.get(push[1]) ?? 0) + 1);
    response.writeHead(201, { 'Content-Length': 0 });
    return response.end();
  }
  if (url.pathname === '/push') {
    const byId = Object.fromEntries(pushed);
    return json(response, 200, { total: Object.values(byId).reduce((a, b) => a + b, 0), byId });
  }
  if (url.pathname === '/sent') {
    return json(response, 200, sent);
  }
  if (url.pathname === '/inject' && request.method === 'POST') {
    const { text, chatId, document } = await body(request);
    const chat = Number(chatId ?? 777);
    updateId += 1;
    const message = {
      message_id: updateId,
      from: user(chat),
      chat: { id: chat, type: 'private' },
      date: Math.floor(Date.now() / 1000),
    };
    if (document === undefined) {
      message.text = String(text ?? '');
    } else {
      const fileId = `file-${String(updateId)}`;
      const content = Buffer.from(String(document.base64), 'base64');
      files.set(fileId, content);
      message.document = {
        file_id: fileId,
        file_name: String(document.name),
        file_size: content.length,
      };
      if (text) {
        message.caption = String(text);
      }
    }
    queue.push({ update_id: updateId, message });
    return json(response, 200, { ok: true });
  }
  if (url.pathname === '/press' && request.method === 'POST') {
    const { data, chatId } = await body(request);
    const chat = Number(chatId ?? 777);
    updateId += 1;
    queue.push({
      update_id: updateId,
      callback_query: {
        id: `cb-${String(updateId)}`,
        from: user(chat),
        message: { message_id: updateId, chat: { id: chat, type: 'private' } },
        data: String(data ?? ''),
      },
    });
    return json(response, 200, { ok: true });
  }
  const file = /^\/file\/bot[^/]+\/(.+)$/.exec(url.pathname);
  if (file !== null) {
    const content = files.get(file[1]);
    if (content === undefined) {
      return json(response, 404, { ok: false, description: 'Not Found' });
    }
    response.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': content.length,
    });
    return response.end(content);
  }
  const match = /^\/bot([^/]+)\/(\w+)$/.exec(url.pathname);
  if (match === null) {
    return json(response, 404, { ok: false, description: 'Not Found' });
  }
  const [, token, method] = match;
  const payload = await body(request);
  if (token !== TOKEN) {
    return json(response, 401, { ok: false, error_code: 401, description: 'Unauthorized' });
  }
  switch (method) {
    case 'getMe':
      return json(response, 200, { ok: true, result: { id: 1, is_bot: true, username: BOT } });
    case 'getUpdates':
      return updates(response);
    case 'getFile':
      return json(response, 200, {
        ok: true,
        result: { file_id: payload.file_id, file_path: payload.file_id },
      });
    case 'sendMessage':
      sent.push({
        chatId: String(payload.chat_id),
        text: String(payload.text ?? ''),
        buttons: payload.reply_markup?.inline_keyboard ?? [],
      });
      return json(response, 200, { ok: true, result: { message_id: sent.length } });
    default:
      return json(response, 200, { ok: true, result: true });
  }
}

createServer(handle).listen(PORT, () => {
  console.log(`Telegram Bot API imitation on port ${PORT}`);
});
if (process.env.PUSH_PFX) {
  const port = Number(process.env.PUSH_PORT ?? 8443);
  const tls = {
    pfx: readFileSync(process.env.PUSH_PFX),
    passphrase: process.env.PUSH_PFX_PASSWORD,
  };
  createHttpsServer(tls, handle).listen(port, () => {
    console.log(`Web push endpoints on https port ${port}`);
  });
}
