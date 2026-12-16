/* 🧟 새벽 4시 편의점 사수 — 3D 밤 도심 교차로·생존자·좀비·타이탄 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'zombie',
  soundKind: 'tank',
  bg: 0x0a0f14,
  fog: 0x0a0f14,
  hemiSky: 0x64748b,
  hemiGround: 0x1e293b,
  sunColor: 0x94a3b8,
  shotColor: 0xfbbf24,
  buildEnv({ THREE, scene, canvasTex, shadowed }) {
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#1f242b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#eab308';
      g.fillRect(w / 2 - 6, 0, 12, h / 2);
      g.fillRect(0, h / 2 - 6, w / 2, 12);
    }, { repeat: [4, 4] });
    const road = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(36, 36), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })), false, true);
    road.rotation.x = -Math.PI / 2;
    scene.add(road);
    // 편의점 네온 간판 기둥(북쪽)
    const sign = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 0.4), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.8 }));
    sign.position.set(0, 4.2, -13.5);
    const store = shadowed(new THREE.Mesh(new THREE.BoxGeometry(8, 3.6, 2.5), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })), true, true);
    store.position.set(0, 1.8, -14.2);
    scene.add(sign, store);
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.85, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })), true, true);
    body.position.y = 0.42;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfde2c4 })), true, false);
    head.position.y = 1.02;
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.85), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7 }));
    gun.position.set(0.32, 0.68, 0.45);
    g.add(body, head, gun);
    return g;
  },
  buildEnemy({ THREE, kind, shadowed }) {
    const g = new THREE.Group();
    const heavy = kind === 'heavy';
    const skin = new THREE.MeshStandardMaterial({ color: heavy ? 0x3f6212 : 0x65a30d, roughness: 0.8 });
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(heavy ? 0.45 : 0.28, heavy ? 0.48 : 0.32, heavy ? 1.15 : 0.82, 10), skin), true, true);
    body.position.y = heavy ? 0.58 : 0.42;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(heavy ? 0.32 : 0.23, 10, 8), skin), true, false);
    head.position.y = heavy ? 1.3 : 0.96;
    for (const sx of [-0.32, 0.32]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.6), skin);
      arm.position.set(sx, heavy ? 0.9 : 0.65, 0.32);
      g.add(arm);
    }
    g.add(body, head);
    return g;
  },
  buildBoss({ THREE, shadowed }) {
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.7 });
    const torso = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 1.4), skin), true, true);
    torso.position.y = 1.5;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), skin), true, false);
    head.position.y = 3.0;
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.2), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    eyes.position.set(0, 3.05, 0.58);
    g.add(torso, head, eyes);
    return g;
  },
  buildItem({ THREE }) {
    return new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.7, 10), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.5 }));
  },
});
