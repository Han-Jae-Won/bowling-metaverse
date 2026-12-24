'use strict';
/*
 * 모션 메타버스 실시간 서버 (너구리 야식 대작전)
 *  - 정적 파일(public/) 제공
 *  - WebSocket(/ws): 방 단위로 게임패드(휴대폰)와 게임 화면(뷰어)을 연결
 *  - 휴대폰 진동·화면 꺼짐 방지는 HTTPS에서 잘 동작하므로, 로컬에서는 자체 서명 인증서로 HTTPS도 같이 연다.
 *
 * 환경 변수
 *  PORT        HTTP 포트 (기본 3000)
 *  HTTPS_PORT  HTTPS 포트 (기본 3443, 0이면 끔. 클라우드처럼 앞단에서 HTTPS를 주면 0)
 *  DATABASE_URL  Postgres 주소. 있으면 레벨·랭킹을 거기에 저장(없으면 data/profiles.json)
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const { RoomManager } = require('./src/rooms');
const { ProfileStore, COSMETICS, TIERS } = require('./src/profile');
const { ProfileDb } = require('./src/profile-db');

const PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 3443);
const PUBLIC_DIR = path.join(__dirname, 'public');
const CERT_DIR = path.join(__dirname, '.cert');

// 브라우저에서 쓰는 라이브러리(node_modules에서 바로 제공, 인터넷 없는 LAN에서도 동작)
const VENDOR = {
  '/vendor/three.module.js': path.join(path.dirname(require.resolve('three')), 'three.module.js'),
  '/vendor/three.core.js': path.join(path.dirname(require.resolve('three')), 'three.core.js'),
};

const THREE_JSM = path.join(path.dirname(require.resolve('three')), '..', 'examples', 'jsm');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

function isLocalHost(host) {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host || '');
}

/** 휴대폰에서 열 컨트롤러 주소. localhost로 열었으면 LAN IP + HTTPS 포트로 바꿔 준다. */
function controllerUrl(req, room) {
  const q = `/pad.html?room=${encodeURIComponent(room)}`;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (isLocalHost(host) && HTTPS_PORT) {
    const ip = lanAddresses()[0];
    if (ip) return `https://${ip}:${HTTPS_PORT}${q}`;
  }
  const proto = req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http');
  // HTTP로 열었는데 HTTPS 서버가 있으면 HTTPS 주소를 준다(센서 권한 때문).
  if (proto === 'http' && HTTPS_PORT && !req.headers['x-forwarded-proto']) {
    const hostname = host.replace(/:\d+$/, '');
    return `https://${hostname}:${HTTPS_PORT}${q}`;
  }
  return `${proto}://${host}${q}`;
}

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return null; }
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (ch) => { if (data.length < 16384) data += ch; });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}

async function handleHttp(req, res, rooms, profiles) {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/qr.svg') {
    const room = (url.searchParams.get('room') || '').toUpperCase();
    if (!RoomManager.isValidCode(room)) { res.writeHead(400); return res.end('bad room'); }
    const link = controllerUrl(req, room);
    const svg = await QRCode.toString(link, { type: 'svg', margin: 1, width: 240 });
    res.writeHead(200, { 'Content-Type': MIME['.svg'], 'Cache-Control': 'no-store' });
    return res.end(svg);
  }

  if (url.pathname === '/api/controller-url') {
    const room = (url.searchParams.get('room') || '').toUpperCase();
    if (!RoomManager.isValidCode(room)) { res.writeHead(400); return res.end('bad room'); }
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ url: controllerUrl(req, room) }));
  }

  if (url.pathname === '/api/rooms') {
    const kind = url.searchParams.get('game') || null;
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ rooms: rooms.listRooms(kind) }));
  }

  if (url.pathname === '/api/profile' && req.method === 'GET') {
    const id = url.searchParams.get('id') || '';
    const name = url.searchParams.get('name') || '';
    const p = profiles.getOrCreate(id, name);
    if (!p) { res.writeHead(400, { 'Content-Type': MIME['.json'] }); return res.end(JSON.stringify({ error: 'bad id' })); }
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ profile: profiles.publicView(p), catalog: COSMETICS, tiers: TIERS }));
  }

  if (url.pathname === '/api/profile/buy' && req.method === 'POST') {
    const body = await readBody(req);
    const out = profiles.buy(body.id, body.slot, body.itemId);
    res.writeHead(out.ok ? 200 : 400, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(out));
  }

  if (url.pathname === '/api/profile/equip' && req.method === 'POST') {
    const body = await readBody(req);
    const out = profiles.equip(body.id, body.slot, body.itemId);
    res.writeHead(out.ok ? 200 : 400, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(out));
  }

  if (url.pathname === '/api/profile/rename' && req.method === 'POST') {
    const body = await readBody(req);
    const p = profiles.getOrCreate(body.id, body.name);
    if (!p) { res.writeHead(400, { 'Content-Type': MIME['.json'] }); return res.end(JSON.stringify({ ok: false })); }
    profiles.touch(p);
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, profile: profiles.publicView(p) }));
  }

  if (url.pathname === '/api/leaderboard') {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ leaderboard: profiles.leaderboard(20), tiers: TIERS }));
  }

  if (url.pathname === '/healthz') { res.writeHead(200); return res.end('ok'); }

  // three.js 부가 기능(후처리 효과 등): /vendor/jsm/... → node_modules/three/examples/jsm/...
  if (url.pathname.startsWith('/vendor/jsm/')) {
    const sub = safeDecode(url.pathname.slice('/vendor/jsm/'.length));
    if (sub === null) { res.writeHead(400); return res.end('bad request'); }
    const file = path.normalize(path.join(THREE_JSM, sub));
    if (!file.startsWith(THREE_JSM + path.sep) || !file.endsWith('.js')) { res.writeHead(403); return res.end(); }
    return fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'public, max-age=86400' });
      res.end(data);
    });
  }

  if (VENDOR[url.pathname]) {
    return fs.readFile(VENDOR[url.pathname], (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'public, max-age=86400' });
      res.end(data);
    });
  }

  let rel = safeDecode(url.pathname);
  if (rel === null) { res.writeHead(400); return res.end('bad request'); }
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

const makeHandler = (rooms, profiles) => (req, res) => {
  handleHttp(req, res, rooms, profiles).catch((e) => {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
};

async function loadCert() {
  const keyFile = path.join(CERT_DIR, 'key.pem');
  const certFile = path.join(CERT_DIR, 'cert.pem');
  if (fs.existsSync(keyFile) && fs.existsSync(certFile)) {
    return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
  }
  const selfsigned = require('selfsigned');
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'motion.local' }], {
    algorithm: 'sha256',
    keySize: 2048,
  });
  fs.mkdirSync(CERT_DIR, { recursive: true });
  fs.writeFileSync(keyFile, pems.private);
  fs.writeFileSync(certFile, pems.cert);
  return { key: pems.private, cert: pems.cert };
}

function attachWs(server, rooms) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 });
  wss.on('connection', (ws) => rooms.connect(ws));
  return wss;
}

async function start({ port = PORT, httpsPort = HTTPS_PORT, quiet = false, profileFile = path.join(__dirname, 'data', 'profiles.json'), databaseUrl = process.env.DATABASE_URL || '' } = {}) {
  const profiles = new ProfileStore(profileFile, { db: databaseUrl ? new ProfileDb(databaseUrl) : null });
  // 기록을 먼저 읽고 연다. DB가 느리거나 죽어 있어도 게임은 열리게 최대 8초만 기다린다
  await Promise.race([profiles.connectDb(), new Promise((r) => setTimeout(r, 8000).unref())]);
  const rooms = new RoomManager({ profiles });
  const servers = [];

  const onRequest = makeHandler(rooms, profiles);
  const httpServer = http.createServer(onRequest);
  attachWs(httpServer, rooms);
  await new Promise((r) => httpServer.listen(port, r));
  servers.push(httpServer);

  let httpsServer = null;
  if (httpsPort) {
    const cert = await loadCert();
    httpsServer = https.createServer(cert, onRequest);
    attachWs(httpsServer, rooms);
    await new Promise((r) => httpsServer.listen(httpsPort, r));
    servers.push(httpsServer);
  }

  const heartbeat = setInterval(() => rooms.heartbeat(), 15000);

  if (!quiet) {
    const ips = lanAddresses();
    console.log('\n🎮 모션 메타버스 서버 실행 중');
    console.log(`  게임 화면(PC):   http://localhost:${httpServer.address().port}/`);
    if (httpsServer) {
      for (const ip of ips) console.log(`  휴대폰/LAN:      https://${ip}:${httpsServer.address().port}/`);
      console.log('  (휴대폰에서 "안전하지 않음" 경고가 나오면 고급 → 계속 진행을 눌러 주세요)');
    }
    console.log('');
  }

  return {
    rooms,
    httpPort: httpServer.address().port,
    httpsPort: httpsServer ? httpsServer.address().port : null,
    close: async () => {
      clearInterval(heartbeat);
      rooms.closeAll();
      await profiles.close();
      return Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
    },
  };
}

if (require.main === module) {
  start().then((srv) => {
    // Render는 쉬거나 다시 배포할 때 SIGTERM을 보낸다. 밀린 기록을 저장하고 끝낸다
    for (const sig of ['SIGTERM', 'SIGINT']) {
      process.once(sig, () => {
        setTimeout(() => process.exit(0), 5000).unref();
        srv.close().catch((e) => console.error(e)).finally(() => process.exit(0));
      });
    }
  }).catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { start };
