/*
 * 3D 카드(원카드·홀덤 포커) · 전통 마작 · 네온 볼링 · 펍 다트 전용 수작업 3D 뷰어
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSound } from './sound.js';
import {
  COLORS, $, isLowQuality, esc, shadowed, speckle,
  createRenderer, createComposer, makeCanvasTex, createViewerSession,
} from './viewer-common.js';
import { buildSkyDome } from './genre-art.js';
import { lightPreset, applyNaturalLight, naturalize, surf } from './natural.js';

const DART_SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const SUIT_COL = { S: '#0f172a', C: '#0f172a', H: '#dc2626', D: '#dc2626' };
const ZH_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_SYM = { '1z': ['東', '#0f172a'], '2z': ['南', '#0f172a'], '3z': ['西', '#0f172a'], '4z': ['北', '#0f172a'], '5z': ['白', '#0284c7'], '6z': ['發', '#15803d'], '7z': ['中', '#dc2626'] };

export function createTabletopViewer(kind) {
  const params = new URLSearchParams(location.search);
  const LOW = isLowQuality(params);

  const isPub = kind === 'darts';
  const isBowl = kind === 'bowling';
  // 실내 조명: 테이블 위 매단 등 / 펍 / 볼링장
  const LIGHT = { ...lightPreset({ light: 'indoor' }), sunI: 1.1, hemiI: 0.42, fog: isBowl ? 0x14110f : 0x16110d, fogDensity: 0.012, exposure: 1.0 };
  const renderer = createRenderer({ canvas: $('cv'), low: LOW, exposure: LIGHT.exposure });
  const scene = new THREE.Scene();
  const bgHex = LIGHT.fog;
  scene.background = new THREE.Color(bgHex);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 180);
  const playCam = isBowl ? new THREE.Vector3(0, 4.6, 14.2)
    : isPub ? new THREE.Vector3(0, 2.2, 8.6)
    : kind === 'mahjong' ? new THREE.Vector3(0, 12.2, 12.8)
    : new THREE.Vector3(0, 11.2, 12.4);
  const playTarget = isBowl ? new THREE.Vector3(0, 0.8, -4.5)
    : isPub ? new THREE.Vector3(0, 2.2, 0)
    : new THREE.Vector3(0, 0, 0.8);
  camera.position.copy(playCam);

  applyNaturalLight(scene, renderer, LIGHT, { low: LOW, extent: 16 });

  const canvasTex = makeCanvasTex(renderer, false);
  const skyUpdate = buildSkyDome(scene, {
    kind,
    skyGrad: [0x2a221c, 0x1a1512, 0x0c0a08],
    stars: false,
  });

  // HUD
  const hudEl = document.createElement('div');
  hudEl.className = 'table-hud hidden';
  hudEl.innerHTML = `<div class="table-pill"></div><div class="table-sub"></div><div class="power-bar hidden"><div class="fill"></div></div>`;
  document.body.appendChild(hudEl);
  const pillEl = hudEl.querySelector('.table-pill');
  const subEl = hudEl.querySelector('.table-sub');
  const powerBarEl = hudEl.querySelector('.power-bar');
  const powerFillEl = hudEl.querySelector('.power-bar .fill');

  // 텍스처 캐시 (카드 & 마작패)
  const cardTexCache = new Map();
  function getCardTex(card) {
    const key = card ? `${card.s}${card.r}` : 'BACK';
    if (cardTexCache.has(key)) return cardTexCache.get(key);
    const tex = canvasTex(192, 272, (g, w, h) => {
      if (!card) {
        g.fillStyle = '#2c3a58'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#b8964a'; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24);
        g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 3;
        for (let i = -h; i < w + h; i += 22) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); }
        return;
      }
      g.fillStyle = '#e9e3d5'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#cbd5e1'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
      const col = SUIT_COL[card.s] || '#0f172a';
      const sym = SUIT_SYM[card.s] || card.s;
      g.fillStyle = col;
      g.font = 'bold 42px system-ui, sans-serif';
      g.fillText(card.r, 18, 48);
      g.font = '38px system-ui, sans-serif';
      g.fillText(sym, 18, 86);
      g.font = '96px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(sym, w / 2, h / 2 + 10);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    });
    cardTexCache.set(key, tex);
    return tex;
  }

  const tileTexCache = new Map();
  function getMahjongTex(tile) {
    if (tileTexCache.has(tile)) return tileTexCache.get(tile);
    const tex = canvasTex(160, 224, (g, w, h) => {
      g.fillStyle = '#e8e0cc'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#d6d3d1'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const s = tile[1], n = Number(tile[0]);
      if (s === 'z') {
        const [ch, col] = HONOR_SYM[tile] || [tile, '#0f172a'];
        g.fillStyle = col;
        g.font = 'bold 104px serif';
        g.fillText(ch, w / 2, h / 2 + 4);
        if (tile === '5z') { g.strokeStyle = '#0284c7'; g.lineWidth = 6; g.strokeRect(24, 24, w - 48, h - 48); }
      } else if (s === 'm') {
        g.fillStyle = '#0f172a'; g.font = 'bold 74px serif'; g.fillText(ZH_NUM[n], w / 2, 68);
        g.fillStyle = '#dc2626'; g.font = 'bold 78px serif'; g.fillText('萬', w / 2, 152);
      } else if (s === 'p') {
        // 통수: 원 패턴
        const cols = n === 1 ? [[0, 0, 44, '#dc2626']] : [];
        if (n > 1) {
          for (let i = 0; i < n; i++) {
            const cx = n <= 3 ? (i - (n - 1) / 2) * 32 : ((i % 2) * 2 - 1) * 32;
            const cy = n <= 3 ? (i - (n - 1) / 2) * 44 : (Math.floor(i / 2) - (Math.ceil(n / 2) - 1) / 2) * 38;
            cols.push([cx, cy, 17, i % 2 ? '#15803d' : '#1d4ed8']);
          }
        }
        for (const [dx, dy, r, col] of cols) {
          g.beginPath(); g.arc(w / 2 + dx, h / 2 + dy, r, 0, Math.PI * 2);
          g.fillStyle = col; g.fill();
          g.beginPath(); g.arc(w / 2 + dx, h / 2 + dy, r * 0.45, 0, Math.PI * 2);
          g.fillStyle = '#fffcf2'; g.fill();
        }
      } else {
        // 삭수: 대나무 줄기 패턴
        g.fillStyle = n === 1 ? '#dc2626' : '#15803d';
        g.font = 'bold 54px system-ui, sans-serif';
        g.fillText(`${n}삭`, w / 2, 54);
        for (let i = 0; i < Math.min(n, 9); i++) {
          const bx = 34 + (i % 3) * 44;
          const by = 84 + Math.floor(i / 3) * 40;
          g.fillStyle = (i === 0 && n === 1) ? '#dc2626' : '#15803d';
          g.fillRect(bx, by, 14, 30);
        }
      }
    });
    tileTexCache.set(tile, tex);
    return tex;
  }

  // ======================= 모드별 3D 무대 구축 =======================
  const dynGroup = new THREE.Group();
  scene.add(dynGroup);
  const particles = [];
  const partGeo = new THREE.DodecahedronGeometry(0.14, 0);
  function spawnParticles(x, y, z, color, count = 12, speed = 5.5) {
    if (particles.length > 100) return;
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(partGeo, mat);
      m.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2, sp = speed * (0.4 + Math.random() * 0.7);
      scene.add(m);
      particles.push({ m, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 4, vz: Math.sin(a) * sp, age: 0, life: 0.55 });
    }
  }

  let bowlBallMesh = null;
  let aimArrow = null;
  const pinMeshes = new Map();
  let dartReticle = null;
  let flyingDartMesh = null;
  const stuckDartMeshes = new Map();
  let cardStageGroup = null;
  const flyingAnims = []; // { m, from, to, arcH, spinY, age, dur }
  let selectedCardMesh = null;
  let prevBowlZ = 9.2;

  function launchArc(mesh, from, to, arcH = 2.4, dur = 0.36, spinY = Math.PI * 1.5) {
    mesh.position.copy(from);
    scene.add(mesh);
    flyingAnims.push({ m: mesh, from: from.clone(), to: to.clone(), arcH, spinY, age: 0, dur });
  }

  if (isBowl) {
    // 3D 네온 볼링 레인 (광택 단풍나무 + 화살표 + 양옆 도랑 + 네온 범퍼)
    const woodTex = canvasTex(512, 1024, (g, w, h) => {
      // 단풍나무 판재(세로로 긴 널빤지 39장 느낌)
      g.save(); g.translate(w, 0); g.rotate(Math.PI / 2);
      surf.planks({ base: [214, 170, 118], n: 20, varied: 0.08, seam: 'rgba(90,60,30,0.35)' })(g, h, w);
      g.restore();
      g.fillStyle = '#3a2a1e';
      for (let i = -2; i <= 2; i++) {
        g.beginPath();
        g.moveTo(w / 2 + i * 65, h * 0.65);
        g.lineTo(w / 2 + i * 65 - 12, h * 0.68);
        g.lineTo(w / 2 + i * 65 + 12, h * 0.68);
        g.fill();
      }
      g.fillStyle = '#3a2a1e'; g.fillRect(0, h * 0.85, w, 5);
    });
    const lane = shadowed(new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.3, 24), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.12, metalness: 0.0 })), false, true);
    lane.position.set(0, -0.15, -0.8);
    scene.add(lane);
    // 거터 & 네온 가드레일
    const gutterMat = new THREE.MeshStandardMaterial({ color: 0x6a6e72, roughness: 0.35, metalness: 0.8 });
    const neonMat = new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.5 });
    for (const sx of [-2.75, 2.75]) {
      const gtr = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.2, 24), gutterMat); gtr.position.set(sx, -0.22, -0.8);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 24), neonMat); rail.position.set(sx + Math.sign(sx) * 0.38, 0.18, -0.8);
      scene.add(gtr, rail);
    }
    // 핀 데크 백월 네온 사인
    // 핀 데크 위 가림막(무늬 패널) + 핀 조명 + 옆 레인 벽 + 바닥 카펫
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 0.5), new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.85 }));
    backWall.position.set(0, 3, -13.2);
    const mask = new THREE.Mesh(new THREE.BoxGeometry(6, 1.4, 0.3), new THREE.MeshStandardMaterial({ map: canvasTex(512, 128, (g, w, h) => {
      g.fillStyle = '#2c3a4a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(${200 + Math.random() * 40 | 0},${150 + Math.random() * 60 | 0},90,0.5)`; g.lineWidth = 6; g.beginPath(); g.arc(Math.random() * w, h, 30 + Math.random() * 60, Math.PI, 0); g.stroke(); }
    }), roughness: 0.7 }));
    mask.position.set(0, 2.2, -11.6);
    const pinLight = new THREE.SpotLight(0xfff2dc, 14, 10, 0.7, 0.5, 1.4); pinLight.position.set(0, 2.0, -10.6); pinLight.target.position.set(0, 0, -11.5);
    scene.add(backWall, mask, pinLight, pinLight.target);
    const carpet = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#2a2a3a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.fillStyle = ['#4a3a5a', '#3a4a5a', '#5a4a3a'][i % 3]; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 8, 0, 7); g.fill(); } speckle(g, w, h, 6000, ['rgba(0,0,0,0.2)', 'rgba(255,255,255,0.05)'], [1, 2]); }, { repeat: [12, 12] }), roughness: 0.98 })), false, true);
    carpet.rotation.x = -Math.PI / 2; carpet.position.y = -0.32;
    scene.add(carpet);
    for (const sx of [-1, 1]) {
      const next = shadowed(new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.3, 24), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.15 })), false, true);
      next.position.set(sx * 6.4, -0.15, -0.8); scene.add(next);
    }

    // 대리석 무늬 볼
    const ballTex = canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = '#1f3a5a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(${120 + Math.random() * 80 | 0},${150 + Math.random() * 60 | 0},200,${0.2 + Math.random() * 0.3})`; g.lineWidth = 2 + Math.random() * 6; g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
      g.fillStyle = '#0a0a0a'; for (const [x, y] of [[120, 40], [136, 40], [128, 62]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    });
    bowlBallMesh = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.08, metalness: 0.1 })));
    bowlBallMesh.position.set(0, 0.42, 9.2);
    scene.add(bowlBallMesh);

    aimArrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.4, 3), new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.45 }));
    aimArrow.rotation.x = -Math.PI / 2;
    aimArrow.position.set(0, 0.12, 7.2);
    scene.add(aimArrow);
  } else if (isPub) {
    // 영국식 나무 펍 벽면 + 정식 20섹터 브리스틀 다트보드
    const woodWall = canvasTex(512, 512, (g, w, h) => {
      g.save(); g.translate(w, 0); g.rotate(Math.PI / 2);
      surf.planks({ base: [84, 54, 34], n: 8, varied: 0.2 })(g, h, w);
      g.restore();
    }, { repeat: [3, 2] });
    const wall = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(24, 16), new THREE.MeshStandardMaterial({ map: woodWall, roughness: 0.85 })), false, true);
    wall.position.set(0, 2.2, -0.35);
    scene.add(wall);

    const dartTex = canvasTex(1024, 1024, (g, w, h) => {
      const cx = w / 2, cy = h / 2, R = 415;
      g.fillStyle = '#09090b'; g.beginPath(); g.arc(cx, cy, 500, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 20; i++) {
        const a0 = -Math.PI / 2 + ((i - 0.5) * Math.PI * 2) / 20;
        const a1 = -Math.PI / 2 + ((i + 0.5) * Math.PI * 2) / 20;
        const drawWedge = (rOut, rIn, col) => {
          g.beginPath(); g.arc(cx, cy, rOut, a0, a1); g.arc(cx, cy, rIn, a1, a0, true); g.closePath();
          g.fillStyle = col; g.fill();
        };
        const even = i % 2 === 0;
        drawWedge(R, R * 0.91, even ? '#a8322c' : '#2f6a3a');         // Double ring
        drawWedge(R * 0.91, R * 0.65, even ? '#1c1a18' : '#e3d6b4');  // Outer single
        drawWedge(R * 0.65, R * 0.56, even ? '#a8322c' : '#2f6a3a');  // Triple ring
        drawWedge(R * 0.56, R * 0.17, even ? '#1c1a18' : '#e3d6b4');  // Inner single
        // 숫자
        const am = (a0 + a1) / 2;
        g.fillStyle = '#f8fafc'; g.font = 'bold 42px system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(DART_SECTORS[i]), cx + Math.cos(am) * 456, cy + Math.sin(am) * 456);
      }
      g.beginPath(); g.arc(cx, cy, R * 0.17, 0, Math.PI * 2); g.fillStyle = '#2f6a3a'; g.fill();
      g.beginPath(); g.arc(cx, cy, R * 0.08, 0, Math.PI * 2); g.fillStyle = '#a8322c'; g.fill();
      // 사이잘 섬유 결 + 철사 링
      speckle(g, w, h, 40000, ['rgba(0,0,0,0.12)', 'rgba(255,240,210,0.08)'], [1, 2]);
      g.strokeStyle = 'rgba(200,200,195,0.8)'; g.lineWidth = 2;
      for (const r of [1, 0.91, 0.65, 0.56, 0.17, 0.08]) { g.beginPath(); g.arc(cx, cy, R * r, 0, Math.PI * 2); g.stroke(); }
    });
    const board = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.28, 48), [
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ map: dartTex, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x09090b }),
    ]));
    board.rotation.x = Math.PI / 2;
    board.position.set(0, 2.2, 0);
    scene.add(board);

    const lamp = new THREE.SpotLight(0xffe2b0, 14, 18, 0.6, 0.6, 1.4);
    lamp.target.position.set(0, 2.2, 0); scene.add(lamp.target);
    lamp.position.set(0, 5.2, 3.2);
    scene.add(lamp);

    dartReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.22, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff0c8, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
    );
    dartReticle.position.set(0, 2.2, 0.25);
    scene.add(dartReticle);
  } else {
    // 에메랄드 펠트 카지노 / 전통 마작 테이블
    const feltTex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = kind === 'mahjong' ? '#2c5a48' : '#2a5a3e';
      g.fillRect(0, 0, w, h);
      // 펠트 결: 촘촘한 섬유 + 부드러운 얼룩
      speckle(g, w, h, 40000, ['rgba(255,255,255,0.035)', 'rgba(0,0,0,0.07)'], [1, 2]);
      for (let i = 0; i < 30; i++) { const x = Math.random() * w, y = Math.random() * h, r = 30 + Math.random() * 80; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,0,0.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
      g.strokeStyle = 'rgba(220,190,120,0.35)'; g.lineWidth = 4;
      if (kind === 'mahjong') g.strokeRect(110, 110, w - 220, h - 220);
      else { g.beginPath(); g.arc(w / 2, h / 2, 175, 0, Math.PI * 2); g.stroke(); }
    });
    const tableW = kind === 'mahjong' ? 14.5 : 17;
    const tableH = kind === 'mahjong' ? 14.5 : 13;
    const felt = shadowed(new THREE.Mesh(new THREE.BoxGeometry(tableW, 0.5, tableH), new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.92 })), false, true);
    felt.position.y = -0.25;
    // 가죽 쿠션 레일 + 나무 바닥 + 테이블 위 매단 등
    const railMat = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.55, map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#7a6a5a'; g.fillRect(0, 0, w, h); speckle(g, w, h, 4000, ['rgba(0,0,0,0.25)', 'rgba(255,255,255,0.1)'], [1, 2]); }, { repeat: [6, 1] }) });
    const floorRoom = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, surf.planks({ base: [96, 66, 44], n: 10 }), { repeat: [10, 10] }), roughness: 0.55 })), false, true);
    floorRoom.rotation.x = -Math.PI / 2; floorRoom.position.y = -3.2;
    scene.add(floorRoom);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 2.2, 1.0, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x2e4a3a, roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide }));
    shade.position.set(0, 9.5, 0);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffd8a0, emissiveIntensity: 2.5 }));
    bulb.material.userData.glow = true; bulb.position.set(0, 9.2, 0);
    const pendant = new THREE.SpotLight(0xffe4bc, 26, 26, 0.75, 0.6, 1.3);
    pendant.position.set(0, 9.2, 0); pendant.target.position.set(0, 0, 0); pendant.castShadow = true; pendant.shadow.mapSize.set(1024, 1024);
    scene.add(shade, bulb, pendant, pendant.target);
    const rails = [
      [0, 0.2, -tableH / 2 - 0.3, tableW + 1.2, 0.85, 0.65],
      [0, 0.2, tableH / 2 + 0.3, tableW + 1.2, 0.85, 0.65],
      [-tableW / 2 - 0.3, 0.2, 0, 0.65, 0.85, tableH + 1.2],
      [tableW / 2 + 0.3, 0.2, 0, 0.65, 0.85, tableH + 1.2],
    ];
    scene.add(felt);
    for (const [rx, ry, rz, rw, rh, rd] of rails) {
      const r = shadowed(new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), railMat));
      r.position.set(rx, ry, rz);
      scene.add(r);
    }
    cardStageGroup = new THREE.Group();
    scene.add(cardStageGroup);
  }

  naturalize(scene, { bump: 0.15 });

  function makePinMesh() {
    const g = new THREE.Group();
    const wMat = new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.18 });
    const rMat = new THREE.MeshStandardMaterial({ color: 0xa8322c, roughness: 0.22 });
    const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, 0.72, 12), wMat)); body.position.y = 0.36;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.22, 10), rMat); neck.position.y = 0.82;
    const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), wMat)); head.position.y = 1.02;
    g.add(body, neck, head);
    return g;
  }

  function makeDartMesh(colorHex = 0xef4444) {
    const g = new THREE.Group();
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.35, 8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8 }));
    tip.rotation.x = -Math.PI / 2; tip.position.z = -0.18;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.65, 10), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.3 }));
    barrel.rotation.x = Math.PI / 2; barrel.position.z = 0.3;
    const flight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.26), new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6, side: THREE.DoubleSide }));
    flight.position.z = 0.78;
    g.add(tip, barrel, flight);
    return g;
  }

  function makeCardMesh(card, selected = false) {
    const geo = new THREE.BoxGeometry(1.18, 0.04, 1.66);
    const faceMat = new THREE.MeshStandardMaterial({ map: getCardTex(card), roughness: 0.55, emissive: selected ? 0xd97706 : 0x000000, emissiveIntensity: selected ? 0.14 : 0 });
    const backMat = new THREE.MeshStandardMaterial({ map: getCardTex(null), roughness: 0.6 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.6 });
    return shadowed(new THREE.Mesh(geo, [edgeMat, edgeMat, faceMat, backMat, edgeMat, edgeMat]));
  }

  function makeMahjongMesh(tile, selected = false) {
    const geo = new THREE.BoxGeometry(0.76, 0.48, 1.04);
    const faceMat = new THREE.MeshStandardMaterial({ map: getMahjongTex(tile), roughness: 0.45, emissive: selected ? 0xd97706 : 0x000000, emissiveIntensity: selected ? 0.14 : 0 });
    const backMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.45 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xf5f5dc, roughness: 0.5 });
    return shadowed(new THREE.Mesh(geo, [sideMat, sideMat, faceMat, backMat, sideMat, sideMat]));
  }

  const colorMap = new Map();
  let colorSeq = 0;
  function getColor(id) {
    if (!colorMap.has(id)) colorMap.set(id, COLORS[colorSeq++ % COLORS.length]);
    return colorMap.get(id);
  }

  let game = null;
  let shake = 0;
  let mine = null; // 이 화면에서 키보드로 참가한 사람의 손패(private)
  const seatTags = []; // 자리 이름표 { el, v }

  /**
   * 여럿이 할 때: 손패는 각자 휴대폰에만 있으니 큰 화면에는 엎어 놓은 카드와 이름만 보여준다.
   * seats = [{ name, count, cur, out, faces, note }] (faces가 있으면 공개된 패)
   */
  function drawSeats(seats, z) {
    const width = 14, slot = width / seats.length;
    seats.forEach((s, i) => {
      const cx = (i - (seats.length - 1) / 2) * slot;
      const n = Math.min(s.count, kind === 'mahjong' ? 13 : 8);
      const cw = kind === 'mahjong' ? 0.76 : 1.18;
      const lap = kind === 'mahjong' ? 1.06 : n > 2 ? 0.34 : 1.04; // 한 장마다 옆으로 옮기는 비율(카드는 겹치고 패는 나란히)
      const scale = Math.min(1, (slot * 0.9) / (cw * Math.max(2.1, 1 + (n - 1) * lap)));
      const step = cw * scale * lap;
      for (let k = 0; k < n; k++) {
        const face = s.faces && s.faces[k];
        const m = kind === 'mahjong' ? makeMahjongMesh('5z') : makeCardMesh(face || null, !!face);
        m.scale.setScalar(scale);
        m.position.set(cx + (k - (n - 1) / 2) * step, (s.cur ? 0.62 : 0.4) + k * 0.012, z);
        m.rotation.x = kind === 'mahjong' ? Math.PI + 0.25 : 0.42;
        if (!face && kind !== 'mahjong') m.rotation.y = (k - (n - 1) / 2) * -0.03;
        cardStageGroup.add(m);
      }
      const el = document.createElement('div');
      el.className = `seat-tag${s.cur ? ' cur' : ''}${s.out ? ' out' : ''}`;
      el.innerHTML = `<b>${esc(s.name)}</b><span>${esc(s.note)}</span>`;
      document.getElementById('labels').appendChild(el);
      seatTags.push({ el, v: new THREE.Vector3(cx, 0.2, z + 1.25) });
    });
  }

  function sync(g) {
    game = g;
    if (g.phase === 'play') {
      hudEl.classList.remove('hidden');
      if (isBowl) {
        pillEl.innerHTML = `🎳 <b>${g.frame}/${g.maxFrames}F (${g.rollInFrame}구)</b> · ${esc(g.currentName)}`;
        subEl.textContent = g.spin < 0 ? '↙ 좌커브 설정' : g.spin > 0 ? '↘ 우커브 설정' : '⬆ 직구 설정 · A 파워 투구 / B 커브';
        powerBarEl.classList.toggle('hidden', g.stage !== 'aim');
        powerFillEl.style.width = `${Math.round((g.power || 0.5) * 100)}%`;
      } else if (isPub) {
        pillEl.innerHTML = `🎯 <b>${g.round}/${g.maxRounds}R (${g.dartInTurn}/3발)</b> · ${esc(g.currentName)}`;
        subEl.textContent = g.focus ? '✨ 호흡 집중 발동! (흔들림 최소화)' : '조준 후 A 다트 투척 / B 호흡 집중';
        powerBarEl.classList.add('hidden');
      } else if (kind === 'onecard') {
        const atk = g.attackStack > 0 ? ` · ⚠️공격 +${g.attackStack}` : '';
        pillEl.innerHTML = `🃏 <b>${esc(g.currentName)} 차례</b> · 바닥 ${SUIT_SYM[g.activeSuit] || ''}${g.topCard?.r || ''}${atk}`;
        subEl.textContent = g.lastAction || '';
      } else if (kind === 'poker') {
        pillEl.innerHTML = `♠️ <b>${g.handNum}/${g.maxHands}핸드 (${g.street.toUpperCase()})</b> · 팟 ${g.pot}칩`;
        subEl.textContent = g.lastAction || '';
      } else if (kind === 'mahjong') {
        pillEl.innerHTML = `🀄 <b>동${g.roundNum}국</b> · 패산 ${g.wallCount}장 · ${esc(g.currentName)} 차례`;
        subEl.textContent = g.lastAction || '';
      }
    } else {
      hudEl.classList.add('hidden');
    }

    // 모드별 3D 오브젝트 동기화
    if (isBowl) {
      if (bowlBallMesh && g.ball) bowlBallMesh.position.set(g.ball.x, 0.42, g.ball.z);
      if (aimArrow) {
        aimArrow.visible = g.stage === 'aim';
        aimArrow.position.set(g.aimX || 0, 0.14, 7.2);
        aimArrow.rotation.z = -(g.aimAngle || 0);
      }
      const keep = new Set();
      for (const p of g.pins || []) {
        keep.add(p.id);
        let m = pinMeshes.get(p.id);
        if (!m) { m = makePinMesh(); scene.add(m); pinMeshes.set(p.id, m); }
        m.position.set(p.x, 0, p.z);
        m.rotation.z = p.tilt || 0;
        m.rotation.x = p.standing ? 0 : (p.tilt || 0) * 0.6;
      }
      for (const [id, m] of pinMeshes) if (!keep.has(id)) { scene.remove(m); pinMeshes.delete(id); }
    } else if (isPub) {
      if (dartReticle && g.aim) {
        dartReticle.position.set(g.aim.x, 2.2 + g.aim.y, 0.22);
        dartReticle.material.color.setHex(g.focus ? 0x4ade80 : 0x38bdf8);
      }
      if (g.flying) {
        if (!flyingDartMesh) { flyingDartMesh = makeDartMesh(0xfacc15); scene.add(flyingDartMesh); }
        const p = g.flying.p;
        flyingDartMesh.visible = true;
        flyingDartMesh.position.set(g.flying.tx * p, 2.2 + g.flying.ty * p + Math.sin(p * Math.PI) * 1.15, 7.5 * (1 - p) + 0.16);
        flyingDartMesh.rotation.x = (0.5 - p) * 0.45;
      } else if (flyingDartMesh) {
        flyingDartMesh.visible = false;
      }
      const keep = new Set();
      for (const d of g.stuckDarts || []) {
        keep.add(d.id);
        if (!stuckDartMeshes.has(d.id)) {
          const dm = makeDartMesh(parseInt(getColor(d.owner).slice(1), 16));
          dm.position.set(d.x, 2.2 + d.y, 0.18);
          dm.userData.wiggle = 0.4;
          scene.add(dm);
          stuckDartMeshes.set(d.id, dm);
        }
      }
      for (const [id, m] of stuckDartMeshes) if (!keep.has(id)) { scene.remove(m); stuckDartMeshes.delete(id); }
    } else if (cardStageGroup) {
      // 카드/마작 테이블 동적 재구성 (저빈도 턴제이므로 깨끗하게 갱신)
      while (cardStageGroup.children.length) cardStageGroup.remove(cardStageGroup.children[0]);
      selectedCardMesh = null;
      for (const s of seatTags.splice(0)) s.el.remove();
      const live = g.phase === 'play';
      const own = live && mine && mine.ui === kind ? mine : null; // 키보드 참가자의 패

      if (kind === 'onecard') {
        // 중앙 덱 + 버린 카드
        const deck = makeCardMesh(null, false); deck.position.set(-1.6, 0.18, -0.5);
        cardStageGroup.add(deck);
        if (g.topCard) {
          const top = makeCardMesh(g.topCard, false); top.position.set(1.2, 0.12, -0.5);
          cardStageGroup.add(top);
        }
        const hand = own ? own.hand : g.viewHand || [];
        const cursor = own ? own.cursor : g.viewCursor;
        if (live && !g.viewHand) drawSeats(g.players.map((p) => ({ name: p.name, count: p.cardCount, cur: p.myTurn, out: p.out, note: p.out ? '탈락' : `${p.cardCount}장` })), own ? -4.3 : 3.5);
        hand.forEach((c, i) => {
          const sel = i === cursor;
          const m = makeCardMesh(c, sel);
          const x = (i - (hand.length - 1) / 2) * Math.min(1.3, 12 / Math.max(1, hand.length));
          m.position.set(x, sel ? 1.2 : 0.65, 4.4);
          m.rotation.x = 0.72;
          if (sel) { m.userData.baseY = 1.2; selectedCardMesh = m; }
          cardStageGroup.add(m);
        });
      } else if (kind === 'poker') {
        // 중앙 커뮤니티 카드 5장 + 칩 스택
        (g.community || []).forEach((c, i) => {
          const m = makeCardMesh(c, false);
          m.position.set((i - 2) * 1.45, 0.08, -1.0);
          cardStageGroup.add(m);
        });
        const chipStacks = Math.min(8, Math.max(1, Math.floor((g.pot || 0) / 40)));
        for (let s = 0; s < chipStacks; s++) {
          const ch = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.25 + (s % 3) * 0.14, 16), new THREE.MeshStandardMaterial({ color: s % 2 ? 0xef4444 : 0xfacc15, roughness: 0.3 })));
          ch.position.set((s - chipStacks / 2) * 0.85, 0.18, 1.3);
          cardStageGroup.add(ch);
        }
        if (live && (!g.viewHole || g.reveal)) {
          drawSeats(g.players.map((p) => ({ name: p.name, count: p.holeCount, faces: p.hole, cur: p.myTurn && !g.reveal, out: p.folded, note: p.folded ? '폴드' : g.reveal && p.bestHand ? p.bestHand : `${p.chips}칩` })), own && !g.reveal ? -4.3 : 3.5);
        }
        if (!g.reveal) (own ? own.hand : g.viewHole || []).forEach((c, i) => {
          const m = makeCardMesh(c, true);
          m.position.set((i - 0.5) * 1.65, 0.9, 4.4);
          m.rotation.x = 0.72;
          cardStageGroup.add(m);
        });
      } else if (kind === 'mahjong') {
        // 4인 버림패 강(River) + 내 14장 손패 랙
        const seatPos = [[0, 2.3, 0], [2.4, 0, -Math.PI / 2], [0, -2.3, Math.PI], [-2.4, 0, Math.PI / 2]];
        (g.seats || []).forEach((st, sIdx) => {
          const [sx, sz, rot] = seatPos[sIdx % 4];
          const grp = new THREE.Group();
          grp.position.set(sx, 0, sz); grp.rotation.y = rot;
          (st.discards || []).forEach((t, di) => {
            const tm = makeMahjongMesh(t, false);
            tm.scale.setScalar(0.68);
            tm.position.set(((di % 6) - 2.5) * 0.58, 0.18, Math.floor(di / 6) * 0.78);
            grp.add(tm);
          });
          cardStageGroup.add(grp);
        });
        const hand = own ? own.hand : g.viewHand || [];
        const cursor = own ? own.cursor : g.viewCursor;
        if (live && !g.viewHand) drawSeats((g.seats || []).map((s) => ({ name: s.name, count: s.count, cur: s.id === g.currentId, note: `${s.wind} · ${s.score}점${s.riichi ? ' · 리치' : ''}` })), own ? -5.8 : 5.0);
        hand.forEach((t, i) => {
          const sel = i === cursor;
          const m = makeMahjongMesh(t, sel);
          m.position.set((i - (hand.length - 1) / 2) * 0.84, sel ? 1.1 : 0.65, 5.6);
          m.rotation.x = 0.85;
          if (sel) { m.userData.baseY = 1.1; selectedCardMesh = m; }
          cardStageGroup.add(m);
        });
      }
    }

    // 플레이어 색상 맵 동기화
    (g.players || []).forEach((p) => {
      const col = (p.cosmetics && p.cosmetics.color) || getColor(p.id);
      colorMap.set(p.id, col);
    });
    session.renderUI(g);
  }

  const sound = createSound(kind, $('soundBtn'));
  const sfx = (name, x) => sound.sfx(name, x == null ? {} : { pan: Math.max(-1, Math.min(1, x / 10)) });
  const session = createViewerSession({
    gameKind: kind,
    params,
    colorOf: colorMap,
    sound,
    sfx,
    onSync: sync,
    onFx,
    onPrivate: (d) => { mine = d; if (game) sync(game); },
    formatResult: (p) => p.scoreText || `${p.score}점`,
    musicLevels: [0.15, 0.24],
  });
  const { net, popAt } = session;

  function onFx(m) {
    if (m.fx === 'strike') {
      spawnParticles(0, 1.4, -9, 0xfacc15, 28, 8.5);
      popAt(0, 2.3, -9, m.label || '⚡ STRIKE!!', 'big');
      shake = Math.max(shake, 0.45);
      sfx('strikeFanfare');
    } else if (m.fx === 'spare') {
      spawnParticles(0, 1.3, -9, 0x38bdf8, 18, 6.5);
      popAt(0, 2.1, -9, m.label || '✨ SPARE!', 'big');
      shake = Math.max(shake, 0.25);
      sfx('strikeFanfare');
    } else if (m.fx === 'pin') {
      spawnParticles(m.x || 0, 0.9, m.z || -9, 0xfef08a, 8, 5.5);
      shake = Math.max(shake, 0.14);
      sfx('pinCrash', m.x);
    } else if (m.fx === 'bullseye') {
      spawnParticles(m.x || 0, 2.2 + (m.y || 0), 0.3, 0xfacc15, 24, 7.5);
      popAt(m.x || 0, 2.6 + (m.y || 0), 0.3, m.label || '🎯 BULLSEYE!', 'big');
      shake = Math.max(shake, 0.28);
      sfx('bullseyeBell', m.x);
    } else if (m.fx === 'triple') {
      spawnParticles(m.x || 0, 2.2 + (m.y || 0), 0.3, 0x38bdf8, 16, 6);
      popAt(m.x || 0, 2.5 + (m.y || 0), 0.3, m.label || 'TRIPLE!', 'big');
      sfx('bullseyeBell', m.x);
    } else if (m.fx === 'dartHit') {
      spawnParticles(m.x || 0, 2.2 + (m.y || 0), 0.25, 0xfef08a, 6, 3.5);
      if (m.label) popAt(m.x || 0, 2.5 + (m.y || 0), 0.25, m.label, '');
      sfx('dartThud', m.x);
    } else if (m.fx === 'playCard') {
      if (m.card) launchArc(makeCardMesh(m.card, false), new THREE.Vector3(0, 1.2, 4.4), new THREE.Vector3(1.2, 0.2, -0.5), 2.3, 0.34, Math.PI * 2);
      if (m.label) popAt(1.2, 1.8, -0.5, m.label, m.label.includes('원카드') ? 'big' : '');
      sfx('cardSlide');
    } else if (m.fx === 'chip') {
      const chip = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 16), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25 }));
      launchArc(chip, new THREE.Vector3(0, 0.8, 4.4), new THREE.Vector3(0, 0.25, 1.3), 2.1, 0.36, Math.PI);
      if (m.label) popAt(0, 1.8, 1.3, m.label, '');
      sfx('chipClink');
    } else if (m.fx === 'potWin') {
      spawnParticles(0, 1.5, 1.0, 0xfacc15, 24, 7.5);
      popAt(0, 2.3, 0, m.label || '🏆 POT WIN!', 'big');
      sfx('mahjongFanfare');
    } else if (m.fx === 'discard') {
      if (m.tile) launchArc(makeMahjongMesh(m.tile, false), new THREE.Vector3(0, 1.1, 5.4), new THREE.Vector3(0, 0.25, 2.1), 1.8, 0.28, Math.PI * 0.5);
      sfx('tileClack');
    } else if (m.fx === 'riichi') {
      spawnParticles(0, 1.5, 2.5, 0xf97316, 18, 6.5);
      popAt(0, 2.2, 2.5, m.label || '🔥 리치!', 'big');
      sfx('riichiGong');
    } else if (m.fx === 'mahjongWin') {
      spawnParticles(0, 1.8, 0, 0xfacc15, 28, 8);
      popAt(0, 2.4, 0, m.label || '🀄 화료!', 'big');
      shake = Math.max(shake, 0.32);
      sfx('mahjongFanfare');
    } else if (m.fx === 'throw') {
      sfx(isBowl ? 'bowlRoll' : isPub ? 'dartWhoosh' : 'dash');
    } else if (m.fx === 'deal' || m.fx === 'draw') {
      sfx('cardDeal');
    } else if (m.fx === 'spin' || m.fx === 'focus') {
      sfx('tick');
    } else if (m.fx === 'bad' || m.fx === 'fold') {
      sfx('hurt');
    }
  }

  const { composer } = createComposer({ renderer, scene, camera, bloom: [0.12, 0.3, 0.98], fov: [56, 44] });
  const camPos = playCam.clone();
  const clock = new THREE.Timer();
  const tagV = new THREE.Vector3();

  function loop() {
    clock.update();
    const dt = Math.min(0.05, clock.getDelta());
    const t = clock.getElapsed();
    skyUpdate(t);

    // 선택된 카드/마작패 부드러운 호흡 애니메이션
    if (selectedCardMesh) {
      selectedCardMesh.position.y = (selectedCardMesh.userData.baseY || 1.1) + Math.sin(t * 5.5) * 0.08;
    }
    // 날아가는 카드 · 마작패 · 포커칩 포물선 애니메이션
    for (let i = flyingAnims.length - 1; i >= 0; i--) {
      const a = flyingAnims[i];
      a.age += dt;
      const u = Math.min(1, a.age / a.dur);
      const ease = 1 - (1 - u) * (1 - u);
      a.m.position.lerpVectors(a.from, a.to, ease);
      a.m.position.y += Math.sin(u * Math.PI) * a.arcH;
      a.m.rotation.y = a.spinY * u;
      if (u >= 1) { scene.remove(a.m); flyingAnims.splice(i, 1); }
    }
    // 볼링공 회전 & 네온 잔상 파티클
    if (isBowl && bowlBallMesh && game && game.ball && game.ball.active) {
      const dz = prevBowlZ - bowlBallMesh.position.z;
      bowlBallMesh.rotation.x -= Math.max(0.05, Math.abs(dz)) * 3.2;
      bowlBallMesh.rotation.z -= (game.spin || 0) * dt * 8;
      if (Math.random() < 0.45) spawnParticles(bowlBallMesh.position.x, 0.25, bowlBallMesh.position.z + 0.35, 0x38bdf8, 1, 1.6);
      prevBowlZ = bowlBallMesh.position.z;
    } else if (isBowl && bowlBallMesh) {
      prevBowlZ = bowlBallMesh.position.z;
    }
    // 다트 조준점 호흡 + 꽂힌 다트 탄성 진동
    if (isPub && dartReticle) {
      dartReticle.scale.setScalar(1 + Math.sin(t * 7) * 0.12);
    }
    if (isPub) {
      for (const dm of stuckDartMeshes.values()) {
        if (dm.userData.wiggle > 0) {
          dm.userData.wiggle = Math.max(0, dm.userData.wiggle - dt);
          const amp = dm.userData.wiggle * 0.38;
          dm.rotation.x = Math.sin(t * 55) * amp;
          dm.rotation.y = Math.cos(t * 48) * amp;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.age += dt;
      pt.vy -= 14 * dt;
      pt.m.position.x += pt.vx * dt;
      pt.m.position.y = Math.max(0.1, pt.m.position.y + pt.vy * dt);
      pt.m.position.z += pt.vz * dt;
      pt.m.scale.setScalar(Math.max(0.01, 1 - pt.age / pt.life));
      if (pt.age >= pt.life) { scene.remove(pt.m); particles.splice(i, 1); }
    }

    const want = !game || game.phase === 'lobby'
      ? new THREE.Vector3(Math.sin(t * 0.2) * 10, playCam.y + 1.5, Math.cos(t * 0.2) * 10)
      : playCam;
    camPos.lerp(want, 1 - Math.exp(-dt * 3.5));
    camera.position.copy(camPos);
    if (shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-dt * 9);
    }
    camera.lookAt(playTarget);

    for (const s of seatTags) {
      tagV.copy(s.v).project(camera);
      s.el.style.left = `${(tagV.x * 0.5 + 0.5) * innerWidth}px`;
      s.el.style.top = `${(-tagV.y * 0.5 + 0.5) * innerHeight}px`;
    }
    session.projectPops(camera, innerWidth, innerHeight);
    session.tickHUD(game);
    composer.render(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window[`__${kind}`] = { sound, scene, camera, renderer, get game() { return game; }, net, THREE };
}
