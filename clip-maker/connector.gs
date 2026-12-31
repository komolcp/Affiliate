/**
 * ตัวเชื่อมป้ายยากับ Telegram และ Shopee Affiliate Open API (ประเทศไทย)
 * วางใน script.google.com ของคุณเอง
 *
 * ห้ามพิมพ์รหัสใด ๆ ลงในไฟล์นี้
 * ให้ใส่ที่ การตั้งค่าโปรเจ็กต์ > คุณสมบัติของสคริปต์
 *   TG_TOKEN              รหัสบอตจาก @BotFather (ใช้บอตใหม่ ห้ามใช้ร่วมกับโปรแกรมอื่น)
 *   APP_ID, APP_SECRET    จาก Shopee Affiliate ถ้ามี
 * 1) รัน setup  2) ส่งรหัสผูก 8 หลักให้บอตใน Telegram  3) รัน telegram
 */
var ENDPOINT = 'https://open-api.affiliate.shopee.co.th/graphql';

function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) p.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  Logger.log('รหัสเชื่อมต่อ: ' + p.getProperty('KEY'));
  if (!p.getProperty('TG_BIND')) p.setProperty('TG_BIND', String(parseInt(hash_(Utilities.getUuid()).slice(0, 12), 16) % 90000000 + 10000000));
  Logger.log('รหัสผูก Telegram (ส่งให้บอตของคุณ แล้วรัน telegram): ' + p.getProperty('TG_BIND'));
  Logger.log('Telegram: ' + (p.getProperty('TG_TOKEN') ? 'พบ TG_TOKEN แล้ว' : 'ยังไม่ได้ใส่ TG_TOKEN'));
  Logger.log('Shopee: ' + (p.getProperty('APP_ID') && p.getProperty('APP_SECRET') ? 'พบ APP_ID และ APP_SECRET แล้ว' : 'ยังไม่ได้ใส่ ใช้ Telegram ก่อนได้'));
}

/** รันหลังส่งรหัสผูกให้บอตแล้ว จะผูกกับแชตของคุณและเริ่มตรวจปุ่มอนุมัติทุก 1 นาที */
function telegram() {
  var p = PropertiesService.getScriptProperties(), code = p.getProperty('TG_BIND'), who = null;
  if (!code) fail_('รัน setup ก่อน', 'TG_SETUP');
  tg_('getUpdates', { timeout: 0, allowed_updates: ['message', 'callback_query'] }).forEach(function (u) {
    var m = u.message;
    if (m && m.chat.type === 'private' && String(m.text || '').trim() === code) who = m.from;
    p.setProperty('TG_OFF', String(u.update_id + 1));
  });
  if (!who) {
    if (p.getProperty('TG_CHAT')) Logger.log('ผูกไว้แล้ว ถ้าจะเปลี่ยนคน ให้ส่งรหัสผูกอีกครั้งแล้วรันใหม่');
    else fail_('ยังไม่พบรหัสผูก เปิดบอตใน Telegram กด Start แล้วส่งรหัส 8 หลักจาก setup จากนั้นรันใหม่', 'TG_SETUP');
  } else p.setProperty('TG_CHAT', String(who.id));
  if (!ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'poll'; })) ScriptApp.newTrigger('poll').timeBased().everyMinutes(1).create();
  tg_('sendMessage', { chat_id: p.getProperty('TG_CHAT'), text: 'เชื่อมต่อป้ายยาแล้ว งานใหม่จะส่งมาที่นี่ให้คุณอนุมัติ' });
  Logger.log('ผูก Telegram สำเร็จ' + (who ? ' กับ ' + who.first_name : ''));
}

function doGet() { return out_({ ok: true }); }

function doPost(e) {
  try {
    var q = JSON.parse(e.postData.contents), key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || typeof q.key !== 'string' || hash_(q.key) !== hash_(key)) return out_({ error: 'รหัสเชื่อมต่อไม่ถูกต้อง', code: 'KEY' });
    var f = { ping: ping_, search: search_, item: item_, link: link_, report: report_, tgSend: tgSend_, tgList: tgList_ }[q.action];
    if (!f) return out_({ error: 'ไม่รู้จักคำสั่งนี้', code: 'ACTION' });
    return out_({ data: f(q) });
  } catch (x) {
    return out_({ error: String(x.message || x), code: x.code || 'ERR' });
  }
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function fail_(msg, code) { var e = new Error(msg); e.code = code; throw e; }

function call_(query, variables) {
  var p = PropertiesService.getScriptProperties(), id = (p.getProperty('APP_ID') || '').trim(), secret = (p.getProperty('APP_SECRET') || '').trim();
  if (!id || !secret) fail_('ยังไม่ได้ใส่ APP_ID หรือ APP_SECRET ในคุณสมบัติของสคริปต์', 'SETUP');
  var body = JSON.stringify({ query: query, variables: variables || {} }), ts = Math.floor(Date.now() / 1000);
  var r = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true,
    headers: { Authorization: 'SHA256 Credential=' + id + ', Timestamp=' + ts + ', Signature=' + hash_(id + ts + body + secret) }
  });
  var j;
  try { j = JSON.parse(r.getContentText()); } catch (x) { fail_('Shopee ตอบกลับผิดรูปแบบ (HTTP ' + r.getResponseCode() + ')', 'HTTP'); }
  if (j.errors && j.errors.length) {
    var er = j.errors[0], c = er.extensions && er.extensions.code;
    fail_(er.message || 'Shopee แจ้งข้อผิดพลาด', c || 'API');
  }
  return j.data;
}

var OFFER = 'nodes{itemId shopId productName shopName imageUrl productLink offerLink priceMin priceMax priceDiscountRate commissionRate sellerCommissionRate shopeeCommissionRate sales ratingStar shopType}';

function clean_(n) {
  return {
    id: String(n.itemId), shopId: String(n.shopId || ''), name: n.productName, shop: n.shopName, img: n.imageUrl,
    url: n.productLink, link: n.offerLink, price: Number(n.priceMin) || 0, max: Number(n.priceMax) || 0,
    rate: Math.round((Number(n.commissionRate) || 0) * 10000) / 100, extra: Number(n.sellerCommissionRate) > 0,
    sales: Number(n.sales) || 0, star: Number(n.ratingStar) || 0
  };
}

function ping_() {
  var p = PropertiesService.getScriptProperties(), r = { tg: false, sh: false };
  if (p.getProperty('TG_TOKEN')) try { tg_('getMe', {}); r.tg = !!p.getProperty('TG_CHAT'); if (!r.tg) r.tgErr = 'TG_BIND'; } catch (x) { r.tgErr = x.code || 'TG'; }
  if (p.getProperty('APP_ID')) try { call_('query{productOfferV2(page:1,limit:1){nodes{itemId}}}'); r.sh = true; } catch (x) { r.shErr = x.code || 'API'; }
  return r;
}

function search_(q) {
  var word = String(q.keyword || '').trim().slice(0, 100), sort = [1, 2, 5].indexOf(q.sort) < 0 ? 2 : q.sort, page = Math.min(50, Math.max(1, Math.floor(q.page) || 1));
  var d = call_('query($s:Int,$p:Int' + (word ? ',$k:String' : '') + '){productOfferV2(sortType:$s,page:$p,limit:20' + (word ? ',keyword:$k' : '') + (q.extra ? ',isAMSOffer:true' : '') + '){' + OFFER + ' pageInfo{page hasNextPage}}}',
    word ? { s: sort, p: page, k: word } : { s: sort, p: page }).productOfferV2;
  return { items: (d.nodes || []).map(clean_), more: !!(d.pageInfo && d.pageInfo.hasNextPage) };
}

function item_(q) {
  if (!/^\d{1,19}$/.test(q.id)) fail_('รหัสสินค้าไม่ถูกต้อง', 'INPUT');
  var n = call_('query{productOfferV2(itemId:' + q.id + (/^\d{1,19}$/.test(q.shopId) ? ',shopId:' + q.shopId : '') + ',page:1,limit:1){' + OFFER + '}}').productOfferV2.nodes;
  return n && n[0] ? clean_(n[0]) : null;
}

function link_(q) {
  if (!/^https:\/\/([a-z0-9-]+\.)*(shopee\.co\.th|shope\.ee)\//i.test(q.url)) fail_('ใช้ได้เฉพาะลิงก์สินค้า Shopee ไทย', 'INPUT');
  var sub = String(q.sub || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40);
  return { link: call_('mutation{generateShortLink(input:{originUrl:' + JSON.stringify(q.url) + (sub ? ',subIds:[' + JSON.stringify(sub) + ']' : '') + '}){shortLink}}').generateShortLink.shortLink };
}

/** ยอดรวมตามสถานะ สินค้า และรหัสคลิป ไม่ส่งข้อมูลผู้ซื้อหรือเลขออเดอร์ออกไป */
function report_(q) {
  var days = [7, 30, 90].indexOf(q.days) < 0 ? 30 : q.days, cache = CacheService.getScriptCache(), ck = 'report' + days, hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  var now = Math.floor(Date.now() / 1000), scroll = '', sum = {}, items = {}, subs = {}, full = false;
  var add = function (o, k, label, s, amt, n) { o[k] = o[k] || { name: label, done: 0, wait: 0, n: 0 }; o[k][s] += amt; o[k].n += n; };
  for (var i = 0; i < 20; i++) {
    var d = call_('query{conversionReport(purchaseTimeStart:' + (now - days * 86400) + ',purchaseTimeEnd:' + now + ',limit:500' + (scroll ? ',scrollId:' + JSON.stringify(scroll) : '') +
      '){nodes{utmContent orders{orderStatus items{itemId itemName qty itemTotalCommission}}} pageInfo{hasNextPage scrollId}}}').conversionReport;
    (d.nodes || []).forEach(function (c) {
      (c.orders || []).forEach(function (o) {
        var st = o.orderStatus, s = st === 'COMPLETED' ? 'done' : 'wait';
        (o.items || []).forEach(function (t) {
          var amt = Number(t.itemTotalCommission) || 0, n = Number(t.qty) || 0;
          sum[st] = sum[st] || { amt: 0, n: 0 }; sum[st].amt += amt; sum[st].n += n;
          if (st === 'CANCELLED') return;
          add(items, t.itemId, t.itemName, s, amt, n);
          var sub = String(c.utmContent || '').replace(/-+$/, ''); if (sub) add(subs, sub, sub, s, amt, n);
        });
      });
    });
    full = !(d.pageInfo && d.pageInfo.hasNextPage && d.pageInfo.scrollId);
    if (full) break;
    scroll = d.pageInfo.scrollId;
  }
  var top = function (o) { return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return b.done + b.wait - a.done - a.wait; }).slice(0, 50); };
  var r = { days: days, at: now, sum: sum, items: top(items), subs: top(subs), partial: !full };
  try { cache.put(ck, JSON.stringify(r), 300); } catch (x) {}
  return r;
}

/* ---------- Telegram: ส่งงานให้อนุมัติ ---------- */
var APPS = ['TikTok', 'Shopee Video', 'Facebook', 'YouTube'];

function tg_(method, data) {
  var token = (PropertiesService.getScriptProperties().getProperty('TG_TOKEN') || '').trim(), files = false, r, j;
  if (!token) fail_('ยังไม่ได้ใส่ TG_TOKEN', 'TG_SETUP');
  Object.keys(data).forEach(function (k) { if (data[k] && data[k].getBytes) files = true; });
  try {
    r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, files ? { method: 'post', payload: data, muteHttpExceptions: true }
      : { method: 'post', contentType: 'application/json', payload: JSON.stringify(data), muteHttpExceptions: true });
    j = JSON.parse(r.getContentText());
  } catch (x) { fail_('ติดต่อ Telegram ไม่ได้ ลองใหม่อีกครั้ง', 'TG'); } /* ไม่ส่งข้อความเดิมต่อ เพราะอาจมีรหัสบอตอยู่ใน URL */
  if (!j.ok) fail_('Telegram: ' + j.description, j.error_code === 401 || j.error_code === 404 ? 'TG_TOKEN' : j.error_code === 409 ? 'TG_BUSY' : 'TG');
  return j.result;
}

function keys_(id, t) {
  var b = function (s, d) { return { text: s, callback_data: d + ':' + id }; }, a = function (i) { return { text: (t.p[i] ? '✓ โพสต์แล้ว ' : 'โพสต์แล้ว ') + APPS[i], callback_data: 'p:' + id + ':' + i }; };
  return { inline_keyboard: t.s === 'wait' ? [[b('✅ อนุมัติ', 'ok'), b('❌ ไม่เอา', 'no')]] : t.s === 'no' ? [[b('ไม่เอาแล้ว กดเพื่ออนุมัติแทน', 'ok')]] : [[a(0), a(1)], [a(2), a(3)], [b('ยกเลิกอนุมัติ', 'no')]] };
}

function jobs_() {
  var p = PropertiesService.getScriptProperties(), all = p.getProperties(), o = {}, old = Date.now() - 14 * 864e5;
  Object.keys(all).forEach(function (k) { if (k.indexOf('Q_') === 0) { var t = JSON.parse(all[k]); if (t.d < old) p.deleteProperty(k); else o[k.slice(2)] = t; } });
  return o;
}

function tgSend_(q) {
  var p = PropertiesService.getScriptProperties(), chat = p.getProperty('TG_CHAT'), id = String(q.c), cut = function (s, n) { return String(s || '').slice(0, n); };
  if (!chat) fail_('ยังไม่ได้ผูก Telegram', 'TG_BIND');
  if (!/^\d{10,16}$/.test(id) || !/^(video\/mp4|image\/jpeg)$/.test(q.mime) || !Array.isArray(q.caps)) fail_('ข้อมูลไม่ครบ', 'INPUT');
  if (p.getProperty('Q_' + id)) return { s: JSON.parse(p.getProperty('Q_' + id)).s };
  var video = q.mime === 'video/mp4', t = { n: cut(q.n, 80), h: cut(q.h, 80), i: cut(q.i, 40), s: 'wait', p: {}, d: Date.now(), caps: q.caps.slice(0, 3).map(function (x) { return cut(x, 700); }) };
  var data = { chat_id: chat, caption: 'รออนุมัติ: ' + t.n + '\n“' + t.h + '”' + (q.price ? '\nราคา ' + cut(q.price, 20) + ' บาท' : '') + '\nเช็กรูป ราคา และข้อความก่อนกด', reply_markup: JSON.stringify(keys_(id, t)) };
  data[video ? 'video' : 'photo'] = Utilities.newBlob(Utilities.base64Decode(q.data), q.mime, video ? 'clip.mp4' : 'ad.jpg');
  if (video) { data.supports_streaming = 'true'; data.width = '1080'; data.height = '1920'; }
  t.m = tg_(video ? 'sendVideo' : 'sendPhoto', data).message_id;
  p.setProperty('Q_' + id, JSON.stringify(t));
  return { s: 'wait' };
}

function tgList_() {
  poll();
  var o = jobs_();
  return Object.keys(o).map(function (k) { var t = o[k]; return { c: Number(k), n: t.n, h: t.h, i: t.i, s: t.s, p: t.p }; });
}

/** ตรวจว่าคุณกดปุ่มอะไรใน Telegram ทำงานเองทุก 1 นาที */
function poll() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return;
  try {
    var p = PropertiesService.getScriptProperties(), jobs = jobs_(), chat = p.getProperty('TG_CHAT');
    if (!chat || !Object.keys(jobs).length) return;
    tg_('getUpdates', { offset: Number(p.getProperty('TG_OFF')) || 0, timeout: 0, allowed_updates: ['message', 'callback_query'] }).forEach(function (u) {
      p.setProperty('TG_OFF', String(u.update_id + 1));
      var q = u.callback_query;
      if (q && String(q.from.id) === chat) try { press_(p, chat, q, jobs); } catch (x) { Logger.log(x.message); }
    });
  } finally { lock.releaseLock(); }
}

function press_(p, chat, q, jobs) {
  var m = /^(ok|no|p):(\d{10,16})(?::([0-3]))?$/.exec(q.data || ''), t = m && jobs[m[2]];
  try { tg_('answerCallbackQuery', { callback_query_id: q.id, text: t ? 'บันทึกแล้ว' : 'งานนี้เก่าเกิน 14 วันแล้ว' }); } catch (x) {}
  if (!t) return;
  var id = m[2], first = m[1] === 'ok' && t.s !== 'ok';
  if (m[1] === 'p') {
    if (t.s !== 'ok' || !m[3]) return;
    if (t.p[m[3]]) delete t.p[m[3]]; else t.p[m[3]] = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  } else t.s = m[1];
  p.setProperty('Q_' + id, JSON.stringify(t));
  try { tg_('editMessageReplyMarkup', { chat_id: chat, message_id: t.m, reply_markup: keys_(id, t) }); } catch (x) {}
  if (!first) return;
  var esc = function (s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  tg_('sendMessage', { chat_id: chat, reply_to_message_id: t.m, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
    text: 'อนุมัติแล้ว: ' + esc(t.n) + '\n1. บันทึกไฟล์ด้านบน\n2. แตะแคปชันของแอปที่จะโพสต์เพื่อคัดลอก\n3. โพสต์เสร็จ กดปุ่มช่องที่โพสต์แล้ว\n\n' +
      t.caps.map(function (c, i) { return '<b>' + ['TikTok', 'Shopee Video', 'Facebook / YouTube'][i] + '</b>\n<pre>' + esc(c) + '</pre>'; }).join('\n') });
}
