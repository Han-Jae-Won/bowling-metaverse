/*
 * 20종 신규 장르 3D 수작업 아트 모듈 (하늘 셰이더 · 프로시저럴 텍스처 · 배경 소품 · 관절 캐릭터)
 */
import * as THREE from 'three';
import { buildPerson, surf, waterMaterial } from './natural.js';
import { makeRnd, shadowed, speckle, lumpy } from './viewer-common.js';

const LANE_COLORS = [0xef4444, 0x38bdf8, 0xfacc15, 0x4ade80];

export function buildSkyDome(scene, theme) {
  const rnd = makeRnd((theme.kind || 'x').split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const [low, mid, top] = theme.skyGrad || [0x1e293b, 0x0f172a, 0x020617];
  const cLow = new THREE.Color(low), cMid = new THREE.Color(mid), cTop = new THREE.Color(top);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(95, 28, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uLow: { value: cLow }, uMid: { value: cMid }, uTop: { value: cTop } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform vec3 uLow, uMid, uTop;
        void main(){
          float h = clamp(vP.y, -0.1, 1.0);
          vec3 c = mix(uLow, uMid, smoothstep(0.0, 0.28, h));
          c = mix(c, uTop, smoothstep(0.28, 0.9, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(sky);

  const animated = [];
  if (theme.stars) {
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = rnd() * Math.PI * 2, y = 0.08 + rnd() * 0.9, s = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * s * 88, y * 88, Math.sin(th) * s * 88], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe2e8f0, size: 1.5, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85, depthWrite: false })));
  }

  if (theme.sun || theme.moon) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(128, 128, 18, 128, 128, 128);
    if (theme.sun) {
      grd.addColorStop(0, 'rgba(255,252,220,1)');
      grd.addColorStop(0.28, 'rgba(255,220,120,0.95)');
      grd.addColorStop(0.5, 'rgba(255,160,60,0.3)');
      grd.addColorStop(1, 'rgba(255,140,40,0)');
    } else {
      grd.addColorStop(0, 'rgba(255,250,235,1)');
      grd.addColorStop(0.24, 'rgba(220,235,255,0.9)');
      grd.addColorStop(0.45, 'rgba(140,180,255,0.28)');
      grd.addColorStop(1, 'rgba(80,120,255,0)');
    }
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, depthWrite: false }));
    sp.material.map.colorSpace = THREE.SRGBColorSpace;
    sp.position.set(theme.sun ? 34 : -34, 36, -62);
    sp.scale.setScalar(theme.sun ? 28 : 22);
    scene.add(sp);
  }

  if (theme.clouds) {
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const cl = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2 + rnd() * 1.4, 0), cloudMat);
        puff.position.set((k - 1) * 2.2, rnd() * 0.6, (rnd() - 0.5) * 1.2);
        cl.add(puff);
      }
      cl.position.set(-45 + i * 13, 17 + rnd() * 7, -26 - rnd() * 24);
      scene.add(cl);
      animated.push((t) => { cl.position.x = ((cl.position.x + 0.015 + 55) % 110) - 55; cl.position.y += Math.sin(t + i) * 0.004; });
    }
  }
  return (t) => { for (const fn of animated) fn(t); };
}

function makeTree(x, z, scale = 1, palm = false) {
  const g = new THREE.Group();
  if (palm) {
    const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 4.2, 8), new THREE.MeshStandardMaterial({ color: 0x7a6248, roughness: 0.95 })));
    trunk.position.y = 2.1; trunk.rotation.z = 0.14;
    g.add(trunk);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x55743a, roughness: 0.8, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.8, 4), leafMat);
      leaf.position.set(-0.3, 4.2, 0);
      leaf.rotation.z = 1.1;
      leaf.rotation.y = (i / 6) * Math.PI * 2;
      g.add(leaf);
    }
  } else {
    // 활엽수: 굽은 줄기 + 울퉁불퉁한 잎 덩어리 여러 개(색 조금씩 다르게)
    const bark = new THREE.MeshStandardMaterial({ color: 0x4f3b2b, roughness: 0.95 });
    const trunk = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 2.6, 8), bark));
    trunk.position.y = 1.3; trunk.rotation.z = (Math.sin(x * 3.1 + z) * 0.08);
    g.add(trunk);
    const seed = Math.abs(Math.sin(x * 12.9 + z * 78.2)) * 10;
    const tones = [0x4d6b31, 0x5b7a37, 0x445f2c, 0x63813c];
    for (let k = 0; k < 4; k++) {
      const a = k * 2.1 + seed, r = k === 0 ? 0 : 0.75;
      const geo = lumpy(new THREE.IcosahedronGeometry(k === 0 ? 1.45 : 1.05, 3), 0.16, 2.2, seed + k);
      const leaf = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tones[(k + (seed | 0)) % 4], roughness: 0.85 })));
      leaf.position.set(Math.cos(a) * r, (k === 0 ? 3.4 : 2.9 + (k % 2) * 0.6), Math.sin(a) * r);
      g.add(leaf);
    }
  }
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  return g;
}

function makeGrandstand(x, z, rotY, width = 14) {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x8a8780, roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x3d4a5a, roughness: 0.7 });
  const clothes = [0x6b3a34, 0x2f4a66, 0x8c7a5a, 0x3f5a3a, 0xb8b2a6, 0x2a2a2e, 0x7a5a78, 0x9a6a3a];
  const skins = [0xe0b08a, 0xc48f68, 0x9a6a48, 0xf0cfb0];
  const bodyGeo = new THREE.CapsuleGeometry(0.2, 0.35, 3, 8);
  const headGeo = new THREE.SphereGeometry(0.15, 8, 6);
  let k = 0;
  for (let row = 0; row < 3; row++) {
    const step = shadowed(new THREE.Mesh(new THREE.BoxGeometry(width, 0.7, 1.3), baseMat));
    step.position.set(0, 0.35 + row * 0.75, -row * 1.2);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(width - 0.4, 0.12, 0.5), seatMat);
    seat.position.set(0, 0.76 + row * 0.75, -row * 1.2 - 0.2);
    g.add(step, seat);
    for (let s = -width / 2 + 0.9; s <= width / 2 - 0.9; s += 0.85) {
      k++;
      if ((k * 7) % 5 === 0) continue; // 빈 자리
      const fan = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: clothes[(k * 5 + row) % clothes.length], roughness: 0.85 }));
      fan.position.set(s + Math.sin(k) * 0.1, 1.15 + row * 0.75, -row * 1.2 - 0.15);
      const head = new THREE.Mesh(headGeo, new THREE.MeshStandardMaterial({ color: skins[k % skins.length], roughness: 0.7 }));
      head.position.set(fan.position.x, fan.position.y + 0.46, fan.position.z);
      g.add(fan, head);
    }
  }
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

export function buildScenery(scene, theme, canvasTex) {
  const group = new THREE.Group();
  scene.add(group);
  const anims = [];
  const mode = theme.mode;
  const sub = theme.sub;

  // 1) 프로시저럴 텍스처 바닥
  if (mode === 'racing') {
    const tex = canvasTex(512, 512, surf.asphalt(), { repeat: [5, 4] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(34, 26), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 })), false, true);
    // 바깥 풀밭
    const outer = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.grass({ dry: 0.6 }), { repeat: [18, 18] }), roughness: 0.95 })), false, true);
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.02;
    group.add(outer);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    // 중앙 잔디섬 + 연석(레드/화이트)
    const island = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.45, 40), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.grass(), { repeat: [3, 3] }), roughness: 0.92 })), true, true);
    island.scale.set(6.0, 1, 3.2); island.position.y = 0.22;
    group.add(island);
    const kerbTex = canvasTex(256, 16, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#e9e5dc' : '#a8372e'; g.fillRect(i * 16, 0, 16, h); } }, { repeat: [6, 1] });
    const kerb = shadowed(new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 8, 96), new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.6 })), false, true);
    kerb.rotation.x = Math.PI / 2; kerb.scale.set(6.1, 3.3, 1); kerb.position.y = 0.08;
    group.add(kerb);
    // 스타트 게이트 아치 + 체커드 라인
    const checkTex = canvasTex(128, 128, (g) => {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? '#e6e3db' : '#1d1d1f';
        g.fillRect(x * 16, y * 16, 16, 16);
      }
    }, { repeat: [1, 3] });
    const finish = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 5.8), new THREE.MeshStandardMaterial({ map: checkTex, roughness: 0.7 }));
    finish.rotation.x = -Math.PI / 2; finish.position.set(0, 0.04, 7.2);
    group.add(finish);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x5d6064, metalness: 0.7, roughness: 0.45 });
    for (const pz of [4.2, 10.2]) {
      const p = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.5, 0.5), pillarMat));
      p.position.set(0, 2.25, pz);
      group.add(p);
    }
    const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.65, 6.6), new THREE.MeshStandardMaterial({ color: 0x23272c, roughness: 0.55, metalness: 0.4 })));
    bar.position.set(0, 4.5, 7.2);
    group.add(bar);
    group.add(makeGrandstand(0, -13.5, 0, 22));
    group.add(makeTree(-15.5, -10, 1.1), makeTree(15.5, -10, 1.2), makeTree(-15.5, 9, 1.0), makeTree(15.5, 9, 1.15));
  } else if (mode === 'ball' && sub === 'soccer') {
    const tex = canvasTex(1024, 1024, (g, w, h) => {
      surf.grass({ base: '#4e7434', stripes: 10 })(g, w, h);
      g.strokeStyle = 'rgba(235,235,225,0.78)'; g.lineWidth = 5;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.beginPath(); g.moveTo(w / 2, 14); g.lineTo(w / 2, h - 14); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, 62, 0, Math.PI * 2); g.stroke();
      g.strokeRect(14, h * 0.28, 72, h * 0.44);
      g.strokeRect(w - 86, h * 0.28, 72, h * 0.44);
    });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(25, 16.5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    const apron = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(90, 70), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.grass({ base: '#4a6c33' }), { repeat: [14, 11] }), roughness: 0.95 })), false, true);
    apron.rotation.x = -Math.PI / 2; apron.position.y = -0.02;
    group.add(apron);
    // 3D 골대 프레임 + 네트
    for (const sx of [-12.3, 12.3]) {
      const col = sx < 0 ? 0x38bdf8 : 0xf43f5e;
      const postMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, metalness: 0.3, roughness: 0.35 });
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.5), postMat); l.position.set(sx, 1.25, -2.6);
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.5), postMat); r.position.set(sx, 1.25, 2.6);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5.4), postMat); top.rotation.x = Math.PI / 2; top.position.set(sx, 2.5, 0);
      const net = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 5.1, 6, 12, 24), new THREE.MeshStandardMaterial({ color: 0xdedbd2, transparent: true, opacity: 0.35, wireframe: true }));
      net.position.set(sx + Math.sign(sx) * 0.55, 1.2, 0);
      group.add(l, r, top, net);
    }
    group.add(makeGrandstand(0, -11.2, 0, 20));
    // 코너 조명탑 4개
    for (const [tx, tz] of [[-13.5, -9.5], [13.5, -9.5], [-13.5, 9.5], [13.5, 9.5]]) {
      const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 8.5, 8), new THREE.MeshStandardMaterial({ color: 0x5a5e63, metalness: 0.7, roughness: 0.45 })));
      pole.position.set(tx, 4.25, tz);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 0.3), new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffe3b0, emissiveIntensity: 2.2 }));
      lamp.position.set(tx, 8.5, tz); lamp.lookAt(0, 0, 0);
      group.add(pole, lamp);
    }
  } else if (mode === 'ball' && sub === 'hockey') {
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#dfe6ea'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 4000, ['rgba(255,255,255,0.5)', 'rgba(150,175,190,0.2)'], [2, 6]);
      g.strokeStyle = 'rgba(120,140,150,0.18)'; g.lineWidth = 1;
      for (let i = 0; i < 160; i++) { const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28, l = 20 + Math.random() * 80; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 10, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
      g.strokeStyle = '#a63a33'; g.lineWidth = 8;
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
      g.strokeStyle = '#2f5a86'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(w * 0.3, 0); g.lineTo(w * 0.3, h); g.moveTo(w * 0.7, 0); g.lineTo(w * 0.7, h); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, 60, 0, Math.PI * 2); g.stroke();
    });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(25, 16.5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.0 })), false, true);
    const hall = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(90, 70), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.concrete({ base: '#5d5b57' }), { repeat: [10, 8] }), roughness: 0.85 })), false, true);
    hall.rotation.x = -Math.PI / 2; hall.position.y = -0.02; group.add(hall);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    // 투명 아크릴 보드
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.25, roughness: 0.1 });
    for (const sz of [-8.3, 8.3]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(25, 1.3, 0.22), boardMat);
      b.position.set(0, 0.65, sz);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(25, 0.16, 0.28), new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.5 }));
      const kick = shadowed(new THREE.Mesh(new THREE.BoxGeometry(25, 0.3, 0.26), new THREE.MeshStandardMaterial({ color: 0xc9b98a, roughness: 0.6 }))); kick.position.set(0, 0.15, sz); group.add(kick);
      trim.position.set(0, 1.32, sz);
      group.add(b, trim);
    }
    group.add(makeGrandstand(0, -11.5, 0, 20));
  } else if (mode === 'ball' && sub === 'volley') {
    const sandTex = canvasTex(512, 512, (g, w, h) => {
      surf.sand()(g, w, h);
      g.strokeStyle = 'rgba(40,70,110,0.85)'; g.lineWidth = 7; g.strokeRect(20, 20, w - 40, h - 40);
    });
    const beach = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(26, 18), new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.95 })), false, true);
    beach.rotation.x = -Math.PI / 2;
    group.add(beach);
    const shore = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(44, 30), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.sand(), { repeat: [5, 4] }), roughness: 0.97 })), false, true);
    shore.rotation.x = -Math.PI / 2; shore.position.y = -0.03; group.add(shore);
    const seaMat = waterMaterial(canvasTex, { color: 0x2f6f86, repeat: 24 });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), seaMat);
    sea.rotation.x = -Math.PI / 2; sea.position.y = -0.2; sea.receiveShadow = true;
    group.add(sea);
    anims.push((t) => { sea.position.y = -0.2 + Math.sin(t * 1.2) * 0.03; seaMat.userData.tick(t); });
    const net = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 16, 1, 6, 80), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, wireframe: true, transparent: true, opacity: 0.7 }));
    net.position.y = 1.9;
    for (const pz of [-8.2, 8.2]) { const post = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 0.7, roughness: 0.4 }))); post.position.set(0, 1.3, pz); group.add(post); }
    const topTape = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 16.2), new THREE.MeshStandardMaterial({ color: 0xe9e5da, roughness: 0.7 }));
    topTape.position.y = 2.4;
    group.add(net, topTape);
    group.add(makeTree(-14, -9.5, 1.2, true), makeTree(14, -9.5, 1.1, true), makeTree(-15, 7, 1.0, true), makeTree(15, 8, 1.15, true));
  } else if (mode === 'golf') {
    const tex = canvasTex(512, 512, (g, w, h) => {
      surf.grass({ base: '#5f8a3c', stripes: 12, vertical: false })(g, w, h);
    });
    const island = shadowed(new THREE.Mesh(new THREE.BoxGeometry(24, 1.4, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })), false, true);
    island.position.y = -0.7;
    const rockUnder = new THREE.Mesh(lumpy(new THREE.ConeGeometry(16, 12, 18, 6), 0.06, 0.6, 2), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.dirt({ base: '#6a5a48' }), { repeat: [4, 2] }), roughness: 0.97 }));
    rockUnder.rotation.x = Math.PI; rockUnder.position.y = -7.2;
    group.add(island, rockUnder);
    // 풍차
    const mill = new THREE.Group();
    const tower = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 5.5, 12), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.tiles({ a: '#d8d0bf', grout: '#a39a88', n: 8, stone: true }), { repeat: [3, 2] }), roughness: 0.9 })));
    tower.position.y = 2.75;
    const roof = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.8, 12), new THREE.MeshStandardMaterial({ color: 0x6e3b2c, roughness: 0.8 })));
    roof.position.y = 6.3;
    const blades = new THREE.Group();
    blades.position.set(0, 4.4, 1.3);
    for (let i = 0; i < 4; i++) {
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.06), new THREE.MeshStandardMaterial({ map: canvasTex(64, 256, surf.planks({ base: [150, 128, 96], n: 10 })), roughness: 0.85 })));
      b.rotation.z = (i * Math.PI) / 2;
      blades.add(b);
    }
    mill.add(tower, roof, blades);
    mill.position.set(-10.5, 0, -10.5);
    group.add(mill);
    anims.push((t) => { blades.rotation.z = t * 1.1; });
    group.add(makeTree(10.5, -10, 1.0), makeTree(11, -5, 0.85), makeTree(-10.8, 4, 0.95));
  } else if (mode === 'sumo') {
    const tatami = canvasTex(256, 256, (g, w, h) => {
      surf.planks({ base: [98, 70, 46], n: 6 })(g, w, h);
    }, { repeat: [8, 8] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(46, 46), new THREE.MeshStandardMaterial({ map: tatami, roughness: 0.9 })), false, true);
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.58;
    group.add(floor);
    // 도장 4개 붉은 기둥 + 제등
    const redMat = new THREE.MeshStandardMaterial({ color: 0x7a2b22, roughness: 0.55 });
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0xf3e2c0, emissive: 0xffa94d, emissiveIntensity: 0.9, roughness: 0.7 });
    lanternMat.userData.glow = true;
    for (const [px, pz] of [[-10.5, -10.5], [10.5, -10.5], [-10.5, 10.5], [10.5, 10.5]]) {
      const col = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 8, 12), redMat));
      col.position.set(px, 3.5, pz);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), lanternMat);
      lantern.scale.y = 1.35; lantern.position.set(px * 0.85, 5.2, pz * 0.85);
      group.add(col, lantern);
    }
  } else if (mode === 'rhythm') {
    const gridTex = canvasTex(256, 256, (g, w, h) => {
      surf.planks({ base: [44, 36, 32], n: 8, varied: 0.12 })(g, w, h);
    }, { repeat: [10, 10] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.35 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    for (let i = 0; i < 4; i++) {
      const lane = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(2.65, 22), new THREE.MeshStandardMaterial({ color: 0x1b1b1e, emissive: LANE_COLORS[i], emissiveIntensity: 0.06, roughness: 0.3 })), false, true);
      lane.rotation.x = -Math.PI / 2; lane.position.set(-4.5 + i * 3, 0.04, 0);
      group.add(lane);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: 0xf2ead6, emissive: 0xffe2a8, emissiveIntensity: 0.8 }));
    bar.material.userData.glow = true;
    bar.position.set(0, 0.08, 7.5);
    group.add(bar);
    // 스피커 스택 8개
    const speakerTex = canvasTex(128, 512, (g, w, h) => {
      g.fillStyle = '#1c1c1f'; g.fillRect(0, 0, w, h);
      for (let y = 40; y < h; y += 110) { g.fillStyle = '#0c0c0d'; g.beginPath(); g.arc(w / 2, y + 30, 38, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2c2c30'; g.beginPath(); g.arc(w / 2, y + 30, 14, 0, Math.PI * 2); g.fill(); }
      speckle(g, w, h, 1500, ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.3)'], [1, 2]);
    });
    const eqBars = [];
    for (let i = 0; i < 8; i++) {
      const side = i < 4 ? -1 : 1;
      const idx = i % 4;
      // 스피커 기둥(검은 캐비닛) — 음악에 맞춰 높이만 출렁
      const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.5, 1.1), new THREE.MeshStandardMaterial({ map: speakerTex, roughness: 0.75 })));
      m.position.set(side * (8.5 + idx * 1.4), 2.75, -10.5 + idx * 2.5);
      group.add(m);
      eqBars.push({ m, i });
    }
    anims.push((t) => {
      for (const { m, i } of eqBars) {
        const s = 0.4 + Math.abs(Math.sin(t * 5.2 + i * 1.1)) * 1.2;
        m.scale.y = s; m.position.y = s * 2.75;
      }
    });
  } else if (mode === 'cooking') {
    const tileTex = canvasTex(256, 256, (g, w, h) => {
      surf.tiles({ a: '#b9b1a2', b: '#8e8476', n: 8, grout: '#5d574e', gw: 2 })(g, w, h);
    }, { repeat: [5, 4] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(25, 21), new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.65 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    const wall = shadowed(new THREE.Mesh(new THREE.BoxGeometry(25, 5, 0.6), new THREE.MeshStandardMaterial({ map: canvasTex(512, 256, surf.tiles({ a: '#dcd6c8', n: 16, grout: '#a49d8f', gw: 2 }), { repeat: [3, 1] }), roughness: 0.4 })));
    wall.position.set(0, 2.5, -10.5);
    const shelf = shadowed(new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 1.0), new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 0.8, roughness: 0.35 })));
    shelf.position.set(0, 3.2, -9.9);
    group.add(wall, shelf);
  } else if (mode === 'fishing') {
    const seaMat = waterMaterial(canvasTex, { color: 0x2c6a80, repeat: 22 });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), seaMat);
    sea.rotation.x = -Math.PI / 2; sea.position.y = 0.02; sea.receiveShadow = true;
    group.add(sea);
    anims.push((t) => { sea.position.y = 0.02 + Math.sin(t * 1.3) * 0.03; seaMat.userData.tick(t); });
    const plankTex = canvasTex(256, 256, (g, w, h) => {
      surf.planks({ base: [126, 104, 80], n: 8, varied: 0.22 })(g, w, h);
    }, { repeat: [3, 1] });
    const dock = shadowed(new THREE.Mesh(new THREE.BoxGeometry(23, 0.6, 4.8), new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.88 })), true, true);
    dock.position.set(0, 0.3, 6.8);
    group.add(dock);
    // 등대
    const lh = new THREE.Group();
    const lhBase = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 6.5, 18), new THREE.MeshStandardMaterial({ color: 0xe4e0d6, roughness: 0.8 })));
    lhBase.position.y = 3.25;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.29, 1.45, 2.0, 18), new THREE.MeshStandardMaterial({ color: 0x9c3a30, roughness: 0.75 }));
    stripe.position.y = 3.2;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe0a0, emissiveIntensity: 0.8 }));
    beacon.position.y = 6.9;
    lh.add(lhBase, stripe, beacon);
    lh.position.set(-14, 0, -10);
    group.add(lh, makeTree(13, -9, 1.25, true), makeTree(15.5, -6, 0.95, true));
  } else if (mode === 'farm') {
    const tex = canvasTex(512, 512, (g, w, h) => {
      surf.grass({ dry: 0.4 })(g, w, h);
    }, { repeat: [5, 4] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(36, 30), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    // 빨간 헛간
    const barn = new THREE.Group();
    const bBody = shadowed(new THREE.Mesh(new THREE.BoxGeometry(7.5, 4.2, 5.2), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w, h) => { g.save(); g.translate(w, 0); g.rotate(Math.PI / 2); surf.planks({ base: [128, 52, 40], n: 12, varied: 0.15 })(g, h, w); g.restore(); }, { repeat: [2, 1] }), roughness: 0.85 })));
    bBody.position.y = 2.1;
    const bRoof = shadowed(new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.5, 4), new THREE.MeshStandardMaterial({ color: 0x4a4440, roughness: 0.7, metalness: 0.3 })));
    bRoof.rotation.y = Math.PI / 4; bRoof.position.y = 5.4;
    const bDoor = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 0.2), new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.85 }));
    bDoor.position.set(0, 1.4, 2.62);
    barn.add(bBody, bRoof, bDoor);
    barn.position.set(0, 0, -11.5);
    group.add(barn, makeTree(-13, -9, 1.2), makeTree(13, -9, 1.15), makeTree(-13, 6, 1.0));
  } else if (mode === 'delivery') {
    const roadTex = canvasTex(256, 256, (g, w, h) => {
      surf.concrete({ base: '#7d7b76', seams: 2 })(g, w, h);
    }, { repeat: [8, 7] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(40, 36), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.7 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    // 주변 네온 마천루 스카이라인
    const winTex = canvasTex(128, 256, (g, w, h) => {
      surf.concrete({ base: '#77736c', seams: 0 })(g, w, h);
      for (let y = 12; y < h - 12; y += 22) for (let x = 12; x < w - 12; x += 22) {
        const lit = Math.random() < 0.35;
        g.fillStyle = lit ? `rgb(${230 + Math.random() * 25 | 0},${190 + Math.random() * 40 | 0},${120 + Math.random() * 40 | 0})` : '#2b3036';
        g.fillRect(x, y, 12, 14);
      }
    });
    const bMat = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0x6a5a40, emissiveIntensity: 0.6, roughness: 0.6 });
    bMat.userData.glow = true;
    for (let i = -3; i <= 3; i++) {
      const h = 7 + Math.abs(i * 2.5) + ((i + 4) % 3) * 3;
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3.4, h, 3.4), bMat));
      b.position.set(i * 4.8, h / 2, -14.5);
      group.add(b);
    }
  } else if (mode === 'breakout' || mode === 'pinball') {
    const tex = canvasTex(256, 256, (g, w, h) => {
      if (mode === 'pinball') surf.planks({ base: [70, 46, 34], n: 10, varied: 0.1 })(g, w, h);
      else { g.fillStyle = '#28473a'; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.05)'], [1, 2]); }
    }, { repeat: [3, 3] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(22.4, 22.6), new THREE.MeshStandardMaterial({ map: tex, roughness: mode === 'pinball' ? 0.3 : 0.9 })), false, true);
    const room = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.planks({ base: [92, 66, 46], n: 10 }), { repeat: [14, 14] }), roughness: 0.7 })), false, true);
    room.rotation.x = -Math.PI / 2; room.position.y = -0.4; group.add(room);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    // 아케이드 캐비닛 네온 레일 벽면
    const wallMat = new THREE.MeshStandardMaterial({ map: canvasTex(64, 512, surf.planks({ base: [60, 38, 28], n: 4 })), roughness: 0.45 });
    const neonMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.9, roughness: 0.25 });
    for (const sx of [-11.2, 11.2]) {
      const w = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, 23), wallMat)); w.position.set(sx, 0.8, 0);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 23), neonMat); strip.position.set(sx, 1.62, 0);
      group.add(w, strip);
    }
    const topWall = shadowed(new THREE.Mesh(new THREE.BoxGeometry(23, 1.6, 0.6), wallMat)); topWall.position.set(0, 0.8, -11.3);
    const topNeon = new THREE.Mesh(new THREE.BoxGeometry(23, 0.16, 0.66), neonMat); topNeon.position.set(0, 1.62, -11.3);
    group.add(topWall, topNeon);
  } else if (mode === 'fall') {
    const tex = canvasTex(256, 256, (g, w, h) => {
      surf.concrete({ base: '#8f8a80', seams: 4 })(g, w, h);
      g.fillStyle = 'rgba(180,150,60,0.55)'; for (let y = 0; y < h; y += 128) g.fillRect(0, y + 60, w, 8);
    }, { repeat: [3, 4] });
    const floor = shadowed(new THREE.Mesh(new THREE.BoxGeometry(22, 1.2, 26), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })), false, true);
    const meadow = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.grass(), { repeat: [16, 16] }), roughness: 0.95 })), false, true);
    meadow.rotation.x = -Math.PI / 2; meadow.position.y = -1.6; group.add(meadow);
    group.add(makeTree(-15, -8, 1.2), makeTree(15, -6, 1.1), makeTree(-16, 7, 1.0), makeTree(16, 9, 1.25));
    floor.position.y = -0.6;
    const goal = new THREE.Mesh(new THREE.BoxGeometry(18, 0.06, 1.6), new THREE.MeshStandardMaterial({ map: canvasTex(256, 32, (g, w, h) => { for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#e6e3db' : '#1d1d1f'; g.fillRect(x * 16, y * 16, 16, 16); } }), roughness: 0.7 }));
    goal.position.set(0, 0.08, -11.5);
    const arch = shadowed(new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.3, 10, 40, Math.PI), new THREE.MeshStandardMaterial({ color: 0x5d6064, metalness: 0.75, roughness: 0.4 })));
    arch.position.set(0, 0, -11.5);
    group.add(floor, goal, arch);
  } else if (mode === 'memory') {
    // 낭떠러지 허공 위 네온 데이터 기둥
    const pMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.tiles({ a: '#6d685f', grout: '#3e3a34', n: 6, stone: true }), { repeat: [1, 12] }), roughness: 0.9 });
    for (const [px, pz] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 24, 1.4), pMat);
      pillar.position.set(px, -4, pz);
      group.add(pillar);
    }
  } else {
    // dodgeball / tag / paint / king / defense 등 프로시저럴 텍스처 아레나 + 장식 기둥
    // 바닥 재질: 피구=체육관 마루, 술래잡기=돌길 광장, 페인트=콘크리트, 왕좌/디펜스=풀밭 흙길
    const looks = {
      dodgeball: { draw: surf.planks({ base: [176, 132, 86], n: 12, varied: 0.12 }), lines: 'rgba(40,60,110,0.8)', around: surf.planks({ base: [150, 112, 74], n: 12 }), rough: 0.45 },
      tag: { draw: surf.cobble(), lines: null, around: surf.cobble({ base: '#6a655d' }), rough: 0.85 },
      paint: { draw: surf.concrete({ base: '#9a978f', seams: 5 }), lines: 'rgba(230,226,215,0.6)', around: surf.grass(), rough: 0.85 },
      king: { draw: surf.dirt({ base: '#7a6448' }), lines: null, around: surf.grass({ dry: 0.5 }), rough: 0.95 },
      defense: { draw: surf.cobble({ base: '#857e72' }), lines: null, around: surf.grass(), rough: 0.9 },
    };
    const look = looks[mode] || { draw: surf.concrete(), lines: 'rgba(230,226,215,0.5)', around: surf.grass(), rough: 0.85 };
    const tex = canvasTex(1024, 1024, (g, w, h) => {
      look.draw(g, w, h);
      if (look.lines) {
        g.strokeStyle = look.lines; g.lineWidth = 7;
        g.strokeRect(22, 22, w - 44, h - 44);
        g.beginPath(); g.arc(w / 2, h / 2, 140, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(22, h / 2); g.lineTo(w - 22, h / 2); g.stroke();
      }
    });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(theme.floorW || 24, theme.floorH || 24), new THREE.MeshStandardMaterial({ map: tex, roughness: look.rough })), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    const around = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, look.around, { repeat: [12, 12] }), roughness: 0.95 })), false, true);
    around.rotation.x = -Math.PI / 2; around.position.y = -0.03;
    group.add(around);
    if (mode === 'king' || mode === 'defense' || mode === 'paint') group.add(makeTree(-15, -12, 1.2), makeTree(15.5, -11, 1.1), makeTree(-16, 10, 1.0), makeTree(16, 12, 1.25));
    // 아레나 코너 토치/조명 기둥 4개
    const stoneMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.tiles({ a: '#8a8478', grout: '#5a554c', n: 4, stone: true })), roughness: 0.9 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffb36b, emissiveIntensity: 1.6 });
    lampMat.userData.glow = true;
    for (const [cx, cz] of [[-11.5, -11.5], [11.5, -11.5], [-11.5, 11.5], [11.5, 11.5]]) {
      // 돌기둥 + 등불(따뜻한 빛)
      const p = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 3.6, 10), stoneMat));
      p.position.set(cx, 1.8, cz);
      const cap = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 1.2), stoneMat)); cap.position.set(cx, 3.7, cz);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), lampMat);
      orb.position.set(cx, 4.1, cz);
      group.add(p, cap, orb);
      if (!theme.light || theme.light !== 'day') { const l = new THREE.PointLight(0xffb36b, 6, 12, 1.8); l.position.set(cx, 4.3, cz); group.add(l); }
      anims.push((t) => { orb.scale.setScalar(1 + Math.sin(t * 9 + cx) * 0.04); });
    }
  }

  return (t) => { for (const fn of anims) fn(t); };
}

export function buildCharacter(hexColor, mode, sub) {
  const g = new THREE.Group();
  const mainMat = new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.68, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c79a, roughness: 0.78 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.65 });

  if (mode === 'racing') {
    const chassis = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.38, 1.85), mainMat));
    chassis.position.y = 0.36;
    const nose = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.85, 4), mainMat));
    nose.rotation.x = Math.PI / 2; nose.rotation.y = Math.PI / 4; nose.position.set(0, 0.35, 1.25);
    const spoiler = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 0.35), darkMat));
    spoiler.position.set(0, 0.85, -0.82);
    const helmet = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), whiteMat));
    helmet.position.set(0, 0.78, -0.05);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.22), new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.6 }));
    visor.position.set(0, 0.8, 0.18);
    const wheels = [];
    for (const [wx, wz] of [[-0.62, 0.58], [0.62, 0.58], [-0.62, -0.58], [0.62, -0.58]]) {
      const w = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.22, 12), darkMat));
      w.rotation.z = Math.PI / 2; w.position.set(wx, 0.26, wz);
      g.add(w); wheels.push(w);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    flame.rotation.x = -Math.PI / 2; flame.position.set(0, 0.36, -1.35); flame.visible = false;
    g.add(chassis, nose, spoiler, helmet, visor, flame);
    g.userData.wheels = wheels;
    g.userData.flame = flame;
  } else if (mode === 'delivery') {
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.45, 0.36, 12), mainMat));
    body.position.y = 1.35;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.7 }));
    dome.position.y = 1.56;
    const rotors = [];
    for (const [rx, rz] of [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 1.1), darkMat);
      arm.position.set(rx * 0.5, 1.38, rz * 0.5); arm.rotation.y = Math.atan2(rx, rz);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.14), whiteMat);
      blade.position.set(rx, 1.48, rz);
      g.add(arm, blade); rotors.push(blade);
    }
    g.add(body, dome);
    g.userData.rotors = rotors;
  } else if (mode === 'breakout' || mode === 'pinball') {
    const pad = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.48, 0.68), new THREE.MeshStandardMaterial({ color: hexColor, emissive: hexColor, emissiveIntensity: 0.16, metalness: 0.2, roughness: 0.42 })));
    pad.position.y = 0.32;
    const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 12), whiteMat); capL.position.set(-1.65, 0.32, 0);
    const capR = capL.clone(); capR.position.x = 1.65;
    g.add(pad, capL, capR);
    g.userData.paddle = g;
  } else if (mode === 'golf') {
    const ball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 16), new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.18, metalness: 0.1 })));
    ball.position.y = 0.42;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    arrow.rotation.x = Math.PI / 2; arrow.position.set(0, 0.44, 1.05);
    g.add(ball, arrow);
  } else {
    // 사람 모델(관절 피벗, 자연스러운 피부·머리·옷 재질). 옷 색이 플레이어 색
    const isSumo = mode === 'sumo';
    const person = buildPerson(hexColor, { build: isSumo ? 'heavy' : 'normal' });
    g.add(person);
    g.userData.limbs = person.userData.limbs;
    const head = person.userData.head;
    const { armR } = person.userData.limbs;
    const fabricMat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

    // 장르별 소품 (머리 소품은 머리 기준 좌표)
    if (isSumo) {
      // 마와시(허리띠)
      const belt = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.09, 8, 24), fabricMat(new THREE.Color(hexColor).lerp(new THREE.Color(0x3b2f25), 0.35))));
      belt.rotation.x = Math.PI / 2; belt.scale.set(1.08, 0.9, 1.6); belt.position.y = 0.86;
      g.add(belt);
    } else if (mode === 'cooking') {
      const linen = fabricMat(0xeeebe4, 0.9);
      const band = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 18), linen)); band.position.y = 0.13;
      const puff = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), linen)); puff.scale.y = 0.75; puff.position.y = 0.27;
      head.add(band, puff);
      const apron = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.55, 18, 1, true, -0.9, 1.8), linen));
      apron.position.set(0, 1.08, 0.015); apron.scale.z = 0.75;
      g.add(apron);
    } else if (mode === 'fishing' || mode === 'farm') {
      const straw = fabricMat(0xc9a86a, 0.95);
      const brim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.025, 24), straw)); brim.position.y = 0.11;
      const crown = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.13, 18), straw)); crown.position.y = 0.18;
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.162, 0.035, 18), fabricMat(0x5a3b28)); ribbon.position.y = 0.135;
      head.add(brim, crown, ribbon);
      if (mode === 'fishing') {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 2.4, 6), new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.5 }));
        rod.position.set(0, -0.6, 1.1); rod.rotation.x = 1.15;
        armR.add(rod);
        person.userData.limbs.holdR = true;
      }
    } else if (sub === 'hockey') {
      const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.6 });
      const stick = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 1.35), wood));
      stick.position.set(0, -0.62, 0.55); stick.rotation.x = 0.55;
      const blade = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.32), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.7 })));
      blade.position.set(0, -0.98, 1.15);
      armR.add(stick, blade);
      const helmet = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.35 })));
      helmet.position.y = 0.01; head.add(helmet);
    } else if (mode === 'paint') {
      const tank = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.48, 14), new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.35, metalness: 0.4 })));
      tank.position.set(0, 1.12, -0.2);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 6, 16), fabricMat(0x2a2622)); strap.position.set(0, 1.18, -0.03); strap.rotation.x = Math.PI / 2; strap.scale.z = 0.7;
      g.add(tank, strap);
    } else if (mode === 'rhythm') {
      const plastic = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.35 });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.016, 8, 18, Math.PI), plastic); arc.position.y = 0.02;
      head.add(arc);
      for (const sx of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14), plastic); cup.rotation.z = Math.PI / 2; cup.position.set(sx * 0.165, 0.0, 0); head.add(cup); }
    } else if (mode === 'defense') {
      const helmet = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0x8a8f93, metalness: 0.75, roughness: 0.38 })));
      helmet.position.y = 0.015; head.add(helmet);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.012, 6, 24), helmet.material); rim.rotation.x = Math.PI / 2; rim.position.y = 0.015; head.add(rim);
    } else if (mode === 'king') {
      const cape = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.85, 1, 4), new THREE.MeshStandardMaterial({ color: new THREE.Color(hexColor).multiplyScalar(0.7), roughness: 0.9, side: THREE.DoubleSide })));
      cape.position.set(0, 1.0, -0.16); cape.rotation.x = 0.12;
      g.add(cape);
    }
  }

  // 머리 위 상태 아이콘(폭탄/요리/화물/공)
  const prop = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0xa16207, emissiveIntensity: 0.22, roughness: 0.5 }),
  );
  prop.position.set(0, 2.2, 0);
  prop.visible = false;
  g.add(prop);
  g.userData.prop = prop;
  return g;
}

/** 3D 꾸미기 장착 (모자 + 발밑 오라 링) */
export function attachCosmetics(root, cosmetics, hatY = 1.72) {
  if (!cosmetics || root.userData.cosmeticsApplied) return;
  root.userData.cosmeticsApplied = true;
  const hat = cosmetics.hat;
  if (hat && hat !== 'none') {
    const hGrp = new THREE.Group();
    hGrp.position.y = hatY;
    if (hat === 'crown') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.24, 6), new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0x854d0e, emissiveIntensity: 0.18, metalness: 0.5, roughness: 0.35 }));
      hGrp.add(band);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), band.material);
        tip.position.set(Math.cos(a) * 0.24, 0.18, Math.sin(a) * 0.24);
        hGrp.add(tip);
      }
    } else if (hat === 'tophat') {
      const dark = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 16), dark);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.48, 14), dark); cyl.position.y = 0.24;
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.08, 14), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 })); rib.position.y = 0.08;
      hGrp.add(brim, cyl, rib);
    } else if (hat === 'halo') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 24), new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xca8a04, emissiveIntensity: 0.45, roughness: 0.35 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.28;
      hGrp.add(ring);
    } else if (hat === 'horns') {
      const red = new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x450a0a, emissiveIntensity: 0.15, roughness: 0.55 });
      for (const sx of [-0.2, 0.2]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.36, 8), red);
        horn.position.set(sx, 0.12, 0); horn.rotation.z = -sx * 2.2;
        hGrp.add(horn);
      }
    } else if (hat === 'headset') {
      const neo = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0e7490, emissiveIntensity: 0.35, roughness: 0.4 });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 16, Math.PI), neo);
      arc.position.y = -0.18;
      hGrp.add(arc);
    } else if (hat === 'wizard') {
      const purp = new THREE.MeshStandardMaterial({ color: 0x6d28d9, emissive: 0x4c1d95, emissiveIntensity: 0.35 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.05, 16), purp);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 12), purp); cone.position.y = 0.36;
      hGrp.add(brim, cone);
    } else if (hat === 'flower') {
      const cols = [0xf472b6, 0xfacc15, 0xfb7185, 0x4ade80, 0x38bdf8];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: cols[i % cols.length], emissive: cols[i % cols.length], emissiveIntensity: 0.3 }));
        fl.position.set(Math.cos(a) * 0.32, 0.04, Math.sin(a) * 0.32);
        hGrp.add(fl);
      }
    }
    root.add(hGrp);
  }

  const aura = cosmetics.aura;
  if (aura && aura !== 'none') {
    const col = cosmetics.auraHex ? parseInt(cosmetics.auraHex.slice(1), 16) : 0xfacc15;
    const auraMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.92, 24),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
    );
    auraMesh.rotation.x = -Math.PI / 2;
    auraMesh.position.y = 0.06;
    root.add(auraMesh);
    root.userData.auraMesh = auraMesh;
    root.userData.auraRainbow = aura === 'rainbow';
  }
}
