/* ⚔️ 왕국의 마지막 기사 — 3D 성채·기사·고블린·흑룡 보스 */
import { createStoryViewer } from './story-viewer.js';

createStoryViewer({
  kind: 'knight',
  soundKind: 'tank',
  bg: 0x181014,
  fog: 0x181014,
  hemiSky: 0xffd2a1,
  hemiGround: 0x2b1d1c,
  sunColor: 0xffc078,
  shotColor: 0xfde047,
  buildEnv({ THREE, scene, canvasTex, shadowed }) {
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#332c30'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(12,8,10,.6)'; g.lineWidth = 4;
      for (let i = 0; i < w; i += 64) { g.strokeRect(i, 0, 64, h); g.strokeRect(0, i, w, 64); }
    }, { repeat: [6, 6] });
    const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(36, 36), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })), false, true);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    // 성채 기둥 4개 + 횃불
    const pillars = [];
    for (const [x, z] of [[-12, -11], [12, -11], [-12, 11], [12, 11]]) {
      const p = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 6, 8), new THREE.MeshStandardMaterial({ color: 0x4b4248, roughness: 0.85 })), true, true);
      p.position.set(x, 3, z);
      const fire = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), new THREE.MeshBasicMaterial({ color: 0xff8c24 }));
      fire.position.set(x, 6.4, z);
      const pl = new THREE.PointLight(0xff7b24, 24, 20, 1.4);
      pl.position.set(x, 6.5, z);
      scene.add(p, fire, pl);
      pillars.push(pl);
    }
    return (t) => pillars.forEach((pl, i) => { pl.intensity = 22 + Math.sin(t * 8 + i) * 4; });
  },
  buildHero({ THREE, col, shadowed }) {
    const g = new THREE.Group();
    const armor = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.7 });
    const cape = new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 });
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.85, 12), armor), true, true);
    body.position.y = 0.45;
    const helm = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), armor), true, true);
    helm.position.y = 1.05;
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 8), cape);
    plume.position.set(0, 1.38, -0.05);
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.15), new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.5, metalness: 0.85 }));
    sword.position.set(0.45, 0.65, 0.55);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.48), cape);
    shield.position.set(-0.42, 0.6, 0.25);
    g.add(body, helm, plume, sword, shield);
    return g;
  },
  buildEnemy({ THREE, kind, shadowed }) {
    const g = new THREE.Group();
    const heavy = kind === 'heavy';
    const mat = new THREE.MeshStandardMaterial({ color: heavy ? 0x3b1d5e : 0x4d7c0f, roughness: 0.6 });
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(heavy ? 0.42 : 0.28, heavy ? 0.48 : 0.34, heavy ? 1.1 : 0.72, 10), mat), true, true);
    body.position.y = heavy ? 0.55 : 0.36;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(heavy ? 0.3 : 0.22, 10, 8), mat), true, false);
    head.position.y = heavy ? 1.25 : 0.86;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.1), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    eye.position.set(0, heavy ? 1.27 : 0.88, 0.2);
    g.add(body, head, eye);
    return g;
  },
  buildBoss({ THREE, shadowed }) {
    const g = new THREE.Group();
    const scaleMat = new THREE.MeshStandardMaterial({ color: 0x1e1b24, roughness: 0.35, metalness: 0.4 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const torso = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 12), scaleMat), true, true);
    torso.scale.set(1, 0.85, 1.45); torso.position.y = 1.6;
    const head = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.7, 8), scaleMat), true, false);
    head.rotation.x = Math.PI / 2; head.position.set(0, 2.0, 1.9);
    const wingGeo = new THREE.BoxGeometry(3.4, 0.12, 1.5);
    const wl = shadowed(new THREE.Mesh(wingGeo, scaleMat), true, false); wl.position.set(-2.2, 2.2, -0.2); wl.rotation.z = 0.28;
    const wr = shadowed(new THREE.Mesh(wingGeo, scaleMat), true, false); wr.position.set(2.2, 2.2, -0.2); wr.rotation.z = -0.28;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), glowMat); eye.position.set(0, 2.15, 2.1);
    g.add(torso, head, wl, wr, eye);
    return g;
  },
  buildItem({ THREE }) {
    return new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.8 }));
  },
});
