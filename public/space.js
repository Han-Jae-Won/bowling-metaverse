/* 🚀 은하 방위대 — 달 표면 위 궤도 전투 · 전투기 · 침략 드론 · 모선 보스 */
import { createStoryViewer } from './story-viewer.js';

function fighter(THREE, col, metal) {
  const g = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.7, roughness: 0.35 });
  const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color(col).lerp(new THREE.Color(0x8a8f94), 0.35), metalness: 0.4, roughness: 0.45 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.5, 12), hull); body.rotation.x = Math.PI / 2; body.position.y = 0.7;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 12), hull); nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.7, 1.0);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1c2630, metalness: 0.3, roughness: 0.05 }));
  canopy.scale.set(1, 0.8, 1.8); canopy.position.set(0, 0.82, 0.3);
  const wingShape = new THREE.Shape(); wingShape.moveTo(0, 0.4); wingShape.lineTo(1.0, -0.3); wingShape.lineTo(1.0, -0.5); wingShape.lineTo(0, -0.5);
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.04, bevelEnabled: false });
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(wingGeo, paint); w.rotation.x = Math.PI / 2; w.scale.x = sx; w.position.set(0, 0.72, -0.1); g.add(w);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.35, 0.3), paint); fin.position.set(sx * 0.2, 0.92, -0.6); fin.rotation.z = sx * 0.3; g.add(fin);
  }
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.18, 12, 1, true), metal(0x4a4c50, 0.5)); nozzle.rotation.x = Math.PI / 2; nozzle.position.set(0, 0.7, -0.82);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.5, 12), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.75 }));
  flame.rotation.x = -Math.PI / 2; flame.position.set(0, 0.7, -1.12); flame.material.userData.glow = true;
  g.add(body, nose, canopy, nozzle, flame);
  g.userData.tick = (t) => { flame.scale.y = 0.8 + Math.random() * 0.5; };
  return g;
}

createStoryViewer({
  kind: 'space',
  soundKind: 'tank',
  light: 'night',
  lightOverride: { sky: [0x0a0d14, 0x04060a, 0x000000], fog: 0x05070b, fogDensity: 0.008, sun: 0xf4f0e8, sunI: 2.6, sunDir: [0.7, 0.55, 0.3], hemiSky: 0x3a4a6a, hemiGround: 0x1a1a1a, hemiI: 0.35, exposure: 1.1 },
  shotColor: 0x7dd3fc,
  buildEnv({ THREE, scene, canvasTex, shadowed, surf, lumpy }) {
    // 달 표면(회색 레골리스 + 크레이터)
    const regolith = canvasTex(512, 512, (g, w, h) => {
      surf.dirt({ base: '#7a7874' })(g, w, h);
      for (let i = 0; i < 26; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 30;
        g.fillStyle = 'rgba(40,40,40,0.18)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        g.strokeStyle = 'rgba(220,220,215,0.35)'; g.lineWidth = 2; g.beginPath(); g.arc(x - 1, y - 1, r, Math.PI, Math.PI * 1.8); g.stroke();
      }
    }, { repeat: [6, 6] });
    const ground = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: regolith, roughness: 0.97 })), false, true);
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4;
    scene.add(ground);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, r = 17 + Math.random() * 14;
      const rock = shadowed(new THREE.Mesh(lumpy(new THREE.DodecahedronGeometry(0.6 + Math.random() * 1.4, 2), 0.2, 1.6, i), new THREE.MeshStandardMaterial({ color: 0x5e5c58, roughness: 0.95 })), true, true);
      rock.position.set(Math.cos(a) * r, -0.2, Math.sin(a) * r); scene.add(rock);
    }
    // 하늘의 행성(지구 같은 푸른 행성)
    const planet = new THREE.Mesh(new THREE.SphereGeometry(10, 40, 30), new THREE.MeshStandardMaterial({ map: canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#284a78'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${90 + Math.random() * 40 | 0},${110 + Math.random() * 30 | 0},70,0.8)`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 40, 6 + Math.random() * 20, Math.random() * 3, 0, 7); g.fill(); }
      for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(240,240,240,0.45)'; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 50, 2 + Math.random() * 6, 0, 0, 7); g.fill(); }
    }), roughness: 0.9, fog: false }));
    planet.material.fog = false;
    planet.position.set(-40, 24, -70);
    scene.add(planet);
    return (t) => { planet.rotation.y = t * 0.01; };
  },
  buildHero({ THREE, col, metal }) {
    const g = fighter(THREE, col, metal);
    g.userData.hatY = 1.0; g.userData.labelY = 1.5;
    return g;
  },
  buildEnemy({ THREE, kind, metal, glow }) {
    const g = new THREE.Group();
    const drone = kind === 'drone';
    const shell = new THREE.MeshStandardMaterial({ color: drone ? 0x4a4440 : 0x5a5e62, metalness: 0.75, roughness: 0.4 });
    const body = new THREE.Mesh(drone ? new THREE.SphereGeometry(0.42, 18, 12) : new THREE.CylinderGeometry(0.55, 0.65, 0.35, 8), shell);
    body.position.y = 0.7; if (drone) body.scale.y = 0.6;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glow(0xff4a3a, 2.2, 0x400000)); eye.position.set(0, 0.7, drone ? 0.4 : 0.6);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.55), metal(0x3a3c3e)); leg.position.set(Math.cos(a) * 0.45, 0.6, Math.sin(a) * 0.45); leg.rotation.y = -a; g.add(leg); }
    g.add(body, eye);
    return g;
  },
  buildBoss({ THREE, shadowed, metal, glow }) {
    // 모선: 두꺼운 원반 + 회전 고리 + 붉은 핵
    const g = new THREE.Group();
    const hull = new THREE.MeshStandardMaterial({ color: 0x4e5054, metalness: 0.8, roughness: 0.38 });
    const disc = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.6, 0.7, 32), hull), true, true); disc.position.y = 1.2;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), metal(0x6a6e72, 0.3)); dome.position.y = 1.55;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.14, 10, 48), metal(0x8a8e92, 0.3)); ring.rotation.x = Math.PI / 2; ring.position.y = 1.2;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.45, 18, 12), glow(0xff5030, 2.6, 0x401000)); core.position.y = 0.8;
    const lights = [];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; const l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), glow(0xffd090, 2, 0x402000)); l.position.set(Math.cos(a) * 2.42, 1.2, Math.sin(a) * 2.42); g.add(l); lights.push(l); }
    g.add(disc, dome, ring, core);
    g.userData.tick = (t) => { ring.rotation.z = t * 0.6; };
    return g;
  },
  buildItem({ THREE, glow, metal }) {
    // 에너지 셀
    const g = new THREE.Group();
    const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 14), glow(0x7dd3fc, 1.2, 0x0a2030));
    const capA = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 14), metal()); capA.position.y = 0.24;
    const capB = capA.clone(); capB.position.y = -0.24;
    g.add(cell, capA, capB);
    return g;
  },
});
