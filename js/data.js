/* =====================================================================
   Apex Turbo — Stage 3 Data: 6 Real GLB Cars, 4 Environments, 3 Times,
   4 Game Modes, Daily Missions, XP/Ranks, Upgrades, Ghost & Save State
===================================================================== */
window.ApexData = (() => {
  'use strict';

  const STORAGE_KEY = 'apex_turbo_save_v3';

  const CAR_SPECS = [
    {
      id: 'g63',
      name: 'Mercedes-AMG G 63',
      shortName: 'G 63',
      category: 'جيب فاخر',
      bodyClass: 'suv',
      modelPath: './assets/models/g63.glb',
      modelYawOffset: Math.PI,
      targetLength: 4.82,
      halfWidth: 1.05,
      topSpeed: 280,
      zeroTo100: 4.4,
      gears: 8,
      nitroBonus: 35,
      price: 0,
      soundProfile: 'v8',
      gripBase: 0.85,
      sandGrip: 0.98,
      launchBoost: 1.06,
      driftFactor: 0.92,
      brakePower: 34,
      statSpeed: 64, statAccel: 66, statGrip: 85, statNitro: 72,
      defaultPaint: 5, defaultWing: 0, defaultRim: 1,
      desc: 'قوة SUV فاخرة وثبات استثنائي على الرمل والجليد'
    },
    {
      id: 'trackhawk',
      name: 'Jeep Grand Cherokee Trackhawk',
      shortName: 'Trackhawk',
      category: 'جيب رياضي',
      bodyClass: 'suv',
      modelPath: './assets/models/trackhawk.glb',
      modelYawOffset: Math.PI,
      targetLength: 4.84,
      halfWidth: 1.04,
      topSpeed: 289,
      zeroTo100: 3.7,
      gears: 8,
      nitroBonus: 37,
      price: 0,
      soundProfile: 'v8',
      gripBase: 0.87,
      sandGrip: 0.95,
      launchBoost: 1.22,
      driftFactor: 1.05,
      brakePower: 37,
      statSpeed: 68, statAccel: 78, statGrip: 82, statNitro: 76,
      defaultPaint: 1, defaultWing: 0, defaultRim: 1,
      desc: 'جيب رياضي بعزم انطلاق جبار وصوت V8 غليظ'
    },
    {
      id: 'gt3rs',
      name: 'Porsche 911 GT3 RS',
      shortName: 'GT3 RS',
      category: 'كوبيه حلبات',
      bodyClass: 'coupe',
      modelPath: './assets/models/gt3rs.glb',
      modelYawOffset: Math.PI,
      targetLength: 4.58,
      halfWidth: 1.00,
      topSpeed: 296,
      zeroTo100: 3.2,
      gears: 7,
      nitroBonus: 38,
      price: 0,
      soundProfile: 'v10',
      gripBase: 1.02,
      sandGrip: 0.82,
      launchBoost: 1.12,
      driftFactor: 1.12,
      brakePower: 46,
      statSpeed: 72, statAccel: 86, statGrip: 99, statNitro: 80,
      defaultPaint: 2, defaultWing: 0, defaultRim: 0,
      desc: 'أعلى ثبات وتحكم في الاستدارات الحادة وجناح GT ضخم'
    },
    {
      id: 'gtr',
      name: 'Nissan GT-R NISMO',
      shortName: 'GT-R NISMO',
      category: 'كوبيه JDM',
      bodyClass: 'coupe',
      modelPath: './assets/models/gtr.glb',
      modelYawOffset: Math.PI,
      targetLength: 4.68,
      halfWidth: 0.98,
      topSpeed: 322,
      zeroTo100: 2.7,
      gears: 6,
      nitroBonus: 42,
      price: 0,
      soundProfile: 'jdm',
      gripBase: 0.95,
      sandGrip: 0.86,
      launchBoost: 1.24,
      driftFactor: 1.28,
      brakePower: 43,
      statSpeed: 80, statAccel: 92, statGrip: 92, statNitro: 86,
      defaultPaint: 0, defaultWing: 0, defaultRim: 1,
      desc: 'دفع رباعي متوازن للدريفت وتصفير تيربو أسطوري'
    },
    {
      id: 'revuelto',
      name: 'Lamborghini Revuelto',
      shortName: 'Revuelto',
      category: 'هايبركار V12',
      bodyClass: 'hyper',
      modelPath: './assets/models/revuelto.glb',
      modelYawOffset: Math.PI,
      targetLength: 4.78,
      halfWidth: 1.06,
      topSpeed: 350,
      zeroTo100: 2.5,
      gears: 8,
      nitroBonus: 46,
      price: 0,
      soundProfile: 'v12',
      gripBase: 0.97,
      sandGrip: 0.78,
      launchBoost: 1.20,
      driftFactor: 1.18,
      brakePower: 47,
      statSpeed: 88, statAccel: 96, statGrip: 94, statNitro: 92,
      defaultPaint: 3, defaultWing: 0, defaultRim: 0,
      desc: 'انسيابية حادة ومصابيح Y وهوائية خارقة بـ 8 تروس'
    },
    {
      id: 'chiron',
      name: 'Bugatti Chiron Super Sport',
      shortName: 'Chiron SS',
      category: 'ميغاكار',
      bodyClass: 'hyper',
      modelPath: './assets/models/chiron.glb',
      modelYawOffset: 0,
      targetLength: 4.76,
      halfWidth: 1.06,
      topSpeed: 440,
      zeroTo100: 2.4,
      gears: 7,
      nitroBonus: 50,
      price: 5000,
      soundProfile: 'v12',
      gripBase: 0.96,
      sandGrip: 0.76,
      launchBoost: 1.26,
      driftFactor: 1.12,
      brakePower: 50,
      statSpeed: 100, statAccel: 99, statGrip: 93, statNitro: 100,
      defaultPaint: 0, defaultWing: 0, defaultRim: 2,
      desc: 'أسطورة السرعة القصوى 440 كم/س — تُفتح بـ 5000 كوينز'
    }
  ];

  const ENVIRONMENTS = [
    {
      id: 'desert',
      name: 'المضمار الصحراوي',
      en: 'Desert Canyon',
      gripMult: 0.96,
      offroadGrip: 0.74,
      roadColor: 0x26262a,
      groundColor: 0xb68152,
      curbA: 0xdc2626,
      curbB: 0xf1f5f9,
      rockColor: 0x8f432b,
      particle: 'dust',
      desc: 'كثبان رملية وصخور حمراء وغبار خلف الإطارات'
    },
    {
      id: 'mountain',
      name: 'المضمار الجبلي',
      en: 'Mountain Pass',
      gripMult: 0.98,
      offroadGrip: 0.72,
      roadColor: 0x22262e,
      groundColor: 0x3b483d,
      curbA: 0xf59e0b,
      curbB: 0xe2e8f0,
      rockColor: 0x475569,
      particle: 'smoke',
      desc: 'طريق متعرج بين جبال وجسور وأنفاق ومنعطفات حادة'
    },
    {
      id: 'rain',
      name: 'المضمار الممطر',
      en: 'Rainy Highway',
      gripMult: 0.80,
      offroadGrip: 0.62,
      roadColor: 0x141820,
      groundColor: 0x1f2b29,
      curbA: 0xe11d48,
      curbB: 0xcbd5e1,
      rockColor: 0x334155,
      particle: 'spray',
      desc: 'مطر 3D وأسفلت عاكس لامع وتماسك أقل بـ 20%'
    },
    {
      id: 'ice',
      name: 'المضمار الجليدي',
      en: 'Ice & Snow',
      gripMult: 0.56,
      offroadGrip: 0.44,
      roadColor: 0x6b8da8,
      groundColor: 0xdce8f2,
      curbA: 0x0ea5e9,
      curbB: 0xffffff,
      rockColor: 0x8ca6be,
      particle: 'snow',
      desc: 'جبال ثلجية وطريق جليدي زلق لدريفت طويل ومثير'
    }
  ];

  const TIMES_OF_DAY = [
    {
      id: 'morning', name: 'صباح مشمس',
      skyTop: 0x2563eb, skyHorizon: 0xbfe0ff, fog: 0xaad4f5,
      sunColor: 0xfff5dc, sunIntensity: 2.8, hemiSky: 0xcce8ff, hemiGround: 0x6e5e48, hemiInt: 1.05,
      headlights: 0.0, lampGlow: 0.0, exposure: 1.08, fogDensity: 0.0020
    },
    {
      id: 'sunset', name: 'غروب ذهبي',
      skyTop: 0x1e2248, skyHorizon: 0xf07c3c, fog: 0xc46746,
      sunColor: 0xffb36b, sunIntensity: 2.5, hemiSky: 0xffb07c, hemiGround: 0x3d2a28, hemiInt: 0.85,
      headlights: 0.45, lampGlow: 0.9, exposure: 1.02, fogDensity: 0.0024
    },
    {
      id: 'night', name: 'ليل نيون',
      skyTop: 0x040712, skyHorizon: 0x102242, fog: 0x0b152a,
      sunColor: 0x99ccff, sunIntensity: 0.65, hemiSky: 0x224477, hemiGround: 0x10141e, hemiInt: 0.55,
      headlights: 1.0, lampGlow: 1.8, exposure: 1.15, fogDensity: 0.0028
    }
  ];

  const GAME_MODES = [
    { id: 'classic',      name: 'السباق الكلاسيكي',  desc: 'سباق نظيف بدون عقبات حتى خط النهاية (~12.5 كم)' },
    { id: 'obstacles',    name: 'سباق العقبات',      desc: 'حواجز، مرور، أقماع متطايرة، منصات قفز، وأشرطة تسريع' },
    { id: 'random_turns', name: 'الاستدارات السريعة', desc: 'منعطفات عشوائية مفاجئة مع ملاح أسهم نابضة (يسار! يمين!)' },
    { id: 'drift',        name: 'تحدي الدريفت',      desc: 'جمّع أكبر نقاط دريفت متواصلة (x2, x3, x5) لمضاعفة الكوينز' },
  ];

  const CAR_PAINTS = [
    { id: 0, name: 'أزرق ياقوتي',   rgb: [0.06, 0.56, 0.88], hex: 0x0f8ee0, rough: 0.16, metal: 0.82, css: 'linear-gradient(135deg,#0ea5e9,#0f172a)' },
    { id: 1, name: 'أحمر كورسا',    rgb: [0.82, 0.08, 0.08], hex: 0xd11414, rough: 0.17, metal: 0.65, css: 'linear-gradient(135deg,#ef4444,#7f1d1d)' },
    { id: 2, name: 'تيتانيوم لؤلؤي', rgb: [0.82, 0.86, 0.90], hex: 0xd1dbe6, rough: 0.16, metal: 0.90, css: 'linear-gradient(135deg,#f1f5f9,#64748b)' },
    { id: 3, name: 'ذهبي برتقالي',  rgb: [0.94, 0.48, 0.05], hex: 0xf07a0d, rough: 0.15, metal: 0.78, css: 'linear-gradient(135deg,#fb923c,#9a3412)' },
    { id: 4, name: 'أخضر زمردي',    rgb: [0.05, 0.68, 0.42], hex: 0x0dad6b, rough: 0.16, metal: 0.78, css: 'linear-gradient(135deg,#10b981,#064e3b)' },
    { id: 5, name: 'أسود أوبسيديان', rgb: [0.10, 0.11, 0.14], hex: 0x1a1c24, rough: 0.14, metal: 0.85, css: 'linear-gradient(135deg,#334155,#020617)' },
  ];

  const RIM_COLORS = [
    { id: 0, name: 'فضي معدني', hex: 0xcbd5e1, css: 'linear-gradient(135deg,#f8fafc,#64748b)' },
    { id: 1, name: 'أسود مطفي',  hex: 0x1e2430, css: 'linear-gradient(135deg,#334155,#090d16)' },
    { id: 2, name: 'ذهبي برونز', hex: 0xd99b26, css: 'linear-gradient(135deg,#fde68a,#92400e)' },
  ];

  const WING_STYLES = [
    { id: 0, name: 'قياسي' },
    { id: 1, name: 'سبويلر خفيف' },
    { id: 2, name: 'جناح GT' },
  ];

  const NEON_COLORS = [
    { id: 0, name: 'بدون',     hex: 0x000000, css: '#1e293b' },
    { id: 1, name: 'سماوي',    hex: 0x22d3ee, css: '#22d3ee' },
    { id: 2, name: 'بنفسجي',   hex: 0xc084fc, css: '#c084fc' },
    { id: 3, name: 'أخضر نيون', hex: 0x34d399, css: '#34d399' },
    { id: 4, name: 'كهرماني',  hex: 0xf59e0b, css: '#f59e0b' },
    { id: 5, name: 'أبيض ثلجي', hex: 0xf8fafc, css: '#f8fafc' },
  ];

  const UPGRADE_DEFS = [
    { key: 'engine', name: 'المحرك',         desc: 'يزيد التسارع والسرعة القصوى', baseCost: 250, stepCost: 200, maxLevel: 5 },
    { key: 'turbo',  name: 'التيربو / النيترو', desc: 'يرفع دفع النيترو وسعة الخزان', baseCost: 250, stepCost: 200, maxLevel: 5 },
    { key: 'tires',  name: 'الإطارات',       desc: 'يرفع الثبات والتحكم في الدريفت', baseCost: 200, stepCost: 175, maxLevel: 5 },
    { key: 'brakes', name: 'الفرامل',        desc: 'يقوّي التوقف والتوازن السريع', baseCost: 180, stepCost: 150, maxLevel: 5 },
  ];

  const RANK_TITLES = [
    'متدرب مبتدئ', 'سائق شوارع', 'متحدي الأسفلت', 'محترف التيربو',
    'سيد المنعطفات', 'ملك الدريفت', 'بطل السرعة', 'أسطورة أبيكس', 'فارس النيون', 'إمبراطور Apex Turbo'
  ];

  function getRankFromXp(xp) {
    const level = Math.min(RANK_TITLES.length, Math.floor(Math.sqrt(xp / 180)) + 1);
    const curBase = Math.pow(level - 1, 2) * 180;
    const nextBase = Math.pow(level, 2) * 180;
    const progress = level >= RANK_TITLES.length ? 1 : Math.max(0, Math.min(1, (xp - curBase) / Math.max(1, nextBase - curBase)));
    return { level, title: RANK_TITLES[level - 1], progress, xp, nextXp: nextBase };
  }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function makeDailyMissions() {
    return [
      { id: 'dist',   title: 'اقطع مسافة 5 كم',         target: 5000, progress: 0, reward: 200, xp: 140, claimed: false },
      { id: 'coins',  title: 'اجمع 15 عملة ذهبية',      target: 15,   progress: 0, reward: 180, xp: 120, claimed: false },
      { id: 'drift',  title: 'نفّذ تجاوزاً أو دريفت (8)', target: 8,    progress: 0, reward: 250, xp: 180, claimed: false },
    ];
  }

  function getUpgradeCost(def, lvl) { return def.baseCost + lvl * def.stepCost; }

  function defaultCarState(spec) {
    return { paint: spec.defaultPaint, rim: spec.defaultRim, wing: spec.defaultWing, neon: 0, upgrades: { engine:0, turbo:0, tires:0, brakes:0 } };
  }

  function createDefaultSave() {
    const cars = {};
    CAR_SPECS.forEach(s => { cars[s.id] = defaultCarState(s); });
    return {
      coins: 1500,
      xp: 0,
      unlocked: ['g63', 'trackhawk', 'gt3rs', 'gtr', 'revuelto'],
      selectedCar: 'revuelto',
      env: 'desert',
      timeOfDay: 'sunset',
      mode: 'obstacles',
      hardcore: false,
      playerName: 'سائق Apex',
      aiDifficulty: 'medium',
      fillWithBots: true,
      gfxQuality: 'medium',
      showPerfHud: false,
      bestSpeedAll: 0,
      bestTimes: {},
      ghosts: {},
      dailyDate: todayKey(),
      missions: makeDailyMissions(),
      soundProfile: 'auto',
      musicGenre: 'phonk',
      sfxVolume: 0.78,
      musicVolume: 0.40,
      controlMode: 'buttons',
      vibration: true,
      cars,
    };
  }

  function loadSave() {
    const base = createDefaultSave();
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('apex_turbo_save_v2');
      if (!raw) return base;
      const p = JSON.parse(raw);
      if (typeof p.coins === 'number') base.coins = Math.max(0, Math.round(p.coins));
      if (typeof p.xp === 'number') base.xp = Math.max(0, Math.round(p.xp));
      if (Array.isArray(p.unlocked)) base.unlocked = p.unlocked;
      if (CAR_SPECS.some(c => c.id === p.selectedCar) && base.unlocked.includes(p.selectedCar)) base.selectedCar = p.selectedCar;
      if (ENVIRONMENTS.some(e => e.id === p.env)) base.env = p.env;
      if (TIMES_OF_DAY.some(t => t.id === p.timeOfDay)) base.timeOfDay = p.timeOfDay;
      if (GAME_MODES.some(m => m.id === p.mode)) base.mode = p.mode;
      if (typeof p.hardcore === 'boolean') base.hardcore = p.hardcore;
      if (typeof p.playerName === 'string' && p.playerName.trim()) base.playerName = p.playerName.trim().slice(0, 18);
      if (['easy', 'medium', 'hard'].includes(p.aiDifficulty)) base.aiDifficulty = p.aiDifficulty;
      if (typeof p.fillWithBots === 'boolean') base.fillWithBots = p.fillWithBots;
      if (['low', 'medium', 'high'].includes(p.gfxQuality)) base.gfxQuality = p.gfxQuality;
      if (typeof p.showPerfHud === 'boolean') base.showPerfHud = p.showPerfHud;
      if (typeof p.bestSpeedAll === 'number') base.bestSpeedAll = p.bestSpeedAll;
      if (p.bestTimes && typeof p.bestTimes === 'object') base.bestTimes = p.bestTimes;
      if (p.ghosts && typeof p.ghosts === 'object') base.ghosts = p.ghosts;
      if (p.dailyDate === todayKey() && Array.isArray(p.missions)) base.missions = p.missions;
      if (['auto','v8','v10','v12','jdm'].includes(p.soundProfile)) base.soundProfile = p.soundProfile;
      if (['off','phonk','eurobeat','synthwave','electronic','custom'].includes(p.musicGenre)) base.musicGenre = p.musicGenre;
      if (typeof p.sfxVolume === 'number') base.sfxVolume = p.sfxVolume;
      if (typeof p.musicVolume === 'number') base.musicVolume = p.musicVolume;
      if (['buttons','wheel','gyro'].includes(p.controlMode)) base.controlMode = p.controlMode;
      if (typeof p.vibration === 'boolean') base.vibration = p.vibration;
      if (p.cars && typeof p.cars === 'object') {
        CAR_SPECS.forEach(s => {
          const sv = p.cars[s.id];
          if (sv && typeof sv === 'object') {
            base.cars[s.id] = {
              paint: typeof sv.paint === 'number' ? sv.paint % CAR_PAINTS.length : s.defaultPaint,
              rim: typeof sv.rim === 'number' ? sv.rim % RIM_COLORS.length : s.defaultRim,
              wing: typeof sv.wing === 'number' ? sv.wing % WING_STYLES.length : s.defaultWing,
              neon: typeof sv.neon === 'number' ? sv.neon % NEON_COLORS.length : 0,
              upgrades: {
                engine: Math.min(5, Math.max(0, Number(sv.upgrades?.engine) || 0)),
                turbo:  Math.min(5, Math.max(0, Number(sv.upgrades?.turbo) || 0)),
                tires:  Math.min(5, Math.max(0, Number(sv.upgrades?.tires) || 0)),
                brakes: Math.min(5, Math.max(0, Number(sv.upgrades?.brakes) || 0)),
              }
            };
          }
        });
      }
    } catch (_) {}
    return base;
  }

  function persistSave(save) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch (_) {}
  }

  const getCarById = (id) => CAR_SPECS.find(c => c.id === id) || CAR_SPECS[0];
  const getEnvById = (id) => ENVIRONMENTS.find(e => e.id === id) || ENVIRONMENTS[0];
  const getTimeById = (id) => TIMES_OF_DAY.find(t => t.id === id) || TIMES_OF_DAY[1];
  const getModeById = (id) => GAME_MODES.find(m => m.id === id) || GAME_MODES[1];

  function computeEffectiveStats(spec, cfg) {
    const { engine: eng, turbo: trb, tires: tir, brakes: brk } = cfg.upgrades;
    return {
      topSpeed: Math.round(spec.topSpeed * (1 + eng * 0.025)),
      nitroBonus: Math.round(spec.nitroBonus + trb * 4),
      zeroTo100: Math.max(1.6, Number((spec.zeroTo100 * (1 - eng * 0.042)).toFixed(2))),
      accelMult: (1 + eng * 0.055) * (1 + trb * 0.015),
      grip: spec.gripBase + tir * 0.04,
      brakePower: spec.brakePower + brk * 4.5,
      nitroMax: 100 + trb * 12,
      nitroRegenMult: 1 + trb * 0.14,
      barSpeed: Math.min(100, spec.statSpeed + eng * 3),
      barAccel: Math.min(100, spec.statAccel + eng * 3.5),
      barGrip:  Math.min(100, spec.statGrip + tir * 4),
      barNitro: Math.min(100, spec.statNitro + trb * 4.5),
    };
  }

  function buildGearMaxTable(spec, topSpeed) {
    const rMap = {
      6: [0.22, 0.37, 0.54, 0.70, 0.86, 1.0],
      7: [0.19, 0.32, 0.46, 0.60, 0.74, 0.87, 1.0],
      8: [0.16, 0.27, 0.39, 0.52, 0.65, 0.78, 0.90, 1.0],
    };
    const r = rMap[spec.gears] || rMap[7];
    return [0, ...r.map((f, i) => i === r.length - 1 ? topSpeed + spec.nitroBonus + 18 : Math.round(topSpeed * f))];
  }

  return {
    CAR_SPECS, ENVIRONMENTS, TIMES_OF_DAY, GAME_MODES,
    CAR_PAINTS, RIM_COLORS, WING_STYLES, NEON_COLORS, UPGRADE_DEFS,
    getUpgradeCost, getRankFromXp, loadSave, persistSave,
    getCarById, getEnvById, getTimeById, getModeById,
    computeEffectiveStats, buildGearMaxTable,
  };
})();
