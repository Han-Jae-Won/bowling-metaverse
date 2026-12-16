/*
 * 뱀 대결 게임 화면 (three.js)
 * 서버(src/party/snake.js)가 50ms마다 마디 위치를 보내고, 이 화면은 지난 위치와 새 위치 사이를 이어
 * 부드러운 곡선 튜브(비늘 무늬, 꼬리로 갈수록 가늘게)로 그린다.
 * 그래픽: 새벽 낮은 햇빛, 이끼 낀 돌바닥과 돌담, 부러진 기둥, 가운데 분수(물결), 떨어진 잎, 햇빛 속 먼지.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSound } from './sound.js';

const W = window.SnakeWorld;
const R = W.RULES;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
const LOW = isMobile || params.get('q') === 'low';
const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185', '#e879f9', '#38bdf8', '#fbbf24', '#4ade80'];

let seed = 5;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ======================= 렌더러, 장면 =======================
const canvas = $('cv');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: 'high-performance' });
} catch (e) {
  $('glError').classList.remove('hidden');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LOW ? 1 : 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const HAZE = new THREE.Color(0x9fb3a6);
scene.fog = new THREE.Fog(HAZE, 30, 85);
scene.background = HAZE.clone();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

const camera = new THREE.PerspectiveCamera(38, 1, 0.3, 250);
camera.position.set(0, 24, 22);

// 새벽 해: 오른쪽 뒤 낮은 곳에서 따뜻하게
const SUN_DIR = new THREE.Vector3(0.7, 0.48, -0.53).normalize();
const sun = new THREE.DirectionalLight(0xffd3a1, 3.0);
sun.position.copy(SUN_DIR).multiplyScalar(45);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 5, far: 110 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc4d8ff, 0x3d3324, 0.9));
{
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 sunDir;
      void main(){ float h = clamp(vP.y, -0.1, 1.0);
        vec3 c = mix(vec3(0.85, 0.78, 0.66), vec3(0.55, 0.68, 0.78), smoothstep(0.0, 0.25, h));
        c = mix(c, vec3(0.3, 0.45, 0.66), smoothstep(0.25, 0.8, h));
        float s = max(dot(vP, sunDir), 0.0);
        c += vec3(1.0, 0.8, 0.55) * pow(s, 10.0) * 0.5 + vec3(1.0, 0.9, 0.7) * pow(s, 500.0) * 3.0;
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  scene.add(sky);
}

// ======================= 텍스처 도우미 =======================
function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
function speckle(g, w, h, n, colors, size = [1, 3], alpha = 1) {
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    const s = size[0] + Math.random() * (size[1] - size[0]);
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  g.globalAlpha = 1;
}
function blotches(g, w, h, n, color, r = [10, 40], alpha = 0.25) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * w, y = Math.random() * h, rr = r[0] + Math.random() * (r[1] - r[0]);
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, color.replace('A', alpha)); gr.addColorStop(1, color.replace('A', 0));
    g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
}
function lumpy(geo, amt, freq = 2.3, s = 0) {
  geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * freq + s) * Math.cos(v.y * freq * 1.3 + s * 2) * Math.sin(v.z * freq * 0.9 + s * 3) + 0.5 * Math.sin(v.x * freq * 2.7 + v.z * 3.1 + s);
    v.multiplyScalar(1 + n * amt);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
function shadowed(m, cast = true, recv = true) { m.castShadow = cast; m.receiveShadow = recv; return m; }


// ======================= 땅: 이끼 낀 판석 =======================
const RAD = W.RADIUS;
function flagstoneCanvas(w, h, bump) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bump ? '#000' : '#3c4a2a'; g.fillRect(0, 0, w, h); // 틈(이끼)
  // 줄마다 길이가 다른 돌
  let y = 0;
  while (y < h) {
    const rh = 40 + Math.random() * 40;
    let x = -Math.random() * 60;
    while (x < w) {
      const rw = 50 + Math.random() * 80;
      const gap = 1.5 + Math.random() * 2;
      if (bump) { const v = 150 + Math.random() * 80; g.fillStyle = `rgb(${v},${v},${v})`; }
      else { const l = 46 + Math.random() * 16, hu = 30 + Math.random() * 20; g.fillStyle = `hsl(${hu},${8 + Math.random() * 10}%,${l}%)`; }
      g.beginPath();
      const j = () => (Math.random() - 0.5) * 6;
      g.moveTo(x + gap + j(), y + gap + j()); g.lineTo(x + rw - gap + j(), y + gap + j()); g.lineTo(x + rw - gap + j(), Math.min(h, y + rh) - gap + j()); g.lineTo(x + gap + j(), Math.min(h, y + rh) - gap + j());
      g.closePath(); g.fill();
      x += rw;
    }
    y += rh;
  }
  if (!bump) {
    speckle(g, w, h, 26000, ['rgba(40,40,30,.35)', 'rgba(220,210,190,.2)', 'rgba(90,110,50,.35)'], [1, 2]);
    blotches(g, w, h, 60, 'rgba(70,95,40,A)', [10, 50], 0.45); // 이끼
    blotches(g, w, h, 40, 'rgba(30,28,22,A)', [10, 40], 0.25); // 젖은 얼룩
  } else {
    speckle(g, w, h, 20000, ['rgba(0,0,0,.25)', 'rgba(255,255,255,.15)'], [1, 2]);
  }
  return c;
}
function texFrom(c, repeat, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
const stoneMap = texFrom(flagstoneCanvas(1024, 1024, false), 3);
const stoneBump = texFrom(flagstoneCanvas(1024, 1024, true), 3, false);
{
  const floor = shadowed(new THREE.Mesh(new THREE.CircleGeometry(RAD + 0.6, 96), new THREE.MeshStandardMaterial({ map: stoneMap, bumpMap: stoneBump, bumpScale: 2.2, roughness: 0.88 })), false, true);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grassTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#3d4f24'; g.fillRect(0, 0, w, h);
    blotches(g, w, h, 80, 'rgba(90,110,40,A)', [20, 60], 0.4);
    blotches(g, w, h, 50, 'rgba(60,45,25,A)', [20, 60], 0.35);
    speckle(g, w, h, 20000, ['#2a3a18', '#5d7a30', '#4a3a22', '#6f8a3a'], [1, 3], 0.7);
  }, { repeat: [24, 24] });
  const outside = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ map: grassTex, bumpMap: grassTex, bumpScale: 1, roughness: 1 })), false, true);
  outside.rotation.x = -Math.PI / 2; outside.position.y = -0.03;
  scene.add(outside);
}

// ======================= 돌담 =======================
const wallStone = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#7a776c'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 30, 'rgba(50,48,40,A)', [10, 40], 0.35);
  blotches(g, w, h, 25, 'rgba(80,105,45,A)', [10, 40], 0.4);
  speckle(g, w, h, 8000, ['#5c5a52', '#9a968a', '#4b5a33'], [1, 2], 0.7);
});
const wallMat = new THREE.MeshStandardMaterial({ map: wallStone, bumpMap: wallStone, bumpScale: 2, roughness: 0.92 });
const mossMat = new THREE.MeshStandardMaterial({ color: 0x4f6b2a, roughness: 1 });
{
  const n = Math.round((2 * Math.PI * (RAD + 0.5)) / 0.9);
  const geo = new RoundedBoxGeometry(0.95, 0.5, 0.7, 2, 0.08);
  const im = new THREE.InstancedMesh(geo, wallMat, n * 3);
  const mossIm = new THREE.InstancedMesh(new RoundedBoxGeometry(0.9, 0.08, 0.6, 2, 0.04), mossMat, n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let k = 0, km = 0;
  for (let row = 0; row < 3; row++) for (let i = 0; i < n; i++) {
    const a = ((i + (row % 2) * 0.5) / n) * Math.PI * 2;
    const r = RAD + 0.55 + (rnd() - 0.5) * 0.06;
    if (row === 2 && rnd() < 0.3) continue; // 위쪽 돌 몇 개는 빠짐
    e.set((rnd() - 0.5) * 0.06, -a + Math.PI / 2 + (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.06);
    q.setFromEuler(e);
    const s = 0.9 + rnd() * 0.2;
    m.compose(new THREE.Vector3(Math.cos(a) * r, 0.25 + row * 0.48, Math.sin(a) * r), q, new THREE.Vector3(s, 0.95 + rnd() * 0.1, 1));
    im.setMatrixAt(k++, m);
    if (row === 2 && rnd() < 0.6) { m.compose(new THREE.Vector3(Math.cos(a) * r, 0.25 + row * 0.48 + 0.27, Math.sin(a) * r), q, new THREE.Vector3(s * rnd(), 1, 1)); mossIm.setMatrixAt(km++, m); }
  }
  im.count = k; mossIm.count = km;
  shadowed(im); shadowed(mossIm);
  scene.add(im, mossIm);
}

// ======================= 기둥, 분수 =======================
const marble = canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = '#b9b3a3'; g.fillRect(0, 0, w, h);
  // 세로 홈(기둥 골)
  for (let x = 0; x < w; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, 'rgba(0,0,0,.25)'); gr.addColorStop(0.5, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = gr; g.fillRect(x, 0, 16, h); }
  blotches(g, w, h, 30, 'rgba(70,90,40,A)', [10, 40], 0.45);
  blotches(g, w, h, 20, 'rgba(60,55,45,A)', [10, 40], 0.3);
  const moss = g.createLinearGradient(0, h, 0, h * 0.7); moss.addColorStop(0, 'rgba(60,85,30,.9)'); moss.addColorStop(1, 'rgba(60,85,30,0)');
  g.fillStyle = moss; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 6000, ['rgba(40,40,30,.4)', 'rgba(255,255,255,.2)'], [1, 2]);
});
const pillarMat = new THREE.MeshStandardMaterial({ map: marble, bumpMap: marble, bumpScale: 2, roughness: 0.8 });
let water = null;
for (const p of W.PILLARS) {
  if (p.fountain) {
    // 둥근 분수대: 깎은 돌 단면을 돌린 모양 + 물
    const prof = [[0, 0], [1.3, 0], [1.32, 0.1], [1.28, 0.55], [1.18, 0.6], [1.12, 0.35], [0.4, 0.35], [0.28, 0.4], [0.22, 1.2], [0.45, 1.3], [0.5, 1.38], [0.12, 1.42], [0.1, 1.7], [0.16, 1.8], [0, 1.85]].map(([x, y]) => new THREE.Vector2(x, y));
    const f = shadowed(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), pillarMat));
    f.position.set(p.x, 0, p.z); scene.add(f);
    water = new THREE.Mesh(new THREE.CircleGeometry(1.12, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c4a4a, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.85 }));
    water.position.set(p.x, 0.5, p.z);
    water.receiveShadow = true;
    scene.add(water);
    continue;
  }
  const hgt = 1.3 + rnd() * 2.4;
  const geo = new THREE.CylinderGeometry(p.r * 0.86, p.r * 0.92, hgt, 24, 8);
  // 부러진 윗면: 위쪽 꼭짓점을 들쭉날쭉하게
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > hgt / 2 - 0.01) pos.setY(i, hgt / 2 - rnd() * 0.35);
  geo.computeVertexNormals();
  const col = shadowed(new THREE.Mesh(geo, pillarMat));
  col.position.set(p.x, hgt / 2 + 0.25, p.z);
  col.rotation.y = rnd() * 6;
  scene.add(col);
  const base = shadowed(new THREE.Mesh(new RoundedBoxGeometry(p.r * 2.3, 0.3, p.r * 2.3, 2, 0.05), wallMat));
  base.position.set(p.x, 0.15, p.z); base.rotation.y = rnd(); scene.add(base);
  // 옆에 떨어진 조각
  if (rnd() < 0.7) {
    const chunk = shadowed(new THREE.Mesh(lumpy(new THREE.DodecahedronGeometry(0.3, 1), 0.12, 3, rnd() * 9), pillarMat));
    const a = rnd() * 6; chunk.position.set(p.x + Math.cos(a) * (p.r + 0.45), 0.18, p.z + Math.sin(a) * (p.r + 0.45));
    scene.add(chunk);
  }
}

// 정원 밖: 나무와 덤불(안개 속 실루엣), 무너진 아치
{
  const bark = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 1 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x2f4a22, roughness: 1 });
  const leaf2 = new THREE.MeshStandardMaterial({ color: 0x3e5a28, roughness: 1 });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.2, d = RAD + 5 + rnd() * 14;
    const g = new THREE.Group();
    const s = 0.8 + rnd() * 0.8;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.35 * s, 4 * s, 8), bark); trunk.position.y = 2 * s; g.add(trunk);
    for (let k = 0; k < 4; k++) {
      const c = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry((1.4 + rnd()) * s, 2), 0.15, 2.4, rnd() * 9), k % 2 ? leaf : leaf2);
      c.position.set((rnd() - 0.5) * 1.6 * s, (4 + rnd() * 1.5) * s, (rnd() - 0.5) * 1.6 * s); g.add(c);
    }
    g.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
  }
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, d = RAD + 1.5 + rnd() * 3;
    const b = shadowed(new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(0.5 + rnd() * 0.6, 2), 0.2, 3, rnd() * 9), i % 2 ? leaf : leaf2));
    b.position.set(Math.cos(a) * d, 0.3, Math.sin(a) * d); b.scale.y = 0.7;
    scene.add(b);
  }
}

// 떨어진 잎, 틈새 풀
{
  const leafTex = canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = `hsl(${30 + Math.random() * 20},55%,38%)`;
    g.beginPath(); g.ellipse(32, 32, 12, 26, 0.3, 0, 7); g.fill();
    g.strokeStyle = 'rgba(60,30,10,.6)'; g.beginPath(); g.moveTo(24, 8); g.lineTo(40, 56); g.stroke();
  });
  const n = LOW ? 150 : 420;
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 0.28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * RAD;
    e.set((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3); q.setFromEuler(e);
    m.compose(new THREE.Vector3(Math.cos(a) * d, 0.012, Math.sin(a) * d), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.7 + rnd() * 0.7));
    im.setMatrixAt(i, m);
    im.setColorAt(i, col.setHSL(0.05 + rnd() * 0.08, 0.5, 0.3 + rnd() * 0.3));
  }
  im.receiveShadow = true;
  scene.add(im);
  // 돌담 밑 풀포기
  const bladeGeo = new THREE.PlaneGeometry(0.06, 0.4, 1, 3).translate(0, 0.2, 0);
  const grass = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x5a7a2e, side: THREE.DoubleSide, roughness: 0.9 }), LOW ? 800 : 2600);
  for (let i = 0; i < grass.count; i++) {
    const a = rnd() * Math.PI * 2, d = RAD - 0.1 - Math.pow(rnd(), 2) * 1.2;
    e.set((rnd() - 0.5) * 0.6, rnd() * 6, (rnd() - 0.5) * 0.6); q.setFromEuler(e);
    m.compose(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), q, new THREE.Vector3(1, 0.5 + rnd(), 1));
    grass.setMatrixAt(i, m);
    grass.setColorAt(i, col.setHSL(0.2 + rnd() * 0.06, 0.45, 0.25 + rnd() * 0.15));
  }
  scene.add(grass);
}
// ======================= 입자(불꽃, 연기, 먼지) =======================
const softTex = canvasTex(64, 64, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, { srgb: false });
const smokeTex = canvasTex(128, 128, (g, w, h) => {
  // 뭉게뭉게한 연기 덩어리
  for (let i = 0; i < 14; i++) {
    const x = w / 2 + (Math.random() - 0.5) * w * 0.4, y = h / 2 + (Math.random() - 0.5) * h * 0.4, r = w * (0.16 + Math.random() * 0.2);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
}, { srgb: false });
const pointScale = { value: 1 };
class Particles {
  constructor(max, tex, blending) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 4); this.c1 = new Float32Array(max * 4);
    this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.size = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.rot = new THREE.BufferAttribute(new Float32Array(max), 1);
    for (let i = 0; i < max; i++) this.rot.array[i] = Math.random() * 6.28;
    geo.setAttribute('position', this.pos); geo.setAttribute('aSize', this.size); geo.setAttribute('aColor', this.col); geo.setAttribute('aRot', this.rot);
    const additive = blending === THREE.AdditiveBlending;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending,
      uniforms: { map: { value: tex }, scale: pointScale, fogColor: { value: HAZE }, fogNear: { value: scene.fog.near }, fogFar: { value: scene.fog.far } },
      vertexShader: `attribute float aSize; attribute vec4 aColor; attribute float aRot; uniform float scale; varying vec4 vC; varying float vRot; varying float vFog;
        void main(){ vC = aColor; vRot = aRot; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * scale / -mv.z; gl_Position = projectionMatrix * mv; vFog = -mv.z; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec4 vC; varying float vRot; varying float vFog;
        void main(){ vec2 uv = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot); uv = vec2(c*uv.x - s*uv.y, s*uv.x + c*uv.y) + 0.5;
          vec4 t = texture2D(map, uv); float f = smoothstep(fogNear, fogFar, vFog);
          vec3 col = ${additive ? 'vC.rgb * (1.0 - f)' : 'mix(vC.rgb, fogColor, f)'};
          gl_FragColor = vec4(col, t.a * vC.a); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(o) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.p.set([o.x, o.y, o.z], i * 3);
    this.v.set([o.vx || 0, o.vy || 0, o.vz || 0], i * 3);
    this.life[i] = o.life; this.age[i] = 0;
    this.s0[i] = o.s0; this.s1[i] = o.s1 ?? o.s0;
    this.c0.set(o.c0, i * 4); this.c1.set(o.c1 || [o.c0[0], o.c0[1], o.c0[2], 0], i * 4);
    this.drag[i] = o.drag ?? 1; this.grav[i] = o.grav ?? 0;
  }
  update(dt) {
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) continue;
      if (j !== i) this.copy(i, j);
      const k = Math.exp(-this.drag[j] * dt);
      this.v[j * 3] *= k; this.v[j * 3 + 1] = this.v[j * 3 + 1] * k + this.grav[j] * dt; this.v[j * 3 + 2] *= k;
      this.p[j * 3] += this.v[j * 3] * dt; this.p[j * 3 + 1] += this.v[j * 3 + 1] * dt; this.p[j * 3 + 2] += this.v[j * 3 + 2] * dt;
      if (this.p[j * 3 + 1] < 0.02 && this.grav[j] < 0) { this.p[j * 3 + 1] = 0.02; this.v[j * 3 + 1] *= -0.3; this.v[j * 3] *= 0.6; this.v[j * 3 + 2] *= 0.6; }
      const t = this.age[j] / this.life[j];
      this.pos.array[j * 3] = this.p[j * 3]; this.pos.array[j * 3 + 1] = this.p[j * 3 + 1]; this.pos.array[j * 3 + 2] = this.p[j * 3 + 2];
      this.size.array[j] = this.s0[j] + (this.s1[j] - this.s0[j]) * t;
      for (let c = 0; c < 4; c++) this.col.array[j * 4 + c] = this.c0[j * 4 + c] + (this.c1[j * 4 + c] - this.c0[j * 4 + c]) * t;
      j++;
    }
    this.n = j;
    this.points.geometry.setDrawRange(0, j);
    this.pos.needsUpdate = this.size.needsUpdate = this.col.needsUpdate = true;
  }
  copy(a, b) {
    for (let c = 0; c < 3; c++) { this.p[b * 3 + c] = this.p[a * 3 + c]; this.v[b * 3 + c] = this.v[a * 3 + c]; }
    for (let c = 0; c < 4; c++) { this.c0[b * 4 + c] = this.c0[a * 4 + c]; this.c1[b * 4 + c] = this.c1[a * 4 + c]; }
    this.life[b] = this.life[a]; this.age[b] = this.age[a]; this.s0[b] = this.s0[a]; this.s1[b] = this.s1[a]; this.drag[b] = this.drag[a]; this.grav[b] = this.grav[a];
  }
}
const fire = new Particles(LOW ? 800 : 2000, softTex, THREE.AdditiveBlending);
const smoke = new Particles(LOW ? 800 : 2000, smokeTex, THREE.NormalBlending);
const rr = (a, b) => a + Math.random() * (b - a);

// 번쩍이는 빛(포구 화염, 폭발)
const flashes = [];
for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa64d, 0, 12, 1.6); scene.add(l); flashes.push({ l, t: 0, peak: 0, dur: 1 }); }
let flashIdx = 0;
function flash(x, y, z, peak, dur, color = 0xffa64d) {
  const f = flashes[flashIdx++ % flashes.length];
  f.l.position.set(x, y, z); f.l.color.set(color); f.peak = peak; f.dur = dur; f.t = 0;
}


// 햇빛 속 떠다니는 먼지
const motes = (() => {
  const n = LOW ? 120 : 320;
  const geo = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * RAD; p.set([Math.cos(a) * d, 0.3 + rnd() * 3.5, Math.sin(a) * d], i * 3); }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(geo, new THREE.PointsMaterial({ map: softTex, color: 0xffe6b8, size: 0.09, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(m);
  const base = p.slice();
  return (t) => { for (let i = 0; i < n; i++) { p[i * 3] = base[i * 3] + Math.sin(t * 0.2 + i) * 0.4; p[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.3 + i * 1.7) * 0.25; p[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.17 + i * 0.7) * 0.4; } geo.attributes.position.needsUpdate = true; };
})();

// ======================= 뱀 모델 =======================
function scaleTextures(color) {
  const c = new THREE.Color(color), earth = new THREE.Color(0x4a3a24);
  const back = c.clone().lerp(earth, 0.4); const hsl = {}; back.getHSL(hsl); back.setHSL(hsl.h, hsl.s * 0.72, Math.min(0.42, hsl.l));
  const dark = back.clone().multiplyScalar(0.35), light = back.clone().lerp(new THREE.Color(0xf1e3b8), 0.35);
  const css = (k) => `rgb(${(k.r * 255) | 0},${(k.g * 255) | 0},${(k.b * 255) | 0})`;
  const W2 = 256, H2 = 256;
  const map = document.createElement('canvas'); map.width = W2; map.height = H2;
  const bump = document.createElement('canvas'); bump.width = W2; bump.height = H2;
  const g = map.getContext('2d'), b = bump.getContext('2d');
  // 바탕: 등(v=0.25 근처)은 무늬 색, 배(v=0.75)는 크림색 배비늘
  const grad = g.createLinearGradient(0, 0, 0, H2);
  grad.addColorStop(0, css(back)); grad.addColorStop(0.5, css(back)); grad.addColorStop(0.62, '#d9c99a'); grad.addColorStop(0.88, '#d9c99a'); grad.addColorStop(1, css(back));
  g.fillStyle = grad; g.fillRect(0, 0, W2, H2);
  // 등 무늬: 마름모 사슬
  for (let x = -32; x < W2 + 32; x += 64) {
    g.fillStyle = css(dark);
    g.beginPath(); g.moveTo(x, H2 * 0.25); g.lineTo(x + 32, H2 * 0.08); g.lineTo(x + 64, H2 * 0.25); g.lineTo(x + 32, H2 * 0.42); g.closePath(); g.fill();
    g.fillStyle = css(light);
    g.beginPath(); g.moveTo(x + 8, H2 * 0.25); g.lineTo(x + 32, H2 * 0.14); g.lineTo(x + 56, H2 * 0.25); g.lineTo(x + 32, H2 * 0.36); g.closePath(); g.fill();
    g.fillStyle = css(back);
    g.beginPath(); g.moveTo(x + 18, H2 * 0.25); g.lineTo(x + 32, H2 * 0.19); g.lineTo(x + 46, H2 * 0.25); g.lineTo(x + 32, H2 * 0.31); g.closePath(); g.fill();
    // 옆구리 점
    g.fillStyle = css(dark); g.beginPath(); g.ellipse(x + 64, H2 * 0.5, 9, 6, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(x + 64, H2 * 0.0, 9, 6, 0, 0, 7); g.fill();
  }
  // 비늘: 엇갈린 작은 타원 테두리
  b.fillStyle = '#808080'; b.fillRect(0, 0, W2, H2);
  for (let row = 0; row < 26; row++) for (let col = 0; col < 26; col++) {
    const y = row * (H2 / 26), x = col * (W2 / 26) + (row % 2) * (W2 / 52);
    const belly = y > H2 * 0.6 && y < H2 * 0.9;
    if (belly) continue;
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1;
    g.beginPath(); g.ellipse(x, y, 5.2, 4.2, 0, 0, 7); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.ellipse(x - 1, y - 1, 2.5, 1.8, 0, 0, 7); g.fill();
    const gr = b.createRadialGradient(x - 1, y - 1, 0, x, y, 5.5); gr.addColorStop(0, '#d0d0d0'); gr.addColorStop(1, '#404040');
    b.fillStyle = gr; b.beginPath(); b.ellipse(x, y, 5.2, 4.2, 0, 0, 7); b.fill();
  }
  // 배비늘: 가로 판
  for (let x = 0; x < W2; x += 10) {
    g.strokeStyle = 'rgba(90,70,40,.5)'; g.beginPath(); g.moveTo(x, H2 * 0.62); g.lineTo(x, H2 * 0.88); g.stroke();
    const gr = b.createLinearGradient(x, 0, x + 10, 0); gr.addColorStop(0, '#606060'); gr.addColorStop(0.5, '#c0c0c0'); gr.addColorStop(1, '#606060');
    b.fillStyle = gr; b.fillRect(x, H2 * 0.62, 10, H2 * 0.26);
  }
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
  return { map: mk(map, true), bump: mk(bump, false), back, dark };
}

const RADIAL = LOW ? 10 : 14, MAX_RINGS = 1200;
const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0805, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
const tongueMat = new THREE.MeshStandardMaterial({ color: 0x9b1b2a, roughness: 0.4 });
function buildSnake(color) {
  const tex = scaleTextures(color);
  const Mat = LOW ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
  const mat = new Mat({ map: tex.map, bumpMap: tex.bump, bumpScale: 1.6, roughness: 0.42, ...(LOW ? {} : { clearcoat: 0.5, clearcoatRoughness: 0.35 }) });
  mat.emissive = new THREE.Color(0x000000);
  const geo = new THREE.BufferGeometry();
  const vCount = MAX_RINGS * (RADIAL + 1);
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2).setUsage(THREE.DynamicDrawUsage));
  const idx = new Uint32Array((MAX_RINGS - 1) * RADIAL * 6);
  let k = 0;
  for (let i = 0; i < MAX_RINGS - 1; i++) for (let j = 0; j < RADIAL; j++) {
    const a = i * (RADIAL + 1) + j, b = a + RADIAL + 1;
    idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1; idx[k++] = a + 1;
  }
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.setDrawRange(0, 0);
  const body = shadowed(new THREE.Mesh(geo, mat));
  body.frustumCulled = false;
  scene.add(body);

  // 머리: 납작한 타원에 주둥이 쪽을 좁게
  const hg = new THREE.SphereGeometry(1, 28, 18);
  const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const front = (z + 1) / 2; // 0 뒤 ~ 1 앞
    x *= 0.2 * (1.12 - front * 0.45); y *= 0.13 * (y < 0 ? 0.7 : 1) * (1.05 - front * 0.3); z *= 0.32;
    hp.setXYZ(i, x, y, z);
  }
  hg.computeVertexNormals();
  const head = new THREE.Group();
  // 머리 비늘: 등 색 바탕 + 어두운 V자 무늬(머리 위쪽 UV에 맞춘 작은 그림)
  const headTex = canvasTex(128, 128, (g, w, h) => {
    const c = tex.back, d = tex.dark;
    g.fillStyle = `rgb(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0})`; g.fillRect(0, 0, w, h);
    g.fillStyle = `rgb(${(d.r * 255) | 0},${(d.g * 255) | 0},${(d.b * 255) | 0})`;
    // 구 UV에서 v=1이 꼭대기라(flipY 끔) 캔버스 아래쪽이 머리 위, 위쪽이 턱 밑
    g.beginPath(); g.moveTo(w * 0.25, h); g.lineTo(w * 0.5, h * 0.7); g.lineTo(w * 0.75, h); g.lineTo(w * 0.65, h); g.lineTo(w * 0.5, h * 0.82); g.lineTo(w * 0.35, h); g.fill();
    g.fillStyle = '#d9c99a'; g.fillRect(0, 0, w, h * 0.36);
    for (let i = 0; i < 160; i++) { g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(Math.random() * w, h * 0.4 + Math.random() * h * 0.6, 4, 3, 0, 0, 7); g.stroke(); }
  });
  headTex.flipY = false;
  const Mat2 = LOW ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
  const headMat = new Mat2({ map: headTex, roughness: 0.4, bumpMap: tex.bump, bumpScale: 1.2, ...(LOW ? {} : { clearcoat: 0.5, clearcoatRoughness: 0.35 }) });
  headMat.emissive = mat.emissive;
  const skull = shadowed(new THREE.Mesh(hg, headMat)); head.add(skull);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), eyeMat); eye.position.set(sx * 0.125, 0.045, 0.1); head.add(eye);
    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6), headMat); brow.scale.set(1, 0.35, 1.3); brow.position.set(sx * 0.11, 0.085, 0.09); head.add(brow);
    const nos = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), eyeMat); nos.position.set(sx * 0.045, 0.04, 0.3); head.add(nos);
  }
  const tongue = new THREE.Group(); tongue.position.set(0, -0.02, 0.3); head.add(tongue);
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.16, 5).rotateX(Math.PI / 2).translate(0, 0, 0.08), tongueMat); tongue.add(t1);
  for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.007, 0.07, 4).rotateX(Math.PI / 2).translate(0, 0, 0.035), tongueMat); f.position.z = 0.16; f.rotation.y = sx * 0.35; tongue.add(f); }
  scene.add(head);
  return { body, head, tongue, mat, headMat, geo, prev: null, cur: null, recvT: 0, pts: [], tongueT: Math.random() * 3, ghost: false };
}

const tmpA = new THREE.Vector3();
function catmull(p0, p1, p2, p3, t, out) {
  const t2 = t * t, t3 = t2 * t;
  out[0] = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  out[1] = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
}
/** 마디 점들(머리부터)로 튜브를 다시 만든다 */
function shapeSnake(sn, pts, t, moving) {
  const n = pts.length;
  if (n < 2) { sn.body.visible = sn.head.visible = false; return; }
  sn.body.visible = sn.head.visible = true;
  const SUB = 3;
  const line = [];
  const o = [0, 0];
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 0; k < SUB; k++) { catmull(p0, p1, p2, p3, k / SUB, o); line.push([o[0], o[1]]); }
  }
  line.push(pts[n - 1].slice());
  const rings = Math.min(MAX_RINGS, line.length);
  const thick = 1 + Math.min(0.55, Math.max(0, n - R.START_LEN) / 90);
  const pos = sn.geo.attributes.position.array, nor = sn.geo.attributes.normal.array, uv = sn.geo.attributes.uv.array;
  let arc = 0;
  for (let i = 0; i < rings; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(rings - 1, i + 1)];
    let tx = a[0] - b[0], tz = a[1] - b[1];
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const sx = tz, sz = -tx; // 옆 방향
    if (i > 0) arc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    const u = i / (rings - 1);
    let r = u < 0.06 ? 0.68 + 0.32 * (u / 0.06) : u < 0.55 ? 1 : 1 - ((u - 0.55) / 0.45) * 0.9;
    r *= 0.27 * thick;
    // 기어가는 물결(몸 옆으로 살짝)
    const wave = Math.sin(arc * 3.2 - t * (moving ? 9 : 2)) * 0.045 * Math.min(1, u * 6) * (moving ? 1 : 0.4);
    const cx = line[i][0] + sx * wave, cz = line[i][1] + sz * wave, cy = r * 0.8 + 0.01;
    for (let j = 0; j <= RADIAL; j++) {
      const th = (j / RADIAL) * Math.PI * 2;
      const c = Math.cos(th), s = Math.sin(th);
      const vi = (i * (RADIAL + 1) + j);
      pos[vi * 3] = cx + sx * c * r; pos[vi * 3 + 1] = cy + s * r * 0.8; pos[vi * 3 + 2] = cz + sz * c * r;
      const nx = sx * c, ny = s / 0.8, nz = sz * c, nl = Math.hypot(nx, ny, nz);
      nor[vi * 3] = nx / nl; nor[vi * 3 + 1] = ny / nl; nor[vi * 3 + 2] = nz / nl;
      uv[vi * 2] = arc / 0.75; uv[vi * 2 + 1] = j / RADIAL;
    }
  }
  sn.geo.setDrawRange(0, (rings - 1) * RADIAL * 6);
  sn.geo.attributes.position.needsUpdate = sn.geo.attributes.normal.needsUpdate = sn.geo.attributes.uv.needsUpdate = true;
  sn.geo.computeBoundingSphere();
  // 머리
  const h0 = line[0], h1 = line[Math.min(2, rings - 1)];
  const hdx = h0[0] - h1[0], hdz = h0[1] - h1[1];
  const ang = Math.atan2(hdx, hdz);
  sn.head.position.set(h0[0] + Math.sin(ang) * 0.2, 0.2 * thick, h0[1] + Math.cos(ang) * 0.2);
  sn.head.rotation.set(0, ang, 0);
  sn.head.scale.setScalar(Math.min(1.8, 1.28 + (thick - 1) * 0.8));
  sn.headX = sn.head.position.x; sn.headZ = sn.head.position.z; sn.ang = ang;
  // 혀 날름
  const ph = (t + sn.tongueT) % 2.2;
  sn.tongue.scale.z = ph < 0.35 ? Math.sin((ph / 0.35) * Math.PI) : 0.001;
  sn.tongue.rotation.x = Math.sin(t * 40) * 0.15;
}

// ======================= 먹이, 독 =======================
const eggTex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#efe6d2'; g.fillRect(0, 0, w, h); speckle(g, w, h, 300, ['#8a6a48', '#6b5038', '#b09070'], [1, 3]); });
const eggMat = new THREE.MeshPhysicalMaterial({ map: eggTex, roughness: 0.45, clearcoat: 0.3 });
const nestMat = new THREE.MeshStandardMaterial({ color: 0x6b5232, roughness: 1 });
const beetleMat = new THREE.MeshPhysicalMaterial({ color: 0xc9a227, metalness: 0.9, roughness: 0.22, iridescence: 1, iridescenceIOR: 1.6, clearcoat: 1 });
const beetleDark = new THREE.MeshStandardMaterial({ color: 0x1a1408, roughness: 0.5, metalness: 0.4 });
const morselMat = new THREE.MeshStandardMaterial({ color: 0xffd38a, emissive: 0xffa53a, emissiveIntensity: 1.6, roughness: 0.3 });
const glowMat = (c) => new THREE.MeshBasicMaterial({ map: softTex, color: c, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
const goldGlow = glowMat(0xffd060), amberGlow = glowMat(0xff9a40);
function buildFood(type) {
  const g = new THREE.Group(); const inner = new THREE.Group(); g.add(inner);
  if (type === 'egg') {
    const nest = shadowed(new THREE.Mesh(lumpy(new THREE.TorusGeometry(0.13, 0.05, 8, 18), 0.15, 9, rnd() * 9), nestMat)); nest.rotation.x = -Math.PI / 2; nest.position.y = 0.03; g.add(nest);
    const e = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), eggMat)); e.scale.set(0.085, 0.11, 0.085); e.position.y = 0.11; e.rotation.z = 0.3; inner.add(e);
  } else if (type === 'beetle') {
    const shell = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), beetleMat)); shell.scale.set(0.11, 0.08, 0.15); shell.position.y = 0.04; inner.add(shell);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), beetleDark); hd.position.set(0, 0.04, 0.15); inner.add(hd);
    inner.userData.legs = [];
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4).rotateZ(Math.PI / 2).translate(sx * 0.06, 0, 0), beetleDark);
      leg.position.set(sx * 0.07, 0.03, -0.06 + i * 0.06); leg.rotation.z = sx * -0.4; inner.add(leg); inner.userData.legs.push(leg);
    }
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2), goldGlow); glow.position.y = 0.02; g.add(glow);
  } else {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), morselMat); d.position.y = 0.1; inner.add(d);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6).rotateX(-Math.PI / 2), amberGlow); glow.position.y = 0.02; g.add(glow);
  }
  g.scale.setScalar(1.5);
  scene.add(g);
  return { g, inner, type, born: 0 };
}
const venomMat = new THREE.MeshStandardMaterial({ color: 0x9dff6a, emissive: 0x4cff3a, emissiveIntensity: 3, roughness: 0.2 });
function buildVenom() { const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), venomMat); scene.add(m); return m; }

// ======================= 상태 반영 =======================
const snakes = new Map();
const foods = new Map();
const venoms = new Map();
const colorOf = new Map();
let game = null, snapT = 0;
function playerColor(id, idx) { if (!colorOf.has(id)) colorOf.set(id, COLORS[idx % COLORS.length]); return colorOf.get(id); }

function sync(g) {
  game = g;
  snapT = performance.now();
  const seen = new Set();
  const shown = g.players.filter((p) => p.connected || g.phase !== 'lobby');
  shown.forEach((p, i) => {
    const key = p.id || p.name;
    seen.add(key);
    const col = playerColor(key, g.players.indexOf(p));
    let sn = snakes.get(key);
    if (!sn) {
      sn = buildSnake(col);
      snakes.set(key, sn);
      sn.label = document.createElement('div'); sn.label.className = 'tag';
      $('labels').appendChild(sn.label);
    }
    sn.p = p; sn.idx = i; sn.n = shown.length;
    // 마디: 0.1m 정수 → 점
    const pts = [];
    if (p.s) for (let k = 0; k + 1 < p.s.length; k += 2) pts.push([p.s[k] / 10, p.s[k + 1] / 10]);
    sn.prev = sn.cur && sn.cur.length ? sn.cur : pts;
    if (sn.prev.length && pts.length && Math.hypot(sn.prev[0][0] - pts[0][0], sn.prev[0][1] - pts[0][1]) > 2) sn.prev = pts; // 다시 태어남
    sn.cur = pts;
    sn.label.innerHTML = `<i style="background:${col}"></i>${esc(p.name)}${g.phase !== 'lobby' ? ` · ${p.score}` : ''}`;
    sn.label.classList.toggle('dead', p.alive === false);
    const ghost = g.phase === 'play' && !!p.ghost;
    if (ghost !== sn.ghost) { sn.ghost = ghost; for (const m of [sn.mat, sn.headMat]) { m.transparent = ghost; m.depthWrite = !ghost; m.needsUpdate = true; } }
  });
  for (const [k, sn] of snakes) if (!seen.has(k)) { scene.remove(sn.body, sn.head); sn.label.remove(); snakes.delete(k); }
  // 먹이
  const fs = new Set();
  for (const f of g.foods || []) {
    fs.add(f.id);
    if (!foods.has(f.id)) { const o = buildFood(f.t); o.g.position.set(f.x, 0, f.z); o.g.rotation.y = Math.random() * 6; o.born = clock.getElapsed(); foods.set(f.id, o); }
  }
  for (const [id, o] of foods) if (!fs.has(id)) { scene.remove(o.g); foods.delete(id); }
  // 독
  const vs = new Set();
  for (const v of g.venoms || []) {
    vs.add(v.id);
    let o = venoms.get(v.id);
    if (!o) { o = { m: buildVenom(), x: v.x, z: v.z }; venoms.set(v.id, o); }
    Object.assign(o, { sx: v.x, sz: v.z, vx: v.vx, vz: v.vz });
  }
  for (const [id, o] of venoms) if (!vs.has(id)) { scene.remove(o.m); venoms.delete(id); }
  ui();
}

// ======================= 네트워크 =======================
const net = new Net({
  role: 'viewer', game: 'snake',
  room: (params.get('room') || '').toUpperCase(),
  onStatus: () => {},
  onMessage: (m) => {
    if (m.type === 'welcome') {
      $('roomCode').textContent = m.room; $('roomTag').textContent = m.room;
      const u = new URL(location.href); u.searchParams.set('room', m.room); history.replaceState(null, '', u);
      $('qr').src = `/qr.svg?room=${m.room}`;
      fetch(`/api/controller-url?room=${m.room}`).then((r) => r.json()).then(({ url }) => { $('ctrlLink').href = url; $('ctrlLink').textContent = url; }).catch(() => {});
      if (m.game) sync(m.game);
    } else if (m.type === 'game') sync(m.game);
    else if (m.type === 'fx') onFx(m);
    else if (m.type === 'error') {
      if (m.code === 'wrong-game' && m.kind) location.replace(`${m.kind}.html?room=${net.room}`);
      else banner(esc(m.message));
    }
  },
});
net.connect();

// ======================= 효과, 소리 =======================
const sound = createSound('snake', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: x / 18 });
const pops = [];
function popAt(x, y, z, html, cls = '') {
  const el = document.createElement('div');
  el.className = `pop ${cls}`; el.innerHTML = html;
  $('labels').appendChild(el);
  const p = { el, v: new THREE.Vector3(x, y, z) };
  pops.push(p);
  setTimeout(() => { el.remove(); pops.splice(pops.indexOf(p), 1); }, 1100);
}
const feed = document.createElement('div'); feed.className = 'feed'; document.body.appendChild(feed);
function feedLine(html) {
  const d = document.createElement('div'); d.innerHTML = html; feed.appendChild(d);
  setTimeout(() => d.remove(), 4000);
  while (feed.children.length > 5) feed.firstChild.remove();
}
function onFx(m) {
  const sn = m.player && snakes.get(m.player);
  if (m.fx === 'eat') {
    const gold = m.food === 'beetle';
    popAt(m.x, 0.7, m.z, `+${m.grow}`, gold ? 'gold' : 'grow');
    for (let i = 0; i < (gold ? 18 : 6); i++) fire.emit({ x: m.x, y: 0.15, z: m.z, vx: rr(-1.5, 1.5), vy: rr(0.5, 2.5), vz: rr(-1.5, 1.5), life: rr(0.3, 0.6), s0: 0.16, s1: 0.03, c0: gold ? [1, 0.85, 0.3, 1] : [1, 0.95, 0.8, 0.8], grav: -4 });
    sfx(gold ? 'crunch' : 'gulp', m.x);
  } else if (m.fx === 'die') {
    for (let i = 0; i < 30; i++) smoke.emit({ x: m.x + rr(-0.4, 0.4), y: 0.2, z: m.z + rr(-0.4, 0.4), vx: rr(-1.5, 1.5), vy: rr(0.2, 1.2), vz: rr(-1.5, 1.5), life: rr(0.8, 1.6), s0: 0.4, s1: 1.6, c0: [0.55, 0.5, 0.42, 0.5], drag: 2 });
    for (let i = 0; i < 20; i++) fire.emit({ x: m.x, y: 0.3, z: m.z, vx: rr(-3, 3), vy: rr(1, 4), vz: rr(-3, 3), life: rr(0.3, 0.7), s0: 0.2, s1: 0.04, c0: [1, 0.75, 0.4, 1], grav: -8 });
    sfx('die', m.x);
    const col = (id) => colorOf.get(id) || '#888';
    if (m.byName) feedLine(`<i style="background:${col(m.by)}"></i>${esc(m.byName)} 🐍 <i style="background:${col(m.player)}"></i>${esc(m.name)} (${m.len}마디)`);
    else feedLine(`💥 <i style="background:${col(m.player)}"></i>${esc(m.name)} 쾅! (${m.len}마디)`);
  } else if (m.fx === 'spit') {
    for (let i = 0; i < 10; i++) fire.emit({ x: m.x + Math.sin(m.h) * 0.4, y: 0.2, z: m.z + Math.cos(m.h) * 0.4, vx: Math.sin(m.h) * rr(2, 5) + rr(-0.6, 0.6), vy: rr(0, 1), vz: Math.cos(m.h) * rr(2, 5) + rr(-0.6, 0.6), life: rr(0.15, 0.35), s0: 0.18, s1: 0.04, c0: [0.5, 1, 0.35, 1], grav: -6 });
    sfx('spit', m.x);
    if (sn) sfx('hiss', m.x);
  } else if (m.fx === 'splat') {
    for (let i = 0; i < 14; i++) fire.emit({ x: m.x, y: 0.2, z: m.z, vx: rr(-2.5, 2.5), vy: rr(0.5, 3), vz: rr(-2.5, 2.5), life: rr(0.25, 0.5), s0: 0.14, s1: 0.03, c0: [0.45, 1, 0.3, 1], grav: -9 });
    sfx('splat', m.x);
  } else if (m.fx === 'stun') {
    if (sn) popAt(sn.headX || m.x, 0.9, sn.headZ || m.z, '마비!', 'stun');
    sfx('stun', m.x);
  } else if (m.fx === 'sprint') {
    if (sn) sfx('dash', sn.headX);
  } else if (m.fx === 'spawn') {
    for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.28; fire.emit({ x: m.x + Math.cos(a) * 0.8, y: 0.1, z: m.z + Math.sin(a) * 0.8, vy: rr(1, 2.5), life: 0.6, s0: 0.2, s1: 0.04, c0: [0.7, 1, 0.75, 1] }); }
    sfx('hiss', m.x);
  }
}

// ======================= 화면 UI =======================
function ui() {
  const g = game;
  const lobby = g.phase === 'lobby';
  $('lobby').classList.toggle('hidden', !lobby);
  $('hud').classList.toggle('hidden', lobby);
  feed.classList.toggle('hidden', lobby);
  const conn = g.players.filter((p) => p.connected);
  $('lobbyPlayers').innerHTML = conn.length
    ? conn.map((p) => `<span><i style="background:${colorOf.get(p.id) || '#888'}"></i>${esc(p.name)}</span>`).join('')
    : '<span>아직 아무도 없어요</span>';
  $('startBtn').disabled = !conn.length;
  const ranked = g.players.slice().sort((a, b) => a.place - b.place);
  $('board').innerHTML = ranked.map((p) => `<li style="${p.connected ? '' : 'opacity:.4'}"><i style="background:${colorOf.get(p.id || p.name) || '#888'}"></i><span>${esc(p.name)}</span><b>${p.score}</b></li>`).join('');
  if (g.phase === 'result') {
    $('result').classList.remove('hidden');
    $('result').innerHTML = `<h2>🏆 ${esc(ranked[0] ? ranked[0].name : '')}</h2><ol>${ranked.map((p) => `<li>${esc(p.name)} <b>${p.score}마디 · 최고 ${p.best || 0} · 잡은 뱀 ${p.kills || 0}</b></li>`).join('')}</ol><button class="start" id="again">▶ 한 판 더</button>`;
    $('again').onclick = () => net.send({ type: 'start' });
  } else $('result').classList.add('hidden');
}
$('startBtn').addEventListener('click', () => net.send({ type: 'start' }));
$('newGame').addEventListener('click', () => { if (!game || game.phase !== 'play' || confirm('대기실로 돌아갈까요?')) net.send({ type: 'newGame' }); });
let bannerT = null;
function banner(html, ms = 2200) {
  $('banner').innerHTML = html; $('banner').classList.remove('hidden');
  clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').classList.add('hidden'), ms);
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ======================= 후처리 =======================
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 0.9));
composer.addPass(new OutputPass());
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 60 : 38;
  camera.updateProjectionMatrix();
  pointScale.value = h * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}
addEventListener('resize', resize);
resize();

// ======================= 카메라 =======================
const camTarget = new THREE.Vector3(0, 0, 0.8), camPos = new THREE.Vector3(0, 24, 22);
const CAM_DIR = new THREE.Vector3(0, 1, 0.72).normalize();
function overviewDist() {
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  return Math.max(14 / Math.tan(hf), 11 / Math.tan(vf)) + 1;
}
function updateCamera(dt, t) {
  const g = game;
  const want = new THREE.Vector3(), look = new THREE.Vector3();
  if (!g || g.phase === 'lobby') {
    const a = Math.sin(t * 0.1) * 0.35;
    look.set(0, -1.4, 10);
    want.set(Math.sin(a) * 7, 4.2, 10 + Math.cos(a) * 7);
  } else {
    look.set(0, 0, 1.0);
    want.copy(look).addScaledVector(CAM_DIR, overviewDist());
  }
  if (window.__snake && window.__snake.cam) { want.fromArray(window.__snake.cam.pos); look.fromArray(window.__snake.cam.look); }
  const k = window.__snake && window.__snake.cam ? 1 : 1 - Math.exp(-dt * 2.5);
  camPos.lerp(want, k); camTarget.lerp(look, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

// ======================= 루프 =======================
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();
let lastPhase = null, lastCount = 0;

/** 대기실: 서버에 몸이 없으니 나란히 S자로 놓은 뱀 */
function lobbyPts(i, n, t) {
  const x0 = (i - (n - 1) / 2) * 2.1, pts = [];
  for (let k = 0; k < 10; k++) pts.push([x0 + Math.sin(k * 0.55 - t * 1.5 + i) * 0.35 * Math.min(1, k / 3), 11.6 - k * 0.3]);
  return pts;
}

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  const alpha = Math.min(1, (performance.now() - snapT) / 50);
  const lobby = !game || game.phase === 'lobby';

  for (const sn of snakes.values()) {
    const p = sn.p || {};
    let pts;
    if (lobby) pts = lobbyPts(sn.idx || 0, sn.n || 1, t);
    else if (p.alive === false || !sn.cur || sn.cur.length < 2) pts = [];
    else {
      pts = sn.cur.map((c, k) => { const q = sn.prev[k]; return q ? [q[0] + (c[0] - q[0]) * alpha, q[1] + (c[1] - q[1]) * alpha] : c; });
    }
    shapeSnake(sn, pts, t, !lobby);
    // 유령(다시 나온 직후), 마비, 빨리
    sn.mat.opacity = sn.headMat.opacity = sn.ghost ? 0.4 + Math.sin(t * 14) * 0.15 : 1;
    const stun = !lobby && p.stun;
    sn.mat.emissive.setRGB(stun ? 0.05 : 0, stun ? 0.35 + Math.sin(t * 20) * 0.15 : 0, stun ? 0.05 : 0);
    if (stun && Math.random() < dt * 20) fire.emit({ x: sn.headX + rr(-0.3, 0.3), y: 0.3, z: sn.headZ + rr(-0.3, 0.3), vy: rr(0.3, 1), life: 0.5, s0: 0.12, s1: 0.02, c0: [0.5, 1, 0.4, 1] });
    if (!lobby && p.sprint && pts.length > 2 && Math.random() < dt * 30) { const tl = pts[pts.length - 1]; smoke.emit({ x: tl[0], y: 0.1, z: tl[1], vx: rr(-0.5, 0.5), vy: rr(0.2, 0.6), vz: rr(-0.5, 0.5), life: 0.9, s0: 0.3, s1: 1, c0: [0.6, 0.55, 0.45, 0.35], drag: 2 }); }
  }
  // 포탄처럼 독도 속도대로 조금 앞으로
  const since = Math.min(0.1, (performance.now() - snapT) / 1000);
  for (const o of venoms.values()) {
    const x = o.sx + o.vx * since, z = o.sz + o.vz * since;
    o.x += (x - o.x) * 0.7; o.z += (z - o.z) * 0.7;
    o.m.position.set(o.x, 0.3, o.z);
    fire.emit({ x: o.x, y: 0.3, z: o.z, vx: rr(-0.3, 0.3), vy: rr(-0.5, 0.2), vz: rr(-0.3, 0.3), life: 0.25, s0: 0.2, s1: 0.03, c0: [0.5, 1, 0.35, 0.9], grav: -3 });
  }
  // 먹이
  for (const o of foods.values()) {
    const s = Math.min(1, (t - o.born) * 4);
    o.inner.scale.setScalar(s);
    if (o.type === 'beetle') {
      o.inner.rotation.y = Math.sin(t * 1.3 + o.g.position.x) * 1.2;
      (o.inner.userData.legs || []).forEach((l, i) => { l.rotation.y = Math.sin(t * 18 + i * 2) * 0.35; });
    } else if (o.type === 'morsel') o.inner.position.y = Math.sin(t * 3 + o.g.position.z) * 0.03;
  }
  // 분수 물결
  if (water) { water.material.roughness = 0.06 + Math.sin(t * 2) * 0.03; }
  motes(t);
  fire.update(dt); smoke.update(dt);
  sound.music(game && game.phase === 'play' ? 0.24 : 0.34);

  updateCamera(dt, t);

  const w = innerWidth, h = innerHeight;
  for (const sn of snakes.values()) {
    const vis = sn.head.visible;
    tmpV.set(sn.head.position.x, 0.75, sn.head.position.z).project(camera);
    sn.label.style.display = vis && tmpV.z < 1 ? '' : 'none';
    if (vis) { sn.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; sn.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  }
  for (const p of pops) { tmpV.copy(p.v).project(camera); p.el.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; p.el.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  if (game) {
    const sNow = net.serverNow();
    if (game.endsAt && game.phase === 'play') {
      const s = Math.max(0, Math.ceil((game.endsAt - sNow) / 1000));
      const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if ($('timer').textContent !== txt) { $('timer').textContent = txt; $('timer').classList.toggle('low', s <= 10); }
    }
    const cd = game.phase === 'countdown' ? Math.max(1, Math.ceil((game.countdownTo - sNow) / 1000)) : 0;
    $('count').classList.toggle('hidden', !cd);
    if (cd && $('count').textContent !== String(cd)) $('count').textContent = cd;
    if (cd && cd !== lastCount) sfx('tick');
    lastCount = cd;
    if (game.phase !== lastPhase) {
      if (game.phase === 'play' && lastPhase === 'countdown') sfx('go');
      if (game.phase === 'result' && lastPhase === 'play') sfx('end');
      lastPhase = game.phase;
    }
  }
  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__snake = { sound, scene, camera, renderer, snakes, get game() { return game; }, net, THREE };
