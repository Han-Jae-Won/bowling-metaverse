/* 🕵️ 자정의 미술관 대탈출 — 3D 대리석 홀·괴도·경비원·황금 보물 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'heist',
  soundKind: 'raccoon',
  bg: 0x0d111d,
  fog: 0x0d111d,
  hemiSky: 0x93c5fd,
  hemiGround: 0x1e293b,
  sunColor: 0xe0e7ff,
  shotColor: 0x94a3b8,
  buildEnv({ THREE, scene, canvasTex, shadowed }) {
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#1e2433'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a3244';
      g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2);
    }, { repeat: [7, 7] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.15 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    // 진열대 받침 4개
    for (const [x, z] of [[-6, -5], [6, -5], [-6, 4], [6, 4]]) {
      const ped = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 })), true, true);
      ped.position.set(x, 0.6, z);
      scene.add(ped);
    }
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const suit = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 });
    const accent = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35 });
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.85, 12), suit), true, true);
    body.position.y = 0.42;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), suit), true, false);
    head.position.y = 1.0;
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.18, 12), accent);
    hat.position.y = 1.22;
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.14), accent);
    mask.position.set(0, 1.02, 0.18);
    g.add(body, head, hat, mask);
    return g;
  },
  buildEnemy({ THREE, shadowed }) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.5 });
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.9, 12), mat), true, true);
    body.position.y = 0.45;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfde2c4 })), true, false);
    head.position.y = 1.05;
    // 손전등 시야 원뿔
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 2.4, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
    );
    cone.rotation.x = -Math.PI / 2; cone.position.set(0, 0.55, 1.5);
    g.add(body, head, cone);
    return g;
  },
  buildBoss({ THREE }) { return new THREE.Group(); },
  buildItem({ THREE, kind }) {
    const isDia = kind === 'diamond';
    return new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({
        color: isDia ? 0x38bdf8 : 0xfacc15,
        emissive: isDia ? 0x0284c7 : 0xd97706,
        emissiveIntensity: 1.1, roughness: 0.12, metalness: 0.5,
      }),
    );
  },
});
