'use strict';
/*
 * ⚔️ 왕국의 마지막 기사: 3장 스토리 3D 액션 RPG (성문 방어 → 암흑 기사단 → 흑룡 보스 토벌)
 */
const { StoryGame } = require('./story-base');

class KnightGame extends StoryGame {
  static get kind() { return 'knight'; }
  static get title() { return '왕국의 마지막 기사'; }
  static get buttons() { return { A: '검 베기', B: '방패 돌진' }; }
  static get defaultName() { return '기사'; }
  static get STORY() {
    return {
      allyName: '🤖 성기사 NPC',
      abilityA: 'melee',
      abilityB: 'dash',
      cdA: 360, cdB: 2200,
      speed: 5.4, hp: 6, durationMs: 180000,
      epilogue: '흑룡이 쓰러지고 왕국에 평화가 돌아왔습니다!',
      chapters: [
        {
          title: '불타는 성문', type: 'defeat', goal: 6, maxEnemies: 5, enemyKind: 'grunt', enemySpeed: 3.0,
          goalText: '고블린 척후병 격퇴',
          story: '한밤중 왕국 성문이 뚫렸다! 검(A)과 방패 돌진(B)으로 몰려오는 고블린 무리를 막아라.',
        },
        {
          title: '저주받은 석상 회랑', type: 'defeat', goal: 6, maxEnemies: 5, enemyKind: 'heavy', enemySpeed: 2.6, hazard: 'meteor', hazardMs: 2200,
          goalText: '암흑 기사단 처치',
          story: '성채 안쪽에서 저주받은 암흑 기사들이 깨어났다. 낙석을 피해 모두 물리쳐라!',
        },
        {
          title: '드래곤의 왕좌', type: 'boss', bossKind: 'dragon', bossName: '고대 흑룡 발라카스', bossHp: 26, enemyKind: 'grunt', hazard: 'meteor', hazardMs: 2000,
          goalText: '흑룡 발라카스 토벌',
          story: '마침내 왕좌를 차지한 흑룡이 날개를 펼쳤다! 동료들과 힘을 합쳐 흑룡을 쓰러뜨려라!',
        },
      ],
    };
  }
}

module.exports = { KnightGame };
