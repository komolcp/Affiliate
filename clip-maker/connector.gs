/**
 * ตัวเชื่อมป้ายยากับ Shopee Affiliate Open API (ประเทศไทย)
 * วางใน script.google.com ของคุณเอง
 *
 * ห้ามพิมพ์ App ID หรือ Secret ลงในไฟล์นี้
 * ให้ใส่ที่ การตั้งค่าโปรเจ็กต์ > คุณสมบัติของสคริปต์ ชื่อ APP_ID และ APP_SECRET
 * แล้วรันฟังก์ชัน setup หนึ่งครั้งเพื่อรับรหัสเชื่อมต่อ
 */
var ENDPOINT = 'https://open-api.affiliate.shopee.co.th/graphql';

function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) p.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  Logger.log('รหัสเชื่อมต่อ: ' + p.getProperty('KEY'));
  Logger.log(p.getProperty('APP_ID') && p.getProperty('APP_SECRET') ? 'พบ APP_ID และ APP_SECRET แล้ว' : 'ยังไม่ได้ใส่ APP_ID หรือ APP_SECRET');
}

function doGet() { return out_({ ok: true }); }

function doPost(e) {
  try {
    var q = JSON.parse(e.postData.contents), key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || typeof q.key !== 'string' || hash_(q.key) !== hash_(key)) return out_({ error: 'รหัสเชื่อมต่อไม่ถูกต้อง', code: 'KEY' });
    var f = { ping: ping_, search: search_, item: item_, link: link_, report: report_ }[q.action];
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

function ping_() { call_('query{productOfferV2(page:1,limit:1){nodes{itemId}}}'); return { ok: true }; }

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
