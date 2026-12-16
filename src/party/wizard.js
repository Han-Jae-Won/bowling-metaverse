'use strict';
/*
 * 🔮 마법학교 금지된 도서관: 3장 스토리 3D 마법 액션 (마도서 포획 → 환영 정화 → 고대 아크리치 봉인)
 */
const { StoryGame } = require('./story-base');

class WizardGame extends StoryGame {
  static get kind() { return 'wizard'; }
  static get title() { return '마법학교 금지된 도서관'; }
  static get buttons() { return { A: '아케인탄', B: '순간이동' }; }
  static get defaultName() { return '마법사'; }
  static get STORY() {
    return {
      allyName: '🤖 수습 마법사',
      abilityA: 'shoot',
      abilityB: 'dash',
      cdA: 300, cdB: 2000,
      shotSpeed: 17, speed: 5.5, hp: 5, durationMs: 180000,
      epilogue: '고대 아크리치를 다시 봉인하고 마법학교의 밤을 지켜냈습니다!',
      chapters: [
        {
          title: '날뛰는 마도서', type: 'collect', goal: 5, fleeItems: true, itemKind: 'book', enemies: 3, maxEnemies: 4, enemyKind: 'grunt', enemySpeed: 2.6,
          goalText: '도망치는 마도서 5권 포획',
          story: '금지된 서고의 봉인이 풀렸다! 날아다니는 마도서 5권을 붙잡아 서가를 안정시켜라!',
        },
        {
          title: '거울의 미궁', type: 'defeat', goal: 7, maxEnemies: 5, enemyKind: 'shooter', enemySpeed: 2.9,
          goalText: '환영 유령 7마리 정화',
          story: '거울 속에서 어둠의 환영들이 쏟아져 나온다! 아케인탄(A)과 순간이동(B)으로 정화하라!',
        },
        {
          title: '고대 아크리치 봉인', type: 'boss', bossKind: 'lich', bossName: '봉인된 아크리치', bossHp: 28, enemyKind: 'shooter',
          goalText: '아크리치 보스 봉인',
          story: '중앙 마법진에서 고대 아크리치가 깨어났다! 마법을 모아 어둠의 마왕을 봉인하라!',
        },
      ],
    };
  }
}

module.exports = { WizardGame };
