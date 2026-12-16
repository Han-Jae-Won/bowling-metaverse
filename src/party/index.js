'use strict';
const { BattingGame } = require('./batting');
const { PunchGame } = require('./punch');
const { RaceGame } = require('./race');
const { TugGame } = require('./tug');
const { FishingGame } = require('./fishing');

const PARTY = { batting: BattingGame, punch: PunchGame, race: RaceGame, tug: TugGame, fishing: FishingGame };

module.exports = { PARTY };
