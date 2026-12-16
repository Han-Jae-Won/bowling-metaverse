/* 🏴‍☠️ 저주받은 해적선 대항해 — 3D 밤바다·해적 범선·유령선·심해 크라켄 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'pirate',
  soundKind: 'ice',
  bg: 0x071828,
  fog: 0x071828,
  hemiSky: 0x7dd3fc,
  hemiGround: 0x082f49,
  sunColor: 0xbae6fd,
  shotColor: 0xf97316,
  buildEnv({ THREE, scene, canvasTex, shadowed }) {
    const seaTex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#092d4a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(125,211,252,.15)'; g.lineWidth = 3;
      for (let i = 0; i < 60; i++) {
        const y = (i / 60) * h;
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 5);
        g.stroke();
      }
    }, { repeat: [10, 10] });
    const sea = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.25, metalness: 0.25 })), false, true);
    sea.rotation.x = -Math.PI / 2;
    scene.add(sea);
    return (t) => { seaTex.offset.set(t * 0.04, Math.sin(t * 0.3) * 0.04); };
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
    const sail = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 });
    const hull = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 1.6), wood), true, true);
    hull.position.y = 0.22;
    const mast = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.5, 8), wood), true, false);
    mast.position.y = 0.95;
    const flag = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.08), sail), true, false);
    flag.position.set(0, 1.05, 0.15);
    g.add(hull, mast, flag);
    return g;
  },
  buildEnemy({ THREE, shadowed }) {
    const g = new THREE.Group();
    const ghost = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x0f766e, emissiveIntensity: 0.4, roughness: 0.5 });
    const hull = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 1.55), ghost), true, true);
    hull.position.y = 0.22;
    const sail = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.85, 0.08), new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x0d9488, emissiveIntensity: 0.7, transparent: true, opacity: 0.8 }));
    sail.position.set(0, 1.0, 0.1);
    g.add(hull, sail);
    return g;
  },
  buildBoss({ THREE, shadowed }) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x7e22ce, roughness: 0.35 });
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), mat), true, true);
    head.scale.set(1, 1.3, 1); head.position.y = 1.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tent = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.5, 8), mat), true, false);
      tent.position.set(Math.cos(a) * 1.6, 1.1, Math.sin(a) * 1.6);
      tent.rotation.z = -Math.cos(a) * 0.4;
      tent.rotation.x = Math.sin(a) * 0.4;
      g.add(tent);
    }
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.2), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    eye.position.set(0, 1.6, 1.3);
    g.add(head, eye);
    return g;
  },
  buildItem({ THREE }) {
    return new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 0.48), new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xb45309, emissiveIntensity: 0.5 }));
  },
});
