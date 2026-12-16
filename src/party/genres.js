'use strict';
/*
 * 20종 신규 장르 3D 게임 정의 (스포츠 · 레이싱 · 리듬 · 시뮬레이션 · 파티 서바이벌 · 클래식 아케이드)
 */
const { SportsGame } = require('./sports-base');
const { SimGame } = require('./sim-base');
const { ArenaGame } = require('./arena-base');
const { ClassicGame } = require('./classic-base');

function makeClass(Base, def) {
  return class extends Base {
    static get kind() { return def.kind; }
    static get title() { return def.title; }
    static get buttons() { return def.buttons; }
    static get GENRE() { return def.genre; }
  };
}

const DEFS = [
  // 1~6: 스포츠 · 레이싱 · 격투 (SportsGame)
  {
    Base: SportsGame, kind: 'racing', title: '네온 서킷 3D 카트 레이싱',
    buttons: { A: '드리프트 부스트', B: '미사일 발사' },
    genre: { mode: 'racing', laps: 3, minPlayers: 4, durationMs: 120000, botNames: ['🤖 터보봇', '🤖 드리프트', '🤖 니트로'] },
  },
  {
    Base: SportsGame, kind: 'soccer', title: '3D 풋살 아레나',
    buttons: { A: '파워 슛', B: '질주 대시' },
    genre: { mode: 'ball', sub: 'soccer', winScore: 5, minPlayers: 4, durationMs: 120000, botNames: ['🤖 스트라이커', '🤖 미드필더', '🤖 수비수'] },
  },
  {
    Base: SportsGame, kind: 'hockey', title: '3D 네온 에어하키',
    buttons: { A: '슬랩 스매시', B: '스케이트 대시' },
    genre: { mode: 'ball', sub: 'hockey', winScore: 7, minPlayers: 2, durationMs: 110000, botNames: ['🤖 아이스킹', '🤖 골리봇'] },
  },
  {
    Base: SportsGame, kind: 'golf', title: '3D 하늘섬 미니골프',
    buttons: { A: '퍼팅 샷', B: '티샷 리셋' },
    genre: { mode: 'golf', minPlayers: 2, durationMs: 130000, botNames: ['🤖 프로골퍼', '🤖 캐디봇'] },
  },
  {
    Base: SportsGame, kind: 'sumo', title: '3D 스모 링 아레나',
    buttons: { A: '몸통 박치기', B: '지진 충격파' },
    genre: { mode: 'sumo', winScore: 15, minPlayers: 3, durationMs: 100000, botNames: ['🤖 요코즈나', '🤖 천하장사', '🤖 돌쇠봇'] },
  },
  {
    Base: SportsGame, kind: 'volley', title: '3D 비치 발리볼',
    buttons: { A: '점프 스파이크', B: '다이빙 리시브' },
    genre: { mode: 'ball', sub: 'volley', winScore: 7, minPlayers: 2, durationMs: 110000, botNames: ['🤖 스파이커', '🤖 비치에이스'] },
  },

  // 7~11: 리듬 · 요리 · 낚시 · 농장 · 택배 시뮬레이션 (SimGame)
  {
    Base: SimGame, kind: 'rhythm', title: '3D 네온 비트 리듬',
    buttons: { A: '비트 탭', B: '피버 버스트' },
    genre: { mode: 'rhythm', minPlayers: 2, durationMs: 95000, botNames: ['🤖 DJ네온', '🤖 비트마스터'] },
  },
  {
    Base: SimGame, kind: 'cooking', title: '3D 혼돈의 주방 러시',
    buttons: { A: '집기 · 조리 · 서빙', B: '주방 대시' },
    genre: { mode: 'cooking', minPlayers: 2, durationMs: 110000, botNames: ['🤖 수셰프', '🤖 파스타봇'] },
  },
  {
    Base: SimGame, kind: 'fishing', title: '3D 산호섬 대어 낚시',
    buttons: { A: '던지기 · 챔질', B: '황금 떡밥' },
    genre: { mode: 'fishing', minPlayers: 2, durationMs: 105000, botNames: ['🤖 강태공', '🤖 선장봇'] },
  },
  {
    Base: SimGame, kind: 'farm', title: '3D 해피 팜 수확 대전',
    buttons: { A: '심기 · 물 · 수확', B: '스프링클러' },
    genre: { mode: 'farm', minPlayers: 2, durationMs: 110000, botNames: ['🤖 농부봇', '🤖 트랙터'] },
  },
  {
    Base: SimGame, kind: 'delivery', title: '3D 스카이 드론 택배',
    buttons: { A: '화물 적재 · 배송', B: '터보 비행' },
    genre: { mode: 'delivery', minPlayers: 2, durationMs: 105000, botNames: ['🤖 로켓드론', '🤖 퀵봇'] },
  },

  // 12~16: 파티 서바이벌 · 장애물 · 영역 배틀 (ArenaGame)
  {
    Base: ArenaGame, kind: 'dodgeball', title: '3D 피구 왕국',
    buttons: { A: '투구 · 캐치', B: '회피 구르기' },
    genre: { mode: 'dodgeball', minPlayers: 4, durationMs: 100000, botNames: ['🤖 강속구', '🤖 불꽃슛', '🤖 회피왕'] },
  },
  {
    Base: ArenaGame, kind: 'fall', title: '3D 장애물 런 파쿠르',
    buttons: { A: '점프', B: '다이브 대시' },
    genre: { mode: 'fall', minPlayers: 4, durationMs: 110000, botNames: ['🤖 젤리빈', '🤖 러너봇', '🤖 점프킹'] },
  },
  {
    Base: ArenaGame, kind: 'tag', title: '3D 폭탄 돌리기 술래잡기',
    buttons: { A: '태클 대시', B: '회피 대시' },
    genre: { mode: 'tag', minPlayers: 4, durationMs: 95000, botNames: ['🤖 폭탄마', '🤖 번개발', '🤖 닌자봇'] },
  },
  {
    Base: ArenaGame, kind: 'paint', title: '3D 스플래시 컬러 배틀',
    buttons: { A: '페인트 분사', B: '대형 물감 폭탄' },
    genre: { mode: 'paint', minPlayers: 4, durationMs: 90000, botNames: ['🤖 브러시', '🤖 롤러봇', '🤖 스프레이'] },
  },
  {
    Base: ArenaGame, kind: 'king', title: '3D 왕좌의 언덕 쟁탈전',
    buttons: { A: '밀치기', B: '광역 충격파' },
    genre: { mode: 'king', minPlayers: 4, durationMs: 95000, botNames: ['🤖 왕관수호', '🤖 도전자', '🤖 돌격봇'] },
  },

  // 17~20: 타워 디펜스 · 벽돌 깨기 · 핀볼 · 기억력 퍼즐 (ClassicGame)
  {
    Base: ClassicGame, kind: 'defense', title: '3D 크리스탈 타워 디펜스',
    buttons: { A: '포탑 설치(20G)', B: '직접 사격' },
    genre: { mode: 'defense', minPlayers: 2, durationMs: 120000, botNames: ['🤖 엔지니어', '🤖 가디언'] },
  },
  {
    Base: ClassicGame, kind: 'breakout', title: '3D 네온 브릭 브레이커',
    buttons: { A: '파워 스매시', B: '패들 확장' },
    genre: { mode: 'breakout', minPlayers: 2, durationMs: 110000, botNames: ['🤖 아케이드', '🤖 리바운드'] },
  },
  {
    Base: ClassicGame, kind: 'pinball', title: '3D 코스믹 핀볼 배틀',
    buttons: { A: '플리퍼 샷', B: '멀티볼 투입' },
    genre: { mode: 'pinball', minPlayers: 2, durationMs: 105000, botNames: ['🤖 잭팟봇', '🤖 코스모'] },
  },
  {
    Base: ClassicGame, kind: 'memory', title: '3D 바닥 기억 서바이벌',
    buttons: { A: '점프', B: '긴급 대시' },
    genre: { mode: 'memory', minPlayers: 3, durationMs: 110000, botNames: ['🤖 암기왕', '🤖 천재봇', '🤖 퀴즈봇'] },
  },
];

const GENRE_GAMES = {};
for (const d of DEFS) GENRE_GAMES[d.kind] = makeClass(d.Base, d);

module.exports = { GENRE_GAMES, GENRE_DEFS: DEFS };
