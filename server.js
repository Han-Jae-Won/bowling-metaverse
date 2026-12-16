'use strict';
/*
 * 볼링 메타버스 실시간 서버
 *  - 정적 파일(public/) 제공
 *  - WebSocket(/ws): 방 단위로 컨트롤러(휴대폰)와 뷰어(게임 화면)를 연결
 *  - 휴대폰 센서는 HTTPS에서만 동작하므로, 로컬에서는 자체 서명 인증서로 HTTPS도 같이 연다.
 *
 * 환경 변수
 *  PORT        HTTP 포트 (기본 3000)
 *  HTTPS_PORT  HTTPS 포트 (기본 3443, 0이면 끔. 클라우드처럼 앞단에서 HTTPS를 주면 0)
 */
const http = require('http');
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');
const { RoomManager } = require('./src/rooms');

const PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 3443);
const PUBLIC_DIR = path.join(__dirname, 'public');
const CERT_DIR = path.join(__dirname, '.cert');

// 브라우저에서 쓰는 라이브러리(node_modules에서 바로 제공, 인터넷 없는 LAN에서도 동작)
const VENDOR = {
  '/vendor/three.module.js': path.join(path.dirname(require.resolve('three')), 'three.module.js'),
  '/vendor/three.core.js': path.join(path.dirname(require.resolve('three')), 'three.core.js'),
  '/vendor/cannon-es.js': path.join(path.dirname(require.resolve('cannon-es')), 'cannon-es.js'),
};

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
function controllerUrl(req, room, kind) {
  // 볼링은 controller.html, 파티 게임은 공용 컨트롤러 play.html
  const page = kind && kind !== 'bowling' ? 'play.html' : 'controller.html';
  const q = `/${page}?room=${encodeURIComponent(room)}`;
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

const roomKind = (rooms, code) => { const r = rooms.rooms.get(code); return r ? r.kind : null; };

const MAX_SWING_LOG = 256 * 1024;

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('too-big')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleHttp(req, res, rooms) {
  const url = new URL(req.url, 'http://x');

  // 실기기 감도 조정용 스윙 기록: 컨트롤러가 올리고, 게임 화면에서 한 파일로 받는다(방이 있는 동안만 메모리에 보관)
  if (url.pathname === '/api/swing-log' || url.pathname === '/api/swing-logs') {
    const room = rooms.rooms.get((url.searchParams.get('room') || '').toUpperCase());
    if (!room) { res.writeHead(404); return res.end('no room'); }
    if (req.method === 'POST' && url.pathname === '/api/swing-log') {
      let log;
      try { log = JSON.parse(await readBody(req, MAX_SWING_LOG)); } catch { res.writeHead(400); return res.end('bad log'); }
      room.addSwingLog(log);
      res.writeHead(204); return res.end();
    }
    if (req.method === 'GET' && url.pathname === '/api/swing-logs') {
      res.writeHead(200, {
        'Content-Type': MIME['.json'], 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="swing-logs-${room.code}.json"`,
      });
      return res.end(JSON.stringify({ room: room.code, at: new Date().toISOString(), logs: room.swingLogs }));
    }
    res.writeHead(405); return res.end();
  }

  if (url.pathname === '/qr.svg') {
    const room = (url.searchParams.get('room') || '').toUpperCase();
    if (!RoomManager.isValidCode(room)) { res.writeHead(400); return res.end('bad room'); }
    const link = controllerUrl(req, room, roomKind(rooms, room));
    const svg = await QRCode.toString(link, { type: 'svg', margin: 1, width: 240 });
    res.writeHead(200, { 'Content-Type': MIME['.svg'], 'Cache-Control': 'no-store' });
    return res.end(svg);
  }

  if (url.pathname === '/api/controller-url') {
    const room = (url.searchParams.get('room') || '').toUpperCase();
    if (!RoomManager.isValidCode(room)) { res.writeHead(400); return res.end('bad room'); }
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ url: controllerUrl(req, room, roomKind(rooms, room)) }));
  }

  if (url.pathname === '/healthz') { res.writeHead(200); return res.end('ok'); }

  if (VENDOR[url.pathname]) {
    return fs.readFile(VENDOR[url.pathname], (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'public, max-age=86400' });
      res.end(data);
    });
  }

  let rel = decodeURIComponent(url.pathname);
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

const makeHandler = (rooms) => (req, res) => {
  handleHttp(req, res, rooms).catch((e) => {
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
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'bowling.local' }], {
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

async function start({ port = PORT, httpsPort = HTTPS_PORT, quiet = false, resultTimeout, noServerSim } = {}) {
  const rooms = new RoomManager({ resultTimeout, noServerSim });
  const servers = [];

  const onRequest = makeHandler(rooms);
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
    console.log('\n🎳 볼링 서버 실행 중');
    console.log(`  게임 화면(PC):   http://localhost:${httpServer.address().port}/viewer.html`);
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
    close: () => {
      clearInterval(heartbeat);
      rooms.closeAll();
      return Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
    },
  };
}

if (require.main === module) {
  start().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { start };
