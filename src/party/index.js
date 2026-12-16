'use strict';
const { RaccoonGame } = require('./raccoon');
const { TankGame } = require('./tank');
const { SnakeGame } = require('./snake');
const { AlggagiGame } = require('./alggagi');
const { YutGame } = require('./yut');
const { IceGame } = require('./ice');
const { TreasureGame } = require('./treasure');
const { MonopolyGame } = require('./monopoly');
const { TowerGame } = require('./tower');
const { OthelloGame } = require('./othello');
const { CatanGame } = require('./catan');
const { BlokusGame } = require('./blokus');
const { BomberGame } = require('./bomber');

// 게임패드형 게임 목록. 새 게임은 PartyGame(./base)을 상속해 여기에 추가한다.
const PARTY = {
  raccoon: RaccoonGame,
  tank: TankGame,
  snake: SnakeGame,
  alggagi: AlggagiGame,
  yut: YutGame,
  ice: IceGame,
  treasure: TreasureGame,
  monopoly: MonopolyGame,
  tower: TowerGame,
  othello: OthelloGame,
  catan: CatanGame,
  blokus: BlokusGame,
  bomber: BomberGame,
};

module.exports = { PARTY };
