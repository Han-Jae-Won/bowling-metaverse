import { createGenreViewer } from './genre-viewer.js';

export const GENRE_THEMES = {
  racing: {
    kind: 'racing', light: 'dusk', mode: 'racing', icon: '🏎️', title: '네온 서킷 3D 카트 레이싱',
    sky: 0x0b1024, skyGrad: [0x2a1444, 0x0f173a, 0x050816], stars: true, moon: true,
    floor: 0x1e293b, accent: 0x22d3ee, camPos: [0, 16.5, 19.5], soundKind: 'tank',
  },
  soccer: {
    kind: 'soccer', light: 'night', mode: 'ball', sub: 'soccer', icon: '⚽', title: '3D 풋살 아레나',
    sky: 0x102845, skyGrad: [0x2c4e75, 0x132c4d, 0x081326], stars: true, moon: true,
    floor: 0x166534, accent: 0x4ade80, camPos: [0, 16.5, 17.5], soundKind: 'raccoon',
  },
  hockey: {
    kind: 'hockey', light: 'indoor', mode: 'ball', sub: 'hockey', icon: '🏒', title: '3D 네온 에어하키',
    sky: 0x09162a, skyGrad: [0x1c3d66, 0x0d2140, 0x050c1a], stars: true,
    floor: 0xbae6fd, accent: 0x38bdf8, camPos: [0, 17, 16], soundKind: 'tank',
  },
  golf: {
    kind: 'golf', light: 'day', mode: 'golf', icon: '⛳', title: '3D 하늘섬 미니골프',
    sky: 0x38bdf8, skyGrad: [0xbae6fd, 0x38bdf8, 0x0369a1], sun: true, clouds: true, fogDensity: 0.008,
    floor: 0x15803d, accent: 0xfef08a, camPos: [0, 18, 19], soundKind: 'raccoon',
  },
  sumo: {
    kind: 'sumo', light: 'indoor', mode: 'sumo', icon: '🥊', title: '3D 스모 링 아레나',
    sky: 0x261214, skyGrad: [0x5c2018, 0x2b1114, 0x120608],
    floor: 0x1c1917, accent: 0xf97316, camPos: [0, 13.5, 16.5], soundKind: 'tank',
  },
  volley: {
    kind: 'volley', light: 'day', mode: 'ball', sub: 'volley', icon: '🏐', title: '3D 비치 발리볼',
    sky: 0x38bdf8, skyGrad: [0xfde68a, 0x38bdf8, 0x0284c7], sun: true, clouds: true, fogDensity: 0.008,
    floor: 0xfcd34d, accent: 0xfde047, camPos: [0, 14.5, 18.5], soundKind: 'raccoon',
  },
  rhythm: {
    kind: 'rhythm', light: 'night', mode: 'rhythm', icon: '🎵', title: '3D 네온 비트 리듬',
    sky: 0x110722, skyGrad: [0x4c1d95, 0x1e1b4b, 0x070414], stars: true,
    floor: 0x0f172a, accent: 0xe879f9, camPos: [0, 9.8, 16.5], camLookZ: 0.5, soundKind: 'snake',
  },
  cooking: {
    kind: 'cooking', light: 'indoor', mode: 'cooking', icon: '👨‍🍳', title: '3D 혼돈의 주방 러시',
    sky: 0x2c1a0e, skyGrad: [0x7c3a16, 0x3f1d0b, 0x1c0d06],
    floor: 0x44403c, accent: 0xf97316, camPos: [0, 15.5, 16.5], soundKind: 'raccoon',
  },
  fishing: {
    kind: 'fishing', light: 'day', mode: 'fishing', icon: '🎣', title: '3D 산호섬 대어 낚시',
    sky: 0x38bdf8, skyGrad: [0xfed7aa, 0x38bdf8, 0x0284c7], sun: true, clouds: true, fogDensity: 0.008,
    floor: 0x0c4a6e, accent: 0x38bdf8, camPos: [0, 11.2, 16.8], camLookZ: -1, soundKind: 'raccoon',
  },
  farm: {
    kind: 'farm', light: 'day', mode: 'farm', icon: '🌾', title: '3D 해피 팜 수확 대전',
    sky: 0x60a5fa, skyGrad: [0xfef08a, 0x60a5fa, 0x1d4ed8], sun: true, clouds: true, fogDensity: 0.008,
    floor: 0x3f6212, accent: 0xfacc15, camPos: [0, 16, 17], soundKind: 'raccoon',
  },
  delivery: {
    kind: 'delivery', light: 'dusk', mode: 'delivery', icon: '📦', title: '3D 스카이 드론 택배',
    sky: 0x0f172a, skyGrad: [0x312e81, 0x0f172a, 0x020617], stars: true, moon: true,
    floor: 0x334155, accent: 0x22d3ee, camPos: [0, 15.5, 17.5], soundKind: 'tank',
  },
  dodgeball: {
    kind: 'dodgeball', light: 'indoor', mode: 'dodgeball', icon: '🏐', title: '3D 피구 왕국',
    sky: 0x2b1218, skyGrad: [0x7c2d12, 0x3b1218, 0x17060a],
    floor: 0x9a3412, accent: 0xf43f5e, camPos: [0, 16.5, 17], soundKind: 'tank',
  },
  fall: {
    kind: 'fall', light: 'day', mode: 'fall', icon: '🏃', title: '3D 장애물 런 파쿠르',
    sky: 0x60a5fa, skyGrad: [0xf9a8d4, 0x818cf8, 0x312e81], sun: true, clouds: true, fogDensity: 0.008,
    floor: 0x312e81, accent: 0xf472b6, camPos: [0, 16.5, 20.5], soundKind: 'raccoon',
  },
  tag: {
    kind: 'tag', light: 'dusk', mode: 'tag', icon: '💣', title: '3D 폭탄 돌리기 술래잡기',
    sky: 0x1f0c14, skyGrad: [0x7f1d1d, 0x27121a, 0x0d060a], stars: true,
    floor: 0x27272a, accent: 0xef4444, camPos: [0, 16.5, 16.5], soundKind: 'tank',
  },
  paint: {
    kind: 'paint', light: 'day', mode: 'paint', icon: '🎨', title: '3D 스플래시 컬러 배틀',
    sky: 0x13112b, skyGrad: [0x581c87, 0x1e1b4b, 0x09081a], stars: true,
    floor: 0x0f172a, accent: 0xa855f7, camPos: [0, 17.5, 16.5], soundKind: 'raccoon',
  },
  king: {
    kind: 'king', light: 'dusk', mode: 'king', icon: '👑', title: '3D 왕좌의 언덕 쟁탈전',
    sky: 0x271c0c, skyGrad: [0x92400e, 0x3b220d, 0x140b05], moon: true, stars: true,
    floor: 0x292524, accent: 0xfacc15, camPos: [0, 16, 16.5], soundKind: 'tank',
  },
  defense: {
    kind: 'defense', light: 'dusk', mode: 'defense', icon: '🏰', title: '3D 크리스탈 타워 디펜스',
    sky: 0x091529, skyGrad: [0x1e3a8a, 0x0f1f40, 0x050a18], stars: true, moon: true,
    floor: 0x1e293b, accent: 0x38bdf8, camPos: [0, 18.5, 18], soundKind: 'tank',
  },
  breakout: {
    kind: 'breakout', light: 'indoor', mode: 'breakout', icon: '🧱', title: '3D 네온 브릭 브레이커',
    sky: 0x09081a, skyGrad: [0x164e63, 0x0f172a, 0x040610], stars: true,
    floor: 0x111827, accent: 0x22d3ee, camPos: [0, 17.5, 16.5], soundKind: 'snake',
  },
  pinball: {
    kind: 'pinball', light: 'indoor', mode: 'pinball', icon: '🎰', title: '3D 코스믹 핀볼 배틀',
    sky: 0x160826, skyGrad: [0x701a75, 0x2e1065, 0x0a0418], stars: true,
    floor: 0x1e1b4b, accent: 0xe879f9, camPos: [0, 17.5, 16.5], soundKind: 'snake',
  },
  memory: {
    kind: 'memory', light: 'night', mode: 'memory', icon: '🧠', title: '3D 바닥 기억 서바이벌',
    sky: 0x07131e, skyGrad: [0x064e3b, 0x0c1e30, 0x020612], stars: true,
    floor: 0x020617, accent: 0x4ade80, camPos: [0, 16.5, 16], soundKind: 'raccoon',
  },
};

export function bootGenre(kind) {
  const theme = GENRE_THEMES[kind];
  if (!theme) throw new Error(`Unknown genre: ${kind}`);
  return createGenreViewer(theme);
}
