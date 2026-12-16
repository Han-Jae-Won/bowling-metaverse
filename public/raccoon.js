/*
 * 너구리 야식 대작전 게임 화면 (three.js)
 * 진행·위치는 서버(src/party/raccoon.js)가 50ms마다 보내고, 이 화면은 그 사이를 부드럽게 이어 그린다.
 * 그래픽: 털은 셸(shell) 기법(겹겹이 부풀린 껍질에 노이즈로 털 가닥을 남김), 달빛 + 현관등 그림자,
 *        풀잎 수천 개(바람에 흔들림), 반딧불이, 빛 번짐(bloom)과 비네트.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const W = window.RaccoonWorld;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
const LOW = isMobile || params.get('q') === 'low';
const COLORS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8', '#34d399', '#fb7185', '#e879f9', '#38bdf8', '#fbbf24', '#4ade80'];

// 같은 값이 나오는 난수(마당 꾸밈이 화면마다 같게)
let seed = 7;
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
renderer.toneMappingExposure = 1.3;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0b1422, 0.026);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.12;

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
camera.position.set(0, 9, 17);

// 하늘(그라데이션 + 별)
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          float h = clamp(vP.y, -0.1, 1.0);
          vec3 low = vec3(0.075, 0.11, 0.17), mid = vec3(0.03, 0.05, 0.10), top = vec3(0.008, 0.012, 0.03);
          vec3 c = mix(low, mid, smoothstep(0.0, 0.25, h));
          c = mix(c, top, smoothstep(0.25, 0.9, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
  scene.add(sky);
  const n = 1400, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = rnd(), v = 0.08 + rnd() * 0.92, th = u * Math.PI * 2, r = 85;
    const y = v, s = Math.sqrt(1 - y * y);
    pos.set([Math.cos(th) * s * r, y * r, Math.sin(th) * s * r], i * 3);
    const b = 0.4 + rnd() * 0.6;
    col.set([b, b, b * (0.9 + rnd() * 0.2)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, opacity: 0.9, depthWrite: false })));
  // 달
  const mc = document.createElement('canvas'); mc.width = mc.height = 256;
  const mg = mc.getContext('2d');
  const grd = mg.createRadialGradient(128, 128, 20, 128, 128, 128);
  grd.addColorStop(0, 'rgba(255,250,235,1)'); grd.addColorStop(0.22, 'rgba(250,245,225,1)'); grd.addColorStop(0.26, 'rgba(200,215,255,.35)'); grd.addColorStop(1, 'rgba(120,150,255,0)');
  mg.fillStyle = grd; mg.fillRect(0, 0, 256, 256);
  mg.fillStyle = 'rgba(180,175,160,.35)';
  for (const [x, y, r] of [[110, 115, 9], [140, 135, 6], [125, 145, 4], [146, 110, 5]]) { mg.beginPath(); mg.arc(x, y, r, 0, 7); mg.fill(); }
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(mc), fog: false, depthWrite: false, color: 0xffffff }));
  moon.material.map.colorSpace = THREE.SRGBColorSpace;
  moon.position.set(-38, 42, -60);
  moon.scale.setScalar(26);
  scene.add(moon);
}

// 조명
scene.add(new THREE.HemisphereLight(0x6f8cc0, 0x2a2018, 1.0));
const moonLight = new THREE.DirectionalLight(0xa9c1ff, 1.9);
moonLight.position.set(-14, 22, -10);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(moonLight.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
moonLight.shadow.bias = -0.0004;
moonLight.shadow.normalBias = 0.02;
scene.add(moonLight);
const porch = new THREE.PointLight(0xffa552, 38, 22, 1.6);
porch.position.set(2.2, 2.6, W.HOUSE.porchZ - 0.6);
porch.castShadow = !LOW;
porch.shadow.mapSize.set(512, 512);
porch.shadow.bias = -0.002;
scene.add(porch);

// ======================= 텍스처 도우미 =======================
function canvasTex(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
function speckle(g, w, h, n, colors, size = [1, 3]) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    const s = size[0] + Math.random() * (size[1] - size[0]);
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}
/** 정점 노이즈로 울퉁불퉁하게 */
function lumpy(geo, amt, freq = 2.3, s = 0) {
  // 꼭짓점을 합쳐야 노멀이 부드럽게 계산된다(안 그러면 각진 면)
  geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * freq + s) * Math.cos(v.y * freq * 1.3 + s * 2) * Math.sin(v.z * freq * 0.9 + s * 3)
      + 0.5 * Math.sin(v.x * freq * 2.7 + v.z * 3.1 + s);
    v.multiplyScalar(1 + n * amt);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// ======================= 땅, 풀 =======================
const B = W.BOUNDS;
{
  const tex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#26361c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 90;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const c = ['rgba(52,70,32,.35)', 'rgba(30,42,20,.4)', 'rgba(70,62,40,.25)', 'rgba(40,58,28,.35)'][i % 4];
      gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(g, w, h, 26000, ['#2f4422', '#3c5229', '#1d2a14', '#4a5c2e', '#2a3a1c'], [1, 3]);
  }, { repeat: [7, 7] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // 집 앞 흙길
  const dirt = canvasTex(256, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(90,70,48,0)'); gr.addColorStop(0.2, 'rgba(90,70,48,.9)'); gr.addColorStop(0.8, 'rgba(90,70,48,.9)'); gr.addColorStop(1, 'rgba(90,70,48,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 5000, ['rgba(60,45,30,.6)', 'rgba(120,100,75,.5)'], [1, 4]);
  });
  const path = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 16), new THREE.MeshStandardMaterial({ map: dirt, transparent: true, roughness: 1, depthWrite: false }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(2.2, 0.01, -5);
  path.receiveShadow = true;
  scene.add(path);
}

const windUniform = { value: 0 };
{
  const blade = new THREE.PlaneGeometry(0.04, 0.32, 1, 4);
  blade.translate(0, 0.16, 0);
  const p = blade.attributes.position, cols = [];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.32;
    p.setX(i, p.getX(i) * (1 - y * 0.85));
    const c = new THREE.Color().setHSL(0.25, 0.45, 0.07 + y * 0.16);
    cols.push(c.r, c.g, c.b);
  }
  blade.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniform;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      float bend = pow(position.y / 0.32, 2.0);
      transformed.x += (sin(uTime * 1.6 + ip.x * 0.7 + ip.y * 0.4) * 0.06 + 0.03) * bend;
      transformed.z += cos(uTime * 1.3 + ip.y * 0.6) * 0.03 * bend;`);
  };
  const N = LOW ? 6000 : 16000;
  const grass = new THREE.InstancedMesh(blade, mat, N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3();
  let k = 0;
  while (k < N) {
    const x = -24 + rnd() * 48, z = -13 + rnd() * 30;
    if (Math.abs(x - 2.2) < 1.2 && z < 3) continue; // 흙길
    if (W.OBSTACLES.some((o) => Math.hypot(x - o.x, z - o.z) < o.r * 0.9)) continue;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
    const sc = 0.35 + rnd() * 0.4;
    s.set(1, sc, 1); t.set(x, 0, z);
    m.compose(t, q, s);
    grass.setMatrixAt(k++, m);
  }
  grass.receiveShadow = true;
  scene.add(grass);
}

// ======================= 집, 울타리 =======================
{
  const H = W.HOUSE;
  const siding = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5d6872'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      const gr = g.createLinearGradient(0, y, 0, y + 32);
      gr.addColorStop(0, '#76828c'); gr.addColorStop(0.85, '#5a646d'); gr.addColorStop(1, '#3c444b');
      g.fillStyle = gr; g.fillRect(0, y, w, 32);
    }
    speckle(g, w, h, 3000, ['rgba(0,0,0,.08)', 'rgba(255,255,255,.05)']);
  }, { repeat: [4, 2] });
  const wallMat = new THREE.MeshStandardMaterial({ map: siding, roughness: 0.8 });
  const house = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(H.w, 4.2, H.d), wallMat);
  body.position.y = 2.1; body.castShadow = body.receiveShadow = true;
  house.add(body);
  // 지붕(삼각 기둥)
  const shape = new THREE.Shape([new THREE.Vector2(-H.d / 2 - 0.6, 0), new THREE.Vector2(H.d / 2 + 0.6, 0), new THREE.Vector2(0, 2.6)]);
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: H.w + 1.2, bevelEnabled: false });
  roofGeo.translate(0, 0, -(H.w + 1.2) / 2);
  roofGeo.rotateY(Math.PI / 2);
  const shingles = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2b2522'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < w; x += 32) {
      g.fillStyle = `rgb(${40 + Math.random() * 18},${34 + Math.random() * 12},${30 + Math.random() * 10})`;
      g.fillRect(x + 1, y + 1, 30, 14);
    }
  }, { repeat: [3, 3] });
  const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ map: shingles, roughness: 0.9 }));
  roof.position.y = 4.2; roof.castShadow = true;
  house.add(roof);
  // 창문(따뜻한 불빛)
  const winTex = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#ffd08a'); gr.addColorStop(1, '#ff9a3c');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(80,40,10,.5)'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h); g.fillRect(w / 2 - 4, 0, 8, h); g.fillRect(0, h / 2 - 4, w, 8);
    g.fillStyle = 'rgba(120,60,20,.35)'; g.fillRect(14, 14, 40, 100);
  });
  const winMat = new THREE.MeshStandardMaterial({ map: winTex, emissive: 0xffa040, emissiveMap: winTex, emissiveIntensity: 1.6 });
  for (const x of [-5, -2.2, 5.5]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.4), winMat);
    win.position.set(x, 2.4, H.d / 2 + 0.01);
    house.add(win);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.15), new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.6 }));
    sill.position.set(x, 1.66, H.d / 2 + 0.07);
    house.add(sill);
  }
  // 문, 현관, 계단, 등
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.08), new THREE.MeshStandardMaterial({ color: 0x5b3a24, roughness: 0.55 }));
  door.position.set(2.2, 1.35, H.d / 2 + 0.04); house.add(door);
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x6b5442, roughness: 0.75 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4, 0.25, 1.6), deckMat);
  deck.position.set(2.2, 0.125, H.d / 2 + 0.8); deck.castShadow = deck.receiveShadow = true; house.add(deck);
  const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.5), deckMat);
  step.position.set(2.2, 0.06, H.d / 2 + 1.85); step.receiveShadow = true; house.add(step);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 8), new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffb050, emissiveIntensity: 6 }));
  lamp.position.set(3.1, 2.65, H.d / 2 + 0.12); house.add(lamp);
  house.position.set(H.x, 0, H.z);
  scene.add(house);

  // 울타리
  const plank = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#6e5a46'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(40,28,18,${Math.random() * 0.3})`; g.beginPath(); const x = Math.random() * w; g.moveTo(x, 0); g.bezierCurveTo(x + 4, h / 3, x - 4, h * 0.6, x, h); g.stroke(); }
  });
  const pm = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.85 });
  const pg = new THREE.BoxGeometry(0.16, 1.25, 0.05);
  const posts = [];
  const line = (x0, z0, x1, z1) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.24); for (let i = 0; i <= n; i++) posts.push([x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, Math.atan2(x1 - x0, z1 - z0)]); };
  const fx = B.maxX + 0.6, fz = B.maxZ + 0.6;
  line(-fx, -13.2, -fx, fz); line(fx, -13.2, fx, fz); line(-fx, fz, -1.2, fz); line(1.2, fz, fx, fz);
  const fence = new THREE.InstancedMesh(pg, pm, posts.length);
  const m = new THREE.Matrix4();
  posts.forEach(([x, z, a], i) => {
    m.compose(new THREE.Vector3(x, 0.6 + (rnd() - 0.5) * 0.04, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a + Math.PI / 2 + (rnd() - 0.5) * 0.05), new THREE.Vector3(1, 1, 1));
    fence.setMatrixAt(i, m);
  });
  fence.castShadow = fence.receiveShadow = true;
  scene.add(fence);
  // 먼 숲 실루엣
  const far = new THREE.Group();
  const fm = new THREE.MeshStandardMaterial({ color: 0x0c1510, roughness: 1 });
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2, r = 34 + rnd() * 10;
    const h = 7 + rnd() * 8;
    const c = new THREE.Mesh(new THREE.ConeGeometry(2 + rnd() * 1.5, h, 7), fm);
    c.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    far.add(c);
  }
  scene.add(far);
}

// ======================= 나무, 바위, 덤불, 쓰레기통 =======================
const barkTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#3b2c22'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${15 + Math.random() * 30},${10 + Math.random() * 20},8,.7)`; g.lineWidth = 1 + Math.random() * 3; g.beginPath(); const x = Math.random() * w; g.moveTo(x, 0); for (let y = 0; y < h; y += 20) g.lineTo(x + (Math.random() - 0.5) * 8, y); g.stroke(); }
}, { repeat: [2, 2] });
const rockTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#6b6862'; g.fillRect(0, 0, w, h); speckle(g, w, h, 6000, ['#4d4a45', '#7f7b74', '#5a5751', '#3e4a33'], [1, 4]); }, { repeat: [2, 2] });
const leafMat = new THREE.MeshStandardMaterial({ color: 0x142812, roughness: 0.95 });
const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x1a3016, roughness: 0.95 });
// 나뭇잎: 덩어리 표면에 작은 잎 그림 수천 장(실루엣이 자연스럽게)
const leafCards = [];
const leafTex = canvasTex(128, 128, (g, w, h) => {
  for (let i = 0; i < 7; i++) {
    g.save();
    g.translate(20 + Math.random() * 88, 20 + Math.random() * 88);
    g.rotate(Math.random() * 6.28);
    g.fillStyle = `hsl(${95 + Math.random() * 25},${35 + Math.random() * 20}%,${14 + Math.random() * 14}%)`;
    g.beginPath(); g.ellipse(0, 0, 9 + Math.random() * 5, 20 + Math.random() * 8, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.moveTo(0, -20); g.lineTo(0, 20); g.stroke();
    g.restore();
  }
});
function addLeaves(center, r, n, list = leafCards) {
  for (let i = 0; i < n; i++) {
    const d = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
    if (d.y < -0.6) continue;
    list.push({ p: center.clone().addScaledVector(d, r * (0.92 + rnd() * 0.18)), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)), s: 0.5 + rnd() * 0.5 });
  }
}
const cans = [];
const canopies = [];
for (const o of W.OBSTACLES) {
  if (o.kind === 'tree') {
    const g = new THREE.Group();
    // 나무마다 잎 재질을 따로 둬서 카메라와 너구리 사이를 가리면 반투명하게
    const lm = [leafMat.clone(), leafMat2.clone()], cards = [];
    let cy = 0;
    const trunk = new THREE.Mesh(lumpy(new THREE.CylinderGeometry(0.28 * o.s, 0.45 * o.s, 4 * o.s, 12, 6), 0.06, 3), new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.95 }));
    trunk.position.y = 2 * o.s; trunk.castShadow = trunk.receiveShadow = true; g.add(trunk);
    for (let i = 0; i < 6; i++) {
      const r = (1.3 + rnd() * 0.8) * o.s;
      const leaf = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(r, 3), 0.16, 2.4, rnd() * 10), lm[i % 2]);
      leaf.position.set((rnd() - 0.5) * 2.2 * o.s, (4 + rnd() * 1.8) * o.s, (rnd() - 0.5) * 2.2 * o.s);
      leaf.castShadow = true; leaf.receiveShadow = true;
      g.add(leaf);
      g.updateMatrixWorld();
      addLeaves(leaf.position.clone(), r * 1.02, LOW ? 120 : 420, cards);
      cy += leaf.position.y / 6;
    }
    const cm = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.75, 0.75), cm, cards.length);
    const mm = new THREE.Matrix4();
    cards.forEach((l, i) => { mm.compose(l.p, l.q, new THREE.Vector3(l.s, l.s, l.s)); im.setMatrixAt(i, mm); });
    im.receiveShadow = true;
    g.add(im);
    g.position.set(o.x, 0, o.z);
    scene.add(g);
    canopies.push({ c: new THREE.Vector3(o.x, cy, o.z), r: 3.2 * o.s, mats: [...lm, cm], fade: 1 });
  } else if (o.kind === 'rock') {
    const geo = lumpy(new THREE.IcosahedronGeometry(o.r * 1.05, 4), 0.14, 2.6, rnd() * 10);
    geo.scale(1, 0.62, 1);
    const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: rockTex, color: 0x8a8680, roughness: 0.9 }));
    rock.position.set(o.x, o.r * 0.25, o.z);
    rock.rotation.y = rnd() * 6;
    rock.castShadow = rock.receiveShadow = true;
    scene.add(rock);
  } else if (o.kind === 'bush') {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const r = o.r * (0.55 + rnd() * 0.35);
      const b = new THREE.Mesh(lumpy(new THREE.IcosahedronGeometry(r, 3), 0.18, 3, rnd() * 10), i % 2 ? leafMat : leafMat2);
      b.position.set((rnd() - 0.5) * o.r, r * 0.75, (rnd() - 0.5) * o.r);
      b.castShadow = b.receiveShadow = true;
      g.add(b);
      addLeaves(b.position.clone().add(new THREE.Vector3(o.x, 0, o.z)), r * 1.02, LOW ? 40 : 110);
    }
    g.position.set(o.x, 0, o.z);
    scene.add(g);
  } else if (o.kind === 'can') {
    cans[o.id] = buildCan(o);
  }
}

{
  const leafMatCard = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.75, 0.75), leafMatCard, leafCards.length);
  const m = new THREE.Matrix4();
  leafCards.forEach((l, i) => { m.compose(l.p, l.q, new THREE.Vector3(l.s, l.s, l.s)); im.setMatrixAt(i, m); });
  im.receiveShadow = true;
  scene.add(im);
}

function buildCan(o) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x8b949c, metalness: 0.85, roughness: 0.38, envMapIntensity: 2.2 });
  const prof = [];
  for (let i = 0; i <= 24; i++) { const y = (i / 24) * 0.82; prof.push(new THREE.Vector2(0.33 + 0.03 * (y / 0.82) + (i % 6 === 0 ? 0.012 : 0), y)); }
  const can = new THREE.Group();
  const bodyM = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), metal);
  bodyM.material.side = THREE.DoubleSide;
  bodyM.castShadow = bodyM.receiveShadow = true;
  can.add(bodyM);
  const lid = new THREE.Group();
  const lidM = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.4, 0.06, 28), metal);
  lidM.castShadow = true;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI), metal);
  handle.position.y = 0.03;
  lid.add(lidM, handle);
  lid.position.y = 0.85;
  const holder = new THREE.Group();
  holder.add(can, lid);
  holder.position.set(o.x, 0, o.z);
  scene.add(holder);
  // 쓰러졌을 때 쏟아진 쓰레기
  const junk = new THREE.Group();
  const jm = [0xd6c7a1, 0x8a6b4a, 0x4c6b8a, 0xb94a3a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  for (let i = 0; i < 7; i++) {
    const j = new THREE.Mesh(new THREE.BoxGeometry(0.12 + rnd() * 0.1, 0.03, 0.1 + rnd() * 0.1), jm[i % 4]);
    j.position.set(0.5 + rnd() * 0.6, 0.02, (rnd() - 0.5) * 0.6);
    j.rotation.y = rnd() * 6;
    junk.add(j);
  }
  junk.visible = false;
  holder.add(junk);
  return { holder, can, lid, junk, t: 0, o };
}

// 반딧불이
const fireflies = (() => {
  const n = LOW ? 40 : 90, pos = new Float32Array(n * 3), base = [];
  for (let i = 0; i < n; i++) { base.push([-18 + rnd() * 36, 0.4 + rnd() * 2, -12 + rnd() * 26, rnd() * 10]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const tex = canvasTex(64, 64, (c, w) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,200,1)'); gr.addColorStop(0.3, 'rgba(220,255,120,.6)'); gr.addColorStop(1, 'rgba(180,255,80,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, w); });
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size: 0.32, color: 0xd9ff8a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(pts);
  return { pts, base, pos, update(t) {
    base.forEach(([x, y, z, s], i) => pos.set([x + Math.sin(t * 0.3 + s) * 1.5, y + Math.sin(t * 0.7 + s * 2) * 0.4, z + Math.cos(t * 0.25 + s) * 1.5], i * 3));
    g.attributes.position.needsUpdate = true;
    pts.material.opacity = 0.6 + 0.4 * Math.sin(t * 2);
  } };
})();

// ======================= 털(셸) 재질 =======================
const furNoise = (() => {
  const s = 256, d = new Uint8Array(s * s * 4);
  for (let i = 0; i < s * s; i++) { const v = Math.pow(Math.random(), 0.8) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, s, s);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
const SHELLS = LOW ? 7 : 14;
/** 셸 i번(0=속살, 1..SHELLS) 재질 목록 */
function furMaterials(map, { len = 0.03, density = [40, 20], vertexColors = false, rough = 0.95, comb = [0, -0.6, -1] } = {}) {
  const list = [];
  for (let i = 0; i <= SHELLS; i++) {
    const shell = i / SHELLS;
    const mat = new THREE.MeshStandardMaterial({ map, vertexColors, roughness: rough, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uShell = { value: shell };
      sh.uniforms.uLen = { value: len };
      sh.uniforms.uNoise = { value: furNoise };
      sh.uniforms.uDensity = { value: new THREE.Vector2(...density) };
      sh.uniforms.uComb = { value: new THREE.Vector3(...comb) };
      sh.vertexShader = 'uniform float uShell; uniform float uLen; uniform vec3 uComb;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        // 털을 바깥으로 세우되 끝은 빗질 방향(뒤·아래)으로 눕힌다
        transformed += normal * uShell * uLen * 0.75 + uComb * uShell * uShell * uLen * 0.9;`);
      sh.fragmentShader = 'uniform float uShell; uniform sampler2D uNoise; uniform vec2 uDensity;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float fn = texture2D(uNoise, vMapUv * uDensity).r;
        if (uShell > 0.0 && fn < uShell * 0.85 + 0.1) discard;
        diffuseColor.rgb *= mix(0.6, 1.12, uShell);`);
    };
    mat.customProgramCacheKey = () => `fur${shell.toFixed(3)}${len}${density.join(',')}${vertexColors}${comb.join(',')}`;
    list.push(mat);
  }
  return list;
}
/** 같은 geometry를 셸 수만큼 겹쳐 그룹으로 */
function furMesh(geo, mats, { cast = true } = {}) {
  const g = new THREE.Group();
  mats.forEach((m, i) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = cast && i === 0;
    mesh.receiveShadow = i === 0;
    mesh.renderOrder = i;
    g.add(mesh);
  });
  return g;
}

// ======================= 너구리 =======================
// 몸 털 색(위는 어둡고 배는 밝은 회갈색)
const raccoonBodyTex = canvasTex(512, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#2c2824'); gr.addColorStop(0.2, '#4d463f'); gr.addColorStop(0.45, '#6c645a'); gr.addColorStop(0.75, '#8a8276'); gr.addColorStop(1, '#a29a8c');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // 은빛 털끝과 검은 털이 섞인 얼룩
  speckle(g, w, h, 16000, ['rgba(15,13,11,.45)', 'rgba(220,214,200,.35)', 'rgba(110,92,70,.35)'], [1, 3]);
});
// 머리: 검은 눈 마스크, 흰 눈썹·주둥이 (구 UV: u=0.25가 정면, v=1이 정수리)
const raccoonHeadTex = canvasTex(512, 256, (g, w, h) => {
  g.fillStyle = '#7c746a'; g.fillRect(0, 0, w, h);
  const U = (u) => u * w, V = (v) => (1 - v) * h;
  g.filter = 'blur(6px)';
  g.fillStyle = '#d8d2c6';                       // 흰 눈썹 띠
  g.beginPath(); g.ellipse(U(0.25), V(0.66), U(0.14), h * 0.07, 0, 0, 7); g.fill();
  g.fillStyle = '#d4cec2';                       // 흰 주둥이
  g.beginPath(); g.ellipse(U(0.25), V(0.36), U(0.09), h * 0.11, 0, 0, 7); g.fill();
  g.fillStyle = '#141210';                       // 검은 마스크(양쪽 눈 + 콧등 연결)
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(U(0.25 + s * 0.065), V(0.53), U(0.06), h * 0.085, s * 0.35, 0, 7); g.fill(); }
  g.fillRect(U(0.235), V(0.56), U(0.03), h * 0.07);
  g.fillStyle = '#2e2a26';                       // 콧등 줄
  g.fillRect(U(0.243), V(0.62), U(0.014), h * 0.25);
  g.filter = 'none';
  speckle(g, w, h, 5000, ['rgba(20,18,16,.25)', 'rgba(230,225,215,.2)'], [1, 2]);
});
const tailTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); speckle(g, w, h, 600, ['rgba(0,0,0,.15)', 'rgba(255,255,255,.2)']); });

const MAT = {
  body: furMaterials(raccoonBodyTex, { len: 0.03, density: [130, 64] }),
  head: furMaterials(raccoonHeadTex, { len: 0.016, density: [110, 55], comb: [0, -0.2, -1] }),
  tail: furMaterials(tailTex, { len: 0.04, density: [40, 40], vertexColors: true, comb: [0, -0.3, -0.6] }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1b1816, roughness: 0.8 }),
  nose: new THREE.MeshPhysicalMaterial({ color: 0x0b0a0a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.2 }),
  eye: new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.08, clearcoat: 1, emissive: 0x2a3a18, emissiveIntensity: 0.6 }),
  earIn: new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 }),
  earRim: new THREE.MeshStandardMaterial({ color: 0xa8a296, roughness: 0.95 }),
};

function ellipsoid(rx, ry, rz, segs = 40) {
  const g = new THREE.SphereGeometry(1, segs, Math.round(segs * 0.6));
  g.scale(rx, ry, rz);
  return g;
}

function buildRaccoon(color) {
  const root = new THREE.Group();     // 위치·방향
  const body = new THREE.Group();     // 몸 흔들림
  root.add(body);
  // 몸통: 가슴 + 엉덩이(엉덩이가 더 높은 너구리 체형)
  const torso = ellipsoid(1, 1, 1, 48);
  {
    const p = torso.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const back = (1 - z) / 2;                 // 0=앞(가슴), 1=뒤(엉덩이)
      const w = 0.105 + 0.045 * back, hgt = 0.11 + 0.04 * back;
      x *= w; y *= hgt; z *= 0.29;
      y += 0.25 + 0.045 * back + (y > 0 ? 0.015 * Math.sin(back * Math.PI) : 0); // 굽은 등
      p.setXYZ(i, x, y, z - 0.01);
    }
    torso.computeVertexNormals();
  }
  body.add(furMesh(torso, MAT.body));
  // 머리
  const head = new THREE.Group();
  head.position.set(0, 0.33, 0.3);
  const skull = ellipsoid(0.095, 0.082, 0.088);
  head.add(furMesh(skull, MAT.head));
  const snoutGeo = ellipsoid(0.042, 0.034, 0.085, 24); snoutGeo.translate(0, -0.03, 0.09);
  { const p = snoutGeo.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); const k = 1 - Math.max(0, z - 0.09) * 5; p.setX(i, p.getX(i) * k); p.setY(i, p.getY(i) * (0.85 + 0.15 * k)); } snoutGeo.computeVertexNormals(); }
  const snout = furMesh(snoutGeo, MAT.head.map((m) => m)); // 주둥이도 같은 털(흰 부분)
  head.add(snout);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 8), MAT.nose);
  nose.scale.set(1.2, 0.85, 1); nose.position.set(0, -0.022, 0.172); head.add(nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 12, 8), MAT.eye);
    eye.position.set(s * 0.043, 0.008, 0.083); head.add(eye);
    // 귀: 흰 테두리 + 어두운 안쪽
    const ear = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.075, 14), MAT.earRim); rim.scale.z = 0.45;
    const inn = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.058, 14), MAT.earIn); inn.scale.z = 0.4; inn.position.set(0, -0.005, 0.007);
    ear.add(rim, inn);
    ear.position.set(s * 0.068, 0.085, -0.015); ear.rotation.set(-0.15, 0, -s * 0.35);
    head.add(ear);
  }
  body.add(head);
  // 다리(검은 발)
  const legs = [];
  // 다리: 위는 굵고(털) 아래로 가늘게
  const legGeo = new THREE.CylinderGeometry(0.036, 0.022, 0.17, 10, 1); legGeo.translate(0, -0.085, 0);
  const pawGeo = ellipsoid(0.032, 0.018, 0.045, 12);
  for (const [x, z, front] of [[-0.07, 0.16, 1], [0.07, 0.16, 1], [-0.085, -0.17, 0], [0.085, -0.17, 0]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.2, z);
    const leg = new THREE.Mesh(legGeo, MAT.dark); leg.castShadow = true;
    const paw = new THREE.Mesh(pawGeo, MAT.dark); paw.position.set(0, -0.18, 0.015); paw.castShadow = true;
    pivot.add(leg, paw);
    body.add(pivot);
    legs.push({ pivot, front, side: x < 0 ? -1 : 1 });
  }
  // 꼬리: 굵은 마디 8개(검정/회색 줄무늬), 마디마다 흔들림
  const tail = new THREE.Group();
  tail.position.set(0, 0.36, -0.28);
  let parent = tail;
  const tailSegs = [];
  for (let i = 0; i < 8; i++) {
    const r = 0.062 - i * 0.004;
    const geo = ellipsoid(r, r, 0.055, 20);
    const c = new THREE.Color(i % 2 ? 0x1d1a17 : 0x8d857a);
    if (i === 7) c.set(0x141210);
    const colors = []; for (let k = 0; k < geo.attributes.position.count; k++) colors.push(c.r, c.g, c.b);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const seg = new THREE.Group();
    seg.position.z = i ? -0.062 : 0;
    seg.add(furMesh(geo, MAT.tail));
    parent.add(seg);
    parent = seg;
    tailSegs.push(seg);
  }
  tail.rotation.x = 0.55;
  body.add(tail);
  // 플레이어 색: 발밑 빛 고리
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.45, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.015;
  root.add(ring);
  // 기절 별
  const stars = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.04), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
    st.position.set(Math.cos(i * 2.1) * 0.16, 0, Math.sin(i * 2.1) * 0.16);
    stars.add(st);
  }
  stars.position.set(0, 0.6, 0.2); stars.visible = false;
  root.add(stars);
  scene.add(root);
  return { root, body, head, legs, tail, tailSegs, ring, stars, phase: Math.random() * 6, x: 0, z: 0, h: 0, eatT: -9, roll: 0 };
}

function animateRaccoon(r, speed, dt, t, stun, dash) {
  const k = Math.min(1, speed / W.RULES.SPEED);
  r.phase += dt * (5 + speed * 2.6);
  const s = Math.sin(r.phase);
  for (const L of r.legs) {
    const off = (L.front ? 0 : Math.PI) + (L.side > 0 ? Math.PI * 0.5 : 0);
    L.pivot.rotation.x = Math.sin(r.phase + off) * 0.75 * k;
  }
  r.body.position.y = Math.abs(s) * 0.025 * k + Math.sin(t * 2.1 + r.phase * 0.1) * 0.004;
  r.body.rotation.x = Math.sin(r.phase * 2) * 0.03 * k;
  // 꼬리: 걸을 때 좌우, 서 있으면 천천히
  r.tailSegs.forEach((seg, i) => {
    seg.rotation.y = Math.sin(t * (2 + k * 5) - i * 0.6) * (0.08 + 0.06 * k);
    seg.rotation.x = -0.05 * i * (1 - k * 0.5);
  });
  // 머리: 두리번 + 먹을 때 숙이기
  const eat = Math.max(0, 1 - (t - r.eatT) / 0.35);
  r.head.rotation.x = eat * 0.6 + (1 - k) * Math.sin(t * 0.7 + r.phase) * 0.08;
  r.head.rotation.y = (1 - k) * Math.sin(t * 0.45 + r.phase * 0.3) * 0.35;
  // 대시: 몸 늘이기, 기절: 옆으로 눕기
  const stretch = dash ? 1.12 : 1;
  r.body.scale.z += (stretch - r.body.scale.z) * Math.min(1, dt * 12);
  r.roll += ((stun ? 1.35 : 0) - r.roll) * Math.min(1, dt * 8);
  r.body.rotation.z = r.roll;
  r.stars.visible = stun;
  if (stun) r.stars.rotation.y = t * 5;
  r.ring.material.opacity = 0.35 + 0.2 * Math.sin(t * 3);
}

// ======================= 개 =======================
const dogTex = canvasTex(256, 128, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#5a3b22'); gr.addColorStop(0.5, '#8a5a32'); gr.addColorStop(1, '#d1b48e');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 3000, ['rgba(40,25,12,.3)', 'rgba(230,200,160,.2)'], [1, 2]);
});
const dogMat = furMaterials(dogTex, { len: 0.012, density: [90, 45] });
const dogDark = new THREE.MeshStandardMaterial({ color: 0x3a2617, roughness: 0.85 });
function buildDog() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const torso = ellipsoid(0.2, 0.2, 0.42); torso.translate(0, 0.58, 0);
  body.add(furMesh(torso, dogMat));
  const head = new THREE.Group(); head.position.set(0, 0.85, 0.45);
  head.add(furMesh(ellipsoid(0.15, 0.14, 0.16), dogMat));
  const muz = ellipsoid(0.08, 0.075, 0.13, 20); muz.translate(0, -0.04, 0.15);
  head.add(furMesh(muz, dogMat));
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), MAT.nose); nose.position.set(0, -0.01, 0.28); head.add(nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), MAT.eye); eye.position.set(s * 0.065, 0.04, 0.12); head.add(eye);
    const ear = new THREE.Mesh(ellipsoid(0.05, 0.11, 0.025, 12), dogDark);
    ear.position.set(s * 0.13, -0.02, -0.02); ear.rotation.z = s * 0.35; ear.castShadow = true; head.add(ear);
  }
  body.add(head);
  const legs = [];
  const lg = new THREE.CapsuleGeometry(0.05, 0.36, 4, 10); lg.translate(0, -0.22, 0);
  for (const [x, z, front] of [[-0.12, 0.3, 1], [0.12, 0.3, 1], [-0.12, -0.3, 0], [0.12, -0.3, 0]]) {
    const p = new THREE.Group(); p.position.set(x, 0.5, z);
    const m = new THREE.Mesh(lg, dogDark); m.castShadow = true; p.add(m); body.add(p);
    legs.push({ pivot: p, front, side: x < 0 ? -1 : 1 });
  }
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.3, 4, 8), dogDark);
  tail.geometry.translate(0, 0.17, 0);
  tail.position.set(0, 0.68, -0.4); tail.rotation.x = -0.7; tail.castShadow = true; body.add(tail);
  scene.add(root);
  return { root, body, head, legs, tail, phase: 0, x: 0, z: -8, h: 0 };
}
const dog = buildDog();

// ======================= 먹이 =======================
const foodGeo = {
  apple: (() => { const g = new THREE.SphereGeometry(0.11, 24, 16); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y * 0.9 - (Math.abs(p.getX(i)) + Math.abs(p.getZ(i)) < 0.02 ? 0.02 * Math.sign(y) : 0)); } g.computeVertexNormals(); return g; })(),
  egg: (() => { const g = new THREE.SphereGeometry(0.1, 24, 16); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = y > 0 ? 1.35 : 1.0; p.setY(i, y * k); } g.computeVertexNormals(); return g; })(),
};
const foodMat = {
  apple: new THREE.MeshPhysicalMaterial({ color: 0xb3121c, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.3, emissive: 0x300000 }),
  stem: new THREE.MeshStandardMaterial({ color: 0x4a3018 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x3f7a22, side: THREE.DoubleSide }),
  corn: new THREE.MeshStandardMaterial({ map: canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#c99a12'; g.fillRect(0, 0, w, h); for (let y = 2; y < h; y += 7) for (let x = (y % 14) ? 3 : 0; x < w; x += 7) { g.fillStyle = `hsl(${46 + Math.random() * 6},90%,${50 + Math.random() * 12}%)`; g.beginPath(); g.ellipse(x, y, 3, 3.2, 0, 0, 7); g.fill(); } }), roughness: 0.5, emissive: 0x2a1c00 }),
  husk: new THREE.MeshStandardMaterial({ color: 0x8fae4a, side: THREE.DoubleSide, roughness: 0.8 }),
  fish: new THREE.MeshPhysicalMaterial({ color: 0x9fb4c4, metalness: 0.6, roughness: 0.28, clearcoat: 1, emissive: 0x0a141c, envMapIntensity: 2 }),
  egg: new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 1, roughness: 0.18, emissive: 0x6b4a00, emissiveIntensity: 1.2, envMapIntensity: 3 }),
};
const glowTex = canvasTex(64, 64, (g, w) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,230,160,.8)'); gr.addColorStop(1, 'rgba(255,200,100,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
function buildFood(type) {
  const g = new THREE.Group(), inner = new THREE.Group();
  g.add(inner);
  if (type === 'apple') {
    const a = new THREE.Mesh(foodGeo.apple, foodMat.apple); a.castShadow = true; inner.add(a);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.06), foodMat.stem); st.position.y = 0.11; st.rotation.z = 0.2; inner.add(st);
    const lf = new THREE.Mesh(new THREE.CircleGeometry(0.035, 8), foodMat.leaf); lf.scale.x = 0.5; lf.position.set(0.03, 0.12, 0); lf.rotation.set(0.3, 0, -0.9); inner.add(lf);
  } else if (type === 'corn') {
    const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 6, 16), foodMat.corn); c.rotation.z = Math.PI / 2; c.castShadow = true; inner.add(c);
    for (let i = 0; i < 3; i++) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 8, 1, true, 0, 2), foodMat.husk); h.rotation.set(0, i * 2.1, -Math.PI / 2); h.position.x = -0.1; inner.add(h); }
  } else if (type === 'fish') {
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(Math.sin(t * Math.PI) * 0.06 * (1 - t * 0.35), t * 0.3 - 0.15)); }
    const f = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), foodMat.fish); f.scale.z = 0.45; f.rotation.z = Math.PI / 2; f.castShadow = true; inner.add(f);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.08, 3), foodMat.fish); tail.scale.z = 0.25; tail.rotation.z = Math.PI / 2; tail.position.x = -0.19; inner.add(tail);
  } else {
    const e = new THREE.Mesh(foodGeo.egg, foodMat.egg); e.castShadow = true; inner.add(e);
  }
  inner.position.y = 0.16;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, opacity: type === 'egg' ? 0.8 : 0.5 }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02;
  glow.scale.setScalar(type === 'egg' ? 1.0 : 0.7);
  g.add(glow);
  scene.add(g);
  return { g, inner, born: performance.now() / 1000 };
}

// ======================= 상태 반영 =======================
const racc = new Map();   // player id -> raccoon
const foods = new Map();  // food id -> mesh
const colorOf = new Map();
let game = null;
let myRoom = '';

function playerColor(id, idx) { if (!colorOf.has(id)) colorOf.set(id, COLORS[idx % COLORS.length]); return colorOf.get(id); }

function sync(g) {
  game = g;
  // 너구리
  const seen = new Set();
  g.players.forEach((p, i) => {
    if (!p.connected && g.phase === 'lobby') return;
    seen.add(p.id || p.name);
    const key = p.id || p.name;
    let r = racc.get(key);
    const col = playerColor(key, i);
    if (!r) {
      r = buildRaccoon(col);
      r.x = p.x ?? (i - (g.players.length - 1) / 2) * 2.2; r.z = p.z ?? 10.5; r.h = p.h ?? Math.PI;
      racc.set(key, r);
      r.label = document.createElement('div'); r.label.className = 'tag';
      $('labels').appendChild(r.label);
    }
    r.p = p;
    if (g.phase === 'lobby') { r.tx = (i - (g.players.length - 1) / 2) * 1.6; r.tz = 9.5; r.th = Math.PI * 0 + 0.0; }
    else { r.tx = p.x; r.tz = p.z; r.th = p.h; }
    r.label.innerHTML = `<i style="background:${col}"></i>${esc(p.name)}${g.phase !== 'lobby' ? ` · ${p.score}` : ''}`;
    r.root.visible = p.connected || g.phase !== 'lobby';
  });
  for (const [k, r] of racc) if (!seen.has(k)) { scene.remove(r.root); r.label.remove(); racc.delete(k); }
  // 먹이
  const fs = new Set();
  for (const f of g.foods || []) {
    fs.add(f.id);
    if (!foods.has(f.id)) { const m = buildFood(f.t); m.g.position.set(f.x, 0, f.z); m.type = f.t; foods.set(f.id, m); }
  }
  for (const [id, m] of foods) if (!fs.has(id)) { scene.remove(m.g); foods.delete(id); }
  // 쓰레기통
  (g.cans || []).forEach((k, i) => { if (cans[i]) cans[i].knocked = !!k; });
  if (g.dog) { dog.tx = g.dog.x; dog.tz = g.dog.z; dog.th = g.dog.h; dog.mode = g.dog.mode; dog.v = g.dog.v; }
  ui();
}

// ======================= 네트워크 =======================
const net = new Net({
  role: 'viewer', game: 'raccoon',
  room: (params.get('room') || '').toUpperCase(),
  onStatus: () => {},
  onMessage: (m) => {
    if (m.type === 'welcome') {
      myRoom = m.room;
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
const pops = [];
function popAt(x, y, z, html, cls = '') {
  const el = document.createElement('div');
  el.className = `pop ${cls}`; el.innerHTML = html;
  $('labels').appendChild(el);
  pops.push({ el, v: new THREE.Vector3(x, y, z) });
  setTimeout(() => { el.remove(); pops.splice(pops.findIndex((p) => p.el === el), 1); }, 1100);
}
let audio = null;
function sfx(kind) {
  if (!audio) return;
  const t = audio.currentTime;
  const o = audio.createOscillator(), g = audio.createGain();
  o.connect(g); g.connect(audio.destination);
  if (kind === 'eat') { o.type = 'triangle'; o.frequency.setValueAtTime(660, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.08); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.start(t); o.stop(t + 0.2); }
  else if (kind === 'bark') { o.type = 'sawtooth'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.12); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); o.start(t); o.stop(t + 0.16);
    const o2 = audio.createOscillator(); o2.type = 'sawtooth'; o2.connect(g); o2.frequency.setValueAtTime(300, t + 0.2); o2.frequency.exponentialRampToValueAtTime(130, t + 0.32); o2.start(t + 0.2); o2.stop(t + 0.34); g.gain.setValueAtTime(0.18, t + 0.2); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); }
  else if (kind === 'spill') { o.type = 'square'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.3); g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.start(t); o.stop(t + 0.36); }
  else if (kind === 'hurt') { o.type = 'sine'; o.frequency.setValueAtTime(500, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.4); g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); o.start(t); o.stop(t + 0.46); }
}
$('soundBtn').addEventListener('click', () => {
  if (!audio) { audio = new (window.AudioContext || window.webkitAudioContext)(); $('soundBtn').textContent = '🔊'; }
  else if (audio.state === 'running') { audio.suspend(); $('soundBtn').textContent = '🔇'; }
  else { audio.resume(); $('soundBtn').textContent = '🔊'; }
});

function onFx(m) {
  const r = m.player && racc.get(m.player);
  if (m.fx === 'eat') {
    if (r) r.eatT = clock.getElapsed();
    popAt(m.x, 0.9, m.z, `+${m.pts}`, m.pts >= 3 ? 'big' : '');
    sfx('eat');
  } else if (m.fx === 'bark') {
    const el = document.createElement('div'); el.className = 'bark'; el.textContent = '멍! 멍!';
    $('labels').appendChild(el);
    pops.push({ el, v: new THREE.Vector3(dog.x, 1.4, dog.z), follow: dog });
    setTimeout(() => { el.remove(); pops.splice(pops.findIndex((p) => p.el === el), 1); }, 1000);
    sfx('bark');
  } else if (m.fx === 'caught') {
    if (r) popAt(r.x, 1.0, r.z, m.lost ? `-${m.lost}` : '앗!', 'bad');
    banner(`🐕 ${esc(m.name)} 잡혔다!${m.lost ? ` -${m.lost}점` : ''}`, 1800);
    sfx('hurt');
  } else if (m.fx === 'spill') { sfx('spill'); }
}

// ======================= 화면 UI =======================
function ui() {
  const g = game;
  const lobby = g.phase === 'lobby';
  $('lobby').classList.toggle('hidden', !lobby);
  $('hud').classList.toggle('hidden', lobby);
  const conn = g.players.filter((p) => p.connected);
  $('lobbyPlayers').innerHTML = conn.length
    ? conn.map((p) => `<span><i style="background:${colorOf.get(p.id) || '#888'}"></i>${esc(p.name)}</span>`).join('')
    : '<span>아직 아무도 없어요</span>';
  $('startBtn').disabled = !conn.length;
  const ranked = g.players.slice().sort((a, b) => a.place - b.place);
  $('board').innerHTML = ranked.map((p) => `<li style="${p.connected ? '' : 'opacity:.4'}"><i style="background:${colorOf.get(p.id || p.name) || '#888'}"></i><span>${esc(p.name)}</span><b>${p.score}</b></li>`).join('');
  if (g.phase === 'result') {
    $('result').classList.remove('hidden');
    $('result').innerHTML = `<h2>🏆 ${esc(ranked[0] ? ranked[0].name : '')}</h2><ol>${ranked.map((p) => `<li>${esc(p.name)} <b>${p.score}점</b></li>`).join('')}</ol><button class="start" id="again">▶ 한 판 더</button>`;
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
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 58 : 40;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ======================= 카메라 =======================
const camTarget = new THREE.Vector3(0, 0, 3), camPos = new THREE.Vector3(0, 9, 17);
function updateCamera(dt, t) {
  const g = game;
  const live = [...racc.values()].filter((r) => r.root.visible);
  const want = new THREE.Vector3(), look = new THREE.Vector3();
  if (!g || g.phase === 'lobby' || !live.length) {
    // 대기실: 너구리들 쪽으로 천천히 도는 장면
    const a = Math.sin(t * 0.12) * 0.5;
    look.set(0, 0.4, 8.5);
    want.set(Math.sin(a) * 5.5, 2.2, 8.5 + Math.cos(a) * 5.5);
  } else {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const r of live) { minX = Math.min(minX, r.x); maxX = Math.max(maxX, r.x); minZ = Math.min(minZ, r.z); maxZ = Math.max(maxZ, r.z); }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const spread = Math.max(maxX - minX, (maxZ - minZ) * 1.4);
    const dist = live.length === 1 ? 5.2 : Math.max(7.5, spread * 1.05 + 5.5);
    look.set(cx, 0.35, cz - 0.6);
    want.set(cx, 0.6 + dist * 0.62, cz + dist * 0.78);
  }
  if (window.__raccoon && window.__raccoon.cam) { want.fromArray(window.__raccoon.cam.pos); look.fromArray(window.__raccoon.cam.look); }
  const k = window.__raccoon && window.__raccoon.cam ? 1 : 1 - Math.exp(-dt * 3.5);
  camPos.lerp(want, k); camTarget.lerp(look, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  fadeCanopies(live, dt);
  // 그림자 범위를 화면 쪽으로
  moonLight.target.position.copy(camTarget);
  moonLight.position.copy(camTarget).add(new THREE.Vector3(-14, 22, -10));
  moonLight.target.updateMatrixWorld();
}
scene.add(moonLight.target);

// 카메라→너구리 시선을 나무 잎이 가리면 반투명하게
const segA = new THREE.Vector3(), segB = new THREE.Vector3(), segP = new THREE.Vector3();
function fadeCanopies(live, dt) {
  for (const cp of canopies) {
    let block = false;
    for (const r of live) {
      segB.set(r.x, 0.4, r.z);
      segA.subVectors(segB, camera.position);
      const len = segA.length(); segA.divideScalar(len);
      const tt = Math.max(0, Math.min(len, segP.subVectors(cp.c, camera.position).dot(segA)));
      if (segP.copy(camera.position).addScaledVector(segA, tt).distanceTo(cp.c) < cp.r) { block = true; break; }
    }
    const goal = block ? 0.12 : 1;
    cp.fade += (goal - cp.fade) * Math.min(1, dt * 6);
    const tr = cp.fade < 0.99;
    for (const m of cp.mats) {
      if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
      m.opacity = cp.fade;
      if (m.alphaTest) m.alphaTest = tr ? 0.01 : 0.45;
    }
  }
}

// ======================= 루프 =======================
const clock = new THREE.Timer();
const tmpV = new THREE.Vector3();
function angLerp(a, b, k) { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; }

function loop() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.getElapsed();
  windUniform.value = t;
  fireflies.update(t);

  // 너구리: 서버 위치로 부드럽게
  const kPos = 1 - Math.exp(-dt * 14);
  for (const r of racc.values()) {
    const p = r.p || {};
    if (r.tx != null) {
      if (Math.hypot(r.tx - r.x, r.tz - r.z) > 3) { r.x = r.tx; r.z = r.tz; }
      const ox = r.x, oz = r.z;
      r.x += (r.tx - r.x) * kPos; r.z += (r.tz - r.z) * kPos;
      const sp = Math.hypot(r.x - ox, r.z - oz) / Math.max(dt, 1e-3);
      r.speed = (r.speed || 0) + (sp - (r.speed || 0)) * Math.min(1, dt * 10);
      if (r.th != null) r.h = angLerp(r.h, r.th, 1 - Math.exp(-dt * 10));
    }
    r.root.position.set(r.x, 0, r.z);
    r.root.rotation.y = r.h;
    animateRaccoon(r, r.speed || 0, dt, t, !!p.stun, !!p.dash);
  }
  // 개
  {
    const ox = dog.x, oz = dog.z;
    if (dog.tx != null) { dog.x += (dog.tx - dog.x) * kPos; dog.z += (dog.tz - dog.z) * kPos; dog.h = angLerp(dog.h, dog.th, 1 - Math.exp(-dt * 8)); }
    const sp = Math.hypot(dog.x - ox, dog.z - oz) / Math.max(dt, 1e-3);
    dog.speed = (dog.speed || 0) + (sp - (dog.speed || 0)) * Math.min(1, dt * 8);
    dog.root.position.set(dog.x, 0, dog.z); dog.root.rotation.y = dog.h;
    const k = Math.min(1, dog.speed / 4.6);
    dog.phase += dt * (4 + dog.speed * 2.2);
    for (const L of dog.legs) L.pivot.rotation.x = Math.sin(dog.phase + (L.front ? 0 : Math.PI) + (L.side > 0 ? 1.2 : 0)) * 0.7 * k;
    dog.body.position.y = Math.abs(Math.sin(dog.phase)) * 0.04 * k;
    const resting = dog.mode === 'rest';
    dog.body.rotation.x += ((resting ? -0.25 : 0) - dog.body.rotation.x) * Math.min(1, dt * 4);
    dog.tail.rotation.z = Math.sin(t * (dog.mode === 'chase' ? 18 : 6)) * 0.5;
    dog.head.rotation.y = resting ? Math.sin(t * 0.8) * 0.4 : 0;
  }
  // 먹이: 둥실 + 회전, 생길 때 커지기
  for (const m of foods.values()) {
    const age = t - (m.bornT ?? (m.bornT = t));
    const s = Math.min(1, age * 4);
    m.inner.scale.setScalar(s * (m.type === 'egg' ? 1.2 : 1));
    m.inner.position.y = 0.16 + Math.sin(t * 2.4 + m.g.position.x) * 0.04;
    m.inner.rotation.y = t * 1.2 + m.g.position.z;
  }
  // 쓰레기통: 쓰러짐 애니메이션
  for (const c of cans) {
    if (!c) continue;
    c.t += ((c.knocked ? 1 : 0) - c.t) * Math.min(1, dt * 7);
    c.can.rotation.z = -c.t * Math.PI / 2;
    c.can.position.set(c.t * 0.42, c.t * 0.35, 0);
    c.lid.position.set(c.t * 1.05, 0.85 - c.t * 0.82, c.t * 0.35);
    c.lid.rotation.x = c.t * 1.4;
    c.junk.visible = c.t > 0.5;
  }

  updateCamera(dt, t);

  // 이름표, 떠오르는 점수
  const w = innerWidth, h = innerHeight;
  for (const r of racc.values()) {
    tmpV.set(r.x, 0.95, r.z).project(camera);
    const vis = r.root.visible && tmpV.z < 1;
    r.label.style.display = vis ? '' : 'none';
    if (vis) { r.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; r.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
  }
  for (const p of pops) {
    if (p.follow) p.v.set(p.follow.x, 1.5, p.follow.z);
    tmpV.copy(p.v).project(camera);
    p.el.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; p.el.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`;
  }
  // 시간, 카운트다운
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
  }

  composer.render(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

window.__raccoon = { scene, camera, renderer, racc, foods, dog, get game() { return game; }, net, THREE };
