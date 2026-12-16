/* ⚔️ 왕국의 마지막 기사 — 해 질 녘 성채 안뜰 · 기사 · 고블린 · 흑룡 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'knight',
  soundKind: 'tank',
  light: 'dusk',
  shotColor: 0xfde047,
  buildEnv({ THREE, scene, canvasTex, shadowed, surf, glow }) {
    // 돌길 안뜰 + 바깥 풀밭
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(36, 36), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.cobble({ base: '#7d766b' }), { repeat: [10, 10] }), roughness: 0.9 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const meadow = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.grass({ dry: 0.5 }), { repeat: [20, 20] }), roughness: 0.95 })), false, true);
    meadow.rotation.x = -Math.PI / 2; meadow.position.y = -0.03;
    scene.add(meadow);
    // 성벽(뒤쪽) + 흉벽
    const stone = new THREE.MeshStandardMaterial({ map: canvasTex(512, 256, surf.tiles({ a: '#8a8276', grout: '#4f4a42', n: 8, stone: true }), { repeat: [6, 1] }), roughness: 0.92 });
    const wall = shadowed(new THREE.Mesh(new THREE.BoxGeometry(40, 5, 1.6), stone), true, true);
    wall.position.set(0, 2.5, -19);
    scene.add(wall);
    for (let x = -19; x <= 19; x += 2) {
      const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1, 0.9, 1.6), stone), true, false);
      m.position.set(x, 5.45, -19); scene.add(m);
    }
    for (const sx of [-20, 20]) {
      const tower = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 9, 16), stone), true, true);
      tower.position.set(sx, 4.5, -19); scene.add(tower);
      const roof = shadowed(new THREE.Mesh(new THREE.ConeGeometry(2.9, 3.2, 16), new THREE.MeshStandardMaterial({ color: 0x4b3a33, roughness: 0.8 })), true, false);
      roof.position.set(sx, 10.6, -19); scene.add(roof);
    }
    // 횃불 기둥 4개
    const flames = [];
    const wood = new THREE.MeshStandardMaterial({ color: 0x4b3627, roughness: 0.9 });
    const fireMat = glow(0xff8a2a, 2.4, 0xffb060);
    for (const [x, z] of [[-12, -11], [12, -11], [-12, 11], [12, 11]]) {
      const p = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 4.2, 12), stone), true, true);
      p.position.set(x, 2.1, z);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0x3a3634, metalness: 0.8, roughness: 0.5 }));
      bowl.position.set(x, 4.4, z);
      const logs = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.7, 6), wood); logs.rotation.z = 1.2; logs.position.set(x, 4.6, z);
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 10), fireMat);
      fire.position.set(x, 5.0, z);
      const pl = new THREE.PointLight(0xff8a3a, 18, 16, 1.6);
      pl.position.set(x, 5.4, z);
      scene.add(p, bowl, logs, fire, pl);
      flames.push({ pl, fire, i: flames.length });
    }
    return (t) => flames.forEach(({ pl, fire, i }) => {
      const f = Math.sin(t * 9 + i) * 0.5 + Math.sin(t * 23 + i * 2) * 0.3;
      pl.intensity = 18 + f * 4;
      fire.scale.set(1 + f * 0.08, 1 + f * 0.18, 1 + f * 0.08);
    });
  },
  buildHero({ THREE, col, wrapPerson, metal, cloth }) {
    const { g, p, head, limbs } = wrapPerson(col, 0.84, { pants: 0x4a4f55 });
    const steel = metal(0xa9adb2, 0.32);
    // 흉갑, 투구, 망토(플레이어 색), 칼과 방패
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), steel);
    chest.scale.set(1, 1.15, 0.72); chest.position.set(0, 1.27, 0.02); p.add(chest);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), steel);
    helm.position.y = 0.02; head.add(helm);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.05), steel); guard.position.set(0, -0.01, 0.17); head.add(guard);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.26, 8), cloth(col)); plume.position.set(0, 0.2, -0.04); plume.rotation.x = -0.4; head.add(plume);
    const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.95, 1, 4), new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(0.75), roughness: 0.9, side: THREE.DoubleSide }));
    cape.position.set(0, 0.98, -0.2); cape.rotation.x = 0.12; cape.castShadow = true; p.add(cape);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.9, 0.01), metal(0xd8dbdf, 0.2)); blade.position.set(0, 0.5, 0);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.04), metal(0x8a6a3a, 0.4)); hilt.position.set(0, 0.04, 0);
    const sword = new THREE.Group(); sword.add(blade, hilt); sword.rotation.x = 1.4; sword.position.set(0, -0.6, 0.03);
    limbs.armR.add(sword);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 20), new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(0.8), roughness: 0.6, metalness: 0.2 }));
    shield.rotation.z = Math.PI / 2; shield.position.set(-0.07, -0.45, 0.06);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), steel); boss.position.set(-0.1, -0.45, 0.06);
    limbs.armL.add(shield, boss);
    return g;
  },
  buildEnemy({ THREE, kind, wrapPerson, cloth }) {
    const heavy = kind === 'heavy';
    // 고블린(작고 초록 피부) / 오크(크고 거친 갑옷)
    const { g, head, limbs } = wrapPerson(heavy ? 0x4a3a2c : 0x6b5a3a, heavy ? 1.0 : 0.6, { build: heavy ? 'heavy' : 'normal', skin: heavy ? 0x5a6b45 : 0x7a8f4a, hair: 0x1a1612, pants: 0x3a2f26 });
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 6), new THREE.MeshStandardMaterial({ color: heavy ? 0x5a6b45 : 0x7a8f4a, roughness: 0.7 }));
      ear.rotation.z = -sx * 1.3; ear.position.set(sx * 0.17, 0.03, 0); head.add(ear);
    }
    const club = new THREE.Mesh(new THREE.CylinderGeometry(heavy ? 0.07 : 0.04, heavy ? 0.03 : 0.02, heavy ? 0.9 : 0.6, 8), cloth(0x5a4330, 0.95));
    club.rotation.x = 1.3; club.position.set(0, -0.62, 0.3);
    limbs.armR.add(club);
    return g;
  },
  buildBoss({ THREE, shadowed, lumpy, glow }) {
    // 흑룡: 비늘 몸통, 긴 목, 뿔 머리, 날개막, 꼬리
    const g = new THREE.Group();
    const scale = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.55, metalness: 0.25 });
    const belly = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.8 });
    const torso = shadowed(new THREE.Mesh(lumpy(new THREE.SphereGeometry(1.3, 24, 18), 0.05, 3, 1), scale), true, true);
    torso.scale.set(1, 0.85, 1.5); torso.position.y = 1.6;
    const neck = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 1.6, 12), scale), true, false);
    neck.position.set(0, 2.3, 1.6); neck.rotation.x = 0.8;
    const head = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 10), scale), true, false);
    head.rotation.x = Math.PI / 2; head.position.set(0, 2.85, 2.6);
    const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.1, 8), belly); jaw.rotation.x = Math.PI / 2; jaw.position.set(0, 2.6, 2.6);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 8), new THREE.MeshStandardMaterial({ color: 0xcfc2a8, roughness: 0.5 }));
      horn.position.set(sx * 0.3, 3.2, 2.2); horn.rotation.x = -0.9; g.add(horn);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), glow(0xff8a2a, 3)); eye.position.set(sx * 0.25, 3.0, 2.75); g.add(eye);
      // 날개: 뼈대 + 막
      const wing = new THREE.Group();
      const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(3.6, 1.2); shape.lineTo(3.2, -0.6); shape.lineTo(2.2, -0.9); shape.lineTo(1.2, -1.1); shape.lineTo(0, -0.6);
      const mem = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0x3a2a2a, roughness: 0.8, side: THREE.DoubleSide }));
      mem.rotation.x = -Math.PI / 2; mem.castShadow = true;
      wing.add(mem);
      wing.position.set(sx * 0.8, 2.3, 0); wing.scale.x = sx;
      g.add(wing);
      g.userData['wing' + (sx < 0 ? 'L' : 'R')] = wing;
    }
    const tail = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.4, 10), scale), true, false);
    tail.rotation.x = -Math.PI / 2 - 0.15; tail.position.set(0, 1.3, -2.8);
    g.add(torso, neck, head, jaw, tail);
    g.userData.tick = (t) => { const f = Math.sin(t * 3) * 0.35; g.userData.wingL.rotation.z = f; g.userData.wingR.rotation.z = -f; };
    return g;
  },
  buildItem({ THREE, metal }) {
    // 금화 더미 대신 빛나는 성배
    const g = new THREE.Group();
    const gold = metal(0xc9a24a, 0.25);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.12, 0.28, 16, 1, true), gold); cup.position.y = 0.2; cup.material.side = THREE.DoubleSide;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), gold); stem.position.y = -0.04;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.04, 16), gold); foot.position.y = -0.16;
    g.add(cup, stem, foot);
    return g;
  },
});
