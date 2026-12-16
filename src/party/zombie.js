'use strict';
/*
 * 🧟 새벽 4시 편의점 사수: 3장 스토리 3D 좀비 서바이벌 (정전 거리 → 돌연변이 → 구조 헬기 보스)
 */
const { StoryGame } = require('./story-base');

class ZombieGame extends StoryGame {
  static get kind() { return 'zombie'; }
  static get title() { return '새벽 4시 편의점 사수'; }
  static get buttons() { return { A: '산탄총', B: '섬광 수류탄' }; }
  static get defaultName() { return '생존자'; }
  static get STORY() {
    return {
      allyName: '🤖 알바생 NPC',
      abilityA: 'spread',
      abilityB: 'bomb',
      cdA: 420, cdB: 2600,
      shotSpeed: 15, speed: 5.2, hp: 5, durationMs: 180000,
      epilogue: '구조 헬기가 착륙하며 생존자 전원이 무사히 구출되었습니다!',
      chapters: [
        {
          title: '정전된 교차로', type: 'defeat', goal: 8, maxEnemies: 6, enemyKind: 'grunt', enemySpeed: 2.6,
          goalText: '좀비 1차 웨이브 격퇴',
          story: '새벽 4시, 도시가 정전되며 좀비들이 몰려든다! 산탄총(A)으로 편의점 앞을 사수하라.',
        },
        {
          title: '보급품 확보 작전', type: 'collect', goal: 4, itemKind: 'medkit', enemies: 5, maxEnemies: 6, enemyKind: 'heavy', enemySpeed: 2.9,
          goalText: '구조 신호탄 4개 수집',
          story: '돌연변이 좀비가 나타났다! 거리에 흩어진 구조 신호탄을 모아 헬기를 불러라!',
        },
        {
          title: '타이탄 좀비 습격', type: 'boss', bossKind: 'titan', bossName: '거대 타이탄 좀비', bossHp: 28, enemyKind: 'grunt',
          goalText: '타이탄 좀비 격파',
          story: '구조 헬기가 접근하는 순간 거대 타이탄이 길을 막았다! 섬광 수류탄(B)으로 끝내라!',
        },
      ],
    };
  }
}

module.exports = { ZombieGame };
