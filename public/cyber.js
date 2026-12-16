/* 🤖 네온 시티 해커 구출작전 — 3D 사이버 그리드·해커·드론·AI 메인프레임 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'cyber',
  soundKind: 'tank',
  bg: 0x070614,
  fog: 0x070614,
  hemiSky: 0x38bdf8,
  hemiGround: 0x3b0764,
  sunColor: 0xe879f9,
  shotColor: 0x06b6d4,
  buildEnv({ THREE, scene, shadowed }) {
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x0d0c1d, roughness: 0.25, metalness: 0.4 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const grid = new THREE.GridHelper(32, 24, 0xe879f9, 0x0e7490);
    grid.position.y = 0.02;
    scene.add(grid);
    // 네온 마천루 실루엣
    for (const [x, z, h, c] of [[-14, -14, 10, 0x22d3ee], [14, -14, 12, 0xe879f9], [-15, 4, 8, 0xa855f7], [15, 4, 9, 0x38bdf8]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(3, h, 3), new THREE.MeshStandardMaterial({ color: 0x141326, emissive: c, emissiveIntensity: 0.35 }));
      b.position.set(x, h / 2, z);
      scene.add(b);
    }
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const suit = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.6 });
    const neon = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.4 });
    const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, 0.42), suit), true, true);
    body.position.y = 0.45;
    const head = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.42), suit), true, false);
    head.position.y = 1.08;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.14), neon);
    visor.position.set(0, 1.1, 0.2);
    g.add(body, head, visor);
    return g;
  },
  buildEnemy({ THREE }) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), new THREE.MeshStandardMaterial({ color: 0x1e1b4b, emissive: 0xf43f5e, emissiveIntensity: 0.9, metalness: 0.7 }));
    m.position.y = 0.75;
    g.add(m);
    return g;
  },
  buildBoss({ THREE }) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.2, 2.2), new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0xe11d48, emissiveIntensity: 1.2, metalness: 0.8 }));
    core.position.y = 1.8;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.14, 10, 28), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 1.8;
    g.add(core, ring);
    return g;
  },
  buildItem({ THREE }) {
    return new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.5), new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.6 }));
  },
});
