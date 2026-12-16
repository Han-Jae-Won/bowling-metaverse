/* 🚀 은하계 최후의 함대 — 3D 우주 성운·전투기·드론·오메가 모선 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'space',
  soundKind: 'tank',
  bg: 0x050816,
  fog: 0x050816,
  fogDensity: 0.012,
  hemiSky: 0x7dd3fc,
  hemiGround: 0x1e1b4b,
  sunColor: 0xbae6fd,
  shotColor: 0x22d3ee,
  buildEnv({ THREE, scene }) {
    // 별빛 우주 + 궤도 그리드
    const n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = -6 + Math.random() * 28;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.25 }));
    scene.add(stars);
    const grid = new THREE.GridHelper(30, 20, 0x0284c7, 0x0f2544);
    grid.position.y = -0.2;
    scene.add(grid);
    return (t) => { stars.rotation.y = t * 0.02; };
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const hull = new THREE.MeshStandardMaterial({ color: col, roughness: 0.2, metalness: 0.65 });
    const nose = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 6), hull), true, false);
    nose.rotation.x = Math.PI / 2; nose.position.y = 0.6;
    const wing = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.55), hull), true, false);
    wing.position.set(0, 0.58, -0.2);
    const thruster = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    thruster.position.set(0, 0.58, -0.82);
    g.add(nose, wing, thruster);
    return g;
  },
  buildEnemy({ THREE, kind }) {
    const g = new THREE.Group();
    const drone = kind === 'drone';
    const mat = new THREE.MeshStandardMaterial({ color: drone ? 0xa855f7 : 0x64748b, roughness: 0.35, metalness: 0.6 });
    const body = new THREE.Mesh(drone ? new THREE.OctahedronGeometry(0.55, 0) : new THREE.DodecahedronGeometry(0.58, 0), mat);
    body.position.y = 0.65;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    core.position.set(0, 0.65, 0.45);
    g.add(body, core);
    return g;
  },
  buildBoss({ THREE }) {
    const g = new THREE.Group();
    const hull = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.25, metalness: 0.8 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.42, 12, 28), hull);
    ring.rotation.x = Math.PI / 2; ring.position.y = 1.1;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 1), new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 2.2 }));
    core.position.y = 1.1;
    g.add(ring, core);
    return g;
  },
  buildItem({ THREE }) {
    return new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  },
});
