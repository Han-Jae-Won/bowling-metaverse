'use strict';
/*
 * 🤖 네온 시티 해커 구출작전: 3장 스토리 3D 사이버펑크 액션 (서버 해킹 → 방화벽 → AI 메인프레임)
 */
const { StoryGame } = require('./story-base');

class CyberGame extends StoryGame {
  static get kind() { return 'cyber'; }
  static get title() { return '네온 시티 해커 구출작전'; }
  static get buttons() { return { A: '펄스 샷', B: '오버클럭 EMP' }; }
  static get defaultName() { return '해커'; }
  static get STORY() {
    return {
      allyName: '🤖 사이버 드론',
      abilityA: 'twin',
      abilityB: 'emp',
      cdA: 280, cdB: 2500,
      shotSpeed: 18, speed: 5.8, hp: 5, durationMs: 180000,
      epilogue: 'AI 메인프레임을 셧다운하고 네온 시티에 자유를 되찾았습니다!',
      chapters: [
        {
          title: '네온 거리 서버 해킹', type: 'collect', goal: 4, itemKind: 'node', enemies: 3, maxEnemies: 4, enemyKind: 'drone', enemySpeed: 2.8,
          goalText: '보안 노드 4개 해킹',
          story: '2099년 네온 시티, 독재 AI가 도시를 봉쇄했다! 보안 드론을 뚫고 서버 노드를 해킹하라.',
        },
        {
          title: '방화벽 구역 돌파', type: 'defeat', goal: 7, maxEnemies: 5, enemyKind: 'drone', enemySpeed: 3.1, hazard: 'laser', hazardMs: 1800,
          goalText: '사이버 센트리 7기 파괴',
          story: '방화벽 레이저와 센트리 드론이 가동됐다! 오버클럭 EMP(B)로 적 시스템을 무력화하라!',
        },
        {
          title: '메인프레임 셧다운', type: 'boss', bossKind: 'mainframe', bossName: '중앙 AI 메인프레임', bossHp: 30, enemyKind: 'drone', hazard: 'laser', hazardMs: 2000,
          goalText: '중앙 메인프레임 파괴',
          story: '마지막 관문! 도시를 지배하는 거대 AI 메인프레임 코어를 완전히 파괴하라!',
        },
      ],
    };
  }
}

module.exports = { CyberGame };
