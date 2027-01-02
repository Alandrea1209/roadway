// 120 Hz Fixed-Timestep JDM Touge FR Sports Car Physics
// Features: real downhill/uphill gravity on 1:1 Beiyi grades, 6-speed gearbox, turbo boost,
// controllable touge drift oversteer, guardrail scrape collision, and particle emitters.

const WALL_INNER  = 4.78; // inner face of steel guardrail (4.90m) & concrete toe-wall (4.92m) with clean safety margin

const DEFAULT_SPEC = {
  id: 'jdm', isMoto: false, isCvt: false, hasTurbo: true, driftAllow: true, audioType: 'jdm',
  halfW: 1.04, halfL: 2.40, wheelR: 0.33, wheelbase: 2.68,
  gearRatios: [3.15, 2.08, 1.48, 1.12, 0.90, 0.74],
  gearMaxV:   [13.5, 21.8, 30.8, 40.5, 49.5, 56.0],
  redline: 8400, idleRpm: 1050, maxSpeed: 52.0, accelBase: 4.25, brakeDecel: 12.2,
  maxLatA: 9.8, driftLatA: 14.0, baseLock: 0.32,
  maxLean: 0, maxRoll: 0.075, rollGain: 0.042,
};

export class JdmPhysics {
  constructor(world, spec = DEFAULT_SPEC) {
    this.world = world;
    this.spec = spec || DEFAULT_SPEC;
    this.rf = {};
    this.particles = [];
    this.reset(24);
  }

  setVehicle(spec) {
    this.spec = spec || DEFAULT_SPEC;
    this.gear = 1;
    this.rpm = this.spec.idleRpm;
    this.slip = 0;
    this.roll = 0;
    this.pitch = 0;
    this.driftActive = false;
    this.driftScore = 0;
    this.v = Math.min(this.v, this.spec.maxSpeed);
    this.repair();
    this.clampToWalls();
    this._syncPose();
  }

  repair() {
    this.hitSlots = [[0, 0, 0, 0], [0, 0, 0, 0]];
    this.bodyWear = 0;
    this.glassCrack = 0;
    this.scrapeSide = 0;
    this.tyrePressure = [1, 1, 1, 1]; // [FL, FR, RL, RR]
    this.tyreLeak = [0, 0, 0, 0];
    this.tyreFlat = [false, false, false, false];
    this.damageCooldown = 0;
    this.lastImpactMsg = '';
    this.lastImpactTimer = 0;
  }

  // Strada damage-core + Low Sun casse inspired plastic impact solver:
  // Separates crush energy from sliding scrape, accumulates clamped panel creases, cracks windshield,
  // and simulates per-wheel tyre punctures / slow leaks / sidewall blowouts!
  registerImpact(localX, localY, localZ, closingSpeed, isScrape = false) {
    const sp = this.spec;
    if (this.damageCooldown > 0 && isScrape) return;
    const load = Math.max(0, Math.min(48, closingSpeed));
    if (load < 2.2 && !isScrape) return;

    const u = Math.max(0, Math.min(1, (load - 2.0) / 18.0));
    const sev = u * u * (3 - 2 * u);
    const px = Math.max(-sp.halfW, Math.min(sp.halfW, localX));
    const py = Math.max(0.28, Math.min(1.15, localY));
    const pz = Math.max(-sp.halfL, Math.min(sp.halfL, localZ));

    // Accumulate into closest existing crease slot or the weaker slot using asymptotic yieldToStop
    let best = 0;
    let d0 = this.hitSlots[0][3] > 0.01 ? Math.hypot(px - this.hitSlots[0][0], pz - this.hitSlots[0][2]) : 99;
    let d1 = this.hitSlots[1][3] > 0.01 ? Math.hypot(px - this.hitSlots[1][0], pz - this.hitSlots[1][2]) : 99;
    if (d0 < 0.85) best = 0;
    else if (d1 < 0.85) best = 1;
    else best = this.hitSlots[0][3] <= this.hitSlots[1][3] ? 0 : 1;

    const slot = this.hitSlots[best];
    const delta = sev * (isScrape ? 0.32 : 0.72);
    const room = Math.max(0, 1.0 - slot[3]);
    const nextSev = slot[3] + (delta <= 0.82 * room ? delta : room - (0.18 * room) ** 2 / (0.18 * room + delta - 0.82 * room));
    slot[0] = slot[3] > 0.05 ? (slot[0] * 0.6 + px * 0.4) : px;
    slot[1] = slot[3] > 0.05 ? (slot[1] * 0.6 + py * 0.4) : py;
    slot[2] = slot[3] > 0.05 ? (slot[2] * 0.6 + pz * 0.4) : pz;
    slot[3] = Math.min(1.0, nextSev);

    this.bodyWear = Math.min(1.0, this.bodyWear + sev * (isScrape ? 0.24 : 0.42));
    this.scrapeSide = Math.sign(px) || 1;
    this.damageCooldown = isScrape ? 0.24 : 0.14;

    // Hard frontal or corner hit cracks windshield glass (enclosed vehicles only!)
    if (!sp.isMoto && load > 7.2 && pz > -0.2) {
      const crackAdd = Math.min(0.65, (load - 7.0) * 0.052);
      this.glassCrack = Math.min(1.0, this.glassCrack + crackAdd);
    }

    // Wheel-arch strike can puncture or immediately rupture that corner's tyre!
    if (!sp.isMoto && Math.abs(px) > sp.halfW * 0.55) {
      const isFront = pz >= 0;
      const isRight = px >= 0;
      const wIdx = (isFront ? 0 : 2) + (isRight ? 1 : 0);
      const wLabels = ['左前輪', '右前輪', '左後輪', '右後輪'];
      if (load > 12.2 && !this.tyreFlat[wIdx]) {
        this.tyrePressure[wIdx] = 0;
        this.tyreLeak[wIdx] = 0;
        this.tyreFlat[wIdx] = true;
        this.lastImpactMsg = `⚠ ${wLabels[wIdx]}爆胎！按 R 修復`;
        this.lastImpactTimer = 4.2;
      } else if (load > 6.2 && !this.tyreFlat[wIdx] && this.tyreLeak[wIdx] < 0.04) {
        this.tyreLeak[wIdx] = Math.min(0.14, this.tyreLeak[wIdx] + 0.045 + sev * 0.05);
        this.lastImpactMsg = `⚠ ${wLabels[wIdx]}胎壓洩漏中！按 R 修復`;
        this.lastImpactTimer = 3.6;
      }
    }
  }

  reset(startS = 24, dir = this.dir || 1) {
    this.dir = dir < 0 ? -1 : 1; // +1 = 石牌→頭城 (下坡), -1 = 頭城→石牌 (反向/上坡)
    this.s = Math.max(10, Math.min(this.world.lengthM - 50, startS));
    this.d = this.dir * 2.05; // Taiwan right-hand traffic lane for both downhill (+2.05) and uphill (-2.05)!
    this.v = 0;    // speed (m/s)
    this.yawRel = 0;  // heading offset relative to driver travel direction (rad, + = right)
    this.slip = 0;    // rear drift slip angle (rad)
    this.steer = 0;   // front wheel steering angle (rad)
    this.wheelSpin = 0;
    this.gear = 1;
    this.rpm = this.spec ? this.spec.idleRpm : 1100;
    this.boost = -0.35; // bar
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;
    this.pitch = 0;   // dynamic nose dive / squat / superbike wheelie
    this.roll = 0;    // dynamic body roll (cars/trucks) or cornering lean (motorcycles!)
    this.leanDeg = 0; // live motorcycle lean angle in degrees for HUD
    this.accelG = 0;  // smoothed longitudinal G-force for camera surge & FOV punch
    this.shiftCut = 0; // momentary torque cut during gear shifts (0 on CVT, crisp on quickshifter, heavy on trucks)
    this.backfire = 0;
    this.prevThrottle = 0;
    this.scrape = 0;
    this.camShake = 0;
    this.driftDist = 0;
    this.driftScore = 0;
    this.lastDriftBank = 0;
    this.driftBannerTimer = 0;
    this.totalDriftScore = 0;
    this.driftActive = false;
    this.driftSign = 0;
    this.pendulumBoost = 0;
    this.exitSurge = 0;
    this.brakeTension = 0;
    this.runTime = 0;
    this.finished = false;
    this.topSpeed = 0;
    this.particles.length = 0;
    this.repair();
    this.clampToWalls();
    this._syncPose();
  }

  step(input, dt, rainLevel = 0) {
    const w = this.world;
    const sp = this.spec;
    const dir = this.dir || 1;
    const rf = w.sampleRoad(this.s, this.rf);
    this.damageCooldown = Math.max(0, (this.damageCooldown || 0) - dt);
    this.lastImpactTimer = Math.max(0, (this.lastImpactTimer || 0) - dt);
    const nFlat = this.tyreFlat ? this.tyreFlat.reduce((a, b) => a + (b ? 1 : 0), 0) : 0;
    const wetGrip = (1.0 - Math.max(0, Math.min(1, rainLevel)) * 0.13) * Math.max(0.62, 1.0 - nFlat * 0.14);

    if (this.v > 0.5 && !this.finished && !input.launchHold) this.runTime += dt;
    this.driftBannerTimer = Math.max(0, this.driftBannerTimer - dt);
    this.shiftCut = Math.max(0, this.shiftCut - dt);

    // ===== STARTING GRID LAUNCH HOLD (Red Lights Countdown: hold vehicle planted, allow revving RPM & boost!) =====
    if (input.launchHold && !this.finished) {
      const rawGas = typeof input.gas === 'number' ? Math.max(0, Math.min(1, input.gas)) : (input.gas ? 1 : 0);
      this.throttle += (rawGas - this.throttle) * Math.min(1, dt * 16);
      this.brake = 1.0;
      this.v = 0;
      this.steer *= Math.max(0, 1 - dt * 10);
      this.slip = 0;
      const revTarget = sp.idleRpm + this.throttle * (sp.redline - sp.idleRpm) * 0.78;
      this.rpm += (revTarget - this.rpm) * Math.min(1, dt * 11);
      if (sp.hasTurbo) {
        const tgtB = this.throttle > 0.25 ? (this.throttle * 0.85) : -0.35;
        this.boost += (tgtB - this.boost) * Math.min(1, dt * 5);
      } else {
        this.boost = 0;
      }
      if (!sp.isCvt && sp.audioType !== 'diesel' && this.prevThrottle > 0.55 && rawGas < 0.2 && this.rpm > sp.redline * 0.55) {
        this.backfire = 1.0;
      }
      this.prevThrottle = rawGas;
      this.backfire = Math.max(0, this.backfire - dt * 6.5);
      this.pitch += (-this.throttle * 0.018 - this.pitch) * Math.min(1, dt * 10);
      this.roll *= Math.max(0, 1 - dt * 10);
      this.accelG = 0;
      this._syncPose();
      this._stepParticles(dt);
      return;
    }

    // ===== POST-FINISH CELEBRATORY COAST-DOWN (Smoothly glides past checkered gantry to a clean stop, zero sparks!) =====
    if (this.finished) {
      this.throttle = 0;
      this.brake = this.v > 0.6 ? 0.55 : 1.0;
      this.handbrake = 0;
      this.driftActive = false;
      this.slip *= Math.max(0, 1 - dt * 10);
      this.steer *= Math.max(0, 1 - dt * 10);
      this.yawRel *= Math.max(0, 1 - dt * 6);
      this.v = Math.max(0, this.v - 11.5 * dt);
      this.s += dir * this.v * dt;
      // Gently align into right-hand lane while gliding past finish gantry
      this.d += (dir * 2.05 - this.d) * Math.min(1, dt * 2.5);
      this.s = Math.max(14, Math.min(w.lengthM - 14, this.s));
      this.rpm += (sp.idleRpm - this.rpm) * Math.min(1, dt * 5);
      this.boost += (-0.4 - this.boost) * Math.min(1, dt * 6);
      this.pitch *= Math.max(0, 1 - dt * 8);
      this.roll  *= Math.max(0, 1 - dt * 8);
      this.accelG *= Math.max(0, 1 - dt * 8);
      this.wheelSpin += (this.v / sp.wheelR) * dt;
      this.camShake = 0;
      this._syncPose();
      this._stepParticles(dt);
      return;
    }

    // Smooth driver inputs (supports analog gas/brake from 2D joystick or gamepad + optional Smart Auto-Gas!)
    const tgtBrk = typeof input.brake === 'number' ? Math.max(0, Math.min(1, input.brake)) : (input.brake ? 1 : 0);
    const tgtHb  = input.handbrake ? 1 : 0;
    let tgtGas = typeof input.gas === 'number' ? Math.max(0, Math.min(1, input.gas)) : (input.gas ? 1 : 0);
    if (tgtGas < 0.05 && input.autoGas && tgtBrk < 0.1) {
      // Smart Auto-Gas: adapts corner entry speed cleanly to each vehicle class (fast on superbike, steady on heavy truck!)
      const aheadS = Math.max(0, Math.min(w.lengthM - 1, this.s + dir * 26));
      const aheadK = Math.max(Math.abs(rf.k), Math.abs(w.sampleRoad(aheadS, {}).k));
      const classCap = Math.min(sp.maxSpeed * 0.72, sp.maxLatA > 10 ? 24.5 : (sp.halfL > 3.0 ? 15.5 : 22.0));
      const cornerFactor = (sp.halfL > 3.0 ? 0.31 : (sp.isMoto ? 0.42 : 0.40)) * wetGrip;
      const smartCap = Math.max(8.5, Math.min(classCap, cornerFactor / Math.sqrt(aheadK + 0.00025)));
      tgtGas = this.v < smartCap ? 0.78 : (this.v < smartCap + 2.5 ? 0.25 : 0.0);
    }
    const rawStr = Math.max(-1, Math.min(1, ((input.right ? 1 : 0) - (input.left ? 1 : 0)) + (input.steerAnalog || 0)));
    const sens = typeof input.steerSens === 'number' ? input.steerSens : 1.0;
    // Progressive center-precision steering curve: tiny thumb nudges = fine lane control, full push = full hairpin lock
    const absStr = Math.abs(rawStr);
    const shapedStr = Math.sign(rawStr) * (0.22 * absStr + 0.78 * Math.pow(absStr, 2.35));

    // Exhaust backfire pop on high-RPM throttle lift (sporty vehicles)
    if (!sp.isCvt && sp.audioType !== 'diesel' && this.prevThrottle > 0.6 && tgtGas < 0.2 && this.rpm > sp.redline * 0.62) {
      this.backfire = 1.0;
    }
    this.prevThrottle = tgtGas;
    this.backfire = Math.max(0, this.backfire - dt * 6.5);

    // Distinct throttle responsiveness: instant twist-grip on superbike, snappy CVT on scooter, weighty diesel spool on 6x4 trucks!
    const gasResp = sp.id === 'superbike' ? 24.0
      : sp.id === 'scooter' ? 18.0
      : sp.halfL > 3.0 ? 4.8
      : sp.id === 'truck' ? 9.5 : 13.5;
    this.throttle += (tgtGas - this.throttle) * Math.min(1, dt * gasResp);
    this.brake    += (tgtBrk - this.brake)    * Math.min(1, dt * (sp.halfL > 3.0 ? 8.5 : 16));
    this.handbrake = tgtHb;

    // Speed-sensitive lateral-G steering scaled to each vehicle's wheelbase, tire grip, and rain wetness
    const maxLatA = (this.handbrake > 0.5 && sp.driftAllow ? sp.driftLatA : sp.maxLatA) * (0.82 + 0.18 * sens) * wetGrip;
    const baseLock = sp.baseLock * (0.85 + 0.15 * sens);
    const gripLimitSteer = Math.atan((maxLatA * sp.wheelbase) / Math.max(36, this.v * this.v));
    const maxSteer = Math.min(baseLock, gripLimitSteer);
    const isReleasing = absStr < 0.04;
    const isCountering = shapedStr * this.steer < -0.005;
    const steerScale = sp.halfL > 3.0 ? 0.72 : (sp.isMoto ? 1.12 : 1.0);
    const steerRate = (isReleasing ? 16.0 : (isCountering ? 14.0 : 7.8 * (0.85 + 0.15 * sens))) * steerScale;
    this.steer += (shapedStr * maxSteer - this.steer) * Math.min(1, dt * steerRate);

    // Per-vehicle transmission: CVT (150cc Scooter) OR Multi-Speed Gearbox with distinct shift-cut durations
    const absV = Math.abs(this.v);
    const nGears = sp.gearRatios.length;
    let targetRpm;
    if (sp.isCvt) {
      this.gear = 1;
      const spdFrac = Math.min(1, absV / sp.maxSpeed);
      // Authentic scooter CVT: jumps promptly into 5800-7400 RPM torque band on launch, rises smoothly toward top speed!
      targetRpm = sp.idleRpm + this.throttle * 4600 * (0.72 + 0.28 * spdFrac) + spdFrac * 2900;
    } else {
      if (this.gear > nGears) this.gear = nGears;
      if (this.gear < nGears && absV > sp.gearMaxV[this.gear - 1] * 0.93) {
        this.gear++;
        // Quickshifter pop on superbike (0.045s), crisp 6MT on JDM (0.11s), heavy commercial shift on trucks (0.26s)
        this.shiftCut = sp.id === 'superbike' ? 0.045 : (sp.halfL > 3.0 ? 0.26 : (sp.id === 'truck' ? 0.18 : 0.11));
        if (sp.audioType !== 'diesel') this.backfire = Math.max(this.backfire, sp.id === 'superbike' ? 0.85 : 0.65);
      } else if (this.gear > 1 && absV < sp.gearMaxV[this.gear - 2] * 0.72) {
        this.gear--;
      }
      const gearTop = sp.gearMaxV[this.gear - 1];
      targetRpm = sp.idleRpm + (absV / gearTop) * (sp.redline - sp.idleRpm - 350) + (this.driftActive ? 450 : 0);
    }
    const rpmResp = sp.id === 'superbike' ? 18.0 : (sp.halfL > 3.0 ? 6.5 : 12.0);
    this.rpm += (Math.min(sp.redline, Math.max(sp.idleRpm * 0.9, targetRpm)) - this.rpm) * Math.min(1, dt * rpmResp);

    // Turbo boost spool (dramatic turbo kick on JDM, steady diesel boost on heavy trucks)
    if (sp.hasTurbo) {
      const spoolStart = sp.idleRpm + (sp.redline - sp.idleRpm) * (sp.id === 'jdm' ? 0.28 : 0.20);
      const spoolSpan  = Math.max(500, (sp.redline - sp.idleRpm) * (sp.id === 'jdm' ? 0.36 : 0.48));
      const maxBar = sp.audioType === 'diesel' ? 1.80 : 1.45;
      const tgtBoost = (this.throttle > 0.2 && this.shiftCut <= 0)
        ? (-0.2 + maxBar * this.throttle * Math.min(1, Math.max(0, this.rpm - spoolStart) / spoolSpan))
        : -0.45;
      const spoolRate = sp.id === 'jdm' ? 4.2 : (sp.audioType === 'diesel' ? 2.4 : 3.6);
      this.boost += (tgtBoost - this.boost) * Math.min(1, dt * (tgtBoost > this.boost ? spoolRate : 11.0));
    } else {
      this.boost = 0;
    }

    // ===== DISTINCT PER-VEHICLE ACCELERATION CURVES =====
    const rpmFrac = Math.min(1, Math.max(0, (this.rpm - sp.idleRpm) / Math.max(1000, sp.redline - sp.idleRpm)));
    const spdFrac = Math.min(1, absV / Math.max(10, sp.maxSpeed));
    let torqueCurve = 1.0;
    let boostMul = 1.0;

    if (sp.id === 'superbike') {
      // 1000cc Inline-4: smooth low end, EXPLOSIVE high-RPM powerband rush above 7,500 RPM!
      torqueCurve = rpmFrac < 0.45
        ? (0.76 + rpmFrac * 0.65)
        : (1.05 + Math.pow((rpmFrac - 0.45) / 0.55, 1.25) * 0.58);
    } else if (sp.id === 'scooter') {
      // 150cc CVT Scooter: very punchy 0-48 km/h urban launch, noticeably tapers off above 58 km/h!
      const launchPop = absV < 13.0 ? (1.42 - (absV / 13.0) * 0.36) : Math.max(0.24, 1.06 - (spdFrac - 0.36) * 1.48);
      torqueCurve = launchPop;
    } else if (sp.id === 'jdm') {
      // 90s JDM Turbo: noticeable lag at low RPM, violent turbo boost surge above +0.4 BAR!
      torqueCurve = 0.68 + 0.42 * Math.sin(rpmFrac * Math.PI * 0.92);
      boostMul = 1.0 + Math.max(0, this.boost) * 0.48;
    } else if (sp.id === 'suv') {
      // 4x4 SUV: broad low-mid torque, heavier aero drag at speed
      torqueCurve = 0.92 + 0.26 * Math.sin(Math.min(1, rpmFrac * 1.15) * Math.PI);
      boostMul = 1.0 + Math.max(0, this.boost) * 0.22;
    } else if (sp.id === 'truck') {
      // Taiwan Blue Mini-Truck: punchy short 1st/2nd utility gears, weak top end
      torqueCurve = (this.gear <= 2 ? 1.24 : 0.88) * Math.max(0.45, 1.05 - spdFrac * 0.58);
    } else {
      // 6x4 Heavy Gravel Dump & Logistics Box Truck: heavy diesel inertia, deep low-RPM pull that falls off past 2200 RPM
      torqueCurve = rpmFrac < 0.72 ? (0.86 + 0.28 * Math.sin((rpmFrac / 0.72) * Math.PI)) : 0.62;
      boostMul = 1.0 + Math.max(0, this.boost) * 0.16;
    }

    const gearRatio = sp.gearRatios[Math.min(nGears - 1, this.gear - 1)];
    const shiftMul = this.shiftCut > 0 ? 0.12 : 1.0;
    const driveAccel = this.throttle * shiftMul * (sp.accelBase * (gearRatio / 2.08) * torqueCurve * boostMul);
    const brakeDecel = (this.brake * sp.brakeDecel + this.handbrake * (sp.isMoto ? 7.5 : 6.5)) * wetGrip;
    const engineBrake = (1.0 - this.throttle) * (0.52 + 0.55 * (gearRatio / 2.08)) * Math.min(1, absV / 3.5);
    const aeroDragK = sp.halfL > 3.0 ? 0.00165 : (sp.id === 'suv' || sp.id === 'truck' ? 0.00105 : (sp.isMoto ? 0.00056 : 0.00072));
    const flatDrag = nFlat * 1.45 * Math.min(1, absV / 3.0);
    const aeroRollingDrag = aeroDragK * this.v * this.v + (sp.halfL > 3.0 ? 0.34 : 0.24) + flatDrag;
    // Heavy loaded gravel/box trucks feel real downhill momentum (+1) & uphill climb load (-1) on Beiyi's 9% slopes!
    const gravScale = sp.halfL > 3.0 ? 1.18 : 1.0;
    const gravAccel = -9.81 * (dir * rf.grade) * Math.cos(this.yawRel) * gravScale;

    const steerTurnRate = (this.v / sp.wheelbase) * Math.tan(this.steer);
    const lateralG = Math.abs(this.v * steerTurnRate) / 9.81;
    const turnScrub = Math.min(1.8, lateralG * lateralG * 0.28);

    // Independent 4-tire slow leak progression -> sidewall rupture under high cornering load!
    if (!sp.isMoto && this.tyreLeak) {
      const wLabels = ['左前輪', '右前輪', '左後輪', '右後輪'];
      for (let wi = 0; wi < 4; wi++) {
        if (this.tyreLeak[wi] > 0 && !this.tyreFlat[wi]) {
          const loadMul = 1.0 + lateralG * 1.6 + Math.min(1.5, absV * 0.04);
          this.tyrePressure[wi] = Math.max(0, this.tyrePressure[wi] - this.tyreLeak[wi] * loadMul * dt);
          if (this.tyrePressure[wi] <= 0.05 || (this.tyrePressure[wi] < 0.32 && lateralG > 0.72)) {
            this.tyrePressure[wi] = 0;
            this.tyreLeak[wi] = 0;
            this.tyreFlat[wi] = true;
            this.camShake = Math.min(0.45, this.camShake + 0.16);
            this.lastImpactMsg = `⚠ ${wLabels[wi]}胎壁撕裂爆胎！按 R 修復`;
            this.lastImpactTimer = 4.2;
          }
        }
      }
    }

    let accel = driveAccel + gravAccel - Math.sign(this.v) * (aeroRollingDrag + engineBrake + turnScrub);
    if (this.v > 0.2) {
      accel -= brakeDecel;
    } else if (this.brake > 0.3 && this.throttle < 0.1) {
      accel = -(sp.isMoto ? 2.2 : 3.8) * this.brake;
    } else if (this.v < -0.2 && this.throttle > 0.1) {
      accel += 10.0;
    } else if (Math.abs(this.v) <= 0.25 && this.throttle < 0.05 && this.brake > 0.1) {
      this.v = 0;
      accel = 0;
    }

    // Decay pendulum & exit-boost telemetry smoothly; build brake-entry compression tension
    this.pendulumBoost = Math.max(0, (this.pendulumBoost || 0) - dt * 2.4);
    this.exitSurge = Math.max(0, (this.exitSurge || 0) - dt * 1.65);
    const tgtBrakeTen = (this.brake > 0.25 && this.v > 8.0) ? Math.min(1.0, this.brake * Math.min(1.0, this.v / 22.0)) : 0.0;
    this.brakeTension += (tgtBrakeTen - (this.brakeTension || 0)) * Math.min(1, dt * (tgtBrakeTen > this.brakeTension ? 9.0 : 5.5));

    // Lighter drift scrub when on throttle so one-key touge drifts carry thrilling apex momentum!
    if (Math.abs(this.slip) > 0.12) {
      const scrubK = this.throttle > 0.35 ? 1.15 : 2.35;
      accel -= Math.abs(this.slip) * scrubK;
    }
    if (this.exitSurge > 0.05 && this.throttle > 0.35) {
      accel += this.exitSurge * 2.85 * this.throttle;
    }

    const prevV = this.v;
    this.v = Math.max(sp.isMoto ? -3.5 : -10, Math.min(sp.maxSpeed, this.v + accel * dt));
    const netAccelG = ((this.v - prevV) / dt) / 9.81;
    this.accelG += (Math.max(-1.6, Math.min(1.8, netAccelG)) - this.accelG) * Math.min(1, dt * 8.5);
    if (this.v * 3.6 > this.topSpeed) this.topSpeed = this.v * 3.6;

    // ===== v33.0: ONE-KEY TOUGE DRIFT ASSIST + PENDULUM CHAINING (一鍵甩尾 ＋ 鐘擺過彎) =====
    const wasDrifting = this.driftActive;
    const oneKeyDrift = this.handbrake > 0.45 && this.v > 7.5;
    const wantDrift = sp.driftAllow && this.v > 7.5 && (
      (oneKeyDrift && (Math.abs(this.steer) > 0.04 || Math.abs(this.slip) > 0.12)) ||
      (this.brake > 0.42 && this.v > 15.5 && lateralG > 0.95 && Math.abs(this.steer) > 0.08)
    );

    // Detect Pendulum Transition (鐘擺過彎): snapping steering across center mid-drift whips tail cleanly to opposite angle!
    const steerSign = Math.abs(this.steer) > 0.05 ? Math.sign(this.steer) : 0;
    if (sp.driftAllow && Math.abs(this.slip) > 0.17 && steerSign !== 0 && this.driftSign !== 0 && steerSign !== this.driftSign && this.v > 9.0) {
      this.pendulumBoost = 1.0;
      this.backfire = 1.0;
      this.driftSign = steerSign;
      this.driftScore += 350;
      this.camShake = Math.min(0.24, this.camShake + 0.06);
    }

    let tgtSlip = 0;
    if (wantDrift) {
      const activeSign = steerSign !== 0 ? steerSign : (this.driftSign || Math.sign(this.slip) || 1);
      if (Math.abs(this.slip) > 0.12) this.driftSign = Math.sign(this.slip);
      else this.driftSign = activeSign;
      // Sweet-spot gyro-stabilized drift angle (0.24..0.56 rad = 14°..32°): throttle deepens angle, gyro prevents spin-out!
      const steerMag = Math.min(1.0, Math.abs(this.steer) / 0.24);
      const baseAngle = 0.23 + this.handbrake * 0.22 + this.throttle * 0.09 + Math.max(0, lateralG - 0.85) * 0.12 + this.pendulumBoost * 0.09;
      tgtSlip = activeSign * Math.min(0.56, baseAngle * (0.58 + 0.42 * steerMag));
    }
    const slipRate = this.pendulumBoost > 0.25 ? 14.5 : (wantDrift ? 8.2 : 10.5);
    this.slip += (tgtSlip - this.slip) * Math.min(1, dt * slipRate);
    this.driftActive = Math.abs(this.slip) > 0.11 && this.v > 7.5;
    if (this.driftActive) this.driftSign = Math.sign(this.slip);
    else if (Math.abs(this.slip) < 0.04) this.driftSign = 0;

    // Corner-Exit Turbo Surge: releasing drift cleanly on throttle snaps traction forward & triggers elastic camera FOV punch!
    if (wasDrifting && !this.driftActive && this.throttle > 0.35 && this.v > 10.0) {
      this.exitSurge = 1.0;
    }

    const forwardV = this.v * Math.cos(this.yawRel);
    const roadTurnRate = forwardV * (dir * rf.k);
    const bankTurn = -(dir * rf.bank) * 0.10 * Math.min(1, absV / 14);
    // Blown tire pulls vehicle subtly toward the damaged side & vibrates chassis!
    let flatPull = 0;
    if (nFlat > 0 && !sp.isMoto) {
      const pullL = (this.tyreFlat[0] ? 1.0 : 0) + (this.tyreFlat[2] ? 0.5 : 0);
      const pullR = (this.tyreFlat[1] ? 1.0 : 0) + (this.tyreFlat[3] ? 0.5 : 0);
      flatPull = (pullR - pullL) * 0.14 * Math.min(1, absV / 10);
      if (absV > 4.0) this.camShake = Math.max(this.camShake, Math.min(0.11, 0.035 * nFlat * Math.min(1, absV / 16)));
    }
    const alignAssist = isReleasing
      ? -this.yawRel * Math.min(4.8, 2.4 + absV * 0.09)
      : (this.steer * this.yawRel < 0
          ? -this.yawRel * 1.45
          : (Math.abs(this.yawRel) > 0.22 && !this.driftActive ? -this.yawRel * 0.72 : 0));
    const yawRate = steerTurnRate + this.slip * (0.78 + this.pendulumBoost * 0.35) + bankTurn + flatPull + alignAssist - roadTurnRate;
    this.yawRel += yawRate * dt;
    this.yawRel = Math.max(-0.92, Math.min(0.92, this.yawRel));

    const travelHeading = this.yawRel - this.slip * 0.44;
    const ds = dir * this.v * Math.cos(travelHeading) * dt;
    const dd = dir * this.v * Math.sin(travelHeading) * dt;
    this.s += ds;
    this.d += dd;

    // Exact Oriented-Bounding-Box (OBB) + road-curvature sagitta guardrail/wall collision:
    // Zero wall clipping AND zero magnetic wall-glue in BOTH downhill (+1) and uphill (-1) directions!
    this.scrape = Math.max(0, this.scrape - dt * 5);
    const sideNow = this.d >= 0 ? 1 : -1;
    const maxD = this.maxLateralD(this.yawRel, rf.k, sideNow);
    if (Math.abs(this.d) > maxD) {
      const side = Math.sign(this.d);       // world road-frame wall side (+1 or -1)
      const driverSide = side * dir;        // driver-frame wall side (+1 = driver right, -1 = driver left)
      const impactYaw = this.yawRel * driverSide;
      const steeringAway = this.steer * driverSide < -0.02;
      if (impactYaw > 0.01) {
        const closingV = absV * Math.sin(Math.min(1.2, impactYaw));
        // Nose hitting wall: deflect smoothly away from wall so car unsticks cleanly
        this.yawRel = -driverSide * Math.min(0.08, Math.max(0.03, impactYaw * 0.25));
        this.v *= Math.max(0.60, 1.0 - Math.sin(impactYaw) * 0.28 - 0.08 * dt * 10);
        this.slip *= 0.25;
        const safeD = this.maxLateralD(this.yawRel, rf.k, side);
        this.d = side * Math.max(0, safeD - 0.05);
        if (absV > 3.5) {
          this.scrape = 1.0;
          this.camShake = Math.min(0.4, this.camShake + 0.14);
          this._emitSparks(driverSide);
          this.registerImpact(driverSide * sp.halfW * 0.92, 0.56, sp.halfL * 0.68, closingV + absV * 0.16, closingV < 4.5);
        }
      } else {
        // Car is already pointing parallel or AWAY from the wall:
        // NEVER kill yawRel or speed when pulling away — simply push car inward so rear corner pivots cleanly off the rail!
        if (!steeringAway && Math.abs(this.yawRel) > 0.55) {
          this.yawRel *= 0.92;
        }
        this.slip *= 0.65;
        this.d = side * maxD;
        if (absV > 8.5) {
          this.scrape = Math.max(this.scrape, 0.65);
          this.registerImpact(driverSide * sp.halfW * 0.95, 0.54, -sp.halfL * 0.35, absV * 0.18, true);
        }
      }
    }

    // Exact Checkered Finish Line Crossing (Downhill Toucheng gantry at lengthM - 95m; Uphill Shipei gate at 68m!)
    if (dir === 1) {
      if (this.s < 8) { this.s = 8; this.v = Math.max(0, this.v); }
      if (this.s >= w.lengthM - 95) {
        this.finished = true;
      }
    } else {
      if (this.s > w.lengthM - 25) { this.s = w.lengthM - 25; this.v = Math.max(0, this.v); }
      if (this.s <= 68) {
        this.finished = true;
      }
    }

    // Drift scoring with transient pop-up banner
    if (this.driftActive) {
      this.driftDist += absV * dt;
      this.driftScore += absV * Math.abs(this.slip) * 85 * dt;
      this.driftBannerTimer = 1.8;
    } else if (this.driftScore > 80) {
      this.lastDriftBank = Math.round(this.driftScore);
      this.totalDriftScore += this.lastDriftBank;
      this.driftScore = 0;
      this.driftDist = 0;
      this.driftBannerTimer = 2.0;
    } else {
      this.driftScore = Math.max(0, this.driftScore - 240 * dt);
    }

    // Dynamic chassis pitch: superbike wheelie lift under hard acceleration, SUV soft squat/dive, JDM crisp squat!
    const pitchScale = sp.id === 'superbike' ? 0.0085
      : sp.id === 'scooter' ? 0.0050
      : sp.id === 'suv' || sp.id === 'truck' ? 0.0046
      : sp.halfL > 3.0 ? 0.0036 : 0.0030;
    const maxPitch = sp.id === 'superbike' ? 0.14 : (sp.isMoto ? 0.085 : 0.068);
    const tgtPitch = Math.max(-maxPitch, Math.min(maxPitch, -accel * pitchScale));
    let tgtRoll;
    if (sp.isMoto) {
      // REAL MOTORCYCLE CORNERING LEAN: roll < 0 leans RIGHT (+rx) into right turns; roll > 0 leans LEFT (-rx)!
      const leanDir = Math.sign(steerTurnRate);
      const leanAngle = Math.min(sp.maxLean, Math.atan(lateralG * 1.18) * Math.min(1, absV / 4.5));
      tgtRoll = -leanDir * leanAngle;
    } else {
      // 4-wheelers & tall trucks roll outward slightly under cornering G-force!
      const rollDir = Math.sign(steerTurnRate);
      tgtRoll = rollDir * Math.min(sp.maxRoll, Math.min(1.8, lateralG) * sp.rollGain);
    }
    this.pitch += (tgtPitch - this.pitch) * Math.min(1, dt * 10);
    this.roll  += (tgtRoll  - this.roll)  * Math.min(1, dt * (sp.isMoto ? 7.8 : 9.0));
    this.leanDeg = sp.isMoto ? Math.round(Math.abs(this.roll) * 57.2958) : 0;
    this.wheelSpin += (this.v / sp.wheelR) * dt;
    this.camShake = Math.max(0, this.camShake - dt * 2.2);

    this._syncPose();

    if (this.driftActive && Math.random() < 0.72) {
      this._emitTireSmoke();
    }
    if (rainLevel > 0.08 && Math.abs(this.v) > 5.5 && Math.random() < Math.min(0.95, rainLevel * (0.28 + Math.abs(this.v) * 0.028))) {
      this._emitRainSpray(rainLevel);
    }
    this._stepParticles(dt);
  }

  maxLateralD(yaw = this.yawRel, k = this.rf.k || 0, side = 0) {
    const sp = this.spec;
    const hw = sp.halfW + (sp.isMoto ? Math.abs(Math.sin(this.roll)) * 0.42 : 0);
    const hl = sp.halfL;
    const reach = hw * Math.abs(Math.cos(yaw)) + hl * Math.abs(Math.sin(yaw));
    const sagitta = 0.5 * Math.abs(k) * hl * hl;
    let wallInner = WALL_INNER;
    if (this.world && typeof this.world.sampleRoadBounds === 'function') {
      const b = this.world.sampleRoadBounds(this.s);
      const edgeW = side > 0 ? b.rightW : (side < 0 ? b.leftW : Math.min(b.leftW, b.rightW));
      wallInner = Math.max(WALL_INNER, edgeW + 0.15);
    }
    return Math.max(0.85, wallInner - reach - sagitta);
  }

  clampToWalls() {
    const rf = this.world.sampleRoad(this.s, this.rf);
    const side = this.d >= 0 ? 1 : -1;
    const maxD = this.maxLateralD(this.yawRel, rf.k, side);
    if (Math.abs(this.d) > maxD) {
      this.d = Math.sign(this.d) * maxD;
    }
  }

  _syncPose() {
    const rf = this.world.sampleRoad(this.s, this.rf);
    const dir = this.dir || 1;
    // World position on road surface
    this.pos = [
      rf.x + rf.rx * this.d,
      rf.y + rf.ry * this.d,
      rf.z + rf.rz * this.d,
    ];
    // Driver-aligned road basis (flips both fwd and right when dir === -1 so handedness stays +1!)
    const rfx = rf.fx * dir, rfy = rf.fy * dir, rfz = rf.fz * dir;
    const rrx = rf.rx * dir, rry = rf.ry * dir, rrz = rf.rz * dir;
    // Build orthonormal car basis rotated by yawRel (+ chassis pitch & roll/lean)
    const cy = Math.cos(this.yawRel), sy = Math.sin(this.yawRel);
    const fx0 = rfx * cy + rrx * sy;
    const fy0 = rfy * cy + rry * sy;
    const fz0 = rfz * cy + rrz * sy;
    const rx0 = rrx * cy - rfx * sy;
    const ry0 = rry * cy - rfy * sy;
    const rz0 = rrz * cy - rfz * sy;
    const ux0 = rf.ux, uy0 = rf.uy, uz0 = rf.uz;

    // Apply body roll / motorcycle lean around forward, pitch around right
    const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
    const rx1 = rx0 * cr + ux0 * sr, ry1 = ry0 * cr + uy0 * sr, rz1 = rz0 * cr + uz0 * sr;
    const ux1 = ux0 * cr - rx0 * sr, uy1 = uy0 * cr - ry0 * sr, uz1 = uz0 * cr - rz0 * sr;

    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fx2 = fx0 * cp + ux1 * sp, fy2 = fy0 * cp + uy1 * sp, fz2 = fz0 * cp + uz1 * sp;
    const ux2 = ux1 * cp - fx0 * sp, uy2 = uy1 * cp - fy0 * sp, uz2 = uz1 * cp - fz0 * sp;

    this.right = [rx1, ry1, rz1];
    this.up    = [ux2, uy2, uz2];
    this.fwd   = [fx2, fy2, fz2];
    // Column-major 3x3 rotation matrix for WebGL shader (col0=right, col1=up, col2=fwd)
    this.rotMat3 = new Float32Array([
      rx1, ry1, rz1,
      ux2, uy2, uz2,
      fx2, fy2, fz2,
    ]);
  }

  _emitTireSmoke() {
    const sp = this.spec;
    const xs = sp.isMoto ? [0] : [-sp.halfW * 0.78, sp.halfW * 0.78];
    const rearZ = sp.halfL * 0.64;
    for (const sx of xs) {
      if (this.particles.length >= 260) this.particles.shift();
      this.particles.push({
        x: this.pos[0] - this.fwd[0] * rearZ + this.right[0] * sx,
        y: this.pos[1] + 0.16,
        z: this.pos[2] - this.fwd[2] * rearZ + this.right[2] * sx,
        vx: -this.fwd[0] * 1.6 + (Math.random() - 0.5) * 1.1,
        vy: 0.55 + Math.random() * 0.45,
        vz: -this.fwd[2] * 1.6 + (Math.random() - 0.5) * 1.1,
        size: 0.30 + Math.random() * 0.20,
        grow: 1.25,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        r: 0.66, g: 0.69, b: 0.74, a: 0.16,
      });
    }
  }

  _emitRainSpray(rainLevel) {
    const sp = this.spec;
    const spd = Math.abs(this.v);
    const spdK = Math.min(1.4, spd / 28);
    const xs = sp.isMoto ? [0] : [-sp.halfW * 0.84, sp.halfW * 0.84];
    const rearZ = sp.halfL * 0.68;
    for (const sx of xs) {
      if (this.particles.length >= 260) this.particles.shift();
      const sgn = Math.sign(sx) || (Math.random() < 0.5 ? -1 : 1);
      this.particles.push({
        x: this.pos[0] - this.fwd[0] * rearZ + this.right[0] * sx + (Math.random() - 0.5) * 0.18,
        y: this.pos[1] + 0.10 + Math.random() * 0.12,
        z: this.pos[2] - this.fwd[2] * rearZ + this.right[2] * sx + (Math.random() - 0.5) * 0.18,
        vx: -this.fwd[0] * (spd * 0.14 + 1.2) + this.right[0] * sgn * (0.55 + Math.random() * 0.95),
        vy: 0.32 + spdK * 0.65 + Math.random() * 0.42,
        vz: -this.fwd[2] * (spd * 0.14 + 1.2) + this.right[2] * sgn * (0.55 + Math.random() * 0.95),
        size: 0.22 + spdK * 0.24 + Math.random() * 0.16,
        grow: 0.95 + spdK * 0.55,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.24,
        r: 0.52, g: 0.58, b: 0.66, a: Math.min(0.14, (0.045 + rainLevel * 0.085) * (0.45 + spdK * 0.55)),
      });
    }
  }

  emitTrafficSpray(px, py, pz, fx, fy, fz, rx, ry, rz, halfW, halfL, speed, rainLevel) {
    if (rainLevel <= 0.08 || speed < 5) return;
    const spdK = Math.min(1.4, speed / 26);
    const rearZ = halfL * 0.78;
    const isHeavy = halfL > 3.0;
    const xs = halfW < 0.55 ? [0] : [-halfW * 0.78, halfW * 0.78];
    for (const sx of xs) {
      if (this.particles.length >= 260) this.particles.shift();
      this.particles.push({
        x: px - fx * rearZ + rx * sx + (Math.random() - 0.5) * 0.30,
        y: py + 0.14 + Math.random() * (isHeavy ? 0.40 : 0.20),
        z: pz - fz * rearZ + rz * sx + (Math.random() - 0.5) * 0.30,
        vx: -fx * (speed * 0.14 + 1.2) + rx * Math.sign(sx) * (0.5 + Math.random() * 1.0),
        vy: 0.42 + spdK * (isHeavy ? 1.3 : 0.75) + Math.random() * 0.45,
        vz: -fz * (speed * 0.14 + 1.2) + rz * Math.sign(sx) * (0.5 + Math.random() * 1.0),
        size: (isHeavy ? 0.52 : 0.28) + spdK * 0.28,
        grow: isHeavy ? 1.8 : 1.1,
        life: 0,
        maxLife: (isHeavy ? 0.62 : 0.38) + Math.random() * 0.26,
        r: 0.52, g: 0.58, b: 0.66, a: Math.min(0.18, (0.06 + rainLevel * 0.10) * (isHeavy ? 1.15 : 0.85)),
      });
    }
  }

  _emitSparks(side) {
    const hw = this.spec.halfW * 0.9;
    for (let i = 0; i < 4; i++) {
      if (this.particles.length >= 260) this.particles.shift();
      this.particles.push({
        x: this.pos[0] + this.right[0] * side * hw + this.fwd[0] * (Math.random() * 2 - 1),
        y: this.pos[1] + 0.55,
        z: this.pos[2] + this.right[2] * side * hw + this.fwd[2] * (Math.random() * 2 - 1),
        vx: -this.fwd[0] * (this.v * 0.45) - this.right[0] * side * (2 + Math.random() * 4),
        vy: 1.5 + Math.random() * 3.0,
        vz: -this.fwd[2] * (this.v * 0.45) - this.right[2] * side * (2 + Math.random() * 4),
        size: 0.14,
        grow: -0.1,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.2,
        r: 3.2, g: 1.4, b: 0.35, a: 0.95,
      });
    }
  }

  _stepParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.size = Math.max(0.05, p.size + p.grow * dt);
    }
  }
}
