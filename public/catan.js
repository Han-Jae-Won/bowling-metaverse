/*
 * 3D 헥스 섬 개척 보드 (미니 카탄) 게임 화면 (three.js)
 * 바다 위 19개 입체 육각 지형(숲·밀밭·점토·광산·황금섬), 숫자 토큰, 3D 마을/도시 건축, 선택 하이라이트.
 */
import * as THREE from 'three';
import { keepNatural, surf, waterMaterial } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, esc, shadowed,
  createRenderer, createComposer, makeCanvasTex, createViewerSession,
} from './viewer-common.js';

const W = window.CatanWorld;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);

const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a3a48);
scene.fog = new THREE.Fog(0x2a3a48, 26, 75);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 160);
camera.position.set(0, 14, 12);

scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x1e3a5f, 0.6));
const sun = new THREE.DirectionalLight(0xfff1d0, 1.92);
sun.position.set(10, 22, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 4, far: 48 });
scene.add(sun);

const canvasTex = makeCanvasTex(renderer, false);

// 지중해 바다
const sea = shadowed(new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  waterMaterial((w, h, d, o) => canvasTex(w, h, d, { ...o, wrap: true }), { color: 0x1d4a64, repeat: 20 }),
), false, true);
sea.rotation.x = -Math.PI / 2;
sea.position.y = -0.25;
scene.add(sea);

// 19개 3D 육각 섬 타일 + 지형 장식
const hexTexCache = {};
const hexGeo = new THREE.CylinderGeometry(W.HEX_R * 0.96, W.HEX_R * 0.92, 0.48, 6);
const numGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24);
const tileHolders = W.TILES.map((t) => {
  // 지형별 표면 무늬(풀·숲·밭·흙·돌·모래) 위에 원래 색을 곱한다
  const look = { forest: surf.grass({ base: '#5a7a3a' }), wheat: surf.grass({ base: '#b8a060', dry: 1 }), brick: surf.dirt({ base: '#9a6a4a' }), clay: surf.dirt({ base: '#9a6a4a' }), ore: surf.cobble({ base: '#8a8a88' }), gold: surf.sand({ base: '#c8b070' }), desert: surf.sand(), pasture: surf.grass() }[t.kind] || surf.grass();
  const tex = hexTexCache[t.kind] || (hexTexCache[t.kind] = canvasTex(256, 256, look, { repeat: [1.5, 1.5], wrap: true }));
  const tint = new THREE.Color(t.color).lerp(new THREE.Color(0xffffff), 0.45);
  const mat = new THREE.MeshStandardMaterial({ map: tex, color: tint, roughness: 0.9 });
  const m = shadowed(new THREE.Mesh(hexGeo, mat), true, true);
  m.position.set(t.x, 0, t.z);
  scene.add(m);

  // 지형 3D 소품
  if (t.kind === 'forest') {
    const tm = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85 });
    for (const [ox, oz] of [[-0.55, -0.35], [0.55, -0.25], [0.1, 0.65]]) {
      const cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 7), tm), true, false);
      cone.position.set(t.x + ox, 0.56, t.z + oz);
      scene.add(cone);
    }
  } else if (t.kind === 'ore' || t.kind === 'gold') {
    const rm = new THREE.MeshStandardMaterial({
      color: t.kind === 'gold' ? 0xfacc15 : 0x475569,
      emissive: t.kind === 'gold' ? 0x92400e : 0x000000,
      roughness: 0.4, metalness: t.kind === 'gold' ? 0.65 : 0.2,
    });
    const peak = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 5), rm), true, false);
    peak.position.set(t.x - 0.5, 0.62, t.z - 0.45);
    scene.add(peak);
  }

  // 주사위 숫자 칩
  const nTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#fef3c7'; g.fillRect(0, 0, w, h);
    g.fillStyle = (t.num === 6 || t.num === 8 || t.num === 7) ? '#dc2626' : '#0f172a';
    g.textAlign = 'center'; g.font = '900 66px system-ui';
    g.fillText(String(t.num), w / 2, 86);
  });
  const chip = new THREE.Mesh(numGeo, [
    new THREE.MeshStandardMaterial({ color: 0xd6c7a1 }),
    new THREE.MeshStandardMaterial({ map: nTex }),
    new THREE.MeshStandardMaterial({ color: 0xd6c7a1 }),
  ]);
  chip.position.set(t.x + 0.45, 0.26, t.z + 0.45);
  scene.add(chip);

  const holder = new THREE.Group();
  holder.position.set(t.x, 0.24, t.z);
  scene.add(holder);
  return { holder, owner: null, level: 0, scaleY: 1 };
});

function setSettlement(slot, colHex, level) {
  while (slot.holder.children.length) slot.holder.remove(slot.holder.children[0]);
  if (!colHex || level <= 0) return;
  const mat = new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.3 });
  const roofMat = new THREE.MeshStandardMaterial({ color: level === 2 ? 0xfacc15 : 0xffffff, roughness: 0.35 });
  if (level === 1) {
    const h = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.55), mat), true, true);
    h.position.y = 0.24;
    const r = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.38, 4), roofMat), true, false);
    r.rotation.y = Math.PI / 4; r.position.y = 0.65;
    slot.holder.add(h, r);
  } else {
    const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.72, 0.8), mat), true, true);
    base.position.y = 0.36;
    const tower = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.35, 8), mat), true, true);
    tower.position.set(0.2, 0.68, -0.2);
    const spire = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 8), roofMat), true, false);
    spire.position.set(0.2, 1.6, -0.2);
    slot.holder.add(base, tower, spire);
  }
  slot.scaleY = 0.05;
}

const selHex = new THREE.Mesh(
  new THREE.RingGeometry(W.HEX_R * 0.78, W.HEX_R * 0.94, 6),
  new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
);
selHex.rotation.set(-Math.PI / 2, 0, Math.PI / 6);
selHex.position.y = 0.28;
selHex.visible = false;
scene.add(selHex);

const colorOf = new Map();
let game = null;
function sync(g) {
  game = g;
  (g.roster || []).forEach((r) => colorOf.set(r.id, COLORS[r.slot % COLORS.length]));
  g.players.forEach((p, i) => colorOf.set(p.id || p.name, COLORS[(p.slot >= 0 ? p.slot : i) % COLORS.length]));

  (g.claims || []).forEach((cl, i) => {
    const slot = tileHolders[i];
    if (slot.owner !== cl.owner || slot.level !== cl.level) {
      slot.owner = cl.owner; slot.level = cl.level;
      setSettlement(slot, cl.owner ? (colorOf.get(cl.owner) || '#f97316') : null, cl.level);
    }
  });

  const tb = $('turnBadge');
  if (g.phase === 'play' && g.turnName) {
    const col = colorOf.get(g.turnOwner) || '#fde047';
    const txt = g.stage === 'roll' ? 'A 주사위 굴리기'
      : g.stage === 'build' ? `건설(${g.selected && g.selected.action === 'city' ? '도시 4자원' : '마을 3자원'}) · A 건설 / B 변경·종료`
      : `주사위 [${g.dice[0]} + ${g.dice[1]} = ${g.dice[0] + g.dice[1]}]`;
    tb.innerHTML = `<i style="background:${col}"></i>${esc(g.turnName)} · ${txt}`;
    tb.classList.remove('hidden');
  } else tb.classList.add('hidden');
  session.renderUI(g);
}

const sound = createSound('catan', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 8)) });
const session = createViewerSession({
  gameKind: 'catan', params, colorOf, sound, sfx, onSync: sync, onFx,
  formatResult: (p) => `승점 ${p.score}점 (자원 ${p.res || 0})`,
  musicLevels: [0.18, 0.28],
});
const { net, banner, popAt } = session;

function onFx(m) {
  if (m.fx === 'dice') {
    sfx('yutToss', 0);
    banner(`🎲 ${esc(m.name)}: 주사위 ${m.dice[0] + m.dice[1]}!`, 1500);
  } else if (m.fx === 'harvest') {
    const t = W.TILES[m.tileId] || { x: 0, z: 0 };
    popAt(t.x, 1.3, t.z, `+${m.amount} 자원`, '');
    sfx('eat', t.x);
  } else if (m.fx === 'build') {
    const t = W.TILES[m.tileId] || { x: 0, z: 0 };
    popAt(t.x, 1.7, t.z, m.level === 2 ? '🏰 도시!' : '🏘️ 마을!', 'big');
    sfx('repair', t.x);
  } else if (m.fx === 'select') sfx('tick', 0);
}

const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [56, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 14, 12), camTarget = new THREE.Vector3(0, 0, 0);
const clock = new THREE.Timer();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();

  for (const slot of tileHolders) {
    if (slot.scaleY < 1) { slot.scaleY = Math.min(1, slot.scaleY + dt * 4); slot.holder.scale.y = slot.scaleY; }
  }
  if (game && game.phase === 'play' && game.stage === 'build' && game.selected) {
    const tile = W.TILES[game.selected.tileId];
    selHex.visible = !!tile;
    if (tile) { selHex.position.set(tile.x, 0.28, tile.z); selHex.scale.setScalar(1 + Math.sin(t * 7) * 0.04); }
  } else selHex.visible = false;

  const dist = camera.aspect < 1 ? 20 : 14.5;
  const want = !game || game.phase === 'lobby'
    ? new THREE.Vector3(Math.sin(t * 0.2) * 13, 9.5, Math.cos(t * 0.2) * 13)
    : new THREE.Vector3(0, dist * 1.0, dist * 0.72);
  camPos.lerp(want, 1 - Math.exp(-dt * 3));
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  session.projectPops(camera, innerWidth, innerHeight);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__catan = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
