'use strict';
/*
 * 🌋 화산섬 최후의 탈출: 3장 스토리 3D 재난 액션 (밀림 보급 → 용암 협곡 → 절벽 구조선 탈출)
 */
const { StoryGame } = require('./story-base');

class EscapeGame extends StoryGame {
  static get kind() { return 'escape'; }
  static get title() { return '화산섬 최후의 탈출'; }
  static get buttons() { return { A: '점프', B: '터보 질주' }; }
  static get defaultName() { return '탐험대'; }
  static get STORY() {
    return {
      allyName: '🤖 구조대원 NPC',
      abilityA: 'jump',
      abilityB: 'dash',
      cdA: 950, cdB: 2100,
      speed: 5.8, hp: 5, durationMs: 180000,
      epilogue: '화산 대폭발 직전 구조선에 올라타 무사히 섬을 탈출했습니다!',
      chapters: [
        {
          title: '진동하는 밀림', type: 'collect', goal: 5, itemKind: 'fuel', enemies: 2, maxEnemies: 3, enemyKind: 'grunt', enemySpeed: 2.4, hazard: 'meteor', hazardMs: 1700,
          goalText: '비상 연료통 5개 회수',
          story: '휴화산이 갑자기 폭발했다! 떨어지는 낙석을 점프(A)로 피해 구조선 연료를 모아라!',
        },
        {
          title: '용암 협곡 돌파', type: 'collect', goal: 5, itemKind: 'beacon', enemies: 3, maxEnemies: 4, enemyKind: 'heavy', enemySpeed: 2.7, hazard: 'meteor', hazardMs: 1300,
          goalText: '구조 신호기 5개 작동',
          story: '용암탄이 비처럼 쏟아진다! 터보 질주(B)로 용암 골렘을 따돌리고 신호기를 켜라!',
        },
        {
          title: '절벽 항구 구조선', type: 'escape', enemies: 5, maxEnemies: 5, enemyKind: 'grunt', enemySpeed: 3.1, hazard: 'meteor', hazardMs: 1100,
          goalText: '북쪽 구조선 탑승',
          story: '섬 전체가 무너지고 있다! 북쪽 녹색 구조선 탑승 구역까지 전력 질주하라!',
        },
      ],
    };
  }
}

module.exports = { EscapeGame };
