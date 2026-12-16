/*
 * 휘두름/흔들기 감지기 (파티 게임용, 브라우저와 Node 양쪽에서 사용)
 *
 * 방향은 안 보고 "움직임 세기"만 본다: 세기 = max(가속도/ACC_TH, 회전속도/ROT_TH)
 *  - 세기가 1을 넘으면 휘두름 시작, 그 뒤 PEAK_MS 동안 가장 센 순간을 휘두른 순간으로 본다
 *  - 세기가 0.5 아래로 내려와야 다음 휘두름을 받는다(한 번 흔들면 한 번만 셈)
 * 폰마다 센서 값이 조금 달라도 문턱값이 넉넉해서 감도 조정 없이 거의 똑같이 동작한다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MotionDetector = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULTS = {
    accTh: 13,      // m/s² (중력 뺀 가속도)
    rotTh: 380,     // deg/s
    peakMs: 110,
    rearm: 0.5,
    sensitivity: 1, // 1보다 크면 더 약하게 흔들어도 인식
  };

  class MotionDetector {
    constructor(opts) {
      this.opts = Object.assign({}, DEFAULTS, opts || {});
      this.armed = true;
      this.burst = null;     // { t0, peak, peakT, acc, rot }
      this.onSwing = null;   // ({ t, power, acc, rot }) => void
      this.level = 0;        // 화면 게이지용 최근 세기
    }

    /**
     * s = { t(ms), acc:{x,y,z}|null (중력 제외), accG:{x,y,z}|null (중력 포함), rot:{alpha,beta,gamma}|null }
     */
    add(s) {
      const o = this.opts;
      let acc = 0;
      if (s.acc && s.acc.x != null) acc = Math.hypot(s.acc.x, s.acc.y, s.acc.z);
      else if (s.accG && s.accG.x != null) acc = Math.abs(Math.hypot(s.accG.x, s.accG.y, s.accG.z) - 9.81);
      const rot = s.rot ? Math.hypot(s.rot.alpha || 0, s.rot.beta || 0, s.rot.gamma || 0) : 0;
      const e = Math.max(acc / o.accTh, rot / o.rotTh) * o.sensitivity;
      this.level = e;

      if (this.burst) {
        if (e > this.burst.peak) Object.assign(this.burst, { peak: e, peakT: s.t, acc: Math.max(this.burst.acc, acc), rot: Math.max(this.burst.rot, rot) });
        else { this.burst.acc = Math.max(this.burst.acc, acc); this.burst.rot = Math.max(this.burst.rot, rot); }
        if (s.t - this.burst.t0 >= o.peakMs) {
          const b = this.burst;
          this.burst = null;
          if (this.onSwing) this.onSwing({ t: b.peakT, power: Math.round(b.peak * 100) / 100, acc: Math.round(b.acc * 10) / 10, rot: Math.round(b.rot) });
        }
        return;
      }
      if (!this.armed) { if (e < o.rearm) this.armed = true; return; }
      if (e >= 1) {
        this.armed = false;
        this.burst = { t0: s.t, peak: e, peakT: s.t, acc, rot };
      }
    }
  }

  MotionDetector.DEFAULTS = DEFAULTS;
  return MotionDetector;
});
