/* 🧟 좀비 편의점 사수 — 밤 거리 · 생존자 · 좀비 · 거대 변종 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'zombie',
  soundKind: 'tank',
  light: 'night',
  lightOverride: { fog: 0x0e1216, fogDensity: 0.016 },
  shotColor: 0xfbbf24,
  buildEnv({ THREE, scene, canvasTex, shadowed, surf, glow, metal }) {
    // 갈라진 아스팔트 교차로(바랜 노란 차선)
    const tex = canvasTex(1024, 1024, (g, w, h) => {
      surf.asphalt({ base: '#38393b' })(g, w, h);
      g.fillStyle = 'rgba(190,160,70,0.55)';
      for (let y = 0; y < h / 2 - 40; y += 70) g.fillRect(w / 2 - 6, y, 12, 40);
      for (let x = 0; x < w / 2 - 40; x += 70) g.fillRect(x, h / 2 - 6, 40, 12);
      g.strokeStyle = 'rgba(15,15,15,0.6)'; g.lineWidth = 1.5;
      for (let i = 0; i < 14; i++) { let x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 10; j++) { x += (Math.random() - 0.5) * 40; y += (Math.random() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
    }, { repeat: [2, 2] });
    const road = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(36, 36), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 })), false, true);
    road.rotation.x = -Math.PI / 2;
    scene.add(road);
    const walk = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.concrete({ base: '#55534e', seams: 6 }), { repeat: [14, 14] }), roughness: 0.9 })), false, true);
    walk.rotation.x = -Math.PI / 2; walk.position.y = -0.03; scene.add(walk);
    // 편의점: 벽돌 건물, 밝은 유리창, 간판
    const store = new THREE.Group();
    const brick = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.tiles({ a: '#7a5a4a', grout: '#4a3a32', n: 8 }), { repeat: [4, 2] }), roughness: 0.9 });
    const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(10, 4.2, 3), brick), true, true); body.position.y = 2.1;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.2), glow(0xfff0cc, 1.1, 0xe8e0c8)); win.position.set(0, 1.5, 1.51);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(6, 0.8, 0.2), glow(0x6fd08a, 1.2, 0x2a5a3a)); sign.position.set(0, 3.6, 1.6);
    store.add(body, win, sign);
    store.position.set(0, 0, -14.8);
    const shopLight = new THREE.PointLight(0xfff0cc, 30, 18, 1.6); shopLight.position.set(0, 2.5, -12);
    scene.add(store, shopLight);
    // 가로등 2개, 버려진 차
    const pole = metal(0x4a4c4f, 0.5);
    for (const sx of [-13, 13]) {
      const p = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6, 8), pole), true, false); p.position.set(sx, 3, 9);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.08), pole); arm.position.set(sx - Math.sign(sx) * 0.7, 6, 9);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), glow(0xffc98a, 2.2, 0xffe0b0)); lamp.position.set(sx - Math.sign(sx) * 1.3, 5.9, 9);
      const l = new THREE.SpotLight(0xffc98a, 60, 18, 0.9, 0.6, 1.5); l.position.copy(lamp.position); l.target.position.set(lamp.position.x, 0, 9); l.castShadow = false;
      scene.add(p, arm, lamp, l, l.target);
    }
    const car = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: 0x5a6a72, roughness: 0.45, metalness: 0.5 });
    const cb = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2, 0.7, 4.2), paint), true, true); cb.position.y = 0.7;
    const cab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 2.2), new THREE.MeshStandardMaterial({ color: 0x222a2e, roughness: 0.1, metalness: 0.6 })), true, false); cab.position.set(0, 1.3, -0.2);
    car.add(cb, cab);
    for (const [x, z] of [[-1, 1.3], [1, 1.3], [-1, -1.3], [1, -1.3]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 14), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 })); w.rotation.z = Math.PI / 2; w.position.set(x, 0.36, z); car.add(w); }
    car.position.set(14.5, 0, -4); car.rotation.y = 0.3;
    scene.add(car);
  },
  buildHero({ THREE, col, wrapPerson, metal, cloth }) {
    const { g, p, head, limbs } = wrapPerson(col, 0.84, { pants: 0x3a3f47 });
    // 조끼 + 모자 + 총
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.42, 14), cloth(0x4a4a3a));
    vest.scale.z = 0.72; vest.position.y = 1.2; p.add(vest);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), cloth(new THREE.Color(col).multiplyScalar(0.7).getHex()));
    cap.position.y = 0.03; head.add(cap);
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.12), cap.material); bill.position.set(0, 0.04, 0.19); head.add(bill);
    const gun = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.6), metal(0x2a2c2e, 0.45)); barrel.position.z = 0.2;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.25), cloth(0x4a3626)); stock.position.z = -0.15;
    gun.add(barrel, stock); gun.position.set(0, -0.6, 0.08); gun.rotation.x = 1.45;
    limbs.armR.add(gun);
    limbs.holdR = true; limbs.holdL = true;
    return g;
  },
  buildEnemy({ THREE, kind, wrapPerson }) {
    const heavy = kind === 'heavy';
    const shirts = [0x6a6660, 0x5a4e44, 0x4a5560, 0x6e5a5a];
    const { g, head } = wrapPerson(shirts[(Math.random() * 4) | 0], heavy ? 1.05 : 0.82, { build: heavy ? 'heavy' : 'normal', skin: heavy ? 0x6e7a58 : 0x8a9670, hair: 0x2a2620, pants: 0x34302b });
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.01), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xaa2200, emissiveIntensity: 1.2 }));
    eyes.position.set(0, 0.02, 0.15); head.add(eyes);
    head.rotation.z = 0.25;
    g.userData.zombieArms = true;
    return g;
  },
  buildBoss({ THREE, wrapPerson }) {
    // 거대 변종: 근육질, 혹이 난 등
    const { g, p } = wrapPerson(0x4a4038, 1.9, { build: 'heavy', skin: 0x5e6b4a, hair: 0x1a1612, pants: 0x2a2622 });
    for (let i = 0; i < 5; i++) {
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.12 + Math.random() * 0.08, 10, 8), new THREE.MeshStandardMaterial({ color: 0x7a5a50, roughness: 0.6 }));
      bump.position.set((Math.random() - 0.5) * 0.5, 1.1 + Math.random() * 0.4, -0.25); p.add(bump);
    }
    g.userData.zombieArms = true;
    return g;
  },
  buildItem({ THREE, metal }) {
    // 구급상자
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.36), new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.5 }));
    const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.37), new THREE.MeshStandardMaterial({ color: 0xa83a32, roughness: 0.6 })); crossA.position.y = 0.0;
    const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.37), crossA.material);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI), metal()); handle.position.y = 0.16;
    g.add(box, crossA, crossB, handle);
    return g;
  },
});
