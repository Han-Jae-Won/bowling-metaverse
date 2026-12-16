/*
 * 3D 보물섬 치킨게임 상수 (서버 src/party/treasure.js 와 화면 public/treasure.js 공유)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TreasureWorld = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const HAZARDS = [
    { key: 'spider', label: '거미 떼', icon: '🕷️', color: '#a855f7' },
    { key: 'snake', label: '독사 굴', icon: '🐍', color: '#22c55e' },
    { key: 'lava', label: '용암 분출', icon: '🌋', color: '#ef4444' },
    { key: 'rock', label: '낙석 주의', icon: '🪨', color: '#94a3b8' },
    { key: 'mummy', label: '미라 저주', icon: '🧟', color: '#eab308' },
  ];

  const GEM_VALUES = [3, 4, 5, 5, 7, 7, 9, 11, 11, 13, 15, 17];

  const RULES = {
    ROUNDS: 5,
    CHOOSE_MS: 8000,
    REVEAL_MS: 2200,
    ROUND_END_MS: 2600,
    RELIC_PTS: 10,
  };

  return { HAZARDS, GEM_VALUES, RULES };
});
