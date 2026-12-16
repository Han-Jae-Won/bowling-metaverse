/* 🧙 마법 도서관의 비밀 — 촛불 서재 · 견습 마법사 · 떠도는 망령 · 리치 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'wizard',
  soundKind: 'snake',
  light: 'indoor',
  lightOverride: { sun: 0xb8c4ff, sunI: 0.8, hemiSky: 0xffd8a8, hemiGround: 0x2a1e18, hemiI: 0.45, fog: 0x1a1410, exposure: 1.05 },
  shotColor: 0xc084fc,
  buildEnv({ THREE, scene, canvasTex, shadowed, surf, glow }) {
    // 오래된 나무 마루 + 가운데 마법진(은은한 빛)
    const floorTex = canvasTex(512, 512, surf.planks({ base: [92, 62, 42], n: 10, varied: 0.18 }), { repeat: [6, 6] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const rune = canvasTex(512, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(200,170,255,0.9)'; g.lineWidth = 5;
      for (const r of [230, 200, 120]) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, Math.PI * 2); g.stroke(); }
      g.beginPath(); for (let k = 0; k <= 5; k++) { const a = -Math.PI / 2 + k * (Math.PI * 4 / 5); g[k ? 'lineTo' : 'moveTo'](w / 2 + Math.cos(a) * 200, h / 2 + Math.sin(a) * 200); } g.stroke();
      g.font = '28px serif'; g.fillStyle = 'rgba(200,170,255,0.9)';
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; g.save(); g.translate(w / 2 + Math.cos(a) * 215, h / 2 + Math.sin(a) * 215); g.rotate(a + Math.PI / 2); g.fillText('ᚠᚢᚦᚨᚱᚲᚷᚹ'[k % 8], -8, 8); g.restore(); }
    });
    const circle = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ map: rune, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    circle.rotation.x = -Math.PI / 2; circle.position.y = 0.02; circle.userData.keepLook = true;
    scene.add(circle);
    // 책장: 나무 틀 + 색색의 책등
    const shelfTex = canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#3a2618'; g.fillRect(0, 0, w, h);
      const cols = ['#6a2a24', '#2a3a5a', '#3a4a2a', '#6a5a3a', '#4a2a4a', '#7a6a4a', '#2a2a2a'];
      for (let row = 0; row < 6; row++) {
        const y0 = row * (h / 6) + 10, bh = h / 6 - 18;
        let x = 8;
        while (x < w - 10) { const bw = 8 + Math.random() * 10, hh = bh * (0.75 + Math.random() * 0.25); g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(x, y0 + bh - hh, bw, hh); g.fillStyle = 'rgba(210,180,110,0.5)'; g.fillRect(x + 1, y0 + bh - hh + 6, bw - 2, 2); x += bw + 1; }
        g.fillStyle = '#2a1a10'; g.fillRect(0, y0 + bh, w, 8);
      }
    });
    const side = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.8 });
    const front = new THREE.MeshStandardMaterial({ map: shelfTex, roughness: 0.85 });
    const shelves = [[-12, -8, Math.PI / 2], [12, -8, -Math.PI / 2], [-12, 6, Math.PI / 2], [12, 6, -Math.PI / 2], [-5, -15, 0], [5, -15, 0]];
    for (const [x, z, ry] of shelves) {
      const s = shadowed(new THREE.Mesh(new THREE.BoxGeometry(4.5, 5.5, 1.2), [side, side, side, side, front, side]), true, true);
      s.position.set(x, 2.75, z); s.rotation.y = ry;
      scene.add(s);
    }
    // 촛대(따뜻한 점광원)
    const flames = [];
    const brass = new THREE.MeshStandardMaterial({ color: 0x9a7a48, metalness: 0.85, roughness: 0.35 });
    for (const [x, z] of [[-8, -11], [8, -11], [-8, 10], [8, 10]]) {
      const stand = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.3, 2.2, 10), brass), true, false); stand.position.set(x, 1.1, z);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 10), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 })); candle.position.set(x, 2.4, z);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 8), glow(0xffb050, 3, 0xffe0a0)); fl.position.set(x, 2.72, z);
      const l = new THREE.PointLight(0xffa850, 14, 14, 1.7); l.position.set(x, 2.9, z);
      scene.add(stand, candle, fl, l); flames.push({ l, fl, i: flames.length });
    }
    return (t) => {
      circle.rotation.z = t * 0.05;
      flames.forEach(({ l, fl, i }) => { const f = Math.sin(t * 11 + i * 3) * 0.5 + Math.sin(t * 27 + i) * 0.3; l.intensity = 14 + f * 3; fl.scale.y = 1 + f * 0.2; });
    };
  },
  buildHero({ THREE, col, wrapPerson, cloth, glow }) {
    // 견습 마법사: 플레이어 색 로브, 뾰족 모자, 지팡이
    const { g, p, head, limbs } = wrapPerson(col, 0.84, {});
    const robeCol = new THREE.Color(col).lerp(new THREE.Color(0x3a3040), 0.3).getHex();
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.95, 18, 1, true), new THREE.MeshStandardMaterial({ color: robeCol, roughness: 0.9, side: THREE.DoubleSide }));
    robe.position.y = 0.5; p.add(robe);
    const hatMat = cloth(robeCol);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.02, 24), hatMat); brim.position.y = 0.1;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.42, 18), hatMat); cone.position.set(0, 0.3, -0.02); cone.rotation.x = -0.15;
    head.add(brim, cone);
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.5, 8), cloth(0x5a3e28, 0.7)); staff.position.set(0, -0.6, 0.02);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), glow(0xc8a0ff, 2, 0x302040)); gem.position.set(0, 0.17, 0.02);
    limbs.armR.add(staff, gem);
    return g;
  },
  buildEnemy({ THREE }) {
    // 망령: 반투명 천이 흘러내리는 형체
    const g = new THREE.Group();
    const geo = new THREE.ConeGeometry(0.38, 1.1, 16, 6, true);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < -0.4) pos.setY(i, y + Math.sin(pos.getX(i) * 12) * 0.06); }
    geo.computeVertexNormals();
    const shroud = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xa8b4c8, emissive: 0x6a7aa8, emissiveIntensity: 0.35, roughness: 0.9, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    shroud.rotation.x = Math.PI; shroud.position.y = 0.85;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), shroud.material); hood.position.y = 1.35;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), new THREE.MeshBasicMaterial({ color: 0x0a0a10 })); face.position.set(0, 1.33, 0.1);
    g.add(shroud, hood, face);
    g.userData.tick = (t) => { shroud.position.y = 0.85 + Math.sin(t * 2.5 + g.id) * 0.08; hood.position.y = shroud.position.y + 0.5; face.position.y = hood.position.y - 0.02; };
    return g;
  },
  buildBoss({ THREE, shadowed, glow, metal }) {
    // 리치: 낡은 로브, 해골, 떠다니는 마법서
    const g = new THREE.Group();
    const robe = shadowed(new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.8, 20, 4, true), new THREE.MeshStandardMaterial({ color: 0x2a2232, roughness: 0.95, side: THREE.DoubleSide })), true, true);
    robe.position.y = 1.5;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), new THREE.MeshStandardMaterial({ color: 0xd8ceb8, roughness: 0.6 })); skull.scale.set(0.9, 1.05, 1); skull.position.y = 3.05;
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), glow(0xb070ff, 3, 0x200030)); e.position.set(sx * 0.14, 3.08, 0.35); g.add(e); }
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.16, 8, 1, true), metal(0x6a5a3a, 0.45)); crown.position.y = 3.38;
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.45), new THREE.MeshStandardMaterial({ color: 0x4a2a24, roughness: 0.7 }));
    g.add(robe, skull, crown, book);
    g.userData.tick = (t) => { book.position.set(Math.cos(t) * 1.6, 2.2 + Math.sin(t * 2) * 0.2, Math.sin(t) * 1.6); book.rotation.y = -t; };
    return g;
  },
  buildItem({ THREE, glow }) {
    // 고서
    const g = new THREE.Group();
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.38), new THREE.MeshStandardMaterial({ color: 0x5a2a24, roughness: 0.7 }));
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.34), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 })); pages.position.x = 0.02;
    const sigil = new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), glow(0xd8b060, 1.5, 0x403010)); sigil.rotation.x = -Math.PI / 2; sigil.position.y = 0.065;
    g.add(cover, pages, sigil);
    return g;
  },
});
