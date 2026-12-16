/*
 * 3D 입체 사다리·뱀 타워 레이스 화면 (three.js)
 * 36층 나선형 석조 유적 타워, 나무 사다리, 에메랄드 뱀 미끄럼틀, 정상 황금 왕관, 회전 주사위.
 */
import * as THREE from 'three';
import { keepNatural } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, esc, shadowed,
  createRenderer, createComposer, makeCanvasTex, createViewerSession,
} from './viewer-common.js';

const W = window.TowerWorld;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);

const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x162426);
scene.fog = new THREE.Fog(0x162426, 26, 76);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 160);
camera.position.set(0, 12, 16);

scene.add(new THREE.HemisphereLight(0xd9f99d, 0x1e293b, 0.57));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.84);
sun.position.set(12, 24, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 18, bottom: -8, near: 4, far: 55 });
scene.add(sun);

const canvasTex = makeCanvasTex(renderer, false);

// 잔디 바닥 + 중앙 석조 원기둥 타워
{
  const ground = shadowed(new THREE.Mesh(
    new THREE.CylinderGeometry(18, 20, 0.5, 36),
    new THREE.MeshStandardMaterial({ color: 0x264430, roughness: 0.9 }),
  ), false, true);
  ground.position.y = -0.35;
  scene.add(ground);

  const core = shadowed(new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 4.1, 9.5, 24),
    new THREE.MeshStandardMaterial({ color: 0x5c5346, roughness: 0.85 }),
  ), true, true);
  core.position.y = 4.5;
  scene.add(core);
}

// 37개 나선 돌계단
const stepGeo = new RoundedBoxGeometry(1.15, 0.28, 1.15, 2, 0.05);
for (const s of W.STEPS) {
  const isLadder = !!W.LADDERS[s.id];
  const isSnake = !!W.SNAKES[s.id];
  const isGoal = s.id === W.MAX_STEP;
  const tex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = isGoal ? '#facc15' : isLadder ? '#166534' : isSnake ? '#7f1d1d' : '#d6cbb8';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = isGoal ? '#1a1206' : (isLadder || isSnake) ? '#fff' : '#1e293b';
    g.textAlign = 'center'; g.font = '900 54px system-ui';
    g.fillText(isGoal ? '👑' : String(s.id), w / 2, 82);
  });
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
  const side = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.8 });
  const m = shadowed(new THREE.Mesh(stepGeo, [side, side, top, side, side, side]), true, true);
  m.position.set(s.x, s.y, s.z);
  m.rotation.y = -s.angle;
  scene.add(m);
}

// 3D 나무 사다리 & 에메랄드 뱀 미끄럼틀
{
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 });
  for (const [from, to] of Object.entries(W.LADDERS)) {
    const a = W.STEPS[from], b = W.STEPS[to];
    const p1 = new THREE.Vector3(a.x, a.y + 0.15, a.z), p2 = new THREE.Vector3(b.x, b.y + 0.15, b.z);
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    const grp = new THREE.Group();
    const railGeo = new THREE.CylinderGeometry(0.06, 0.06, len, 8);
    for (const ox of [-0.22, 0.22]) {
      const r = shadowed(new THREE.Mesh(railGeo, woodMat), true, false);
      r.position.x = ox;
      grp.add(r);
    }
    const rungs = Math.max(4, Math.floor(len * 2));
    const rungGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.44, 6);
    rungGeo.rotateZ(Math.PI / 2);
    for (let k = 1; k < rungs; k++) {
      const rg = new THREE.Mesh(rungGeo, woodMat);
      rg.position.y = (k / rungs - 0.5) * len;
      grp.add(rg);
    }
    grp.position.copy(p1).add(p2).multiplyScalar(0.5);
    grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    scene.add(grp);
  }

  const snakeMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.25, roughness: 0.35 });
  for (const [from, to] of Object.entries(W.SNAKES)) {
    const a = W.STEPS[from], b = W.STEPS[to];
    const p1 = new THREE.Vector3(a.x, a.y + 0.25, a.z), p2 = new THREE.Vector3(b.x, b.y + 0.25, b.z);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    mid.x *= 1.32; mid.z *= 1.32;
    const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
    const tube = shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.14, 8, false), snakeMat), true, false);
    scene.add(tube);
  }
}

// 정상 황금 왕관
const crown = new THREE.Mesh(
  new THREE.OctahedronGeometry(0.55, 0),
  new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.7 }),
);
const topStep = W.STEPS[W.MAX_STEP];
crown.position.set(topStep.x, topStep.y + 1.2, topStep.z);
scene.add(crown);

// 중앙 공중 주사위
const dieMesh = shadowed(new THREE.Mesh(
  new RoundedBoxGeometry(1.0, 1.0, 1.0, 3, 0.14),
  new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.25 }),
), true, false);
dieMesh.position.set(0, 10.6, 0);
scene.add(dieMesh);
let dieAnim = { active: false, start: 0, dur: 0.8 };

const tokens = new Map();
function buildToken(colHex) {
  const g = new THREE.Group();
  const body = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 16), new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.3 })), true, true);
  body.position.y = 0.36;
  const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })), true, false);
  head.position.y = 0.76;
  g.add(body, head);
  scene.add(g);
  return { g, x: 5.2, y: 0.2, z: 0, tx: 5.2, ty: 0.2, tz: 0, hop: 0 };
}

const colorOf = new Map();
let game = null;
function sync(g) {
  game = g;
  (g.roster || []).forEach((r) => colorOf.set(r.id, COLORS[r.slot % COLORS.length]));
  g.players.forEach((p, i) => colorOf.set(p.id || p.name, COLORS[(p.slot >= 0 ? p.slot : i) % COLORS.length]));

  const seen = new Set();
  (g.roster || []).forEach((r) => {
    seen.add(r.id);
    const col = colorOf.get(r.id) || '#f97316';
    let tk = tokens.get(r.id);
    if (!tk) {
      tk = buildToken(col);
      tokens.set(r.id, tk);
      tk.label = document.createElement('div'); tk.label.className = 'tag';
      $('labels').appendChild(tk.label);
    }
    const s = W.STEPS[r.pos] || W.STEPS[0];
    const ang = (r.slot * 1.1);
    const nx = s.x + Math.cos(ang) * 0.25, ny = s.y + 0.16, nz = s.z + Math.sin(ang) * 0.25;
    if (Math.hypot(nx - tk.tx, ny - tk.ty, nz - tk.tz) > 0.2) tk.hop = 1;
    tk.tx = nx; tk.ty = ny; tk.tz = nz;
    tk.label.innerHTML = `<i style="background:${col}"></i>${esc(r.name)} · ${r.pos}층`;
  });
  for (const [id, tk] of tokens) if (!seen.has(id)) { scene.remove(tk.g); tk.label.remove(); tokens.delete(id); }

  const tb = $('turnBadge');
  if (g.phase === 'play' && g.turnName) {
    const col = colorOf.get(g.turnOwner) || '#86efac';
    tb.innerHTML = `<i style="background:${col}"></i>${esc(g.turnName)} · ${g.stage === 'roll' ? 'A 주사위 · B 방해 번개' : `주사위 [${g.die}]`}`;
    tb.classList.remove('hidden');
  } else tb.classList.add('hidden');
  session.renderUI(g);
}

const sound = createSound('tower', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 8)) });
const session = createViewerSession({
  gameKind: 'tower', params, colorOf, sound, sfx, onSync: sync, onFx,
  formatResult: (p) => `${p.score}/${W.MAX_STEP}층`,
  musicLevels: [0.2, 0.3],
});
const { net, banner, popAt } = session;

function onFx(m) {
  if (m.fx === 'dice') {
    dieAnim = { active: true, start: clock.getElapsed(), dur: 0.75 };
    sfx('yutToss', 0);
    popAt(0, 11.4, 0, `🎲 ${m.die}`, 'big');
  } else if (m.fx === 'ladder') {
    const s = W.STEPS[m.to];
    popAt(s.x, s.y + 1.4, s.z, `🪜 ${m.to}층!`, 'big');
    banner(`🪜 ${esc(m.name)} 사다리 타고 ${m.to}층 급상승!`, 1800);
    sfx('eatBig', s.x);
  } else if (m.fx === 'snakeSlide') {
    const s = W.STEPS[m.to];
    popAt(s.x, s.y + 1.4, s.z, `🐍 ${m.to}층 추락!`, 'bad');
    banner(`🐍 ${esc(m.name)} 뱀 미끄럼틀로 ${m.to}층 추락!`, 1800);
    sfx('fall', s.x);
  } else if (m.fx === 'zap') {
    const s = W.STEPS[m.pos];
    popAt(s.x, s.y + 1.5, s.z, '⚡ -2층', 'bad');
    banner(`⚡ ${esc(m.byName)} → ${esc(m.name)} 방해 번개!`, 1700);
    sfx('hurt', s.x);
  }
}

const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [56, 42] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 12, 16), camTarget = new THREE.Vector3(0, 4.5, 0);
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  crown.rotation.y = t * 1.6;
  crown.position.y = topStep.y + 1.2 + Math.sin(t * 2.5) * 0.16;

  if (dieAnim.active) {
    const u = Math.min(1, (t - dieAnim.start) / dieAnim.dur);
    dieMesh.position.y = 10.6 + Math.sin(u * Math.PI) * 2.2;
    dieMesh.rotation.set(u * 14, u * 11, u * 9);
    if (u >= 1) dieAnim.active = false;
  } else {
    dieMesh.position.y = 10.6 + Math.sin(t * 2) * 0.12;
    dieMesh.rotation.y = t * 0.6;
  }

  const kPos = 1 - Math.exp(-dt * 9);
  for (const tk of tokens.values()) {
    tk.x += (tk.tx - tk.x) * kPos;
    tk.y += (tk.ty - tk.y) * kPos;
    tk.z += (tk.tz - tk.z) * kPos;
    tk.hop = Math.max(0, tk.hop - dt * 2.5);
    tk.g.position.set(tk.x, tk.y + Math.sin(tk.hop * Math.PI) * 0.9, tk.z);
  }

  // 카메라가 천천히 타워 주변을 회전하며 전체를 비춤
  const a = t * 0.16;
  const dist = camera.aspect < 1 ? 21 : 16.5;
  const want = new THREE.Vector3(Math.sin(a) * dist, 11.5, Math.cos(a) * dist);
  camPos.lerp(want, 1 - Math.exp(-dt * 3));
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  const w = innerWidth, h = innerHeight;
  for (const tk of tokens.values()) {
    tmpV.set(tk.x, tk.y + 1.35, tk.z).project(camera);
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

window.__tower = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
