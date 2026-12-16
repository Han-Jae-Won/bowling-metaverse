/* 🏴‍☠️ 해적 보물섬 — 해 질 녘 바다 · 해적선 · 유령선 · 크라켄 보스 */
import { createStoryViewer } from './story-viewer.js';

let woodTex = null;
function hullWood(canvasTex, surf) {
  if (!woodTex) woodTex = canvasTex(256, 256, surf.planks({ base: [104, 74, 50], n: 8, varied: 0.2 }), { repeat: [1, 1] });
  return woodTex;
}
function buildShip(THREE, { canvasTex, surf, shadowed }, sailColor, ghost = false) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: hullWood(canvasTex, surf), color: ghost ? 0x6a7270 : 0xffffff, roughness: 0.85 });
  // 선체: 위가 넓고 뱃머리가 뾰족
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.95); shape.quadraticCurveTo(0.48, 0.5, 0.45, -0.3); shape.lineTo(0.38, -0.8); shape.lineTo(-0.38, -0.8); shape.lineTo(-0.45, -0.3); shape.quadraticCurveTo(-0.48, 0.5, 0, 0.95);
  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  hullGeo.rotateX(Math.PI / 2); hullGeo.translate(0, 0.46, 0);
  const hull = shadowed(new THREE.Mesh(hullGeo, wood), true, true);
  const deck = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: ghost ? 0x4a4e4c : 0x8a6a48, roughness: 0.9, side: THREE.DoubleSide }));
  deck.rotation.x = Math.PI / 2; deck.position.y = 0.47;
  const mast = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.7, 8), wood), true, false);
  mast.position.y = 1.25;
  const sailGeo = new THREE.PlaneGeometry(1.0, 0.8, 6, 4);
  const pos = sailGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setZ(i, 0.18 * (1 - (x / 0.5) ** 2) * (0.7 + 0.3 * (1 - Math.abs(y) / 0.4))); }
  sailGeo.computeVertexNormals();
  const sail = shadowed(new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: sailColor, roughness: 0.92, side: THREE.DoubleSide, transparent: ghost, opacity: ghost ? 0.75 : 1 })), true, false);
  sail.position.set(0, 1.35, 0.05);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), wood); yard.rotation.z = Math.PI / 2; yard.position.set(0, 1.76, 0.05);
  g.add(hull, deck, mast, sail, yard);
  g.userData.sail = sail;
  return g;
}

createStoryViewer({
  kind: 'pirate',
  soundKind: 'ice',
  light: 'dusk',
  lightOverride: { fog: 0x4a5664, fogDensity: 0.007 },
  shotColor: 0xf97316,
  buildEnv({ THREE, scene, canvasTex, shadowed, waterMaterial, surf, lumpy }) {
    const seaMat = waterMaterial(canvasTex, { color: 0x123848, repeat: 18 });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(160, 160, 1, 1), seaMat);
    sea.rotation.x = -Math.PI / 2; sea.receiveShadow = true;
    scene.add(sea);
    // 멀리 보물섬(모래 해변 + 야자수 실루엣 + 바위)
    const isle = new THREE.Group();
    const sand = shadowed(new THREE.Mesh(lumpy(new THREE.SphereGeometry(5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0.05, 0.8, 3), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.sand(), { repeat: [3, 3] }), roughness: 0.95 })), true, true);
    sand.scale.y = 0.25;
    const hill = shadowed(new THREE.Mesh(lumpy(new THREE.SphereGeometry(2.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0.1, 1.2, 5), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, surf.grass({ base: '#4e6a34' }), { repeat: [2, 2] }), roughness: 0.95 })), true, true);
    hill.scale.y = 0.7; hill.position.y = 0.6;
    isle.add(sand, hill);
    for (let i = 0; i < 4; i++) {
      const palm = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 3.4, 7), new THREE.MeshStandardMaterial({ color: 0x6e5a44, roughness: 0.95 })); trunk.position.y = 1.7; trunk.rotation.z = 0.15;
      palm.add(trunk);
      for (let k = 0; k < 6; k++) { const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.2, 4), new THREE.MeshStandardMaterial({ color: 0x4e6a34, roughness: 0.8, side: THREE.DoubleSide })); leaf.position.set(-0.25, 3.4, 0); leaf.rotation.set(0, (k / 6) * Math.PI * 2, 1.2); leaf.scale.z = 0.25; palm.add(leaf); }
      palm.position.set(Math.cos(i * 1.7) * 2.8, 0.6, Math.sin(i * 1.7) * 2.2);
      isle.add(palm);
    }
    isle.position.set(-6, -0.2, -28);
    scene.add(isle);
    for (const [x, z, s] of [[18, -12, 1.4], [-19, 8, 1.1], [16, 14, 0.9]]) {
      const rock = shadowed(new THREE.Mesh(lumpy(new THREE.DodecahedronGeometry(1.4, 2), 0.18, 1.5, x), new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.9 })), true, true);
      rock.position.set(x, 0.2, z); rock.scale.set(s, s * 0.8, s); scene.add(rock);
    }
    return (t) => { seaMat.userData.tick(t); sea.position.y = Math.sin(t * 0.8) * 0.03; };
  },
  buildHero(ctx) {
    const { THREE, col } = ctx;
    const c = new THREE.Color(col).lerp(new THREE.Color(0xe8dcc0), 0.45);
    const g = buildShip(THREE, ctx, c.getHex());
    g.userData.hatY = 2.0; g.userData.labelY = 2.3;
    return g;
  },
  buildEnemy(ctx) {
    const g = buildShip(ctx.THREE, ctx, 0x8a9a94, true);
    g.scale.setScalar(0.95);
    return g;
  },
  buildBoss({ THREE, shadowed, lumpy, glow }) {
    // 크라켄: 물 위로 솟은 머리와 굽은 촉수
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0x6a3a40, roughness: 0.45, metalness: 0.05 });
    const under = new THREE.MeshStandardMaterial({ color: 0xc89a88, roughness: 0.6 });
    const head = shadowed(new THREE.Mesh(lumpy(new THREE.SphereGeometry(1.4, 28, 20), 0.06, 2.5, 4), skin), true, true);
    head.scale.set(1, 1.35, 1); head.position.y = 1.5;
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), glow(0xf0c040, 1.4, 0x403010)); e.position.set(sx * 0.55, 1.6, 1.2); g.add(e); }
    const tents = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pts = [];
      for (let k = 0; k <= 8; k++) { const u = k / 8; pts.push(new THREE.Vector3(Math.cos(a) * (1.4 + u * 1.2), u * 2.6 + Math.sin(u * 3) * 0.3, Math.sin(a) * (1.4 + u * 1.2) + Math.sin(u * 4) * 0.3)); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 24, 0.22, 10);
      const pos = geo.attributes.position;
      // 끝으로 갈수록 가늘게
      for (let v = 0; v < pos.count; v++) { const seg = Math.floor(v / 11) / 24; const cp = curve.getPoint(seg); const d = new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v)).sub(cp).multiplyScalar(1 - seg * 0.8); pos.setXYZ(v, cp.x + d.x, cp.y + d.y, cp.z + d.z); }
      geo.computeVertexNormals();
      const tent = shadowed(new THREE.Mesh(geo, i % 2 ? skin : under), true, false);
      g.add(tent); tents.push(tent);
    }
    g.add(head);
    g.userData.tick = (t) => tents.forEach((m, i) => { m.rotation.y = Math.sin(t * 1.5 + i) * 0.08; });
    return g;
  },
  buildItem({ THREE, metal }) {
    // 보물상자
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.8 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.4), wood);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.6, 12, 1, false, 0, Math.PI), wood); lid.rotation.z = Math.PI / 2; lid.position.y = 0.17;
    const band = metal(0xb08a48, 0.35);
    for (const x of [-0.2, 0.2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.42), band); b.position.x = x; g.add(b); }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.03), band); lock.position.set(0, 0.12, 0.21);
    g.add(box, lid, lock);
    return g;
  },
});
