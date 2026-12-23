/* لوحة المشرف لموقع الملازم – Google Apps Script
   الصق هذا الكود كما هو. الرمز السري لا يُكتب هنا، بل في Script properties باسم ADMIN_CODE */

var SUBJECTS = ['math', 'phys', 'chem', 'eng', 'arab', 'kurd', 'bio'];
var FOLDER_NAME = 'Malazem PDFs';
var MAX_B64 = 18 * 1024 * 1024; // نحو 13 ميغابايت للملف

function sheet_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(['subject', 'title_ar', 'title_ckb', 'title_en', 'pages', 'drive']);
  return sh;
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function clean_(v) {
  return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
}
function folder_() {
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
}
function checkCode_(code) {
  var cache = CacheService.getScriptCache();
  var fails = parseInt(cache.get('fails') || '0', 10);
  if (fails >= 5) return 'locked';
  var real = PropertiesService.getScriptProperties().getProperty('ADMIN_CODE');
  code = String(code || '');
  var ok = !!real && real.length >= 8 && code.length === real.length;
  if (ok) {
    var r = 0;
    for (var i = 0; i < real.length; i++) r |= real.charCodeAt(i) ^ code.charCodeAt(i);
    ok = (r === 0);
  }
  if (!ok) { cache.put('fails', String(fails + 1), 900); return 'bad'; }
  cache.remove('fails');
  return 'ok';
}


// ===== مساعد الدراسة – أحد المفاتيح: GEMINI_KEY (مجاني) أو COMPAT_KEY أو ANTHROPIC_KEY =====
function chat_(d) {
  var props = PropertiesService.getScriptProperties();
  var gkey = props.getProperty('GEMINI_KEY');      // مجاني: مفتاح Google AI Studio
  var ckey = props.getProperty('COMPAT_KEY');      // اختياري: Groq / OpenRouter وغيرهما (صيغة OpenAI)
  var key = props.getProperty('ANTHROPIC_KEY');    // مدفوع: Claude
  if (!gkey && !ckey && !key) return { ok: false, error: 'noai' };
  var cache = CacheService.getScriptCache();
  var cid = 'c_' + String(d.cid || 'x').replace(/[^\w]/g, '').slice(0, 40);
  var n = parseInt(cache.get(cid) || '0', 10);
  if (n >= 15) return { ok: false, error: 'ratelimit' }; // 15 رسالة لكل طالب كل 10 دقائق
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var day = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd');
    var u = String(props.getProperty('USAGE') || '').split(':');
    var count = (u[0] === day) ? (parseInt(u[1], 10) || 0) : 0;
    var cap = parseInt(props.getProperty('DAILY_LIMIT') || '300', 10);
    if (count >= cap) return { ok: false, error: 'daily' }; // سقف يومي لكل الطلاب
    props.setProperty('USAGE', day + ':' + (count + 1));
  } finally {
    lock.releaseLock();
  }
  cache.put(cid, String(n + 1), 600);
  var msgs = (Array.isArray(d.messages) ? d.messages : []).slice(-10).filter(function (m) {
    return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
  }).map(function (m) { return { role: m.role, content: m.content.slice(0, 2000) }; });
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return { ok: false, error: 'bad_request' };
  var langName = { ar: 'Arabic (simple, Iraqi-friendly)', ckb: 'Kurdish Sorani (Arabic script)', en: 'English' }[d.lang] || 'the same language as the student';
  var sys = 'You are a friendly study assistant on a school handouts website. Help students understand lessons, answer study questions, and test them when asked. ' +
    'Reply in the language the student writes in; if unsure, use ' + langName + '. Keep answers short and clear. ' +
    'When asked to quiz, ask ONE question at a time, wait for the answer, say whether it is right, explain briefly, then continue; give a short score after about 5 questions. ' +
    'Stay on study topics and politely decline unrelated requests. The reference material below comes from the website and may be incomplete: use it when relevant, name the handout it comes from, and never invent page numbers.\n\n--- Reference material ---\n' +
    String(d.ctx || '').slice(0, 9000);
  var text = '', code;
  if (gkey) {
    var model = props.getProperty('GEMINI_MODEL') || 'gemini-3.5-flash'; // غيّره من Script properties إذا تغيّر اسم الموديل
    var contents = msgs.map(function (m) { return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }; });
    var gr = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': gkey },
      payload: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: contents, generationConfig: { maxOutputTokens: 1024 } })
    });
    code = gr.getResponseCode();
    if (code !== 200) return { ok: false, error: 'ai_' + code };
    var gj = JSON.parse(gr.getContentText());
    var parts = (gj.candidates && gj.candidates[0] && gj.candidates[0].content && gj.candidates[0].content.parts) || [];
    text = parts.map(function (p) { return p.text || ''; }).join('\n').trim();
  } else if (ckey) {
    var cr = UrlFetchApp.fetch(props.getProperty('COMPAT_URL'), {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'Authorization': 'Bearer ' + ckey },
      payload: JSON.stringify({ model: props.getProperty('COMPAT_MODEL'), max_tokens: 700, messages: [{ role: 'system', content: sys }].concat(msgs) })
    });
    code = cr.getResponseCode();
    if (code !== 200) return { ok: false, error: 'ai_' + code };
    var cj = JSON.parse(cr.getContentText());
    text = String((cj.choices && cj.choices[0] && cj.choices[0].message && cj.choices[0].message.content) || '').trim();
  } else {
    var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 700, system: sys, messages: msgs })
    });
    code = res.getResponseCode();
    if (code !== 200) return { ok: false, error: 'ai_' + code };
    var j = JSON.parse(res.getContentText());
    text = (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('\n').trim();
  }
  return text ? { ok: true, text: text } : { ok: false, error: 'empty' };
}

function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'list') {
    var rows = sheet_().getDataRange().getValues().slice(1).filter(function (r) { return String(r[1]).trim(); });
    var pr = {};
    try { pr = JSON.parse(PropertiesService.getScriptProperties().getProperty('PROFILE') || '{}'); } catch (x) {}
    return out_({ ok: true, rows: rows, profile: pr });
  }
  return out_({ ok: true });
}

function doPost(e) {
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: 'bad_request' }); }
  if (d.action === 'chat') return out_(chat_(d)); // مفتوح للطلاب بدون رمز، بسقوف حماية
  var c = checkCode_(d.code);
  if (c !== 'ok') return out_({ ok: false, error: c });
  if (d.action === 'check') return out_({ ok: true });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (d.action === 'add') {
      if (SUBJECTS.indexOf(d.subject) < 0) return out_({ ok: false, error: 'subject' });
      var title = clean_(d.title_ar);
      if (!title) return out_({ ok: false, error: 'title' });
      if (!d.fileData) return out_({ ok: false, error: 'nofile' });
      if (String(d.fileData).length > MAX_B64) return out_({ ok: false, error: 'toobig' });
      var bytes = Utilities.base64Decode(d.fileData);
      if (!(bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70)) return out_({ ok: false, error: 'notpdf' });
      var blob = Utilities.newBlob(bytes, 'application/pdf', title + '.pdf');
      var f = folder_().createFile(blob);
      f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var id = f.getId();
      var sh = sheet_();
      var rg = sh.getRange(sh.getLastRow() + 1, 1, 1, 6);
      rg.setNumberFormat('@'); // نص عادي فقط، يمنع تحويل أي قيمة إلى معادلة
      rg.setValues([[d.subject, title, clean_(d.title_ckb), clean_(d.title_en), String(parseInt(d.pages, 10) || 0), id]]);
      return out_({ ok: true, id: id });
    }
    if (d.action === 'delete') {
      if (!/^[\w-]{10,}$/.test(String(d.id))) return out_({ ok: false, error: 'bad_id' });
      var sh2 = sheet_();
      var vals = sh2.getDataRange().getValues();
      for (var i = vals.length - 1; i >= 1; i--) {
        if (String(vals[i][5]) === String(d.id)) {
          sh2.deleteRow(i + 1);
          try { DriveApp.getFileById(d.id).setTrashed(true); } catch (x2) {}
          return out_({ ok: true });
        }
      }
      return out_({ ok: false, error: 'notfound' });
    }
    if (d.action === 'profile_set') {
      var src = d.profile || {}, pr2 = {};
      ['name', 'grade', 'section', 'school', 'p1', 'p2', 'p3'].forEach(function (k) { pr2[k] = clean_(src[k]); });
      PropertiesService.getScriptProperties().setProperty('PROFILE', JSON.stringify(pr2));
      return out_({ ok: true });
    }
    return out_({ ok: false, error: 'bad_action' });
  } finally {
    lock.releaseLock();
  }
}
