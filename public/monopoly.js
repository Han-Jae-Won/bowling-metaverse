/*
 * 3D 미니 부동산 보드 게임 화면 (three.js)
 * 16칸 도시 보드, 중앙 3D 주사위 2개 회전 굴림, Lv.1 집 → Lv.2 빌딩 → Lv.3 황금 랜드마크 3D 건축.
 */
import * as THREE from 'three';
import { keepNatural } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  $, isLowQuality, esc, shadowed,
  createRenderer, createComposer, makeCanvasTex, createViewerSession,
} from './viewer-common.js';

const W = window.MonopolyWorld;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);

const SLOT_COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6'];

const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x131d24);
scene.fog = new THREE.Fog(0x131d24, 28, 75);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 160);
camera.position.set(0, 15, 13);

scene.add(new THREE.HemisphereLight(0xeef6ff, 0x2c3b36, 0.6));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.84);
sun.position.set(10, 20, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 4, far: 50 });
scene.add(sun);

const canvasTex = makeCanvasTex(renderer, false);

// 16칸 보드 베이스 & 타일
{
  const base = shadowed(new THREE.Mesh(
    new RoundedBoxGeometry(13.2, 0.5, 13.2, 3, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x1e3a32, roughness: 0.6 }),
  ), true, true);
  base.position.y = -0.25;
  scene.add(base);

  const centerTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1b4332';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(250,204,21,.45)';
    g.lineWidth = 8;
    g.strokeRect(20, 20, w - 40, h - 40);
    g.fillStyle = '#fde68a';
    g.textAlign = 'center';
    g.font = '900 54px system-ui';
    g.fillText('MINI CITY', w / 2, h / 2 - 12);
    g.font = '700 28px system-ui';
    g.fillStyle = '#a7f3d0';
    g.fillText('3D 부동산 보드', w / 2, h / 2 + 36);
  });
  const center = shadowed(new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.08, 7.2),
    new THREE.MeshStandardMaterial({ map: centerTex, roughness: 0.5 }),
  ), false, true);
  center.position.y = 0.04;
  scene.add(center);
}

const tileGeo = new RoundedBoxGeometry(2.32, 0.14, 2.32, 2, 0.04);
const buildingSlots = W.TILES.map((t) => {
  const tex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f5f0e1';
    g.fillRect(0, 0, w, h);
    g.fillStyle = t.color;
    g.fillRect(0, 0, w, 58);
    g.strokeStyle = '#334155';
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#0f172a';
    g.textAlign = 'center';
    g.font = '900 44px system-ui';
    g.fillText(t.name, w / 2, 136);
    g.font = '700 32px system-ui';
    g.fillStyle = '#475569';
    g.fillText(t.price ? `${t.price}G` : t.fee ? `-${t.fee}G` : t.bonus ? `+${t.bonus}G` : '', w / 2, 198);
  });
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
  const side = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6 });
  const m = shadowed(new THREE.Mesh(tileGeo, [side, side, top, side, side, side]), true, true);
  m.position.set(t.x, 0.07, t.z);
  scene.add(m);
  const holder = new THREE.Group();
  holder.position.set(t.x * 0.76, 0.14, t.z * 0.76);
  scene.add(holder);
  return { holder, owner: null, level: 0, scaleY: 0 };
});

function rebuildBuilding(slot, ownerHex, level) {
  while (slot.holder.children.length) slot.holder.remove(slot.holder.children[0]);
  if (!ownerHex || level <= 0) return;
  const mat = new THREE.MeshStandardMaterial({ color: ownerHex, roughness: 0.3, metalness: level === 3 ? 0.45 : 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: level === 3 ? 0xfacc15 : 0xf8fafc, roughness: 0.3, metalness: 0.3 });
  if (level === 1) {
    const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.65), mat), true, true);
    b.position.y = 0.275;
    const r = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.38, 4), roofMat), true, false);
    r.rotation.y = Math.PI / 4; r.position.y = 0.74;
    slot.holder.add(b, r);
  } else if (level === 2) {
    const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.15, 0.75), mat), true, true);
    b.position.y = 0.575;
    const cap = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.84), roofMat), true, false);
    cap.position.y = 1.22;
    slot.holder.add(b, cap);
  } else {
    const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.6, 0.85), mat), true, true);
    b.position.y = 0.8;
    const spire = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.85, 6), roofMat), true, false);
    spire.position.y = 2.02;
    slot.holder.add(b, spire);
  }
  slot.scaleY = 0.05;
}

// 3D 주사위 2개
function dieFaceTex(n) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#fffdf7'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#cbd5e1'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = n === 1 ? '#dc2626' : '#0f172a';
    const c = 64, lo = 32, hi = 96;
    const pts = {
      1: [[c, c]], 2: [[lo, lo], [hi, hi]], 3: [[lo, lo], [c, c], [hi, hi]],
      4: [[lo, lo], [hi, lo], [lo, hi], [hi, hi]],
      5: [[lo, lo], [hi, lo], [c, c], [lo, hi], [hi, hi]],
      6: [[lo, lo], [hi, lo], [lo, c], [hi, c], [lo, hi], [hi, hi]],
    }[n];
    for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, n === 1 ? 15 : 11, 0, Math.PI * 2); g.fill(); }
  });
}
// BoxGeometry face order: +x(3), -x(4), +y(1), -y(6), +z(2), -z(5)
const dieMats = [3, 4, 1, 6, 2, 5].map((n) => new THREE.MeshStandardMaterial({ map: dieFaceTex(n), roughness: 0.25 }));
const DIE_ROT = {
  1: [0, 0, 0],
  2: [-Math.PI / 2, 0, 0],
  3: [0, 0, Math.PI / 2],
  4: [0, 0, -Math.PI / 2],
  5: [Math.PI / 2, 0, 0],
  6: [Math.PI, 0, 0],
};
const dieGeo = new RoundedBoxGeometry(0.75, 0.75, 0.75, 3, 0.1);
const diceMeshes = [-0.7, 0.7].map((ox) => {
  const m = shadowed(new THREE.Mesh(dieGeo, dieMats), true, true);
  m.position.set(ox, 0.45, 0);
  scene.add(m);
  return { m, ox, val: 1 };
});
let diceAnim = { active: false, start: 0, dur: 0.85 };

// 플레이어 3D 말
const tokens = new Map();
function buildToken(colHex) {
  const g = new THREE.Group();
  const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.55, 18), new THREE.MeshPhysicalMaterial({ color: colHex, roughness: 0.2, clearcoat: 0.8 })), true, true);
  body.position.y = 0.28;
  const top = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 })), true, false);
  top.position.y = 0.64;
  g.add(body, top);
  scene.add(g);
  return { g, x: W.S, z: W.S, tx: W.S, tz: W.S, hop: 0 };
}

const colorOf = new Map();
let game = null;

function sync(g) {
  game = g;
  (g.roster || []).forEach((r) => colorOf.set(r.id, SLOT_COLORS[r.slot % SLOT_COLORS.length]));
  g.players.forEach((p, i) => colorOf.set(p.id || p.name, SLOT_COLORS[(p.slot >= 0 ? p.slot : i) % SLOT_COLORS.length]));

  // 건물 갱신
  (g.owners || []).forEach((ow, i) => {
    const slot = buildingSlots[i];
    if (slot.owner !== ow.owner || slot.level !== ow.level) {
      slot.owner = ow.owner;
      slot.level = ow.level;
      rebuildBuilding(slot, ow.owner ? (colorOf.get(ow.owner) || '#facc15') : null, ow.level);
    }
  });

  // 말 갱신
  const seen = new Set();
  (g.roster || []).forEach((r) => {
    seen.add(r.id);
    const col = colorOf.get(r.id) || '#f97316';
    let tk = tokens.get(r.id);
    if (!tk) {
      tk = buildToken(col);
      tokens.set(r.id, tk);
      tk.label = document.createElement('div');
      tk.label.className = 'tag';
      $('labels').appendChild(tk.label);
    }
    const tile = W.TILES[r.pos] || W.TILES[0];
    const ox = ((r.slot % 2) - 0.5) * 0.65;
    const oz = (Math.floor(r.slot / 2) - 0.5) * 0.65;
    const nx = tile.x + ox, nz = tile.z + oz;
    if (Math.hypot(nx - tk.tx, nz - tk.tz) > 0.2) tk.hop = 1;
    tk.tx = nx; tk.tz = nz;
    tk.label.innerHTML = `<i style="background:${col}"></i>${esc(r.name)} · ${r.cash}G`;
  });
  for (const [id, tk] of tokens) if (!seen.has(id)) { scene.remove(tk.g); tk.label.remove(); tokens.delete(id); }

  const tb = $('turnBadge');
  if (g.phase === 'play' && g.turnName) {
    const col = colorOf.get(g.turnOwner) || '#fde047';
    const txt = g.stage === 'roll' ? '주사위 굴리기 (A)'
      : g.stage === 'decide' ? '도시 매입/증축 (A) · 패스 (B)'
      : `주사위 [${g.dice[0]} + ${g.dice[1]} = ${g.dice[0] + g.dice[1]}]`;
    tb.innerHTML = `<i style="background:${col}"></i>${g.round}/10R · ${esc(g.turnName)} · ${txt}`;
    tb.classList.remove('hidden');
  } else tb.classList.add('hidden');

  session.renderUI(g);
}

const sound = createSound('monopoly', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 8)) });
const session = createViewerSession({
  gameKind: 'monopoly', params, colorOf, sound, sfx, onSync: sync, onFx,
  formatResult: (p) => `총자산 ${p.score}G`,
  musicLevels: [0.18, 0.28],
});
const { net, banner, popAt } = session;

function onFx(m) {
  if (m.fx === 'dice') {
    diceAnim = { active: true, start: clock.getElapsed(), dur: 0.8 };
    diceMeshes[0].val = m.dice[0];
    diceMeshes[1].val = m.dice[1];
    sfx('yutToss', 0);
  } else if (m.fx === 'build') {
    const t = W.TILES[m.pos] || { x: 0, z: 0 };
    popAt(t.x, 1.8, t.z, `🏙️ ${m.tile} Lv.${m.level}!`, 'big');
    banner(`🏙️ ${esc(m.name)} · ${esc(m.tile)} Lv.${m.level} 건설!`, 1700);
    sfx('repair', t.x);
  } else if (m.fx === 'toll') {
    const t = W.TILES[m.pos] || { x: 0, z: 0 };
    popAt(t.x, 1.5, t.z, `-${m.amount}G`, 'bad');
    banner(`💸 ${esc(m.name)} → ${esc(m.toName)} 통행료 ${m.amount}G`, 1900);
    sfx('hurt', t.x);
  } else if (m.fx === 'salary') {
    popAt(W.S, 1.5, W.S, `+${m.amount}G`, 'big');
    sfx('eatBig', W.S);
  } else if (m.fx === 'chance' || m.fx === 'tax') {
    const t = W.TILES[m.pos] || { x: 0, z: 0 };
    const amt = m.fx === 'tax' ? -m.amount : m.amount;
    popAt(t.x, 1.5, t.z, `${amt > 0 ? '+' : ''}${amt}G`, amt > 0 ? 'big' : 'bad');
    sfx(amt > 0 ? 'eatBig' : 'hurt', t.x);
  } else if (m.fx === 'skip' && m.message) {
    banner(esc(m.message), 1600);
  }
}

const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [56, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 15, 13), camTarget = new THREE.Vector3(0, 0, 0);
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();

  for (const slot of buildingSlots) {
    if (slot.scaleY < 1) {
      slot.scaleY = Math.min(1, slot.scaleY + dt * 4);
      slot.holder.scale.y = slot.scaleY;
    }
  }

  for (let i = 0; i < 2; i++) {
    const d = diceMeshes[i];
    const [rx, ry, rz] = DIE_ROT[d.val] || DIE_ROT[1];
    if (diceAnim.active) {
      const u = Math.min(1, (t - diceAnim.start) / diceAnim.dur);
      const bounce = Math.abs(Math.sin(u * Math.PI * 2.5)) * (1 - u) * 3.2;
      d.m.position.set(d.ox, 0.45 + bounce, Math.sin(u * Math.PI + i) * 0.5);
      d.m.rotation.set(rx + (1 - u) * 14, ry + (1 - u) * 11, rz + (1 - u) * 9);
      if (u >= 1 && i === 1) diceAnim.active = false;
    } else {
      d.m.position.set(d.ox, 0.45, 0);
      d.m.rotation.set(rx, ry, rz);
    }
  }

  const kPos = 1 - Math.exp(-dt * 10);
  for (const tk of tokens.values()) {
    tk.x += (tk.tx - tk.x) * kPos;
    tk.z += (tk.tz - tk.z) * kPos;
    tk.hop = Math.max(0, tk.hop - dt * 2.6);
    tk.g.position.set(tk.x, 0.14 + Math.sin(tk.hop * Math.PI) * 1.1, tk.z);
  }

  const dist = camera.aspect < 1 ? 22 : 16;
  const want = !game || game.phase === 'lobby'
    ? new THREE.Vector3(Math.sin(t * 0.2) * 14, 10, Math.cos(t * 0.2) * 14)
    : new THREE.Vector3(0, dist * 0.98, dist * 0.78);
  camPos.lerp(want, 1 - Math.exp(-dt * 3));
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  const w = innerWidth, h = innerHeight;
  for (const tk of tokens.values()) {
    tmpV.set(tk.x, 1.25, tk.z).project(camera);
    const vis = tmpV.z < 1;
    tk.label.style.display = vis ? '' : 'none';
    if (vis) { tk.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; tk.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  }
  session.projectPops(camera, w, h);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__monopoly = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
