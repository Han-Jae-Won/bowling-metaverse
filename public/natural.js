/*
 * 자연스러운 화면 공통 도우미 (너구리 게임 수준의 빛·재질·사람 모델을 다른 게임에 입힘)
 *  - lightPreset(theme): 테마 표시(sun/clouds/moon/stars/indoor)로 낮·해질녘·밤·실내 조명 값 고르기
 *  - applyNaturalLight(scene, renderer, preset, opts): 하늘색, 해(그림자), 반구광, 환경광, 안개, 노출
 *  - naturalize(root): 단색 재질을 덜 쨍하게(채도↓), 표면에 미세한 거칠기·요철, 과한 발광 줄이기
 *  - buildPerson(color, opts): 관절(어깨·엉덩이 피벗)이 있는 사람 모델. 옷은 플레이어 색, 피부·머리는 자연색
 */
import * as THREE from 'three';

// ---------------------------------------------------------------- 조명
export const PRESETS = {
  day: {
    sky: [0xd9e6ee, 0x9cc0de, 0x4f7fb5], fog: 0xc4d6e4, fogDensity: 0.0085,
    sun: 0xfff0d8, sunI: 3.1, sunDir: [-0.5, 0.75, 0.42],
    hemiSky: 0xc9defa, hemiGround: 0x6b5a44, hemiI: 0.85, env: 0.32, exposure: 1.0, bloom: [0.28, 0.45, 0.93],
  },
  dusk: {
    sky: [0xf0b48a, 0x9a8aa8, 0x2f3d66], fog: 0xb8907a, fogDensity: 0.011,
    sun: 0xffc48f, sunI: 3.0, sunDir: [-0.75, 0.42, -0.5],
    hemiSky: 0x9fb4dc, hemiGround: 0x6a4630, hemiI: 0.8, env: 0.3, exposure: 1.05, bloom: [0.35, 0.45, 0.9],
  },
  night: {
    sky: [0x1e2638, 0x0c1220, 0x03060c], fog: 0x111827, fogDensity: 0.012,
    sun: 0xb7c8ee, sunI: 1.25, sunDir: [0.45, 0.8, -0.35],
    hemiSky: 0x5c6f96, hemiGround: 0x2a2219, hemiI: 0.75, env: 0.2, exposure: 1.2, bloom: [0.42, 0.5, 0.86],
    practical: true, // 경기장 조명탑
  },
  indoor: {
    sky: [0x3a2c22, 0x261c16, 0x120d0a], fog: 0x241a14, fogDensity: 0.01,
    sun: 0xffe2bd, sunI: 1.7, sunDir: [0.25, 0.9, 0.3],
    hemiSky: 0xffe7c9, hemiGround: 0x4a3a2c, hemiI: 0.6, env: 0.3, exposure: 0.95, bloom: [0.3, 0.45, 0.9],
  },
};

/** 테마 표시로 조명 고르기. theme.light가 있으면 그것 */
export function lightPreset(theme) {
  if (theme.light && PRESETS[theme.light]) return PRESETS[theme.light];
  if (theme.sun || theme.clouds) return PRESETS.day;
  if (theme.indoor) return PRESETS.indoor;
  if (theme.moon || theme.stars) return PRESETS.night;
  return PRESETS.indoor;
}

/**
 * 장면에 자연광을 건다. 이미 있는 HemisphereLight/DirectionalLight는 값만 바꾸고, 없으면 만든다.
 * 반환: { sun, hemi, update(t) }
 */
export function applyNaturalLight(scene, renderer, preset, { low = false, extent = 22, center = [0, 0, 0] } = {}) {
  let sun = null, hemi = null;
  scene.traverse((o) => {
    if (o.isDirectionalLight && !sun) sun = o;
    else if (o.isHemisphereLight && !hemi) hemi = o;
  });
  if (!hemi) { hemi = new THREE.HemisphereLight(); scene.add(hemi); }
  if (!sun) { sun = new THREE.DirectionalLight(); scene.add(sun); }
  hemi.color.setHex(preset.hemiSky); hemi.groundColor.setHex(preset.hemiGround); hemi.intensity = preset.hemiI;
  sun.color.setHex(preset.sun); sun.intensity = preset.sunI;
  const d = new THREE.Vector3(...preset.sunDir).normalize();
  sun.position.set(center[0] + d.x * 45, d.y * 45, center[2] + d.z * 45);
  sun.target.position.set(center[0], 0, center[2]);
  scene.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 5, far: 120 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  if (scene.fog && scene.fog.isFogExp2) { scene.fog.color.setHex(preset.fog); scene.fog.density = preset.fogDensity; }
  else scene.fog = new THREE.FogExp2(preset.fog, preset.fogDensity);
  if (scene.background && scene.background.isColor) scene.background.setHex(preset.fog);
  scene.environmentIntensity = preset.env;
  renderer.toneMappingExposure = preset.exposure;
  return { sun, hemi, sunDir: d };
}

/** 밤 경기장: 네 모서리 조명탑(따뜻한 빛 + 빛나는 등) */
export function addFloodlights(scene, { half = [17, 13], height = 9, color = 0xffe3b0, intensity = 55, poles = true } = {}) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4f55, metalness: 0.75, roughness: 0.4 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: color, emissiveIntensity: 2.6 });
  const lights = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (half[0] + 2.5), z = sz * (half[1] + 2.5);
    if (poles) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, height, 8), metal);
      pole.position.set(x, height / 2, z); pole.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 0.2), lamp);
      head.position.set(x, height, z); head.lookAt(0, 0, 0);
      scene.add(pole, head);
    }
    const l = new THREE.PointLight(color, intensity, 40, 1.6);
    l.position.set(x * 0.9, height - 0.5, z * 0.9);
    scene.add(l); lights.push(l);
  }
  return lights;
}

// ---------------------------------------------------------------- 재질
let grainTex = null;
function grain() {
  if (grainTex) return grainTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 256, 256);
  // 큰 얼룩 + 고운 점: 거칠기 0.8~1배, 요철은 아주 약하게
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 10 + Math.random() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const v = Math.random() < 0.5 ? 200 : 255;
    gr.addColorStop(0, `rgba(${v},${v},${v},.35)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const img = g.getImageData(0, 0, 256, 256);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 26; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
  g.putImageData(img, 0, 0);
  grainTex = new THREE.CanvasTexture(c);
  grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping;
  return grainTex;
}

const touched = new WeakSet();
/**
 * 단색 재질을 자연스럽게: 채도 조금 낮추기, 너무 밝거나 어두운 색 다듬기, 표면 거칠기 얼룩, 과한 발광 줄이기.
 * mesh.userData.keepLook = true 인 것(빛나는 효과 등)은 건드리지 않는다.
 */
export function naturalize(root, { saturation = 0.8, emissive = 0.55, bump = 0.35 } = {}) {
  const tex = grain();
  const hsl = {};
  root.traverse((o) => {
    if (!o.isMesh || o.userData.keepLook) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || touched.has(m) || !m.isMeshStandardMaterial) continue;
      touched.add(m);
      if (!m.map && m.color) {
        m.color.getHSL(hsl);
        m.color.setHSL(hsl.h, hsl.s * saturation, Math.min(0.82, Math.max(0.04, hsl.l)));
      }
      if (m.emissive && m.emissiveIntensity > 0 && !m.userData.glow) m.emissiveIntensity *= emissive;
      if (!m.roughnessMap) m.roughnessMap = tex;
      if (!m.bumpMap && !m.transparent && m.metalness < 0.6) { m.bumpMap = tex; m.bumpScale = bump; }
      m.roughness = Math.max(m.metalness > 0.5 ? 0.25 : 0.42, m.roughness);
      m.needsUpdate = true;
    }
  });
}

// ---------------------------------------------------------------- 천 무늬(옷)
const fabricCache = new Map();
function fabric(hex) {
  if (fabricCache.has(hex)) return fabricCache.get(hex);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const col = new THREE.Color(hex);
  const hsl = {}; col.getHSL(hsl); col.setHSL(hsl.h, hsl.s * 0.78, Math.min(0.55, hsl.l * 0.92));
  g.fillStyle = `#${col.getHexString()}`; g.fillRect(0, 0, 128, 128);
  // 짜임: 가로세로 아주 옅은 줄
  for (let i = 0; i < 128; i += 2) {
    g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.04})`; g.fillRect(0, i, 128, 1);
    g.fillStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.03})`; g.fillRect(i, 0, 1, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
  fabricCache.set(hex, t);
  return t;
}

// ---------------------------------------------------------------- 사람
const SKINS = [0xe9c3a0, 0xd8a77f, 0xc08a62, 0x9a6a48, 0xf1d2b6, 0x7a5238];
const HAIRS = [0x2b1d14, 0x4a3020, 0x1a1512, 0x7a5232, 0x3b2a1f, 0x0f0d0c];
const PANTS = [0x2d3748, 0x3a3f47, 0x4b4436, 0x283447, 0x34302b];
function hashColor(hex) { return ((hex >>> 0) * 2654435761) >>> 0; }

/**
 * 사람 모델(키 약 1.75). 발이 y=0. 앞은 +z.
 * userData.limbs = { armL, armR, legL, legR } — 어깨·엉덩이 피벗이라 rotation.x로 흔들면 걷는다.
 * userData.head, userData.torso, userData.headTop(모자 높이)
 */
export function buildPerson(hexColor, { build = 'normal', skin, hair, pants } = {}) {
  const h = hashColor(hexColor);
  const skinMat = new THREE.MeshStandardMaterial({ color: skin ?? SKINS[h % SKINS.length], roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hair ?? HAIRS[(h >> 3) % HAIRS.length], roughness: 0.75 });
  const shirtMat = new THREE.MeshStandardMaterial({ map: fabric(hexColor), roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pants ?? PANTS[(h >> 5) % PANTS.length], roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1e1b19, roughness: 0.55 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.2 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2eee8, roughness: 0.3 });
  const heavy = build === 'heavy';
  const g = new THREE.Group();
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  // 다리(엉덩이 피벗)
  const hipY = 0.84;
  const mkLeg = (sx) => {
    const pivot = new THREE.Group(); pivot.position.set(sx * (heavy ? 0.16 : 0.11), hipY, 0);
    const thigh = cast(new THREE.Mesh(new THREE.CapsuleGeometry(heavy ? 0.13 : 0.085, 0.3, 4, 10), heavy ? skinMat : pantsMat)); thigh.position.y = -0.21;
    const shin = cast(new THREE.Mesh(new THREE.CapsuleGeometry(heavy ? 0.1 : 0.07, 0.3, 4, 10), heavy ? skinMat : pantsMat)); shin.position.y = -0.56;
    const shoe = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.13, 4, 8), shoeMat)); shoe.rotation.x = Math.PI / 2; shoe.position.set(0, -0.79, 0.05); shoe.scale.set(1.25, 1, 0.8);
    pivot.add(thigh, shin, shoe);
    g.add(pivot);
    return pivot;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);

  // 몸통: 허리→가슴이 넓어지는 회전체를 앞뒤로 납작하게
  const prof = heavy
    ? [[0, 0], [0.3, 0.02], [0.36, 0.16], [0.38, 0.3], [0.36, 0.44], [0.3, 0.54], [0.14, 0.6], [0, 0.6]]
    : [[0, 0], [0.17, 0.0], [0.19, 0.1], [0.17, 0.2], [0.2, 0.34], [0.23, 0.46], [0.21, 0.54], [0.1, 0.6], [0, 0.6]];
  const torsoGeo = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 20);
  torsoGeo.scale(1, 1, heavy ? 0.85 : 0.68);
  const torso = cast(new THREE.Mesh(torsoGeo, heavy ? skinMat : shirtMat)); torso.position.y = hipY - 0.04;
  g.add(torso);
  // 골반(바지)
  const pelvis = cast(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), heavy ? new THREE.MeshStandardMaterial({ map: fabric(hexColor), roughness: 0.8 }) : pantsMat));
  pelvis.scale.set(heavy ? 0.36 : 0.19, heavy ? 0.16 : 0.12, heavy ? 0.3 : 0.14); pelvis.position.y = hipY;
  g.add(pelvis);
  const topY = hipY - 0.04 + 0.6;

  // 팔(어깨 피벗)
  const mkArm = (sx) => {
    const pivot = new THREE.Group(); pivot.position.set(sx * (heavy ? 0.42 : 0.25), topY - 0.07, 0);
    const upper = cast(new THREE.Mesh(new THREE.CapsuleGeometry(heavy ? 0.1 : 0.062, 0.22, 4, 10), heavy ? skinMat : shirtMat)); upper.position.y = -0.15;
    const fore = cast(new THREE.Mesh(new THREE.CapsuleGeometry(heavy ? 0.085 : 0.052, 0.2, 4, 10), skinMat)); fore.position.y = -0.42;
    const hand = cast(new THREE.Mesh(new THREE.SphereGeometry(heavy ? 0.08 : 0.055, 10, 8), skinMat)); hand.position.y = -0.6; hand.scale.set(0.9, 1.15, 0.7);
    pivot.add(upper, fore, hand);
    pivot.rotation.z = sx * 0.08;
    g.add(pivot);
    return pivot;
  };
  const armL = mkArm(-1), armR = mkArm(1);

  // 목, 머리
  const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10), skinMat)); neck.position.y = topY + 0.03; g.add(neck);
  const head = new THREE.Group(); head.position.y = topY + 0.2; g.add(head);
  const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 16), skinMat)); skull.scale.set(0.95, 1.12, 1); head.add(skull);
  const hairCap = cast(new THREE.Mesh(new THREE.SphereGeometry(0.158, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat));
  hairCap.scale.set(0.97, 1.14, 1.04); hairCap.rotation.x = -0.25; hairCap.position.set(0, 0.012, -0.012); head.add(hairCap);
  for (const sx of [-1, 1]) {
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), whiteMat); white.position.set(sx * 0.052, 0.02, 0.128); white.scale.z = 0.5; head.add(white);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), eyeMat); iris.position.set(sx * 0.052, 0.02, 0.14); head.add(iris);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.01, 0.01), hairMat); brow.position.set(sx * 0.052, 0.055, 0.135); head.add(brow);
    const ear = cast(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), skinMat)); ear.scale.set(0.5, 1, 0.8); ear.position.set(sx * 0.145, 0.0, 0); head.add(ear);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.05, 6), skinMat); nose.rotation.x = Math.PI / 2; nose.position.set(0, -0.01, 0.155); head.add(nose);
  if (heavy) {
    // 상투
    const knot = cast(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), hairMat)); knot.position.set(0, 0.16, -0.04); head.add(knot);
  }

  g.userData.limbs = { armL, armR, legL, legR };
  g.userData.head = head;
  g.userData.torso = torso;
  g.userData.headTop = head.position.y + 0.17;
  g.userData.shirtMat = shirtMat;
  return g;
}

// ---------------------------------------------------------------- 바닥 그림(캔버스 draw 함수)
// canvasTex(w, h, draw, opts)에 넘겨 쓴다. 모두 이음매 없이 반복되도록 가장자리를 감싸서 그림.
const R = Math.random;
function noise(g, w, h, amp) {
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * amp; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
}
function blobs(g, w, h, n, rgb, r, a) {
  for (let i = 0; i < n; i++) {
    const x = R() * w, y = R() * h, rr = r[0] + R() * (r[1] - r[0]);
    for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(x + ox - rr, y + oy - rr, rr * 2, rr * 2);
    }
  }
}
function dots(g, w, h, n, cols, s) {
  for (let i = 0; i < n; i++) { g.fillStyle = cols[(R() * cols.length) | 0]; const z = s[0] + R() * (s[1] - s[0]); g.fillRect(R() * w, R() * h, z, z); }
}

export const surf = {
  /** 잔디: 잎 결 + 얼룩. stripes=깎은 줄 수, vertical=세로 줄 */
  grass({ base = '#557a38', stripes = 0, vertical = true, dry = 0 } = {}) {
    return (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      blobs(g, w, h, 40, '40,60,20', [20, 70], 0.25);
      blobs(g, w, h, 30, '150,160,80', [20, 60], 0.12 + dry * 0.2);
      if (stripes) for (let i = 0; i < stripes; i += 2) {
        g.fillStyle = 'rgba(255,255,230,0.07)';
        if (vertical) g.fillRect(i * w / stripes, 0, w / stripes, h); else g.fillRect(0, i * h / stripes, w, h / stripes);
      }
      for (let i = 0; i < w * h / 18; i++) {
        const x = R() * w, y = R() * h, l = 2 + R() * 5;
        const v = R();
        g.strokeStyle = v < 0.5 ? `rgba(30,50,15,${0.25 + R() * 0.2})` : `rgba(170,190,100,${0.12 + R() * 0.18})`;
        g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 2, y - l); g.stroke();
      }
      noise(g, w, h, 10);
    };
  },
  /** 아스팔트: 골재 알갱이, 기름 얼룩 */
  asphalt({ base = '#3b3c3e' } = {}) {
    return (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      blobs(g, w, h, 25, '20,20,22', [20, 80], 0.25);
      blobs(g, w, h, 20, '120,118,112', [20, 60], 0.08);
      dots(g, w, h, w * h / 10, ['#55565a', '#2a2b2d', '#66655f', '#46474a'], [1, 2.2]);
      noise(g, w, h, 16);
    };
  },
  sand({ base = '#cdb487' } = {}) {
    return (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      blobs(g, w, h, 40, '150,120,80', [20, 70], 0.18);
      blobs(g, w, h, 30, '240,225,190', [20, 70], 0.15);
      g.strokeStyle = 'rgba(120,95,60,0.12)'; g.lineWidth = 2;
      for (let y = 0; y < h; y += 9 + R() * 8) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 3); g.stroke(); }
      dots(g, w, h, w * h / 8, ['#b39a70', '#e2d1ad', '#9e8762'], [1, 2]);
      noise(g, w, h, 12);
    };
  },
  dirt({ base = '#6b5137' } = {}) {
    return (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      blobs(g, w, h, 40, '50,35,22', [15, 60], 0.3);
      blobs(g, w, h, 25, '140,115,80', [15, 50], 0.15);
      dots(g, w, h, w * h / 14, ['#8a7254', '#4a3828', '#9b8a72'], [1, 3]);
      noise(g, w, h, 14);
    };
  },
  /** 나무 판재. n=판 개수(가로 방향 줄) */
  planks({ base = [120, 82, 50], n = 8, varied = 0.18, seam = 'rgba(20,12,6,0.55)' } = {}) {
    return (g, w, h) => {
      const ph = h / n;
      for (let i = 0; i < n; i++) {
        const k = 1 + (R() - 0.5) * varied * 2;
        g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
        g.fillRect(0, i * ph, w, ph);
        for (let j = 0; j < 14; j++) {
          g.strokeStyle = `rgba(${R() < 0.5 ? '40,25,12' : '200,160,110'},${0.06 + R() * 0.1})`;
          g.lineWidth = 0.6 + R() * 1.4;
          const y0 = i * ph + R() * ph; g.beginPath();
          for (let x = 0; x <= w; x += 16) g.lineTo(x, y0 + Math.sin(x * 0.02 + j) * 1.6);
          g.stroke();
        }
        if (R() < 0.35) { const kx = R() * w, ky = i * ph + ph / 2; g.fillStyle = 'rgba(50,28,12,0.35)'; g.beginPath(); g.ellipse(kx, ky, 5, 2.4, 0, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = seam; g.fillRect(0, i * ph, w, 1.5);
        const cut = R() * w; g.fillRect(cut, i * ph, 1.5, ph);
      }
      noise(g, w, h, 8);
    };
  },
  /** 타일(바닥·벽). n=한 변 타일 수 */
  tiles({ a = '#cfc8bb', b = null, n = 4, grout = '#7c766c', gw = 3, stone = false } = {}) {
    return (g, w, h) => {
      g.fillStyle = grout; g.fillRect(0, 0, w, h);
      const s = w / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        g.fillStyle = b && (x + y) % 2 ? b : a; g.fillRect(x * s + gw / 2, y * s + gw / 2, s - gw, s - gw);
        g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${R() * (stone ? 0.12 : 0.06)})`; g.fillRect(x * s + gw / 2, y * s + gw / 2, s - gw, s - gw);
      }
      blobs(g, w, h, 20, '60,50,40', [10, 50], 0.08);
      if (stone) dots(g, w, h, w * h / 12, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.08)'], [1, 2]);
      noise(g, w, h, 8);
    };
  },
  concrete({ base = '#8d8b86', seams = 4 } = {}) {
    return (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      blobs(g, w, h, 40, '60,58,54', [15, 80], 0.15);
      blobs(g, w, h, 30, '200,196,188', [15, 60], 0.1);
      dots(g, w, h, w * h / 12, ['rgba(0,0,0,0.15)', 'rgba(255,255,255,0.12)'], [1, 2]);
      g.fillStyle = 'rgba(30,28,26,0.35)';
      for (let i = 0; i < seams; i++) { g.fillRect(i * w / seams, 0, 1.5, h); g.fillRect(0, i * h / seams, w, 1.5); }
      g.strokeStyle = 'rgba(30,28,26,0.25)'; g.lineWidth = 1;
      for (let i = 0; i < 4; i++) { let x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 8; j++) { x += (R() - 0.5) * 30; y += (R() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
      noise(g, w, h, 10);
    };
  },
  /** 돌바닥(자갈 포장) */
  cobble({ base = '#77726a', mortar = '#4a463f' } = {}) {
    return (g, w, h) => {
      g.fillStyle = mortar; g.fillRect(0, 0, w, h);
      const rows = 10, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * rh * 0.5 - rh;
        while (x < w + rh) {
          const sw = rh * (0.8 + R() * 0.6);
          const k = 0.8 + R() * 0.4;
          const c = parseInt(base.slice(1), 16);
          g.fillStyle = `rgb(${((c >> 16) & 255) * k | 0},${((c >> 8) & 255) * k | 0},${(c & 255) * k | 0})`;
          g.beginPath(); g.roundRect(x + 2, r * rh + 2, sw - 4, rh - 4, 6); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 4, r * rh + 4, sw - 10, 3);
          x += sw;
        }
      }
      noise(g, w, h, 12);
    };
  },
  /** 물결(범프/거칠기용 회색조) */
  ripples() {
    return (g, w, h) => {
      g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        const x = R() * w, y = R() * h, rx = 8 + R() * 30;
        g.strokeStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.1 + R() * 0.15})`; g.lineWidth = 1 + R() * 2;
        g.beginPath(); g.ellipse(x, y, rx, rx * 0.35, 0, 0, Math.PI * 2); g.stroke();
      }
    };
  },
};

/** 물 표면 재질(반사 + 잔물결). 반환된 재질의 userData.tick(t)로 물결을 흘린다 */
export function waterMaterial(canvasTex, { color = 0x2d6378, repeat = 10 } = {}) {
  const bump = canvasTex(256, 256, surf.ripples(), { repeat: [repeat, repeat], srgb: false });
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.0, bumpMap: bump, bumpScale: 0.5, envMapIntensity: 0.15 });
  m.userData.tick = (t) => { bump.offset.set(t * 0.01, t * 0.006); };
  touched.add(m);
  return m;
}

/**
 * 스토리 게임용: 사람 모델을 감싼 그룹(바깥 그룹의 크기는 게임이 애니메이션에 쓰므로 안쪽에서 축소)
 * 반환 { g, p, head } — head는 머리 기준 좌표(모자·투구 붙이기)
 */
export function wrapPerson(col, scale = 0.82, opts = {}) {
  const g = new THREE.Group();
  const p = buildPerson(col, opts);
  p.scale.setScalar(scale);
  g.add(p);
  g.userData.limbs = p.userData.limbs;
  g.userData.hatY = p.userData.headTop * scale - 0.05;
  g.userData.labelY = p.userData.headTop * scale + 0.25;
  return { g, p, head: p.userData.head, limbs: p.userData.limbs };
}

/** 금속 재질 바로 만들기 */
export const metal = (color = 0x9aa0a6, rough = 0.35) => new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: rough });
export const cloth = (color, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });
/** 빛나는 재질(naturalize가 줄이지 않음) */
export function glow(color, intensity = 1.5, base = 0x222222) {
  const m = new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: intensity, roughness: 0.5 });
  m.userData.glow = true;
  return m;
}

/** 게임 중 새로 생기는 물체까지 1초마다 자연 재질로 정리 */
export function keepNatural(scene, opts) {
  naturalize(scene, opts);
  return setInterval(() => naturalize(scene, opts), 1000);
}

/** 보드게임용: 보드 아래 나무 탁자 + 방 바닥(카메라 밖까지) */
export function addTableRoom(scene, canvasTex, { size = 30, y = -0.55, wood = [110, 76, 50] } = {}) {
  const table = new THREE.Mesh(new THREE.BoxGeometry(size, 0.6, size * 0.75), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.planks({ base: wood, n: 6, varied: 0.12 }), { repeat: [2, 1], wrap: true }), roughness: 0.55 }));
  table.position.y = y - 0.3; table.receiveShadow = true;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.planks({ base: [70, 50, 36], n: 10 }), { repeat: [16, 16], wrap: true }), roughness: 0.7 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = y - 8; floor.receiveShadow = true;
  scene.add(table, floor);
  return table;
}
