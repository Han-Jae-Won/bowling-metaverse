/* 🌃 네온 시티 해커 — 비 젖은 밤거리 · 해커 · 보안 드론 · 메인프레임 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'cyber',
  soundKind: 'tank',
  light: 'night',
  lightOverride: { fog: 0x0c0e16, fogDensity: 0.02, sky: [0x1a1a2a, 0x0a0a14, 0x020206] },
  shotColor: 0x06b6d4,
  buildEnv({ THREE, scene, canvasTex, shadowed, surf, glow }) {
    // 비에 젖은 아스팔트(낮은 거칠기로 반사) + 바랜 차선
    const tex = canvasTex(1024, 1024, (g, w, h) => {
      surf.asphalt({ base: '#2a2b2e' })(g, w, h);
      g.fillStyle = 'rgba(200,200,190,0.35)'; for (let y = 0; y < h; y += 90) g.fillRect(w / 2 - 5, y, 10, 50);
    }, { repeat: [2, 2] });
    const wetRough = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 30; i++) { const x = Math.random() * w, y = Math.random() * h, r = 10 + Math.random() * 40; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(10,10,10,0.9)'); gr.addColorStop(1, 'rgba(10,10,10,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); } }, { repeat: [4, 4], srgb: false });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: tex, roughnessMap: wetRough, roughness: 0.7, metalness: 0.1 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    // 빌딩: 콘크리트 + 불 켜진 창 + 세로 간판(적당한 네온)
    const signCols = [0x3ad0e0, 0xe060c0, 0xf0a040, 0x60e0a0];
    const winTex = canvasTex(128, 256, (g, w, h) => {
      surf.concrete({ base: '#3a3c40', seams: 0 })(g, w, h);
      for (let y = 10; y < h - 10; y += 18) for (let x = 8; x < w - 8; x += 16) { const lit = Math.random() < 0.3; g.fillStyle = lit ? `rgb(${200 + Math.random() * 50 | 0},${170 + Math.random() * 50 | 0},${120 + Math.random() * 60 | 0})` : '#15171a'; g.fillRect(x, y, 10, 11); }
    });
    const bMat = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: 0x7a6a50, emissiveIntensity: 0.7, roughness: 0.7 });
    bMat.userData.glow = true;
    const spots = [[-15, -15, 14], [-8, -17, 10], [1, -18, 16], [9, -16, 12], [16, -14, 15], [-17, 2, 9], [17, 3, 11], [-17, 12, 12], [17, 13, 8]];
    spots.forEach(([x, z, h], i) => {
      const b = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5, h, 5), bMat), true, true);
      b.position.set(x, h / 2, z); scene.add(b);
      if (i % 2 === 0) {
        const c = signCols[i % 4];
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.6, 0.9), glow(c, 1.4, 0x111111));
        sign.position.set(x + (x > 0 ? -2.65 : 2.65), 4 + (i % 3), z + 1.5); scene.add(sign);
        const l = new THREE.PointLight(c, 10, 9, 1.8); l.position.set(sign.position.x + (x > 0 ? -1 : 1), sign.position.y, sign.position.z); scene.add(l);
      }
    });
    // 비
    const n = 1400, pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 44, y = Math.random() * 18, z = (Math.random() - 0.5) * 44; pos.set([x, y, z, x + 0.05, y - 0.5, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x8a9ab0, transparent: true, opacity: 0.35 }));
    scene.add(rain);
    return (t, dt) => { rain.position.y = -((t * 14) % 18); };
  },
  buildHero({ THREE, col, wrapPerson, cloth, glow }) {
    // 해커: 후드 재킷, 고글(플레이어 색 빛)
    const { g, p, head } = wrapPerson(0x2a2c32, 0.84, { pants: 0x1c1d22 });
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12, Math.PI * 0.15, Math.PI * 1.7, 0, Math.PI * 0.75), cloth(0x2a2c32));
    hood.rotation.y = Math.PI; hood.position.set(0, 0.0, -0.02); head.add(hood);
    const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.04), glow(col, 1.6, 0x111111)); goggles.position.set(0, 0.03, 0.14); head.add(goggles);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.02), glow(col, 1.0, 0x111111)); stripe.position.set(0.12, 1.2, 0.15); p.add(stripe);
    return g;
  },
  buildEnemy({ THREE, metal, glow }) {
    // 보안 드론: 둥근 몸체 + 프로펠러 4개 + 붉은 렌즈
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 12), new THREE.MeshStandardMaterial({ color: 0xd8dad8, metalness: 0.3, roughness: 0.35 }));
    body.scale.y = 0.6; body.position.y = 0.9;
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), glow(0xff3a3a, 2, 0x200000)); lens.position.set(0, 0.86, 0.28);
    g.add(body, lens);
    const props = [];
    for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.6), metal(0x3a3c3e)); arm.position.set(x / 2, 0.92, z / 2); arm.rotation.y = Math.atan2(x, z); g.add(arm);
      const prop = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.01, 0.05), metal(0x2a2a2a)); prop.position.set(x, 0.97, z); g.add(prop); props.push(prop);
    }
    g.userData.tick = (t) => props.forEach((p) => { p.rotation.y = t * 40; });
    return g;
  },
  buildBoss({ THREE, shadowed, metal, glow }) {
    // 메인프레임: 서버 랙 기둥, 깜빡이는 표시등
    const g = new THREE.Group();
    const rack = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 2.2), metal(0x2a2c30, 0.4)), true, true); rack.position.y = 1.7;
    const leds = [];
    for (let s = 0; s < 4; s++) for (let r = 0; r < 10; r++) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.02), glow(r % 3 ? 0x40e080 : 0xff5a3a, 1.5, 0x111111));
      const a = (s / 4) * Math.PI * 2;
      led.position.set(Math.sin(a) * 1.11 + Math.cos(a) * (-0.6 + (r % 5) * 0.3), 0.6 + Math.floor(r / 5) * 1.3 + (r % 2) * 0.2, Math.cos(a) * 1.11 - Math.sin(a) * (-0.6 + (r % 5) * 0.3));
      led.rotation.y = a; g.add(led); leds.push(led);
    }
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.6, 18), glow(0xff3a5a, 2, 0x200008)); core.position.y = 3.7;
    g.add(rack, core);
    g.userData.tick = (t) => leds.forEach((l, i) => { l.visible = Math.sin(t * 6 + i * 2.3) > -0.4; });
    return g;
  },
  buildItem({ THREE, glow, metal }) {
    // 데이터 칩
    const g = new THREE.Group();
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), new THREE.MeshStandardMaterial({ color: 0x1e2a22, roughness: 0.5 }));
    const die = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.2), glow(0x3ad0e0, 1.4, 0x102020)); die.position.y = 0.045;
    for (let i = 0; i < 6; i++) for (const sz of [-1, 1]) { const pin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.08), metal(0xc8a050, 0.3)); pin.position.set(-0.17 + i * 0.068, -0.02, sz * 0.25); g.add(pin); }
    g.add(chip, die);
    return g;
  },
});
