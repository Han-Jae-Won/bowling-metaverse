/*
 * 강철 포격전 게임 화면 (three.js)
 * 진행·위치는 서버(src/party/tank.js)가 50ms마다 보내고, 이 화면은 그 사이를 부드럽게 이어 그린다.
 * 그래픽: 해 질 녘 낮은 햇빛과 긴 그림자, 절차적으로 만든 탱크(궤도·바퀴·포탑·안테나),
 *        골함석 컨테이너, 콘크리트 방벽, 부서지는 나무 상자, 궤도 자국, 불꽃·연기 입자, 빛 번짐(bloom).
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

const W = window.TankWorld;
const R = W.RULES;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
const LOW = isMobile || params.get('q') === 'low';
const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185', '#e879f9', '#38bdf8', '#fbbf24', '#4ade80'];

let seed = 11;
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
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const HAZE = new THREE.Color(0xc98a5e);
scene.fog = new THREE.Fog(HAZE, 38, 120);
scene.background = HAZE.clone();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 300);
camera.position.set(0, 22, 22);

// 해 질 녘 해: 왼쪽 뒤 낮은 곳
const SUN_DIR = new THREE.Vector3(-0.78, 0.42, -0.46).normalize();
const sun = new THREE.DirectionalLight(0xffc58f, 3.4);
sun.position.copy(SUN_DIR).multiplyScalar(45);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 22, bottom: -22, near: 5, far: 110 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0x9fb8e0, 0x7a5434, 0.85));

// 하늘: 지평선은 주황, 위는 보랏빛 파랑, 해 주변은 밝게
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(200, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: SUN_DIR } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 sunDir;
        void main(){
          float h = clamp(vP.y, -0.1, 1.0);
          vec3 low = vec3(0.95, 0.55, 0.32), mid = vec3(0.55, 0.42, 0.55), top = vec3(0.16, 0.22, 0.42);
          vec3 c = mix(low, mid, smoothstep(0.0, 0.18, h));
          c = mix(c, top, smoothstep(0.18, 0.7, h));
          float s = max(dot(vP, sunDir), 0.0);
          c += vec3(1.0, 0.7, 0.4) * pow(s, 12.0) * 0.6 + vec3(1.0, 0.85, 0.6) * pow(s, 400.0) * 3.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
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

// ======================= 땅 =======================
const sandTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#b98a5c'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 60, 'rgba(120,80,45,A)', [30, 90], 0.25);
  blotches(g, w, h, 40, 'rgba(225,180,130,A)', [30, 90], 0.25);
  // 바람 무늬
  g.strokeStyle = 'rgba(90,60,35,.18)';
  for (let i = 0; i < 60; i++) { g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 6); g.stroke(); }
  speckle(g, w, h, 9000, ['#8a6340', '#d6aa78', '#a37850', '#e4c193'], [1, 2], 0.6);
}, { repeat: [14, 14] });
const ground = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshStandardMaterial({ map: sandTex, bumpMap: sandTex, bumpScale: 1.2, roughness: 0.97 })), false, true);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.02;
scene.add(ground);

// 경기장 바닥: 다져진 흙 위 콘크리트 판, 기름 얼룩
const ARENA_W = W.BOUNDS.maxX - W.BOUNDS.minX, ARENA_D = W.BOUNDS.maxZ - W.BOUNDS.minZ;
const padTex = canvasTex(1024, 683, (g, w, h) => {
  g.fillStyle = '#9b8a76'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 90, 'rgba(70,55,40,A)', [20, 80], 0.22);
  blotches(g, w, h, 60, 'rgba(200,180,150,A)', [20, 70], 0.2);
  speckle(g, w, h, 30000, ['#7d6d5c', '#b2a08b', '#6c5e50', '#c4b39c'], [1, 2], 0.5);
  // 판 이음매
  const cols = 9, rows = 6;
  g.strokeStyle = 'rgba(40,30,22,.55)'; g.lineWidth = 2.5;
  for (let i = 1; i < cols; i++) { g.beginPath(); g.moveTo(i * w / cols, 0); g.lineTo(i * w / cols, h); g.stroke(); }
  for (let i = 1; i < rows; i++) { g.beginPath(); g.moveTo(0, i * h / rows); g.lineTo(w, i * h / rows); g.stroke(); }
  // 금
  g.strokeStyle = 'rgba(40,30,22,.4)'; g.lineWidth = 1;
  for (let i = 0; i < 40; i++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 30; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  // 기름 얼룩
  blotches(g, w, h, 14, 'rgba(25,20,18,A)', [12, 40], 0.45);
  // 가장자리 모래
  const e = g.createLinearGradient(0, 0, 0, h);
  e.addColorStop(0, 'rgba(185,138,92,.55)'); e.addColorStop(0.06, 'rgba(185,138,92,0)'); e.addColorStop(0.94, 'rgba(185,138,92,0)'); e.addColorStop(1, 'rgba(185,138,92,.55)');
  g.fillStyle = e; g.fillRect(0, 0, w, h);
});
padTex.wrapS = padTex.wrapT = THREE.ClampToEdgeWrapping;
const padMesh = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(ARENA_W + 1, ARENA_D + 1), new THREE.MeshStandardMaterial({ map: padTex, bumpMap: padTex, bumpScale: 0.6, roughness: 0.92 })), false, true);
padMesh.rotation.x = -Math.PI / 2;
scene.add(padMesh);

// ======================= 경기장 둘레 =======================
const concreteTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#a49c90'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 30, 'rgba(80,70,60,A)', [10, 40], 0.25);
  speckle(g, w, h, 5000, ['#8c857a', '#bab2a5', '#6f695f'], [1, 2], 0.6);
  // 빗물 자국
  g.strokeStyle = 'rgba(70,60,50,.2)';
  for (let i = 0; i < 25; i++) { g.lineWidth = 1 + Math.random() * 3; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 6, Math.random() * h * 0.7); g.stroke(); }
});
function hazardTex(a = '#d23a2a', b = '#efe8dc') {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = b; g.fillRect(0, 0, w, h);
    g.fillStyle = a;
    for (let x = -h; x < w + h; x += 48) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 24, h); g.lineTo(x + 24 + h, 0); g.lineTo(x + h, 0); g.fill(); }
    speckle(g, w, h, 1500, ['rgba(60,50,40,.5)', 'rgba(255,255,255,.3)'], [1, 3]);
    blotches(g, w, h, 8, 'rgba(90,70,50,A)', [6, 20], 0.5);
  });
}
const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, bumpMap: concreteTex, bumpScale: 0.8, roughness: 0.9 });
{
  // 둘레 콘크리트 담장(낮게) + 위쪽 경고 띠
  const stripe = new THREE.MeshStandardMaterial({ map: hazardTex('#d9a320', '#2b2620'), roughness: 0.7 });
  const H = 0.9, T = 0.5;
  const sides = [
    [0, W.BOUNDS.minZ - T / 2, ARENA_W + T * 2, T], [0, W.BOUNDS.maxZ + T / 2, ARENA_W + T * 2, T],
    [W.BOUNDS.minX - T / 2, 0, T, ARENA_D], [W.BOUNDS.maxX + T / 2, 0, T, ARENA_D],
  ];
  for (const [x, z, w, d] of sides) {
    const m = shadowed(new THREE.Mesh(new RoundedBoxGeometry(w, H, d, 2, 0.06), concreteMat));
    m.position.set(x, H / 2, z); scene.add(m);
    const s = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.14, d + 0.02), stripe);
    s.material.map.repeat.set(Math.max(w, d) / 2, 1);
    s.position.set(x, H - 0.12, z); scene.add(s);
  }
}
// 바깥 철망 울타리
{
  const fenceTex = canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(70,72,74,.95)'; g.lineWidth = 2;
    for (let i = -w; i < w * 2; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); }
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x55585a, metalness: 0.7, roughness: 0.45 });
  const FX = W.BOUNDS.maxX + 3.5, FZ = W.BOUNDS.maxZ + 3.5, FH = 2.4;
  const lines = [[-FX, -FZ, FX, -FZ], [FX, -FZ, FX, FZ], [-FX, -FZ, -FX, FZ]];
  for (const [x1, z1, x2, z2] of lines) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const tex = fenceTex.clone(); tex.needsUpdate = true; tex.repeat.set(len / 0.6, FH / 0.6);
    const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 });
    const p = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(len, FH), m), true, false);
    p.position.set((x1 + x2) / 2, FH / 2, (z1 + z2) / 2);
    p.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    scene.add(p);
    for (let k = 0; k <= Math.round(len / 3); k++) {
      const t = k / Math.round(len / 3);
      const post = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, FH + 0.2, 8), postMat));
      post.position.set(x1 + (x2 - x1) * t, (FH + 0.2) / 2, z1 + (z2 - z1) * t);
      scene.add(post);
    }
  }
}
// 모서리 조명탑(해 질 녘이라 켜져 있음)
const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd48a, emissiveIntensity: 3.2 });
{
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4d50, metalness: 0.8, roughness: 0.4 });
  for (const [x, z] of [[-W.BOUNDS.maxX - 2, -W.BOUNDS.maxZ - 2], [W.BOUNDS.maxX + 2, -W.BOUNDS.maxZ - 2]]) {
    const g = new THREE.Group();
    g.add(shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 9, 10), metal)));
    g.children[0].position.y = 4.5;
    const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 0.25), metal)); head.position.set(0, 9, 0); g.add(head);
    for (let i = -1; i <= 1; i += 2) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), lampMat); l.position.set(i * 0.35, 9, 0.14); g.add(l); }
    g.position.set(x, 0, z);
    g.lookAt(0, 0, 0); g.rotation.x = 0; g.rotation.z = 0;
    scene.add(g);
    const pl = new THREE.PointLight(0xffd8a0, 30, 30, 1.6);
    pl.position.set(x * 0.92, 8.5, z * 0.92);
    scene.add(pl);
  }
}
// 먼 풍경: 모래 언덕, 급수탑, 격납고
{
  const duneMat = new THREE.MeshStandardMaterial({ map: sandTex, color: 0xd9a777, roughness: 1 });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + rnd() * 0.2;
    const d = 48 + rnd() * 30;
    const s = 10 + rnd() * 16;
    const geo = lumpy(new THREE.SphereGeometry(1, 24, 12), 0.08, 2.1, i);
    const m = new THREE.Mesh(geo, duneMat);
    m.scale.set(s * 1.6, s * (0.18 + rnd() * 0.12), s);
    m.position.set(Math.cos(a) * d, -0.5, Math.sin(a) * d * 0.9 - 6);
    m.receiveShadow = true;
    scene.add(m);
  }
  const rust = new THREE.MeshStandardMaterial({ color: 0x6b5446, metalness: 0.5, roughness: 0.7 });
  const tower = new THREE.Group();
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3.2, 20), rust); tank.position.y = 10; tower.add(tank);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.2, 20), rust); cap.position.y = 12.2; tower.add(cap);
  for (let i = 0; i < 4; i++) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 6), rust); const a = i * Math.PI / 2 + 0.78; leg.position.set(Math.cos(a) * 1.8, 4.3, Math.sin(a) * 1.8); tower.add(leg); }
  tower.position.set(-30, 0, -34);
  tower.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(tower);
  const hangar = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 18, 24, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x7d7468, metalness: 0.4, roughness: 0.6 }));
  hangar.rotation.z = Math.PI / 2; hangar.rotation.y = Math.PI / 2;
  hangar.position.set(28, 0, -36);
  scene.add(hangar);
}

// ======================= 장애물 =======================
function containerTex(color) {
  const c = new THREE.Color(color);
  const hex = (k) => `rgb(${(c.r * 255 * k) | 0},${(c.g * 255 * k) | 0},${(c.b * 255 * k) | 0})`;
  return canvasTex(512, 256, (g, w, h) => {
    // 골함석: 밝고 어두운 세로 줄
    for (let x = 0; x < w; x += 16) {
      const gr = g.createLinearGradient(x, 0, x + 16, 0);
      gr.addColorStop(0, hex(0.78)); gr.addColorStop(0.3, hex(1.08)); gr.addColorStop(0.6, hex(0.95)); gr.addColorStop(1, hex(0.72));
      g.fillStyle = gr; g.fillRect(x, 0, 16, h);
    }
    // 녹물, 먼지
    blotches(g, w, h, 25, 'rgba(110,55,25,A)', [10, 40], 0.35);
    g.strokeStyle = 'rgba(100,50,20,.35)';
    for (let i = 0; i < 30; i++) { g.lineWidth = 1 + Math.random() * 3; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 10); g.lineTo(x + (Math.random() - 0.5) * 4, 20 + Math.random() * h * 0.6); g.stroke(); }
    const dust = g.createLinearGradient(0, h, 0, h * 0.55);
    dust.addColorStop(0, 'rgba(190,150,105,.75)'); dust.addColorStop(1, 'rgba(190,150,105,0)');
    g.fillStyle = dust; g.fillRect(0, 0, w, h);
    // 위·아래 틀
    g.fillStyle = hex(0.55); g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
    // 일련번호
    g.fillStyle = 'rgba(240,235,225,.85)'; g.font = 'bold 22px monospace';
    g.fillText(`SRX ${String(100000 + ((Math.random() * 899999) | 0))}`, 30, 46);
    g.font = '14px monospace'; g.fillText('MAX GROSS 30480 KG', 30, 68);
    speckle(g, w, h, 3000, ['rgba(0,0,0,.25)', 'rgba(255,255,255,.12)'], [1, 2]);
  });
}
function crateTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const plank = (y, hh) => {
      g.fillStyle = `hsl(${28 + Math.random() * 8},${38 + Math.random() * 10}%,${36 + Math.random() * 10}%)`; g.fillRect(0, y, w, hh);
      g.strokeStyle = 'rgba(60,35,15,.35)';
      for (let i = 0; i < 12; i++) { g.lineWidth = 1; g.beginPath(); const yy = y + Math.random() * hh; g.moveTo(0, yy); for (let x = 0; x <= w; x += 32) g.lineTo(x, yy + (Math.random() - 0.5) * 3); g.stroke(); }
      g.fillStyle = 'rgba(30,18,8,.7)'; g.fillRect(0, y + hh - 3, w, 3);
    };
    for (let i = 0; i < 5; i++) plank(i * 51.2, 51.2);
    // 테두리와 X 버팀
    g.fillStyle = '#6b4424';
    g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26); g.fillRect(0, 0, 26, h); g.fillRect(w - 26, 0, 26, h);
    g.save(); g.translate(w / 2, h / 2); g.rotate(Math.PI / 4); g.fillRect(-170, -12, 340, 24); g.restore();
    g.strokeStyle = 'rgba(30,18,8,.6)'; g.lineWidth = 3; g.strokeRect(26, 26, w - 52, h - 52);
    for (const [x, y] of [[13, 13], [w - 13, 13], [13, h - 13], [w - 13, h - 13]]) { g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(20,12,6,.6)'; g.font = 'bold 26px sans-serif'; g.fillText('▲▲', 90, 150);
    blotches(g, w, h, 10, 'rgba(40,25,10,A)', [10, 40], 0.3);
  });
}
const crateMat = new THREE.MeshStandardMaterial({ map: crateTex(), roughness: 0.85 });
crateMat.bumpMap = crateMat.map; crateMat.bumpScale = 0.6;
const crateMeshes = [];
{
  for (const b of W.BLOCKS) {
    if (b.kind === 'container') {
      const long = b.w > b.d;
      const tex = containerTex(b.color);
      tex.repeat.set(1, 1);
      const side = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 2.5, metalness: 0.45, roughness: 0.55 });
      const endTex = containerTex(b.color);
      const end = new THREE.MeshStandardMaterial({ map: endTex, metalness: 0.45, roughness: 0.55 });
      const top = new THREE.MeshStandardMaterial({ color: new THREE.Color(b.color).multiplyScalar(0.7), metalness: 0.4, roughness: 0.7 });
      // BoxGeometry 면 순서: +x, -x, +y, -y, +z, -z
      const mats = long ? [end, end, top, top, side, side] : [side, side, top, top, end, end];
      const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mats));
      m.position.set(b.x, b.h / 2, b.z);
      scene.add(m);
      // 모서리 기둥(주물)
      const post = new THREE.MeshStandardMaterial({ color: new THREE.Color(b.color).multiplyScalar(0.5), metalness: 0.5, roughness: 0.6 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const p = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.14, b.h + 0.02, 0.14), post));
        p.position.set(b.x + sx * (b.w / 2 - 0.06), b.h / 2, b.z + sz * (b.d / 2 - 0.06));
        scene.add(p);
      }
    } else if (b.kind === 'bunker') {
      const m = shadowed(new THREE.Mesh(new RoundedBoxGeometry(b.w, b.h, b.d, 3, 0.18), concreteMat));
      m.position.set(b.x, b.h / 2, b.z); scene.add(m);
      // 위에 모래주머니
      const bagMat = new THREE.MeshStandardMaterial({ color: 0x9c8461, roughness: 1 });
      const bagGeo = new RoundedBoxGeometry(0.62, 0.22, 0.34, 3, 0.1);
      const bags = new THREE.InstancedMesh(bagGeo, bagMat, 24);
      const mm = new THREE.Matrix4(), q = new THREE.Quaternion();
      let k = 0;
      for (let side = 0; side < 4; side++) for (let i = 0; i < 4; i++) {
        const t = -0.95 + i * 0.63;
        const a = side * Math.PI / 2;
        const px = side % 2 === 0 ? t : (side === 1 ? 1 : -1) * 1.08, pz = side % 2 === 0 ? (side === 0 ? 1 : -1) * 1.08 : t;
        q.setFromEuler(new THREE.Euler(0, a + (rnd() - 0.5) * 0.15, 0));
        mm.compose(new THREE.Vector3(b.x + px, b.h + 0.11, b.z + pz), q, new THREE.Vector3(1, 1, 1));
        if (k < 24) bags.setMatrixAt(k++, mm);
      }
      bags.count = k;
      shadowed(bags);
      scene.add(bags);
    } else if (b.kind === 'barrier') {
      // 저지 방벽 단면을 밀어낸 모양
      const len = Math.max(b.w, b.d), thick = Math.min(b.w, b.d);
      const s = new THREE.Shape();
      const hw = thick / 2;
      s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, 0.12); s.lineTo(hw * 0.55, 0.32); s.lineTo(hw * 0.32, b.h); s.lineTo(-hw * 0.32, b.h); s.lineTo(-hw * 0.55, 0.32); s.lineTo(-hw, 0.12); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
      geo.translate(0, 0, -len / 2);
      const tex = hazardTex('#c0392b', '#d9d2c5');
      tex.repeat.set(0.35, 1.6);
      tex.rotation = Math.PI / 2;
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, bumpMap: concreteTex, bumpScale: 0.8 });
      const m = shadowed(new THREE.Mesh(geo, mat));
      m.position.set(b.x, 0, b.z);
      if (b.w > b.d) m.rotation.y = Math.PI / 2;
      scene.add(m);
    }
  }
  for (const b of W.CRATES) {
    const m = shadowed(new THREE.Mesh(new RoundedBoxGeometry(b.w, b.h, b.d, 2, 0.03), crateMat));
    m.position.set(b.x, b.h / 2, b.z);
    m.rotation.y = (rnd() - 0.5) * 0.08;
    scene.add(m);
    crateMeshes.push(m);
  }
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

// 바닥 자국(궤도 자국, 그을음): 순환 버퍼
function decalPool(max, tex, color, opacity, size) {
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(size[0], size[1]).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), max);
  im.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < max; i++) { m.makeScale(0, 0, 0); im.setMatrixAt(i, m); }
  scene.add(im);
  let k = 0;
  return (x, z, h, s = 1) => {
    q.setFromAxisAngle(up, h);
    m.compose(new THREE.Vector3(x, 0.012 + (k % 7) * 0.0005, z), q, new THREE.Vector3(s, 1, s));
    im.setMatrixAt(k++ % max, m);
    im.instanceMatrix.needsUpdate = true;
  };
}
const trackTex = canvasTex(32, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let y = 0; y < h; y += 8) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(2, y, w - 4, 5); }
}, { srgb: false });
const scorchTex = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 10, 0, 7); g.fill(); }
}, { srgb: false });
const addTrack = decalPool(LOW ? 600 : 1600, trackTex, 0x3a2a1c, 0.32, [0.3, 0.28]);
const addScorch = decalPool(40, scorchTex, 0x0d0a08, 0.75, [3, 3]);

// ======================= 탱크 모델 =======================
function camoTex(color) {
  const c = new THREE.Color(color), olive = new THREE.Color(0x56603a);
  // 사실감: 플레이어 색을 군용 올리브와 섞고 채도를 낮춘다(누구 건지는 색 띠·깃발·이름표로)
  const base = c.clone().lerp(olive, 0.42);
  const hsl = {}; base.getHSL(hsl); base.setHSL(hsl.h, hsl.s * 0.7, Math.min(0.42, hsl.l));
  const css = (col, k = 1) => `rgb(${(Math.min(1, col.r * k) * 255) | 0},${(Math.min(1, col.g * k) * 255) | 0},${(Math.min(1, col.b * k) * 255) | 0})`;
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = css(base); g.fillRect(0, 0, w, h);
    // 위장 무늬: 부드러운 덩어리 두 색
    for (const [k, n] of [[0.62, 9], [1.18, 7]]) {
      g.fillStyle = css(base, k);
      for (let i = 0; i < n; i++) {
        g.beginPath();
        const x = Math.random() * w, y = Math.random() * h;
        for (let a = 0; a < 6.3; a += 0.5) { const r = 18 + Math.random() * 22; g.lineTo(x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r); }
        g.closePath(); g.fill();
      }
    }
    // 긁힘, 먼지
    speckle(g, w, h, 900, ['rgba(40,35,30,.45)', 'rgba(200,180,150,.35)'], [1, 2]);
    blotches(g, w, h, 18, 'rgba(160,125,90,A)', [10, 35], 0.25);
  });
}
const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2c2c2a, metalness: 0.7, roughness: 0.45 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x1f1d1b, metalness: 0.35, roughness: 0.8 });
const linkTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#3a3734'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) { g.fillStyle = '#1b1a18'; g.fillRect(0, y, w, 4); g.fillStyle = '#56514a'; g.fillRect(6, y + 6, w - 12, 4); }
});
const wreckMat = new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 0.95, metalness: 0.2 });
const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe2a8, emissiveIntensity: 2.2 });

function buildTank(color) {
  const paint = new THREE.MeshStandardMaterial({ map: camoTex(color), metalness: 0.25, roughness: 0.72 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body); // 흔들림용

  // 차체: 옆모습을 밀어낸 모양(앞이 비스듬)
  const s = new THREE.Shape();
  [[-1.05, 0.24], [1.0, 0.24], [1.14, 0.38], [0.8, 0.58], [-0.95, 0.58], [-1.08, 0.44]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const hullGeo = new THREE.ExtrudeGeometry(s, { depth: 0.92, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  hullGeo.rotateY(-Math.PI / 2); hullGeo.translate(0.46, 0, 0);
  const hull = shadowed(new THREE.Mesh(hullGeo, paint)); body.add(hull);
  // 엔진 덮개 격자, 전조등, 연료통
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.02, 0.36), darkMetal); grille.position.set(0, 0.6, -0.72); body.add(grille);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 12).rotateX(Math.PI / 2), headlightMat); hl.position.set(sx * 0.33, 0.5, 0.98); body.add(hl);
    const can = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.24, 0.1, 2, 0.02), paint)); can.position.set(sx * 0.26, 0.42, -1.1); body.add(can);
  }
  // 궤도: 둥근 벨트 + 바퀴 + 흙받이
  const tracks = [], wheels = [];
  for (const sx of [-1, 1]) {
    const tex = linkTex.clone(); tex.needsUpdate = true; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 7);
    const belt = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.4, 2.3, 4, 0.17), new THREE.MeshStandardMaterial({ map: tex, metalness: 0.45, roughness: 0.7 })));
    belt.position.set(sx * 0.62, 0.21, 0);
    body.add(belt); tracks.push(tex);
    for (let i = 0; i < 5; i++) {
      const wg = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 18).rotateZ(Math.PI / 2), rubber);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.07, 10).rotateZ(Math.PI / 2), darkMetal);
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.03), darkMetal);
      wg.add(tire, hub, bolt);
      wg.position.set(sx * 0.76, 0.17, -0.78 + i * 0.39);
      body.add(wg); wheels.push(wg);
    }
    const fender = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.035, 2.34), paint)); fender.position.set(sx * 0.62, 0.43, 0); body.add(fender);
    const skirt = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 2.0), paint)); skirt.position.set(sx * 0.81, 0.34, 0.02); body.add(skirt);
  }

  // 포탑
  const turret = new THREE.Group(); turret.position.set(0, 0.58, -0.12); body.add(turret);
  const ts = new THREE.Shape();
  [[-0.44, -0.52], [0.44, -0.52], [0.52, -0.08], [0.38, 0.44], [0.14, 0.6], [-0.14, 0.6], [-0.38, 0.44], [-0.52, -0.08]].forEach(([x, y], i) => (i ? ts.lineTo(x, y) : ts.moveTo(x, y)));
  const tGeo = new THREE.ExtrudeGeometry(ts, { depth: 0.26, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
  tGeo.rotateX(Math.PI / 2); tGeo.translate(0, 0.3, 0);
  turret.add(shadowed(new THREE.Mesh(tGeo, paint)));
  const mantlet = shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.22, 0.2, 2, 0.05), paint)); mantlet.position.set(0, 0.16, 0.64); turret.add(mantlet);
  const gun = new THREE.Group(); gun.position.set(0, 0.16, 0.7); turret.add(gun);
  const barrel = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.062, 1.25, 14).rotateX(Math.PI / 2), paint)); barrel.position.z = 0.62; gun.add(barrel);
  const evac = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 14).rotateX(Math.PI / 2), paint)); evac.position.z = 0.75; gun.add(evac);
  const brake = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.17, 14).rotateX(Math.PI / 2), darkMetal)); brake.position.z = 1.28; gun.add(brake);
  const cupola = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.12, 16), paint)); cupola.position.set(0.2, 0.36, -0.12); turret.add(cupola);
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 16), darkMetal); hatch.position.set(0.2, 0.43, -0.12); turret.add(hatch);
  const basket = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.2), darkMetal)); basket.position.set(0, 0.16, -0.62); turret.add(basket);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const sd = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8).rotateX(Math.PI / 2 - 0.4), darkMetal);
    sd.position.set(sx * (0.43 + i * 0.02), 0.2 + i * 0.05, 0.3); turret.add(sd);
  }
  // 색 띠(누구 탱크인지 잘 보이게)
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.05, 0.02), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 })); band.position.set(0, 0.22, -0.58); turret.add(band);
  const antennaPivot = new THREE.Group(); antennaPivot.position.set(-0.3, 0.3, -0.4); turret.add(antennaPivot);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.012, 1.2, 5), darkMetal); antenna.position.y = 0.6; antennaPivot.add(antenna);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.3 })); flag.position.set(0, 1.14, -0.08); antennaPivot.add(flag);

  // 무적 방패(출격 직후)
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1.45, 32, 16), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color(color) }, t: { value: 0 }, a: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 color; uniform float t; uniform float a; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); float hex = 0.5 + 0.5 * sin(vP.y * 18.0 - t * 4.0); gl_FragColor = vec4(color * (f * 1.6 + hex * 0.08), (f + hex * 0.05) * a); }',
  }));
  shield.scale.y = 0.6; shield.position.y = 0.45; root.add(shield);

  root.traverse((o) => { if (o.isMesh && o !== shield) o.castShadow = true; });
  shield.castShadow = false;
  scene.add(root);
  const allMeshes = [];
  root.traverse((o) => { if (o.isMesh && o !== shield && o !== band && o.material !== headlightMat) allMeshes.push(o); });
  return { root, body, turret, gun, tracks, wheels, antennaPivot, shield, paint, allMeshes, x: 0, z: 0, h: 0, speed: 0, dist: 0, lastMark: 0, recoil: 0, wreck: 0, smokeT: 0, sway: 0 };
}

function setWreck(t, on) {
  if (t.isWreck === on) return;
  t.isWreck = on;
  for (const m of t.allMeshes) {
    if (on) { m.userData.mat = m.material; m.material = wreckMat; } else if (m.userData.mat) m.material = m.userData.mat;
  }
  if (!on) { t.turret.position.set(0, 0.58, -0.12); t.turret.rotation.set(0, 0, 0); t.turretV = null; }
}

// ======================= 포탄, 지뢰, 수리 키트 =======================
const shellMat = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 6 });
const shellGeo = new THREE.CapsuleGeometry(0.07, 0.22, 4, 8).rotateX(Math.PI / 2);
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
const tracerGeo = new THREE.CylinderGeometry(0.06, 0.01, 1.4, 8, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.75);
function buildShell() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(shellGeo, shellMat));
  g.add(new THREE.Mesh(tracerGeo, tracerMat));
  scene.add(g);
  return g;
}
const mineMetal = new THREE.MeshStandardMaterial({ color: 0x4b4a3c, metalness: 0.6, roughness: 0.5 });
function buildMine() {
  const g = new THREE.Group();
  const disc = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 20), mineMetal)); disc.position.y = 0.04; g.add(disc);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.05, 14), darkMetal); cap.position.y = 0.1; g.add(cap);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 0 })); led.position.set(0.18, 0.1, 0); g.add(led);
  scene.add(g);
  return { g, led };
}
const kitMat = new THREE.MeshStandardMaterial({ color: 0x3f5a2e, roughness: 0.6, metalness: 0.2 });
const kitCross = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9dff9d, emissiveIntensity: 1.6 });
const glowMat = new THREE.MeshBasicMaterial({ map: softTex, color: 0x6bff8a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
function buildKit() {
  const g = new THREE.Group();
  const inner = new THREE.Group(); g.add(inner);
  inner.add(shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.38, 0.4, 2, 0.05), kitMat)));
  for (const z of [0.205, -0.205]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.01), kitCross); a.position.z = z; inner.add(a);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.01), kitCross); b.position.z = z; inner.add(b);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 6, 12, Math.PI), darkMetal); handle.position.y = 0.19; inner.add(handle);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glowMat); glow.position.y = 0.03; g.add(glow);
  scene.add(g);
  return { g, inner };
}

// 부서진 상자 조각
const debris = [];
const plankGeo = new THREE.BoxGeometry(0.5, 0.05, 0.14);
function crateBurst(x, z) {
  for (let i = 0; i < 12; i++) {
    const m = shadowed(new THREE.Mesh(plankGeo, crateMat));
    m.position.set(x + rr(-0.4, 0.4), rr(0.2, 1), z + rr(-0.4, 0.4));
    m.rotation.set(rr(0, 6), rr(0, 6), rr(0, 6));
    m.scale.set(rr(0.5, 1.2), 1, 1);
    scene.add(m);
    debris.push({ m, v: new THREE.Vector3(rr(-4, 4), rr(3, 7), rr(-4, 4)), w: new THREE.Vector3(rr(-9, 9), rr(-9, 9), rr(-9, 9)), age: 0 });
  }
  for (let i = 0; i < 14; i++) smoke.emit({ x: x + rr(-0.5, 0.5), y: rr(0.2, 1), z: z + rr(-0.5, 0.5), vx: rr(-1.5, 1.5), vy: rr(0.3, 1.5), vz: rr(-1.5, 1.5), life: rr(0.8, 1.6), s0: 0.8, s1: 2.6, c0: [0.62, 0.48, 0.34, 0.55], drag: 2.5 });
  for (let i = 0; i < 10; i++) fire.emit({ x, y: 0.6, z, vx: rr(-5, 5), vy: rr(1, 5), vz: rr(-5, 5), life: rr(0.15, 0.35), s0: 0.12, s1: 0.04, c0: [1, 0.8, 0.4, 1], grav: -9, drag: 1 });
}

// ======================= 상태 반영 =======================
const tanks = new Map();   // player id -> tank
const shells = new Map();  // shell id -> { g, x, z, vx, vz, t }
const mines = new Map();
const kits = new Map();
const colorOf = new Map();
let game = null;
let snapT = 0;
function playerColor(id, idx) { if (!colorOf.has(id)) colorOf.set(id, COLORS[idx % COLORS.length]); return colorOf.get(id); }

function lobbySpot(i, n) { return { x: 3 + (i - (n - 1) / 2) * 2.7, z: 10.2, h: 0 }; }

function sync(g) {
  game = g;
  snapT = performance.now();
  const seen = new Set();
  const shown = g.players.filter((p) => p.connected || g.phase !== 'lobby');
  shown.forEach((p, i) => {
    const key = p.id || p.name;
    seen.add(key);
    const col = playerColor(key, g.players.indexOf(p));
    let t = tanks.get(key);
    if (!t) {
      t = buildTank(col);
      const ls = lobbySpot(i, shown.length);
      t.x = p.x ?? ls.x; t.z = p.z ?? ls.z; t.h = p.h ?? 0;
      tanks.set(key, t);
      t.label = document.createElement('div'); t.label.className = 'tag';
      $('labels').appendChild(t.label);
    }
    t.p = p;
    if (g.phase === 'lobby') { const ls = lobbySpot(i, shown.length); t.tx = ls.x; t.tz = ls.z; t.th = ls.h; }
    else { t.tx = p.x; t.tz = p.z; t.th = p.h; }
    const hp = p.hp ?? R.HP;
    const pips = g.phase === 'lobby' ? '' : `<span class="hp ${hp <= 1 ? 'low' : ''}">${Array.from({ length: R.HP }, (_, k) => `<u class="${k < hp ? '' : 'off'}"></u>`).join('')}</span>`;
    t.label.innerHTML = `<i style="background:${col}"></i>${esc(p.name)}${g.phase !== 'lobby' ? ` · ${p.score}` : ''}${pips}`;
    t.label.classList.toggle('dead', p.alive === false);
    const dead = g.phase !== 'lobby' && p.alive === false;
    if (dead && !t.isWreck) { setWreck(t, true); t.wreckT = clock.getElapsed(); t.turretV = new THREE.Vector3(rr(-1.5, 1.5), rr(6, 8), rr(-1.5, 1.5)); }
    if (!dead && t.isWreck) { setWreck(t, false); t.x = t.tx; t.z = t.tz; t.h = t.th; }
  });
  for (const [k, t] of tanks) if (!seen.has(k)) { scene.remove(t.root); t.label.remove(); tanks.delete(k); }

  // 포탄
  const ss = new Set();
  for (const s of g.shells || []) {
    ss.add(s.id);
    let o = shells.get(s.id);
    if (!o) { o = { g: buildShell(), x: s.x, z: s.z }; shells.set(s.id, o); }
    Object.assign(o, { sx: s.x, sz: s.z, vx: s.vx, vz: s.vz });
  }
  for (const [id, o] of shells) if (!ss.has(id)) { scene.remove(o.g); shells.delete(id); }
  // 지뢰
  const ms = new Set();
  for (const m of g.mines || []) {
    ms.add(m.id);
    let o = mines.get(m.id);
    if (!o) { o = buildMine(); o.g.position.set(m.x, 0, m.z); o.g.rotation.y = Math.random() * 6; mines.set(m.id, o); }
    o.armed = m.armed;
  }
  for (const [id, o] of mines) if (!ms.has(id)) { scene.remove(o.g); mines.delete(id); }
  // 수리 키트
  const ks = new Set();
  for (const k of g.kits || []) {
    ks.add(k.id);
    if (!kits.has(k.id)) { const o = buildKit(); o.g.position.set(k.x, 0, k.z); o.born = clock.getElapsed(); kits.set(k.id, o); }
  }
  for (const [id, o] of kits) if (!ks.has(id)) { scene.remove(o.g); kits.delete(id); }
  // 상자
  (g.crates || []).forEach((a, i) => {
    const m = crateMeshes[i];
    if (!m) return;
    if (a && !m.visible) { m.visible = true; m.scale.setScalar(0.01); m.userData.grow = true; }
    if (!a) m.visible = false;
  });
  ui();
}

// ======================= 네트워크 =======================
const net = new Net({
  role: 'viewer', game: 'tank',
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
const sound = createSound('tank', $('soundBtn'));
const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: x / 20 });
let shake = 0;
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

function explosion(x, z, big = true, dirt = false) {
  const n = big ? 34 : 10;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, sp = rr(0.5, big ? 4.5 : 2);
    fire.emit({ x: x + rr(-0.3, 0.3), y: rr(0.3, 1), z: z + rr(-0.3, 0.3), vx: Math.cos(a) * sp, vy: rr(1, big ? 5 : 2.5), vz: Math.sin(a) * sp, life: rr(0.35, big ? 0.9 : 0.45), s0: big ? rr(1.4, 2.4) : 0.9, s1: big ? 3.2 : 1.6, c0: [1, rr(0.55, 0.8), 0.25, 1], c1: [0.6, 0.12, 0.02, 0], drag: 3 });
  }
  for (let i = 0; i < (big ? 26 : 8); i++) fire.emit({ x, y: 0.6, z, vx: rr(-9, 9), vy: rr(2, 9), vz: rr(-9, 9), life: rr(0.4, 1.1), s0: 0.14, s1: 0.05, c0: [1, 0.85, 0.5, 1], grav: -12, drag: 0.8 });
  for (let i = 0; i < (big ? 30 : 8); i++) {
    const d = dirt ? [0.5, 0.38, 0.26, 0.85] : [0.18, 0.16, 0.15, 0.8];
    smoke.emit({ x: x + rr(-0.6, 0.6), y: rr(0.3, 1.4), z: z + rr(-0.6, 0.6), vx: rr(-1.2, 1.2), vy: rr(1, big ? 3.6 : 1.8), vz: rr(-1.2, 1.2), life: rr(1.6, big ? 3.6 : 1.8), s0: big ? 1.6 : 0.9, s1: big ? 5.5 : 2.6, c0: d, c1: [d[0] * 1.4, d[1] * 1.4, d[2] * 1.4, 0], drag: 1.6 });
  }
  if (dirt) for (let i = 0; i < 24; i++) smoke.emit({ x, y: 0.3, z, vx: rr(-3, 3), vy: rr(4, 9), vz: rr(-3, 3), life: rr(0.8, 1.4), s0: 0.35, s1: 0.6, c0: [0.45, 0.33, 0.22, 1], c1: [0.45, 0.33, 0.22, 0], grav: -14, drag: 0.5 });
  // 충격파 고리
  for (let i = 0; i < (big ? 24 : 0); i++) { const a = (i / 24) * 6.28; smoke.emit({ x: x + Math.cos(a) * 0.5, y: 0.15, z: z + Math.sin(a) * 0.5, vx: Math.cos(a) * 7, vy: 0.2, vz: Math.sin(a) * 7, life: 0.9, s0: 0.8, s1: 2.2, c0: [0.7, 0.58, 0.45, 0.55], drag: 3.5 }); }
  flash(x, 1.4, z, big ? 120 : 30, big ? 0.6 : 0.25);
  if (big) addScorch(x, z, Math.random() * 6, rr(0.9, 1.3));
  shake = Math.max(shake, big ? 0.55 : 0.12);
}

function onFx(m) {
  const t = m.player && tanks.get(m.player);
  if (m.fx === 'fire') {
    const dx = Math.sin(m.h), dz = Math.cos(m.h);
    for (let i = 0; i < 12; i++) fire.emit({ x: m.x + dx * rr(0, 0.6), y: 0.74, z: m.z + dz * rr(0, 0.6), vx: dx * rr(2, 8) + rr(-1, 1), vy: rr(-0.3, 0.8), vz: dz * rr(2, 8) + rr(-1, 1), life: rr(0.06, 0.14), s0: rr(0.7, 1.2), s1: 0.3, c0: [1, 0.85, 0.5, 1], c1: [1, 0.4, 0.1, 0], drag: 6 });
    for (let i = 0; i < 9; i++) smoke.emit({ x: m.x + dx * 0.3, y: 0.74, z: m.z + dz * 0.3, vx: dx * rr(1, 3) + rr(-0.6, 0.6), vy: rr(0.2, 0.9), vz: dz * rr(1, 3) + rr(-0.6, 0.6), life: rr(0.9, 1.6), s0: 0.5, s1: 1.8, c0: [0.75, 0.72, 0.68, 0.5], drag: 2.5 });
    // 포구 바람에 날리는 흙먼지
    for (let i = 0; i < 6; i++) smoke.emit({ x: m.x, y: 0.1, z: m.z, vx: rr(-2, 2), vy: 0.2, vz: rr(-2, 2), life: 0.8, s0: 0.5, s1: 1.4, c0: [0.68, 0.53, 0.38, 0.4], drag: 3 });
    flash(m.x, 0.9, m.z, 40, 0.12, 0xffb060);
    if (t) t.recoil = 1;
    shake = Math.max(shake, 0.08);
    sfx('fire', m.x);
  } else if (m.fx === 'bounce') {
    for (let i = 0; i < 14; i++) fire.emit({ x: m.x, y: 0.72, z: m.z, vx: rr(-5, 5), vy: rr(0, 5), vz: rr(-5, 5), life: rr(0.15, 0.35), s0: 0.12, s1: 0.04, c0: [1, 0.9, 0.6, 1], grav: -10 });
    flash(m.x, 0.8, m.z, 12, 0.1, 0xfff0c0);
    sfx('bounce', m.x);
  } else if (m.fx === 'pop') {
    for (let i = 0; i < 6; i++) smoke.emit({ x: m.x, y: 0.7, z: m.z, vx: rr(-1, 1), vy: rr(0, 1), vz: rr(-1, 1), life: 0.7, s0: 0.4, s1: 1.2, c0: [0.6, 0.58, 0.55, 0.5], drag: 2 });
    for (let i = 0; i < 6; i++) fire.emit({ x: m.x, y: 0.7, z: m.z, vx: rr(-3, 3), vy: rr(0, 3), vz: rr(-3, 3), life: 0.2, s0: 0.5, s1: 0.1, c0: [1, 0.7, 0.3, 1], drag: 4 });
    sfx('pop', m.x);
  } else if (m.fx === 'hit') {
    explosion(m.x, m.z, false);
    if (t) { t.hitT = clock.getElapsed(); popAt(t.x, 1.4, t.z, '-1', 'bad'); }
    sfx('hit', m.x);
  } else if (m.fx === 'kill') {
    explosion(m.x, m.z, true);
    sfx('boom', m.x);
    const col = (id) => colorOf.get(id) || '#888';
    if (m.byName) { feedLine(`<i style="background:${col(m.by)}"></i>${esc(m.byName)} 💥 <i style="background:${col(m.player)}"></i>${esc(m.name)}`); const kt = tanks.get(m.by); if (kt) popAt(kt.x, 1.6, kt.z, '+1 격파', 'kill'); }
    else feedLine(`💥 <i style="background:${col(m.player)}"></i>${esc(m.name)} 자폭`);
  } else if (m.fx === 'blast') {
    explosion(m.x, m.z, true, true);
    sfx('boom', m.x);
  } else if (m.fx === 'crate') {
    crateBurst(m.x, m.z);
    sfx('crate', m.x);
  } else if (m.fx === 'mine') {
    sfx('mine', m.x);
  } else if (m.fx === 'repair') {
    for (let i = 0; i < 24; i++) fire.emit({ x: m.x + rr(-0.6, 0.6), y: rr(0.1, 0.6), z: m.z + rr(-0.6, 0.6), vy: rr(1, 2.5), life: rr(0.6, 1.1), s0: 0.22, s1: 0.05, c0: [0.5, 1, 0.55, 1], drag: 1 });
    if (t) popAt(t.x, 1.4, t.z, '+1 🔧', 'heal');
    sfx('repair', m.x);
  } else if (m.fx === 'spawn') {
    for (let i = 0; i < 30; i++) { const a = (i / 30) * 6.28; fire.emit({ x: m.x + Math.cos(a) * 1.3, y: 0.1, z: m.z + Math.sin(a) * 1.3, vx: -Math.cos(a) * 1.2, vy: rr(1, 3), vz: -Math.sin(a) * 1.2, life: 0.7, s0: 0.3, s1: 0.05, c0: [0.6, 0.85, 1, 1], drag: 1 }); }
    sfx('spawn', m.x);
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
    $('result').innerHTML = `<h2>🏆 ${esc(ranked[0] ? ranked[0].name : '')}</h2><ol>${ranked.map((p) => `<li>${esc(p.name)} <b>${p.score}대 격파 · ${p.deaths || 0}번 격파당함</b></li>`).join('')}</ol><button class="start" id="again">▶ 한 판 더</button>`;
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
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 0.88);
composer.addPass(bloom);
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
const camTarget = new THREE.Vector3(0, 0, 0.8), camPos = new THREE.Vector3(0, 22, 22);
const CAM_DIR = new THREE.Vector3(0, 1, 0.82).normalize();
function overviewDist() {
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  return Math.max(20 / Math.tan(hf), 12.5 / Math.tan(vf)) + 2;
}
function updateCamera(dt, t) {
  const g = game;
  const want = new THREE.Vector3(), look = new THREE.Vector3();
  if (!g || g.phase === 'lobby') {
    const a = Math.sin(t * 0.1) * 0.45;
    look.set(3, -1.6, 9.8);
    want.set(3 + Math.sin(a) * 10, 4.6, 9.6 + Math.cos(a) * 10);
  } else {
    // 전체가 보이게 + 싸우는 쪽으로 살짝 기울기
    let cx = 0, cz = 0, n = 0;
    for (const tk of tanks.values()) if (!tk.isWreck) { cx += tk.x; cz += tk.z; n++; }
    if (n) { cx /= n; cz /= n; }
    look.set(cx * 0.12, 0, 1.2 + cz * 0.1);
    want.copy(look).addScaledVector(CAM_DIR, overviewDist());
  }
  if (window.__tank && window.__tank.cam) { want.fromArray(window.__tank.cam.pos); look.fromArray(window.__tank.cam.look); }
  const k = window.__tank && window.__tank.cam ? 1 : 1 - Math.exp(-dt * 2.5);
  camPos.lerp(want, k); camTarget.lerp(look, k);
  camera.position.copy(camPos);
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-dt * 7);
  }
  camera.lookAt(camTarget);
}

// ======================= 루프 =======================
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();
function angLerp(a, b, k) { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; }
let lastPhase = null, lastCount = 0;

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  const kPos = 1 - Math.exp(-dt * 16);
  let engineSum = 0;

  for (const tk of tanks.values()) {
    const p = tk.p || {};
    if (tk.tx != null && !tk.isWreck) {
      if (Math.hypot(tk.tx - tk.x, tk.tz - tk.z) > 3) { tk.x = tk.tx; tk.z = tk.tz; tk.h = tk.th; }
      const ox = tk.x, oz = tk.z;
      tk.x += (tk.tx - tk.x) * kPos; tk.z += (tk.tz - tk.z) * kPos;
      const oh = tk.h;
      tk.h = angLerp(tk.h, tk.th, 1 - Math.exp(-dt * 14));
      const step = Math.hypot(tk.x - ox, tk.z - oz);
      const sp = step / Math.max(dt, 1e-3);
      tk.speed += (sp - tk.speed) * Math.min(1, dt * 8);
      const turn = (tk.h - oh) / Math.max(dt, 1e-3);
      // 궤도·바퀴 굴리기(제자리 회전이면 양쪽 반대로)
      const fwd = ((tk.x - ox) * Math.sin(tk.h) + (tk.z - oz) * Math.cos(tk.h));
      const side = turn * dt * 0.6;
      tk.tracks[0].offset.y -= (fwd - side) * 0.6; tk.tracks[1].offset.y -= (fwd + side) * 0.6;
      tk.wheels.forEach((w, i) => { w.rotation.x += ((i < 5 ? fwd - side : fwd + side)) / 0.15; });
      // 차체가 가속하면 들리고 서면 끄덕
      const acc = (sp - (tk.lastSp || 0)) / Math.max(dt, 1e-3);
      tk.lastSp = sp;
      tk.pitch = (tk.pitch || 0) + ((-acc * 0.004) - (tk.pitch || 0)) * Math.min(1, dt * 6);
      tk.body.rotation.x = Math.max(-0.06, Math.min(0.06, tk.pitch)) + Math.sin(t * 40) * 0.003 * Math.min(1, tk.speed / 3);
      // 궤도 자국, 먼지
      tk.dist += step + Math.abs(side);
      if (tk.dist - tk.lastMark > 0.28 && game && game.phase !== 'lobby') {
        tk.lastMark = tk.dist;
        const cx = Math.cos(tk.h), sx = -Math.sin(tk.h);
        for (const s of [-1, 1]) addTrack(tk.x + cx * s * 0.62, tk.z + sx * s * 0.62, tk.h);
        if (tk.speed > 1.2) for (const s of [-1, 1]) smoke.emit({ x: tk.x + cx * s * 0.62 - Math.sin(tk.h) * 1.1, y: 0.15, z: tk.z + sx * s * 0.62 - Math.cos(tk.h) * 1.1, vx: rr(-0.4, 0.4) - Math.sin(tk.h) * 0.6, vy: rr(0.2, 0.7), vz: rr(-0.4, 0.4) - Math.cos(tk.h) * 0.6, life: rr(0.9, 1.6), s0: 0.5, s1: 1.8, c0: [0.72, 0.56, 0.4, 0.32], drag: 1.6 });
      }
      engineSum = Math.max(engineSum, Math.min(1, tk.speed / R.SPEED + Math.abs(turn) * 0.1));
    }
    tk.root.position.set(tk.x, 0, tk.z);
    tk.root.rotation.y = tk.h;
    // 포 반동
    tk.recoil *= Math.exp(-dt * 7);
    tk.gun.position.z = 0.7 - tk.recoil * 0.28;
    tk.body.rotation.x -= tk.recoil * 0.05;
    // 안테나 흔들림
    tk.sway += (((tk.speed || 0) * 0.08 + tk.recoil * 0.4) - tk.sway) * Math.min(1, dt * 3);
    tk.antennaPivot.rotation.x = -tk.sway + Math.sin(t * 9 + tk.x) * 0.04 * (tk.sway * 4 + 0.2);
    // 무적 방패
    const inv = !!p.inv && game && game.phase === 'play';
    tk.shield.visible = inv;
    if (inv) { tk.shield.material.uniforms.t.value = t; tk.shield.material.uniforms.a.value = 0.7 + Math.sin(t * 12) * 0.2; }
    // 맞으면 잠깐 하얗게
    const hitK = tk.hitT ? Math.max(0, 1 - (t - tk.hitT) * 5) : 0;
    tk.paint.emissive.setRGB(hitK, hitK * 0.8, hitK * 0.6);
    // 체력이 낮으면 연기
    const hp = p.hp ?? R.HP;
    if (!tk.isWreck && game && game.phase === 'play' && hp < R.HP && t - tk.smokeT > (hp <= 1 ? 0.06 : 0.18)) {
      tk.smokeT = t;
      const dark = hp <= 1;
      smoke.emit({ x: tk.x - Math.sin(tk.h) * 0.7, y: 0.7, z: tk.z - Math.cos(tk.h) * 0.7, vx: rr(-0.2, 0.2), vy: rr(1, 1.8), vz: rr(-0.2, 0.2), life: rr(1.2, 2), s0: 0.4, s1: dark ? 2.2 : 1.4, c0: dark ? [0.12, 0.11, 0.1, 0.7] : [0.55, 0.55, 0.55, 0.4], drag: 0.8 });
      if (dark && Math.random() < 0.4) fire.emit({ x: tk.x - Math.sin(tk.h) * 0.7, y: 0.7, z: tk.z - Math.cos(tk.h) * 0.7, vy: rr(0.5, 1.5), life: 0.3, s0: 0.5, s1: 0.2, c0: [1, 0.5, 0.15, 1], drag: 1 });
    }
    // 격파: 포탑이 날아가고 불탄다
    if (tk.isWreck) {
      if (tk.turretV) {
        tk.turretV.y -= 18 * dt;
        tk.turret.position.addScaledVector(tk.turretV, dt);
        tk.turret.rotation.x += dt * 4; tk.turret.rotation.z += dt * 2.5;
        if (tk.turret.position.y < 0.5) { tk.turret.position.y = 0.5; tk.turretV = null; }
      }
      if (Math.random() < dt * 30) {
        fire.emit({ x: tk.x + rr(-0.5, 0.5), y: 0.6, z: tk.z + rr(-0.5, 0.5), vy: rr(1, 2.5), life: rr(0.3, 0.6), s0: rr(0.6, 1.1), s1: 0.3, c0: [1, 0.55, 0.15, 1], c1: [0.6, 0.1, 0, 0], drag: 1 });
        smoke.emit({ x: tk.x + rr(-0.4, 0.4), y: 1, z: tk.z + rr(-0.4, 0.4), vx: 0.4, vy: rr(1.5, 2.5), life: rr(2, 3), s0: 0.8, s1: 3.2, c0: [0.08, 0.07, 0.07, 0.75], c1: [0.3, 0.28, 0.26, 0], drag: 0.6 });
      }
    }
  }
  sound[game && game.phase === 'play' && tanks.size ? 'engine' : 'engineOff'](engineSum);

  // 포탄: 마지막으로 받은 위치에서 속도대로 조금 더 나아간 곳
  const since = Math.min(0.1, (performance.now() - snapT) / 1000);
  for (const o of shells.values()) {
    const x = o.sx + o.vx * since, z = o.sz + o.vz * since;
    o.x += (x - o.x) * 0.7; o.z += (z - o.z) * 0.7;
    o.g.position.set(o.x, 0.74, o.z);
    o.g.rotation.y = Math.atan2(o.vx, o.vz);
    fire.emit({ x: o.x, y: 0.74, z: o.z, vx: rr(-0.3, 0.3), vy: rr(-0.2, 0.3), vz: rr(-0.3, 0.3), life: 0.16, s0: 0.35, s1: 0.05, c0: [1, 0.6, 0.2, 0.8], drag: 2 });
    if (Math.random() < 0.5) smoke.emit({ x: o.x, y: 0.74, z: o.z, vy: 0.3, life: 0.6, s0: 0.15, s1: 0.6, c0: [0.8, 0.78, 0.75, 0.25], drag: 1 });
  }
  // 지뢰 깜빡임
  for (const o of mines.values()) o.led.material.emissiveIntensity = o.armed ? (Math.sin(t * 10) > 0 ? 5 : 0.2) : 1.2;
  if (game && game.phase === 'play') for (const o of mines.values()) o.led.material.color.set(o.armed ? 0xff3020 : 0xffb020);
  // 수리 키트
  for (const o of kits.values()) {
    const s = Math.min(1, (t - o.born) * 3);
    o.inner.scale.setScalar(s);
    o.inner.position.y = 0.4 + Math.sin(t * 2.5 + o.g.position.x) * 0.08;
    o.inner.rotation.y = t * 1.3;
  }
  // 상자 다시 생기기, 조각
  for (const m of crateMeshes) if (m.userData.grow) { m.scale.setScalar(Math.min(1, m.scale.x + dt * 3)); if (m.scale.x >= 1) m.userData.grow = false; }
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.age += dt;
    if (d.m.position.y > 0.03 || d.v.y > 0) {
      d.v.y -= 16 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt;
      if (d.m.position.y < 0.03) { d.m.position.y = 0.03; d.v.multiplyScalar(0.35); d.v.y = -d.v.y * 0.5; d.w.multiplyScalar(0.4); if (Math.abs(d.v.y) < 0.5) { d.v.set(0, 0, 0); d.m.rotation.x = 0; d.m.rotation.z = 0; } }
    }
    if (d.age > 6) { d.m.position.y -= dt * 0.1; if (d.age > 7) { scene.remove(d.m); debris.splice(i, 1); } }
  }
  // 빛
  for (const f of flashes) { f.t += dt; f.l.intensity = f.t < f.dur ? f.peak * Math.pow(1 - f.t / f.dur, 2) : 0; }
  fire.update(dt); smoke.update(dt);

  updateCamera(dt, t);

  // 이름표, 떠오르는 글자
  const w = innerWidth, h = innerHeight;
  for (const tk of tanks.values()) {
    tmpV.set(tk.x, 1.9, tk.z).project(camera);
    const vis = tmpV.z < 1;
    tk.label.style.display = vis ? '' : 'none';
    if (vis) { tk.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; tk.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  }
  for (const p of pops) {
    tmpV.copy(p.v).project(camera);
    p.el.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; p.el.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`;
  }
  // 시간, 카운트다운, 소리 신호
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
      sound.music(game.phase === 'play' ? 0.2 : 0.32);
      lastPhase = game.phase;
    }
  }

  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__tank = { sound, scene, camera, renderer, tanks, shells, get game() { return game; }, net, THREE };
