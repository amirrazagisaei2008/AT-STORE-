// ─────────────────────────────────────────────────────────────
// AT STORE — کلاینت Bot API تلگرام (بدون وابستگی خارجی)
// ─────────────────────────────────────────────────────────────

export function makeTg(env) {
  const token = env.BOT_TOKEN;
  const base = `https://api.telegram.org/bot${token}`;

  async function call(method, payload = {}) {
    try {
      const res = await fetch(`${base}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data.ok) {
        console.error('TG_ERROR', method, data.error_code, data.description);
      }
      return data;
    } catch (e) {
      console.error('TG_FETCH_FAIL', method, e && e.message);
      return { ok: false, description: String((e && e.message) || e) };
    }
  }

  async function callMultipart(method, form) {
    try {
      const res = await fetch(`${base}/${method}`, { method: 'POST', body: form });
      const data = await res.json();
      if (!data.ok) console.error('TG_ERROR', method, data.error_code, data.description);
      return data;
    } catch (e) {
      console.error('TG_FETCH_FAIL', method, e && e.message);
      return { ok: false, description: String((e && e.message) || e) };
    }
  }

  return {
    call,
    callMultipart,
    sendMessage: (chat_id, text, opts = {}) =>
      call('sendMessage', { chat_id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...opts }),
    editMessageText: (chat_id, message_id, text, opts = {}) =>
      call('editMessageText', {
        chat_id,
        message_id,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        ...opts,
      }),
    editMessageCaption: (chat_id, message_id, caption, opts = {}) =>
      call('editMessageCaption', { chat_id, message_id, caption, parse_mode: 'HTML', ...opts }),
    sendPhoto: (chat_id, photo, opts = {}) => call('sendPhoto', { chat_id, photo, parse_mode: 'HTML', ...opts }),
    sendDocument: (chat_id, document, opts = {}) =>
      call('sendDocument', { chat_id, document, parse_mode: 'HTML', ...opts }),
    sendVideo: (chat_id, video, opts = {}) => call('sendVideo', { chat_id, video, parse_mode: 'HTML', ...opts }),
    sendAudio: (chat_id, audio, opts = {}) => call('sendAudio', { chat_id, audio, parse_mode: 'HTML', ...opts }),
    sendVoice: (chat_id, voice, opts = {}) => call('sendVoice', { chat_id, voice, parse_mode: 'HTML', ...opts }),
    sendAnimation: (chat_id, animation, opts = {}) => call('sendAnimation', { chat_id, animation, parse_mode: 'HTML', ...opts }),
    sendVideoNote: (chat_id, video_note, opts = {}) => call('sendVideoNote', { chat_id, video_note, ...opts }),
    sendSticker: (chat_id, sticker, opts = {}) => call('sendSticker', { chat_id, sticker, ...opts }),
    copyMessage: (chat_id, from_chat_id, message_id, opts = {}) => call('copyMessage', { chat_id, from_chat_id, message_id, ...opts }),
    answerCallbackQuery: (callback_query_id, text, extra = {}) =>
      call('answerCallbackQuery', { callback_query_id, text: text ? String(text).slice(0, 190) : undefined, ...extra }),
    deleteMessage: (chat_id, message_id) => call('deleteMessage', { chat_id, message_id }),
    getChatMember: (chat_id, user_id) => call('getChatMember', { chat_id, user_id }),
    getChat: (chat_id) => call('getChat', { chat_id }),
    getMe: () => call('getMe'),
    setWebhook: (url, extra = {}) => call('setWebhook', { url, ...extra }),
    deleteWebhook: () => call('deleteWebhook', {}),
    setMyCommands: (commands) => call('setMyCommands', { commands }),
    getFile: (file_id) => call('getFile', { file_id }),
    /** آپلود فایل (بکاپ) از حافظه */
    uploadDocument: async (chat_id, bytes, filename, opts = {}) => {
      const form = new FormData();
      form.append('chat_id', String(chat_id));
      form.append('document', new Blob([bytes]), filename);
      if (opts.caption) {
        form.append('caption', String(opts.caption).slice(0, 1024));
        form.append('parse_mode', 'HTML');
      }
      return callMultipart('sendDocument', form);
    },
  };
}
