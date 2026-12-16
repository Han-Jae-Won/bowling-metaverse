import { createGenreViewer } from './genre-viewer.js';

export const GENRE_THEMES = {
  racing: {
    kind: 'racing', mode: 'racing', icon: '🏎️', title: '네온 서킷 3D 카트 레이싱',
    sky: 0x090d1a, floor: 0x1e293b, floorW: 29, floorH: 22, accent: 0x22d3ee, camPos: [0, 19, 17], soundKind: 'tank',
  },
  soccer: {
    kind: 'soccer', mode: 'ball', sub: 'soccer', icon: '⚽', title: '3D 풋살 아레나',
    sky: 0x0c2438, floor: 0x166534, floorW: 26, floorH: 17, accent: 0x4ade80, camPos: [0, 18, 17], soundKind: 'raccoon',
  },
  hockey: {
    kind: 'hockey', mode: 'ball', sub: 'hockey', icon: '🏒', title: '3D 네온 에어하키',
    sky: 0x071324, floor: 0xbae6fd, floorW: 26, floorH: 17, accent: 0x38bdf8, camPos: [0, 18, 16], soundKind: 'tank',
  },
  golf: {
    kind: 'golf', mode: 'golf', icon: '⛳', title: '3D 하늘섬 미니골프',
    sky: 0x1e3a5f, floor: 0x15803d, floorW: 24, floorH: 24, accent: 0xfef08a, camPos: [0, 19, 18], soundKind: 'raccoon',
  },
  sumo: {
    kind: 'sumo', mode: 'sumo', icon: '🥊', title: '3D 스모 링 아레나',
    sky: 0x261214, floor: 0x1c1917, accent: 0xf97316, camPos: [0, 15, 16], soundKind: 'tank',
  },
  volley: {
    kind: 'volley', mode: 'ball', sub: 'volley', icon: '🏐', title: '3D 비치 발리볼',
    sky: 0x0284c7, floor: 0xfcd34d, floorW: 26, floorH: 17, accent: 0xfde047, camPos: [0, 16, 18], soundKind: 'raccoon',
  },
  rhythm: {
    kind: 'rhythm', mode: 'rhythm', icon: '🎵', title: '3D 네온 비트 리듬',
    sky: 0x110722, floor: 0x0f172a, floorW: 16, floorH: 24, accent: 0xe879f9, camPos: [0, 14, 17], camLookZ: 1, soundKind: 'snake',
  },
  cooking: {
    kind: 'cooking', mode: 'cooking', icon: '👨‍🍳', title: '3D 혼돈의 주방 러시',
    sky: 0x27190e, floor: 0x44403c, floorW: 24, floorH: 20, accent: 0xf97316, camPos: [0, 17, 17], soundKind: 'raccoon',
  },
  fishing: {
    kind: 'fishing', mode: 'fishing', icon: '🎣', title: '3D 산호섬 대어 낚시',
    sky: 0x0369a1, floor: 0x0c4a6e, floorW: 26, floorH: 22, accent: 0x38bdf8, camPos: [0, 15, 18], soundKind: 'raccoon',
  },
  farm: {
    kind: 'farm', mode: 'farm', icon: '🌾', title: '3D 해피 팜 수확 대전',
    sky: 0x1d4ed8, floor: 0x3f6212, floorW: 24, floorH: 20, accent: 0xfacc15, camPos: [0, 17, 17], soundKind: 'raccoon',
  },
  delivery: {
    kind: 'delivery', mode: 'delivery', icon: '📦', title: '3D 스카이 드론 택배',
    sky: 0x0f172a, floor: 0x334155, floorW: 24, floorH: 20, accent: 0x22d3ee, camPos: [0, 17, 17], soundKind: 'tank',
  },
  dodgeball: {
    kind: 'dodgeball', mode: 'dodgeball', icon: '🏐', title: '3D 피구 왕국',
    sky: 0x2b1218, floor: 0x7c2d12, floorW: 22, floorH: 22, accent: 0xf43f5e, camPos: [0, 17, 17], soundKind: 'tank',
  },
  fall: {
    kind: 'fall', mode: 'fall', icon: '🏃', title: '3D 장애물 런 파쿠르',
    sky: 0x1e1b4b, floor: 0x312e81, floorW: 22, floorH: 26, accent: 0xf472b6, camPos: [0, 18, 20], soundKind: 'raccoon',
  },
  tag: {
    kind: 'tag', mode: 'tag', icon: '💣', title: '3D 폭탄 돌리기 술래잡기',
    sky: 0x1f0c14, floor: 0x27272a, floorW: 22, floorH: 22, accent: 0xef4444, camPos: [0, 17, 17], soundKind: 'tank',
  },
  paint: {
    kind: 'paint', mode: 'paint', icon: '🎨', title: '3D 스플래시 컬러 배틀',
    sky: 0x0f172a, floor: 0x0f172a, floorW: 22, floorH: 22, accent: 0xa855f7, camPos: [0, 18, 17], soundKind: 'raccoon',
  },
  king: {
    kind: 'king', mode: 'king', icon: '👑', title: '3D 왕좌의 언덕 쟁탈전',
    sky: 0x1e180c, floor: 0x292524, floorW: 22, floorH: 22, accent: 0xfacc15, camPos: [0, 17, 17], soundKind: 'tank',
  },
  defense: {
    kind: 'defense', mode: 'defense', icon: '🏰', title: '3D 크리스탈 타워 디펜스',
    sky: 0x091529, floor: 0x1e293b, floorW: 24, floorH: 24, accent: 0x38bdf8, camPos: [0, 19, 18], soundKind: 'tank',
  },
  breakout: {
    kind: 'breakout', mode: 'breakout', icon: '🧱', title: '3D 네온 브릭 브레이커',
    sky: 0x09081a, floor: 0x111827, floorW: 22, floorH: 22, accent: 0x22d3ee, camPos: [0, 18, 18], soundKind: 'snake',
  },
  pinball: {
    kind: 'pinball', mode: 'pinball', icon: '🎰', title: '3D 코스믹 핀볼 배틀',
    sky: 0x160826, floor: 0x1e1b4b, floorW: 22, floorH: 22, accent: 0xe879f9, camPos: [0, 18, 18], soundKind: 'snake',
  },
  memory: {
    kind: 'memory', mode: 'memory', icon: '🧠', title: '3D 바닥 기억 서바이벌',
    sky: 0x07131e, floor: 0x020617, accent: 0x4ade80, camPos: [0, 17, 16], soundKind: 'raccoon',
  },
};

export function bootGenre(kind) {
  const theme = GENRE_THEMES[kind];
  if (!theme) throw new Error(`Unknown genre: ${kind}`);
  return createGenreViewer(theme);
}
