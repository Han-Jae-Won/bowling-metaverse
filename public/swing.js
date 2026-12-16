/*
 * 스윙 인식기 (브라우저와 Node 양쪽에서 사용)
 *
 * 사용 방식: 화면의 "잡기" 버튼을 누르고 있는 동안 팔을 흔들고,
 * 손가락을 떼는 순간을 공을 놓는 순간(릴리스)으로 본다.
 *
 * 좌표: deviceorientation으로 폰 → 지구 좌표(x 동, y 북, z 위) 회전행렬 R을 만들고,
 *       자이로(rotationRate)를 지구 좌표의 각속도 ω로 바꾼다.
 *       릴리스 순간 팔은 거의 수직이므로 폰을 어떻게 쥐든 다음이 성립한다.
 *  - 속도: ω의 수평 성분(팔 진자 회전) × 팔 길이 = 손의 선속도(m/s)
 *  - 방향: 손이 움직이는 방향 = ω × (아래) 의 수평 방향.
 *          "정면"은 잡는 순간 폰 윗면(또는 뒷면)이 가리키던 방향. 그 차이를 각도로 낸다.
 *  - 회전: ω의 수직 성분 = 팔(수직) 축으로 손목을 비튼 속도(deg/s)
 *  - 조준: 잡기 전 폰을 좌우로 기울인 정도(-1~1)로 레인에서 서는 위치를 정한다.
 * 방향 센서가 없으면 중력(가속도)만으로 속도·회전을 내고 방향은 0으로 둔다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SwingDetector = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DEG = Math.PI / 180;

  const DEFAULTS = {
    armLength: 0.7,        // m, 어깨~손 거리
    releaseWindowMs: 120,  // 릴리스 직전 이 구간의 값을 사용
    bufferMs: 3000,        // 보관할 센서 기록 길이
    minSpeed: 1.5,         // m/s 미만이면 투구 취소
    maxSpeed: 12,          // m/s 상한(센서 튐 방지)
    minSwingMs: 250,       // 잡고 이 시간 안에 놓으면 스윙으로 보지 않음
    angleGain: 0.5,        // 실제 손 방향 각도에 곱하는 값(1°만 틀어도 핀 앞에서 30cm라, 기본은 절반으로 둔감하게)
    maxAngle: 15,          // 방향 각도 상한(도)
    maxAimTilt: 30,        // 이 각도(도)만큼 기울이면 조준 끝(±1)
    invertAngle: false,
    invertSpin: false,
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round = (v, d) => { const p = Math.pow(10, d); return Math.round(v * p) / p; };
  const wrapDeg = (a) => { a = ((a + 180) % 360 + 360) % 360 - 180; return a; };

  /** W3C DeviceOrientation 규격의 폰→지구 회전행렬 (행 우선 3x3) */
  function orientationMatrix(alpha, beta, gamma) {
    const a = (alpha || 0) * DEG, b = (beta || 0) * DEG, g = (gamma || 0) * DEG;
    const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
    return [
      cA * cG - sA * sB * sG, -cB * sA, cG * sA * sB + cA * sG,
      cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB,
      -cB * sG, sB, cB * cG,
    ];
  }
  const mul = (R, v) => ({
    x: R[0] * v.x + R[1] * v.y + R[2] * v.z,
    y: R[3] * v.x + R[4] * v.y + R[5] * v.z,
    z: R[6] * v.x + R[7] * v.y + R[8] * v.z,
  });

  /** 잡는 순간 폰이 가리키는 수평 방향(도). 폰 윗면, 너무 수직이면 폰 뒷면 기준. */
  function facingHeading(R) {
    let x = R[1], y = R[4];                 // 폰 y축(윗면)
    if (Math.hypot(x, y) < 0.45) { x = -R[2]; y = -R[5]; } // 폰 -z축(뒷면)
    if (Math.hypot(x, y) < 0.2) return null;
    return Math.atan2(x, y) / DEG;          // 북=0, 시계방향 +
  }

  class SwingDetector {
    constructor(opts) {
      this.opts = Object.assign({}, DEFAULTS, opts || {});
      this.samples = [];
      this.R = null;            // 최신 방향 행렬
      this.lastUp = null;       // 폰 좌표계의 '위' 방향(가속도로 추정)
      this.gripAt = null;
      this.gripHeading = null;
      this.aim = 0;
    }

    setOptions(opts) { Object.assign(this.opts, opts); }

    /** deviceorientation 한 번 */
    addOrientation(o) {
      if (o.beta == null || o.gamma == null) return;
      this.R = orientationMatrix(o.alpha, o.beta, o.gamma);
      if (this.gripAt == null) {
        // 폰 x축(오른쪽)이 아래로 기울수록 +. 폰을 눕혀 쥐든 세워 쥐든 같다.
        const tiltX = Math.asin(clamp(-this.R[6], -1, 1)) / DEG;
        this.aim = round(clamp(tiltX / this.opts.maxAimTilt, -1, 1), 3);
      }
    }

    /**
     * devicemotion 한 번.
     * s = { t(ms), acc:{x,y,z}|null (중력 제외), accG:{x,y,z}|null (중력 포함),
     *       rot:{alpha,beta,gamma}|null (deg/s) }
     */
    addSample(s) {
      const r = s.rot || { alpha: 0, beta: 0, gamma: 0 };
      const wDev = { x: r.beta || 0, y: r.gamma || 0, z: r.alpha || 0 }; // deg/s, 폰 좌표
      let w;
      if (this.R) {
        w = mul(this.R, wDev);
      } else {
        // 방향 센서가 없을 때: 중력으로 수직 성분만 분리(수평 방향은 알 수 없음)
        const up = this._up(s) || this.lastUp;
        if (up) {
          this.lastUp = up;
          const vz = wDev.x * up.x + wDev.y * up.y + wDev.z * up.z;
          const hx = wDev.x - vz * up.x, hy = wDev.y - vz * up.y, hz = wDev.z - vz * up.z;
          w = { x: Math.hypot(hx, hy, hz), y: 0, z: vz, noHeading: true };
        } else {
          w = { x: Math.hypot(wDev.x, wDev.y, wDev.z), y: 0, z: 0, noHeading: true };
        }
      }
      let linAcc = 0;
      if (s.acc && s.acc.x != null) linAcc = Math.hypot(s.acc.x, s.acc.y, s.acc.z);
      this.samples.push({ t: s.t, w, linAcc });
      const cutoff = s.t - this.opts.bufferMs;
      while (this.samples.length && this.samples[0].t < cutoff) this.samples.shift();
    }

    _up(s) {
      if (!s.accG || s.accG.x == null) return null;
      let x = s.accG.x, y = s.accG.y, z = s.accG.z;
      if (s.acc && s.acc.x != null) { x -= s.acc.x; y -= s.acc.y; z -= s.acc.z; }
      const m = Math.hypot(x, y, z);
      return m > 1e-3 ? { x: x / m, y: y / m, z: z / m } : null;
    }

    /** 최근 100ms 손 속도(m/s), 화면 게이지용 */
    liveSpeed(now) {
      let best = 0;
      for (let i = this.samples.length - 1; i >= 0; i--) {
        const s = this.samples[i];
        if (s.t < now - 100) break;
        best = Math.max(best, Math.hypot(s.w.x, s.w.y) * DEG);
      }
      return Math.min(best * this.opts.armLength, this.opts.maxSpeed);
    }

    grip(t) {
      this.gripAt = t;
      this.gripHeading = this.R ? facingHeading(this.R) : null;
    }

    cancel() { this.gripAt = null; }

    get gripping() { return this.gripAt != null; }

    /** 손가락을 뗀 순간. 투구 결과 또는 { cancelled:true, reason } */
    release(t) {
      const o = this.opts;
      if (this.gripAt == null) return { cancelled: true, reason: 'not-gripping' };
      const duration = t - this.gripAt;
      this.gripAt = null;
      if (duration < o.minSwingMs) return { cancelled: true, reason: 'too-short', duration };

      const win = this.samples.filter((s) => s.t >= t - o.releaseWindowMs && s.t <= t);
      if (win.length < 2) return { cancelled: true, reason: 'no-sensor-data', duration };

      let peak = 0, wx = 0, wy = 0, wz = 0, peakAcc = 0;
      for (const s of win) {
        peak = Math.max(peak, Math.hypot(s.w.x, s.w.y));
        wx += s.w.x; wy += s.w.y; wz += s.w.z;
        peakAcc = Math.max(peakAcc, s.linAcc);
      }
      wx /= win.length; wy /= win.length; wz /= win.length;

      const speed = Math.min(peak * DEG * o.armLength, o.maxSpeed);
      if (speed < o.minSpeed) return { cancelled: true, reason: 'too-weak', speed: round(speed, 2), duration };

      // 손이 움직이는 방향: v = ω × (0,0,-1) = (-ωy, ωx)
      let angle = 0, heading = null;
      const noHeading = win.some((s) => s.w.noHeading);
      if (!noHeading && this.gripHeading != null) {
        heading = Math.atan2(-wy, wx) / DEG;
        angle = wrapDeg(heading - this.gripHeading) * o.angleGain;
        // 앞이 아니라 뒤로 계산되면(폰을 반대로 쥠) 180도 보정
        if (Math.abs(angle) > 90 * o.angleGain) angle = wrapDeg(angle / o.angleGain + 180) * o.angleGain;
        angle = clamp(angle, -o.maxAngle, o.maxAngle);
      }
      let spin = wz;
      if (o.invertAngle) angle = -angle;
      if (o.invertSpin) spin = -spin;

      return {
        speed: round(speed, 2),         // m/s
        angle: round(angle, 2),         // 도, +는 오른쪽
        spin: round(spin, 1),           // deg/s, 수직축 손목 비틀기
        aim: this.aim,                  // -1~1, 서는 위치
        peakAcc: round(peakAcc, 2),     // m/s², 참고값
        duration: Math.round(duration), // ms
        heading: heading == null ? null : round(heading, 1),
        gripHeading: this.gripHeading == null ? null : round(this.gripHeading, 1),
      };
    }
  }

  SwingDetector.DEFAULTS = DEFAULTS;
  SwingDetector.orientationMatrix = orientationMatrix;
  return SwingDetector;
});
