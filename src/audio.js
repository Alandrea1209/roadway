// Acoustic-modeled procedural Web Audio engine synthesizer (v19)
// Uses custom PeriodicWave combustion harmonics, soft exhaust saturation, warm cabinet EQ,
// throttle-coupled intake/exhaust noise, subtle air-spool turbo whoosh, and shift/BOV pops.

function buildWarmWave(ctx, amps) {
  const real = new Float32Array(amps.length + 1);
  const imag = new Float32Array(amps.length + 1);
  for (let i = 0; i < amps.length; i++) imag[i + 1] = amps[i];
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function makeSoftClipCurve(drive = 1.6) {
  const n = 512;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

export class JdmAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.lastBoost = 0;
    this.lastBackfire = 0;
    this.lastAudioType = '';
    this.lastPopTime = 0;
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = this.ctx = new AC();
      const master = this.master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.008;
      comp.release.value = 0.14;

      // Strada engine.js Cabin Acoustic Enclosure Filter:
      // Smoothly rolls off exterior highs through automotive glazing + adds compact stereo early reflections (3.7ms / 8.4ms)
      // when seated inside an enclosed 1st-person car/SUV/truck cabin!
      this.cabinLP = ctx.createBiquadFilter();
      this.cabinLP.type = 'lowpass';
      this.cabinLP.frequency.value = 14000;
      this.cabinLP.Q.value = 0.65;

      this.cabinDry = ctx.createGain();
      this.cabinDry.gain.value = 1.0;
      this.cabinRefGain = ctx.createGain();
      this.cabinRefGain.gain.value = 0.0;

      const dL = ctx.createDelay(0.02); dL.delayTime.value = 0.00371;
      const dR = ctx.createDelay(0.02); dR.delayTime.value = 0.00843;
      const refLP = ctx.createBiquadFilter(); refLP.type = 'lowpass'; refLP.frequency.value = 1150;
      const merge = ctx.createChannelMerger(2);
      this.cabinLP.connect(this.cabinDry);
      this.cabinDry.connect(comp);
      this.cabinLP.connect(refLP);
      refLP.connect(dL);
      refLP.connect(dR);
      dL.connect(merge, 0, 0);
      dR.connect(merge, 0, 1);
      merge.connect(this.cabinRefGain);
      this.cabinRefGain.connect(comp);

      master.connect(this.cabinLP);
      comp.connect(ctx.destination);

      // Custom warm combustion waveforms (smooth harmonic decay — zero buzzy raw sawtooth!)
      this.waves = {
        jdm:       buildWarmWave(ctx, [1.0, 0.62, 0.36, 0.22, 0.12, 0.06, 0.03]),
        superbike: buildWarmWave(ctx, [1.0, 0.72, 0.48, 0.30, 0.18, 0.10, 0.05]),
        scooter:   buildWarmWave(ctx, [1.0, 0.48, 0.22, 0.10, 0.04]),
        suv:       buildWarmWave(ctx, [1.0, 0.50, 0.24, 0.11, 0.05]),
        truck:     buildWarmWave(ctx, [1.0, 0.56, 0.30, 0.16, 0.07]),
        diesel:    buildWarmWave(ctx, [1.0, 0.78, 0.52, 0.34, 0.20, 0.12, 0.07, 0.04]),
      };

      // Engine bus: oscillators -> warm soft-clip -> chest low-shelf -> exhaust body peak -> smooth lowpass -> gain
      this.engBus = ctx.createGain();
      this.engBus.gain.value = 0.55;

      this.shaper = ctx.createWaveShaper();
      this.shaper.curve = makeSoftClipCurve(1.65);
      this.shaper.oversample = '2x';

      this.bodyShelf = ctx.createBiquadFilter();
      this.bodyShelf.type = 'lowshelf';
      this.bodyShelf.frequency.value = 130;
      this.bodyShelf.gain.value = 5.5;

      this.exhaustPeak = ctx.createBiquadFilter();
      this.exhaustPeak.type = 'peaking';
      this.exhaustPeak.frequency.value = 320;
      this.exhaustPeak.Q.value = 1.25;
      this.exhaustPeak.gain.value = 3.5;

      this.engLP = ctx.createBiquadFilter();
      this.engLP.type = 'lowpass';
      this.engLP.frequency.value = 520;
      this.engLP.Q.value = 0.72; // gentle acoustic rolloff — NO whistling synth peak!

      this.engGain = ctx.createGain();
      this.engGain.gain.value = 0.22;

      this.engBus.connect(this.shaper);
      this.shaper.connect(this.bodyShelf);
      this.bodyShelf.connect(this.exhaustPeak);
      this.exhaustPeak.connect(this.engLP);
      this.engLP.connect(this.engGain);
      this.engGain.connect(master);

      // 3-layer combustion oscillators: primary firing order + secondary harmonic + warm sine sub-bass
      this.osc1 = ctx.createOscillator();
      this.osc2 = ctx.createOscillator();
      this.oscSub = ctx.createOscillator();
      this.osc1.setPeriodicWave(this.waves.jdm);
      this.osc2.setPeriodicWave(this.waves.jdm);
      this.oscSub.type = 'sine';

      this.gOsc1 = ctx.createGain();   this.gOsc1.gain.value = 0.52;
      this.gOsc2 = ctx.createGain();   this.gOsc2.gain.value = 0.30;
      this.gOscSub = ctx.createGain(); this.gOscSub.gain.value = 0.42;

      this.osc1.connect(this.gOsc1);     this.gOsc1.connect(this.engBus);
      this.osc2.connect(this.gOsc2);     this.gOsc2.connect(this.engBus);
      this.oscSub.connect(this.gOscSub); this.gOscSub.connect(this.engBus);
      this.osc1.start(); this.osc2.start(); this.oscSub.start();

      // Pink-ish noise buffer (much warmer & more natural than raw white noise!)
      const len = ctx.sampleRate * 2;
      const noiseBuf = this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        d[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.14) * 1.6));
      }

      // Intake & exhaust air-roar layer (gives real mechanical texture under throttle!)
      const roarSrc = ctx.createBufferSource();
      roarSrc.buffer = noiseBuf; roarSrc.loop = true;
      this.roarFilter = ctx.createBiquadFilter();
      this.roarFilter.type = 'bandpass';
      this.roarFilter.frequency.value = 420;
      this.roarFilter.Q.value = 1.1;
      this.roarGain = ctx.createGain();
      this.roarGain.gain.value = 0.04;
      roarSrc.connect(this.roarFilter);
      this.roarFilter.connect(this.roarGain);
      this.roarGain.connect(this.engLP);
      roarSrc.start();

      // Subtle filtered air-spool turbo whoosh (replaces harsh piercing pure sine whine!)
      const turboSrc = ctx.createBufferSource();
      turboSrc.buffer = noiseBuf; turboSrc.loop = true;
      this.turboFilter = ctx.createBiquadFilter();
      this.turboFilter.type = 'bandpass';
      this.turboFilter.frequency.value = 1850;
      this.turboFilter.Q.value = 5.5;
      this.turboGain = ctx.createGain();
      this.turboGain.gain.value = 0;
      turboSrc.connect(this.turboFilter);
      this.turboFilter.connect(this.turboGain);
      this.turboGain.connect(master);
      turboSrc.start();

      // Tire screech (softly bandpassed so it sounds like rubber on asphalt, not a siren)
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf; screechSrc.loop = true;
      this.screechFilter = ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1320;
      this.screechFilter.Q.value = 4.8;
      this.screechGain = ctx.createGain(); this.screechGain.gain.value = 0;
      screechSrc.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(master);
      screechSrc.start();

      // Wind rush at speed
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf; windSrc.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 0.7;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(master);
      windSrc.start();

      // Mountain rain ambience (roof/windshield/visor patter — cutoff adapts dynamically to cabin vs open helmet!)
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuf; rainSrc.loop = true;
      this.rainFilter = ctx.createBiquadFilter();
      this.rainFilter.type = 'bandpass';
      this.rainFilter.frequency.value = 1650;
      this.rainFilter.Q.value = 0.48;
      this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
      rainSrc.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(master);
      rainSrc.start();

      // Continuous wet-asphalt tire spray hiss (speed * rainLevel dependent!)
      const spraySrc = ctx.createBufferSource();
      spraySrc.buffer = noiseBuf; spraySrc.loop = true;
      this.sprayFilter = ctx.createBiquadFilter();
      this.sprayFilter.type = 'bandpass';
      this.sprayFilter.frequency.value = 920;
      this.sprayFilter.Q.value = 0.65;
      this.sprayGain = ctx.createGain(); this.sprayGain.gain.value = 0;
      spraySrc.connect(this.sprayFilter);
      this.sprayFilter.connect(this.sprayGain);
      this.sprayGain.connect(master);
      spraySrc.start();

      // Blown-tire rhythmic rubber-flap & rim rumble synthesizer (wheel-rotation frequency AM!)
      const flapSrc = ctx.createBufferSource();
      flapSrc.buffer = noiseBuf; flapSrc.loop = true;
      this.flapFilter = ctx.createBiquadFilter();
      this.flapFilter.type = 'lowpass';
      this.flapFilter.frequency.value = 280;
      this.flapGain = ctx.createGain(); this.flapGain.gain.value = 0;
      flapSrc.connect(this.flapFilter);
      this.flapFilter.connect(this.flapGain);
      this.flapGain.connect(master);
      flapSrc.start();

      this.ready = true;
    } catch {
      this.ctx = null;
    }
  }

  _playExhaustPop(isBov = false) {
    if (!this.ready || !this.ctx || this.muted || this.ctx.state !== 'running' || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    if (t - this.lastPopTime < 0.22) return;
    this.lastPopTime = t;
    try {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      if (isBov) {
        // Subtle JDM turbo blow-off flutter (psshh-tu-tu)
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(2200, t);
        flt.frequency.exponentialRampToValueAtTime(900, t + 0.18);
        flt.Q.value = 3.2;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.11, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.018, t + 0.075);
        g.gain.linearRampToValueAtTime(0.07, t + 0.105);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      } else {
        // Warm low-mid exhaust shift crackle / burble
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(520, t);
        flt.frequency.exponentialRampToValueAtTime(140, t + 0.11);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.18, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      }
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start(t, Math.random() * 1.2, 0.22);
    } catch {}
  }

  playShutter() {
    if (!this.ready || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      for (const dt of [0, 0.12]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1760, t + dt);
        osc.frequency.exponentialRampToValueAtTime(880, t + dt + 0.055);
        g.gain.setValueAtTime(0.22, t + dt);
        g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.075);
        osc.connect(g); g.connect(this.master);
        osc.start(t + dt); osc.stop(t + dt + 0.08);
      }
    } catch {}
  }

  // Realistic per-vehicle sustained horn:
  // - jdm/suv: dual-tone Bosch disc horn (400 Hz + 500 Hz)
  // - superbike/scooter: crisp high-pitch motorcycle beep (495 Hz + 990 Hz)
  // - truck: Taiwan utility dual horn (360 Hz + 440 Hz)
  // - diesel (dump/bigtruck): deep thunderous dual-trumpet air horn (185 Hz + 233 Hz)
  setHorn(on, audioType = 'jdm') {
    if (on) this.start();
    if (!this.ready || !this.ctx || !this.master) return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      if (!this.hornGain) {
        const hg = this.hornGain = ctx.createGain();
        hg.gain.value = 0.0001;
        const flt = this.hornFlt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 950;
        flt.Q.value = 0.9;
        const sh = ctx.createWaveShaper();
        sh.curve = makeSoftClipCurve(2.2);
        const o1 = this.hornO1 = ctx.createOscillator();
        const o2 = this.hornO2 = ctx.createOscillator();
        o1.type = 'sawtooth';
        o2.type = 'sawtooth';
        o1.connect(sh);
        o2.connect(sh);
        sh.connect(flt);
        flt.connect(hg);
        hg.connect(this.master);
        o1.start();
        o2.start();
      }
      if (on && !this.muted) {
        let f1 = 400, f2 = 500, cut = 1150, lv = 0.24;
        if (audioType === 'superbike') { f1 = 490; f2 = 515; cut = 1450; lv = 0.21; }
        else if (audioType === 'scooter') { f1 = 525; f2 = 540; cut = 1650; lv = 0.19; }
        else if (audioType === 'truck') { f1 = 365; f2 = 440; cut = 1050; lv = 0.23; }
        else if (audioType === 'diesel') { f1 = 185; f2 = 233; cut = 680; lv = 0.34; }
        this.hornO1.frequency.setTargetAtTime(f1, t, 0.012);
        this.hornO2.frequency.setTargetAtTime(f2, t, 0.012);
        this.hornFlt.frequency.setTargetAtTime(cut, t, 0.015);
        this.hornGain.gain.setTargetAtTime(lv, t, 0.018);
      } else {
        this.hornGain.gain.setTargetAtTime(0.0001, t, 0.025);
      }
    } catch {}
  }

  playWiperSwish(wetness = 0.6) {
    if (!this.ready || !this.ctx || !this.noiseBuf || this.muted || this.ctx.state !== 'running') return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(520 + (1 - wetness) * 320, t);
      flt.frequency.exponentialRampToValueAtTime(280, t + 0.18);
      flt.Q.value = 1.6;
      const g = ctx.createGain();
      const peak = 0.032 + (1 - wetness) * 0.018;
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.20);
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start(t, Math.random() * 1.1, 0.22);
    } catch {}
  }

  playStartBeep(isGo = false) {
    if (!this.ready || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const freqs = isGo ? [1046.5, 1568.0] : [523.25];
      const dur = isGo ? 0.42 : 0.16;
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = isGo ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(isGo ? 0.24 : 0.22, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(g); g.connect(this.master);
        osc.start(t); osc.stop(t + dur + 0.02);
      }
    } catch {}
  }

  playFinishFanfare() {
    if (!this.ready || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const notes = [[523.25, 0.0, 0.18], [659.25, 0.11, 0.18], [783.99, 0.22, 0.22], [1046.5, 0.34, 0.62]];
      for (const [f, off, dur] of notes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + off);
        g.gain.setValueAtTime(0.001, t + off);
        g.gain.linearRampToValueAtTime(0.22, t + off + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + dur);
        osc.connect(g); g.connect(this.master);
        osc.start(t + off); osc.stop(t + off + dur + 0.02);
      }
    } catch {}
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  update(phys, rainLevel = 0, insideCabin = false) {
    if (!this.ready || !this.ctx || this.ctx.state !== 'running') return;
    if (!Number.isFinite(phys.rpm) || !Number.isFinite(phys.v)) return;
    const t = this.ctx.currentTime;
    const sp = phys.spec || { audioType: 'jdm', redline: 8400, hasTurbo: true };
    const at = sp.audioType || 'jdm';
    const rpmN = Math.min(1, Math.max(0, phys.rpm / (sp.redline || 8400)));
    const thr = Math.max(0, Math.min(1, phys.throttle || 0));

    // Swap combustion PeriodicWave smoothly when vehicle class changes
    if (at !== this.lastAudioType && this.waves && this.waves[at]) {
      this.lastAudioType = at;
      try {
        this.osc1.setPeriodicWave(this.waves[at]);
        this.osc2.setPeriodicWave(this.waves[at]);
      } catch {}
    }

    // Authentic 4-stroke cylinder firing frequencies & warm acoustic filter envelopes
    let baseHz, harmMul, subMul, lpCut, peakHz, roarHz, roarLv, subLv, volScale;
    if (at === 'superbike') {
      // 1000cc Inline-4: smooth silky midrange building into an authentic high-RPM howl (capped smooth below harshness!)
      baseHz = Math.max(42, (phys.rpm / 60) * 1.55);
      harmMul = 2.004; subMul = 0.5;
      lpCut = 420 + rpmN * 1650 + thr * 720;
      peakHz = 360 + rpmN * 680;
      roarHz = 520 + rpmN * 1200;
      roarLv = 0.04 + thr * 0.14 + rpmN * 0.08;
      subLv = 0.34;
      volScale = 0.92;
    } else if (at === 'scooter') {
      // 150cc Single-Cylinder CVT: mellow warm thump-purr (never high-pitched mosquito buzz!)
      baseHz = Math.max(24, (phys.rpm / 60) * 0.52);
      harmMul = 2.008; subMul = 0.5;
      lpCut = 260 + rpmN * 640 + thr * 360;
      peakHz = 190 + rpmN * 240;
      roarHz = 320 + rpmN * 420;
      roarLv = 0.03 + thr * 0.09;
      subLv = 0.44;
      volScale = 0.85;
    } else if (at === 'diesel') {
      // 6x4 Heavy Turbo-Diesel Truck: deep chest-thumping low-RPM rumble + mechanical clatter
      baseHz = Math.max(18, (phys.rpm / 60) * 0.95);
      harmMul = 1.502; subMul = 0.5;
      lpCut = 160 + rpmN * 440 + thr * 280;
      peakHz = 125 + rpmN * 140;
      roarHz = 260 + rpmN * 380;
      roarLv = 0.08 + thr * 0.18;
      subLv = 0.62;
      volScale = 1.05;
    } else if (at === 'suv') {
      // 4x4 SUV: warm, refined muted cabin V6/I4 rumble
      baseHz = Math.max(24, (phys.rpm / 60) * 1.15);
      harmMul = 1.50; subMul = 0.5;
      lpCut = 220 + rpmN * 780 + thr * 420;
      peakHz = 180 + rpmN * 280;
      roarHz = 340 + rpmN * 520;
      roarLv = 0.03 + thr * 0.10;
      subLv = 0.50;
      volScale = 0.88;
    } else if (at === 'truck') {
      // Taiwan Blue Mini-Truck: punchy utilitarian 4-cylinder work-truck growl
      baseHz = Math.max(26, (phys.rpm / 60) * 1.25);
      harmMul = 1.506; subMul = 0.5;
      lpCut = 250 + rpmN * 820 + thr * 450;
      peakHz = 220 + rpmN * 320;
      roarHz = 380 + rpmN * 580;
      roarLv = 0.04 + thr * 0.12;
      subLv = 0.46;
      volScale = 0.90;
    } else {
      // JDM Turbo Inline-6: rich deep sports exhaust note + crisp midrange induction!
      baseHz = Math.max(28, (phys.rpm / 60) * 1.48);
      harmMul = 1.502; subMul = 0.5;
      lpCut = 280 + rpmN * 1280 + thr * 680;
      peakHz = 240 + rpmN * 480;
      roarHz = 420 + rpmN * 880;
      roarLv = 0.04 + thr * 0.14 + rpmN * 0.06;
      subLv = 0.52;
      volScale = 0.98;
    }

    // Brief subtle torque dip during gear shift cuts (makes upshifts sound unmistakably real!)
    const shiftDip = phys.shiftCut > 0 ? 0.58 : 1.0;

    this.osc1.frequency.setTargetAtTime(baseHz, t, 0.025);
    this.osc2.frequency.setTargetAtTime(baseHz * harmMul, t, 0.025);
    this.oscSub.frequency.setTargetAtTime(baseHz * subMul, t, 0.025);
    this.gOscSub.gain.setTargetAtTime(subLv, t, 0.05);

    this.exhaustPeak.frequency.setTargetAtTime(peakHz, t, 0.04);
    this.engLP.frequency.setTargetAtTime(lpCut, t, 0.035);
    this.engGain.gain.setTargetAtTime((0.15 + thr * 0.21 + rpmN * 0.07) * volScale * shiftDip, t, 0.03);

    this.roarFilter.frequency.setTargetAtTime(roarHz, t, 0.04);
    this.roarGain.gain.setTargetAtTime(roarLv * shiftDip, t, 0.035);

    // Trigger authentic exhaust pop / BOV flutter on boost drop or upshift backfire!
    const posBoost = sp.hasTurbo ? Math.max(0, phys.boost) : 0;
    if (sp.id === 'jdm' && this.lastBoost > 0.55 && posBoost < 0.15 && thr < 0.25) {
      this._playExhaustPop(true);
    } else if (phys.backfire > 0.55 && this.lastBackfire <= 0.55) {
      this._playExhaustPop(false);
    }
    this.lastBoost = posBoost;
    this.lastBackfire = phys.backfire || 0;

    // Gentle filtered air-spool turbo whoosh (no piercing sine wave!)
    const turboHz = (at === 'diesel' ? 1150 : 1650) + posBoost * 1150;
    this.turboFilter.frequency.setTargetAtTime(turboHz, t, 0.05);
    this.turboGain.gain.setTargetAtTime(posBoost * (at === 'diesel' ? 0.09 : 0.075), t, 0.05);

    // Tire screech & guardrail scrape
    const screech = phys.driftActive ? Math.min(1, (Math.abs(phys.slip) - 0.08) * 2.8) * Math.min(1, phys.v / 14) : 0;
    this.screechFilter.frequency.setTargetAtTime(1180 + Math.abs(phys.slip) * 620, t, 0.04);
    this.screechGain.gain.setTargetAtTime(screech * 0.20 + phys.scrape * 0.22, t, 0.03);

    // Wind rush + cabin-adaptive mountain rain patter + wet-asphalt tire spray hiss!
    const spdK = Math.min(1, Math.abs(phys.v) / 60);
    const rainK = Math.max(0, Math.min(1, rainLevel));
    this.windFilter.frequency.setTargetAtTime(260 + spdK * 580, t, 0.05);
    this.windGain.gain.setTargetAtTime(spdK * spdK * (sp.isMoto ? 0.26 : 0.18), t, 0.05);
    if (this.rainGain && this.rainFilter) {
      // Enclosed cabins muffle high-frequency patter; open motorcycles/helmets have sharper raindrop impact!
      const rainHz = (sp.isMoto ? 2400 : 1280) + rainK * 650 + spdK * 380;
      this.rainFilter.frequency.setTargetAtTime(rainHz, t, 0.08);
      this.rainGain.gain.setTargetAtTime(rainK * (0.15 + spdK * 0.08 + rainK * 0.06), t, 0.08);
    }
    if (this.sprayGain && this.sprayFilter) {
      const wetSpd = Math.min(1, Math.abs(phys.v) / 36);
      const sprayLv = rainK * wetSpd * (0.28 + 0.72 * wetSpd) * (sp.isMoto ? 0.18 : 0.24);
      this.sprayFilter.frequency.setTargetAtTime(640 + wetSpd * 1450, t, 0.06);
      this.sprayGain.gain.setTargetAtTime(sprayLv, t, 0.06);
    }

    // Strada engine.js Cabin Acoustic Space Filter: warm glazed rolloff + compact stereo cabin reflections!
    if (this.cabinLP && this.cabinRefGain) {
      const enclosed = insideCabin && !sp.isMoto;
      const cabCut = enclosed ? (at === 'diesel' ? 1450 : 2150) : 14000;
      this.cabinLP.frequency.setTargetAtTime(cabCut, t, 0.07);
      this.cabinRefGain.gain.setTargetAtTime(enclosed ? 0.20 : 0.0, t, 0.07);
    }

    // Blown-tire rhythmic rubber-flap & rim rumble synced to wheel rotation!
    if (this.flapGain && this.flapFilter) {
      const nFlat = phys.tyreFlat ? phys.tyreFlat.reduce((a, b) => a + (b ? 1 : 0), 0) : 0;
      if (nFlat > 0 && Math.abs(phys.v) > 2.5) {
        const pulse = 0.5 + 0.5 * Math.sin((phys.wheelSpin || 0) * 1.0);
        const flapAmp = Math.min(0.28, nFlat * 0.14 * Math.min(1, Math.abs(phys.v) / 14)) * (0.32 + 0.68 * pulse * pulse);
        this.flapFilter.frequency.setTargetAtTime(190 + Math.min(260, Math.abs(phys.v) * 8), t, 0.03);
        this.flapGain.gain.setTargetAtTime(flapAmp, t, 0.015);
      } else {
        this.flapGain.gain.setTargetAtTime(0, t, 0.05);
      }
    }
  }
}
