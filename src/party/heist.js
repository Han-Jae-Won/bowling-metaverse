'use strict';
/*
 * 🕵️ 자정의 미술관 대탈출: 3장 스토리 3D 잠입 액션 (황금 가면 → 레이저 보안실 → 옥상 탈출)
 */
const { StoryGame } = require('./story-base');

class HeistGame extends StoryGame {
  static get kind() { return 'heist'; }
  static get title() { return '자정의 미술관 대탈출'; }
  static get buttons() { return { A: '연막탄', B: '은신 대시' }; }
  static get defaultName() { return '괴도'; }
  static get STORY() {
    return {
      allyName: '🤖 파트너 괴도',
      abilityA: 'smoke',
      abilityB: 'dash',
      cdA: 1400, cdB: 2000,
      speed: 5.8, hp: 5, durationMs: 180000,
      epilogue: '전설의 보물을 품고 자정의 하늘로 완벽히 탈출했습니다!',
      chapters: [
        {
          title: '제1전시실 잠입', type: 'collect', goal: 4, itemKind: 'mask', enemies: 3, maxEnemies: 4, enemyKind: 'grunt', enemySpeed: 2.7,
          goalText: '황금 가면 4점 탈취',
          story: '자정 12시, 미술관 보안이 풀린 단 3분! 경비를 피해 황금 가면을 확보하라.',
        },
        {
          title: '레이저 보안실', type: 'collect', goal: 4, itemKind: 'diamond', enemies: 4, maxEnemies: 5, enemyKind: 'shooter', enemySpeed: 2.9, hazard: 'laser', hazardMs: 1700,
          goalText: '왕관 다이아 4점 확보',
          story: '붉은 레이저 경보가 가동됐다! 연막탄(A)과 은신 대시(B)로 다이아몬드를 챙겨라!',
        },
        {
          title: '옥상 헬기 탈출', type: 'escape', enemies: 5, maxEnemies: 6, enemyKind: 'grunt', enemySpeed: 3.4, hazard: 'laser', hazardMs: 1500,
          goalText: '북쪽 헬리패드 도달',
          story: '전관 경보 발령! 몰려오는 경비들을 따돌리고 북쪽 녹색 탈출 게이트로 뛰어라!',
        },
      ],
    };
  }
}

module.exports = { HeistGame };
