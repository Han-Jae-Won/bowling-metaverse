/*
 * 3D 보드 폭탄 대전 게임 화면 (three.js)
 * 13×11 돌바닥 격자 보드, 철기둥, 파괴 가능한 나무 상자, 심지 타는 3D 폭탄, 십자 화염 기둥, 헬멧 캐릭터.
 */
import * as THREE from 'three';
import { keepNatural, surf } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, esc, angLerp, shadowed,
  createRenderer, createComposer, makeCanvasTex, speckle, createViewerSession,
} from './viewer-common.js';

const W = window.BomberWorld;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);

const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1c1a18);
scene.fog = new THREE.Fog(0x1c1a18, 28, 78);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 160);
camera.position.set(0, 17, 13);

scene.add(new THREE.HemisphereLight(0xfef3c7, 0x1e293b, 0.57));
const sun = new THREE.DirectionalLight(0xffedd5, 1.84);
sun.position.set(10, 22, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 4, far: 50 });
scene.add(sun);

const canvasTex = makeCanvasTex(renderer, false);

// 돌바닥 + 고정 벽 기둥
{
  const floorTex = canvasTex(512, 512, (g, w, h) => {
    surf.tiles({ a: '#8a8478', b: '#7a746a', n: 2, grout: '#4a463f', gw: 4, stone: true })(g, w, h);
  }, { repeat: [W.COLS / 2, W.ROWS / 2], wrap: true });
  const floor = shadowed(new THREE.Mesh(
    new THREE.BoxGeometry(W.COLS * W.CELL, 0.4, W.ROWS * W.CELL),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }),
  ), false, true);
  floor.position.y = -0.2;
  scene.add(floor);

  const wallGeo = new RoundedBoxGeometry(W.CELL * 0.96, 1.05, W.CELL * 0.96, 2, 0.08);
  const wallMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.cobble({ base: '#6a655c' })), roughness: 0.9 });
  for (let gy = 0; gy < W.ROWS; gy++) for (let gx = 0; gx < W.COLS; gx++) {
    if (!W.isWall(gx, gy)) continue;
    const p = W.toWorld(gx, gy);
    const m = shadowed(new THREE.Mesh(wallGeo, wallMat), true, true);
    m.position.set(p.x, 0.52, p.z);
    scene.add(m);
  }
}

// 파괴 가능한 나무 상자 풀
const crateGeo = new RoundedBoxGeometry(W.CELL * 0.9, 0.92, W.CELL * 0.9, 2, 0.06);
const crateMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w, h) => { surf.planks({ base: [150, 108, 64], n: 4, varied: 0.15 })(g, w, h); g.strokeStyle = 'rgba(60,38,20,0.85)'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14); g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, h - 10); g.stroke(); }), roughness: 0.8 });
const crateMeshes = [];
for (let i = 0; i < W.COLS * W.ROWS; i++) {
  const gx = i % W.COLS, gy = Math.floor(i / W.COLS);
  const p = W.toWorld(gx, gy);
  const m = shadowed(new THREE.Mesh(crateGeo, crateMat), true, true);
  m.position.set(p.x, 0.46, p.z);
  m.visible = false;
  scene.add(m);
  crateMeshes.push(m);
}

// 폭탄, 화염, 아이템, 캐릭터
const bombGeo = new THREE.SphereGeometry(0.42, 16, 12);
const bombMat = new THREE.MeshPhysicalMaterial({ color: 0x111827, roughness: 0.25, clearcoat: 0.8 });
const fuseMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
const bombMap = new Map();

const flameGeo = new THREE.BoxGeometry(W.CELL * 0.88, 0.95, W.CELL * 0.88);
const flameMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xff6b00, emissiveIntensity: 2.2, transparent: true, opacity: 0.85 });
const flameMap = new Map();

const itemGeo = new THREE.OctahedronGeometry(0.28, 0);
const itemMats = {
  fire: new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.9 }),
  bomb: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 }),
  speed: new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
};
const itemMap = new Map();

const actors = new Map();
function buildBomber(colHex) {
  const root = new THREE.Group();
  const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.52, 14), new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.35 })), true, true);
  body.position.y = 0.26;
  const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })), true, true);
  head.position.y = 0.7;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1 }));
  visor.position.set(0, 0.72, 0.21);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: colHex, emissive: colHex, emissiveIntensity: 0.5 }));
  pom.position.y = 1.02;
  root.add(body, head, visor, pom);
  scene.add(root);
  return { root, x: 0, z: 0, tx: 0, tz: 0, h: 0, th: 0, alive: true };
}

const colorOf = new Map();
let game = null, shake = 0;
function playerColor(id, idx) { if (!colorOf.has(id)) colorOf.set(id, COLORS[idx % COLORS.length]); return colorOf.get(id); }

function sync(g) {
  game = g;
  (g.crates || []).forEach((v, i) => { if (crateMeshes[i]) crateMeshes[i].visible = !!v; });

  const bs = new Set();
  for (const b of g.bombs || []) {
    bs.add(b.id);
    let o = bombMap.get(b.id);
    if (!o) {
      const grp = new THREE.Group();
      grp.add(shadowed(new THREE.Mesh(bombGeo, bombMat), true, true));
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), fuseMat);
      f.position.y = 0.48;
      grp.add(f);
      scene.add(grp);
      o = { grp, x: b.x, z: b.z, tx: b.x, tz: b.z };
      bombMap.set(b.id, o);
    }
    o.tx = b.x; o.tz = b.z;
  }
  for (const [id, o] of bombMap) if (!bs.has(id)) { scene.remove(o.grp); bombMap.delete(id); }

  const fs = new Set();
  for (const f of g.flames || []) {
    fs.add(f.id);
    if (!flameMap.has(f.id)) {
      const p = W.toWorld(f.gx, f.gy);
      const m = new THREE.Mesh(flameGeo, flameMat);
      m.position.set(p.x, 0.48, p.z);
      scene.add(m);
      flameMap.set(f.id, m);
    }
  }
  for (const [id, m] of flameMap) if (!fs.has(id)) { scene.remove(m); flameMap.delete(id); }

  const is = new Set();
  for (const it of g.items || []) {
    is.add(it.id);
    if (!itemMap.has(it.id)) {
      const p = W.toWorld(it.gx, it.gy);
      const m = new THREE.Mesh(itemGeo, itemMats[it.t] || itemMats.fire);
      m.position.set(p.x, 0.42, p.z);
      scene.add(m);
      itemMap.set(it.id, m);
    }
  }
  for (const [id, m] of itemMap) if (!is.has(id)) { scene.remove(m); itemMap.delete(id); }

  const list = [
    ...g.players.map((p, i) => ({ ...p, key: p.id || p.name, cIdx: i })),
    ...(g.bots || []).map((b, i) => ({ ...b, key: b.id, cIdx: g.players.length + i, connected: true })),
  ];
  const seen = new Set();
  list.forEach((p, idx) => {
    if (!p.connected && g.phase === 'lobby') return;
    seen.add(p.key);
    const col = playerColor(p.key, p.cIdx);
    let a = actors.get(p.key);
    if (!a) {
      a = buildBomber(col);
      a.x = p.x ?? 0; a.z = p.z ?? 0;
      actors.set(p.key, a);
      a.label = document.createElement('div'); a.label.className = 'tag';
      $('labels').appendChild(a.label);
    }
    a.p = p;
    a.alive = p.alive !== false;
    if (g.phase === 'lobby') { a.tx = (idx - (list.length - 1) / 2) * 1.4; a.tz = 2; a.th = 0; }
    else { a.tx = p.x; a.tz = p.z; a.th = p.h; }
    a.label.innerHTML = `<i style="background:${col}"></i>${esc(p.name)}${g.phase !== 'lobby' ? ` · ${p.score}` : ''}`;
    a.label.classList.toggle('dead', g.phase !== 'lobby' && !a.alive);
  });
  for (const [k, a] of actors) if (!seen.has(k)) { scene.remove(a.root); a.label.remove(); actors.delete(k); }

  session.renderUI(g);
}

const sound = createSound('bomber', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 9)) });
const session = createViewerSession({
  gameKind: 'bomber', params, colorOf, sound, sfx, onSync: sync, onFx,
  formatResult: (p) => `${p.score}격파 · ${p.deaths || 0}번 폭파`,
  musicLevels: [0.2, 0.3],
  hasFeed: true,
});
const { net, popAt, feedLine } = session;

function onFx(m) {
  if (m.fx === 'boom') { shake = Math.max(shake, 0.35); sfx('boom', m.x); }
  else if (m.fx === 'mine') sfx('mine', m.x);
  else if (m.fx === 'flick') sfx('flick', m.x);
  else if (m.fx === 'eat') { popAt(m.x, 1.1, m.z, 'UP!', 'big'); sfx('repair', m.x); }
  else if (m.fx === 'kill') {
    popAt(m.x, 1.2, m.z, '💥', 'bad');
    sfx('boom', m.x);
    const col = (id) => colorOf.get(id) || '#fb923c';
    if (m.byName) feedLine(`<i style="background:${col(m.by)}"></i>${esc(m.byName)} 💣 <i style="background:${col(m.player)}"></i>${esc(m.name)}`);
    else feedLine(`💥 <i style="background:${col(m.player)}"></i>${esc(m.name)} 자폭!`);
  } else if (m.fx === 'spawn') sfx('spawn', m.x);
}

const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [56, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 17, 13), camTarget = new THREE.Vector3(0, 0, 0);
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  const kPos = 1 - Math.exp(-dt * 26);

  for (const o of bombMap.values()) {
    o.x += (o.tx - o.x) * kPos; o.z += (o.tz - o.z) * kPos;
    const pulse = 1 + Math.sin(t * 14) * 0.08;
    o.grp.position.set(o.x, 0.42, o.z);
    o.grp.scale.setScalar(pulse);
  }
  for (const m of itemMap.values()) {
    m.rotation.y = t * 2.4;
    m.position.y = 0.42 + Math.sin(t * 3 + m.position.x) * 0.08;
  }
  for (const a of actors.values()) {
    const p = a.p || {};
    if (Math.hypot(a.tx - a.x, a.tz - a.z) > 3) { a.x = a.tx; a.z = a.tz; }
    a.x += (a.tx - a.x) * kPos; a.z += (a.tz - a.z) * kPos;
    a.h = angLerp(a.h, a.th, 1 - Math.exp(-dt * 22));
    a.root.position.set(a.x, 0, a.z);
    a.root.rotation.y = a.h;
    a.root.visible = a.alive && (!p.inv || Math.sin(t * 20) > -0.3);
  }

  const dist = camera.aspect < 1 ? 24 : 18.5;
  const want = !game || game.phase === 'lobby'
    ? new THREE.Vector3(Math.sin(t * 0.2) * 14, 10, Math.cos(t * 0.2) * 14)
    : new THREE.Vector3(0, dist * 1.0, dist * 0.7);
  camPos.lerp(want, 1 - Math.exp(-dt * 3));
  camera.position.copy(camPos);
  if (shake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-dt * 9);
  }
  camera.lookAt(camTarget);

  const w = innerWidth, h = innerHeight;
  for (const a of actors.values()) {
    tmpV.set(a.x, 1.35, a.z).project(camera);
    const vis = a.alive && tmpV.z < 1;
    a.label.style.display = vis ? '' : 'none';
    if (vis) { a.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; a.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  }
  session.projectPops(camera, w, h);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__bomber = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
