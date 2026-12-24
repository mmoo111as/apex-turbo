/* =====================================================================
   Apex Turbo — Multi-Layer Realistic Engine Audio & Audio Studio
   (V8 / V10 / V12 / JDM Turbo + Idle Rumble + BOV Flutter + Backfire +
    Tire Screech + 4 Procedural Music Genres + Local MP3 Player)
===================================================================== */
window.ApexAudio = (() => {
  'use strict';

  const PROFILE_CFG = {
    v8:  { f1: 36, f2: 54, sub: 18, harm: 1.5,   lfoRate: 11.5, lfoDepth: 0.28, cutBase: 190, cutSpan: 950,  turboLvl: 0.03, flutter: 0.25, dist: 22 },
    v10: { f1: 52, f2: 78, sub: 26, harm: 1.66,  lfoRate: 16.0, lfoDepth: 0.16, cutBase: 260, cutSpan: 1550, turboLvl: 0.03, flutter: 0.20, dist: 16 },
    v12: { f1: 64, f2: 96, sub: 32, harm: 1.498, lfoRate: 19.5, lfoDepth: 0.14, cutBase: 320, cutSpan: 1950, turboLvl: 0.04, flutter: 0.25, dist: 14 },
    jdm: { f1: 48, f2: 96, sub: 24, harm: 1.33,  lfoRate: 14.0, lfoDepth: 0.18, cutBase: 250, cutSpan: 1400, turboLvl: 0.12, flutter: 1.00, dist: 20 },
  };

  let ctx = null;
  let sfxMaster = null, musicMaster = null;
  let engOsc1 = null, engOsc2 = null, engSub = null, engFilter = null, engGain = null;
  let rumbleLfo = null, rumbleGain = null;
  let turboOsc = null, turboGain = null;
  let windFilter = null, windGain = null;
  let nitroFilter = null, nitroGain = null;
  let screechFilter = null, screechGain = null;
  let brakeGain = null;
  let noiseBuffer = null;

  let ready = false;
  let muted = false;
  let sfxVol = 0.78;
  let musicVol = 0.42;
  let activeGenre = 'phonk';
  let seqTimer = null;
  let seqStep = 0;

  let customAudioEl = null;
  let customAudioUrl = null;
  let lastThrottle = 0;
  let lastFlutterTime = 0;

  function createNoiseBuffer(audioCtx) {
    const len = audioCtx.sampleRate * 2;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function createDistortionCurve(amount) {
    const samples = 256;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function init() {
    if (ready) {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    noiseBuffer = createNoiseBuffer(ctx);

    sfxMaster = ctx.createGain();
    sfxMaster.gain.value = muted ? 0 : sfxVol * 0.55;
    sfxMaster.connect(ctx.destination);

    musicMaster = ctx.createGain();
    musicMaster.gain.value = muted ? 0 : musicVol * 0.50;
    musicMaster.connect(ctx.destination);

    // Engine cylinder layer
    engGain = ctx.createGain();
    engGain.gain.value = 0;
    const shaper = ctx.createWaveShaper();
    shaper.curve = createDistortionCurve(18);
    engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 220;
    engFilter.Q.value = 2.8;

    engOsc1 = ctx.createOscillator();
    engOsc1.type = 'sawtooth';
    engOsc2 = ctx.createOscillator();
    engOsc2.type = 'triangle';
    engSub = ctx.createOscillator();
    engSub.type = 'sine';

    // Idle firing rumble amplitude modulator
    rumbleLfo = ctx.createOscillator();
    rumbleLfo.type = 'sine';
    rumbleLfo.frequency.value = 12;
    rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.04;
    rumbleLfo.connect(rumbleGain);
    rumbleGain.connect(engGain.gain);

    engOsc1.connect(shaper);
    engOsc2.connect(shaper);
    engSub.connect(engFilter);
    shaper.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(sfxMaster);

    engOsc1.start(); engOsc2.start(); engSub.start(); rumbleLfo.start();

    // Turbo spool whine
    turboOsc = ctx.createOscillator();
    turboOsc.type = 'sine';
    turboGain = ctx.createGain();
    turboGain.gain.value = 0;
    turboOsc.connect(turboGain);
    turboGain.connect(sfxMaster);
    turboOsc.start();

    // Wind rush
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 480;
    windFilter.Q.value = 1.4;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(sfxMaster);
    windSrc.start();

    // Nitro injection roar
    const nitroSrc = ctx.createBufferSource();
    nitroSrc.buffer = noiseBuffer;
    nitroSrc.loop = true;
    nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 600;
    nitroFilter.Q.value = 0.85;
    nitroGain = ctx.createGain();
    nitroGain.gain.value = 0;
    nitroSrc.connect(nitroFilter); nitroFilter.connect(nitroGain); nitroGain.connect(sfxMaster);
    nitroSrc.start();

    // Realistic drift tire screech
    const scSrc = ctx.createBufferSource();
    scSrc.buffer = noiseBuffer;
    scSrc.loop = true;
    screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1520;
    screechFilter.Q.value = 8.5;
    screechGain = ctx.createGain();
    screechGain.gain.value = 0;
    scSrc.connect(screechFilter); screechFilter.connect(screechGain); screechGain.connect(sfxMaster);
    scSrc.start();

    // Brake friction hiss
    const bSrc = ctx.createBufferSource();
    bSrc.buffer = noiseBuffer;
    bSrc.loop = true;
    const bFilt = ctx.createBiquadFilter();
    bFilt.type = 'bandpass';
    bFilt.frequency.value = 2200;
    bFilt.Q.value = 5.0;
    brakeGain = ctx.createGain();
    brakeGain.gain.value = 0;
    bSrc.connect(bFilt); bFilt.connect(brakeGain); brakeGain.connect(sfxMaster);
    bSrc.start();

    ready = true;
    if (activeGenre !== 'off' && activeGenre !== 'custom') {
      startMusicSequencer(activeGenre);
    }
  }

  function applyVolumes() {
    if (sfxMaster && ctx) sfxMaster.gain.setTargetAtTime(muted ? 0 : sfxVol * 0.55, ctx.currentTime, 0.04);
    if (musicMaster && ctx) musicMaster.gain.setTargetAtTime(muted ? 0 : musicVol * 0.50, ctx.currentTime, 0.04);
    if (customAudioEl) customAudioEl.volume = muted ? 0 : Math.min(1, musicVol);
  }

  function playBackfirePop(loud = 1.0) {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    const pops = loud > 0.9 ? 2 : 1;
    for (let i = 0; i < pops; i++) {
      const start = t + i * 0.065;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1150, start);
      f.frequency.exponentialRampToValueAtTime(140, start + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.36 * loud, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      src.connect(f); f.connect(g); g.connect(sfxMaster);
      src.start(start); src.stop(start + 0.14);
    }
  }

  function playTurboFlutter(intensity = 0.7) {
    if (!ready || muted) return;
    const now = ctx.currentTime;
    if (now - lastFlutterTime < 0.35) return;
    lastFlutterTime = now;
    // Classic stutututu compressor surge bursts
    for (let i = 0; i < 4; i++) {
      const st = now + i * 0.055;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(2400 - i * 320, st);
      f.Q.value = 4.2;
      const g = ctx.createGain();
      const peak = (0.22 - i * 0.04) * intensity;
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(peak, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.052);
      src.connect(f); f.connect(g); g.connect(sfxMaster);
      src.start(st); src.stop(st + 0.06);
    }
  }

  function playPickupChime() {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.045);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, t + i * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.22);
      osc.connect(g); g.connect(sfxMaster);
      osc.start(t + i * 0.045); osc.stop(t + i * 0.045 + 0.24);
    });
  }

  function playBumpThud() {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.20);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g); g.connect(sfxMaster);
    osc.start(t); osc.stop(t + 0.24);
  }

  function playMetalCrash(intensity = 0.8) {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    const k = Math.max(0.25, Math.min(1.2, intensity));
    // Sub impact thump
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150 * k, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.28);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.55 * k, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    osc.connect(og); og.connect(sfxMaster);
    osc.start(t); osc.stop(t + 0.32);

    // Metallic crunch noise burst
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, t);
    bp.frequency.exponentialRampToValueAtTime(320, t + 0.36);
    bp.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.48 * k, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    src.connect(bp); bp.connect(ng); ng.connect(sfxMaster);
    src.start(t); src.stop(t + 0.40);
  }

  function playConePop() {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g); g.connect(sfxMaster);
    osc.start(t); osc.stop(t + 0.12);
  }

  function playHorn() {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    [415, 520].forEach(freq => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1650;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.20, t + 0.025);
      g.gain.setValueAtTime(0.18, t + 0.28);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(lp); lp.connect(g); g.connect(sfxMaster);
      osc.start(t); osc.stop(t + 0.40);
    });
  }

  function playNavCue(dir) {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    const notes = dir === 'left' ? [660, 520] : (dir === 'right' ? [520, 660] : [580, 580, 780]);
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t + i * 0.075);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 1900;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.12, t + i * 0.075);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.075 + 0.08);
      osc.connect(lp); lp.connect(g); g.connect(sfxMaster);
      osc.start(t + i * 0.075); osc.stop(t + i * 0.075 + 0.09);
    });
  }

  function playCheckpointChime() {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + i * 0.055);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.25);
      osc.connect(g); g.connect(sfxMaster);
      osc.start(t + i * 0.055); osc.stop(t + i * 0.055 + 0.28);
    });
  }

  function playFinishFanfare() {
    if (!ready || muted) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.10);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22, t + i * 0.10);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.10 + 0.75);
      osc.connect(g); g.connect(sfxMaster);
      osc.start(t + i * 0.10); osc.stop(t + i * 0.10 + 0.80);
    });
  }

  function update(opts) {
    if (!ready) return;
    const { speedKmh, topSpeed, rpm, throttle, braking, nitroActive, drifting, running, profile } = opts;
    const p = PROFILE_CFG[profile] || PROFILE_CFG.v12;
    const t = ctx.currentTime;

    if (!running) {
      // Deep idling engine purr in Start Screen / Garage
      engOsc1.frequency.setTargetAtTime(p.f1, t, 0.08);
      engOsc2.frequency.setTargetAtTime(p.f2, t, 0.08);
      engSub.frequency.setTargetAtTime(p.sub, t, 0.08);
      rumbleLfo.frequency.setTargetAtTime(p.lfoRate * 0.65, t, 0.1);
      rumbleGain.gain.setTargetAtTime(0.035 * p.lfoDepth * 2, t, 0.1);
      engFilter.frequency.setTargetAtTime(p.cutBase * 0.9, t, 0.1);
      engGain.gain.setTargetAtTime(0.075, t, 0.1);
      turboGain.gain.setTargetAtTime(0, t, 0.1);
      windGain.gain.setTargetAtTime(0, t, 0.1);
      nitroGain.gain.setTargetAtTime(0, t, 0.08);
      screechGain.gain.setTargetAtTime(0, t, 0.08);
      brakeGain.gain.setTargetAtTime(0, t, 0.08);
      lastThrottle = 0;
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1, (rpm - 1000) / 7600));
    const spdNorm = Math.max(0, Math.min(1.2, speedKmh / Math.max(topSpeed, 200)));

    // Trigger turbo flutter & backfire when lifting off throttle at mid/high RPM!
    if (lastThrottle > 0.5 && throttle < 0.1 && rpmNorm > 0.42) {
      playTurboFlutter(p.flutter * (0.6 + rpmNorm * 0.5));
      if (profile === 'v8' || profile === 'jdm' || rpmNorm > 0.72) {
        playBackfirePop(0.55);
      }
    }
    lastThrottle = throttle;

    const baseFreq = p.f1 + rpmNorm * (p.f1 * 3.1) + spdNorm * 28;
    engOsc1.frequency.setTargetAtTime(baseFreq, t, 0.03);
    engOsc2.frequency.setTargetAtTime(baseFreq * p.harm, t, 0.03);
    engSub.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.03);

    rumbleLfo.frequency.setTargetAtTime(p.lfoRate + rpmNorm * 14, t, 0.06);
    rumbleGain.gain.setTargetAtTime((1 - rpmNorm * 0.65) * 0.045 * p.lfoDepth * 2.2, t, 0.06);

    const cutoff = p.cutBase + rpmNorm * p.cutSpan + throttle * 460 + (nitroActive ? 540 : 0);
    engFilter.frequency.setTargetAtTime(cutoff, t, 0.04);
    engGain.gain.setTargetAtTime(0.14 + throttle * 0.16 + rpmNorm * 0.10, t, 0.05);

    // Turbo spool whine
    const tVol = (p.turboLvl * (0.35 + rpmNorm * 0.85) * (0.3 + throttle * 0.7)) + (nitroActive ? 0.05 : 0);
    turboOsc.frequency.setTargetAtTime(520 + rpmNorm * 1950 + spdNorm * 600 + (nitroActive ? 380 : 0), t, 0.05);
    turboGain.gain.setTargetAtTime(tVol, t, 0.06);

    // Wind rush calibrated to real speeds (100 - 490 km/h!)
    const windLevel = Math.max(0, Math.min(1, (speedKmh - 70) / 360));
    windFilter.frequency.setTargetAtTime(340 + windLevel * 1750, t, 0.08);
    windGain.gain.setTargetAtTime(windLevel * windLevel * 0.38, t, 0.08);

    // Nitro injection roar
    nitroFilter.frequency.setTargetAtTime(nitroActive ? 740 + spdNorm * 680 : 280, t, 0.05);
    nitroGain.gain.setTargetAtTime(nitroActive ? 0.38 : 0, t, 0.05);

    // Drift tire screech
    screechFilter.frequency.setTargetAtTime(1420 + spdNorm * 420 + Math.sin(t * 24) * 60, t, 0.04);
    screechGain.gain.setTargetAtTime(drifting ? 0.14 + spdNorm * 0.06 : 0, t, 0.06);

    // Brake friction hiss
    brakeGain.gain.setTargetAtTime(braking && speedKmh > 40 ? 0.08 : 0, t, 0.05);
  }

  /* -------------------------------------------------------------------
     PROCEDURAL 4-GENRE RACING MUSIC SEQUENCER (100% Offline!)
  ------------------------------------------------------------------- */
  function stopMusicSequencer() {
    if (seqTimer) {
      clearInterval(seqTimer);
      seqTimer = null;
    }
    if (customAudioEl) {
      customAudioEl.pause();
    }
  }

  function playKick(t, punch = 0.6) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(punch, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g); g.connect(musicMaster);
    osc.start(t); osc.stop(t + 0.20);
  }

  function playHat(t, vol = 0.10, dur = 0.045) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(musicMaster);
    src.start(t); src.stop(t + dur + 0.01);
  }

  function playSnare(t, vol = 0.22) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.connect(f); f.connect(g); g.connect(musicMaster);
    src.start(t); src.stop(t + 0.16);
  }

  function playTone(t, freq, type, dur, vol, cutoff = 2200) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(180, cutoff * 0.35), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(f); f.connect(g); g.connect(musicMaster);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  const GENRES = {
    phonk: {
      bpm: 122,
      step(s, t) {
        const i = s % 16;
        if (i === 0 || i === 6 || i === 10) playKick(t, 0.72);
        if (i === 4 || i === 12) playSnare(t, 0.26);
        if (i % 2 === 1) playHat(t, 0.09, 0.04);
        // Dark Memphis cowbell riff
        const bell = [523, 0, 523, 622, 0, 523, 466, 0, 523, 0, 622, 784, 0, 698, 622, 0][i];
        if (bell) playTone(t, bell, 'square', 0.11, 0.11, 1900);
        // Heavy 808 bass
        const bass = [65.4, 65.4, 0, 65.4, 0, 77.8, 0, 65.4, 58.3, 58.3, 0, 58.3, 0, 65.4, 0, 0][i];
        if (bass) playTone(t, bass, 'sawtooth', 0.22, 0.34, 420);
      }
    },
    eurobeat: {
      bpm: 150,
      step(s, t) {
        const i = s % 16;
        if (i % 4 === 0) playKick(t, 0.62);
        if (i === 4 || i === 12) playSnare(t, 0.22);
        if (i % 2 === 0) playHat(t, 0.09, 0.04);
        // Driving octave bass
        const root = s % 64 < 32 ? 110 : (s % 64 < 48 ? 87.3 : 98);
        playTone(t, i % 2 === 0 ? root : root * 2, 'sawtooth', 0.09, 0.22, 950);
        // High-energy Eurobeat brassy riff
        const lead = [440, 523, 659, 523, 440, 587, 659, 0, 523, 659, 784, 659, 587, 523, 440, 0][i];
        if (lead) playTone(t, lead, 'sawtooth', 0.09, 0.12, 3200);
      }
    },
    synthwave: {
      bpm: 112,
      step(s, t) {
        const i = s % 16;
        if (i === 0 || i === 8) playKick(t, 0.65);
        if (i === 4 || i === 12) playSnare(t, 0.25);
        if (i % 2 === 0) playHat(t, 0.07, 0.05);
        const prog = [82.4, 65.4, 98.0, 73.4][Math.floor(s / 16) % 4];
        playTone(t, prog, 'sawtooth', 0.13, 0.24, 680);
        const arp = [1, 1.5, 2, 1.5, 2.5, 2, 1.5, 1][i % 8];
        playTone(t, prog * 2 * arp, 'triangle', 0.16, 0.13, 2400);
      }
    },
    electronic: {
      bpm: 132,
      step(s, t) {
        const i = s % 16;
        if (i % 4 === 0) playKick(t, 0.68);
        if (i % 4 === 2) playHat(t, 0.13, 0.08);
        if (i === 4 || i === 12) playSnare(t, 0.20);
        const bass = [73.4, 0, 73.4, 73.4, 87.3, 0, 87.3, 0, 98, 0, 98, 98, 65.4, 0, 65.4, 0][i];
        if (bass) playTone(t, bass, 'sawtooth', 0.10, 0.26, 760);
        const pluck = [587, 0, 440, 523, 0, 587, 698, 0, 659, 0, 523, 440, 0, 392, 440, 0][i];
        if (pluck) playTone(t, pluck, 'square', 0.085, 0.09, 2600);
      }
    }
  };

  function startMusicSequencer(genre) {
    stopMusicSequencer();
    if (!ctx || !GENRES[genre]) return;
    const g = GENRES[genre];
    const stepMs = (60 / g.bpm / 4) * 1000;
    seqTimer = setInterval(() => {
      if (!ready || muted || musicVol <= 0.01) return;
      g.step(seqStep++, ctx.currentTime);
    }, stepMs);
  }

  function setMusicGenre(genre) {
    activeGenre = genre;
    stopMusicSequencer();
    if (genre === 'off') return;
    if (genre === 'custom') {
      if (customAudioEl) {
        customAudioEl.volume = muted ? 0 : Math.min(1, musicVol);
        customAudioEl.play().catch(() => {});
      }
      return;
    }
    if (ready) startMusicSequencer(genre);
  }

  function loadCustomAudioFile(file) {
    if (!file) return null;
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    customAudioUrl = URL.createObjectURL(file);
    if (!customAudioEl) {
      customAudioEl = new Audio();
      customAudioEl.loop = true;
    }
    customAudioEl.src = customAudioUrl;
    customAudioEl.volume = muted ? 0 : Math.min(1, musicVol);
    activeGenre = 'custom';
    stopMusicSequencer();
    customAudioEl.play().catch(() => {});
    return file.name;
  }

  function setSfxVolume(v) {
    sfxVol = Math.max(0, Math.min(1, v));
    applyVolumes();
  }

  function setMusicVolume(v) {
    musicVol = Math.max(0, Math.min(1, v));
    applyVolumes();
  }

  function toggleMute() {
    muted = !muted;
    applyVolumes();
    return muted;
  }

  return {
    init,
    update,
    playShiftPop: () => playBackfirePop(0.85),
    playBackfirePop,
    playTurboFlutter,
    playPickupChime,
    playBumpThud,
    playMetalCrash,
    playConePop,
    playHorn,
    playNavCue,
    playCheckpointChime,
    playFinishFanfare,
    setMusicGenre,
    loadCustomAudioFile,
    setSfxVolume,
    setMusicVolume,
    toggleMute,
    isMuted: () => muted,
  };
})();
