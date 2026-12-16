/*
 * 3D 원목 알까기 게임 화면 (three.js)
 * 따뜻한 다실 원목 테이블 위 비자나무 바둑판, 광택 바둑알, 조준 화살표·파워 게이지, 충돌 불꽃, 낙하 연출.
 */
import * as THREE from 'three';
import { keepNatural } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, makeRnd, esc, angLerp, shadowed,
  createRenderer, createComposer, makeCanvasTex, speckle, createViewerSession,
} from './viewer-common.js';

const W = window.AlggagiWorld;
const R = W.RULES;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);
const rnd = makeRnd(23);

const SLOT_STYLES = [
  { body: 0x1e222a, rim: 0xf97316, hex: '#f97316' }, // 흑돌 + 주황 링
  { body: 0xf4f1e8, rim: 0x22d3ee, hex: '#22d3ee' }, // 백돌 + 청록 링
  { body: 0x7c2d12, rim: 0xa3e635, hex: '#a3e635' }, // 자단 + 연두 링
  { body: 0x1e3a5f, rim: 0xf472b6, hex: '#f472b6' }, // 청옥 + 분홍 링
];

// ======================= 렌더러, 장면 =======================
const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1410);
scene.fog = new THREE.Fog(0x1b1410, 26, 68);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 140);
camera.position.set(0, 14, 12);

// 따뜻한 다실 조명
scene.add(new THREE.HemisphereLight(0xffe8cc, 0x3b2618, 0.54));
const keyLight = new THREE.DirectionalLight(0xfff0d6, 1.92);
keyLight.position.set(8, 18, 10);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(keyLight.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 4, far: 45 });
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.02;
scene.add(keyLight);

const rimLight = new THREE.PointLight(0xffb86c, 22, 30, 1.5);
rimLight.position.set(-9, 8, -9);
scene.add(rimLight);

const canvasTex = makeCanvasTex(renderer, false);

// ======================= 원목 테이블 & 바둑판 =======================
const BOARD_H = 0.9;
const BOARD_SIZE = W.BOARD_HALF * 2;

// 배경 다실 바닥(짙은 호두나무 마루)
{
  const floorTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2a1d15';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      g.fillStyle = i % 2 ? 'rgba(60,40,26,.22)' : 'rgba(18,11,7,.26)';
      g.fillRect(0, (i / 140) * h, w, 2 + rnd() * 4);
    }
    g.strokeStyle = 'rgba(10,6,4,.45)';
    g.lineWidth = 2;
    for (let y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    speckle(g, w, h, 3500, ['#38261b', '#20150e'], [1, 2], 0.4);
  }, { repeat: [6, 6] });
  const floor = shadowed(new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.05 }),
  ), false, true);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -BOARD_H - 1.4;
  scene.add(floor);
}

// 바둑판 상면(비자나무 결 + 먹선 격자 + 화점 + 중앙 링)
const boardTopTex = canvasTex(1024, 1024, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#dba664');
  grad.addColorStop(0.5, '#cf9450');
  grad.addColorStop(1, '#c38540');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // 나뭇결
  for (let i = 0; i < 240; i++) {
    g.strokeStyle = i % 3 === 0 ? 'rgba(120,68,22,.14)' : 'rgba(255,220,165,.10)';
    g.lineWidth = 1 + rnd() * 2.5;
    const x = rnd() * w;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= h; y += 64) g.lineTo(x + Math.sin(y * 0.01 + i) * 7, y);
    g.stroke();
  }
  speckle(g, w, h, 7000, ['#a96d32', '#e7b87c', '#915b28'], [1, 2], 0.25);

  // 먹선 격자 (11x11)
  const pad = 74;
  const step = (w - pad * 2) / (W.GRID - 1);
  g.strokeStyle = 'rgba(32,20,12,.78)';
  g.lineWidth = 3;
  for (let i = 0; i < W.GRID; i++) {
    const p = pad + i * step;
    g.beginPath(); g.moveTo(p, pad); g.lineTo(p, h - pad); g.stroke();
    g.beginPath(); g.moveTo(pad, p); g.lineTo(w - pad, p); g.stroke();
  }
  // 외곽 테두리 강조
  g.lineWidth = 5;
  g.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  // 중앙 크로키놀 스타일 황금 링
  g.strokeStyle = 'rgba(255,232,165,.42)';
  g.lineWidth = 4;
  g.beginPath(); g.arc(w / 2, h / 2, step * 2.2, 0, Math.PI * 2); g.stroke();
  // 화점
  g.fillStyle = 'rgba(26,16,10,.88)';
  for (const [gx, gy] of [[2, 2], [8, 2], [2, 8], [8, 8], [5, 5]]) {
    g.beginPath(); g.arc(pad + gx * step, pad + gy * step, 7, 0, Math.PI * 2); g.fill();
  }
});

const sideWoodMat = new THREE.MeshStandardMaterial({ color: 0x9b622e, roughness: 0.55, metalness: 0.05 });
const topWoodMat = new THREE.MeshStandardMaterial({ map: boardTopTex, roughness: 0.38, metalness: 0.04 });
const boardMesh = shadowed(new THREE.Mesh(
  new THREE.BoxGeometry(BOARD_SIZE, BOARD_H, BOARD_SIZE),
  [sideWoodMat, sideWoodMat, topWoodMat, sideWoodMat, sideWoodMat, sideWoodMat],
), true, true);
boardMesh.position.y = -BOARD_H / 2;
scene.add(boardMesh);

// 바둑판 다리 4개
const legGeo = new RoundedBoxGeometry(1.15, 1.4, 1.15, 3, 0.12);
const legMat = new THREE.MeshStandardMaterial({ color: 0x5c361a, roughness: 0.6 });
for (const [lx, lz] of [[-4.1, -4.1], [4.1, -4.1], [-4.1, 4.1], [4.1, 4.1]]) {
  const leg = shadowed(new THREE.Mesh(legGeo, legMat), true, true);
  leg.position.set(lx, -BOARD_H - 0.7, lz);
  scene.add(leg);
}

// ======================= 돌(바둑알) & 조준 화살표 =======================
// 볼록한 바둑알 모양(구체를 납작하게)
const stoneGeo = new THREE.SphereGeometry(R.STONE_R, 28, 16);
stoneGeo.scale(1, 0.42, 1);
const ringGeo = new THREE.TorusGeometry(R.STONE_R * 0.72, 0.045, 10, 28);
ringGeo.rotateX(Math.PI / 2);

const stoneMap = new Map();
function buildStone(slot) {
  const st = SLOT_STYLES[slot % SLOT_STYLES.length];
  const g = new THREE.Group();
  const body = shadowed(new THREE.Mesh(
    stoneGeo,
    new THREE.MeshPhysicalMaterial({ color: st.body, roughness: 0.16, metalness: 0.06, clearcoat: 0.9, clearcoatRoughness: 0.12 }),
  ), true, true);
  body.position.y = R.STONE_R * 0.42;
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshStandardMaterial({ color: st.rim, emissive: st.rim, emissiveIntensity: 0.5, roughness: 0.3 }),
  );
  ring.position.y = R.STONE_R * 0.76;
  g.add(body, ring);
  scene.add(g);
  return { g, body, ring, x: 0, y: 0, z: 0, tx: 0, tz: 0, vy: 0, vx: 0, vz: 0, alive: true, fallen: false };
}

// 선택 표시 링 + 3D 조준 화살표
const selRing = new THREE.Mesh(
  new THREE.RingGeometry(R.STONE_R + 0.08, R.STONE_R + 0.2, 32),
  new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
);
selRing.rotation.x = -Math.PI / 2;
selRing.position.y = 0.025;
selRing.visible = false;
scene.add(selRing);

const aimGroup = new THREE.Group();
const arrowShaftMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x4ade80, emissiveIntensity: 1.4, roughness: 0.25 });
const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 1), arrowShaftMat);
arrowShaft.position.set(0, 0.22, 0.5);
const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 16), arrowShaftMat);
arrowHead.rotation.x = Math.PI / 2;
arrowHead.position.set(0, 0.22, 1.15);
aimGroup.add(arrowShaft, arrowHead);
aimGroup.visible = false;
scene.add(aimGroup);

// ======================= 스파크 파티클 =======================
const sparks = [];
const sparkGeo = new THREE.SphereGeometry(0.06, 6, 6);
function spawnSparks(x, z, color = 0xffe4a0, n = 10) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }));
    m.position.set(x, 0.25, z);
    scene.add(m);
    const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 4;
    sparks.push({ m, vx: Math.cos(a) * sp, vy: 1.5 + Math.random() * 3, vz: Math.sin(a) * sp, life: 0.35 + Math.random() * 0.2, age: 0 });
  }
}

// ======================= 상태 반영 =======================
const colorOf = new Map();
let game = null;
let shake = 0;

function sync(g) {
  game = g;
  g.players.forEach((p, i) => {
    const key = p.id || p.name;
    const slot = p.slot >= 0 ? p.slot : i;
    colorOf.set(key, SLOT_STYLES[slot % SLOT_STYLES.length].hex);
  });
  for (const r of g.roster || []) {
    colorOf.set(r.id, SLOT_STYLES[r.slot % SLOT_STYLES.length].hex);
  }

  const seen = new Set();
  for (const s of g.stones || []) {
    seen.add(s.id);
    let obj = stoneMap.get(s.id);
    if (!obj) {
      obj = buildStone(s.slot);
      obj.x = s.x; obj.z = s.z; obj.tx = s.x; obj.tz = s.z;
      stoneMap.set(s.id, obj);
    }
    obj.tx = s.x; obj.tz = s.z;
    obj.vx = s.vx; obj.vz = s.vz;
    if (obj.alive && !s.alive) {
      obj.alive = false;
      obj.vy = 0.5;
    } else if (!obj.alive && s.alive) {
      obj.alive = true; obj.fallen = false; obj.y = 0; obj.vy = 0; obj.g.rotation.set(0, 0, 0); obj.g.visible = true;
    }
  }
  for (const [id, obj] of stoneMap) if (!seen.has(id)) { scene.remove(obj.g); stoneMap.delete(id); }

  // 차례 뱃지
  const tb = $('turnBadge');
  if (g.phase === 'play' && g.turnName) {
    const col = colorOf.get(g.turnOwner) || '#fbbf24';
    const act = g.stage === 'charge'
      ? `파워 모으는 중! <span class="power-bar"><b style="width:${Math.round((g.power || 0) * 100)}%"></b></span>`
      : g.stage === 'aim' ? '조준 중 (A 파워 · B 돌 변경)' : '이동 중…';
    tb.innerHTML = `<i style="background:${col}"></i>${esc(g.turnName)} · ${act}`;
    tb.classList.remove('hidden');
  } else {
    tb.classList.add('hidden');
  }
  session.renderUI(g);
}

// ======================= 네트워크, 효과, 소리 =======================
const sound = createSound('alggagi', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 7)) });
const session = createViewerSession({
  gameKind: 'alggagi',
  params,
  colorOf,
  sound,
  sfx,
  onSync: sync,
  onFx,
  formatResult: (p) => `${p.score}점 · 남은 돌 ${p.remain ?? 0}개`,
  musicLevels: [0.18, 0.28],
});
const { net, banner, popAt } = session;

function onFx(m) {
  if (m.fx === 'flick') {
    spawnSparks(m.x, m.z, 0xfde047, 8);
    sfx('flick', m.x);
  } else if (m.fx === 'clack') {
    spawnSparks(m.x, m.z, 0xfff3d0, 12);
    shake = Math.max(shake, (m.strength || 0.4) * 0.25);
    sfx('clack', m.x);
  } else if (m.fx === 'fall') {
    popAt(m.x, 0.9, m.z, '아웃!', 'bad');
    banner(`⚪ ${esc(m.name)} 돌 추락!`, 1500);
    sfx('fall', m.x);
  } else if (m.fx === 'select') {
    sfx('tick', m.x);
  }
}

// ======================= 후처리 & 카메라 =======================
const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [54, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 14, 12), camTarget = new THREE.Vector3(0, 0, 0);

function updateCamera(dt, t) {
  const want = new THREE.Vector3(), look = new THREE.Vector3(0, 0, 0);
  if (!game || game.phase === 'lobby') {
    const a = t * 0.22;
    want.set(Math.sin(a) * 12, 8.5, Math.cos(a) * 12);
    look.set(0, -0.2, 0);
  } else {
    const dist = camera.aspect < 1 ? 18 : 13.5;
    want.set(0, dist * 1.05, dist * 0.72);
    look.set(0, 0, 0.4);
  }
  const k = 1 - Math.exp(-dt * 3);
  camPos.lerp(want, k);
  camTarget.lerp(look, k);
  camera.position.copy(camPos);
  if (shake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-dt * 10);
  }
  camera.lookAt(camTarget);
}

// ======================= 루프 =======================
const clock = new THREE.Timer();
let smoothAim = Math.PI;

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  const kPos = 1 - Math.exp(-dt * 28);

  for (const obj of stoneMap.values()) {
    if (obj.alive) {
      obj.x += (obj.tx - obj.x) * kPos;
      obj.z += (obj.tz - obj.z) * kPos;
      obj.g.position.set(obj.x, 0, obj.z);
    } else if (!obj.fallen) {
      obj.vy -= 22 * dt;
      obj.x += obj.vx * dt * 0.6;
      obj.z += obj.vz * dt * 0.6;
      obj.y += obj.vy * dt;
      obj.g.position.set(obj.x, obj.y, obj.z);
      obj.g.rotation.x += dt * 4;
      obj.g.rotation.z += dt * 3;
      if (obj.y < -4) { obj.fallen = true; obj.g.visible = false; }
    }
  }

  // 조준 화살표 & 선택 링
  const showAim = game && game.phase === 'play' && (game.stage === 'aim' || game.stage === 'charge') && game.selectedId;
  const selObj = showAim ? stoneMap.get(game.selectedId) : null;
  if (selObj && selObj.alive) {
    selRing.visible = true;
    selRing.position.set(selObj.x, 0.03, selObj.z);
    selRing.scale.setScalar(1 + Math.sin(t * 7) * 0.07);
    smoothAim = angLerp(smoothAim, game.aim || 0, 1 - Math.exp(-dt * 32));
    aimGroup.visible = true;
    aimGroup.position.set(selObj.x, 0, selObj.z);
    aimGroup.rotation.y = smoothAim;
    const pow = game.stage === 'charge' ? (game.power || 0.2) : 0.45;
    const len = 0.8 + pow * 2.6;
    arrowShaft.scale.z = len;
    arrowShaft.position.z = R.STONE_R + len / 2;
    arrowHead.position.z = R.STONE_R + len + 0.18;
    const col = game.stage === 'charge'
      ? new THREE.Color().setHSL((1 - pow) * 0.33, 0.95, 0.55)
      : new THREE.Color(0xfde047);
    arrowShaftMat.color.copy(col);
    arrowShaftMat.emissive.copy(col);
  } else {
    selRing.visible = false;
    aimGroup.visible = false;
  }

  for (let i = sparks.length - 1; i >= 0; i--) {
    const sp = sparks[i];
    sp.age += dt;
    sp.vy -= 14 * dt;
    sp.m.position.x += sp.vx * dt;
    sp.m.position.y = Math.max(0.05, sp.m.position.y + sp.vy * dt);
    sp.m.position.z += sp.vz * dt;
    sp.m.material.opacity = Math.max(0, 1 - sp.age / sp.life);
    if (sp.age >= sp.life) { scene.remove(sp.m); sp.m.material.dispose(); sparks.splice(i, 1); }
  }

  updateCamera(dt, t);
  session.projectPops(camera, innerWidth, innerHeight);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__alggagi = { sound, scene, camera, renderer, stoneMap, get game() { return game; }, net, THREE };
