/*
 * 3D 보물섬 치킨게임 화면 (three.js)
 * 횃불이 타오르는 고대 신전 던전, 1장씩 뒤집히는 3D 보물/함정 석판, 빛나는 보석 더미, 탐험가 & 캠프 텐트.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, makeRnd, esc, shadowed,
  createRenderer, createComposer, makeCanvasTex, speckle, createViewerSession,
} from './viewer-common.js';

const W = window.TreasureWorld;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);
const rnd = makeRnd(53);

const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 1.15 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120d10);
scene.fog = new THREE.FogExp2(0x120d10, 0.025);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 160);
camera.position.set(0, 12, 14);

scene.add(new THREE.HemisphereLight(0xffcf96, 0x26171a, 0.8));
const dir = new THREE.DirectionalLight(0xffddb5, 1.8);
dir.position.set(6, 16, 10);
dir.castShadow = true;
dir.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(dir.shadow.camera, { left: -16, right: 16, top: 14, bottom: -14, near: 2, far: 45 });
scene.add(dir);

const torchLights = [];
for (const [tx, tz] of [[-7, -4], [0, -4], [7, -4], [-7, 4], [7, 4]]) {
  const pl = new THREE.PointLight(0xff8c32, 22, 16, 1.5);
  pl.position.set(tx, 2.8, tz);
  scene.add(pl);
  torchLights.push({ pl, phase: rnd() * 6 });
  // 횃불 기둥
  const post = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.5, 8), new THREE.MeshStandardMaterial({ color: 0x4b3628, roughness: 0.9 })), true, true);
  post.position.set(tx, 1.25, tz);
  const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  flame.position.set(tx, 2.65, tz);
  scene.add(post, flame);
}

const canvasTex = makeCanvasTex(renderer, false);

// 신전 돌바닥 + 캠프 텐트(왼쪽 x=-8.5)
{
  const floorTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2d2320';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(10,6,6,.55)';
    g.lineWidth = 3;
    for (let i = 0; i < w; i += 64) { g.strokeRect(i, 0, 64, h); g.strokeRect(0, i, w, 64); }
    speckle(g, w, h, 5000, ['#3d302a', '#221a18', '#4f3e34'], [1, 3], 0.45);
  }, { repeat: [8, 8] });
  const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.88 })), false, true);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // 캠프 텐트
  const tent = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.1, 4), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75 })), true, true);
  tent.rotation.y = Math.PI / 4;
  tent.position.set(-8.6, 1.05, 0);
  scene.add(tent);
  const fire = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 6), new THREE.MeshBasicMaterial({ color: 0xff9f1c }));
  fire.position.set(-7.1, 0.35, 1.4);
  scene.add(fire);
}

// 3D 석판 타일 생성
const tileGroup = new THREE.Group();
scene.add(tileGroup);
const tileGeo = new RoundedBoxGeometry(1.85, 0.24, 2.3, 2, 0.06);
const gemGeo = new THREE.OctahedronGeometry(0.22, 0);
const tileMeshes = new Map();

function tilePos(idx) {
  const col = idx % 6;
  const row = Math.floor(idx / 6);
  return { x: -4.2 + col * 2.25, z: -2.5 + row * 2.8 };
}

function makeTileTex(t) {
  return canvasTex(256, 320, (g, w, h) => {
    g.fillStyle = t.kind === 'hazard' ? '#3b151a' : t.kind === 'relic' ? '#4a3510' : '#1b2b38';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = t.kind === 'hazard' ? '#ef4444' : t.kind === 'relic' ? '#facc15' : '#38bdf8';
    g.lineWidth = 10;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = 'bold 84px system-ui';
    g.fillText(t.kind === 'hazard' ? (t.icon || '⚠️') : t.kind === 'relic' ? '👑' : '💎', w / 2, 145);
    g.font = 'bold 42px system-ui';
    g.fillStyle = t.kind === 'hazard' ? '#fca5a5' : '#fde68a';
    g.fillText(t.kind === 'hazard' ? t.label : `+${t.val}`, w / 2, 240);
  });
}

function buildTile(t, idx) {
  const g = new THREE.Group();
  const topMat = new THREE.MeshStandardMaterial({ map: makeTileTex(t), roughness: 0.4 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x4b423b, roughness: 0.7 });
  const slab = shadowed(new THREE.Mesh(tileGeo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]), true, true);
  slab.position.y = 0.12;
  g.add(slab);
  const gemHolder = new THREE.Group();
  gemHolder.position.y = 0.42;
  g.add(gemHolder);
  const p = tilePos(idx);
  g.position.set(p.x, 0, p.z);
  g.rotation.z = Math.PI; // 뒤집히며 등장
  tileGroup.add(g);
  return { g, gemHolder, flip: 0, rem: -1 };
}

function paintRemGems(obj, rem, isRelic) {
  if (obj.rem === rem) return;
  obj.rem = rem;
  while (obj.gemHolder.children.length) obj.gemHolder.remove(obj.gemHolder.children[0]);
  const n = Math.min(rem, 8);
  const mat = new THREE.MeshStandardMaterial({
    color: isRelic ? 0xfacc15 : 0xf43f5e,
    emissive: isRelic ? 0xf59e0b : 0xe11d48,
    emissiveIntensity: 0.75, roughness: 0.15, metalness: 0.3,
  });
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(gemGeo, mat);
    const a = (i / Math.max(1, n)) * Math.PI * 2;
    m.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
    m.scale.setScalar(isRelic ? 1.4 : 0.85);
    obj.gemHolder.add(m);
  }
}

// 탐험가 3D 피규어
const explorers = new Map();
function buildExplorer(colHex) {
  const g = new THREE.Group();
  const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.65, 14), new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.45 })), true, true);
  body.position.y = 0.34;
  const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), new THREE.MeshStandardMaterial({ color: 0xfde2c4, roughness: 0.5 })), true, true);
  head.position.y = 0.82;
  const hat = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.16, 14), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })), true, false);
  hat.position.y = 1.0;
  g.add(body, head, hat);
  scene.add(g);
  return { g, x: -7, z: 0, tx: -7, tz: 0 };
}

const colorOf = new Map();
let game = null;
function playerColor(id, idx) { if (!colorOf.has(id)) colorOf.set(id, COLORS[idx % COLORS.length]); return colorOf.get(id); }

function sync(g) {
  game = g;
  const seenT = new Set();
  (g.path || []).forEach((t, idx) => {
    seenT.add(t.id);
    let obj = tileMeshes.get(t.id);
    if (!obj) { obj = buildTile(t, idx); tileMeshes.set(t.id, obj); }
    paintRemGems(obj, t.rem || 0, t.kind === 'relic');
  });
  for (const [id, obj] of tileMeshes) if (!seenT.has(id)) { tileGroup.remove(obj.g); tileMeshes.delete(id); }

  const list = [
    ...g.players.map((p, i) => ({ ...p, key: p.id || p.name, cIdx: i })),
    ...(g.bots || []).map((b, i) => ({ ...b, key: b.id, cIdx: g.players.length + i, connected: true })),
  ];
  const seenE = new Set();
  const lastIdx = Math.max(0, (g.path || []).length - 1);
  const front = g.path && g.path.length ? tilePos(lastIdx) : { x: -4.2, z: 0 };

  list.forEach((p, idx) => {
    if (!p.connected && g.phase === 'lobby') return;
    seenE.add(p.key);
    const col = playerColor(p.key, p.cIdx);
    let ex = explorers.get(p.key);
    if (!ex) {
      ex = buildExplorer(col);
      explorers.set(p.key, ex);
      ex.label = document.createElement('div');
      ex.label.className = 'tag';
      $('labels').appendChild(ex.label);
    }
    const spread = (idx - (list.length - 1) / 2) * 0.72;
    if (g.phase === 'lobby' || !p.inCave) {
      ex.tx = -7.6 + (idx % 2) * 0.9;
      ex.tz = spread;
    } else {
      ex.tx = front.x + Math.cos(idx * 1.4) * 0.7;
      ex.tz = front.z + 1.45 + Math.sin(idx * 1.4) * 0.35;
    }
    const bagTxt = p.inCave && g.phase === 'play' ? ` (+${p.bag || 0})` : '';
    const checkTxt = g.stage === 'choose' && p.inCave && p.chosen ? ' ✓' : '';
    ex.label.innerHTML = `<i style="background:${col}"></i>${esc(p.name)} · 💎${p.score}${bagTxt}${checkTxt}`;
  });
  for (const [k, ex] of explorers) if (!seenE.has(k)) { scene.remove(ex.g); ex.label.remove(); explorers.delete(k); }

  if (g.phase === 'play') {
    $('timer').textContent = `${g.round}/${g.totalRounds} 라운드`;
    const sb = $('stageBadge');
    if (g.stage === 'choose') {
      const left = Math.max(1, Math.ceil(((g.stageUntil || 0) - net.serverNow()) / 1000));
      sb.textContent = `선택 시간 ${left}초! A 계속 탐험 · B 캠프 귀환`;
    } else if (g.stage === 'reveal') {
      sb.textContent = '🔦 새로운 동굴 타일 공개!';
    } else {
      sb.textContent = g.busted ? `💥 ${g.busted} 2회! 라운드 종료` : '⛺ 라운드 종료! 다음 탐험 준비…';
    }
    sb.classList.remove('hidden');
  } else {
    $('stageBadge').classList.add('hidden');
  }
  session.renderUI(g);
}

const sound = createSound('treasure', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 10)) });
const session = createViewerSession({
  gameKind: 'treasure', params, colorOf, sound, sfx, onSync: sync, onFx,
  formatResult: (p) => `💎 ${p.score}개`,
  musicLevels: [0.2, 0.3],
});
const { net, banner, popAt } = session;

function onFx(m) {
  if (m.fx === 'gem') {
    const p = tilePos((m.step || 1) - 1);
    popAt(p.x, 1.4, p.z, m.relic ? '👑 유물 +10' : `💎 +${m.val}`, 'big');
    sfx(m.val >= 10 || m.relic ? 'eatBig' : 'eat', p.x);
  } else if (m.fx === 'hazard') {
    const p = tilePos((m.step || 1) - 1);
    popAt(p.x, 1.5, p.z, `${m.icon || '⚠️'} ${m.label}`, 'bad');
    sfx(m.bust ? 'boom' : 'hurt', p.x);
    if (m.bust) banner(`💥 ${esc(m.label)} 2회 등장! 동굴 탐험대 전멸!`, 2400);
  } else if (m.fx === 'camp') {
    popAt(-7.5, 1.6, 0, `⛺ +${m.gained}`, '');
    sfx('repair', -7);
  } else if (m.fx === 'roundEnd') {
    banner(esc(m.message || `${m.round}라운드 종료`), 2200);
  }
}

const { composer } = createComposer({ renderer, scene, camera, bloom: [0.45, 0.5, 0.85], fov: [56, 38] });
const camPos = new THREE.Vector3(0, 12, 14), camTarget = new THREE.Vector3(0, 0, 0);
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();

  for (const tl of torchLights) tl.pl.intensity = 20 + Math.sin(t * 9 + tl.phase) * 4;
  for (const obj of tileMeshes.values()) {
    obj.flip = Math.min(1, obj.flip + dt * 3.2);
    obj.g.rotation.z = (1 - obj.flip) * Math.PI;
    obj.gemHolder.rotation.y = t * 1.6;
  }
  const kPos = 1 - Math.exp(-dt * 8);
  for (const ex of explorers.values()) {
    ex.x += (ex.tx - ex.x) * kPos;
    ex.z += (ex.tz - ex.z) * kPos;
    ex.g.position.set(ex.x, Math.abs(Math.sin(t * 6 + ex.x)) * 0.08, ex.z);
  }

  const dist = camera.aspect < 1 ? 22 : 16;
  const want = new THREE.Vector3(0, dist * 0.82, dist * 0.78);
  camPos.lerp(want, 1 - Math.exp(-dt * 3));
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  const w = innerWidth, h = innerHeight;
  for (const ex of explorers.values()) {
    tmpV.set(ex.x, 1.35, ex.z).project(camera);
    const vis = tmpV.z < 1;
    ex.label.style.display = vis ? '' : 'none';
    if (vis) { ex.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; ex.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  }
  session.projectPops(camera, w, h);
  session.tickHUD(game);
  if (game && game.phase === 'play' && game.stage === 'choose') {
    const left = Math.max(1, Math.ceil(((game.stageUntil || 0) - net.serverNow()) / 1000));
    $('stageBadge').textContent = `선택 시간 ${left}초! A 계속 탐험 · B 캠프 귀환`;
  }
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__treasure = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
