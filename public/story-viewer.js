/*
 * 3D 스토리 액션·어드벤처 공통 뷰어 (three.js)
 * 각 게임이 테마 색상, 3D 환경 빌더, 영웅/적/보스/아이템 메시 빌더를 전달하면
 * 스토리 챕터 나레이션 카드, 보스 체력바, 3D 이펙트·카메라·보간을 일괄 렌더링한다.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, esc, angLerp, shadowed,
  createRenderer, createComposer, makeCanvasTex, createViewerSession,
} from './viewer-common.js';
import { buildSkyDome, attachCosmetics } from './genre-art.js';
import { lightPreset, applyNaturalLight, naturalize, buildPerson, surf, waterMaterial, wrapPerson, metal, cloth, glow } from './natural.js';
import { lumpy } from './viewer-common.js';

export function createStoryViewer(theme) {
  const params = new URLSearchParams(location.search);
  const LOW = isLowQuality(params);

  // 자연광 프리셋(theme.light: day/dusk/night/indoor). 테마 값으로 조금 조정 가능
  const LIGHT = { ...lightPreset({ light: theme.light || 'night' }), ...(theme.lightOverride || {}) };
  const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: LIGHT.exposure });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(LIGHT.fog);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.2, 200);
  camera.position.set(0, 16, 16);
  applyNaturalLight(scene, renderer, LIGHT, { low: LOW, extent: 22 });

  const canvasTex = makeCanvasTex(renderer, true);
  const L = theme.light || 'night';
  const skyUpdate = buildSkyDome(scene, {
    kind: theme.kind,
    skyGrad: LIGHT.sky,
    stars: L === 'night' && theme.kind !== 'escape',
    moon: L === 'night' && theme.kind !== 'space',
    sun: L === 'day' || L === 'dusk',
    clouds: L === 'day' || L === 'dusk',
  });
  const ctx = { THREE, scene, canvasTex, shadowed, LOW, buildPerson, surf, waterMaterial, lumpy, wrapPerson, metal, cloth, glow };
  const envUpdate = theme.buildEnv ? theme.buildEnv(ctx) : null;
  naturalize(scene);
  const particles = [];
  const partGeo = new THREE.DodecahedronGeometry(0.18, 0);
  function spawnParticles(x, y, z, color, count = 10, speed = 6) {
    if (particles.length > (LOW ? 40 : 120)) return;
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(partGeo, mat);
      m.position.set(x || 0, y || 0.7, z || 0);
      const a = Math.random() * Math.PI * 2, sp = speed * (0.4 + Math.random() * 0.7);
      scene.add(m);
      particles.push({ m, vx: Math.cos(a) * sp, vy: 2.2 + Math.random() * 4.5, vz: Math.sin(a) * sp, age: 0, life: 0.4 + Math.random() * 0.3 });
    }
  }

  // 스토리 HUD (챕터 목표 + 보스 체력바 + 나레이션 카드)
  const storyHud = document.createElement('div');
  storyHud.className = 'story-hud hidden';
  storyHud.innerHTML = `<div class="chapter-pill"></div><div class="boss-bar hidden"><div class="boss-name"><span class="bn"></span><span class="bh"></span></div><div class="track"><div class="fill"></div></div></div>`;
  document.body.appendChild(storyHud);

  const storyCard = document.createElement('div');
  storyCard.className = 'story-card hidden';
  document.body.appendChild(storyCard);
  let storyCardT = null;
  function showStoryCard(title, story) {
    storyCard.innerHTML = `<h3>${esc(title)}</h3><p>${esc(story)}</p>`;
    storyCard.classList.remove('hidden');
    clearTimeout(storyCardT);
    storyCardT = setTimeout(() => storyCard.classList.add('hidden'), 3600);
  }

  // 탈출 게이트 링
  const exitGroup = new THREE.Group();
  const exitRing = new THREE.Mesh(
    new THREE.RingGeometry(1.7, 2.2, 32),
    new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  exitRing.rotation.x = -Math.PI / 2;
  exitRing.position.y = 0.08;
  const exitBeacon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 1.6, 4.5, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
  );
  exitBeacon.position.y = 2.25;
  exitGroup.add(exitRing, exitBeacon);
  exitGroup.visible = false;
  scene.add(exitGroup);

  // 엔티티 풀
  const heroes = new Map();
  const enemies = new Map();
  const items = new Map();
  const shots = new Map();
  const hazards = new Map();
  const fxList = [];

  const shotGeo = new THREE.SphereGeometry(0.22, 10, 8);
  const heroShotMat = new THREE.MeshStandardMaterial({ color: theme.shotColor || 0x38bdf8, emissive: theme.shotColor || 0x38bdf8, emissiveIntensity: 0.65, roughness: 0.35 });
  const enemyShotMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.7, roughness: 0.35 });

  function spawnRingFx(x, z, color, maxR = 2.8, dur = 0.35) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.55, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.22, z);
    scene.add(m);
    fxList.push({ m, age: 0, dur, maxR });
  }

  const colorOf = new Map();
  let game = null, shake = 0;
  function playerColor(id, idx) { if (!colorOf.has(id)) colorOf.set(id, COLORS[idx % COLORS.length]); return colorOf.get(id); }

  function sync(g) {
    game = g;
    const lobby = g.phase === 'lobby';

    // 플레이어(영웅)
    const seenH = new Set();
    g.players.forEach((p, i) => {
      if (!p.connected && lobby) return;
      const key = p.id || p.name;
      seenH.add(key);
      const col = (p.cosmetics && p.cosmetics.color) || playerColor(key, i);
      let h = heroes.get(key);
      if (!h) {
        const root = theme.buildHero({ ...ctx, col });
        if (p.cosmetics) attachCosmetics(root, p.cosmetics, root.userData.hatY || 1.52);
        scene.add(root);
        h = { root, x: p.x ?? 0, z: p.z ?? 8, tx: p.x ?? 0, tz: p.z ?? 8, h: p.h ?? Math.PI, th: p.h ?? Math.PI };
        h.label = document.createElement('div');
        h.label.className = 'tag';
        $('labels').appendChild(h.label);
        heroes.set(key, h);
      }
      h.p = p;
      if (lobby) { h.tx = (i - (g.players.length - 1) / 2) * 1.8; h.tz = 7; h.th = 0; }
      else { h.tx = p.x; h.tz = p.z; h.th = p.h; }
      const hearts = !lobby && p.alive ? `<span class="hp-dots">${'♥'.repeat(Math.max(0, p.hp || 0))}</span>` : '';
      h.label.innerHTML = `<i style="background:${col}"></i>${esc(p.name)}${!lobby ? ` · ${p.score}` : ''}${hearts}`;
    });
    for (const [k, h] of heroes) if (!seenH.has(k)) { scene.remove(h.root); h.label.remove(); heroes.delete(k); }

    // 적 & 보스
    const seenE = new Set();
    for (const e of g.enemies || []) {
      seenE.add(e.id);
      let o = enemies.get(e.id);
      if (!o) {
        const root = e.boss
          ? theme.buildBoss({ ...ctx })
          : theme.buildEnemy({ ...ctx, kind: e.kind });
        scene.add(root);
        o = { root, x: e.x, z: e.z, tx: e.x, tz: e.z, h: e.h, th: e.h, boss: e.boss };
        enemies.set(e.id, o);
      }
      o.tx = e.x; o.tz = e.z; o.th = e.h;
    }
    for (const [id, o] of enemies) if (!seenE.has(id)) { scene.remove(o.root); enemies.delete(id); }

    // 아이템/목표물
    const seenI = new Set();
    for (const it of g.items || []) {
      seenI.add(it.id);
      let o = items.get(it.id);
      if (!o) {
        const root = theme.buildItem({ ...ctx, kind: it.kind });
        scene.add(root);
        o = { root, x: it.x, z: it.z, tx: it.x, tz: it.z };
        items.set(it.id, o);
      }
      o.tx = it.x; o.tz = it.z;
    }
    for (const [id, o] of items) if (!seenI.has(id)) { scene.remove(o.root); items.delete(id); }

    // 투사체
    const seenS = new Set();
    for (const s of g.shots || []) {
      seenS.add(s.id);
      let o = shots.get(s.id);
      if (!o) {
        const m = new THREE.Mesh(shotGeo, s.enemy ? enemyShotMat : heroShotMat);
        m.position.set(s.x, 0.75, s.z);
        scene.add(m);
        o = { m, x: s.x, z: s.z, tx: s.x, tz: s.z };
        shots.set(s.id, o);
      }
      o.tx = s.x; o.tz = s.z;
    }
    for (const [id, o] of shots) if (!seenS.has(id)) { scene.remove(o.m); shots.delete(id); }

    // 위험 지대 (낙석 예고 링 / 연막 / 레이저)
    const seenZ = new Set();
    for (const hz of g.hazards || []) {
      seenZ.add(hz.id);
      let o = hazards.get(hz.id);
      if (!o) {
        const isSmoke = hz.kind === 'smoke';
        const m = new THREE.Mesh(
          isSmoke ? new THREE.SphereGeometry(hz.r * 0.65, 14, 10) : new THREE.RingGeometry(hz.r * 0.7, hz.r, 28),
          new THREE.MeshBasicMaterial({
            color: isSmoke ? 0x94a3b8 : 0xef4444,
            side: THREE.DoubleSide, transparent: true, opacity: isSmoke ? 0.35 : 0.75,
          }),
        );
        if (!isSmoke) m.rotation.x = -Math.PI / 2;
        m.position.set(hz.x, isSmoke ? 0.8 : 0.1, hz.z);
        scene.add(m);
        o = { m, isSmoke };
        hazards.set(hz.id, o);
      }
    }
    for (const [id, o] of hazards) if (!seenZ.has(id)) { scene.remove(o.m); o.m.material.dispose(); hazards.delete(id); }

    // 탈출 지점
    if (g.exitZone) {
      exitGroup.visible = true;
      exitGroup.position.set(g.exitZone.x, 0, g.exitZone.z);
    } else exitGroup.visible = false;

    // 스토리 HUD 갱신
    storyHud.classList.toggle('hidden', g.phase !== 'play');
    if (g.phase === 'play') {
      const prog = g.goal > 1 ? ` (${g.progress}/${g.goal})` : '';
      storyHud.querySelector('.chapter-pill').innerHTML = `${esc(g.storyTitle || '')}<b>${esc(g.goalText || '')}${prog}</b>`;
      const bb = storyHud.querySelector('.boss-bar');
      if (g.boss) {
        bb.classList.remove('hidden');
        bb.querySelector('.bn').textContent = `💀 ${g.boss.name}`;
        bb.querySelector('.bh').textContent = `${g.boss.hp} / ${g.boss.maxHp}`;
        bb.querySelector('.fill').style.width = `${Math.max(0, (g.boss.hp / g.boss.maxHp) * 100)}%`;
      } else bb.classList.add('hidden');
    }

    session.renderUI(g);
  }

  const sound = createSound(theme.soundKind || 'tank', $('soundBtn'));
  const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 14)) });
  const session = createViewerSession({
    gameKind: theme.kind,
    params,
    colorOf,
    sound,
    sfx,
    onSync: sync,
    onFx,
    formatResult: (p) => `${p.score}점${p.kills ? ` · 처치 ${p.kills}` : ''}`,
    musicLevels: [0.2, 0.3],
  });
  const { net, popAt } = session;

  const slashArcs = [];
  function spawnSlashArc(x, z, h, color) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.9, 20, 1, -Math.PI * 0.45, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -h + Math.PI / 2;
    m.position.set(x || 0, 0.85, z || 0);
    scene.add(m);
    slashArcs.push({ m, age: 0, dur: 0.22 });
  }
  function onFx(m) {
    if (m.player && heroes.has(m.player)) heroes.get(m.player).lunge = 0.24;
    if (m.fx === 'story') {
      showStoryCard(m.title, m.story);
      sfx('go');
    } else if (m.fx === 'chapterClear') {
      spawnParticles(0, 1.8, 0, 0xfacc15, 22, 8);
      sfx('powerup');
    } else if (m.fx === 'slash') {
      spawnSlashArc(m.x, m.z, m.h || 0, theme.shotColor || 0xfde047);
      spawnRingFx(m.x, m.z, theme.shotColor || 0xfde047, 2.5, 0.25);
      spawnParticles(m.x, 0.9, m.z, theme.shotColor || 0xfde047, 8, 5.5);
      sfx('slash', m.x);
    } else if (m.fx === 'shoot') {
      sfx('fire', m.x);
    } else if (m.fx === 'blast') {
      spawnRingFx(m.x, m.z, 0xf97316, 4.8, 0.4);
      spawnParticles(m.x, 0.8, m.z, 0xf97316, 18, 8);
      shake = Math.max(shake, 0.32);
      sfx('boom', m.x);
    } else if (m.fx === 'dash' || m.fx === 'smoke') {
      spawnRingFx(m.x, m.z, 0x38bdf8, 2.2, 0.3);
      spawnParticles(m.x, 0.5, m.z, 0x38bdf8, 7, 4.5);
      sfx('dash', m.x);
    } else if (m.fx === 'jump') {
      sfx('jump', m.x);
    } else if (m.fx === 'hit') {
      spawnRingFx(m.x, m.z, 0xfbbf24, m.boss ? 1.8 : 1.1, 0.2);
      spawnParticles(m.x, 0.9, m.z, 0xfbbf24, 6, 5);
      sfx('hit', m.x);
    } else if (m.fx === 'enemyDie') {
      spawnRingFx(m.x, m.z, m.boss ? 0xfacc15 : 0xf43f5e, m.boss ? 6.0 : 2.2, 0.45);
      spawnParticles(m.x, 1.0, m.z, m.boss ? 0xfacc15 : 0xf43f5e, m.boss ? 28 : 12, m.boss ? 9 : 6);
      popAt(m.x, 1.4, m.z, m.boss ? '보스 격파! +20' : '+3', m.boss ? 'big' : '');
      shake = Math.max(shake, m.boss ? 0.6 : 0.15);
      sfx('boom', m.x);
    } else if (m.fx === 'collect') {
      spawnParticles(m.x, 0.8, m.z, 0x4ade80, 10, 5.5);
      popAt(m.x, 1.2, m.z, '+5', 'big');
      sfx('eatBig', m.x);
    } else if (m.fx === 'hurt') {
      spawnParticles(m.x, 1.0, m.z, 0xef4444, 8, 5);
      popAt(m.x, 1.3, m.z, '-1 ♥', 'bad');
      sfx('hurt', m.x);
    } else if (m.fx === 'playerDown') {
      popAt(m.x, 1.5, m.z, '쓰러짐!', 'bad');
      sfx('die', m.x);
    } else if (m.fx === 'spawn') {
      sfx('spawn', m.x);
    }
  }

  const { composer } = createComposer({ renderer, scene, camera, bloom: LIGHT.bloom, fov: [56, 40] });
  const camPos = new THREE.Vector3(0, 16, 16), camTarget = new THREE.Vector3(0, 0, 0);
  const clock = new THREE.Timer();
  const tmpV = new THREE.Vector3();

  // 걷기: 이동 속도에 맞춰 팔다리 흔들기(사람 모델에만)
  function walk(root, o, dt, t) {
    const lim = root.userData.limbs;
    if (!lim) return;
    const px = o.wx ?? o.x, pz = o.wz ?? o.z;
    const sp = Math.hypot(o.x - px, o.z - pz) / Math.max(dt, 1e-3);
    o.wx = o.x; o.wz = o.z;
    o.sp = (o.sp || 0) + (Math.min(sp, 8) - (o.sp || 0)) * Math.min(1, dt * 8);
    o.ph = (o.ph || 0) + dt * (4 + o.sp * 2.2);
    const a = Math.min(0.75, o.sp * 0.16);
    const sw = Math.sin(o.ph) * a;
    lim.legL.rotation.x = sw; lim.legR.rotation.x = -sw;
    lim.armL.rotation.x = lim.holdL ? -0.9 : -sw * 0.8;
    lim.armR.rotation.x = lim.holdR ? -1.2 + sw * 0.1 : sw * 0.8;
    if (root.userData.zombieArms) { lim.armL.rotation.x = -1.4 + sw * 0.15; lim.armR.rotation.x = -1.4 - sw * 0.15; }
  }

  let natT = 0;
  function loop() {
    clock.update();
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.getElapsed();
    if (t - natT > 1) { natT = t; naturalize(scene); }
    const kPos = 1 - Math.exp(-dt * 24);
    const kAng = 1 - Math.exp(-dt * 20);

    skyUpdate(t);
    if (envUpdate) envUpdate(t, dt);

    for (const h of heroes.values()) {
      const p = h.p || {};
      if (Math.hypot(h.tx - h.x, h.tz - h.z) > 4) { h.x = h.tx; h.z = h.tz; }
      h.x += (h.tx - h.x) * kPos; h.z += (h.tz - h.z) * kPos;
      h.h = angLerp(h.h, h.th, kAng);
      h.lunge = Math.max(0, (h.lunge || 0) - dt);
      const lp = h.lunge > 0 ? Math.sin((h.lunge / 0.24) * Math.PI) : 0;
      const y = p.jump ? 1.1 : Math.abs(Math.sin(t * 7 + h.x)) * 0.06 + lp * 0.16;
      h.root.position.set(h.x + Math.sin(h.h) * lp * 0.45, y, h.z + Math.cos(h.h) * lp * 0.45);
      h.root.rotation.y = h.h;
      walk(h.root, h, dt, t);
      if (h.root.userData.tick) h.root.userData.tick(t);
      h.root.scale.set(1 + lp * 0.15, 1 - lp * 0.1, 1 + lp * 0.15);
      h.root.visible = p.alive !== false && (!p.inv || Math.sin(t * 22) > -0.3);
      if (h.root.userData.auraMesh) {
        h.root.userData.auraMesh.rotation.z = t * 2.2;
        if (h.root.userData.auraRainbow) h.root.userData.auraMesh.material.color.setHSL((t * 0.4) % 1, 0.9, 0.6);
      }
    }
    for (const e of enemies.values()) {
      e.x += (e.tx - e.x) * kPos; e.z += (e.tz - e.z) * kPos;
      e.h = angLerp(e.h, e.th, kAng);
      e.root.position.set(e.x, e.boss ? Math.sin(t * 3) * 0.25 : Math.abs(Math.sin(t * 6 + e.x)) * 0.08, e.z);
      e.root.rotation.y = e.h;
      walk(e.root, e, dt, t);
      if (e.root.userData.tick) e.root.userData.tick(t);
    }
    for (const it of items.values()) {
      it.x += (it.tx - it.x) * kPos; it.z += (it.tz - it.z) * kPos;
      it.root.position.set(it.x, 0.45 + Math.sin(t * 3 + it.x) * 0.12, it.z);
      it.root.rotation.y = t * 1.8;
    }
    for (const s of shots.values()) {
      s.x += (s.tx - s.x) * kPos; s.z += (s.tz - s.z) * kPos;
      s.m.position.set(s.x, 0.75, s.z);
    }
    for (let i = fxList.length - 1; i >= 0; i--) {
      const f = fxList[i];
      f.age += dt;
      const u = Math.min(1, f.age / f.dur);
      f.m.scale.setScalar(1 + u * f.maxR);
      f.m.material.opacity = (1 - u) * 0.9;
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
      pt.m.scale.setScalar(Math.max(0.01, 1 - pt.age / pt.life));
      if (pt.age >= pt.life) { scene.remove(pt.m); particles.splice(i, 1); }
    }
    for (let i = slashArcs.length - 1; i >= 0; i--) {
      const sa = slashArcs[i];
      sa.age += dt;
      const u = Math.min(1, sa.age / sa.dur);
      sa.m.scale.setScalar(0.8 + u * 0.9);
      sa.m.rotation.z -= dt * 11;
      sa.m.material.opacity = (1 - u) * 0.92;
      if (u >= 1) { scene.remove(sa.m); sa.m.material.dispose(); slashArcs.splice(i, 1); }
    }
    if (exitGroup.visible) exitRing.rotation.z = t * 1.5;

    const dist = camera.aspect < 1 ? 25 : 19;
    const want = !game || game.phase === 'lobby'
      ? new THREE.Vector3(Math.sin(t * 0.2) * 14, 10, Math.cos(t * 0.2) * 14)
      : new THREE.Vector3(0, dist * 0.96, dist * 0.8);
    camPos.lerp(want, 1 - Math.exp(-dt * 3));
    camera.position.copy(camPos);
    if (shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-dt * 9);
    }
    camera.lookAt(camTarget);

    const w = innerWidth, h = innerHeight;
    for (const hr of heroes.values()) {
      const vis = hr.root.visible;
      tmpV.set(hr.x, hr.root.userData.labelY || 1.55, hr.z).project(camera);
      hr.label.style.display = vis && tmpV.z < 1 ? '' : 'none';
      if (vis) { hr.label.style.left = `${(tmpV.x * 0.5 + 0.5) * w}px`; hr.label.style.top = `${(-tmpV.y * 0.5 + 0.5) * h}px`; }
    }
    session.projectPops(camera, w, h);
    session.tickHUD(game);
    composer.render(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window[`__${theme.kind}`] = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
}
