/*
 * 20종 신규 장르 3D 공통 뷰어 (three.js + Bloom + 수작업 아트 + 3D 파티클 + 관절 애니메이션)
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, esc, angLerp, shadowed,
  createRenderer, createComposer, makeCanvasTex, createViewerSession,
} from './viewer-common.js';
import { buildSkyDome, buildScenery, buildCharacter, attachCosmetics } from './genre-art.js';
import { lightPreset, applyNaturalLight, addFloodlights, naturalize, surf } from './natural.js';

const LANE_COLORS = [0xef4444, 0x38bdf8, 0xfacc15, 0x4ade80];

export function createGenreViewer(theme0) {
  let theme = theme0;
  const params = new URLSearchParams(location.search);
  const LOW = isLowQuality(params);

  // 자연광 프리셋(낮·해질녘·밤·실내): 하늘·안개·해·반구광·노출을 한 번에 맞춘다
  const LIGHT = lightPreset(theme);
  if (theme.light) {
    theme = { ...theme, skyGrad: LIGHT.sky, sky: LIGHT.fog };
    if (theme.light === 'day') Object.assign(theme, { sun: true, clouds: true, moon: false, stars: false });
    else if (theme.light === 'dusk') Object.assign(theme, { sun: true, clouds: true, moon: false, stars: false });
    else if (theme.light === 'night') Object.assign(theme, { sun: false, clouds: false, moon: true, stars: true });
    else Object.assign(theme, { sun: false, clouds: false, moon: false, stars: false });
  }
  const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: LIGHT.exposure });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(LIGHT.fog);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 220);
  const baseCam = theme.camPos || [0, 17, 18];
  camera.position.set(baseCam[0], baseCam[1], baseCam[2]);

  applyNaturalLight(scene, renderer, LIGHT, { low: LOW, extent: 24 });
  if (theme.sub === 'soccer') addFloodlights(scene, { half: [11, 7], height: 8.5, poles: false });

  // 강조색 조명은 아주 약하게(무대 효과용)
  const accentLight = new THREE.PointLight(theme.accent || 0x38bdf8, 0.25, 28);
  accentLight.position.set(0, 7.5, 0);
  scene.add(accentLight);

  const canvasTex = makeCanvasTex(renderer, true);
  const skyUpdate = buildSkyDome(scene, theme);
  const sceneryUpdate = buildScenery(scene, theme, canvasTex);
  naturalize(scene);

  // 상단 장르 상태 배지
  const pillEl = document.createElement('div');
  pillEl.className = 'genre-pill hidden';
  document.body.appendChild(pillEl);

  // 페인트 10x10 바닥 타일
  const paintMeshes = [];
  if (theme.mode === 'paint') {
    const geo = new THREE.BoxGeometry(1.9, 0.16, 1.9);
    for (let gz = 0; gz < 10; gz++) {
      for (let gx = 0; gx < 10; gx++) {
        const m = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x7b766e, roughness: 0.8 })), false, true);
        m.position.set(-9 + gx * 2, 0.08, -9 + gz * 2);
        scene.add(m);
        paintMeshes.push(m);
      }
    }
  }

  // 메모리 4x4 바닥 타일
  const memMeshes = [];
  if (theme.mode === 'memory') {
    const geo = new THREE.BoxGeometry(3.3, 0.4, 3.3);
    const slab = makeCanvasTex(renderer)(256, 256, surf.concrete({ base: '#b8b2a6', seams: 0 }));
    for (let gz = 0; gz < 4; gz++) {
      for (let gx = 0; gx < 4; gx++) {
        const m = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: slab, color: 0x7b766e, roughness: 0.85, metalness: 0.0 })), true, true);
        m.position.set(-5.4 + gx * 3.6, 0, -5.4 + gz * 3.6);
        scene.add(m);
        memMeshes.push(m);
      }
    }
  }

  // 모드별 시그니처 중앙 오브젝트
  let mainBall = null;
  let hillGroup = null;
  let coreGroup = null;
  let sumoRing = null;
  let golfFlag = null;

  if (theme.mode === 'sumo') {
    sumoRing = shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(8.4, 8.8, 0.65, 42),
      new THREE.MeshStandardMaterial({ map: makeCanvasTex(renderer, true)(512, 512, surf.dirt({ base: '#b59a72' }), { repeat: [3, 3] }), roughness: 0.95 }),
    ), false, true);
    sumoRing.position.y = -0.25;
    scene.add(sumoRing);
    const rope = new THREE.Mesh(
      new THREE.TorusGeometry(8.15, 0.25, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0xbfa877, roughness: 0.9 }),
    );
    rope.rotation.x = Math.PI / 2; rope.position.y = 0.2;
    sumoRing.add(rope);
  }
  if (theme.mode === 'king') {
    hillGroup = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.1, 0.16, 36),
      new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xb45309, emissiveIntensity: 0.18, roughness: 0.55, transparent: true, opacity: 0.65 }),
    );
    ring.position.y = 0.08;
    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.18, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0xa16207, emissiveIntensity: 0.22, metalness: 0.45, roughness: 0.35 }),
    );
    crown.rotation.x = Math.PI / 2; crown.position.y = 3.2;
    hillGroup.add(ring, crown);
    hillGroup.userData.crown = crown;
    scene.add(hillGroup);
  }
  if (theme.mode === 'defense') {
    coreGroup = new THREE.Group();
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.35, 0),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.28, roughness: 0.28, metalness: 0.25 }),
    );
    crystal.position.y = 1.65;
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.07, 8, 32), new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.22, roughness: 0.4 }));
    orbit.rotation.x = Math.PI / 2.5; orbit.position.y = 1.65;
    coreGroup.add(crystal, orbit);
    coreGroup.userData = { crystal, orbit };
    scene.add(coreGroup);
  }
  if (theme.mode === 'golf') {
    golfFlag = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 20), new THREE.MeshBasicMaterial({ color: 0x020617 }));
    cup.position.y = 0.06;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    pole.position.y = 1.7;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.08), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35 }));
    flag.position.set(0.6, 3.0, 0);
    golfFlag.add(cup, pole, flag);
    scene.add(golfFlag);
  }

  // 엔티티 · 파티클 풀
  const actors = new Map();
  const bobbers = new Map();
  const fishLines = new Map();
  const fishLeaps = []; // { m, from, to, age, dur }
  const dynGroup = new THREE.Group();
  scene.add(dynGroup);
  const pools = {
    balls: new Map(), notes: new Map(), stations: new Map(), plots: new Map(),
    spinners: new Map(), bricks: new Map(), bumpers: new Map(), targets: new Map(),
    turrets: new Map(), enemies: new Map(), shots: new Map(), obstacles: new Map(),
    pads: new Map(), pickups: new Map(), bouncePads: new Map(), fishPool: new Map(),
  };
  const fxList = [];
  const particles = [];
  const partGeo = new THREE.DodecahedronGeometry(0.18, 0);

  const labelsEl = $('labels');
  const colorMap = new Map();
  let colorSeq = 0;
  function getColor(id) {
    if (!colorMap.has(id)) colorMap.set(id, COLORS[colorSeq++ % COLORS.length]);
    return colorMap.get(id);
  }

  function spawnRingFx(x, z, color = 0xfef08a, maxR = 2.6, dur = 0.38) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.52, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x || 0, 0.2, z || 0);
    scene.add(m);
    fxList.push({ m, age: 0, dur, maxR });
  }

  function spawnParticles(x, y, z, color, count = 10, speed = 5.5) {
    if (LOW && particles.length > 40) return;
    if (particles.length > 140) return;
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(partGeo, mat);
      m.position.set(x || 0, y || 0.6, z || 0);
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.7);
      scene.add(m);
      particles.push({ m, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 4.5, vz: Math.sin(a) * sp, age: 0, life: 0.45 + Math.random() * 0.3 });
    }
  }

  function syncPool(pool, list, createFn, updateFn) {
    const keep = new Set();
    for (const it of list || []) {
      const key = it.id ?? `${it.x},${it.z}`;
      keep.add(key);
      let m = pool.get(key);
      if (!m) { m = createFn(it); dynGroup.add(m); pool.set(key, m); }
      updateFn(m, it);
    }
    for (const [k, m] of pool) {
      if (!keep.has(k)) { dynGroup.remove(m); pool.delete(k); }
    }
  }

  let game = null;
  let shake = 0;

  function sync(g) {
    game = g;
    if (g.phase === 'play') {
      pillEl.classList.remove('hidden');
      let text = `${theme.icon} ${theme.title}`;
      if (g.genreMode === 'ball' && g.teamScore) text = `${theme.icon} 🔵 ${g.teamScore[0]} : ${g.teamScore[1]} 🔴${g.fever ? ' 🔥2배 피버!' : ''}`;
      else if (g.genreMode === 'golf') text = `⛳ 제${g.hole || 1}홀 / 3홀`;
      else if (g.genreMode === 'defense') text = `🏰 웨이브 ${g.wave || 1} · 크리스탈 HP ${g.coreHp}/${g.coreMaxHp}`;
      else if (g.genreMode === 'breakout') text = `🧱 남은 벽돌 ${(g.bricks || []).length}개`;
      else if (g.genreMode === 'memory') text = `🧠 ${g.memRound || 1}라운드 · ${g.memPhase === 'show' ? '초록 안전 타일 암기!' : g.memPhase === 'run' ? '안전 타일로 이동!' : '결과 확인!'}`;
      else if (g.genreMode === 'tag') text = `💣 폭발까지 ${Math.ceil((g.bombLeft || 0) / 1000)}초`;
      else if (g.fever) text = `${theme.icon} 🔥 FEVER TIME! 점수 2배!`;
      pillEl.innerHTML = `<span class="accent">${esc(text)}</span>`;
    } else {
      pillEl.classList.add('hidden');
    }

    const seen = new Set();
    (g.players || []).forEach((p) => {
      seen.add(p.id);
      let rec = actors.get(p.id);
      const customCol = p.cosmetics && p.cosmetics.color;
      const colStr = g.genreMode === 'ball' ? (p.team === 0 ? '#38bdf8' : '#f43f5e') : (customCol || getColor(p.id));
      colorMap.set(p.id, colStr);
      const hex = parseInt(colStr.slice(1), 16);
      if (!rec) {
        const root = buildCharacter(hex, theme.mode, theme.sub);
        if (p.cosmetics) attachCosmetics(root, p.cosmetics, theme.mode === 'sumo' ? 1.82 : 1.72);
        naturalize(root);
        scene.add(root);
        const label = document.createElement('div');
        label.className = 'tag';
        const lvBadge = !p.bot && p.level ? `<small style="color:#fbbf24;margin-right:4px">${p.tier ? p.tier.icon : ''}Lv.${p.level}</small>` : '';
        label.innerHTML = `<i style="background:${colStr}"></i>${lvBadge}${esc(p.name)}`;
        labelsEl.appendChild(label);
        rec = { root, label, x: p.x || 0, y: p.y || 0, z: p.z || 0, h: p.h || 0, tx: p.x || 0, ty: p.y || 0, tz: p.z || 0, th: p.h || 0, p, moveDist: 0, actionT: 0 };
        actors.set(p.id, rec);
      }
      rec.tx = p.x || 0; rec.ty = p.y || 0; rec.tz = p.z || 0; rec.th = p.h || 0; rec.p = p;

      if (theme.mode === 'fishing') {
        const activeBob = p.fishState === 'cast' || p.fishState === 'bite';
        let bob = bobbers.get(p.id);
        if (activeBob && !bob) {
          const bGrp = new THREE.Group();
          const sp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.45 }));
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.52, 20), new THREE.MeshBasicMaterial({ color: 0xe0f2fe, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }));
          ring.rotation.x = -Math.PI / 2;
          bGrp.add(sp, ring);
          bGrp.userData = { sp, ring };
          scene.add(bGrp);
          bobbers.set(p.id, bGrp);
          bob = bGrp;
        }
        if (bob) {
          bob.visible = activeBob;
          if (activeBob) {
            bob.position.set(p.fishX || p.x, p.fishState === 'bite' ? 0.35 : 0.14, p.fishZ || -3);
            bob.userData.sp.material.color.setHex(p.fishState === 'bite' ? 0xfacc15 : 0xef4444);
          }
        }
      }
    });
    for (const [id, rec] of actors) {
      if (!seen.has(id)) {
        scene.remove(rec.root);
        rec.label.remove();
        actors.delete(id);
        const bob = bobbers.get(id);
        if (bob) { scene.remove(bob); bobbers.delete(id); }
        const ln = fishLines.get(id);
        if (ln) { scene.remove(ln); fishLines.delete(id); }
      }
    }

    if (g.ball) {
      if (!mainBall) {
        const geo = theme.sub === 'hockey' ? new THREE.CylinderGeometry(0.52, 0.52, 0.26, 20) : new THREE.SphereGeometry(0.56, 18, 16);
        mainBall = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
          color: theme.sub === 'hockey' ? 0xef4444 : 0xffffff,
          emissive: theme.sub === 'hockey' ? 0x991b1b : 0x1e293b,
          emissiveIntensity: 0.38,
        })));
        scene.add(mainBall);
      }
      mainBall.position.set(g.ball.x, g.ball.y || 0.45, g.ball.z);
    }

    if (sumoRing && g.ringRadius) sumoRing.scale.set(g.ringRadius / 8.4, 1, g.ringRadius / 8.4);
    if (hillGroup && g.hill) hillGroup.position.set(g.hill.x, 0, g.hill.z);
    if (golfFlag && g.holePos) golfFlag.position.set(g.holePos.x, 0, g.holePos.z);

    if (g.grid && paintMeshes.length === 100) {
      for (let i = 0; i < 100; i++) {
        const owner = g.grid[i];
        paintMeshes[i].material.color.setHex(owner >= 0 ? parseInt(COLORS[owner % COLORS.length].slice(1), 16) : 0x7b766e);
      }
    }
    if (theme.mode === 'memory' && memMeshes.length === 16) {
      for (let i = 0; i < 16; i++) {
        const m = memMeshes[i];
        const safe = g.memSafe ? g.memSafe[i] : null;
        if (g.memPhase === 'drop' && safe === false) { m.position.y = -4.2; m.material.color.setHex(0xef4444); }
        else if (safe === true) { m.position.y = 0; m.material.color.setHex(0x22c55e); }
        else { m.position.y = 0; m.material.color.setHex(0x7b766e); }
      }
    }

    // 동적 풀 동기화 (자연스러운 PBR 질감)
    syncPool(pools.notes, g.notes, (n) => new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.36, 0.85),
      new THREE.MeshStandardMaterial({ color: n.gold ? 0xeab308 : LANE_COLORS[n.lane % 4], emissive: n.gold ? 0xa16207 : LANE_COLORS[n.lane % 4], emissiveIntensity: n.gold ? 0.32 : 0.2, roughness: 0.45 }),
    ), (m, n) => m.position.set(-4.5 + n.lane * 3, 0.3, n.z));

    syncPool(pools.stations, g.stations, (s) => {
      const grp = new THREE.Group();
      const col = s.kind === 'serve' || s.kind === 'drop' ? 0x16a34a : s.kind === 'stove' ? 0xd97706 : 0x0284c7;
      const base = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.05, 2.3), new THREE.MeshStandardMaterial({ color: col, roughness: 0.65 })));
      base.position.y = 0.52;
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.14, 2.45), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 }));
      top.position.y = 1.1;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.58, 0.45, 14), new THREE.MeshStandardMaterial({ color: 0x8d9094, metalness: 0.85, roughness: 0.3 }));
      pot.position.y = 1.38;
      grp.add(base, top, pot);
      grp.userData = { base, pot };
      return grp;
    }, (m, s) => {
      m.position.set(s.x, 0, s.z);
      if (s.kind === 'stove') {
        m.userData.base.material.emissive.setHex(s.item === 'ready' ? 0x15803d : s.item === 'cooking' ? 0xc2410c : 0x000000);
        m.userData.base.material.emissiveIntensity = s.item ? 0.25 : 0;
      }
    });

    syncPool(pools.plots, g.plots, () => {
      const grp = new THREE.Group();
      const soil = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 2.4), new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 })), false, true);
      soil.position.y = 0.11;
      const crop = shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.3, 7), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.78 })));
      crop.position.y = 0.75; crop.visible = false;
      grp.add(soil, crop);
      grp.userData = { soil, crop };
      return grp;
    }, (m, p) => {
      m.position.set(p.x, 0, p.z);
      const { soil, crop } = m.userData;
      soil.material.color.setHex(p.stage >= 2 ? 0x3e2c1f : 0x5a4330);
      crop.visible = p.stage > 0;
      crop.scale.setScalar(0.35 + p.stage * 0.3);
      crop.material.color.setHex(p.stage === 3 ? (p.golden ? 0xeab308 : 0x22c55e) : 0x65a30d);
      crop.material.emissive.setHex(p.golden ? 0x92400e : 0x000000);
      crop.material.emissiveIntensity = p.golden ? 0.2 : 0;
    });

    syncPool(pools.fishPool, g.fishPool, (f) => {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(f.rare ? 0.65 : 0.42, 10, 8), new THREE.MeshStandardMaterial({ color: f.rare ? 0xeab308 : 0x075985, emissive: f.rare ? 0x92400e : 0x000000, emissiveIntensity: 0.2, transparent: true, opacity: 0.75, roughness: 0.5 }));
      body.scale.set(1.8, 0.45, 0.85);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.6, 4), body.material);
      tail.rotation.z = Math.PI / 2; tail.position.x = -0.9;
      grp.add(body, tail);
      return grp;
    }, (m, f) => { m.position.set(f.x, 0.15, f.z); m.rotation.y = f.vx >= 0 ? 0 : Math.PI; });

    syncPool(pools.balls, g.balls, () => shadowed(new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0x881337, emissiveIntensity: 0.15, metalness: 0.1, roughness: 0.45 }),
    )), (m, b) => m.position.set(b.x, 0.45, b.z));

    syncPool(pools.spinners, g.spinners, (s) => {
      const grp = new THREE.Group();
      const bar = shadowed(new THREE.Mesh(new THREE.BoxGeometry(s.len * 2, 0.58, 0.58), new THREE.MeshStandardMaterial({ color: 0xa8453a, roughness: 0.55 })));
      const hub = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 1.3, 14), new THREE.MeshStandardMaterial({ color: 0x8d9094, metalness: 0.8, roughness: 0.35 })));
      grp.add(bar, hub);
      return grp;
    }, (m, s) => { m.position.set(s.x, 0.65, s.z); m.rotation.y = -s.angle; });

    syncPool(pools.bricks, g.bricks, (br) => shadowed(new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.78, 1.18),
      new THREE.MeshStandardMaterial({ color: br.multi ? 0xeab308 : LANE_COLORS[br.row % 4], emissive: br.multi ? 0x92400e : LANE_COLORS[br.row % 4], emissiveIntensity: br.multi ? 0.25 : 0.12, roughness: 0.45 }),
    )), (m, br) => m.position.set(br.x, 0.4, br.z));

    syncPool(pools.bumpers, g.bumpers, (bm) => shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(bm.r, bm.r, 0.95, 22),
      new THREE.MeshStandardMaterial({ color: 0x9b3b33, emissive: 0xff8a4a, emissiveIntensity: 0.0, roughness: 0.35, metalness: 0.2 }),
    )), (m, bm) => {
      m.position.set(bm.x, 0.48, bm.z);
      m.scale.setScalar(bm.lit ? 1.15 : 1.0);
      m.material.emissiveIntensity = bm.lit ? 0.6 : 0.0;
    });

    syncPool(pools.targets, g.targets, () => new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.9, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.18, roughness: 0.45 }),
    ), (m, tg) => {
      m.position.set(tg.x, 0.5, tg.z);
      m.material.color.setHex(tg.lit ? 0xeab308 : 0x0284c7);
      m.material.emissive.setHex(tg.lit ? 0xa16207 : 0x0369a1);
      m.material.emissiveIntensity = tg.lit ? 0.5 : 0.16;
    });

    syncPool(pools.turrets, g.turrets, () => {
      const grp = new THREE.Group();
      const base = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.0, 8), new THREE.MeshStandardMaterial({ color: 0x857e72, metalness: 0.0, roughness: 0.9 })));
      base.position.y = 0.5;
      const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.2, roughness: 0.45 })));
      head.position.y = 1.15;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4 }));
      barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 1.15, 0.55);
      grp.add(base, head, barrel);
      grp.userData.head = head;
      return grp;
    }, (m, tr) => {
      m.position.set(tr.x, 0, tr.z);
      const lv = tr.lv || 1;
      m.scale.setScalar(0.9 + lv * 0.16);
      m.userData.head.material.color.setHex(lv === 3 ? 0xeab308 : lv === 2 ? 0xc026d3 : 0x0284c7);
    });

    syncPool(pools.enemies, g.enemies, (e) => shadowed(new THREE.Mesh(
      new THREE.DodecahedronGeometry(e.boss ? 1.1 : 0.55),
      new THREE.MeshStandardMaterial({ color: e.boss ? 0xd97706 : 0xdc2626, emissive: e.boss ? 0x7c2d12 : 0x7f1d1d, emissiveIntensity: 0.16, roughness: 0.6 }),
    )), (m, e) => m.position.set(e.x, e.boss ? 1.15 : 0.6, e.z));

    syncPool(pools.shots, g.shots, () => new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xeab308, emissiveIntensity: 0.45, roughness: 0.3 }),
    ), (m, s) => m.position.set(s.x, 0.68, s.z));

    syncPool(pools.obstacles, g.obstacles, (o) => shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(o.r, o.r * 1.08, 1.05, 18),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72 }),
    )), (m, o) => m.position.set(o.x, 0.52, o.z));

    syncPool(pools.pads, g.pads, () => new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.05, 1.5),
      boostMat(),
    ), (m, p) => m.position.set(p.x, 0.06, p.z));

    syncPool(pools.bouncePads, g.bouncePads, () => new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.25, 20),
      new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0xa16207, emissiveIntensity: 0.2, roughness: 0.5 }),
    ), (m, bp) => m.position.set(bp.x, 0.14, bp.z));

    syncPool(pools.pickups, g.pickups, (pk) => {
      const col = pk.kind === 'rice' ? 0xf5f5f4 : pk.kind === 'ink' ? 0xc026d3 : 0xeab308;
      return shadowed(new THREE.Mesh(
        pk.kind === 'box' ? new THREE.BoxGeometry(0.95, 0.95, 0.95) : new THREE.OctahedronGeometry(0.6),
        new THREE.MeshStandardMaterial({ color: col, emissive: pk.kind === 'rice' ? 0x78716c : col, emissiveIntensity: 0.18, roughness: 0.45 }),
      ));
    }, (m, pk) => m.position.set(pk.x, 0.95, pk.z));

    session.renderUI(g);
  }

  const sound = createSound(theme.soundKind || 'raccoon', $('soundBtn'));
  const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 14)) });
  const session = createViewerSession({
    gameKind: theme.kind,
    params,
    colorOf: colorMap,
    sound,
    sfx,
    onSync: sync,
    onFx,
    formatResult: (p) => p.scoreText || `${p.score}점`,
    musicLevels: [0.18, 0.28],
  });
  const { net, popAt } = session;

  function onFx(m) {
    if (m.player && actors.has(m.player)) actors.get(m.player).actionT = 0.28;
    if (m.fx === 'fever') {
      popAt(0, 2.5, 0, '🔥 FEVER TIME! 2배!', 'big');
      spawnParticles(0, 2, 0, 0xfacc15, 22, 8.5);
      shake = Math.max(shake, 0.28);
      sfx('fever');
    } else if (m.fx === 'powerup') {
      spawnRingFx(m.x, m.z, 0xfacc15, 3.4, 0.42);
      spawnParticles(m.x, 1.0, m.z, 0xfacc15, 14, 6.5);
      popAt(m.x || 0, 1.7, m.z || 0, m.label || '파워업!', 'big');
      sfx('powerup', m.x);
    } else if (m.fx === 'goal' || m.fx === 'serve' || m.fx === 'deliver' || m.fx === 'catch' || m.fx === 'harvest' || m.fx === 'lap') {
      spawnRingFx(m.x, m.z, 0x4ade80, 3.5, 0.42);
      spawnParticles(m.x, 1.1, m.z, m.fx === 'catch' ? 0x38bdf8 : 0x4ade80, 16, 7);
      if (m.fx === 'catch' && m.player && actors.has(m.player)) {
        const rec = actors.get(m.player);
        const fm = new THREE.Mesh(new THREE.SphereGeometry(m.rare ? 0.55 : 0.36, 10, 8), new THREE.MeshStandardMaterial({ color: m.rare ? 0xfacc15 : 0x38bdf8, emissive: m.rare ? 0xd97706 : 0x0284c7, emissiveIntensity: 0.7 }));
        fm.scale.set(1.6, 0.6, 0.8);
        scene.add(fm);
        fishLeaps.push({ m: fm, from: new THREE.Vector3(m.x || rec.x, 0.2, m.z || -3), to: new THREE.Vector3(rec.x, 1.5, rec.z), age: 0, dur: 0.52 });
      }
      popAt(m.x || 0, 1.5, m.z || 0, m.label || (m.fx === 'goal' ? `GOAL! +${m.pts || 1}` : m.fx === 'lap' ? `🏁 LAP ${m.lap}!` : `+${m.pts || 10}`), 'big');
      sfx(m.fx === 'catch' ? 'splash' : 'powerup', m.x);
    } else if (m.fx === 'blast' || m.fx === 'hit' || m.fx === 'hurt' || m.fx === 'fall') {
      spawnRingFx(m.x, m.z, 0xef4444, 3.8, 0.42);
      spawnParticles(m.x, 0.8, m.z, 0xf97316, 16, 7.5);
      shake = Math.max(shake, 0.38);
      sfx(m.fx === 'fall' ? 'fall' : 'boom', m.x);
    } else if (m.fx === 'perfect' || m.fx === 'good') {
      spawnRingFx(m.x, m.z, m.fx === 'perfect' ? 0xfacc15 : 0x38bdf8, 2.6, 0.3);
      spawnParticles(m.x, 0.7, m.z, m.fx === 'perfect' ? 0xfacc15 : 0x38bdf8, 10, 5.5);
      popAt(m.x || 0, 1.3, m.z || 7, m.fx === 'perfect' ? `✨ PERFECT ${m.combo ? m.combo + '콤보' : ''}` : `GOOD +${m.pts}`, m.fx === 'perfect' ? 'big' : '');
      sfx(m.fx === 'perfect' ? 'rhythmPerfect' : 'rhythmGood', m.x);
    } else if (m.fx === 'kick' || m.fx === 'clash') {
      spawnRingFx(m.x, m.z, 0x38bdf8, 2.2, 0.28);
      spawnParticles(m.x, 0.6, m.z, 0x38bdf8, 9, 5.8);
      sfx('kick', m.x);
    } else if (m.fx === 'putt') {
      spawnRingFx(m.x, m.z, 0xfef08a, 1.8, 0.25);
      sfx('putt', m.x);
    } else if (m.fx === 'bumper' || m.fx === 'flip') {
      spawnRingFx(m.x, m.z, 0xe879f9, 2.4, 0.28);
      spawnParticles(m.x, 0.6, m.z, 0xe879f9, 8, 5.5);
      sfx('bumper', m.x);
    } else if (m.fx === 'brick') {
      spawnParticles(m.x, 0.5, m.z, 0x22d3ee, 10, 6);
      sfx('brick', m.x);
    } else if (m.fx === 'build') {
      spawnRingFx(m.x, m.z, 0x38bdf8, 2.3, 0.3);
      spawnParticles(m.x, 0.6, m.z, 0x38bdf8, 10, 5);
      sfx('build', m.x);
    } else if (m.fx === 'spray') {
      spawnParticles(m.x, 0.5, m.z, theme.accent || 0xa855f7, 9, 5);
      sfx('spray', m.x);
    } else if (m.fx === 'cook' || m.fx === 'ready') {
      spawnParticles(m.x, 1.4, m.z, 0xfef08a, 8, 3.2);
      sfx('cookSizzle', m.x);
    } else if (m.fx === 'cast' || m.fx === 'water' || m.fx === 'chum') {
      spawnRingFx(m.x, m.z, 0x38bdf8, 2.2, 0.36);
      sfx('splash', m.x);
    } else if (m.fx === 'dash' || m.fx === 'boost' || m.fx === 'jump' || m.fx === 'shoot') {
      spawnRingFx(m.x, m.z, theme.accent || 0x38bdf8, 2.1, 0.28);
      spawnParticles(m.x, 0.5, m.z, theme.accent || 0x38bdf8, 7, 4.5);
      sfx(m.fx === 'jump' ? 'jump' : m.fx === 'shoot' ? 'fire' : 'dash', m.x);
    } else if (m.fx === 'bite') {
      spawnRingFx(m.x, m.z, 0x38bdf8, 2.8, 0.45);
      spawnParticles(m.x, 0.4, m.z, 0xe0f2fe, 14, 6);
      popAt(m.x || 0, 1.5, m.z || 0, '🐟 입질!! A 연타!', 'big');
      sfx('biteAlert', m.x);
    }
  }

  const { composer } = createComposer({ renderer, scene, camera, bloom: LIGHT.bloom, fov: [56, 42] });
  const camPos = new THREE.Vector3(baseCam[0], baseCam[1], baseCam[2]);
  const camTarget = new THREE.Vector3(0, 0, theme.camLookZ ?? 0);
  const clock = new THREE.Timer();
  const tmpV = new THREE.Vector3();

  // 가속 발판: 노란 화살표가 칠해진 철판
  let boostMatCache = null;
  function boostMat() {
    if (boostMatCache) return boostMatCache;
    const tex = makeCanvasTex(renderer)(128, 128, (g, w, h) => {
      g.fillStyle = '#4a4c50'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 400; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      g.fillStyle = '#d6a92e';
      for (const y of [18, 58]) { g.beginPath(); g.moveTo(20, y + 40); g.lineTo(64, y); g.lineTo(108, y + 40); g.lineTo(92, y + 40); g.lineTo(64, y + 16); g.lineTo(36, y + 40); g.fill(); }
    });
    boostMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.6 });
    return boostMatCache;
  }

  let natT = 0;
  function loop() {
    clock.update();
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.getElapsed();
    // 게임 중 새로 생긴 물체도 같은 자연 재질로(이미 다듬은 재질은 건너뜀)
    if (t - natT > 1) { natT = t; naturalize(scene); }
    const kPos = 1 - Math.exp(-dt * 24);
    const kAng = 1 - Math.exp(-dt * 20);

    skyUpdate(t);
    sceneryUpdate(t);

    for (const rec of actors.values()) {
      const p = rec.p || {};
      const dx = rec.tx - rec.x, dz = rec.tz - rec.z;
      const move = Math.hypot(dx, dz);
      if (move > 6) { rec.x = rec.tx; rec.z = rec.tz; }
      else { rec.x += dx * kPos; rec.z += dz * kPos; }
      rec.y += (rec.ty - rec.y) * kPos;
      rec.h = angLerp(rec.h, rec.th, kAng);
      rec.moveDist += Math.min(0.6, move);

      const walkBob = move > 0.04 ? Math.abs(Math.sin(t * 14 + rec.x)) * 0.14 : Math.sin(t * 3 + rec.x) * 0.03;
      rec.actionT = Math.max(0, (rec.actionT || 0) - dt);
      const actPulse = rec.actionT > 0 ? Math.sin((rec.actionT / 0.28) * Math.PI) : 0;
      const lungeX = Math.sin(rec.h) * actPulse * 0.42;
      const lungeZ = Math.cos(rec.h) * actPulse * 0.42;
      rec.root.position.set(rec.x + lungeX, rec.y + walkBob + actPulse * 0.18, rec.z + lungeZ);
      rec.root.rotation.y = rec.h;
      rec.root.visible = p.alive !== false;
      const baseS = p.giant ? 1.55 : 1.0;
      const sx = baseS * (1 + actPulse * 0.16);
      const sy = baseS * (1 - actPulse * 0.12);
      rec.root.scale.lerp(new THREE.Vector3(sx, sy, sx), 0.28);

      // 이동/부스트 먼지·스파크 파티클
      if (rec.root.visible && ((p.boost && Math.random() < 0.45) || (move > 0.22 && Math.random() < 0.14))) {
        spawnParticles(rec.x, 0.18, rec.z, p.boost ? 0x38bdf8 : 0xe2e8f0, 1, p.boost ? 3.2 : 1.4);
      }

      // 낚싯줄(로드 끝 → 찌) 실시간 연결
      if (theme.mode === 'fishing') {
        const bob = bobbers.get(p.id);
        let ln = fishLines.get(p.id);
        if (bob && bob.visible) {
          if (!ln) {
            const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
            ln = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.8 }));
            scene.add(ln);
            fishLines.set(p.id, ln);
          }
          ln.visible = true;
          const posArr = ln.geometry.attributes.position.array;
          posArr[0] = rec.x + Math.sin(rec.h) * 1.1; posArr[1] = 2.3; posArr[2] = rec.z + Math.cos(rec.h) * 1.1;
          posArr[3] = bob.position.x; posArr[4] = bob.position.y + 0.15; posArr[5] = bob.position.z;
          ln.geometry.attributes.position.needsUpdate = true;
          bob.userData.ring.scale.setScalar(1 + Math.sin(t * 6) * 0.25);
        } else if (ln) {
          ln.visible = false;
        }
      }

      const ud = rec.root.userData;
      if (ud.limbs) {
        const swing = move > 0.03 ? Math.sin(t * 14 + rec.x) * 0.55 : 0;
        ud.limbs.armL.rotation.x = swing;
        ud.limbs.armR.rotation.x = ud.limbs.holdR ? -0.6 + swing * 0.2 : -swing;
        ud.limbs.legL.rotation.x = -swing;
        ud.limbs.legR.rotation.x = swing;
      }
      if (ud.wheels) for (const w of ud.wheels) w.rotation.x += dt * (move * 18 + 2);
      if (ud.flame) ud.flame.visible = !!p.boost;
      if (ud.rotors) for (const r of ud.rotors) r.rotation.y += dt * 26;
      if (ud.paddle) {
        ud.paddle.scale.x = p.wide ? 1.55 : 1;
        ud.paddle.rotation.x = p.flip ? -0.35 : 0;
      }
      if (ud.auraMesh) {
        ud.auraMesh.rotation.z = t * 2.2;
        if (ud.auraRainbow) ud.auraMesh.material.color.setHSL((t * 0.4) % 1, 0.9, 0.6);
      }
      if (ud.prop) {
        const show = !!(p.carrying || p.hasBall || p.hasBomb || p.fishState === 'bite');
        ud.prop.visible = show;
        if (show) {
          ud.prop.material.color.setHex(p.hasBomb ? 0xef4444 : p.fishState === 'bite' ? 0x38bdf8 : 0xfacc15);
          ud.prop.scale.setScalar(1 + Math.sin(t * 10) * 0.18);
        }
      }
    }

    // 회전 장식 애니메이션
    if (coreGroup) {
      coreGroup.userData.crystal.rotation.y = t * 1.5;
      coreGroup.userData.crystal.position.y = 1.65 + Math.sin(t * 3) * 0.22;
      coreGroup.userData.orbit.rotation.z = t * 1.8;
    }
    if (hillGroup) {
      hillGroup.rotation.y = t * 1.1;
      hillGroup.userData.crown.position.y = 3.2 + Math.sin(t * 3.5) * 0.28;
    }
    for (const pk of pools.pickups.values()) {
      pk.rotation.y = t * 2.4;
      pk.position.y = 0.95 + Math.sin(t * 4) * 0.2;
    }
    for (const e of pools.enemies.values()) e.rotation.y = t * 2.2;
    if (game && game.fever) accentLight.intensity = 1.2 + Math.sin(t * 10) * 0.6;

    // 잡힌 물고기 점프 포물선
    for (let i = fishLeaps.length - 1; i >= 0; i--) {
      const fl = fishLeaps[i];
      fl.age += dt;
      const u = Math.min(1, fl.age / fl.dur);
      fl.m.position.lerpVectors(fl.from, fl.to, u);
      fl.m.position.y += Math.sin(u * Math.PI) * 3.6;
      fl.m.rotation.z = u * Math.PI * 3;
      if (u >= 1) { scene.remove(fl.m); fishLeaps.splice(i, 1); }
    }
    // 링 FX & 3D 파티클 업데이트
    for (let i = fxList.length - 1; i >= 0; i--) {
      const f = fxList[i];
      f.age += dt;
      const u = Math.min(1, f.age / f.dur);
      f.m.scale.setScalar(1 + u * f.maxR);
      f.m.material.opacity = (1 - u) * 0.92;
      if (u >= 1) { scene.remove(f.m); f.m.material.dispose(); fxList.splice(i, 1); }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.age += dt;
      pt.vy -= 14 * dt;
      pt.m.position.x += pt.vx * dt;
      pt.m.position.y = Math.max(0.1, pt.m.position.y + pt.vy * dt);
      pt.m.position.z += pt.vz * dt;
      pt.m.rotation.x += dt * 6; pt.m.rotation.y += dt * 5;
      const s = Math.max(0.01, 1 - pt.age / pt.life);
      pt.m.scale.setScalar(s);
      if (pt.age >= pt.life) { scene.remove(pt.m); particles.splice(i, 1); }
    }

    const want = !game || game.phase === 'lobby'
      ? new THREE.Vector3(Math.sin(t * 0.22) * 16, 11.5, Math.cos(t * 0.22) * 16)
      : new THREE.Vector3(baseCam[0], baseCam[1] * (camera.aspect < 1 ? 1.25 : 1), baseCam[2] * (camera.aspect < 1 ? 1.2 : 1));
    camPos.lerp(want, 1 - Math.exp(-dt * 3));
    camera.position.copy(camPos);
    if (shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-dt * 9);
    }
    camera.lookAt(camTarget);

    const w = innerWidth, h = innerHeight;
    for (const rec of actors.values()) {
      const vis = rec.root.visible;
      tmpV.set(rec.x, rec.y + 1.9, rec.z).project(camera);
      rec.label.style.display = vis && tmpV.z < 1 ? '' : 'none';
      if (vis) { rec.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; rec.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
    }
    session.projectPops(camera, w, h);
    session.tickHUD(game);
    composer.render(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window[`__${theme.kind}`] = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
}
