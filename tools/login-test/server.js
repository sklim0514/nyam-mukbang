// 시험 전용: 가짜 Firebase(로그인·저장) + 게임 파일 서버. 실제 서비스와는 아무 연결이 없다.
// (카드 야구 게임의 시험 서버를 가져와, 한 파일짜리 먹방 게임에 맞게 고친 것)
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const KEY = 'test-key', PROJECT = 'test-project', FIELDS = ['v', 'updatedAt', 'id', 'nick', 'json'];
// index.html 안의 설정 줄을 시험용 값으로 바꿔서 내보낸다 (진짜 설정이 들어 있어도 시험은 가짜 서버로만 간다)
const TEST_CONFIG = `const FIREBASE = { apiKey: '${KEY}', projectId: '${PROJECT}', authUrl: '/__fb/auth', tokenUrl: '/__fb/token', storeUrl: '/__fb/store' };`;
const CONFIG_RE = /\/\*FIREBASE-CONFIG\*\/[\s\S]*?\/\*FIREBASE-CONFIG-END\*\//;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

let users, refreshTokens, idTokens, docs, ctl, clock = 0;
function reset() {
  users = new Map(); refreshTokens = new Map(); idTokens = new Map(); docs = new Map();
  ctl = { down: false, ttl: 3600, dropNext: 0, fail: 0, reads: 0, writes: 0, signups: 0, signins: 0, refreshes: 0 };
}
reset();
const rnd = (n) => crypto.randomBytes(n).toString('hex');
function stamp() {
  clock = Math.max(clock + 1, Date.now() * 1000);
  return new Date(Math.floor(clock / 1000)).toISOString().replace('Z', String(clock % 1000).padStart(3, '0') + 'Z');
}
const send = (res, status, obj) => { const b = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': 'no-store' }); res.end(b); };
const err = (res, code, message, status) => send(res, code, { error: Object.assign({ code, message, errors: [{ message, domain: 'global', reason: 'invalid' }] }, status ? { status } : {}) });
const body = (req) => new Promise((ok) => { const a = []; req.on('data', (c) => a.push(c)); req.on('end', () => ok(Buffer.concat(a).toString('utf8'))); });
const issue = (uid) => { const t = 'idt.' + rnd(16); idTokens.set(t, { uid, exp: Date.now() + ctl.ttl * 1000 }); return t; };
function session(uid, email) {
  const r = 'rft.' + rnd(16); refreshTokens.set(r, uid);
  return { idToken: issue(uid), email, refreshToken: r, expiresIn: String(ctl.ttl), localId: uid };
}

async function fb(req, res, url) {
  if (ctl.down) return req.socket.destroy();
  const p = decodeURIComponent(url.pathname), q = url.searchParams;
  if (p.startsWith('/__fb/auth/accounts:') && req.method === 'POST') {
    if (q.get('key') !== KEY) return err(res, 400, 'API key not valid. Please pass a valid API key.', 'INVALID_ARGUMENT');
    const b = JSON.parse((await body(req)) || '{}'), email = String(b.email || '').toLowerCase(), pw = String(b.password || '');
    if (!/^[^@\s]+@[^@\s]+\.[a-z]+$/.test(email)) return err(res, 400, 'INVALID_EMAIL');
    if (p.endsWith(':signUp')) {
      ctl.signups++;
      if (users.has(email)) return err(res, 400, 'EMAIL_EXISTS');
      if (pw.length < 6) return err(res, 400, 'WEAK_PASSWORD : Password should be at least 6 characters');
      const uid = 'u' + rnd(10); users.set(email, { uid, pw });
      return send(res, 200, session(uid, email));
    }
    if (p.endsWith(':signInWithPassword')) {
      ctl.signins++;
      const u = users.get(email);
      if (!u || u.pw !== pw) return err(res, 400, 'INVALID_LOGIN_CREDENTIALS');
      return send(res, 200, Object.assign(session(u.uid, email), { registered: true }));
    }
  }
  if (p === '/__fb/token/token' && req.method === 'POST') {
    ctl.refreshes++;
    if (q.get('key') !== KEY) return err(res, 400, 'API key not valid. Please pass a valid API key.', 'INVALID_ARGUMENT');
    const f = new URLSearchParams(await body(req)), uid = refreshTokens.get(f.get('refresh_token'));
    if (f.get('grant_type') !== 'refresh_token') return err(res, 400, 'INVALID_GRANT_TYPE');
    if (!uid) return err(res, 400, 'INVALID_REFRESH_TOKEN');
    return send(res, 200, { expires_in: String(ctl.ttl), token_type: 'Bearer', refresh_token: f.get('refresh_token'), id_token: issue(uid), user_id: uid, project_id: '1' });
  }
  // 선물함 nyamGifts/{받는 아이디|all}: 관리자만 적고, 받는 사람(과 관리자)만 읽는다 (보안 규칙 흉내)
  const gm = p.match(/^\/__fb\/store\/projects\/([^/]+)\/databases\/\(default\)\/documents\/nyamGifts\/([^/]+)$/);
  if (gm) {
    const tok = idTokens.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!tok || tok.exp < Date.now()) return err(res, 401, 'Request had invalid authentication credentials.', 'UNAUTHENTICATED');
    let email = ''; users.forEach((u, e) => { if (u.uid === tok.uid) email = e; });
    const admin = email === 'joonbro0514@nyam-mukbang.example.com', who = gm[2], key = 'gift:' + who, cur = docs.get(key);
    const name = `projects/${PROJECT}/databases/(default)/documents/nyamGifts/${who}`;
    if (ctl.noGifts) return err(res, 403, 'Missing or insufficient permissions.', 'PERMISSION_DENIED');
    if (req.method === 'GET') {
      if (!(admin || who === 'all' || email === who + '@nyam-mukbang.example.com')) return err(res, 403, 'Missing or insufficient permissions.', 'PERMISSION_DENIED');
      if (!cur) return err(res, 404, `Document "${name}" not found.`, 'NOT_FOUND');
      return send(res, 200, Object.assign({ name }, cur));
    }
    if (req.method === 'PATCH') {
      const b = JSON.parse((await body(req)) || '{}'), fields = b.fields || {}, j = fields.json && fields.json.stringValue;
      const ex = q.get('currentDocument.exists'), ut = q.get('currentDocument.updateTime');
      if (!admin || !Object.keys(fields).every((k) => ['v', 'updatedAt', 'json'].includes(k)) || typeof j !== 'string' || j.length >= 50000) return err(res, 403, 'Missing or insufficient permissions.', 'PERMISSION_DENIED');
      if (ex === 'false' && cur) return err(res, 409, 'Document already exists: ' + name, 'ALREADY_EXISTS');
      if (ut && (!cur || cur.updateTime !== ut)) return err(res, 400, 'the stored version does not match the required base version', 'FAILED_PRECONDITION');
      const t = stamp(), doc = { fields, createTime: cur ? cur.createTime : t, updateTime: t };
      docs.set(key, doc);
      return send(res, 200, Object.assign({ name }, doc));
    }
  }
  const m = p.match(/^\/__fb\/store\/projects\/([^/]+)\/databases\/\(default\)\/documents\/saves\/([^/]+)$/);
  if (m) {
    if (m[1] !== PROJECT) return err(res, 403, 'Permission denied on the service.', 'PERMISSION_DENIED');
    if (ctl.fail > 0) { ctl.fail--; return err(res, 503, 'The service is currently unavailable.', 'UNAVAILABLE'); }
    const tok = idTokens.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!tok || tok.exp < Date.now()) return err(res, 401, 'Request had invalid authentication credentials.', 'UNAUTHENTICATED');
    if (tok.uid !== m[2]) return err(res, 403, 'Missing or insufficient permissions.', 'PERMISSION_DENIED');
    const name = `projects/${PROJECT}/databases/(default)/documents/saves/${m[2]}`, cur = docs.get(m[2]);
    if (req.method === 'GET') {
      ctl.reads++;
      if (!cur) return err(res, 404, `Document "${name}" not found.`, 'NOT_FOUND');
      return send(res, 200, Object.assign({ name }, cur));
    }
    if (req.method === 'PATCH') {
      const b = JSON.parse((await body(req)) || '{}');
      const ex = q.get('currentDocument.exists'), ut = q.get('currentDocument.updateTime');
      if (ex === 'false' && cur) return err(res, 409, 'Document already exists: ' + name, 'ALREADY_EXISTS');
      if (ut && !cur) return err(res, 404, 'No document to update: ' + name, 'NOT_FOUND');
      if (ut && cur.updateTime !== ut) return err(res, 400, 'the stored version does not match the required base version', 'FAILED_PRECONDITION');
      const mask = q.getAll('updateMask.fieldPaths'), fields = Object.assign({}, cur ? cur.fields : {}), given = b.fields || {};
      (mask.length ? mask : Object.keys(given)).forEach((k) => { if (k in given) fields[k] = given[k]; else delete fields[k]; });
      // 보안 규칙 흉내: 정해진 칸만, json은 20만 자 미만의 글
      const j = fields.json && fields.json.stringValue;
      if (!Object.keys(fields).every((k) => FIELDS.includes(k)) || typeof j !== 'string' || j.length >= 200000) return err(res, 403, 'Missing or insufficient permissions.', 'PERMISSION_DENIED');
      const t = stamp(), doc = { fields, createTime: cur ? cur.createTime : t, updateTime: t };
      docs.set(m[2], doc); ctl.writes++;
      if (ctl.dropNext > 0) { ctl.dropNext--; return req.socket.destroy(); }   // 저장은 됐는데 답이 끊긴 상황
      return send(res, 200, Object.assign({ name }, doc));
    }
  }
  return err(res, 404, 'Not found', 'NOT_FOUND');
}

async function control(req, res) {
  if (req.method === 'POST') {
    const b = JSON.parse((await body(req)) || '{}');
    if (b.reset) reset();
    if (b.expire) idTokens.forEach((v) => { v.exp = 0; });
    if (b.revoke) { refreshTokens.clear(); idTokens.clear(); }
    if (b.poke) {   // 다른 기기가 저장한 것처럼 서버의 저장을 바꾼다
      const d = docs.get(b.poke.uid);
      if (d) {
        const sv = Object.assign(JSON.parse(d.fields.json.stringValue), b.poke.patch, { updatedAt: Date.now() });
        d.fields = Object.assign({}, d.fields, { json: { stringValue: JSON.stringify(sv) }, updatedAt: { integerValue: String(sv.updatedAt) } });
        d.updateTime = stamp(); ctl.writes++;
      }
    }
    ['down', 'ttl', 'dropNext', 'fail', 'noGifts'].forEach((k) => { if (k in b) ctl[k] = b[k]; });
  }
  const out = {};
  docs.forEach((d, uid) => {
    if (uid.startsWith('gift:')) { out[uid] = JSON.parse(d.fields.json.stringValue); return; }
    let sv = null; try { sv = JSON.parse(d.fields.json.stringValue); } catch (e) { sv = null; }
    out[uid] = { updateTime: d.updateTime, keys: Object.keys(d.fields).sort(), id: d.fields.id && d.fields.id.stringValue, nick: d.fields.nick && d.fields.nick.stringValue, save: sv };
  });
  send(res, 200, { ctl, users: users.size, docs: out });
}

function start(root, port) {
  const ROOT = path.resolve(root);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const fail = (e) => { try { err(res, 500, String(e && e.message)); } catch (e2) { /* 무시 */ } };
    if (url.pathname === '/__ctl') return control(req, res).catch(fail);
    if (url.pathname.startsWith('/__fb/')) return fb(req, res, url).catch(fail);
    const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname), file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (e, data) => {
      if (e) { res.writeHead(404); return res.end('not found'); }
      if (rel === '/index.html') {
        const html = data.toString('utf8');
        if (!CONFIG_RE.test(html)) { res.writeHead(500); return res.end('config block not found'); }
        data = Buffer.from(html.replace(CONFIG_RE, () => TEST_CONFIG), 'utf8');
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

module.exports = { start };
if (require.main === module) {
  const root = process.argv[2], port = Number(process.argv[3]) || 8767;
  start(root, port).then(() => console.log(`login test server on http://127.0.0.1:${port} (files from ${root})`));
}
