/*
 * 3D 멀티 컬러 오델로 게임 화면 (three.js)
 * 초록 펠트 8×8 원목 보드, 3D 파도타기 돌 뒤집기 애니메이션, 유효 착수 칸 하이라이트.
 */
import * as THREE from 'three';
import { keepNatural, surf, addTableRoom } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  $, isLowQuality, esc, shadowed,
  createRenderer, createComposer, makeCanvasTex, speckle, createViewerSession,
} from './viewer-common.js';

const W = window.OthelloWorld;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);

const DISC_COLORS = [
  { col: 0x1c212b, hex: '#334155' }, // 흑
  { col: 0xf4f5f7, hex: '#f1f5f9' }, // 백
  { col: 0xef4444, hex: '#ef4444' }, // 적 (3~4인)
  { col: 0x3b82f6, hex: '#3b82f6' }, // 청 (4인)
];

const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1c1814);
scene.fog = new THREE.Fog(0x1c1814, 24, 65);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 140);
camera.position.set(0, 13, 8.5);

scene.add(new THREE.HemisphereLight(0xecfdf5, 0x1e2923, 0.57));
const sun = new THREE.DirectionalLight(0xfff7e6, 1.84);
sun.position.set(8, 18, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 4, far: 40 });
scene.add(sun);

const canvasTex = makeCanvasTex(renderer, false);
const BOARD_W = W.N * W.CELL;
const cellPos = (x, y) => ({ x: (x - (W.N - 1) / 2) * W.CELL, z: (y - (W.N - 1) / 2) * W.CELL });

// 원목 프레임 + 초록 펠트 8x8 보드
{
  const frame = shadowed(new THREE.Mesh(
    new RoundedBoxGeometry(BOARD_W + 1.1, 0.55, BOARD_W + 1.1, 3, 0.12),
    new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.planks({ base: [92, 58, 36], n: 8 })), roughness: 0.4 }),
  ), true, true);
  frame.position.y = -0.28;
  scene.add(frame);
  addTableRoom(scene, canvasTex, { y: -0.56, wood: [130, 96, 64] });

  const feltTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#2d5a3c';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 60000, ['rgba(255,255,255,0.04)', 'rgba(0,0,0,0.08)'], [1, 2]);
    g.strokeStyle = 'rgba(0,0,0,.55)';
    g.lineWidth = 4;
    const step = w / W.N;
    for (let i = 0; i <= W.N; i++) {
      g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * step); g.lineTo(w, i * step); g.stroke();
    }
  });
  const felt = shadowed(new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_W, 0.08, BOARD_W),
    new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.82 }),
  ), false, true);
  felt.position.y = 0.02;
  scene.add(felt);
}

// 64개 돌 슬롯 + 유효 칸 표시 링 + 커서
const discGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.18, 28);
const discs = [];
const validRings = [];
const ringGeo = new THREE.RingGeometry(0.24, 0.34, 24);
const ringMat = new THREE.MeshBasicMaterial({ color: 0x86efac, side: THREE.DoubleSide, transparent: true, opacity: 0.65 });

for (let i = 0; i < 64; i++) {
  const x = i % W.N, y = Math.floor(i / W.N);
  const p = cellPos(x, y);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.18, clearcoat: 0.9 });
  const m = shadowed(new THREE.Mesh(discGeo, mat), true, true);
  m.position.set(p.x, 0.15, p.z);
  m.visible = false;
  scene.add(m);
  discs.push({ m, mat, slot: -1, flip: 0, delay: 0, targetCol: new THREE.Color(0xffffff) });

  const r = new THREE.Mesh(ringGeo, ringMat);
  r.rotation.x = -Math.PI / 2;
  r.position.set(p.x, 0.075, p.z);
  r.visible = false;
  scene.add(r);
  validRings.push(r);
}

const cursorMesh = new THREE.Mesh(
  new THREE.RingGeometry(0.46, 0.56, 4),
  new THREE.MeshBasicMaterial({ color: 0xf0d9a0, side: THREE.DoubleSide }),
);
cursorMesh.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
cursorMesh.position.y = 0.09;
cursorMesh.visible = false;
scene.add(cursorMesh);

const colorOf = new Map();
let game = null;

function sync(g) {
  game = g;
  (g.roster || []).forEach((r) => colorOf.set(r.id, DISC_COLORS[r.slot % DISC_COLORS.length].hex));
  g.players.forEach((p, i) => colorOf.set(p.id || p.name, DISC_COLORS[(p.slot >= 0 ? p.slot : i) % DISC_COLORS.length].hex));

  const validSet = new Set(g.valid || []);
  const flipsList = g.lastFlips || [];
  (g.board || []).forEach((slot, i) => {
    const d = discs[i];
    if (slot < 0) {
      d.slot = -1;
      d.m.visible = false;
    } else {
      const changed = d.slot !== slot;
      const wasEmpty = d.slot < 0;
      d.slot = slot;
      d.m.visible = true;
      const col = DISC_COLORS[slot % DISC_COLORS.length].col;
      d.targetCol.setHex(col);
      if (wasEmpty) {
        d.mat.color.setHex(col);
        d.flip = 0.35; d.delay = 0;
      } else if (changed) {
        const order = flipsList.indexOf(i);
        d.flip = 1;
        d.delay = order >= 0 ? order * 0.06 : 0;
      }
    }
    validRings[i].visible = g.phase === 'play' && validSet.has(i);
  });

  const tb = $('turnBadge');
  if (g.phase === 'play' && g.turnName) {
    const col = colorOf.get(g.turnOwner) || '#6ee7b7';
    tb.innerHTML = `<i style="background:${col}"></i>${esc(g.turnName)} 차례 · 방향키/B 선택 → A 놓기`;
    tb.classList.remove('hidden');
  } else tb.classList.add('hidden');
  session.renderUI(g);
}

const sound = createSound('othello', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 6)) });
const session = createViewerSession({
  gameKind: 'othello', params, colorOf, sound, sfx, onSync: sync, onFx,
  formatResult: (p) => `${p.score}개`,
  musicLevels: [0.18, 0.28],
});
const { net, popAt } = session;

function onFx(m) {
  if (m.fx === 'flip') {
    const p = cellPos(m.at % W.N, Math.floor(m.at / W.N));
    popAt(p.x, 1.0, p.z, `+${m.count + 1}`, m.count >= 4 ? 'big' : '');
    sfx('clack', p.x);
  } else if (m.fx === 'select') {
    sfx('tick', 0);
  }
}

const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [54, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 13, 8.5), camTarget = new THREE.Vector3(0, 0, 0);
const clock = new THREE.Timer();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();

  for (const d of discs) {
    if (!d.m.visible) continue;
    if (d.delay > 0) { d.delay -= dt; continue; }
    if (d.flip > 0) {
      d.flip = Math.max(0, d.flip - dt * 2.8);
      const u = 1 - d.flip;
      d.m.position.y = 0.15 + Math.sin(u * Math.PI) * 0.75;
      d.m.rotation.x = u * Math.PI;
      if (u >= 0.5) d.mat.color.copy(d.targetCol);
      if (d.flip === 0) d.m.rotation.x = 0;
    } else {
      d.m.position.y = 0.15;
    }
  }

  if (game && game.phase === 'play' && game.cursor) {
    const p = cellPos(game.cursor.x, game.cursor.y);
    cursorMesh.visible = true;
    cursorMesh.position.set(p.x, 0.09, p.z);
    cursorMesh.scale.setScalar(1 + Math.sin(t * 8) * 0.06);
  } else cursorMesh.visible = false;

  const dist = camera.aspect < 1 ? 18 : 13;
  const want = !game || game.phase === 'lobby'
    ? new THREE.Vector3(Math.sin(t * 0.2) * 11, 9, Math.cos(t * 0.2) * 11)
    : new THREE.Vector3(0, dist * 1.06, dist * 0.62);
  camPos.lerp(want, 1 - Math.exp(-dt * 3));
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  session.projectPops(camera, innerWidth, innerHeight);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__othello = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
