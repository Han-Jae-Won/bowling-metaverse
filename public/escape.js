/* 🌋 화산섬 최후의 탈출 — 3D 용암 지대·탐험대·용암 골렘·화산탄 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'escape',
  soundKind: 'tank',
  bg: 0x220c08,
  fog: 0x2a0f08,
  hemiSky: 0xfdba74,
  hemiGround: 0x451a03,
  sunColor: 0xff9f43,
  shotColor: 0x38bdf8,
  buildEnv({ THREE, scene, canvasTex, shadowed }) {
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#291c18'; g.fillRect(0, 0, w, h);
      // 빛나는 용암 균열
      g.strokeStyle = '#f97316'; g.lineWidth = 6;
      for (let i = 0; i < 14; i++) {
        g.beginPath(); g.moveTo(Math.random() * w, Math.random() * h);
        g.lineTo(Math.random() * w, Math.random() * h); g.stroke();
      }
    }, { repeat: [5, 5] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(36, 36), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, emissive: 0x7c2d12, emissiveIntensity: 0.28 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    // 배경 거대 화산 봉우리
    const cone = new THREE.Mesh(new THREE.ConeGeometry(8, 12, 12, 1, false), new THREE.MeshStandardMaterial({ color: 0x3b231d, roughness: 0.9 }));
    cone.position.set(0, 5, -22);
    const glow = new THREE.PointLight(0xff4500, 45, 36, 1.4);
    glow.position.set(0, 12, -18);
    scene.add(cone, glow);
    return (t) => { glow.intensity = 40 + Math.sin(t * 7) * 10; };
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.8, 12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 })), true, true);
    body.position.y = 0.4;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfde2c4 })), true, false);
    head.position.y = 0.98;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.22), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    pack.position.set(0, 0.52, -0.28);
    g.add(body, head, pack);
    return g;
  },
  buildEnemy({ THREE, kind, shadowed }) {
    const g = new THREE.Group();
    const big = kind === 'heavy';
    const rock = new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xea580c, emissiveIntensity: 0.65, roughness: 0.7 });
    const body = shadowed(new THREE.Mesh(new THREE.DodecahedronGeometry(big ? 0.68 : 0.48, 0), rock), true, true);
    body.position.y = big ? 0.72 : 0.52;
    g.add(body);
    return g;
  },
  buildBoss({ THREE }) { return new THREE.Group(); },
  buildItem({ THREE, kind }) {
    return new THREE.Mesh(
      kind === 'beacon' ? new THREE.OctahedronGeometry(0.42, 0) : new THREE.CylinderGeometry(0.24, 0.24, 0.65, 10),
      new THREE.MeshStandardMaterial({ color: kind === 'beacon' ? 0x38bdf8 : 0xef4444, emissive: kind === 'beacon' ? 0x0284c7 : 0xdc2626, emissiveIntensity: 1.1 }),
    );
  },
});
