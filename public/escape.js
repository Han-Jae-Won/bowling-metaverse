/* 🌋 화산섬 대탈출 — 현무암 대지 · 탐험가 · 용암 바위 괴물 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'escape',
  soundKind: 'tank',
  light: 'dusk',
  lightOverride: { sky: [0x8a4a30, 0x4a2a24, 0x1a1214], fog: 0x3a221c, fogDensity: 0.02, sun: 0xffb27a, sunI: 2.2, hemiSky: 0xd8a080, hemiGround: 0x3a1a10, hemiI: 0.6, exposure: 1.0 },
  shotColor: 0x38bdf8,
  buildEnv({ THREE, scene, canvasTex, shadowed, surf, lumpy, glow }) {
    // 현무암 바닥: 검은 돌 + 빛나는 용암 균열(발광 맵)
    const cracks = [];
    for (let i = 0; i < 7; i++) { const pts = []; let x = Math.random() * 512, y = Math.random() * 512; for (let j = 0; j < 9; j++) { pts.push([x, y]); x += (Math.random() - 0.5) * 70; y += (Math.random() - 0.5) * 70; } cracks.push(pts); }
    const drawCracks = (g, col, wd) => { g.strokeStyle = col; g.lineWidth = wd; g.lineJoin = 'round'; for (const pts of cracks) { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } };
    const map = canvasTex(512, 512, (g, w, h) => { surf.dirt({ base: '#3a3432' })(g, w, h); drawCracks(g, '#1a1412', 9); drawCracks(g, '#c8501a', 3); }, { repeat: [4, 4] });
    const emi = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'blur(3px)'; drawCracks(g, '#ff6a1a', 6); g.filter = 'none'; drawCracks(g, '#ffb040', 2); }, { repeat: [4, 4] });
    const lavaMat = new THREE.MeshStandardMaterial({ map, emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.92 });
    lavaMat.userData.glow = true;
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(36, 36), lavaMat), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const outer = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.dirt({ base: '#2e2a28' }), { repeat: [14, 14] }), roughness: 0.95 })), false, true);
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.03; scene.add(outer);
    // 화산: 울퉁불퉁한 원뿔 + 분화구 빛 + 연기 기둥
    const rockMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.dirt({ base: '#4a3c36' }), { repeat: [4, 3] }), roughness: 0.95 });
    const cone = shadowed(new THREE.Mesh(lumpy(new THREE.CylinderGeometry(2.6, 11, 13, 32, 8, true), 0.05, 0.5, 2), rockMat), true, true);
    cone.position.set(0, 6.4, -26);
    const crater = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), glow(0xff5a1a, 2.4, 0x401000)); crater.rotation.x = -Math.PI / 2; crater.position.set(0, 12.8, -26);
    const glowL = new THREE.PointLight(0xff5a1a, 60, 40, 1.4); glowL.position.set(0, 14, -22);
    scene.add(cone, crater, glowL);
    const smoke = [];
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.6 + i * 0.3, 12, 10), new THREE.MeshStandardMaterial({ color: 0x3a3436, roughness: 1, transparent: true, opacity: 0.5 - i * 0.04, depthWrite: false }));
      puff.position.set(Math.sin(i) * 1.2, 14 + i * 1.8, -26 - i * 0.5); scene.add(puff); smoke.push(puff);
    }
    // 흩어진 바위
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 10;
      const rk = shadowed(new THREE.Mesh(lumpy(new THREE.DodecahedronGeometry(0.8 + Math.random(), 2), 0.18, 1.6, i), rockMat), true, true);
      rk.position.set(Math.cos(a) * r, 0.3, Math.sin(a) * r); scene.add(rk);
    }
    return (t) => {
      glowL.intensity = 55 + Math.sin(t * 5) * 10;
      lavaMat.emissiveIntensity = 0.6 + Math.sin(t * 1.7) * 0.15;
      smoke.forEach((p, i) => { p.position.x = Math.sin(t * 0.3 + i) * 1.5; });
    };
  },
  buildHero({ THREE, col, wrapPerson, cloth }) {
    // 탐험가: 사파리 모자, 배낭
    const { g, p, head } = wrapPerson(col, 0.84, { pants: 0x6a5e48 });
    const khaki = cloth(0xb8a47a);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.02, 24), khaki); brim.position.y = 0.08;
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), khaki); crown.position.y = 0.06;
    head.add(brim, crown);
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.2), cloth(0x4a4a3a)); pack.position.set(0, 1.18, -0.22);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 10), cloth(0x7a3a2a)); roll.rotation.z = Math.PI / 2; roll.position.set(0, 1.44, -0.22);
    p.add(pack, roll);
    return g;
  },
  buildEnemy({ THREE, kind, shadowed, lumpy, glow }) {
    // 용암 바위 괴물: 검은 바위 껍질 사이로 붉은 빛
    const g = new THREE.Group();
    const big = kind === 'heavy';
    const r = big ? 0.68 : 0.48;
    const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.92, 16, 12), glow(0xff5a1a, 1.8, 0x401000));
    const shell = shadowed(new THREE.Mesh(lumpy(new THREE.DodecahedronGeometry(r, 1), 0.22, 3.2, Math.random() * 10), new THREE.MeshStandardMaterial({ color: 0x2a2422, roughness: 0.9, flatShading: true })), true, true);
    core.position.y = shell.position.y = r + 0.05;
    g.add(core, shell);
    g.userData.tick = (t) => { shell.rotation.y = t * 0.8; };
    return g;
  },
  buildBoss({ THREE }) { return new THREE.Group(); },
  buildItem({ THREE, kind, glow, metal, cloth }) {
    if (kind === 'beacon') {
      // 구조 신호기
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 12), metal(0x5a5e62));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), glow(0x7dd3fc, 2, 0x103040)); lamp.position.y = 0.24;
      g.add(base, lamp);
      return g;
    }
    // 물통
    const g = new THREE.Group();
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 14), cloth(0x3a5a6a, 0.5));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10), cloth(0xa83a32, 0.6)); cap.position.y = 0.29;
    g.add(can, cap);
    return g;
  },
});
