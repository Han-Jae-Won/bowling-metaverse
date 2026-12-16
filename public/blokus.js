/*
 * 3D 입체 블록 땅따먹기 (Blokus 3D) 게임 화면 (three.js)
 * 12×12 아크릴 격자 보드, 젤리/유리 질감 3D 입체 블록, 실시간 배치 고스트 프리뷰.
 */
import * as THREE from 'three';
import { keepNatural, addTableRoom } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  $, isLowQuality, esc, shadowed,
  createRenderer, createComposer, makeCanvasTex, createViewerSession,
} from './viewer-common.js';

const W = window.BlokusWorld;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);

const SLOT_COLORS = [
  { col: 0x3b82f6, hex: '#3b82f6' },
  { col: 0xef4444, hex: '#ef4444' },
  { col: 0x22c55e, hex: '#22c55e' },
  { col: 0xeab308, hex: '#eab308' },
];

const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1c1814);
scene.fog = new THREE.Fog(0x1c1814, 26, 70);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 140);
camera.position.set(0, 14, 9.5);

scene.add(new THREE.HemisphereLight(0xf3e8ff, 0x1e1b2e, 0.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.76);
sun.position.set(8, 20, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 4, far: 45 });
scene.add(sun);

const canvasTex = makeCanvasTex(renderer, false);
const BOARD_W = W.N * W.CELL;
const cellPos = (x, y) => ({ x: (x - (W.N - 1) / 2) * W.CELL, z: (y - (W.N - 1) / 2) * W.CELL });

// 12x12 보드
{
  const gridTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b9b4aa';
    g.fillRect(0, 0, w, h);
    const step = w / W.N;
    for (let y = 0; y < W.N; y++) for (let x = 0; x < W.N; x++) {
      g.fillStyle = (x + y) % 2 ? '#aaa59b' : '#bdb8ae';
      g.fillRect(x * step + 3, y * step + 3, step - 6, step - 6);
    }
    // 4 모서리 출발 칸 표시
    W.CORNERS.forEach(([cx, cy], i) => {
      g.fillStyle = SLOT_COLORS[i].hex;
      g.globalAlpha = 0.35;
      g.fillRect(cx * step + 6, cy * step + 6, step - 12, step - 12);
      g.globalAlpha = 1;
    });
    g.strokeStyle = 'rgba(30,41,59,.35)';
    g.lineWidth = 3;
    for (let i = 0; i <= W.N; i++) {
      g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * step); g.lineTo(w, i * step); g.stroke();
    }
  });
  const base = shadowed(new THREE.Mesh(
    new RoundedBoxGeometry(BOARD_W + 0.8, 0.45, BOARD_W + 0.8, 3, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x4a4e54, roughness: 0.45 }),
  ), true, true);
  base.position.y = -0.24;
  scene.add(base);
  addTableRoom(scene, canvasTex, { y: -0.47 });

  const top = shadowed(new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_W, 0.06, BOARD_W),
    new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.4 }),
  ), false, true);
  top.position.y = 0.01;
  scene.add(top);
}

// 144개 3D 아크릴 블록 풀
const blockGeo = new RoundedBoxGeometry(W.CELL * 0.9, 0.44, W.CELL * 0.9, 3, 0.08);
const slotMats = SLOT_COLORS.map((s) => new THREE.MeshPhysicalMaterial({
  color: s.col, roughness: 0.15, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1,
}));
const placed = [];
for (let i = 0; i < W.N * W.N; i++) {
  const p = cellPos(i % W.N, Math.floor(i / W.N));
  const m = shadowed(new THREE.Mesh(blockGeo, slotMats[0]), true, true);
  m.position.set(p.x, 0.25, p.z);
  m.visible = false;
  scene.add(m);
  placed.push({ m, slot: -1, drop: 0 });
}

// 고스트 프리뷰 블록 (최대 5칸)
const ghostMatOk = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 0.8, transparent: true, opacity: 0.72 });
const ghostMatBad = new THREE.MeshStandardMaterial({ color: 0xf87171, emissive: 0xdc2626, emissiveIntensity: 0.6, transparent: true, opacity: 0.55 });
const ghosts = Array.from({ length: 5 }, () => {
  const m = new THREE.Mesh(blockGeo, ghostMatOk);
  m.visible = false;
  scene.add(m);
  return m;
});

const colorOf = new Map();
let game = null;
function sync(g) {
  game = g;
  (g.roster || []).forEach((r) => colorOf.set(r.id, SLOT_COLORS[r.slot % SLOT_COLORS.length].hex));
  g.players.forEach((p, i) => colorOf.set(p.id || p.name, SLOT_COLORS[(p.slot >= 0 ? p.slot : i) % SLOT_COLORS.length].hex));

  (g.board || []).forEach((slot, i) => {
    const b = placed[i];
    if (slot < 0) { b.slot = -1; b.m.visible = false; }
    else {
      if (b.slot !== slot) { b.slot = slot; b.m.material = slotMats[slot % slotMats.length]; b.drop = 1; }
      b.m.visible = true;
    }
  });

  const tb = $('turnBadge');
  if (g.phase === 'play' && g.turnName) {
    const col = colorOf.get(g.turnOwner) || '#c084fc';
    tb.innerHTML = `<i style="background:${col}"></i>${esc(g.turnName)} · 방향키 이동 · B 회전/변경 · A 놓기`;
    tb.classList.remove('hidden');
  } else tb.classList.add('hidden');
  session.renderUI(g);
}

const sound = createSound('blokus', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 7)) });
const session = createViewerSession({
  gameKind: 'blokus', params, colorOf, sound, sfx, onSync: sync, onFx,
  formatResult: (p) => `${p.score}칸`,
  musicLevels: [0.18, 0.28],
});
const { net, popAt } = session;

function onFx(m) {
  if (m.fx === 'place') {
    const p = cellPos(m.x, m.y);
    popAt(p.x, 1.1, p.z, `+${m.count}`, m.count >= 5 ? 'big' : '');
    sfx('clack', p.x);
  } else if (m.fx === 'select') sfx('tick', 0);
}

const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [56, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 14, 9.5), camTarget = new THREE.Vector3(0, 0, 0);
const clock = new THREE.Timer();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();

  for (const b of placed) {
    if (!b.m.visible) continue;
    if (b.drop > 0) {
      b.drop = Math.max(0, b.drop - dt * 4);
      b.m.position.y = 0.25 + b.drop * 1.1;
    } else b.m.position.y = 0.25;
  }

  // 고스트 블록
  const cells = game && game.phase === 'play' ? (game.ghost || []) : [];
  ghosts.forEach((m, i) => {
    if (i < cells.length && game.cursor) {
      const gx = game.cursor.x + cells[i][0], gy = game.cursor.y + cells[i][1];
      const p = cellPos(gx, gy);
      m.visible = true;
      m.material = game.valid ? ghostMatOk : ghostMatBad;
      m.position.set(p.x, 0.42 + Math.sin(t * 7) * 0.06, p.z);
    } else m.visible = false;
  });

  const dist = camera.aspect < 1 ? 20 : 14.5;
  const want = !game || game.phase === 'lobby'
    ? new THREE.Vector3(Math.sin(t * 0.2) * 12, 9.5, Math.cos(t * 0.2) * 12)
    : new THREE.Vector3(0, dist * 1.04, dist * 0.64);
  camPos.lerp(want, 1 - Math.exp(-dt * 3));
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  session.projectPops(camera, innerWidth, innerHeight);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__blokus = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
