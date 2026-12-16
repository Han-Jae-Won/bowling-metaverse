/* 🔮 마법학교 금지된 도서관 — 3D 마법진 도서관·마법사·날뛰는 마도서·아크리치 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'wizard',
  soundKind: 'snake',
  bg: 0x120b24,
  fog: 0x120b24,
  hemiSky: 0xd8b4fe,
  hemiGround: 0x2e1065,
  sunColor: 0xe9d5ff,
  shotColor: 0xc084fc,
  buildEnv({ THREE, scene, canvasTex, shadowed }) {
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#1e1633'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(192,132,252,.35)'; g.lineWidth = 6;
      g.beginPath(); g.arc(w / 2, h / 2, 190, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(w / 2, h / 2, 120, 0, Math.PI * 2); g.stroke();
    });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    // 거대 서가 기둥 4개
    const shelves = new THREE.MeshStandardMaterial({ color: 0x3b2518, roughness: 0.8 });
    for (const [x, z] of [[-12, -8], [12, -8], [-12, 6], [12, 6]]) {
      const s = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.8, 5.5, 4.5), shelves), true, true);
      s.position.set(x, 2.75, z);
      scene.add(s);
    }
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const robe = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 });
    const body = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.0, 12), robe), true, true);
    body.position.y = 0.5;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfde2c4 })), true, false);
    head.position.y = 1.08;
    const hat = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.6, 12), robe), true, false);
    hat.position.y = 1.48;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe879f9 }));
    orb.position.set(0.42, 0.85, 0.35);
    g.add(body, head, hat, orb);
    return g;
  },
  buildEnemy({ THREE }) {
    const g = new THREE.Group();
    const ghost = new THREE.MeshStandardMaterial({ color: 0x6366f1, emissive: 0x4f46e5, emissiveIntensity: 0.85, transparent: true, opacity: 0.8 });
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.0, 10), ghost);
    m.rotation.x = Math.PI; m.position.y = 0.75;
    g.add(m);
    return g;
  },
  buildBoss({ THREE }) {
    const g = new THREE.Group();
    const robe = new THREE.MeshStandardMaterial({ color: 0x2e1065, emissive: 0x7e22ce, emissiveIntensity: 0.65 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.8, 12), robe);
    body.position.y = 1.6;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xa855f7, emissiveIntensity: 0.6 }));
    skull.position.y = 3.1;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.12, 10, 28), new THREE.MeshBasicMaterial({ color: 0xe879f9 }));
    halo.rotation.x = Math.PI / 2; halo.position.y = 1.8;
    g.add(body, skull, halo);
    return g;
  },
  buildItem({ THREE }) {
    const g = new THREE.Group();
    const cover = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.8 });
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.5), cover);
    g.add(page);
    return g;
  },
});
