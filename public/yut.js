/*
 * 3D 윷놀이 게임 화면 (three.js)
 * 가을 마당 멍석 위 원목 윷판, 4개의 3D 반원통 윷가락 공중 회전 투척, 업기(스택) 말, 도착 예고 아치.
 */
import * as THREE from 'three';
import { keepNatural } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  $, isLowQuality, makeRnd, esc, shadowed,
  createRenderer, createComposer, makeCanvasTex, speckle, createViewerSession,
} from './viewer-common.js';

const W = window.YutWorld;
const R = W.RULES;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);
const rnd = makeRnd(31);

const SLOT_COLORS = [
  { main: 0xef4444, hex: '#ef4444' }, // 홍
  { main: 0x3b82f6, hex: '#3b82f6' }, // 청
  { main: 0x22c55e, hex: '#22c55e' }, // 녹
  { main: 0xf59e0b, hex: '#f59e0b' }, // 황
];

// ======================= 렌더러, 장면 =======================
const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1f1712);
scene.fog = new THREE.Fog(0x1f1712, 28, 76);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 160);
camera.position.set(0, 14, 11);

scene.add(new THREE.HemisphereLight(0xffe9c8, 0x453020, 0.57));
const sun = new THREE.DirectionalLight(0xffebd0, 2.0);
sun.position.set(9, 19, 11);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 4, far: 48 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);

const canvasTex = makeCanvasTex(renderer, false);

// ======================= 마당 흙바닥 + 멍석 + 원목 윷판 =======================
{
  // 마당 흙
  const soilTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5a4633';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 8000, ['#483626', '#6e5740', '#3d2e20', '#7e664b'], [1, 3], 0.5);
  }, { repeat: [8, 8] });
  const ground = shadowed(new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.96 }),
  ), false, true);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  scene.add(ground);

  // 멍석 (짚 매트)
  const matTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#c8a66b';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      g.fillStyle = y % 16 === 0 ? 'rgba(130,96,42,.25)' : 'rgba(240,218,165,.22)';
      g.fillRect(0, y, w, 5);
    }
    for (let x = 0; x < w; x += 24) {
      g.fillStyle = 'rgba(105,72,30,.22)';
      g.fillRect(x, 0, 3, h);
    }
    speckle(g, w, h, 4000, ['#a27c42', '#e0c488'], [1, 2], 0.35);
  }, { repeat: [2, 2] });
  const mat = shadowed(new THREE.Mesh(
    new RoundedBoxGeometry(17.5, 0.14, 13.5, 2, 0.05),
    new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.88 }),
  ), false, true);
  mat.position.set(1.2, -0.11, 0);
  scene.add(mat);

  // 원목 윷판 (왼쪽 영역 x = -0.6 중심)
  const boardTex = canvasTex(1024, 1024, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#c68c4d');
    gr.addColorStop(0.5, '#b87c3e');
    gr.addColorStop(1, '#a96e32');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 180; i++) {
      g.strokeStyle = i % 2 ? 'rgba(90,48,14,.13)' : 'rgba(255,220,170,.09)';
      g.lineWidth = 1.5 + rnd() * 2;
      const y = rnd() * h;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + (rnd() - 0.5) * 20); g.stroke();
    }
    // 외곽 붉은 장식 테두리
    g.strokeStyle = '#7f1d1d';
    g.lineWidth = 22;
    g.strokeRect(24, 24, w - 48, h - 48);
    g.strokeStyle = '#fbbf24';
    g.lineWidth = 4;
    g.strokeRect(42, 42, w - 84, h - 84);

    // 윷판 경로선 (사각 외곽 + X자 대각선)
    const toPx = (v) => w / 2 + (v / (W.S * 1.24)) * (w / 2);
    const lo = toPx(-W.S), hi = toPx(W.S);
    g.strokeStyle = 'rgba(42,24,10,.65)';
    g.lineWidth = 7;
    g.strokeRect(lo, lo, hi - lo, hi - lo);
    g.beginPath();
    g.moveTo(lo, lo); g.lineTo(hi, hi);
    g.moveTo(hi, lo); g.lineTo(lo, hi);
    g.stroke();
  });

  const boardSize = W.S * 2 * 1.24;
  const board = shadowed(new THREE.Mesh(
    new RoundedBoxGeometry(boardSize, 0.24, boardSize, 3, 0.06),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.45 }),
  ), true, true);
  board.position.set(-1.3, 0.08, 0);
  scene.add(board);
}

const BOARD_OX = -1.3; // 윷판 중심 X 오프셋 (오른쪽에 윷 던지는 공간 확보)
function nodeWorld(pos) {
  const n = W.NODES[pos === W.GOAL ? 20 : pos];
  if (!n) return { x: BOARD_OX + W.S + 1.1, z: W.S + 0.4 };
  return { x: BOARD_OX + n.x, z: n.z };
}

// 29개 원형 칸 인레이
{
  const smallGeo = new THREE.CylinderGeometry(0.28, 0.3, 0.04, 24);
  const bigGeo = new THREE.CylinderGeometry(0.45, 0.48, 0.05, 28);
  const smallMat = new THREE.MeshStandardMaterial({ color: 0xf5e6c8, roughness: 0.4 });
  const bigMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.32, metalness: 0.25 });
  const startMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.2 });

  for (const n of W.DRAW_NODES) {
    const m = shadowed(new THREE.Mesh(
      n.big ? bigGeo : smallGeo,
      n.id === 20 ? startMat : n.big ? bigMat : smallMat,
    ), false, true);
    m.position.set(BOARD_OX + n.x, 0.21, n.z);
    scene.add(m);
  }
}

// ======================= 3D 윷가락 4개 (오른쪽 던지기 영역) =======================
const TOSS_X = 5.9;
const stickFlatTex = (marked) => canvasTex(128, 512, (g, w, h) => {
  g.fillStyle = '#f2deb6';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = 'rgba(160,115,60,.12)';
    g.fillRect(rnd() * w, 0, 2, h);
  }
  if (marked) {
    g.strokeStyle = '#dc2626';
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(24, h / 2 - 44); g.lineTo(w - 24, h / 2 + 44);
    g.moveTo(w - 24, h / 2 - 44); g.lineTo(24, h / 2 + 44);
    g.stroke();
  }
});
const stickBackTex = canvasTex(128, 512, (g, w, h) => {
  g.fillStyle = '#7c4a21';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = i % 2 ? 'rgba(40,20,8,.25)' : 'rgba(170,115,60,.15)';
    g.fillRect(rnd() * w, 0, 3, h);
  }
  // 전통 윷등 X 무늬 3개
  g.strokeStyle = '#3b1f0b';
  g.lineWidth = 7;
  for (const cy of [120, 256, 392]) {
    g.beginPath();
    g.moveTo(26, cy - 26); g.lineTo(w - 26, cy + 26);
    g.moveTo(w - 26, cy - 26); g.lineTo(26, cy + 26);
    g.stroke();
  }
});

const yutSticks = [];
{
  const halfCyl = new THREE.CylinderGeometry(0.24, 0.24, 2.2, 16, 1, false, 0, Math.PI);
  const flatPlane = new THREE.PlaneGeometry(0.48, 2.2);
  flatPlane.rotateY(Math.PI / 2);
  const backMat = new THREE.MeshStandardMaterial({ map: stickBackTex, roughness: 0.65 });

  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const body = shadowed(new THREE.Mesh(halfCyl, backMat), true, true);
    // 반원통 단면(평평한 배)
    const belly = new THREE.Mesh(flatPlane, new THREE.MeshStandardMaterial({ map: stickFlatTex(i === 0), roughness: 0.48 }));
    belly.position.x = 0;
    belly.rotation.y = -Math.PI / 2;
    g.add(body, belly);
    g.rotation.z = Math.PI / 2;
    scene.add(g);
    const bx = TOSS_X + (i - 1.5) * 0.72;
    yutSticks.push({ g, baseX: bx, baseZ: 0, flat: 0, rotY: 0, seed: i * 1.7 + 0.5 });
  }
}

let tossAnim = { active: false, start: 0, dur: 1.05, sticks: [0, 0, 0, 0] };

// ======================= 말(토큰) & 도착 예고 아치 =======================
const pieceGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.32, 24);
const capGeo = new THREE.SphereGeometry(0.16, 16, 12);
const pieceMap = new Map();

function buildPiece(slot) {
  const col = SLOT_COLORS[slot % SLOT_COLORS.length].main;
  const g = new THREE.Group();
  const base = shadowed(new THREE.Mesh(
    pieceGeo,
    new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.25, clearcoat: 0.7 }),
  ), true, true);
  base.position.y = 0.16;
  const cap = shadowed(new THREE.Mesh(
    capGeo,
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.3, metalness: 0.2 }),
  ), true, false);
  cap.position.y = 0.36;
  g.add(base, cap);
  scene.add(g);
  return { g, x: 0, y: 0.22, z: 0, tx: 0, ty: 0.22, tz: 0, hop: 0 };
}

// 선택 강조 링 + 도착 칸 링 + 점선 아치
const selRing = new THREE.Mesh(
  new THREE.RingGeometry(0.38, 0.52, 28),
  new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
);
selRing.rotation.x = -Math.PI / 2;
selRing.visible = false;
scene.add(selRing);

const dstRing = new THREE.Mesh(
  new THREE.RingGeometry(0.42, 0.58, 28),
  new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide }),
);
dstRing.rotation.x = -Math.PI / 2;
dstRing.visible = false;
scene.add(dstRing);

const arcDots = [];
const dotGeo = new THREE.SphereGeometry(0.08, 8, 8);
const dotMat = new THREE.MeshBasicMaterial({ color: 0x86efac });
for (let i = 0; i < 12; i++) {
  const m = new THREE.Mesh(dotGeo, dotMat);
  m.visible = false;
  scene.add(m);
  arcDots.push(m);
}

// ======================= 상태 반영 =======================
const colorOf = new Map();
let game = null;

function homeSpot(slot, idx) {
  // 윷판 바깥쪽 네 모서리 대기석
  const base = [
    [BOARD_OX + W.S + 1.2, W.S - 0.8],
    [BOARD_OX - W.S - 1.2, -W.S + 0.8],
    [BOARD_OX - W.S - 1.2, W.S - 0.8],
    [BOARD_OX + W.S + 1.2, -W.S + 0.8],
  ][slot % 4];
  return { x: base[0], z: base[1] + (idx - 1) * 0.78 };
}

function goalSpot(slot, idx) {
  return { x: TOSS_X + (slot - 1.5) * 1.15, z: -4.2 - idx * 0.65 };
}

function sync(g) {
  game = g;
  g.players.forEach((p, i) => {
    const slot = p.slot >= 0 ? p.slot : i;
    colorOf.set(p.id || p.name, SLOT_COLORS[slot % SLOT_COLORS.length].hex);
  });
  for (const r of g.roster || []) {
    colorOf.set(r.id, SLOT_COLORS[r.slot % SLOT_COLORS.length].hex);
  }

  // 같은 칸에 있는 말들(업기 스택) 그룹핑
  const stackCount = new Map();
  const homeCount = new Map();
  const goalCount = new Map();
  const seen = new Set();

  for (const p of g.pieces || []) {
    seen.add(p.id);
    let obj = pieceMap.get(p.id);
    if (!obj) {
      obj = buildPiece(p.slot);
      pieceMap.set(p.id, obj);
    }
    let pos, tier = 0;
    if (p.pos < 0) {
      const k = p.owner;
      const idx = homeCount.get(k) || 0;
      homeCount.set(k, idx + 1);
      pos = homeSpot(p.slot, idx);
      obj.ty = 0.02;
    } else if (p.pos === W.GOAL) {
      const k = p.owner;
      const idx = goalCount.get(k) || 0;
      goalCount.set(k, idx + 1);
      pos = goalSpot(p.slot, idx);
      obj.ty = 0.02;
    } else {
      const k = `${p.pos}:${p.owner}`;
      tier = stackCount.get(k) || 0;
      stackCount.set(k, tier + 1);
      pos = nodeWorld(p.pos);
      obj.ty = 0.22 + tier * 0.34;
    }
    const moved = Math.hypot(pos.x - obj.tx, pos.z - obj.tz) > 0.2;
    obj.tx = pos.x; obj.tz = pos.z;
    if (moved) obj.hop = 1;
    if (obj.init == null) { obj.x = pos.x; obj.y = obj.ty; obj.z = pos.z; obj.init = true; }
  }
  for (const [id, obj] of pieceMap) if (!seen.has(id)) { scene.remove(obj.g); pieceMap.delete(id); }

  // 차례 뱃지
  const tb = $('turnBadge');
  if (g.phase === 'play' && g.turnName) {
    const col = colorOf.get(g.turnOwner) || '#fbbf24';
    const pills = (g.rolls || []).map((v) => `<span class="roll-pill">${W.ROLL_NAMES[v]}</span>`).join('');
    const txt = g.stage === 'throw' ? `윷 던지기 (A)${g.throwsLeft > 1 ? ` ×${g.throwsLeft}` : ''}`
      : g.stage === 'tossing' ? '윷 던지는 중!'
      : g.stage === 'select' ? '말 선택(B/방향키) → 이동(A)' : '이동 중…';
    tb.innerHTML = `<i style="background:${col}"></i>${esc(g.turnName)} · ${txt}${pills}`;
    tb.classList.remove('hidden');
  } else {
    tb.classList.add('hidden');
  }

  session.renderUI(g);
}

// ======================= 네트워크, 효과, 소리 =======================
const sound = createSound('yut', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 9)) });
const session = createViewerSession({
  gameKind: 'yut',
  params,
  colorOf,
  sound,
  sfx,
  onSync: sync,
  onFx,
  formatResult: (p) => `${p.score}/${R.PIECES} 완주 · 잡기 ${p.captures || 0}회`,
  musicLevels: [0.18, 0.28],
});
const { net, banner, popAt } = session;

function onFx(m) {
  if (m.fx === 'toss') {
    tossAnim = { active: true, start: clock.getElapsed(), dur: 0.95, sticks: m.sticks || [0, 0, 0, 0] };
    sfx('yutToss', TOSS_X);
    const big = m.val === 4 || m.val === 5;
    setTimeout(() => {
      banner(`🪵 ${esc(m.name)}: <b>${esc(m.label)}!</b>${big ? ' 한 번 더!' : ''}`, 1700);
      popAt(TOSS_X, 1.5, 0, `${m.label}!`, big ? 'big' : '');
      if (big) sfx('eatBig', TOSS_X);
    }, 620);
  } else if (m.fx === 'capture') {
    const p = nodeWorld(m.pos);
    popAt(p.x, 1.2, p.z, `잡았다! ×${m.count}`, 'big');
    banner(`⚔️ ${esc(m.name)} 잡았다! 한 번 더 던지기!`, 2000);
    sfx('clack', p.x);
  } else if (m.fx === 'stack') {
    const p = nodeWorld(m.pos);
    popAt(p.x, 1.2, p.z, `업기 ×${m.count}!`, '');
    sfx('repair', p.x);
  } else if (m.fx === 'goal') {
    popAt(TOSS_X, 1.4, -4, `완주! +${m.count}`, 'big');
    banner(`🎉 ${esc(m.name)} 말 ${m.count}개 완주!`, 1900);
    sfx('eatBig', TOSS_X);
  } else if (m.fx === 'skip') {
    banner(`↩️ ${esc(m.name)} ${esc(m.label)}! 판 위 말이 없어 넘어가요`, 1700);
  } else if (m.fx === 'move') {
    sfx('tick', 0);
  } else if (m.fx === 'select') {
    sfx('tick', 0);
  }
}

// ======================= 후처리 & 카메라 =======================
const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [56, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0.6, 15, 11.5), camTarget = new THREE.Vector3(0.6, 0, 0);

function updateCamera(dt, t) {
  const want = new THREE.Vector3(), look = new THREE.Vector3(0.7, 0, 0);
  if (!game || game.phase === 'lobby') {
    const a = Math.sin(t * 0.25) * 0.45;
    want.set(0.6 + Math.sin(a) * 12, 9.5, Math.cos(a) * 12);
  } else {
    const dist = camera.aspect < 1 ? 20 : 14.2;
    want.set(0.8, dist * 1.05, dist * 0.72);
    look.set(0.8, 0, 0.3);
  }
  const k = 1 - Math.exp(-dt * 3);
  camPos.lerp(want, k);
  camTarget.lerp(look, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

// ======================= 루프 =======================
const clock = new THREE.Timer();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  const kPos = 1 - Math.exp(-dt * 11);

  // 말 보간 + 점프
  for (const obj of pieceMap.values()) {
    obj.x += (obj.tx - obj.x) * kPos;
    obj.z += (obj.tz - obj.z) * kPos;
    obj.y += (obj.ty - obj.y) * kPos;
    obj.hop = Math.max(0, obj.hop - dt * 2.4);
    const arc = Math.sin(obj.hop * Math.PI) * 1.1;
    obj.g.position.set(obj.x, obj.y + arc, obj.z);
  }

  // 3D 윷가락 투척 물리 연출
  for (let i = 0; i < yutSticks.length; i++) {
    const st = yutSticks[i];
    const targetFlat = (game && game.lastSticks ? game.lastSticks[i] : st.flat) || 0;
    // flat=1(평평한 배가 위 → rotation.x = +PI/2), flat=0(둥근 등이 위 → rotation.x = -PI/2)
    const landRoll = targetFlat ? Math.PI / 2 : -Math.PI / 2;
    if (tossAnim.active) {
      const u = Math.min(1, (t - tossAnim.start) / tossAnim.dur);
      // 2번 튕기는 포물선
      const h = u < 0.72
        ? Math.sin((u / 0.72) * Math.PI) * (4.2 + (i % 2) * 0.7)
        : Math.sin(((u - 0.72) / 0.28) * Math.PI) * 0.65;
      const spread = Math.sin(u * Math.PI) * 0.45;
      st.g.position.set(
        st.baseX + Math.sin(st.seed) * spread,
        0.16 + h,
        st.baseZ + Math.cos(st.seed * 2) * (0.4 + spread),
      );
      st.g.rotation.set(
        landRoll + (1 - u) * Math.PI * (6 + i * 2),
        Math.sin(st.seed) * 0.35 * u + (1 - u) * 3,
        Math.PI / 2 + (1 - u) * Math.sin(st.seed * 3) * 1.4,
      );
      if (u >= 1 && i === 3) tossAnim.active = false;
    } else {
      st.g.position.set(st.baseX, 0.16, st.baseZ + Math.sin(st.seed) * 0.35);
      st.g.rotation.set(landRoll, Math.sin(st.seed) * 0.25, Math.PI / 2);
    }
  }

  // 선택 말 + 도착 예고 아치
  const sel = game && game.phase === 'play' && game.stage === 'select' ? game.selected : null;
  if (sel && sel.pieceIds && sel.pieceIds.length) {
    const pObj = pieceMap.get(sel.pieceIds[0]);
    const dst = sel.to === W.GOAL ? { x: TOSS_X, z: -4.2 } : nodeWorld(sel.to);
    if (pObj) {
      selRing.visible = true;
      selRing.position.set(pObj.x, 0.25, pObj.z);
      selRing.scale.setScalar(1 + Math.sin(t * 7) * 0.1);
      dstRing.visible = true;
      dstRing.position.set(dst.x, 0.25, dst.z);
      dstRing.scale.setScalar(1 + Math.cos(t * 7) * 0.1);
      arcDots.forEach((d, idx) => {
        const u = ((idx + ((t * 4) % 1)) / arcDots.length);
        d.visible = true;
        d.position.set(
          pObj.x + (dst.x - pObj.x) * u,
          0.35 + Math.sin(u * Math.PI) * 1.6,
          pObj.z + (dst.z - pObj.z) * u,
        );
      });
    }
  } else {
    selRing.visible = false;
    dstRing.visible = false;
    for (const d of arcDots) d.visible = false;
  }

  updateCamera(dt, t);
  session.projectPops(camera, innerWidth, innerHeight);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__yut = { sound, scene, camera, renderer, pieceMap, get game() { return game; }, net, THREE };
