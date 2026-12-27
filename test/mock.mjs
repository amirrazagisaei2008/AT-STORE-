// ─────────────────────────────────────────────────────────────
// AT STORE — محیط تست: D1 ساختگی (sql.js) + تلگرام ساختگی
// ─────────────────────────────────────────────────────────────
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import initSqlJs from 'sql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');

function normArg(a) {
  if (a === undefined) return null;
  if (typeof a === 'boolean') return a ? 1 : 0;
  return a;
}

export async function createMockD1(schemaPath = path.join(ROOT, 'src/schema.sql')) {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.run(readFileSync(schemaPath, 'utf8'));

  function rows(sql, params = []) {
    const res = raw.exec(sql, params.map(normArg));
    if (!res.length) return [];
    const { columns, values } = res[0];
    return values.map((v) => {
      const o = {};
      columns.forEach((c, i) => (o[c] = v[i]));
      return o;
    });
  }

  function lastId() {
    const r = rows('SELECT last_insert_rowid() AS id');
    return r.length ? r[0].id : 0;
  }

  function makeStmt(sql, bound = []) {
    const stmt = {
      sql,
      _params: bound,
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first() {
        try {
          const r = rows(sql, stmt._params);
          return r.length ? r[0] : null;
        } catch (e) {
          throw e;
        }
      },
      async all() {
        return { success: true, results: rows(sql, stmt._params), meta: {} };
      },
      async run() {
        raw.run(sql, stmt._params.map(normArg));
        return { success: true, meta: { changes: raw.getRowsModified(), last_row_id: lastId() } };
      },
    };
    return stmt;
  }

  return {
    prepare: (sql) => makeStmt(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    _raw: raw,
  };
}

export function createMockTg(adminId) {
  const calls = [];
  let msgId = 1000;
  const ok = (result = true) => ({ ok: true, result });

  const record = (method, payload) => {
    calls.push({ method, payload });
  };

  const tg = {
    calls,
    sendMessage: async (chat_id, text, opts = {}) => {
      record('sendMessage', { chat_id, text, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, text });
    },
    editMessageText: async (chat_id, message_id, text, opts = {}) => {
      record('editMessageText', { chat_id, message_id, text, ...opts });
      return ok({ message_id, chat: { id: chat_id }, text });
    },
    editMessageCaption: async (chat_id, message_id, caption, opts = {}) => {
      record('editMessageCaption', { chat_id, message_id, caption, ...opts });
      return ok({ message_id, chat: { id: chat_id }, caption });
    },
    sendPhoto: async (chat_id, photo, opts = {}) => {
      record('sendPhoto', { chat_id, photo, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, photo: [{ file_id: photo }], caption: opts.caption });
    },
    sendDocument: async (chat_id, document, opts = {}) => {
      record('sendDocument', { chat_id, document, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, document: { file_id: document }, caption: opts.caption });
    },
    sendVideo: async (chat_id, video, opts = {}) => {
      record('sendVideo', { chat_id, video, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, video: { file_id: video } });
    },
    sendAudio: async (chat_id, audio, opts = {}) => {
      record('sendAudio', { chat_id, audio, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, audio: { file_id: audio } });
    },
    sendVoice: async (chat_id, voice, opts = {}) => {
      record('sendVoice', { chat_id, voice, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, voice: { file_id: voice } });
    },
    sendAnimation: async (chat_id, animation, opts = {}) => {
      record('sendAnimation', { chat_id, animation, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, animation: { file_id: animation } });
    },
    sendVideoNote: async (chat_id, video_note, opts = {}) => {
      record('sendVideoNote', { chat_id, video_note, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, video_note: { file_id: video_note } });
    },
    sendSticker: async (chat_id, sticker, opts = {}) => {
      record('sendSticker', { chat_id, sticker, ...opts });
      return ok({ message_id: ++msgId, chat: { id: chat_id }, sticker: { file_id: sticker } });
    },
    copyMessage: async (chat_id, from_chat_id, message_id, opts = {}) => {
      record('copyMessage', { chat_id, from_chat_id, message_id, ...opts });
      return ok({ message_id: ++msgId });
    },
    answerCallbackQuery: async (id, text, extra) => {
      record('answerCallbackQuery', { id, text, ...extra });
      return ok(true);
    },
    deleteMessage: async (chat_id, message_id) => {
      record('deleteMessage', { chat_id, message_id });
      return ok(true);
    },
    getChatMember: async (chat_id, user_id) => {
      record('getChatMember', { chat_id, user_id });
      const forced = tg._membership && tg._membership[`${chat_id}:${user_id}`];
      return ok({ status: forced || 'member' });
    },
    getChat: async (chat_id) => {
      record('getChat', { chat_id });
      if (tg._chatFail) return { ok: false, description: 'chat not found' };
      return ok({ id: -1001234567890, title: 'کانال تست', username: String(chat_id).replace('@', ''), invite_link: `https://t.me/${String(chat_id).replace('@', '')}` });
    },
    getMe: async () => {
      record('getMe', {});
      return ok({ id: 555, username: 'atstore_test_bot', first_name: 'AT STORE' });
    },
    setWebhook: async (url, extra) => {
      record('setWebhook', { url, ...extra });
      return ok(true);
    },
    deleteWebhook: async () => ok(true),
    setMyCommands: async (commands) => {
      record('setMyCommands', { commands });
      return ok(true);
    },
    getFile: async (file_id) => ok({ file_id }),
    uploadDocument: async (chat_id, bytes, filename, opts = {}) => {
      record('uploadDocument', { chat_id, size: bytes.length, filename, ...opts });
      return ok({ message_id: ++msgId, document: { file_id: 'BACKUP_FILE' } });
    },
    call: async (method, payload) => {
      record(method, payload);
      return ok(true);
    },
    callMultipart: async (method, form) => ok(true),
  };
  return tg;
}

/** بررسی خروجی‌های ارسال‌شده به یک کاربر */
export function textsTo(tg, chatId) {
  return tg.calls
    .filter((c) => ['sendMessage', 'editMessageText'].includes(c.method) && String(c.payload.chat_id) === String(chatId))
    .map((c) => c.payload.text || c.payload.caption || '');
}

export function lastText(tg, chatId) {
  const arr = textsTo(tg, chatId);
  return arr.length ? arr[arr.length - 1] : '';
}

export function lastKb(tg, chatId) {
  const arr = tg.calls.filter(
    (c) => ['sendMessage', 'editMessageText', 'editMessageCaption'].includes(c.method) && String(c.payload.chat_id) === String(chatId)
  );
  const last = arr[arr.length - 1];
  return (last && last.payload.reply_markup && last.payload.reply_markup.inline_keyboard) || [];
}

export function buttons(tg, chatId) {
  return lastKb(tg, chatId).flat().map((b) => ({ text: b.text, data: b.callback_data, url: b.url }));
}

export function findCall(tg, method, pred = () => true) {
  return tg.calls.filter((c) => c.method === method && pred(c.payload));
}
