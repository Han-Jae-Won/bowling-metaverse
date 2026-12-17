/*
 * 3D 빙산 얼음 깨기 게임 화면 (three.js)
 * 오로라 북극 하늘, 출렁이는 극지 바다, 61개 3D 육각 빙하 타일(금감·침몰·재생), 3D 펭귄, 물보라·눈발.
 */
import * as THREE from 'three';
import { keepNatural } from './natural.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSound } from './sound.js';
import { lead, follow } from './motion.js';
import {
  COLORS, $, isLowQuality, makeRnd, esc, angLerp, shadowed,
  createRenderer, createComposer, makeCanvasTex, speckle, createViewerSession,
} from './viewer-common.js';

const W = window.IceWorld;
const R = W.RULES;
const params = new URLSearchParams(location.search);
const LOW = isLowQuality(params);
const rnd = makeRnd(47);

// ======================= 렌더러, 장면 =======================
const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: 0.95 });
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0c2136, 0.018);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;

const camera = new THREE.PerspectiveCamera(38, 1, 0.2, 200);
camera.position.set(0, 17, 17);

// 오로라 극지 하늘
const auroraU = { t: { value: 0 } };
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(120, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: auroraU,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform float t;
        void main(){
          float h = clamp(vP.y, -0.1, 1.0);
          vec3 c = mix(vec3(0.05, 0.14, 0.24), vec3(0.02, 0.06, 0.14), smoothstep(0.0, 0.45, h));
          float band = sin(vP.x * 5.0 + t * 0.4 + sin(vP.z * 3.0 - t * 0.3)) * 0.5 + 0.5;
          float mask = smoothstep(0.08, 0.35, h) * smoothstep(0.75, 0.28, h);
          vec3 aur = mix(vec3(0.15, 0.95, 0.65), vec3(0.45, 0.35, 1.0), band);
          c += aur * pow(band, 2.2) * mask * 0.45;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(sky);
}

scene.add(new THREE.HemisphereLight(0xbbe7ff, 0x102840, 0.66));
const moon = new THREE.DirectionalLight(0xd8f3ff, 1.84);
moon.position.set(12, 24, 14);
moon.castShadow = true;
moon.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 4, far: 60 });
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.02;
scene.add(moon);

const canvasTex = makeCanvasTex(renderer, false);

// ======================= 극지 바다 + 눈발 =======================
const waterTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#093456';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) {
    g.strokeStyle = 'rgba(120, 210, 255, .14)';
    g.lineWidth = 2 + rnd() * 3;
    const y = rnd() * h;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.04 + i) * 7);
    g.stroke();
  }
  speckle(g, w, h, 3000, ['#0e4770', '#062640', '#1a5f8a'], [1, 3], 0.35);
}, { repeat: [12, 12] });
const ocean = shadowed(new THREE.Mesh(
  new THREE.PlaneGeometry(140, 140),
  new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.22, metalness: 0.25 }),
), false, true);
ocean.rotation.x = -Math.PI / 2;
ocean.position.y = -0.35;
scene.add(ocean);

// 눈발 파티클
const snowCount = LOW ? 180 : 420;
const snowPos = new Float32Array(snowCount * 3);
for (let i = 0; i < snowCount; i++) {
  snowPos[i * 3] = (rnd() - 0.5) * 32;
  snowPos[i * 3 + 1] = rnd() * 14;
  snowPos[i * 3 + 2] = (rnd() - 0.5) * 32;
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowPoints = new THREE.Points(
  snowGeo,
  new THREE.PointsMaterial({ color: 0xeef8ff, size: 0.14, transparent: true, opacity: 0.75, depthWrite: false }),
);
scene.add(snowPoints);

// ======================= 61개 육각 빙산 타일 =======================
const iceIntactTex = canvasTex(256, 256, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
  gr.addColorStop(0, '#eefaff');
  gr.addColorStop(0.75, '#c7ecff');
  gr.addColorStop(1, '#93d5f8');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  speckle(g, w, h, 900, ['#ffffff', '#a5e0ff', '#d9f4ff'], [1, 3], 0.5);
});
const iceCrackedTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#9dd9f7';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#0c4a6e';
  g.lineWidth = 4;
  const cx = w / 2, cy = h / 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
    g.lineTo(cx + Math.cos(a + 0.18) * 116, cy + Math.sin(a + 0.18) * 116);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, 44, 0, Math.PI * 2); g.stroke();
});

const hexGeo = new THREE.CylinderGeometry(W.HEX_R * 0.94, W.HEX_R * 0.86, 0.56, 6);
const iceSideMat = new THREE.MeshStandardMaterial({ color: 0x5ab7e8, roughness: 0.25, metalness: 0.08 });
const iceTopIntactMat = new THREE.MeshStandardMaterial({ map: iceIntactTex, roughness: 0.22, metalness: 0.05 });
const iceTopCrackMat = new THREE.MeshStandardMaterial({ map: iceCrackedTex, roughness: 0.35, metalness: 0.05, emissive: 0x0ea5e9, emissiveIntensity: 0.18 });

const tileMeshes = W.TILES.map((t) => {
  const m = shadowed(new THREE.Mesh(hexGeo, [iceSideMat, iceTopIntactMat, iceSideMat]), true, true);
  m.position.set(t.x, -0.24, t.z);
  scene.add(m);
  return { m, baseX: t.x, baseZ: t.z, hp: 2, y: -0.24, shake: 0 };
});

// ======================= 3D 펭귄 & 물고기 =======================
const penguins = new Map();
function buildPenguin(colHex) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: colHex, emissive: colHex, emissiveIntensity: 0.25, roughness: 0.4 });

  const torso = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), darkMat), true, true);
  torso.scale.set(0.95, 1.25, 0.9);
  torso.position.y = 0.45;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), whiteMat);
  belly.scale.set(0.85, 1.15, 0.7);
  belly.position.set(0, 0.42, 0.13);
  const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), darkMat), true, true);
  head.position.set(0, 0.88, 0.02);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 10), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.85, 0.25);
  const eyeGeo = new THREE.SphereGeometry(0.032, 8, 8);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x090d14 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(eyeGeo, eyeMat); e.position.set(s * 0.09, 0.92, 0.18);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), pupilMat); p.position.set(s * 0.09, 0.92, 0.205);
    body.add(e, p);
  }
  // 플레이어 색 목도리
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.055, 10, 20), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.7, 0.02);

  // 날개 2개
  const wingGeo = new THREE.BoxGeometry(0.08, 0.34, 0.18);
  const wings = [-1, 1].map((s) => {
    const piv = new THREE.Group();
    piv.position.set(s * 0.29, 0.62, 0);
    const wm = shadowed(new THREE.Mesh(wingGeo, darkMat), true, false);
    wm.position.y = -0.14;
    piv.add(wm);
    body.add(piv);
    return { piv, side: s };
  });
  // 주황 발
  const footGeo = new THREE.BoxGeometry(0.14, 0.06, 0.22);
  for (const s of [-1, 1]) {
    const f = new THREE.Mesh(footGeo, beakMat);
    f.position.set(s * 0.13, 0.03, 0.08);
    body.add(f);
  }
  body.add(torso, belly, head, beak, scarf);
  scene.add(root);
  return { root, body, wings, x: 0, y: 0, z: 0, tx: 0, tz: 0, h: 0, th: 0, alive: true, jumpT: 0, phase: 0, splashY: 0 };
}

const fishMap = new Map();
const fishBodyGeo = new THREE.SphereGeometry(0.2, 12, 10);
fishBodyGeo.scale(0.55, 0.7, 1.5);
const fishTailGeo = new THREE.ConeGeometry(0.14, 0.2, 4);
fishTailGeo.rotateX(-Math.PI / 2);
function buildFish(type) {
  const gold = type === 'salmon';
  const g = new THREE.Group();
  const inner = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: gold ? 0xfbbf24 : 0x38bdf8,
    emissive: gold ? 0xf59e0b : 0x0284c7,
    emissiveIntensity: gold ? 0.85 : 0.35,
    roughness: 0.2, metalness: 0.45,
  });
  const b = shadowed(new THREE.Mesh(fishBodyGeo, mat), true, false);
  const tail = new THREE.Mesh(fishTailGeo, mat);
  tail.position.z = -0.3;
  inner.add(b, tail);
  g.add(inner);
  scene.add(g);
  return { g, inner, type, born: clock.getElapsed() };
}

// 물보라 / 얼음 파편 파티클
const bursts = [];
const dropGeo = new THREE.SphereGeometry(0.08, 6, 6);
function spawnBurst(x, z, color = 0xbae6fd, n = 14, up = 4.2) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }));
    m.position.set(x + (Math.random() - 0.5) * 0.4, 0.1, z + (Math.random() - 0.5) * 0.4);
    scene.add(m);
    const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 2.8;
    bursts.push({ m, vx: Math.cos(a) * sp, vy: up * (0.5 + Math.random() * 0.7), vz: Math.sin(a) * sp, life: 0.55 + Math.random() * 0.3, age: 0 });
  }
}

// ======================= 상태 반영 =======================
const colorOf = new Map();
let game = null;

function playerColor(id, idx) {
  if (!colorOf.has(id)) colorOf.set(id, COLORS[idx % COLORS.length]);
  return colorOf.get(id);
}

function sync(g) {
  game = g;
  // 타일 상태
  (g.tiles || []).forEach((hp, i) => {
    const tm = tileMeshes[i];
    if (!tm) return;
    if (tm.hp !== hp) {
      tm.hp = hp;
      tm.m.material[1] = hp === 1 ? iceTopCrackMat : iceTopIntactMat;
      if (hp === 1) tm.shake = 0.35;
    }
  });

  // 플레이어 + AI 봇 펭귄
  const seen = new Set();
  const list = [
    ...g.players.map((p, i) => ({ ...p, key: p.id || p.name, colorIdx: i, isBot: false })),
    ...(g.bots || []).map((b, i) => ({ ...b, key: b.id, colorIdx: g.players.length + i, connected: true, isBot: true })),
  ];
  list.forEach((p, idx) => {
    if (!p.connected && g.phase === 'lobby') return;
    seen.add(p.key);
    const col = playerColor(p.key, p.colorIdx);
    let pg = penguins.get(p.key);
    if (!pg) {
      pg = buildPenguin(col);
      pg.x = p.x ?? (idx - (list.length - 1) / 2) * 1.4;
      pg.z = p.z ?? 0;
      penguins.set(p.key, pg);
      pg.label = document.createElement('div');
      pg.label.className = 'tag';
      $('labels').appendChild(pg.label);
    }
    pg.p = p;
    if (g.phase === 'lobby') {
      pg.tx = (idx - (list.length - 1) / 2) * 1.4;
      pg.tz = 1.6;
      pg.th = 0;
    } else {
      if (pg.alive && p.alive === false) pg.splashY = 0;
      pg.alive = p.alive !== false;
      pg.tx = p.x; pg.tz = p.z; pg.th = p.h;
      lead(pg, g.now);
      if (p.jump && pg.jumpT <= 0) pg.jumpT = 1;
    }
    pg.label.innerHTML = `<i style="background:${col}"></i>${esc(p.name)}${g.phase !== 'lobby' ? ` · ${p.score}` : ''}`;
    pg.label.classList.toggle('dead', g.phase !== 'lobby' && !pg.alive);
  });
  for (const [k, pg] of penguins) if (!seen.has(k)) { scene.remove(pg.root); pg.label.remove(); penguins.delete(k); }

  // 물고기
  const fs = new Set();
  for (const f of g.fish || []) {
    fs.add(f.id);
    if (!fishMap.has(f.id)) {
      const m = buildFish(f.t);
      m.g.position.set(f.x, 0.25, f.z);
      fishMap.set(f.id, m);
    }
  }
  for (const [id, m] of fishMap) if (!fs.has(id)) { scene.remove(m.g); fishMap.delete(id); }

  session.renderUI(g);
}

// ======================= 네트워크, 효과, 소리 =======================
const sound = createSound('ice', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 10)) });
const session = createViewerSession({
  gameKind: 'ice',
  params,
  colorOf,
  sound,
  sfx,
  onSync: sync,
  onFx,
  formatResult: (p) => `${p.score}점 · 빠뜨림 ${p.kos || 0} · 입수 ${p.falls || 0}`,
  musicLevels: [0.22, 0.32],
  hasFeed: true,
});
const { net, popAt, feedLine } = session;

function onFx(m) {
  if (m.fx === 'eat') {
    popAt(m.x, 1.0, m.z, `+${m.pts}`, m.pts >= 3 ? 'big' : '');
    sfx(m.pts >= 3 ? 'eatBig' : 'eat', m.x);
  } else if (m.fx === 'crack') {
    spawnBurst(m.x, m.z, 0xe0f2fe, 6, 2.2);
    sfx('iceCrack', m.x);
  } else if (m.fx === 'sink') {
    spawnBurst(m.x, m.z, 0x7dd3fc, 14, 3.6);
    sfx('splash', m.x);
  } else if (m.fx === 'jump') {
    sfx('jump', m.x);
  } else if (m.fx === 'stomp') {
    spawnBurst(m.x, m.z, 0xfef08a, 12, 3.4);
    sfx('iceCrack', m.x);
  } else if (m.fx === 'splash') {
    spawnBurst(m.x, m.z, 0xbae6fd, 22, 5.2);
    popAt(m.x, 1.0, m.z, '첨벙!', 'bad');
    sfx('splash', m.x);
    const col = (id) => colorOf.get(id) || '#38bdf8';
    if (m.byName) feedLine(`<i style="background:${col(m.by)}"></i>${esc(m.byName)} ❄️ <i style="background:${col(m.player)}"></i>${esc(m.name)} (+3)`);
    else feedLine(`🌊 <i style="background:${col(m.player)}"></i>${esc(m.name)} 입수!`);
  } else if (m.fx === 'spawn') {
    sfx('spawn', m.x);
  }
}

// ======================= 후처리 & 카메라 =======================
const { composer } = createComposer({ renderer, scene, camera, bloom: [0.16, 0.35, 0.96], fov: [56, 38] });
keepNatural(scene);
const camPos = new THREE.Vector3(0, 17, 17), camTarget = new THREE.Vector3(0, 0, 0);

function updateCamera(dt, t) {
  const want = new THREE.Vector3(), look = new THREE.Vector3(0, 0, 0);
  if (!game || game.phase === 'lobby') {
    const a = t * 0.2;
    want.set(Math.sin(a) * 14, 9.5, Math.cos(a) * 14);
  } else {
    const dist = camera.aspect < 1 ? 24 : 18.5;
    want.set(0, dist * 1.02, dist * 0.78);
    look.set(0, 0, 0.5);
  }
  const k = 1 - Math.exp(-dt * 3);
  camPos.lerp(want, k);
  camTarget.lerp(look, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

// ======================= 루프 =======================
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  auroraU.t.value = t;
  waterTex.offset.set(t * 0.03, Math.sin(t * 0.2) * 0.04);

  // 눈발
  const sp = snowGeo.attributes.position.array;
  for (let i = 0; i < snowCount; i++) {
    sp[i * 3 + 1] -= dt * 1.4;
    sp[i * 3] += Math.sin(t + i) * dt * 0.3;
    if (sp[i * 3 + 1] < 0) sp[i * 3 + 1] = 14;
  }
  snowGeo.attributes.position.needsUpdate = true;

  // 타일 애니메이션 (금감 흔들림, 침몰, 재생)
  for (const tm of tileMeshes) {
    const targetY = tm.hp === 0 ? -1.4 : tm.hp === 1 ? -0.3 : -0.24;
    tm.y += (targetY - tm.y) * Math.min(1, dt * (tm.hp === 0 ? 5 : 8));
    tm.shake = Math.max(0, tm.shake - dt);
    const sx = tm.shake > 0 ? (Math.random() - 0.5) * 0.08 : 0;
    const sz = tm.shake > 0 ? (Math.random() - 0.5) * 0.08 : 0;
    tm.m.position.set(tm.baseX + sx, tm.y + Math.sin(t * 1.6 + tm.baseX) * 0.015, tm.baseZ + sz);
    tm.m.visible = tm.y > -1.32;
  }

  // 펭귄 애니메이션
  const kPos = 1 - Math.exp(-dt * 24);
  for (const pg of penguins.values()) {
    const p = pg.p || {};
    if (pg.alive) {
      if (Math.hypot(pg.tx - pg.x, pg.tz - pg.z) > 3.5) { pg.x = pg.tx; pg.z = pg.tz; }
      const ox = pg.x, oz = pg.z;
      follow(pg, dt, 30, 3.5);
      pg.h = angLerp(pg.h, pg.th, 1 - Math.exp(-dt * 26));
      const spd = Math.hypot(pg.x - ox, pg.z - oz) / Math.max(dt, 1e-3);
      pg.phase += dt * (4 + spd * 3);
      pg.jumpT = Math.max(0, pg.jumpT - dt * 2.4);
      const jumpY = Math.sin(pg.jumpT * Math.PI) * 1.15;
      pg.root.position.set(pg.x, 0.04 + jumpY, pg.z);
      pg.root.rotation.y = pg.h;
      const waddle = Math.min(1, spd / 3.5);
      pg.body.rotation.z = Math.sin(pg.phase) * 0.14 * waddle;
      for (const w of pg.wings) w.piv.rotation.z = w.side * (0.18 + (pg.jumpT > 0 ? 0.7 : Math.abs(Math.sin(pg.phase)) * 0.35 * waddle));
      pg.root.visible = !p.safe || Math.sin(t * 20) > -0.3;
    } else {
      pg.splashY -= dt * 3.5;
      pg.root.position.set(pg.x, Math.max(-1.6, pg.splashY), pg.z);
      pg.root.visible = pg.splashY > -1.4;
    }
  }

  // 물고기
  for (const m of fishMap.values()) {
    const s = Math.min(1, (t - m.born) * 4);
    m.inner.scale.setScalar(s * (m.type === 'salmon' ? 1.25 : 1));
    m.inner.position.y = Math.sin(t * 3 + m.g.position.x) * 0.08;
    m.inner.rotation.y = t * 2 + m.g.position.z;
  }

  // 물보라
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.age += dt;
    b.vy -= 12 * dt;
    b.m.position.x += b.vx * dt;
    b.m.position.y += b.vy * dt;
    b.m.position.z += b.vz * dt;
    b.m.material.opacity = Math.max(0, 1 - b.age / b.life);
    if (b.age >= b.life) { scene.remove(b.m); b.m.material.dispose(); bursts.splice(i, 1); }
  }

  updateCamera(dt, t);

  const w = innerWidth, h = innerHeight;
  for (const pg of penguins.values()) {
    tmpV.set(pg.x, 1.35, pg.z).project(camera);
    const vis = pg.alive && tmpV.z < 1;
    pg.label.style.display = vis ? '' : 'none';
    if (vis) { pg.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; pg.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  }
  session.projectPops(camera, w, h);
  session.tickHUD(game);
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__ice = { sound, scene, camera, renderer, penguins, tileMeshes, get game() { return game; }, net, THREE };
