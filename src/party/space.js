'use strict';
/*
 * 🚀 은하계 최후의 함대: 3장 스토리 3D 우주 슈팅 (소행성대 → 외계 편대 → 외계 모선 코어)
 */
const { StoryGame } = require('./story-base');

class SpaceGame extends StoryGame {
  static get kind() { return 'space'; }
  static get title() { return '은하계 최후의 함대'; }
  static get buttons() { return { A: '플라즈마포', B: 'EMP 실드' }; }
  static get defaultName() { return '파일럿'; }
  static get STORY() {
    return {
      allyName: '🤖 윙맨 AI',
      abilityA: 'twin',
      abilityB: 'emp',
      cdA: 260, cdB: 2800,
      shotSpeed: 18, speed: 6.0, hp: 5, durationMs: 180000,
      epilogue: '외계 모선 코어가 폭발하며 은하계가 구원받았습니다!',
      chapters: [
        {
          title: '소행성대 돌파', type: 'defeat', goal: 7, maxEnemies: 5, enemyKind: 'grunt', enemySpeed: 2.8,
          goalText: '정찰 드론 격추',
          story: '지구 방위선이 무너졌다! 소행성대에 매복한 외계 정찰 드론을 격추하고 진로를 열어라.',
        },
        {
          title: '외계 함대 교전', type: 'defeat', goal: 7, maxEnemies: 5, enemyKind: 'drone', enemySpeed: 3.1,
          goalText: '레이저 편대 격파',
          story: '적의 레이저 함대가 탄막을 펼친다! EMP 실드(B)로 적탄을 지우며 반격하라!',
        },
        {
          title: '모선 코어 파괴', type: 'boss', bossKind: 'mothership', bossName: '오메가 모선 코어', bossHp: 30, enemyKind: 'drone',
          goalText: '오메가 모선 파괴',
          story: '거대한 외계 모선이 지구에 궤도 포격을 준비 중이다! 중심 코어를 파괴하라!',
        },
      ],
    };
  }
}

module.exports = { SpaceGame };
