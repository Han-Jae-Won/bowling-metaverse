/*
 * 게임 소리 (Web Audio로 그 자리에서 합성, 파일 없음)
 *  - 효과음: sfx(name, { vol, pan }) — 너구리/탱크 게임 효과음과 공통음(카운트다운, 시작, 끝)
 *  - 배경 음악: 게임별 짧은 반복곡을 순서기로 연주
 *  - 분위기음: 너구리는 밤 풀벌레 + 바람, 탱크는 사막 바람
 *  - 엔진음(탱크): engine(0~1)로 세기 조절
 * 브라우저는 사용자가 한 번 누르기 전에는 소리를 못 내게 해서, 첫 클릭/키 입력 때 켠다.
 * 켜기/끄기는 localStorage('sound.on')에 저장. 기본은 켜짐.
 */
export function createSound(game, button) {
  let ctx = null, master, sfxBus, musicBus, ambBus, reverb, noiseBuf, engineNode = null;
  let on = localStorage.getItem('sound.on') !== '0';
  let musicOn = true, musicTimer = null, step = 0, nextT = 0;

  function paint() {
    if (!button) return;
    button.textContent = on ? '🔊' : '🔇';
    button.title = on ? '소리 끄기' : '소리 켜기';
  }
  paint();

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = on ? 0.9 : 0;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0.5; ambBus.connect(master);
    // 잔향: 지수로 줄어드는 노이즈 임펄스
    reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    reverb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.28;
    reverb.connect(wet); wet.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    startAmbience();
    startMusic();
  }
  // 아직 소리를 못 켰으면 화면 아래에 안내(휴대폰으로 시작하면 이 화면은 눌린 적이 없을 수 있음)
  const hint = document.createElement('div');
  hint.textContent = '🔊 화면을 한 번 클릭하면 소리가 켜져요';
  hint.className = 'sound-hint';
  hint.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);padding:7px 14px;border-radius:999px;background:rgba(8,12,18,.7);color:#e2e8f0;font:600 14px system-ui,sans-serif;z-index:20;cursor:pointer;border:1px solid rgba(255,255,255,.15)';
  if (on) document.body.appendChild(hint);
  function unlock() {
    init();
    if (ctx && ctx.state === 'suspended' && on) ctx.resume().then(() => hint.remove()).catch(() => {});
    else if (ctx && ctx.state === 'running') hint.remove();
  }
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('keydown', unlock, { capture: true });

  function toggle() {
    on = !on;
    localStorage.setItem('sound.on', on ? '1' : '0');
    init();
    if (ctx) {
      if (on && ctx.state === 'suspended') ctx.resume();
      master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05);
    }
    if (!on) hint.remove();
    paint();
  }
  if (button) button.addEventListener('click', toggle);

  // ---------- 기본 재료 ----------
  const T = () => ctx.currentTime;
  function out(node, { vol = 1, pan = 0, wet = 0.15, bus } = {}) {
    const g = ctx.createGain(); g.gain.value = vol;
    let n = node;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); n.connect(p); n = p; }
    n.connect(g); g.connect(bus || sfxBus);
    if (wet) { const s = ctx.createGain(); s.gain.value = wet; g.connect(s); s.connect(reverb); }
    return g;
  }
  function env(g, t, a, peak, d, sustain = 0.0001) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
  }
  function tone(type, f0, f1, dur, peak, o = {}, t = T()) {
    const osc = ctx.createOscillator(); osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain(); env(g, t, o.attack || 0.004, peak, dur);
    osc.connect(g);
    let n = g;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; }
    out(n, o);
    osc.start(t); osc.stop(t + (o.attack || 0.004) + dur + 0.05);
    return osc;
  }
  function noise(dur, peak, filter, o = {}, t = T()) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filter.type || 'lowpass';
    f.frequency.setValueAtTime(filter.f0, t);
    if (filter.f1) f.frequency.exponentialRampToValueAtTime(filter.f1, t + dur);
    f.Q.value = filter.q || 0.8;
    const g = ctx.createGain(); env(g, t, o.attack || 0.003, peak, dur);
    src.connect(f); f.connect(g);
    out(g, o);
    src.start(t, Math.random()); src.stop(t + (o.attack || 0.003) + dur + 0.05);
  }
  /** 금속성: 서로 안 맞는 주파수 여러 개 */
  function metal(base, dur, peak, o = {}, t = T()) {
    for (const r of [1, 2.76, 5.4, 8.93]) tone('sine', base * r, base * r * 0.995, dur / Math.sqrt(r), peak / (r * 0.8), { ...o, wet: 0.3 }, t);
  }

  // ---------- 효과음 ----------
  const SFX = {
    // 공통
    tick: (o) => tone('sine', 880, 880, 0.12, 0.25, o),
    go: (o) => { tone('sawtooth', 440, 440, 0.5, 0.18, { ...o, lp: 2400 }); tone('sawtooth', 660, 660, 0.5, 0.14, { ...o, lp: 2400 }); tone('sawtooth', 880, 880, 0.6, 0.12, { ...o, lp: 2400 }); },
    end: (o) => { const t = T(); [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.5, 0.2, o, t + i * 0.12)); },
    // 너구리
    eat: (o) => { const t = T(); for (let i = 0; i < 3; i++) noise(0.05, 0.22, { type: 'bandpass', f0: 1800 + Math.random() * 1500, q: 2 }, o, t + i * 0.07); tone('triangle', 900, 1500, 0.09, 0.08, o, t + 0.18); },
    eatBig: (o) => { SFX.eat(o); const t = T() + 0.22; [784, 988, 1319].forEach((f, i) => tone('triangle', f, f, 0.18, 0.12, o, t + i * 0.07)); },
    bark: (o) => {
      const t = T();
      for (const dt of [0, 0.22]) {
        tone('sawtooth', 420, 180, 0.14, 0.22, { ...o, lp: 1600 }, t + dt);
        noise(0.12, 0.18, { type: 'bandpass', f0: 900, f1: 500, q: 1.5 }, o, t + dt);
      }
    },
    spill: (o) => { const t = T(); metal(260, 0.6, 0.2, o, t); metal(410, 0.4, 0.14, o, t + 0.09); noise(0.25, 0.25, { type: 'highpass', f0: 2500 }, o, t); for (let i = 0; i < 4; i++) noise(0.04, 0.12, { type: 'bandpass', f0: 2000 + i * 500, q: 3 }, o, t + 0.15 + i * 0.06); },
    hurt: (o) => { tone('square', 1100, 500, 0.25, 0.12, { ...o, lp: 3000 }); tone('sine', 700, 300, 0.4, 0.15, o); },
    dash: (o) => noise(0.28, 0.2, { type: 'bandpass', f0: 600, f1: 2600, q: 1.2 }, o),
    // 탱크
    fire: (o) => {
      const t = T();
      noise(0.5, 0.9, { type: 'lowpass', f0: 2200, f1: 180 }, { ...o, wet: 0.35 }, t);
      tone('sine', 120, 38, 0.35, 0.9, o, t);
      noise(0.05, 0.4, { type: 'highpass', f0: 3000 }, o, t);
    },
    boom: (o) => {
      const t = T();
      noise(1.6, 1.0, { type: 'lowpass', f0: 1400, f1: 90 }, { ...o, wet: 0.45 }, t);
      tone('sine', 80, 28, 0.9, 1.0, o, t);
      for (let i = 0; i < 6; i++) noise(0.08, 0.15, { type: 'bandpass', f0: 1500 + Math.random() * 2000, q: 3 }, o, t + 0.15 + Math.random() * 0.6);
    },
    hit: (o) => { const t = T(); metal(320, 0.7, 0.35, o, t); noise(0.2, 0.5, { type: 'lowpass', f0: 3000, f1: 400 }, o, t); },
    bounce: (o) => { const t = T(); metal(900, 0.35, 0.18, o, t); tone('triangle', 2400, 1100, 0.12, 0.1, o, t); },
    pop: (o) => noise(0.18, 0.25, { type: 'lowpass', f0: 1200, f1: 200 }, o),
    mine: (o) => { const t = T(); noise(0.04, 0.3, { type: 'bandpass', f0: 2500, q: 4 }, o, t); tone('square', 1400, 1400, 0.05, 0.06, { ...o, lp: 4000 }, t + 0.12); tone('square', 1400, 1400, 0.05, 0.06, { ...o, lp: 4000 }, t + 0.24); },
    crate: (o) => { const t = T(); for (let i = 0; i < 5; i++) noise(0.07, 0.3, { type: 'bandpass', f0: 500 + Math.random() * 900, q: 2.5 }, o, t + i * 0.04); noise(0.4, 0.2, { type: 'lowpass', f0: 800, f1: 150 }, o, t); },
    repair: (o) => { const t = T(); [660, 880, 1320].forEach((f, i) => tone('triangle', f, f, 0.22, 0.13, o, t + i * 0.08)); },
    // 뱀
    hiss: (o) => noise(0.7, 0.22, { type: 'highpass', f0: 4200 }, { ...o, attack: 0.08 }),
    gulp: (o) => { const t = T(); tone('sine', 300, 120, 0.12, 0.35, o, t); tone('sine', 220, 90, 0.12, 0.25, o, t + 0.09); noise(0.05, 0.12, { type: 'bandpass', f0: 900, q: 2 }, o, t); },
    crunch: (o) => { const t = T(); for (let i = 0; i < 4; i++) noise(0.04, 0.3, { type: 'bandpass', f0: 2500 + Math.random() * 2500, q: 3 }, o, t + i * 0.05); [988, 1319, 1568].forEach((f, i) => tone('triangle', f, f, 0.16, 0.1, o, t + 0.2 + i * 0.07)); },
    spit: (o) => { const t = T(); noise(0.18, 0.35, { type: 'bandpass', f0: 1800, f1: 600, q: 1.5 }, o, t); tone('sine', 500, 1400, 0.08, 0.08, o, t); },
    splat: (o) => noise(0.15, 0.2, { type: 'lowpass', f0: 1500, f1: 300 }, o),
    stun: (o) => { const t = T(); for (let i = 0; i < 5; i++) tone('sine', 900 - i * 120, 700 - i * 120, 0.1, 0.1, o, t + i * 0.08); },
    die: (o) => { const t = T(); noise(0.5, 0.35, { type: 'lowpass', f0: 1200, f1: 120 }, { ...o, wet: 0.4 }, t); tone('sawtooth', 300, 60, 0.6, 0.15, { ...o, lp: 900 }, t); },
    spawn: (o) => { noise(0.6, 0.2, { type: 'bandpass', f0: 300, f1: 2400, q: 2 }, o); tone('sine', 220, 660, 0.6, 0.1, o); },
    // 보드게임 (알까기 · 윷놀이 · 빙산)
    flick: (o) => { const t = T(); noise(0.06, 0.32, { type: 'bandpass', f0: 1600, f1: 3200, q: 1.5 }, o, t); tone('triangle', 520, 920, 0.08, 0.18, o, t); },
    clack: (o) => { const t = T(); tone('triangle', 1400, 680, 0.055, 0.36, o, t); noise(0.04, 0.45, { type: 'bandpass', f0: 2600, q: 2.2 }, o, t); },
    fall: (o) => { const t = T(); tone('sine', 420, 110, 0.35, 0.24, o, t); noise(0.18, 0.18, { type: 'lowpass', f0: 700, f1: 150 }, o, t + 0.18); },
    yutToss: (o) => {
      const t = T();
      noise(0.12, 0.18, { type: 'bandpass', f0: 800, f1: 2000, q: 1 }, o, t);
      for (const dt of [0.42, 0.51, 0.59, 0.68, 0.78]) {
        const f = 520 + Math.random() * 480;
        tone('triangle', f, f * 0.72, 0.06, 0.24, o, t + dt);
        noise(0.035, 0.28, { type: 'bandpass', f0: 1800 + Math.random() * 1200, q: 2.5 }, o, t + dt);
      }
    },
    iceCrack: (o) => { const t = T(); for (let i = 0; i < 4; i++) noise(0.04, 0.32, { type: 'highpass', f0: 3200 + i * 700 }, o, t + i * 0.035); tone('triangle', 2200, 1200, 0.09, 0.12, o, t); },
    splash: (o) => { const t = T(); noise(0.45, 0.48, { type: 'bandpass', f0: 1600, f1: 350, q: 0.9 }, { ...o, wet: 0.35 }, t); tone('sine', 340, 120, 0.22, 0.22, o, t); },
    jump: (o) => { tone('sine', 360, 780, 0.16, 0.2, o); noise(0.08, 0.1, { type: 'bandpass', f0: 1200, f1: 2400, q: 1.5 }, o); },
    // 카드 · 카지노 · 전통 마작
    cardSlide: (o) => { const t = T(); noise(0.09, 0.36, { type: 'bandpass', f0: 2400, f1: 4200, q: 1.6 }, o, t); tone('triangle', 680, 420, 0.05, 0.12, o, t + 0.03); },
    cardDeal: (o) => { const t = T(); for (let i = 0; i < 3; i++) noise(0.06, 0.26, { type: 'bandpass', f0: 2600 + i * 400, q: 2.2 }, o, t + i * 0.075); },
    chipClink: (o) => { const t = T(); metal(1850, 0.16, 0.14, o, t); metal(2420, 0.13, 0.12, o, t + 0.055); },
    tileClack: (o) => { const t = T(); tone('triangle', 1750, 760, 0.045, 0.38, o, t); noise(0.035, 0.42, { type: 'bandpass', f0: 3100, q: 2.8 }, o, t); },
    riichiGong: (o) => { const t = T(); metal(240, 1.1, 0.26, { ...o, wet: 0.45 }, t); tone('sine', 120, 96, 0.7, 0.3, o, t); [587, 880, 1175].forEach((f, i) => tone('triangle', f, f, 0.24, 0.14, o, t + 0.06 + i * 0.07)); },
    mahjongFanfare: (o) => { const t = T(); [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.32, 0.18, { ...o, wet: 0.38 }, t + i * 0.08)); metal(520, 0.9, 0.18, o, t + 0.3); },
    // 볼링 · 다트
    bowlRoll: (o) => { const t = T(); noise(0.85, 0.26, { type: 'lowpass', f0: 340, f1: 180, q: 1.1 }, o, t); tone('sine', 95, 68, 0.75, 0.18, o, t); },
    pinCrash: (o) => { const t = T(); for (let i = 0; i < 6; i++) { const f = 780 + Math.random() * 900; tone('triangle', f, f * 0.65, 0.07, 0.24, o, t + i * 0.038); noise(0.045, 0.32, { type: 'bandpass', f0: 1900 + Math.random() * 1600, q: 2.2 }, o, t + i * 0.038); } },
    strikeFanfare: (o) => { const t = T(); SFX.pinCrash(o); [523, 659, 784, 1047].forEach((f, i) => tone('sawtooth', f, f, 0.36, 0.12, { ...o, lp: 2800, wet: 0.4 }, t + 0.16 + i * 0.08)); },
    dartWhoosh: (o) => noise(0.14, 0.24, { type: 'bandpass', f0: 1800, f1: 650, q: 1.5 }, o),
    dartThud: (o) => { const t = T(); tone('sine', 165, 58, 0.11, 0.45, o, t); noise(0.06, 0.28, { type: 'lowpass', f0: 900, f1: 250 }, o, t); },
    bullseyeBell: (o) => { const t = T(); SFX.dartThud(o); metal(1180, 0.55, 0.22, { ...o, wet: 0.4 }, t + 0.04); [880, 1109, 1319].forEach((f, i) => tone('triangle', f, f, 0.24, 0.14, o, t + 0.08 + i * 0.07)); },
    // 스포츠 · 리듬 · 시뮬 · 아케이드 · 스토리
    kick: (o) => { const t = T(); tone('sine', 190, 52, 0.14, 0.52, o, t); noise(0.07, 0.28, { type: 'lowpass', f0: 1100, f1: 240 }, o, t); },
    putt: (o) => { const t = T(); tone('triangle', 920, 480, 0.06, 0.28, o, t); noise(0.03, 0.2, { type: 'bandpass', f0: 2200, q: 2 }, o, t); },
    slash: (o) => { const t = T(); noise(0.18, 0.36, { type: 'bandpass', f0: 3600, f1: 900, q: 1.4 }, o, t); tone('sawtooth', 920, 260, 0.14, 0.14, { ...o, lp: 2600 }, t); },
    bumper: (o) => { const t = T(); metal(1320, 0.28, 0.2, o, t); tone('sine', 740, 1480, 0.09, 0.2, o, t); },
    brick: (o) => { const t = T(); tone('square', 640, 960, 0.08, 0.14, { ...o, lp: 2600 }, t); noise(0.05, 0.22, { type: 'bandpass', f0: 2400, q: 2 }, o, t); },
    powerup: (o) => { const t = T(); [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f * 1.02, 0.16, 0.16, { ...o, wet: 0.35 }, t + i * 0.055)); },
    fever: (o) => { const t = T(); tone('sawtooth', 220, 880, 0.55, 0.16, { ...o, lp: 2800, wet: 0.35 }, t); [659, 880, 1175, 1319].forEach((f, i) => tone('triangle', f, f, 0.26, 0.15, o, t + 0.25 + i * 0.07)); },
    rhythmPerfect: (o) => { const t = T(); tone('sine', 1047, 1047, 0.18, 0.22, { ...o, wet: 0.32 }, t); tone('triangle', 1568, 1568, 0.14, 0.12, o, t + 0.03); },
    rhythmGood: (o) => tone('triangle', 698, 698, 0.12, 0.18, o),
    build: (o) => { const t = T(); metal(540, 0.16, 0.18, o, t); tone('square', 320, 640, 0.12, 0.1, { ...o, lp: 1800 }, t + 0.06); },
    spray: (o) => noise(0.18, 0.26, { type: 'bandpass', f0: 2800, f1: 1200, q: 1.0 }, o),
    cookSizzle: (o) => noise(0.32, 0.22, { type: 'highpass', f0: 3600 }, o),
    biteAlert: (o) => { const t = T(); SFX.splash(o); tone('sine', 880, 1320, 0.14, 0.2, o, t + 0.05); tone('sine', 1320, 1760, 0.18, 0.18, o, t + 0.15); },
  };
  function sfx(name, o = {}) {
    if (!ctx || !on || ctx.state !== 'running' || !SFX[name]) return;
    try { SFX[name](o); } catch (e) { console.error('sfx', name, e); } // 소리 오류로 게임이 멈추지 않게
  }

  // ---------- 분위기음 ----------
  function startAmbience() {
    // 바람: 느리게 흔들리는 걸러진 노이즈
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = game === 'tank' ? 520 : game === 'snake' ? 300 : 380; f.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = game === 'tank' ? 0.32 : 0.16;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lg = ctx.createGain(); lg.gain.value = game === 'tank' ? 220 : 160;
    lfo.connect(lg); lg.connect(f.frequency);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.13;
    const lg2 = ctx.createGain(); lg2.gain.value = 0.08;
    lfo2.connect(lg2); lg2.connect(g.gain);
    src.connect(f); f.connect(g); g.connect(ambBus);
    src.start(); lfo.start(); lfo2.start();
    if (game === 'raccoon') crickets();
    if (game === 'snake') birds();
  }
  function crickets() {
    // 귀뚜라미: 높은 소리를 빠르게 끊어 3~4번
    const chirp = () => {
      if (!ctx) return;
      const t = T() + 0.05;
      const f = 4200 + Math.random() * 900, n = 3 + ((Math.random() * 2) | 0), pan = Math.random() * 1.6 - 0.8, v = 0.025 + Math.random() * 0.03;
      for (let i = 0; i < n; i++) tone('sine', f, f, 0.035, v, { pan, wet: 0.5, bus: ambBus, attack: 0.006 }, t + i * 0.055);
      setTimeout(chirp, 250 + Math.random() * 900);
    };
    chirp(); setTimeout(chirp, 400);
  }

  function birds() {
    // 새벽 새소리: 짧게 미끄러지는 높은 휘파람
    const chirp = () => {
      if (!ctx) return;
      const t = T() + 0.05, pan = Math.random() * 1.6 - 0.8, base = 2200 + Math.random() * 1600, n = 1 + ((Math.random() * 4) | 0);
      for (let i = 0; i < n; i++) tone('sine', base * (1 + Math.random() * 0.15), base * (1.3 + Math.random() * 0.4), 0.07 + Math.random() * 0.05, 0.03, { pan, wet: 0.6, bus: ambBus, attack: 0.01 }, t + i * 0.11);
      setTimeout(chirp, 900 + Math.random() * 3200);
    };
    chirp();
  }

  // ---------- 배경 음악 ----------
  // 16칸 순서기. 너구리: 살금살금 피치카토 + 마림바(단조 5음계). 탱크: 낮은 북 + 행진 베이스.
  const SONGS = {
    raccoon: {
      bpm: 92,
      bass: ['A2', 0, 0, 'E2', 0, 0, 'A2', 0, 'F2', 0, 0, 'C3', 0, 0, 'G2', 0, 'A2', 0, 0, 'E2', 0, 0, 'A2', 0, 'D2', 0, 0, 'E2', 0, 'G#2', 0, 0],
      lead: ['E4', 0, 'C5', 0, 'B4', 0, 'A4', 0, 0, 0, 'E4', 'G4', 'A4', 0, 0, 0, 'C5', 0, 'D5', 0, 'E5', 0, 'D5', 'C5', 'B4', 0, 'G4', 0, 'A4', 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    },
    snake: {
      bpm: 96,
      bass: ['E2', 0, 0, 0, 0, 0, 'E2', 0, 0, 0, 'B1', 0, 0, 0, 0, 0, 'E2', 0, 0, 0, 0, 0, 'G2', 0, 0, 0, 'D2', 0, 0, 0, 0, 0],
      lead: ['E5', 0, 'G5', 0, 'A5', 0, 0, 'B5', 0, 0, 'A5', 0, 'G5', 0, 0, 0, 'E5', 0, 'D5', 0, 'E5', 0, 0, 'G5', 0, 0, 'E5', 0, 'D5', 0, 'B4', 0],
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    },
    tank: {
      bpm: 112,
      bass: ['D2', 0, 'D2', 'D2', 0, 'D2', 'F2', 0, 'D2', 0, 'D2', 'D2', 0, 'C2', 'A1', 0, 'D2', 0, 'D2', 'D2', 0, 'D2', 'F2', 0, 'G2', 0, 'F2', 'E2', 0, 'C2', 'A1', 0],
      lead: ['D4', 0, 0, 'A3', 'D4', 0, 'F4', 0, 'E4', 0, 0, 'C4', 'A3', 0, 0, 0, 'D4', 0, 0, 'A3', 'D4', 0, 'F4', 0, 'G4', 0, 'F4', 'E4', 'D4', 0, 0, 0],
      kick: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
    },
    alggagi: {
      bpm: 84,
      bass: ['D3', 0, 0, 0, 'A2', 0, 0, 0, 'G2', 0, 0, 0, 'A2', 0, 0, 0, 'D3', 0, 0, 0, 'E3', 0, 0, 0, 'A2', 0, 0, 0, 'D3', 0, 0, 0],
      lead: ['D5', 0, 0, 'E5', 'A4', 0, 0, 0, 'G4', 0, 'A4', 0, 'D5', 0, 0, 0, 'E5', 0, 'D5', 0, 'A4', 0, 'G4', 0, 'E4', 0, 0, 'A4', 'D5', 0, 0, 0],
      hat: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    },
    yut: {
      bpm: 108,
      bass: ['G2', 0, 0, 'D2', 0, 0, 'G2', 0, 'A2', 0, 0, 'D2', 0, 0, 'G2', 0, 'C3', 0, 0, 'G2', 0, 0, 'D2', 0, 'G2', 0, 'A2', 0, 'D2', 0, 0, 0],
      lead: ['G4', 0, 'A4', 'B4', 0, 'D5', 'E5', 0, 'D5', 0, 'B4', 0, 'A4', 0, 0, 0, 'E5', 0, 'D5', 'B4', 0, 'A4', 'G4', 0, 'A4', 0, 'B4', 0, 'G4', 0, 0, 0],
      kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1],
    },
    ice: {
      bpm: 106,
      bass: ['C3', 0, 0, 'G2', 0, 0, 'C3', 0, 'F2', 0, 0, 'C3', 0, 0, 'G2', 0, 'A2', 0, 0, 'E2', 0, 0, 'F2', 0, 'G2', 0, 0, 'G2', 0, 0, 'C3', 0],
      lead: ['E5', 0, 'G5', 0, 'C6', 0, 'B5', 0, 'A5', 0, 'G5', 0, 'E5', 0, 0, 0, 'F5', 0, 'A5', 0, 'G5', 0, 'E5', 0, 'D5', 0, 'E5', 0, 'C5', 0, 0, 0],
      hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
    },
    casino: {
      bpm: 98,
      bass: ['C2', 0, 'E2', 0, 'G2', 0, 'A2', 0, 'F2', 0, 'A2', 0, 'C3', 0, 'G2', 0, 'A2', 0, 'C3', 0, 'E2', 0, 'G2', 0, 'D2', 0, 'G2', 0, 'C2', 0, 0, 0],
      lead: ['E4', 0, 0, 'G4', 'B4', 0, 'A4', 0, 'G4', 0, 'E4', 0, 'D4', 0, 0, 0, 'C5', 0, 'B4', 0, 'A4', 0, 'G4', 0, 'E4', 0, 'D4', 0, 'C4', 0, 0, 0],
      hat: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    },
    arcade: {
      bpm: 124,
      bass: ['A2', 0, 'A2', 0, 'C3', 0, 'A2', 0, 'F2', 0, 'F2', 0, 'G2', 0, 'G2', 0, 'A2', 0, 'A2', 0, 'E2', 0, 'G2', 0, 'F2', 0, 'G2', 0, 'A2', 0, 0, 0],
      lead: ['A4', 'C5', 'E5', 0, 'D5', 'C5', 'A4', 0, 'F4', 'A4', 'C5', 0, 'B4', 'G4', 0, 0, 'E5', 0, 'D5', 0, 'C5', 'B4', 'A4', 0, 'G4', 'A4', 'B4', 0, 'A4', 0, 0, 0],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
    },
  };
  const SONG_ALIAS = {
    treasure: 'snake',
    monopoly: 'ice',
    tower: 'yut',
    othello: 'alggagi',
    catan: 'alggagi',
    blokus: 'ice',
    bomber: 'tank',
    onecard: 'casino',
    party: 'yut',
    poker: 'casino',
    mahjong: 'alggagi',
    darts: 'casino',
    bowling: 'arcade',
    racing: 'arcade',
    rhythm: 'arcade',
    breakout: 'arcade',
    pinball: 'arcade',
  };
  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function freq(n) { const m = n.match(/^([A-G]#?)(\d)$/); return 440 * Math.pow(2, (NOTE[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12); }
  function startMusic() {
    const songKey = SONGS[game] ? game : (SONG_ALIAS[game] || 'raccoon');
    const song = SONGS[songKey];
    if (!song || musicTimer) return;
    nextT = T() + 0.1;
    const dur16 = 60 / song.bpm / 4;
    musicTimer = setInterval(() => {
      if (!ctx || ctx.state !== 'running') return;
      while (nextT < T() + 0.25) {
        if (musicOn && on) playStep(songKey, song, step, nextT, dur16);
        nextT += dur16; step++;
      }
    }, 60);
  }
  function playStep(songKey, song, i, t, d) {
    const b = song.bass[i % song.bass.length], l = song.lead[i % song.lead.length];
    const mb = { bus: musicBus, wet: 0.25 };
    if (songKey === 'raccoon' || songKey === 'alggagi' || songKey === 'ice' || songKey === 'casino') {
      if (b) { tone('triangle', freq(b), freq(b), d * 2.2, 0.45, { ...mb, lp: 900, attack: 0.005 }, t); }
      if (l) { const f = freq(l); tone('sine', f, f, d * 3, 0.2, { ...mb, wet: 0.45, attack: 0.003 }, t); tone('sine', f * (songKey === 'ice' ? 2 : 4), f * (songKey === 'ice' ? 2 : 4), d * 0.6, 0.05, mb, t); }
      if (song.hat[i % 16]) noise(0.03, 0.05, { type: 'highpass', f0: 7000 }, mb, t);
    } else if (songKey === 'snake' || songKey === 'yut') {
      // 낮게 울리는 드론/장구 + 뜯는 소리
      if (b) { tone('sine', freq(b), freq(b), d * 6, 0.36, { ...mb, attack: 0.04, wet: 0.4 }, t); }
      if (l) { const f = freq(l); tone('triangle', f, f, d * 2.4, 0.16, { ...mb, wet: 0.45 }, t); tone('sine', f * 3.01, f * 3.01, d * 0.4, 0.04, mb, t); }
      if (song.kick && song.kick[i % 16]) { tone('sine', 160, 70, 0.2, 0.45, mb, t); noise(0.05, 0.09, { type: 'bandpass', f0: 500, q: 2 }, mb, t); }
      if (song.hat[i % 16]) { tone('sine', 420 + (i % 3) * 60, 300, 0.08, 0.12, { ...mb, wet: 0.3 }, t); }
    } else {
      if (b) tone('sawtooth', freq(b), freq(b), d * 1.6, 0.32, { ...mb, lp: 520 }, t);
      if (l && i % 64 >= 32) { const f = freq(l); tone('square', f, f, d * 1.8, 0.07, { ...mb, lp: 1800, wet: 0.35 }, t); }
      if (song.kick[i % 16]) tone('sine', 110, 40, 0.18, 0.9, mb, t);
      if (song.snare[i % 16]) { noise(0.16, 0.35, { type: 'bandpass', f0: 1800, q: 0.7 }, mb, t); tone('triangle', 220, 160, 0.08, 0.2, mb, t); }
      if (song.hat[i % 16]) noise(0.025, 0.07, { type: 'highpass', f0: 8000 }, mb, t);
    }
  }
  /** 게임 중에는 음악을 조금 줄인다 */
  function music(level) { if (ctx) musicBus.gain.setTargetAtTime(level, T(), 0.4); }

  // ---------- 탱크 엔진 ----------
  function engine(level) {
    if (!ctx || ctx.state !== 'running') return;
    if (!engineNode) {
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 42;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 21;
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 300;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0;
      const ng = ctx.createGain(); ng.gain.value = 0.5;
      o1.connect(f); o2.connect(f); src.connect(nf); nf.connect(ng); ng.connect(f); f.connect(g); g.connect(sfxBus);
      o1.start(); o2.start(); src.start();
      engineNode = { o1, o2, f, g };
    }
    const k = Math.max(0, Math.min(1, level));
    const t = T();
    engineNode.g.gain.setTargetAtTime(0.05 + k * 0.22, t, 0.15);
    engineNode.o1.frequency.setTargetAtTime(38 + k * 34, t, 0.2);
    engineNode.o2.frequency.setTargetAtTime(19 + k * 17, t, 0.2);
    engineNode.f.frequency.setTargetAtTime(180 + k * 420, t, 0.2);
  }
  function engineOff() { if (engineNode) engineNode.g.gain.setTargetAtTime(0, T(), 0.2); }

  return { sfx, toggle, music, engine, engineOff, names: Object.keys(SFX), get ready() { return !!ctx && ctx.state === 'running' && on; } };
}
