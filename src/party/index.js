'use strict';
const { RaccoonGame } = require('./raccoon');
const { TankGame } = require('./tank');
const { SnakeGame } = require('./snake');

// 게임패드형 게임 목록. 새 게임은 PartyGame(./base)을 상속해 여기에 추가한다.
const PARTY = { raccoon: RaccoonGame, tank: TankGame, snake: SnakeGame };

module.exports = { PARTY };
