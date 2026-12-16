// 게임 화면이 결과를 못 보낼 때(화면이 꺼졌거나 백그라운드 탭) 서버가 같은 물리로 대신 계산한다.
import { parentPort, workerData } from 'node:worker_threads';
import { LaneSim } from '../public/physics.mjs';

const sim = new LaneSim();
sim.resetPins(workerData.rack);
sim.throwBall(workerData.data);
const r = sim.runToEnd(25);
parentPort.postMessage(r ? { standing: r.standing } : { error: 'no-result' });
