/*
 * 20종 신규 장르 3D 공통 뷰어 (three.js + Bloom + viewer-common)
 *  - 스포츠/레이싱(racing, soccer, hockey, golf, sumo, volley)
 *  - 리듬/시뮬레이션(rhythm, cooking, fishing, farm, delivery)
 *  - 파티 서바이벌/영역(dodgeball, fall, tag, paint, king)
 *  - 클래식/디펜스/퍼즐(defense, breakout, pinball, memory)
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, esc, angLerp, shadowed,
  createRenderer, createComposer, createViewerSession,
} from './viewer-common.js';

const LANE_COLORS = [0xef4444, 0x38bdf8, 0xfacc15, 0x4ade80];

export function createGenreViewer(theme) {
  const params = new URLSearchParams(location.search);
  const LOW = isLowQuality(params);

  const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: theme.exposure || 1.12 });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.sky || 0x0b1220);
  scene.fog = new THREE.FogExp2(theme.fog || theme.sky || 0x0b1220, theme.fogDensity || 0.015);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.38;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 200);
  const baseCam = theme.camPos || [0, 17, 18];
  camera.position.set(baseCam[0], baseCam[1], baseCam[2]);

  scene.add(new THREE.HemisphereLight(theme.hemiSky || 0xdbeafe, theme.hemiGround || 0x1e293b, 1.05));
  const dir = new THREE.DirectionalLight(theme.sunColor || 0xfff7ed, 1.9);
  dir.position.set(12, 22, 14);
  dir.castShadow = true;
  dir.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
  Object.assign(dir.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 4, far: 60 });
  scene.add(dir);

  const accentLight = new THREE.PointLight(theme.accent || 0x38bdf8, 2.0, 34);
  accentLight.position.set(0, 7, 0);
  scene.add(accentLight);

  // 상단 장르 상태 배지
  const pillEl = document.createElement('div');
  pillEl.className = 'genre-pill hidden';
  document.body.appendChild(pillEl);

  // 3D 경기장 구축
  const arenaGroup = new THREE.Group();
  scene.add(arenaGroup);
  buildArena(arenaGroup, theme);

  // 페인트 10x10 바닥 타일
  const paintMeshes = [];
  if (theme.mode === 'paint') {
    const geo = new THREE.BoxGeometry(1.9, 0.14, 1.9);
    for (let gz = 0; gz < 10; gz++) {
      for (let gx = 0; gx < 10; gx++) {
        const m = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 })), false, true);
        m.position.set(-9 + gx * 2, 0.07, -9 + gz * 2);
        scene.add(m);
        paintMeshes.push(m);
      }
    }
  }

  // 메모리 4x4 바닥 타일
  const memMeshes = [];
  if (theme.mode === 'memory') {
    const geo = new THREE.BoxGeometry(3.3, 0.38, 3.3);
    for (let gz = 0; gz < 4; gz++) {
      for (let gx = 0; gx < 4; gx++) {
        const m = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })), true, true);
        m.position.set(-5.4 + gx * 3.6, 0, -5.4 + gz * 3.6);
        scene.add(m);
        memMeshes.push(m);
      }
    }
  }

  // 모드별 특수 고정 오브젝트
  let mainBall = null;
  let hillRing = null;
  let coreCrystal = null;
  let sumoRing = null;
  let golfFlag = null;

  if (theme.mode === 'sumo') {
    sumoRing = shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(8.4, 8.8, 0.6, 40),
      new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 0.78 }),
    ), false, true);
    sumoRing.position.y = -0.25;
    scene.add(sumoRing);
    const rope = new THREE.Mesh(
      new THREE.TorusGeometry(8.2, 0.22, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 }),
    );
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.16;
    sumoRing.add(rope);
  }
  if (theme.mode === 'king') {
    hillRing = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 3.1, 0.18, 36),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.6, transparent: true, opacity: 0.72 }),
    );
    hillRing.position.y = 0.09;
    scene.add(hillRing);
  }
  if (theme.mode === 'defense') {
    coreCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.3, 0),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.85, roughness: 0.18, metalness: 0.35 }),
    );
    coreCrystal.position.set(0, 1.5, 0);
    scene.add(coreCrystal);
  }
  if (theme.mode === 'golf') {
    golfFlag = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 20), new THREE.MeshBasicMaterial({ color: 0x020617 }));
    cup.position.y = 0.06;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.2), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    pole.position.y = 1.6;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.08), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35 }));
    flag.position.set(0.55, 2.8, 0);
    golfFlag.add(cup, pole, flag);
    scene.add(golfFlag);
  }

  // 엔티티/이펙트 풀
  const actors = new Map();
  const bobbers = new Map();
  const dynGroup = new THREE.Group();
  scene.add(dynGroup);
  const pools = {
    balls: new Map(), notes: new Map(), stations: new Map(), plots: new Map(),
    spinners: new Map(), bricks: new Map(), bumpers: new Map(), turrets: new Map(),
    enemies: new Map(), shots: new Map(), obstacles: new Map(), pads: new Map(),
  };
  const fxList = [];
  const labelsEl = $('labels');
  const colorIdx = new Map();
  let colorSeq = 0;
  function colorOf(id) {
    if (!colorIdx.has(id)) colorIdx.set(id, COLORS[colorSeq++ % COLORS.length]);
    return colorIdx.get(id);
  }

  function makeActor(hexColor, mode) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.35, metalness: 0.25 });
    if (mode === 'racing') {
      const body = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.44, 1.6), mat));
      body.position.y = 0.34;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.34, 0.7), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2 }));
      cab.position.set(0, 0.68, -0.1);
      g.add(body, cab);
    } else if (mode === 'breakout' || mode === 'pinball') {
      const pad = shadowed(new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 0.65), new THREE.MeshStandardMaterial({ color: hexColor, emissive: hexColor, emissiveIntensity: 0.45 })));
      pad.position.y = 0.3;
      g.add(pad);
      g.userData.paddle = pad;
    } else if (mode === 'delivery') {
      const hull = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.55, 0.35, 12), mat));
      hull.position.y = 1.3;
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.22), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
      rotor.position.y = 1.55;
      g.add(hull, rotor);
      g.userData.rotor = rotor;
    } else if (mode === 'golf') {
      const ball = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.2 })));
      ball.position.y = 0.42;
      const aim = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.75, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      aim.rotation.x = Math.PI / 2; aim.position.set(0, 0.45, 1.0);
      g.add(ball, aim);
    } else {
      const body = shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.55, 6, 12), mat));
      body.position.y = 0.72;
      const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.5 })));
      head.position.set(0, 1.32, 0);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.2), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
      visor.position.set(0, 1.34, 0.24);
      g.add(body, head, visor);
    }
    const prop = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.6 }),
    );
    prop.position.set(0, 1.85, 0);
    prop.visible = false;
    g.add(prop);
    g.userData.prop = prop;
    return g;
  }

  function spawnRingFx(x, z, color = 0xfef08a, maxR = 2.6, dur = 0.38) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.5, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x || 0, 0.18, z || 0);
    scene.add(m);
    fxList.push({ m, age: 0, dur, maxR });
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
      if (g.genreMode === 'ball' && g.teamScore) text = `${theme.icon} 🔵 ${g.teamScore[0]} : ${g.teamScore[1]} 🔴`;
      else if (g.genreMode === 'golf') text = `⛳ 제${g.hole || 1}홀 / 3홀`;
      else if (g.genreMode === 'defense') text = `🏰 웨이브 ${g.wave || 1} · 크리스탈 HP ${g.coreHp}/${g.coreMaxHp}`;
      else if (g.genreMode === 'breakout') text = `🧱 남은 벽돌 ${(g.bricks || []).length}개`;
      else if (g.genreMode === 'memory') text = `🧠 ${g.memRound || 1}라운드 · ${g.memPhase === 'show' ? '초록 안전 타일 암기!' : g.memPhase === 'run' ? '안전 타일로 이동!' : '결과 확인!'}`;
      else if (g.genreMode === 'tag') text = `💣 폭발까지 ${Math.ceil((g.bombLeft || 0) / 1000)}초`;
      pillEl.innerHTML = `<span class="accent">${esc(text)}</span>`;
    } else {
      pillEl.classList.add('hidden');
    }

    const seen = new Set();
    (g.players || []).forEach((p, idx) => {
      seen.add(p.id);
      let rec = actors.get(p.id);
      const colStr = g.genreMode === 'ball' ? (p.team === 0 ? '#38bdf8' : '#f43f5e') : colorOf(p.id);
      const hex = parseInt(colStr.slice(1), 16);
      if (!rec) {
        const root = makeActor(hex, theme.mode);
        scene.add(root);
        const label = document.createElement('div');
        label.className = 'label';
        label.innerHTML = `<i style="background:${colStr}"></i>${esc(p.name)}`;
        labelsEl.appendChild(label);
        rec = { root, label, x: p.x || 0, y: p.y || 0, z: p.z || 0, h: p.h || 0, tx: p.x || 0, ty: p.y || 0, tz: p.z || 0, th: p.h || 0, p };
        actors.set(p.id, rec);
      }
      rec.tx = p.x || 0; rec.ty = p.y || 0; rec.tz = p.z || 0; rec.th = p.h || 0; rec.p = p;

      // 낚시 찌
      if (theme.mode === 'fishing') {
        const activeBob = p.fishState === 'cast' || p.fishState === 'bite';
        let bob = bobbers.get(p.id);
        if (activeBob && !bob) {
          bob = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.4 }));
          scene.add(bob);
          bobbers.set(p.id, bob);
        }
        if (bob) {
          bob.visible = activeBob;
          if (activeBob) {
            bob.position.set(p.fishX || p.x, p.fishState === 'bite' ? 0.35 : 0.14, p.fishZ || -3);
            bob.material.color.setHex(p.fishState === 'bite' ? 0xfacc15 : 0xef4444);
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
      }
    }

    if (g.ball) {
      if (!mainBall) {
        const geo = theme.sub === 'hockey' ? new THREE.CylinderGeometry(0.5, 0.5, 0.25, 20) : new THREE.SphereGeometry(0.55, 18, 16);
        mainBall = shadowed(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
          color: theme.sub === 'hockey' ? 0xef4444 : 0xffffff,
          emissive: theme.sub === 'hockey' ? 0x991b1b : 0x1e293b,
          emissiveIntensity: 0.35,
        })));
        scene.add(mainBall);
      }
      mainBall.position.set(g.ball.x, g.ball.y || 0.45, g.ball.z);
    }

    if (sumoRing && g.ringRadius) {
      const s = g.ringRadius / 8.4;
      sumoRing.scale.set(s, 1, s);
    }
    if (hillRing && g.hill) hillRing.position.set(g.hill.x, 0.09, g.hill.z);
    if (golfFlag && g.holePos) golfFlag.position.set(g.holePos.x, 0, g.holePos.z);

    if (g.grid && paintMeshes.length === 100) {
      for (let i = 0; i < 100; i++) {
        const owner = g.grid[i];
        paintMeshes[i].material.color.setHex(owner >= 0 ? parseInt(COLORS[owner % COLORS.length].slice(1), 16) : 0x334155);
      }
    }
    if (theme.mode === 'memory' && memMeshes.length === 16) {
      for (let i = 0; i < 16; i++) {
        const m = memMeshes[i];
        const safe = g.memSafe ? g.memSafe[i] : null;
        if (g.memPhase === 'drop' && safe === false) { m.position.y = -4.2; m.material.color.setHex(0xef4444); }
        else if (safe === true) { m.position.y = 0; m.material.color.setHex(0x22c55e); }
        else { m.position.y = 0; m.material.color.setHex(0x334155); }
      }
    }

    syncPool(pools.notes, g.notes, (n) => new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.35, 0.8),
      new THREE.MeshStandardMaterial({ color: LANE_COLORS[n.lane % 4], emissive: LANE_COLORS[n.lane % 4], emissiveIntensity: 0.8 }),
    ), (m, n) => m.position.set(-4.5 + n.lane * 3, 0.3, n.z));

    syncPool(pools.stations, g.stations, (s) => {
      const col = s.kind === 'serve' || s.kind === 'drop' ? 0x22c55e : s.kind === 'stove' ? 0xf97316 : 0x38bdf8;
      return shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 2.2), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })));
    }, (m, s) => {
      m.position.set(s.x, 0.55, s.z);
      if (s.kind === 'stove') m.material.emissive.setHex(s.item === 'ready' ? 0x22c55e : s.item === 'cooking' ? 0xf97316 : 0x000000);
    });

    syncPool(pools.plots, g.plots, () => shadowed(new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.25, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }),
    )), (m, p) => {
      m.position.set(p.x, 0.12 + p.stage * 0.18, p.z);
      m.scale.y = 1 + p.stage * 1.4;
      m.material.color.setHex(p.stage === 3 ? (p.golden ? 0xfacc15 : 0x22c55e) : p.stage === 2 ? 0x15803d : p.stage === 1 ? 0x65a30d : 0x78350f);
    });

    syncPool(pools.balls, g.balls, () => shadowed(new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.65 }),
    )), (m, b) => m.position.set(b.x, 0.45, b.z));

    syncPool(pools.spinners, g.spinners, (s) => shadowed(new THREE.Mesh(
      new THREE.BoxGeometry(s.len * 2, 0.55, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x9f1239, emissiveIntensity: 0.45 }),
    )), (m, s) => { m.position.set(s.x, 0.65, s.z); m.rotation.y = -s.angle; });

    syncPool(pools.bricks, g.bricks, (br) => shadowed(new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.75, 1.15),
      new THREE.MeshStandardMaterial({ color: LANE_COLORS[br.row % 4], emissive: LANE_COLORS[br.row % 4], emissiveIntensity: 0.5 }),
    )), (m, br) => m.position.set(br.x, 0.4, br.z));

    syncPool(pools.bumpers, g.bumpers, (bm) => shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(bm.r, bm.r, 0.9, 20),
      new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xa21caf, emissiveIntensity: 0.7 }),
    )), (m, bm) => m.position.set(bm.x, 0.45, bm.z));

    syncPool(pools.turrets, g.turrets, () => shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.65, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.5, roughness: 0.3 }),
    )), (m, tr) => m.position.set(tr.x, 0.6, tr.z));

    syncPool(pools.enemies, g.enemies, () => shadowed(new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.45 }),
    )), (m, e) => m.position.set(e.x, 0.6, e.z));

    syncPool(pools.shots, g.shots, () => new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    ), (m, s) => m.position.set(s.x, 0.65, s.z));

    syncPool(pools.obstacles, g.obstacles, (o) => shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(o.r, o.r, 1.0, 18),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 }),
    )), (m, o) => m.position.set(o.x, 0.5, o.z));

    syncPool(pools.pads, g.pads, () => new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.08, 1.4),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
    ), (m, p) => m.position.set(p.x, 0.06, p.z));

    session.renderUI(g);
  }

  const sound = createSound(theme.soundKind || 'raccoon', $('soundBtn'));
  const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 14)) });
  const session = createViewerSession({
    gameKind: theme.kind,
    params,
    colorOf,
    sound,
    sfx,
    onSync: sync,
    onFx,
    formatResult: (p) => p.scoreText || `${p.score}점`,
    musicLevels: [0.18, 0.28],
  });
  const { net, popAt } = session;

  function onFx(m) {
    if (m.fx === 'goal' || m.fx === 'serve' || m.fx === 'deliver' || m.fx === 'catch' || m.fx === 'harvest' || m.fx === 'lap') {
      spawnRingFx(m.x, m.z, 0x4ade80, 3.2, 0.4);
      popAt(m.x || 0, 1.4, m.z || 0, m.fx === 'goal' ? 'GOAL!' : m.fx === 'lap' ? `LAP ${m.lap}!` : `+${m.pts || 10}`, 'big');
      sfx('eatBig', m.x);
    } else if (m.fx === 'blast' || m.fx === 'hit' || m.fx === 'hurt' || m.fx === 'fall') {
      spawnRingFx(m.x, m.z, 0xef4444, 3.6, 0.42);
      shake = Math.max(shake, 0.35);
      sfx('boom', m.x);
    } else if (m.fx === 'perfect' || m.fx === 'good') {
      spawnRingFx(m.x, m.z, m.fx === 'perfect' ? 0xfacc15 : 0x38bdf8, 2.4, 0.3);
      popAt(m.x || 0, 1.2, m.z || 7, m.fx === 'perfect' ? `PERFECT +${m.pts}` : `GOOD +${m.pts}`, m.fx === 'perfect' ? 'big' : '');
      sfx(m.fx === 'perfect' ? 'eatBig' : 'eat', m.x);
    } else if (m.fx === 'kick' || m.fx === 'putt' || m.fx === 'flip' || m.fx === 'bumper' || m.fx === 'brick' || m.fx === 'clash') {
      spawnRingFx(m.x, m.z, 0x38bdf8, 2.1, 0.28);
      sfx('hit', m.x);
    } else if (m.fx === 'dash' || m.fx === 'boost' || m.fx === 'jump' || m.fx === 'spray' || m.fx === 'build' || m.fx === 'shoot') {
      spawnRingFx(m.x, m.z, theme.accent || 0x38bdf8, 2.0, 0.28);
      sfx('dash', m.x);
    } else if (m.fx === 'bite') {
      popAt(m.x || 0, 1.4, m.z || 0, '입질!!', 'big');
      sfx('go', m.x);
    }
  }

  const { composer } = createComposer({ renderer, scene, camera, bloom: [0.45, 0.5, 0.85], fov: [56, 42] });
  const camPos = new THREE.Vector3(baseCam[0], baseCam[1], baseCam[2]);
  const camTarget = new THREE.Vector3(0, 0, theme.camLookZ ?? 0);
  const clock = new THREE.Timer();
  const tmpV = new THREE.Vector3();

  function loop() {
    clock.update();
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.getElapsed();
    const kPos = 1 - Math.exp(-dt * 24);
    const kAng = 1 - Math.exp(-dt * 20);

    for (const rec of actors.values()) {
      const p = rec.p || {};
      if (Math.hypot(rec.tx - rec.x, rec.tz - rec.z) > 6) { rec.x = rec.tx; rec.z = rec.tz; }
      rec.x += (rec.tx - rec.x) * kPos;
      rec.y += (rec.ty - rec.y) * kPos;
      rec.z += (rec.tz - rec.z) * kPos;
      rec.h = angLerp(rec.h, rec.th, kAng);
      rec.root.position.set(rec.x, rec.y, rec.z);
      rec.root.rotation.y = rec.h;
      rec.root.visible = p.alive !== false;
      if (rec.root.userData.rotor) rec.root.userData.rotor.rotation.y += dt * 20;
      if (rec.root.userData.paddle) rec.root.userData.paddle.scale.x = p.wide ? 1.55 : 1;
      if (rec.root.userData.prop) {
        const show = !!(p.carrying || p.hasBall || p.hasBomb || p.fishState === 'bite');
        rec.root.userData.prop.visible = show;
        if (show) {
          rec.root.userData.prop.material.color.setHex(p.hasBomb ? 0xef4444 : p.fishState === 'bite' ? 0x38bdf8 : 0xfacc15);
          rec.root.userData.prop.scale.setScalar(1 + Math.sin(t * 10) * 0.15);
        }
      }
    }

    if (coreCrystal) { coreCrystal.rotation.y = t * 1.4; coreCrystal.position.y = 1.5 + Math.sin(t * 3) * 0.2; }
    if (hillRing) hillRing.rotation.y = t * 1.2;

    for (let i = fxList.length - 1; i >= 0; i--) {
      const f = fxList[i];
      f.age += dt;
      const u = Math.min(1, f.age / f.dur);
      f.m.scale.setScalar(1 + u * f.maxR);
      f.m.material.opacity = (1 - u) * 0.9;
      if (u >= 1) { scene.remove(f.m); f.m.material.dispose(); fxList.splice(i, 1); }
    }

    const want = !game || game.phase === 'lobby'
      ? new THREE.Vector3(Math.sin(t * 0.22) * 15, 11, Math.cos(t * 0.22) * 15)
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
      tmpV.set(rec.x, rec.y + 1.75, rec.z).project(camera);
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

function buildArena(group, theme) {
  const floorColor = theme.floor || 0x1e293b;
  if (theme.mode !== 'sumo' && theme.mode !== 'memory') {
    const floor = shadowed(new THREE.Mesh(
      new THREE.PlaneGeometry(theme.floorW || 26, theme.floorH || 22),
      new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.8 }),
    ), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
  }
  if (theme.mode === 'racing') {
    const island = shadowed(new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.4, 36),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 }),
    ), true, true);
    island.scale.set(6.1, 1, 3.3);
    island.position.y = 0.2;
    group.add(island);
    const finish = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 5.8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    finish.position.set(0, 0.04, 7.2);
    group.add(finish);
  } else if (theme.mode === 'ball') {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 15.6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.y = 0.03;
    group.add(line);
    if (theme.sub === 'volley') {
      const net = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.2, 15.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.65 }));
      net.position.y = 1.1;
      group.add(net);
    } else {
      for (const sx of [-12.2, 12.2]) {
        const goal = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.2, 5.2), new THREE.MeshStandardMaterial({ color: sx < 0 ? 0x38bdf8 : 0xf43f5e, transparent: true, opacity: 0.45 }));
        goal.position.set(sx, 1.1, 0);
        group.add(goal);
      }
    }
  } else if (theme.mode === 'rhythm') {
    for (let i = 0; i < 4; i++) {
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 22), new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: LANE_COLORS[i], emissiveIntensity: 0.1 }));
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(-4.5 + i * 3, 0.03, 0);
      group.add(lane);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.14, 0.45), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    bar.position.set(0, 0.08, 7.5);
    group.add(bar);
  } else if (theme.mode === 'fishing') {
    const water = new THREE.Mesh(new THREE.PlaneGeometry(28, 16), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.15, metalness: 0.25 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.05, -3);
    group.add(water);
    const dock = shadowed(new THREE.Mesh(new THREE.BoxGeometry(22, 0.5, 4.5), new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 })), true, true);
    dock.position.set(0, 0.25, 6.8);
    group.add(dock);
  } else if (theme.mode === 'fall') {
    const goal = new THREE.Mesh(new THREE.BoxGeometry(16, 0.12, 1.4), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
    goal.position.set(0, 0.06, -11.5);
    group.add(goal);
  }
}
