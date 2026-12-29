// Bespoke SVG First-Person Cockpits for all 7 Taiwan Beiyi Highway Vehicles:
// Distinct rearview/side mirrors, dashboards, center consoles, live working gauges,
// unique steering wheels / handlebars, and animated driver/rider hands gripping the controls!

function driverHandsSVG(gloveFill, cuffFill, accentFill, r = 56, thick = 11) {
  // Left (9 o'clock) & Right (3 o'clock) stylized gloved hands firmly gripping the steering wheel rim!
  const lx = 70 - r, rx = 70 + r;
  return `
    <!-- Left Gripping Hand (9 o'clock) -->
    <g class="fp-hand-l">
      <path d="M${lx - 26} 118 Q${lx - 14} 94 ${lx - 4} 76 L${lx + 8} 78 Q${lx - 2} 98 ${lx - 10} 122 Z" fill="${cuffFill}" stroke="#020617" stroke-width="1.5"/>
      <rect x="${lx - 9}" y="58" width="18" height="24" rx="7" fill="${gloveFill}" stroke="#020617" stroke-width="1.6"/>
      <path d="M${lx + 3} 62 Q${lx + 11} 65 ${lx + 9} 73" fill="none" stroke="${accentFill}" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="${lx - 5}" y1="65" x2="${lx + 4}" y2="65" stroke="rgba(255,255,255,0.22)" stroke-width="1.3"/>
      <line x1="${lx - 5}" y1="71" x2="${lx + 4}" y2="71" stroke="rgba(255,255,255,0.22)" stroke-width="1.3"/>
    </g>
    <!-- Right Gripping Hand (3 o'clock) -->
    <g class="fp-hand-r">
      <path d="M${rx + 26} 118 Q${rx + 14} 94 ${rx + 4} 76 L${rx - 8} 78 Q${rx + 2} 98 ${rx + 10} 122 Z" fill="${cuffFill}" stroke="#020617" stroke-width="1.5"/>
      <rect x="${rx - 9}" y="58" width="18" height="24" rx="7" fill="${gloveFill}" stroke="#020617" stroke-width="1.6"/>
      <path d="M${rx - 3} 62 Q${rx - 11} 65 ${rx - 9} 73" fill="none" stroke="${accentFill}" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="${rx - 4}" y1="65" x2="${rx + 5}" y2="65" stroke="rgba(255,255,255,0.22)" stroke-width="1.3"/>
      <line x1="${rx - 4}" y1="71" x2="${rx + 5}" y2="71" stroke="rgba(255,255,255,0.22)" stroke-width="1.3"/>
    </g>`;
}

function rearviewMirrorSVG(width = 128, visor = false) {
  return `
    ${visor ? '<div class="fp-sunvisor"></div>' : ''}
    <div class="fp-mirror-top" style="width:${width}px;">
      <div class="fp-mirror-stalk"></div>
      <div class="fp-mirror-glass">
        <div class="fp-mirror-sky"></div>
        <div class="fp-mirror-road"></div>
      </div>
    </div>`;
}

function carWheelAndDash(cfg) {
  const {
    pillarW = '5%', pillarSkew = 11, visor = false, sideMirrors = false,
    dashTopCol = '#0f172a', dashBotCol = '#060912', trimCol = 'rgba(148,163,184,0.22)',
    centerConsoleSVG = '', gaugeAccent = '#38bdf8', wheelSVG = '', wheelLeft = '36%', wheelBottom = '-34px',
  } = cfg;
  return `
    ${rearviewMirrorSVG(sideMirrors ? 106 : 126, visor)}
    ${sideMirrors ? `
      <div class="fp-truck-mirror-l"><div class="fp-tm-glass"></div></div>
      <div class="fp-truck-mirror-r"><div class="fp-tm-glass"></div></div>` : ''}
    <div class="fp-pillar-l" style="width:${pillarW};transform:skewX(-${pillarSkew}deg);"></div>
    <div class="fp-pillar-r" style="width:${pillarW};transform:skewX(${pillarSkew}deg);"></div>
    <div id="fp-wiper"></div>
    <div id="fp-wiper-2"></div>
    <div class="fp-car-dash" style="background:linear-gradient(180deg, ${dashTopCol} 0%, ${dashBotCol} 100%);border-top:2px solid ${trimCol};">
      <!-- Instrument Cluster Hood (Left Driver Side) -->
      <div class="fp-cluster-hood" style="left:${wheelLeft};">
        <svg viewBox="0 0 180 56" fill="none">
          <path d="M8 54 Q18 6 90 6 Q162 6 172 54 Z" fill="#070b14" stroke="${trimCol}" stroke-width="2.5"/>
          <rect x="26" y="20" width="128" height="7" rx="3.5" fill="rgba(255,255,255,0.12)"/>
          <rect id="fp-rpm-fill" x="26" y="20" width="24" height="7" rx="3.5" fill="${gaugeAccent}"/>
          <text id="fp-spd-txt" x="68" y="46" fill="#f8fafc" font-family="monospace" font-size="16" font-weight="900" text-anchor="middle">0</text>
          <text x="95" y="45" fill="rgba(148,163,184,0.75)" font-family="sans-serif" font-size="7.5" font-weight="800">KM/H</text>
          <rect x="122" y="31" width="24" height="17" rx="4" fill="${gaugeAccent}" opacity="0.22" stroke="${gaugeAccent}" stroke-width="1.2"/>
          <text id="fp-gear-txt" x="134" y="44" fill="#fde047" font-family="monospace" font-size="12" font-weight="900" text-anchor="middle">1</text>
        </svg>
      </div>
      <!-- Center Console / Infotainment / Auxiliary Gauges -->
      <div class="fp-console-mid">${centerConsoleSVG}</div>
    </div>
    <div id="fp-wheel-wrap" style="left:${wheelLeft};bottom:${wheelBottom};">${wheelSVG}</div>`;
}

function buildJdmCockpit() {
  const consoleSVG = `
    <svg viewBox="0 0 190 74" fill="none">
      <path d="M12 72 L24 10 L166 10 L178 72 Z" fill="#0b1120" stroke="rgba(148,163,184,0.28)" stroke-width="2"/>
      <!-- 3 Iconic JDM Auxiliary Pods (Boost / Oil / Water) -->
      <circle cx="56" cy="24" r="10" fill="#020617" stroke="#475569" stroke-width="2"/>
      <line x1="56" y1="24" x2="62" y2="19" stroke="#ef4444" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="95" cy="24" r="10" fill="#020617" stroke="#475569" stroke-width="2"/>
      <line x1="95" y1="24" x2="99" y2="17" stroke="#facc15" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="134" cy="24" r="10" fill="#020617" stroke="#475569" stroke-width="2"/>
      <line x1="134" y1="24" x2="128" y2="18" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>
      <!-- Retro JDM 2-DIN Stereo + Climate Control Dials -->
      <rect x="44" y="40" width="102" height="16" rx="3" fill="#0f172a" stroke="#334155" stroke-width="1.4"/>
      <rect x="50" y="44" width="58" height="8" rx="2" fill="rgba(56,189,248,0.26)"/>
      <circle cx="122" cy="48" r="3.5" fill="#64748b"/><circle cx="136" cy="48" r="3.5" fill="#64748b"/>
      <circle cx="64" cy="64" r="4" fill="#334155" stroke="#94a3b8" stroke-width="1"/>
      <circle cx="95" cy="64" r="4" fill="#334155" stroke="#94a3b8" stroke-width="1"/>
      <circle cx="126" cy="64" r="4" fill="#334155" stroke="#94a3b8" stroke-width="1"/>
    </svg>`;
  const wheelSVG = `
    <svg viewBox="0 0 140 140">
      <circle cx="70" cy="70" r="56" fill="none" stroke="#111827" stroke-width="13"/>
      <circle cx="70" cy="70" r="56" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="13.5" stroke-dasharray="1 350"/>
      <path d="M64 14 A56 56 0 0 1 76 14" fill="none" stroke="#facc15" stroke-width="13.5"/>
      <line x1="20" y1="70" x2="120" y2="70" stroke="#334155" stroke-width="10" stroke-linecap="round"/>
      <line x1="70" y1="70" x2="70" y2="120" stroke="#334155" stroke-width="10" stroke-linecap="round"/>
      <circle cx="70" cy="70" r="17" fill="#0f172a" stroke="#64748b" stroke-width="2.8"/>
      <circle cx="70" cy="70" r="5.5" fill="#ef4444"/>
      ${driverHandsSVG('#1e293b', '#0f172a', '#ef4444', 56)}
    </svg>`;
  return carWheelAndDash({
    pillarW: '5%', pillarSkew: 13, dashTopCol: 'rgba(15,23,42,0.92)', dashBotCol: '#050811',
    trimCol: 'rgba(239,68,68,0.35)', centerConsoleSVG: consoleSVG, gaugeAccent: '#38bdf8', wheelSVG,
  });
}

function buildSuvCockpit() {
  const consoleSVG = `
    <svg viewBox="0 0 210 74" fill="none">
      <rect x="16" y="12" width="118" height="60" rx="8" fill="#18202c" stroke="rgba(148,163,184,0.32)" stroke-width="2"/>
      <!-- 4x4 Nav & Inclinometer Screen -->
      <rect x="26" y="20" width="98" height="32" rx="5" fill="#06121e" stroke="#38bdf8" stroke-width="1.3"/>
      <line x1="34" y1="36" x2="116" y2="36" stroke="#22c55e" stroke-width="1.5" stroke-dasharray="4 3"/>
      <text x="75" y="31" fill="#86efac" font-family="monospace" font-size="8" font-weight="800" text-anchor="middle">4x4 AWD · PITCH/ROLL</text>
      <text x="75" y="46" fill="#38bdf8" font-family="monospace" font-size="7.5" text-anchor="middle">BEIYI TOUGE MAP</text>
      <!-- Passenger Off-road Grab Handle on right side! -->
      <path d="M148 34 L198 34" stroke="#475569" stroke-width="11" stroke-linecap="round"/>
      <path d="M148 34 L198 34" stroke="#94a3b8" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
    </svg>`;
  const wheelSVG = `
    <svg viewBox="0 0 140 140">
      <circle cx="70" cy="70" r="56" fill="none" stroke="#1c1917" stroke-width="14"/>
      <line x1="20" y1="64" x2="120" y2="64" stroke="#475569" stroke-width="11" stroke-linecap="round"/>
      <line x1="54" y1="74" x2="46" y2="118" stroke="#475569" stroke-width="9" stroke-linecap="round"/>
      <line x1="86" y1="74" x2="94" y2="118" stroke="#475569" stroke-width="9" stroke-linecap="round"/>
      <rect x="50" y="54" width="40" height="30" rx="10" fill="#1e293b" stroke="#94a3b8" stroke-width="2.5"/>
      <text x="70" y="73" fill="#e2e8f0" font-family="sans-serif" font-size="9" font-weight="900" text-anchor="middle">4x4</text>
      ${driverHandsSVG('#3f2e21', '#292524', '#d97706', 56)}
    </svg>`;
  return carWheelAndDash({
    pillarW: '5.5%', pillarSkew: 5, dashTopCol: 'rgba(28,34,44,0.94)', dashBotCol: '#0d1117',
    trimCol: 'rgba(148,163,184,0.34)', centerConsoleSVG: consoleSVG, gaugeAccent: '#22c55e', wheelSVG,
  });
}

function buildBlueTruckCockpit() {
  const consoleSVG = `
    <svg viewBox="0 0 190 74" fill="none">
      <!-- Classic Taiwan 發財車 Grey-Blue Utility Console -->
      <rect x="14" y="14" width="162" height="58" rx="6" fill="#2b3544" stroke="rgba(148,163,184,0.38)" stroke-width="2"/>
      <!-- Vintage Slotted AC Vents -->
      <rect x="24" y="22" width="42" height="18" rx="3" fill="#111827" stroke="#475569" stroke-width="1.2"/>
      <line x1="28" y1="27" x2="62" y2="27" stroke="#64748b" stroke-width="1.5"/>
      <line x1="28" y1="32" x2="62" y2="32" stroke="#64748b" stroke-width="1.5"/>
      <line x1="28" y1="36" x2="62" y2="36" stroke="#64748b" stroke-width="1.5"/>
      <!-- AM/FM Radio + Red Hazard Button -->
      <rect x="74" y="22" width="66" height="18" rx="3" fill="#0f172a" stroke="#475569" stroke-width="1.2"/>
      <text x="107" y="34" fill="#4ade80" font-family="monospace" font-size="8.5" font-weight="800" text-anchor="middle">FM 98.9</text>
      <rect x="148" y="24" width="18" height="14" rx="3" fill="#dc2626" stroke="#fecaca" stroke-width="1.2"/>
      <polygon points="157,26 162,35 152,35" fill="none" stroke="#fff" stroke-width="1.2"/>
      <!-- AC Slider + Storage Cubby -->
      <rect x="24" y="48" width="142" height="14" rx="3" fill="#1e293b" stroke="#475569" stroke-width="1"/>
      <line x1="36" y1="55" x2="96" y2="55" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>
      <circle cx="72" cy="55" r="4.5" fill="#f8fafc"/>
    </svg>`;
  const wheelSVG = `
    <svg viewBox="0 0 140 140">
      <!-- Classic Taiwan Commercial 2-Spoke Thin Wheel + Steering Spinner Knob! -->
      <circle cx="70" cy="70" r="58" fill="none" stroke="#334155" stroke-width="10"/>
      <circle cx="70" cy="70" r="58" fill="none" stroke="#0f172a" stroke-width="8"/>
      <line x1="16" y1="74" x2="124" y2="74" stroke="#475569" stroke-width="11" stroke-linecap="round"/>
      <rect x="48" y="61" width="44" height="22" rx="7" fill="#334155" stroke="#94a3b8" stroke-width="2"/>
      <!-- Iconic Taiwan Trucker Steering Spinner Knob (方向盤輔助球) -->
      <circle cx="110" cy="36" r="8" fill="#1e293b" stroke="#facc15" stroke-width="2.2"/>
      ${driverHandsSVG('#d6a882', '#1d4ed8', '#92400e', 58)}
    </svg>`;
  return carWheelAndDash({
    pillarW: '4.5%', pillarSkew: 3, dashTopCol: 'rgba(42,54,70,0.94)', dashBotCol: '#17202c',
    trimCol: 'rgba(148,163,184,0.40)', centerConsoleSVG: consoleSVG, gaugeAccent: '#facc15', wheelSVG,
  });
}

function buildHeavyTruckCockpit(isBoxTruck) {
  const accent = isBoxTruck ? '#38bdf8' : '#f59e0b';
  const trim = isBoxTruck ? 'rgba(56,189,248,0.34)' : 'rgba(245,158,11,0.38)';
  const dashTop = isBoxTruck ? 'rgba(30,41,59,0.95)' : 'rgba(28,36,30,0.95)';
  const consoleSVG = `
    <svg viewBox="0 0 210 74" fill="none">
      <rect x="10" y="10" width="190" height="62" rx="7" fill="#111827" stroke="${trim}" stroke-width="2"/>
      <!-- Dual Air-Brake Pressure Gauges (氣壓煞車錶) -->
      <circle cx="38" cy="32" r="14" fill="#020617" stroke="#64748b" stroke-width="2"/>
      <text x="38" y="30" fill="#94a3b8" font-family="monospace" font-size="6.5" text-anchor="middle">AIR 1</text>
      <line x1="38" y1="34" x2="47" y2="27" stroke="#22c55e" stroke-width="2" stroke-linecap="round"/>
      <circle cx="72" cy="32" r="14" fill="#020617" stroke="#64748b" stroke-width="2"/>
      <text x="72" y="30" fill="#94a3b8" font-family="monospace" font-size="6.5" text-anchor="middle">AIR 2</text>
      <line x1="72" y1="34" x2="81" y2="28" stroke="#22c55e" stroke-width="2" stroke-linecap="round"/>
      <!-- Commercial GPS / Rear-Cam Monitor OR Gravel Rocker Switches -->
      ${isBoxTruck
        ? `<rect x="96" y="18" width="94" height="44" rx="4" fill="#061423" stroke="#38bdf8" stroke-width="1.4"/>
           <text x="143" y="36" fill="#7dd3fc" font-family="monospace" font-size="8.5" font-weight="800" text-anchor="middle">6x4 物流車隊 GPS</text>
           <text x="143" y="51" fill="#fde047" font-family="monospace" font-size="7.5" text-anchor="middle">台9線 貨運任務中</text>`
        : `<rect x="96" y="18" width="94" height="22" rx="3" fill="#1c1917" stroke="#f59e0b" stroke-width="1.3"/>
           <text x="143" y="32" fill="#fbbf24" font-family="monospace" font-size="8" font-weight="900" text-anchor="middle">6x4 砂石舉斗鎖定</text>
           <rect x="98" y="46" width="18" height="14" rx="2" fill="#dc2626"/>
           <rect x="122" y="46" width="18" height="14" rx="2" fill="#f59e0b"/>
           <rect x="146" y="46" width="18" height="14" rx="2" fill="#334155"/>
           <rect x="170" y="46" width="18" height="14" rx="2" fill="#16a34a"/>`}
    </svg>`;
  const wheelSVG = `
    <svg viewBox="0 0 140 140">
      <!-- Heavy-Duty Large-Diameter 4-Spoke Commercial Truck Steering Wheel -->
      <circle cx="70" cy="70" r="60" fill="none" stroke="#0f172a" stroke-width="12"/>
      <circle cx="70" cy="70" r="60" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="12.5" stroke-dasharray="2 18"/>
      <line x1="16" y1="68" x2="124" y2="68" stroke="#334155" stroke-width="11" stroke-linecap="round"/>
      <line x1="52" y1="74" x2="42" y2="122" stroke="#334155" stroke-width="9" stroke-linecap="round"/>
      <line x1="88" y1="74" x2="98" y2="122" stroke="#334155" stroke-width="9" stroke-linecap="round"/>
      <circle cx="70" cy="70" r="20" fill="#1e293b" stroke="${accent}" stroke-width="2.5"/>
      <text x="70" y="74" fill="#f8fafc" font-family="sans-serif" font-size="9.5" font-weight="900" text-anchor="middle">6x4</text>
      ${driverHandsSVG(isBoxTruck ? '#1e293b' : '#44403c', '#0f172a', accent, 60)}
    </svg>`;
  return carWheelAndDash({
    pillarW: '4.8%', pillarSkew: 2, visor: true, sideMirrors: true,
    dashTopCol: dashTop, dashBotCol: '#070a10', trimCol: trim,
    centerConsoleSVG: consoleSVG, gaugeAccent: accent, wheelSVG, wheelBottom: '-36px',
  });
}

function buildSuperbikeCockpit() {
  return `
    <!-- Twin Aerodynamic Fairing Mirrors (Left & Right) -->
    <div class="fp-bike-mirror-l"><div class="fp-bm-glass"></div></div>
    <div class="fp-bike-mirror-r"><div class="fp-bm-glass"></div></div>
    <div id="fp-moto-wrap">
      <svg viewBox="0 0 500 185" fill="none">
        <!-- Smoked Racing Bubble Windscreen -->
        <path d="M126 168 Q250 4 374 168" fill="rgba(15,23,42,0.22)" stroke="rgba(226,232,240,0.48)" stroke-width="4.5"/>
        <path d="M148 160 Q250 24 352 160" fill="none" stroke="rgba(56,189,248,0.22)" stroke-width="2"/>
        <!-- Fork Caps & Carbon Triple Clamp -->
        <rect x="176" y="132" width="148" height="22" rx="7" fill="#1e293b" stroke="#475569" stroke-width="2"/>
        <circle cx="195" cy="143" r="9.5" fill="#eab308" stroke="#0f172a" stroke-width="3"/>
        <circle cx="305" cy="143" r="9.5" fill="#eab308" stroke="#0f172a" stroke-width="3"/>
        <!-- Brake Fluid Reservoir Cup (Right) -->
        <rect x="316" y="94" width="18" height="22" rx="4" fill="rgba(254,243,199,0.88)" stroke="#334155" stroke-width="2"/>
        <rect x="316" y="92" width="18" height="6" rx="2" fill="#0f172a"/>
        <!-- MotoGP Color TFT Digital Instrument Cluster -->
        <rect x="190" y="72" width="120" height="58" rx="9" fill="#050914" stroke="#64748b" stroke-width="2.6"/>
        <rect x="199" y="80" width="102" height="8" rx="4" fill="rgba(255,255,255,0.12)"/>
        <rect id="fp-rpm-fill" x="199" y="80" width="28" height="8" rx="4" fill="#ef4444"/>
        <text id="fp-spd-txt" x="232" y="114" fill="#ffffff" font-family="monospace" font-size="22" font-weight="900" text-anchor="middle">0</text>
        <text x="232" y="124" fill="#94a3b8" font-family="sans-serif" font-size="7" font-weight="800" text-anchor="middle">KM/H · 1000RR</text>
        <rect x="272" y="94" width="28" height="28" rx="5" fill="rgba(239,68,68,0.22)" stroke="#ef4444" stroke-width="1.5"/>
        <text id="fp-gear-txt" x="286" y="114" fill="#fde047" font-family="monospace" font-size="18" font-weight="900" text-anchor="middle">1</text>
        <!-- Clip-On Low Racing Handlebars + Levers + Kill Switch -->
        <path d="M98 142 L180 124 M402 142 L320 124" stroke="#334155" stroke-width="15" stroke-linecap="round"/>
        <path d="M108 118 L170 112 M392 118 L330 112" stroke="#cbd5e1" stroke-width="4.5" stroke-linecap="round"/>
        <rect x="322" y="116" width="14" height="16" rx="3" fill="#dc2626"/>
        <!-- Left & Right Armored Racing-Gloved Hands Gripping Clip-Ons! -->
        <g>
          <path d="M78 185 L112 142 L152 144 L124 185 Z" fill="#0f172a" stroke="#020617" stroke-width="1.8"/>
          <rect x="112" y="124" width="48" height="24" rx="10" transform="rotate(-11 136 136)" fill="#1e293b" stroke="#020617" stroke-width="2"/>
          <rect x="120" y="127" width="32" height="7" rx="3" transform="rotate(-11 136 136)" fill="#ef4444"/>
        </g>
        <g id="fp-throttle-hand">
          <path d="M422 185 L388 142 L348 144 L376 185 Z" fill="#0f172a" stroke="#020617" stroke-width="1.8"/>
          <rect x="340" y="124" width="48" height="24" rx="10" transform="rotate(11 364 136)" fill="#1e293b" stroke="#020617" stroke-width="2"/>
          <rect x="348" y="127" width="32" height="7" rx="3" transform="rotate(11 364 136)" fill="#ef4444"/>
        </g>
      </svg>
    </div>`;
}

function buildScooterCockpit() {
  return `
    <!-- Classic Taiwan Upright Stalk Mirrors -->
    <div class="fp-scoot-mirror-l"><div class="fp-bm-glass"></div></div>
    <div class="fp-scoot-mirror-r"><div class="fp-bm-glass"></div></div>
    <div id="fp-moto-wrap">
      <svg viewBox="0 0 500 185" fill="none">
        <!-- Painted Scooter Handlebar Cowl (龍頭殼) -->
        <path d="M148 176 Q172 100 250 96 Q328 100 352 176 Z" fill="#1e293b" stroke="#475569" stroke-width="3"/>
        <path d="M174 170 Q194 110 250 106 Q306 110 326 170 Z" fill="#0f172a" stroke="#334155" stroke-width="2"/>
        <!-- Taiwan 150cc Backlit Cyan LCD Meter -->
        <rect x="196" y="114" width="108" height="46" rx="11" fill="#082f49" stroke="#38bdf8" stroke-width="2.2"/>
        <rect x="206" y="121" width="88" height="6" rx="3" fill="rgba(255,255,255,0.16)"/>
        <rect id="fp-rpm-fill" x="206" y="121" width="22" height="6" rx="3" fill="#38bdf8"/>
        <text id="fp-spd-txt" x="234" y="149" fill="#e0f2fe" font-family="monospace" font-size="20" font-weight="900" text-anchor="middle">0</text>
        <text x="278" y="147" fill="#fde047" font-family="monospace" font-size="11" font-weight="900" text-anchor="middle" id="fp-gear-txt">CVT</text>
        <!-- Upright Scooter Grips + Brake Levers -->
        <path d="M104 136 L170 130 M396 136 L330 130" stroke="#1e293b" stroke-width="16" stroke-linecap="round"/>
        <path d="M114 118 L164 116 M386 118 L336 116" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
        <!-- Left & Right Rider Hands Gripping Scooter Handlebars -->
        <g>
          <path d="M84 185 L114 142 L156 144 L130 185 Z" fill="#1e293b" stroke="#020617" stroke-width="1.6"/>
          <rect x="114" y="122" width="46" height="23" rx="10" fill="#334155" stroke="#020617" stroke-width="2"/>
          <line x1="124" y1="128" x2="150" y2="128" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <g id="fp-throttle-hand">
          <path d="M416 185 L386 142 L344 144 L370 185 Z" fill="#1e293b" stroke="#020617" stroke-width="1.6"/>
          <rect x="340" y="122" width="46" height="23" rx="10" fill="#334155" stroke="#020617" stroke-width="2"/>
          <line x1="350" y1="128" x2="376" y2="128" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
      </svg>
    </div>`;
}

export function buildCockpitMarkup(vehicleId) {
  if (vehicleId === 'superbike') return buildSuperbikeCockpit();
  if (vehicleId === 'scooter')   return buildScooterCockpit();
  if (vehicleId === 'suv')       return buildSuvCockpit();
  if (vehicleId === 'truck')     return buildBlueTruckCockpit();
  if (vehicleId === 'dump')      return buildHeavyTruckCockpit(false);
  if (vehicleId === 'bigtruck')  return buildHeavyTruckCockpit(true);
  return buildJdmCockpit();
}
