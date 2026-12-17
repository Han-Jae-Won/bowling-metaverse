/*
 * 화면 쪽 움직임 보간 도우미 (반응 속도용).
 * 예전에는 받은 위치를 지수 보간(1 - e^{-24dt})으로만 따라가서, 움직이는 동안 화면 속 캐릭터가
 * 서버 위치보다 항상 40ms쯤 뒤처졌다. 여기서는 최근 두 상태로 속도를 구해
 *  1) 마지막 상태 뒤 흐른 시간만큼(최대 LEAD) 앞으로 내다본 위치를 목표로 삼고
 *  2) 그 속도만큼 먼저 움직인 뒤 남은 차이만 보간한다(뒤처짐 없음).
 * 멈추면 다음 상태에서 속도가 0이 되므로 넘침은 몇 cm로 끝난다.
 *
 * 사용법: 상태를 받을 때 o.tx/o.tz를 넣은 다음 lead(o, g.now),
 *         매 프레임 follow(o, dt) (o.x/o.z를 바꾼다)
 */
const LEAD = 0.07;      // 내다보는 최대 시간(s). 상태가 늦게 와도 이 이상은 앞서가지 않는다
const MAX_SPEED = 40;   // 이보다 빠르면 순간이동(로비→시작, 부활)으로 보고 속도 0

export function lead(o, serverNow) {
  const now = performance.now();
  if (o._lx != null && serverNow != null && o._lst != null) {
    const d = (serverNow - o._lst) / 1000;
    if (d > 0.004) {
      let vx = 0, vz = 0;
      if (d < 0.25) {
        vx = (o.tx - o._lx) / d; vz = (o.tz - o._lz) / d;
        if (!Number.isFinite(vx) || !Number.isFinite(vz) || Math.hypot(vx, vz) > MAX_SPEED) { vx = 0; vz = 0; }
      }
      o.tvx = vx; o.tvz = vz;
      o._lx = o.tx; o._lz = o.tz; o._lst = serverNow;
    }
  } else {
    o.tvx = 0; o.tvz = 0;
    o._lx = o.tx; o._lz = o.tz; o._lst = serverNow;
  }
  o._rt = now;
}

export function follow(o, dt, rate = 30, snap = 3) {
  const age = o._rt == null ? LEAD : Math.min(LEAD, (performance.now() - o._rt) / 1000);
  const vx = o.tvx || 0, vz = o.tvz || 0;
  const px = o.tx + vx * age, pz = o.tz + vz * age;
  if (Math.hypot(px - o.x, pz - o.z) > snap) { o.x = px; o.z = pz; return; }
  if (age < LEAD) { o.x += vx * dt; o.z += vz * dt; }
  const k = 1 - Math.exp(-dt * rate);
  o.x += (px - o.x) * k; o.z += (pz - o.z) * k;
}
