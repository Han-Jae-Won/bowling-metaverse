'use strict';
/*
 * 🏴‍☠️ 저주받은 해적선 대항해: 3장 스토리 3D 해상 액션 (안개 해협 → 유령 함대 → 심해 크라켄 보스)
 */
const { StoryGame } = require('./story-base');

class PirateGame extends StoryGame {
  static get kind() { return 'pirate'; }
  static get title() { return '저주받은 해적선 대항해'; }
  static get buttons() { return { A: '대포 발사', B: '순풍 부스트' }; }
  static get defaultName() { return '선장'; }
  static get STORY() {
    return {
      allyName: '🤖 항해사 NPC',
      abilityA: 'twin',
      abilityB: 'dash',
      cdA: 380, cdB: 2200,
      shotSpeed: 15, speed: 5.5, hp: 6, durationMs: 180000,
      epilogue: '심해 크라켄을 물리치고 전설의 황금 바다를 제패했습니다!',
      chapters: [
        {
          title: '안개 해협 보물 인양', type: 'collect', goal: 4, itemKind: 'chest', enemies: 3, maxEnemies: 4, enemyKind: 'ship', enemySpeed: 2.5,
          goalText: '보물 상자 4개 인양',
          story: '저주받은 안개 해협에 들어섰다! 유령선의 포격을 피해 바다 위 보물 상자를 건져라!',
        },
        {
          title: '유령 함대 포격전', type: 'defeat', goal: 6, maxEnemies: 5, enemyKind: 'ship', enemySpeed: 2.8,
          goalText: '유령 해적선 6척 격침',
          story: '검은 돛의 유령 함대가 사방에서 몰려온다! 대포(A)와 순풍 부스트(B)로 격침하라!',
        },
        {
          title: '심해의 크라켄', type: 'boss', bossKind: 'kraken', bossName: '심해 괴수 크라켄', bossHp: 28, enemyKind: 'ship',
          goalText: '심해 크라켄 토벌',
          story: '바다가 갈라지며 거대 크라켄이 솟구쳤다! 모든 대포를 집중해 괴수를 쓰러뜨려라!',
        },
      ],
    };
  }
}

module.exports = { PirateGame };
