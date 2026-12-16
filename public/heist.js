/* 💎 한밤의 박물관 대도 — 대리석 전시실 · 도둑 · 경비원 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'heist',
  soundKind: 'raccoon',
  light: 'indoor',
  lightOverride: { sun: 0xc8d4ff, sunI: 0.9, hemiSky: 0x9fb0d8, hemiGround: 0x2a2a30, hemiI: 0.45, fog: 0x15171d, exposure: 1.0 },
  shotColor: 0x94a3b8,
  buildEnv({ THREE, scene, canvasTex, shadowed, surf, glow, metal }) {
    // 대리석 바닥(체크 타일)
    const marble = canvasTex(512, 512, (g, w, h) => {
      surf.tiles({ a: '#9e968a', b: '#5e5650', n: 4, grout: '#6a645c', gw: 2 })(g, w, h);
      g.strokeStyle = 'rgba(120,110,100,0.25)'; g.lineWidth = 1;
      for (let i = 0; i < 40; i++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 6; j++) { x += (Math.random() - 0.3) * 40; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
    }, { repeat: [7, 7] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshStandardMaterial({ map: marble, roughness: 0.3, metalness: 0.0 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    // 벽(뒤·양옆) + 그림 액자
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x5a3a36, roughness: 0.85 });
    const wainscot = new THREE.MeshStandardMaterial({ map: canvasTex(64, 256, surf.planks({ base: [70, 48, 34], n: 3 })), roughness: 0.5 });
    for (const [x, z, ry, len] of [[0, -17, 0, 34], [-17, 0, Math.PI / 2, 34], [17, 0, -Math.PI / 2, 34]]) {
      const w = shadowed(new THREE.Mesh(new THREE.BoxGeometry(len, 6, 0.4), wallMat), false, true); w.position.set(x, 3, z); w.rotation.y = ry; scene.add(w);
      const wb = new THREE.Mesh(new THREE.BoxGeometry(len, 1.2, 0.45), wainscot); wb.position.set(x, 0.6, z); wb.rotation.y = ry; scene.add(wb);
    }
    const frameMat = metal(0xb08a48, 0.35);
    const arts = ['#4a5d7a', '#7a5a3a', '#3a5a4a'];
    arts.forEach((c, i) => {
      const x = -9 + i * 9;
      const fr = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 0.12), frameMat); fr.position.set(x, 3.4, -16.7);
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshStandardMaterial({ map: canvasTex(128, 96, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); for (let k = 0; k < 30; k++) { g.fillStyle = `hsla(${(Math.random() * 60 + 20) | 0},30%,${(Math.random() * 40 + 30) | 0}%,.5)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 20, 0, 7); g.fill(); } }), roughness: 0.7 }));
      pic.position.set(x, 3.4, -16.63);
      const spot = new THREE.SpotLight(0xffe2b8, 25, 9, 0.5, 0.5, 1.5); spot.position.set(x, 6, -14); spot.target = pic;
      scene.add(fr, pic, spot);
    });
    // 전시대(유리 상자 + 받침)
    for (const [x, z] of [[-6, -5], [6, -5], [-6, 4], [6, 4]]) {
      const ped = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), new THREE.MeshStandardMaterial({ color: 0xe2ddd2, roughness: 0.4 })), true, true);
      ped.position.set(x, 0.55, z);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 1.2), new THREE.MeshStandardMaterial({ color: 0xcfe0e8, roughness: 0.05, transparent: true, opacity: 0.18 }));
      glass.position.set(x, 1.55, z); glass.userData.keepLook = true;
      const vase = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.18, 0.02], [0.25, 0.2], [0.12, 0.45], [0.16, 0.6]].map(([a, b]) => new THREE.Vector2(a, b)), 18), new THREE.MeshStandardMaterial({ color: 0x3a5a7a, roughness: 0.25 }));
      vase.position.set(x, 1.12, z);
      scene.add(ped, glass, vase);
    }
    // 보안 레이저 표시등
    const red = glow(0xff3030, 2, 0x401010);
    for (const x of [-16.6, 16.6]) for (const z of [-8, 0, 8]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), red); l.position.set(x, 1.4, z); scene.add(l); }
  },
  buildHero({ THREE, col, wrapPerson, cloth }) {
    // 검은 옷 도둑: 비니, 눈가리개(플레이어 색), 자루
    const { g, p, head } = wrapPerson(0x22252a, 0.84, { pants: 0x1c1e22 });
    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), cloth(0x1a1b1e));
    beanie.position.y = 0.02; head.add(beanie);
    const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.05, 18, 1, true), cloth(col, 0.7)); mask.position.y = 0.02; mask.material.side = THREE.DoubleSide; head.add(mask);
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), cloth(0x8a7a5a, 0.95)); sack.scale.set(1, 1.1, 0.8); sack.position.set(0, 1.25, -0.24); p.add(sack);
    return g;
  },
  buildEnemy({ THREE, wrapPerson, cloth, metal }) {
    // 경비원: 남색 제복, 모자, 손전등 + 빛 원뿔
    const { g, head, limbs } = wrapPerson(0x2c3a52, 0.86, { pants: 0x1e2838 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.08, 16), cloth(0x1e2838)); cap.position.y = 0.12; head.add(cap);
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.1), cloth(0x111111, 0.4)); bill.position.set(0, 0.09, 0.17); head.add(bill);
    const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 10), metal(0x2a2a2a)); torch.rotation.x = Math.PI / 2; torch.position.set(0, -0.6, 0.08);
    limbs.armR.add(torch); limbs.holdR = true;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 2.4, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
    );
    cone.rotation.x = -Math.PI / 2; cone.position.set(0, 0.55, 1.5);
    g.add(cone);
    return g;
  },
  buildBoss({ THREE }) { return new THREE.Group(); },
  buildItem({ THREE, kind }) {
    const isDia = kind === 'diamond';
    if (isDia) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), new THREE.MeshPhysicalMaterial({ color: 0xe8f4ff, roughness: 0.02, metalness: 0, transmission: 0.6, thickness: 0.4, ior: 2.4, emissive: 0x6aa8d8, emissiveIntensity: 0.25 }));
      m.scale.y = 1.2; m.userData.keepLook = true;
      return m;
    }
    const g = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.24), new THREE.MeshStandardMaterial({ color: 0xd4a84a, metalness: 0.95, roughness: 0.22 }));
    const bar2 = bar.clone(); bar2.position.set(0.1, 0.16, 0); bar2.rotation.y = 0.3;
    g.add(bar, bar2);
    return g;
  },
});
