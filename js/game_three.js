/* =====================================================================
   Apex Turbo — Stage 3 Three.js PBR Racing Engine
   Real GLB Cars, PBR Shadows & Reflections, SpotLight Headlights,
   Real Collisions (Car-to-Car, Barriers, Flying Cones), Suspension,
   4 Environments, 3 Times of Day, 4 Game Modes, Checkpoints,
   Slow-Mo Finish Gate + Fireworks, Ghost Car, Mini-Map, Radar, XP
===================================================================== */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { loadCarRig, importCustomGlbFile, createBotCloneFromRig, getLoadedRigList, evictUnusedRigs } from './car_loader.js';
import { getRoadPBR, getGroundPBR, getRockPBR } from './textures.js';
import { loadEnvForBiome } from './env_loader.js';

const Data = window.ApexData;
const AudioSys = window.ApexAudio;
const Net = window.ApexNet;

const FINISH_DIST = 12500; // 12.5 km (~2.5 - 3.2 min race)
const CHECKPOINT_STEP = 2000;
const ROAD_HALF_W = 8.8;
const LANES = [-6.6, -3.3, 0, 3.3, 6.6];
const SEG_COUNT = 56;
const SEG_LEN = 5.5;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

/* -------------------------------------------------------------------
   1. PWA SERVICE WORKER & INSTALL PROMPT
------------------------------------------------------------------- */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

let deferredInstallPrompt = null;
const elBtnInstall = document.getElementById('btn-install');
const elModalIos = document.getElementById('modal-ios');
const isStandalone = () => window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS() && !isStandalone()) elBtnInstall.classList.add('visible');
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstallPrompt = e; if (!isStandalone()) elBtnInstall.classList.add('visible'); });
window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; elBtnInstall.classList.remove('visible'); });
elBtnInstall.addEventListener('click', async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    try { const r = await deferredInstallPrompt.userChoice; if (r?.outcome === 'accepted') elBtnInstall.classList.remove('visible'); } catch (_) {}
    deferredInstallPrompt = null;
  } else if (isIOS()) {
    elModalIos.classList.add('open');
  }
});
document.getElementById('btn-close-ios').addEventListener('click', () => elModalIos.classList.remove('open'));
elModalIos.addEventListener('click', (e) => { if (e.target === elModalIos) elModalIos.classList.remove('open'); });

/* -------------------------------------------------------------------
   2. THREE.JS RENDERER, SCENE, LIGHTING & PBR ENVIRONMENT
------------------------------------------------------------------- */
const gameRoot = document.getElementById('game-root');
const glCanvas = document.getElementById('gl-canvas');
const fxCanvas = document.getElementById('fx-canvas');
const fxCtx = fxCanvas.getContext('2d');
const speedoCanvas = document.getElementById('speedo-canvas');
const speedoCtx = speedoCanvas.getContext('2d');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas.getContext('2d');

const isMobileOrIpad = /iPad|iPhone|iPod|Android|Mobile/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: !isMobileOrIpad, powerPreference: 'default' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileOrIpad ? 1.25 : 1.5));
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.15, 580);

// Physical Atmospheric Sky (Rayleigh/Mie) + Cached PMREM Environment Map (baked ONCE per time-of-day, NEVER inside loop!)
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envRTCache = new Map();

const sky = new Sky();
sky.scale.setScalar(650);
scene.add(sky);
const skySunVec = new THREE.Vector3();

function updatePhysicalSkyAndPMREM(todId) {
  const u = sky.material.uniforms;
  let elevation = 12, azimuth = 180;
  if (todId === 'morning') {
    u.turbidity.value = 1.6; u.rayleigh.value = 2.4; u.mieCoefficient.value = 0.0022; u.mieDirectionalG.value = 0.78;
    elevation = 42; azimuth = 152;
  } else if (todId === 'night') {
    u.turbidity.value = 2.0; u.rayleigh.value = 0.25; u.mieCoefficient.value = 0.002; u.mieDirectionalG.value = 0.90;
    elevation = -2.2; azimuth = 180;
  } else {
    u.turbidity.value = 7.2; u.rayleigh.value = 3.0; u.mieCoefficient.value = 0.0055; u.mieDirectionalG.value = 0.84;
    elevation = 4.6; azimuth = 178;
  }
  const phi = THREE.MathUtils.degToRad(90 - elevation);
  const theta = THREE.MathUtils.degToRad(azimuth);
  skySunVec.setFromSphericalCoords(1, phi, theta);
  u.sunPosition.value.copy(skySunVec);

  if (envRTCache.has(todId)) {
    scene.environment = envRTCache.get(todId).texture;
    return;
  }
  try {
    const envScene = new THREE.Scene();
    const skyClone = new Sky();
    skyClone.scale.setScalar(40);
    Object.keys(u).forEach(k => {
      if (skyClone.material.uniforms[k]) skyClone.material.uniforms[k].value = u[k].value.clone ? u[k].value.clone() : u[k].value;
    });
    envScene.add(skyClone);
    const bakedRT = pmrem.fromScene(envScene, 0.03);
    envRTCache.set(todId, bakedRT);
    scene.environment = bakedRT.texture;
    skyClone.geometry.dispose();
    skyClone.material.dispose();
  } catch (err) {
    console.warn('PMREM sky bake fallback:', err);
  }
}
updatePhysicalSkyAndPMREM('sunset');

const skyMesh = { position: new THREE.Vector3() };

const hemiLight = new THREE.HemisphereLight(0xffb07c, 0x3d2a28, 0.95);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffb36b, 2.4);
sunLight.position.set(24, 38, -28);
sunLight.castShadow = false;
sunLight.shadow.mapSize.set(512, 512);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 90;
const sh = 20;
sunLight.shadow.camera.left = -sh; sunLight.shadow.camera.right = sh;
sunLight.shadow.camera.top = sh; sunLight.shadow.camera.bottom = -sh;
scene.add(sunLight);
scene.add(sunLight.target);

/* -------------------------------------------------------------------
   3. PROCEDURAL TEXTURES (Asphalt, Checkered Finish, Signs)
------------------------------------------------------------------- */
function makeAsphaltTexture(envId) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  const bg = envId === 'ice' ? '#7ba2c2' : (envId === 'rain' ? '#141923' : '#252830');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 512);
  // Noise grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const a = envId === 'ice' ? 0.16 : 0.09;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Edge lines
  ctx.fillStyle = envId === 'ice' ? '#bae6fd' : '#f59e0b';
  ctx.fillRect(8, 0, 9, 512); ctx.fillRect(495, 0, 9, 512);
  // Dashed lane lines (5 lanes)
  ctx.fillStyle = 'rgba(248,250,252,0.82)';
  [104, 206, 306, 408].forEach(lx => {
    for (let y = 0; y < 512; y += 96) ctx.fillRect(lx - 3, y, 6, 48);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 22);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFinishBannerTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 192;
  const ctx = c.getContext('2d');
  // Checkered border
  const sz = 24;
  for (let y = 0; y < 192; y += sz) {
    for (let x = 0; x < 1024; x += sz) {
      if (y < sz || y >= 192 - sz || x < sz * 3 || x >= 1024 - sz * 3) {
        ctx.fillStyle = ((x / sz + y / sz) % 2 === 0) ? '#ffffff' : '#090d16';
        ctx.fillRect(x, y, sz, sz);
      }
    }
  }
  ctx.fillStyle = '#07111b';
  ctx.fillRect(sz * 3, sz, 1024 - sz * 6, 192 - sz * 2);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 62px system-ui, Segoe UI, sans-serif';
  ctx.fillStyle = '#22d3ee';
  ctx.fillText('APEX TURBO  •  FINISH', 512, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckpointTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(4, 24, 38, 0.92)'; ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 88);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillStyle = '#67e8f9';
  ctx.fillText('CHECKPOINT', 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* -------------------------------------------------------------------
   4. CURVED 3D ROAD RIBBON (1024px PBR), GROUND & REAL GLB ENV ASSETS
------------------------------------------------------------------- */
const initRoadPBR = getRoadPBR('desert');
const roadGeo = new THREE.PlaneGeometry(ROAD_HALF_W * 2, SEG_COUNT * SEG_LEN, 1, SEG_COUNT);
roadGeo.rotateX(-Math.PI / 2);
const roadMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  side: THREE.DoubleSide,
  map: initRoadPBR.map,
  bumpMap: initRoadPBR.bumpMap,
  bumpScale: initRoadPBR.bumpScale,
  roughnessMap: initRoadPBR.roughnessMap,
  roughness: initRoadPBR.roughness,
  metalness: initRoadPBR.metalness,
});
const roadMesh = new THREE.Mesh(roadGeo, roadMat);
roadMesh.receiveShadow = false;
scene.add(roadMesh);

const initGroundPBR = getGroundPBR('desert');
const groundGeo = new THREE.PlaneGeometry(580, 580);
groundGeo.rotateX(-Math.PI / 2);
const groundMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  map: initGroundPBR.map,
  bumpMap: initGroundPBR.bumpMap,
  bumpScale: initGroundPBR.bumpScale,
  roughnessMap: initGroundPBR.roughnessMap,
  roughness: initGroundPBR.roughness,
  metalness: 0.0,
});
const groundMesh = new THREE.Mesh(groundGeo, groundMat);
groundMesh.position.set(0, -0.08, -180);
groundMesh.receiveShadow = false;
scene.add(groundMesh);

// Sculpted smooth sandstone / granite / ice rock geometry (no sharp cartoon dodecahedrons!)
function createSculptedRockGeo(seed) {
  const g = new THREE.SphereGeometry(4.2, 16, 12);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const n = 0.78 + 0.22 * Math.sin(vx * 0.7 + seed) * Math.cos(vz * 0.65 - seed) + 0.12 * Math.sin(vy * 1.4 + seed);
    const flatY = vy > 0 ? vy * 0.78 : vy * 0.35;
    pos.setXYZ(i, vx * n * 1.25, flatY * n, vz * n * 1.15);
  }
  g.computeVertexNormals();
  return g;
}

const initRockPBR = getRockPBR('desert');
const rockMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  map: initRockPBR.map,
  bumpMap: initRockPBR.bumpMap,
  bumpScale: initRockPBR.bumpScale,
  roughness: initRockPBR.roughness,
  metalness: 0.02,
});
const rockGeos = [createSculptedRockGeo(1.1), createSculptedRockGeo(2.7), createSculptedRockGeo(4.3)];

// Instanced Low Highway W-Beam Steel Guardrail (ONLY 5 draw calls total instead of 384!!)
const _tmpObj = new THREE.Object3D();
const RAIL_SEG_COUNT = 32;
const RAIL_TOTAL = RAIL_SEG_COUNT * 2;
const railSteelMat = new THREE.MeshStandardMaterial({ color: 0xbec7d4, roughness: 0.36, metalness: 0.72 });
const railPostMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.62, metalness: 0.6 });
const reflectorAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
const reflectorWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
const wBeamTopGeo = new THREE.BoxGeometry(0.14, 0.14, SEG_LEN + 0.15);
const wBeamMidGeo = new THREE.BoxGeometry(0.09, 0.11, SEG_LEN + 0.15);
const postGeo = new THREE.BoxGeometry(0.12, 1.05, 0.16);
const reflGeo = new THREE.BoxGeometry(0.04, 0.08, 0.14);

const railBeamTopIM = new THREE.InstancedMesh(wBeamTopGeo, railSteelMat, RAIL_TOTAL * 2);
const railBeamMidIM = new THREE.InstancedMesh(wBeamMidGeo, railSteelMat, RAIL_TOTAL);
const railPostIM = new THREE.InstancedMesh(postGeo, railPostMat, RAIL_TOTAL * 2);
const railReflLeftIM = new THREE.InstancedMesh(reflGeo, reflectorWhiteMat, RAIL_SEG_COUNT);
const railReflRightIM = new THREE.InstancedMesh(reflGeo, reflectorAmberMat, RAIL_SEG_COUNT);
[railBeamTopIM, railBeamMidIM, railPostIM, railReflLeftIM, railReflRightIM].forEach(im => {
  im.frustumCulled = false;
  scene.add(im);
});

// Instanced Scenery Pool (Rocks, Street Lamps, City Towers = ONLY 6 draw calls total instead of ~220!)
const SCENERY_COUNT = 22;
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);
const rockIM = new THREE.InstancedMesh(rockGeos[0], rockMat, SCENERY_COUNT);
const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, metalness: 0.68, roughness: 0.38 });
const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd58a });
const bldgMat = new THREE.MeshStandardMaterial({ color: 0x162032, metalness: 0.35, roughness: 0.65 });
const winMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });

const lampPoleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.15, 7.6, 6), poleMat, SCENERY_COUNT);
const lampArmIM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.14, 0.16), poleMat, SCENERY_COUNT);
const lampBulbIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.1, 0.25), bulbMat, SCENERY_COUNT);
const bldgIM = new THREE.InstancedMesh(new THREE.BoxGeometry(10, 1, 10), bldgMat, SCENERY_COUNT);
const bldgWinIM = new THREE.InstancedMesh(new THREE.BoxGeometry(10.2, 0.08, 7.2), winMat, SCENERY_COUNT * 2);
[rockIM, lampPoleIM, lampArmIM, lampBulbIM, bldgIM, bldgWinIM].forEach(im => {
  im.frustumCulled = false;
  sceneryGroup.add(im);
});

const sceneryItems = [];
for (let i = 0; i < SCENERY_COUNT; i++) {
  const side = i % 2 === 0 ? -1 : 1;
  const treeSlot = new THREE.Group();
  if (i < 12) sceneryGroup.add(treeSlot);
  sceneryItems.push({
    treeSlot: i < 12 ? treeSlot : null,
    side, idx: i,
    z: 22 - i * 19,
    offX: 24 + (i % 4) * 11,
    sy: 0.75 + (i % 4) * 0.55,
    bh: 16 + (i % 5) * 9,
    bw: 0.9 + (i % 3) * 0.25,
  });
}

// Fallen snowy tree prop (Ice only)
const fallenTreeSlot = new THREE.Group();
scene.add(fallenTreeSlot);
let fallenTreeZ = -180;

// Clean Side-Only Suspension Bridge Pylons & Cables (NO flying/inverted roof over road!)
const bridgePylonGroup = new THREE.Group();
scene.add(bridgePylonGroup);
const bridgePylonMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.42, metalness: 0.55 });
const bridgeCableMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
const bridgePairs = [];
for (let i = 0; i < 2; i++) {
  const pair = new THREE.Group();
  [-1, 1].forEach(side => {
    const px = side * (ROAD_HALF_W + 2.8);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.15, 22, 1.35), bridgePylonMat);
    tower.position.set(px, 10.6, 0);
    pair.add(tower);
    // Slanted side stay cables going down strictly along road outer shoulder
    [-20, -11, 11, 20].forEach(cz => {
      const len = Math.hypot(cz, 19);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, len, 6), bridgeCableMat);
      cable.position.set(px, 10.2, cz * 0.5);
      cable.rotation.x = Math.atan2(cz, 19);
      pair.add(cable);
    });
  });
  bridgePylonGroup.add(pair);
  bridgePairs.push({ mesh: pair, z: -180 - i * 260 });
}

// Distant Highway Battle Backdrop (distant horizon silhouette)
const highwayBackdrop = new THREE.Group();
highwayBackdrop.position.set(0, -1.5, -340);
scene.add(highwayBackdrop);

// Mountain tunnel arches
const tunnelGroup = new THREE.Group();
scene.add(tunnelGroup);
const tunnelArches = [];
const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
for (let i = 0; i < 4; i++) {
  const arch = new THREE.Mesh(new THREE.TorusGeometry(12.2, 1.4, 8, 22, Math.PI), tunnelMat);
  tunnelGroup.add(arch);
  tunnelArches.push({ mesh: arch, z: -120 - i * 110 });
}

let envAssets = {};
function rebuildEnvScenery() {
  const envId = getActiveEnv().id;
  const isRain = envId === 'rain';
  const isCold = envId === 'ice' || envId === 'mountain';

  rockIM.visible = !isRain;
  bldgIM.visible = isRain;
  bldgWinIM.visible = isRain;

  sceneryItems.forEach((it) => {
    if (!it.treeSlot) return;
    while (it.treeSlot.children.length) it.treeSlot.remove(it.treeSlot.children[0]);
    if (isCold && envAssets.pines) {
      const c = envAssets.pines.clone(true);
      const s = 0.85 + (it.idx % 3) * 0.16;
      c.scale.setScalar(s);
      c.rotation.y = (it.idx * 1.7) % (Math.PI * 2);
      it.treeSlot.add(c);
    }
  });

  while (fallenTreeSlot.children.length) fallenTreeSlot.remove(fallenTreeSlot.children[0]);
  if (envId === 'ice' && envAssets.fallenTree) {
    const ft = envAssets.fallenTree.clone(true);
    ft.rotation.y = 0.4;
    fallenTreeSlot.add(ft);
    fallenTreeSlot.visible = true;
  } else {
    fallenTreeSlot.visible = false;
  }

  bridgePylonGroup.visible = envId === 'mountain' || envId === 'rain';

  if (envAssets.highway && highwayBackdrop.children.length === 0) {
    highwayBackdrop.add(envAssets.highway.clone(true));
  }
  highwayBackdrop.visible = !!envAssets.highway && envId === 'rain' && save.gfxQuality === 'high';
}

function ensureEnvLoadedForCurrentBiome() {
  envAssets = loadEnvForBiome(getActiveEnv().id, save.gfxQuality, () => rebuildEnvScenery());
}

// Checkpoint & Finish Gates
const cpTex = makeCheckpointTexture();
const cpGate = new THREE.Group();
const cpPillarMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 1.4 });
[-9.4, 9.4].forEach(x => { const col = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.6, 0.7), cpPillarMat); col.position.set(x, 4.3, 0); cpGate.add(col); });
const cpBoard = new THREE.Mesh(new THREE.BoxGeometry(19.6, 2.2, 0.5), new THREE.MeshBasicMaterial({ map: cpTex }));
cpBoard.position.set(0, 8.6, 0); cpGate.add(cpBoard);
cpGate.visible = false; scene.add(cpGate);

const finishGate = new THREE.Group();
const fgPillarMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.9 });
[-10, 10].forEach(x => { const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10.6, 1.1), fgPillarMat); col.position.set(x, 5.3, 0); finishGate.add(col); });
const fgBanner = new THREE.Mesh(new THREE.BoxGeometry(21.2, 3.4, 0.8), new THREE.MeshBasicMaterial({ map: makeFinishBannerTexture() }));
fgBanner.position.set(0, 10.2, 0); finishGate.add(fgBanner);
finishGate.visible = false; scene.add(finishGate);

/* -------------------------------------------------------------------
   5. WEATHER PARTICLES (Rain / Snow) & FX PARTICLES (Dust / Spray /
      Tire Smoke / Metal Sparks / Hood Smoke / Fireworks)
------------------------------------------------------------------- */
const WEATHER_COUNT = 550;
const weatherPos = new Float32Array(WEATHER_COUNT * 3);
for (let i = 0; i < WEATHER_COUNT; i++) {
  weatherPos[i*3] = (Math.random() - 0.5) * 44;
  weatherPos[i*3+1] = Math.random() * 22;
  weatherPos[i*3+2] = -Math.random() * 75 + 10;
}
const weatherGeo = new THREE.BufferGeometry();
weatherGeo.setAttribute('position', new THREE.BufferAttribute(weatherPos, 3));
const weatherMat = new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.22, transparent: true, opacity: 0.0, depthWrite: false });
const weatherPoints = new THREE.Points(weatherGeo, weatherMat);
scene.add(weatherPoints);

// Dynamic FX Particle Pool
const FX_MAX = 220;
const fxPos = new Float32Array(FX_MAX * 3);
const fxCol = new Float32Array(FX_MAX * 3);
const fxData = Array.from({ length: FX_MAX }, () => ({ active: false, x:0, y:0, z:0, vx:0, vy:0, vz:0, life:0, maxLife:1, size:0.3 }));
let fxCursor = 0;
const fxGeo = new THREE.BufferGeometry();
fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPos, 3));
fxGeo.setAttribute('color', new THREE.BufferAttribute(fxCol, 3));
const fxPoints = new THREE.Points(fxGeo, new THREE.PointsMaterial({ size: 0.58, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
scene.add(fxPoints);

function spawnParticle(x, y, z, vx, vy, vz, r, g, b, life = 0.65) {
  const p = fxData[fxCursor];
  fxCursor = (fxCursor + 1) % FX_MAX;
  p.active = true; p.x = x; p.y = y; p.z = z;
  p.vx = vx; p.vy = vy; p.vz = vz; p.life = life; p.maxLife = life;
  fxCol[fxCursor * 3] = r; fxCol[fxCursor * 3 + 1] = g; fxCol[fxCursor * 3 + 2] = b;
}

function spawnSparks(x, y, z, count = 14) {
  for (let i = 0; i < count; i++) {
    spawnParticle(x, y, z, (Math.random() - 0.5) * 14, 2 + Math.random() * 8, 6 + Math.random() * 14, 1.0, 0.78, 0.2, 0.35 + Math.random() * 0.25);
  }
}

function spawnFireworks(zPos) {
  const colors = [[0.15, 0.9, 1.0], [1.0, 0.65, 0.1], [0.95, 0.25, 0.55], [0.3, 1.0, 0.55]];
  for (let b = 0; b < 4; b++) {
    const ox = (b - 1.5) * 6, oy = 11 + Math.random() * 5;
    const c = colors[b % colors.length];
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, sp = 5 + Math.random() * 10;
      spawnParticle(ox, oy, zPos, Math.cos(a) * sp, Math.sin(a) * sp + 3, (Math.random() - 0.5) * 6, c[0], c[1], c[2], 1.1 + Math.random() * 0.6);
    }
  }
}

/* -------------------------------------------------------------------
   6. SAVE STATE, PLAYER CAR, GHOST, RIVALS, OBSTACLES & COINS
------------------------------------------------------------------- */
const save = Data.loadSave();
let garageCarId = save.selectedCar;
let garageTab = 'stats';
let garageYaw = 0.62;
let garageDragging = false;
let garageDragX = 0;
let garagePointerId = null;

let activeRig = null;
const playerCarPivot = new THREE.Group();
scene.add(playerCarPivot);

// Ghost best run car (translucent cyan wireframe/body silhouette)
const ghostGroup = new THREE.Group();
const ghostMesh = new THREE.Mesh(
  new THREE.BoxGeometry(1.96, 1.15, 4.6),
  new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.26, wireframe: true })
);
ghostMesh.position.y = 0.65;
ghostGroup.add(ghostMesh);
ghostGroup.visible = false;
scene.add(ghostGroup);

const state = {
  screen: 'start', // 'start' | 'garage' | 'race' | 'finish'
  camMode: 0,
  time: 0,
  timeScale: 1.0,
  elapsedRun: 0,
  distanceM: 0,
  speedKmh: 0,
  bestSpeedRun: 0,
  coinsRun: 0,
  coinDistAccum: 0,
  xpRun: 0,
  rpm: 950,
  gear: 1,
  shiftTimer: 0,
  nitro: 100,
  nitroMax: 100,
  nitroActive: false,
  prevNitroActive: false,
  nitroKick: 0,
  nitroIntensity: 0,
  driftActive: false,
  prevDriftActive: false,
  driftScore: 0,
  driftCombo: 1,
  driftTimer: 0,
  driftTotalScore: 0,
  slipstream: false,
  carX: 0, carY: 0, carVy: 0, carVx: 0,
  carYaw: 0, carRoll: 0, carPitch: 0,
  suspY: 0, suspVy: 0,
  wheelAngle: 0,
  steerInputVisual: 0,
  brakingVisual: 0,
  shakePower: 0,
  smokeTimer: 0,
  invulnTimer: 0,
  lastCheckpointDist: 0,
  nextCheckpointDist: CHECKPOINT_STEP,
  spinVel: 0,
  oilTimer: 0,
  airTime: 0,
  toastTimer: 0,
  wallCooldown: 0,
  bumpCooldown: 0,
  hitTopOnce: false,
  finishTriggered: false,
  finishDelayTimer: 0,
  fireworksDone: false,
  // Random turns navigator
  curveAmp: 0,
  targetCurve: 0,
  turnTimer: 3.0,
  turnWarnText: '',
  turnDir: 'none',
  // Stage 4 Multiplayer & Seeded Track
  raceSeed: 1234567,
  raceRng: Math.random,
  seededTurns: [],
  seededTurnIdx: 0,
  countdownActive: false,
  countdownEndAt: 0,
  lastCdSec: -1,
  netSendTimer: 0,
  netPeerBumpCooldown: 0,
  finishTimeSelf: 0,
  ghostRecord: [],
  ghostRecTimer: 0,
  keys: { up:false, down:false, left:false, right:false, nitro:false, drift:false },
  touch: { up:false, down:false, left:false, right:false, nitro:false, drift:false },
  wheelSteer: 0, gyroRaw: 0, gyroZero: 0, gyroSteer: 0, gyroListening: false,
  camX: 0, fovDeg: 54,
};

const getActiveSpec = () => Data.getCarById(state.screen === 'garage' ? garageCarId : save.selectedCar);
const getActiveCfg = () => save.cars[state.screen === 'garage' ? garageCarId : save.selectedCar];
const getEffectiveStats = () => Data.computeEffectiveStats(getActiveSpec(), getActiveCfg());
const getActiveEnv = () => Data.getEnvById(save.env);
const getActiveTime = () => Data.getTimeById(save.timeOfDay);
const getActiveMode = () => Data.getModeById(save.mode);
const getSoundProfile = () => (save.soundProfile === 'auto' ? getActiveSpec().soundProfile : save.soundProfile);

function triggerHaptic(pattern) {
  if (!save.vibration) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(pattern); } catch (_) {}
  }
}

/* -------------------------------------------------------------------
   7. DYNAMIC RACE ENTITIES (Rivals, Coins, Capsules, Cones, Barriers,
      Ramps, Boost Pads, Oil Slicks)
------------------------------------------------------------------- */
const entitiesGroup = new THREE.Group();
scene.add(entitiesGroup);

const rivalColors = [0xe2e8f0, 0xef4444, 0x2563eb, 0x10b981, 0xf59e0b, 0x334155];
const rivals = [];
const coinsList = [];
const capsulesList = [];
const conesList = [];
const staticBlocks = [];
const rampsList = [];
const boostPads = [];
const oilSlicks = [];
const remotePeers = new Map(); // id -> { id, profile, isBot, botDiff, mesh, botCtrl, nameSprite, chatTimer, chatText, s, x, y, vx, speedKmh, yaw, pitch, roll, nitro, brake, drift, gear, targetS, targetX, targetY, targetSpeed, targetYaw, targetPitch, targetRoll, lastRxTs, wheelAng, finished, finishTime, bumpCd }
const aiRacers = []; // Competitor AI racers (up to 3 total including remote friends)

function createTextSprite(text, bg = 'rgba(6,12,24,0.78)', border = '#22d3ee', color = '#ffffff', fontPx = 28) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 96;
  const ctx = c.getContext('2d');
  drawTextSpriteCanvas(ctx, c.width, c.height, text, bg, border, color, fontPx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(4.2, 1.05, 1);
  sp.userData = { canvas: c, ctx, tex };
  return sp;
}

function drawTextSpriteCanvas(ctx, w, h, text, bg, border, color, fontPx = 28) {
  ctx.clearRect(0, 0, w, h);
  const padX = 24, r = 20;
  ctx.font = `900 ${fontPx}px system-ui, 'Segoe UI', Tahoma, sans-serif`;
  const tw = Math.min(w - 40, ctx.measureText(text).width + padX * 2);
  const x = (w - tw) / 2, y = 16, bh = 58;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, tw, bh, r);
  ctx.fill();
  ctx.strokeStyle = border; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = color;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, y + bh / 2 + 1, tw - 20);
}

function updateTextSprite(sp, text, bg, border, color = '#ffffff', fontPx = 28) {
  if (!sp || !sp.userData?.ctx) return;
  const { canvas, ctx, tex } = sp.userData;
  drawTextSpriteCanvas(ctx, canvas.width, canvas.height, text, bg, border, color, fontPx);
  tex.needsUpdate = true;
}

const BOT_NAMES = ['فهد • AI', 'سالم • AI', 'نور • AI', 'طارق • AI'];
const BOT_PAINTS = [1, 0, 4, 2];

function clearRemotePeers() {
  remotePeers.forEach(p => { if (p.mesh.parent) p.mesh.parent.remove(p.mesh); });
  remotePeers.clear();
  aiRacers.length = 0;
}

async function setupRaceParticipants(playersList, fillWithBots, aiDifficulty) {
  clearRemotePeers();
  const realPeers = (playersList || []).filter(p => p && !p.isMe && p.id !== Net.getMyId());
  const laneOrder = [1, 3, 0, 4];

  for (let i = 0; i < realPeers.length && i < 3; i++) {
    const prof = realPeers[i];
    const spec = Data.getCarById(prof.carId || 'gtr');
    const paint = Data.CAR_PAINTS[(typeof prof.paint === 'number' ? prof.paint : i) % Data.CAR_PAINTS.length];
    const holder = new THREE.Group();
    const nameSp = createTextSprite(prof.name || 'صديق', 'rgba(8,14,28,0.82)', '#' + paint.hex.toString(16).padStart(6, '0'));
    nameSp.position.set(0, spec.bodyClass === 'suv' ? 2.55 : 2.05, 0);
    holder.add(nameSp);
    const chatSp = createTextSprite('', 'rgba(15,23,42,0.92)', '#fbbf24', '#fef3c7', 26);
    chatSp.position.set(0, spec.bodyClass === 'suv' ? 3.55 : 3.0, 0);
    chatSp.visible = false;
    holder.add(chatSp);
    entitiesGroup.add(holder);

    const peerObj = {
      id: prof.id,
      profile: { ...prof },
      paintHex: paint.hex,
      carName: spec.shortName,
      isBot: false,
      mesh: holder,
      botCtrl: null,
      nameSprite: nameSp,
      chatSprite: chatSp,
      chatTimer: 0,
      s: 0, x: LANES[laneOrder[i % laneOrder.length]] * 0.6, y: 0,
      vx: 0, speedKmh: 0, yaw: 0, pitch: 0, roll: 0,
      nitro: false, brake: false, drift: false, gear: 1,
      targetS: 0, targetX: LANES[laneOrder[i % laneOrder.length]] * 0.6, targetY: 0,
      targetSpeed: 0, targetYaw: 0, targetPitch: 0, targetRoll: 0,
      lastRxTs: performance.now(), wheelAng: 0,
      finished: false, finishTime: 0, bumpCd: 0,
    };
    remotePeers.set(prof.id, peerObj);

    // Load exact real .glb car asynchronously & clone with friend's paint & modelYawOffset
    loadCarRig(spec).then((rig) => {
      if (!remotePeers.has(prof.id)) return;
      const cloned = createBotCloneFromRig(rig, paint.hex);
      holder.add(cloned.root);
      peerObj.botCtrl = cloned;
    }).catch(() => {});
  }

  // Fill empty seats (up to 4 total racers) with real .glb AI competitors
  const neededBots = (Net.getTransport() === 'solo' || fillWithBots) ? Math.max(0, 3 - realPeers.length) : 0;
  const diffMult = aiDifficulty === 'hard' ? 1.03 : (aiDifficulty === 'easy' ? 0.78 : 0.90);
  const rng = state.raceRng || Math.random;
  // Pick light-mesh cars first for AI competitors so 4-car races stay locked at 60 FPS!
  const botCarIds = ['gt3rs', 'gtr', 'revuelto', 'trackhawk', 'g63'];
  for (let b = 0; b < neededBots; b++) {
    const id = 'bot_' + b;
    const carId = botCarIds[b % botCarIds.length];
    const spec = Data.getCarById(carId);
    const paint = Data.CAR_PAINTS[BOT_PAINTS[b % BOT_PAINTS.length]];
    const laneX = LANES[laneOrder[(realPeers.length + b) % laneOrder.length]] * 0.65;
    const holder = new THREE.Group();
    const nameSp = createTextSprite(BOT_NAMES[b], 'rgba(15,23,42,0.72)', '#94a3b8', '#e2e8f0', 25);
    nameSp.position.set(0, spec.bodyClass === 'suv' ? 2.45 : 1.95, 0);
    holder.add(nameSp);
    entitiesGroup.add(holder);

    const botObj = {
      id,
      profile: { id, name: BOT_NAMES[b], carId, paint: paint.id, isBot: true },
      paintHex: paint.hex,
      carName: spec.shortName,
      isBot: true,
      targetLaneX: laneX,
      baseTopMs: (spec.topSpeed / 3.6) * diffMult * (0.94 + rng() * 0.12),
      accelRate: (26 / spec.zeroTo100) * diffMult,
      mesh: holder,
      botCtrl: null,
      nameSprite: nameSp,
      chatSprite: null,
      chatTimer: 0,
      s: 4 + b * 2.5, x: laneX, y: 0,
      vx: 0, speedKmh: 0, yaw: 0, pitch: 0, roll: 0,
      nitro: false, brake: false, drift: false, gear: 1,
      wheelAng: 0, finished: false, finishTime: 0, bumpCd: 0,
    };
    remotePeers.set(id, botObj);
    aiRacers.push(botObj);

    loadCarRig(spec).then((rig) => {
      if (!remotePeers.has(id)) return;
      const cloned = createBotCloneFromRig(rig, paint.hex);
      holder.add(cloned.root);
      botObj.botCtrl = cloned;
    }).catch(() => {});
  }
}

function showPeerChatBubble(peerId, text, duration = 3.2) {
  const p = remotePeers.get(peerId);
  if (!p || !p.chatSprite) return;
  updateTextSprite(p.chatSprite, text, 'rgba(15,23,42,0.92)', '#fbbf24', '#fef3c7', 26);
  p.chatSprite.visible = true;
  p.chatTimer = duration;
}

function createRealBotMesh(colorHex, slotIdx) {
  const rigs = getLoadedRigList();
  const holder = new THREE.Group();
  // Prefer ultra-light single-mesh GLB (gt3rs) for ambient traffic to keep total Draw Calls < 80!
  const lightRig = rigs.find(r => r.id === 'gt3rs') || rigs[slotIdx % rigs.length];
  if (lightRig) {
    const cloned = createBotCloneFromRig(lightRig, colorHex);
    holder.add(cloned.root);
    return { mesh: holder, botCtrl: cloned, isRealGlb: true };
  }
  // Empty placeholder until the first real GLB finishes loading (no blocky cubes!)
  return { mesh: holder, botCtrl: null, isRealGlb: false };
}

function upgradeBotMeshesToRealGlb() {
  const rigs = getLoadedRigList();
  if (rigs.length === 0) return;
  rivals.forEach((r, idx) => {
    if (!r.isRealGlb) {
      while (r.mesh.children.length) r.mesh.remove(r.mesh.children[0]);
      const src = rigs[idx % rigs.length];
      const cloned = createBotCloneFromRig(src, rivalColors[idx % rivalColors.length]);
      r.mesh.add(cloned.root);
      r.botCtrl = cloned;
      r.isRealGlb = true;
    }
  });
}

// Upgraded 3D Metallic Beveled Gold Coin + 3D Pressurized Glowing NOS Cylinder!
const coinGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xb45309, emissiveIntensity: 0.45, metalness: 0.94, roughness: 0.14 });
const coinRimMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xd97706, emissiveIntensity: 0.55, metalness: 0.96, roughness: 0.12 });
const coinDiscGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.10, 20); coinDiscGeo.rotateX(Math.PI / 2);
const coinRimGeo = new THREE.TorusGeometry(0.46, 0.085, 10, 24);
const coinBarGeo = new THREE.BoxGeometry(0.14, 0.44, 0.14);

function createCoin3D() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(coinDiscGeo, coinGoldMat));
  g.add(new THREE.Mesh(coinRimGeo, coinRimMat));
  g.add(new THREE.Mesh(coinBarGeo, coinRimMat));
  return g;
}

const nosBodyMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.85, metalness: 0.82, roughness: 0.18 });
const nosValveMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.18 });
const nosBandMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
const nosTankGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.78, 16);
const nosCapGeo = new THREE.SphereGeometry(0.28, 16, 10);
const nosNeckGeo = new THREE.CylinderGeometry(0.09, 0.13, 0.24, 12);
const nosBandGeo = new THREE.TorusGeometry(0.295, 0.032, 8, 20); nosBandGeo.rotateX(Math.PI / 2);

function createNitroCylinder3D() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(nosTankGeo, nosBodyMat));
  const top = new THREE.Mesh(nosCapGeo, nosBodyMat); top.position.y = 0.39; g.add(top);
  const bot = new THREE.Mesh(nosCapGeo, nosBodyMat); bot.position.y = -0.39; g.add(bot);
  const neck = new THREE.Mesh(nosNeckGeo, nosValveMat); neck.position.y = 0.68; g.add(neck);
  const b1 = new THREE.Mesh(nosBandGeo, nosBandMat); b1.position.y = 0.18; g.add(b1);
  const b2 = new THREE.Mesh(nosBandGeo, nosBandMat); b2.position.y = -0.18; g.add(b2);
  g.rotation.z = 0.28;
  return g;
}
const coneGeo = new THREE.ConeGeometry(0.36, 0.95, 10);
const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
const blockGeo = new THREE.BoxGeometry(2.8, 1.25, 1.1);
const blockMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
const rampGeo = new THREE.BoxGeometry(3.2, 0.24, 7.6);
const rampMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.55 });
const padGeo = new THREE.PlaneGeometry(2.8, 7.8); padGeo.rotateX(-Math.PI / 2);
const padMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 });
const oilGeo = new THREE.CircleGeometry(1.75, 16); oilGeo.rotateX(-Math.PI / 2);
const oilMat = new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.08, metalness: 0.6 });

function initEntities() {
  // Remove only track entities (keep remotePeers intact when race starts!)
  for (let i = entitiesGroup.children.length - 1; i >= 0; i--) {
    const ch = entitiesGroup.children[i];
    let isPeer = false;
    remotePeers.forEach(p => { if (p.mesh === ch) isPeer = true; });
    if (!isPeer) entitiesGroup.remove(ch);
  }
  rivals.length = coinsList.length = capsulesList.length = conesList.length = staticBlocks.length = rampsList.length = boostPads.length = oilSlicks.length = 0;

  const rng = state.raceRng || Math.random;
  const isObstacles = save.mode === 'obstacles';
  const isClassic = save.mode === 'classic';
  // Fewer ambient traffic cars in MP/classic so friend racers shine clearly!
  const rivalCount = isClassic ? 2 : (isObstacles ? 3 : 2);

  for (let i = 0; i < rivalCount; i++) {
    const lane = Math.floor(rng() * 5);
    const built = createRealBotMesh(rivalColors[i % rivalColors.length], i);
    entitiesGroup.add(built.mesh);
    rivals.push({ mesh: built.mesh, botCtrl: built.botCtrl, isRealGlb: built.isRealGlb, wheelAng: 0, lane, x: LANES[lane], z: -85 - i * 62 - rng() * 18, vx: 0, speedKmh: 120 + (i % 4) * 26, passed: false });
  }

  for (let i = 0; i < 8; i++) {
    const m = createCoin3D();
    entitiesGroup.add(m);
    coinsList.push({ mesh: m, x: LANES[Math.floor(rng() * 5)], z: -45 - i * 38, collected: false });
  }

  for (let i = 0; i < 4; i++) {
    const m = createNitroCylinder3D();
    entitiesGroup.add(m);
    capsulesList.push({ mesh: m, x: LANES[Math.floor(rng() * 5)], z: -90 - i * 95, collected: false });
  }

  if (isObstacles) {
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(coneGeo, coneMat);
      entitiesGroup.add(m);
      conesList.push({ mesh: m, x: LANES[Math.floor(rng() * 5)], z: -60 - i * 44, hit: false, y: 0.48, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0 });
    }
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(blockGeo, blockMat);
      entitiesGroup.add(m);
      staticBlocks.push({ mesh: m, x: LANES[Math.floor(rng() * 5)], z: -135 - i * 115, hit: false });
    }
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(rampGeo, rampMat); m.rotation.x = 0.16;
      entitiesGroup.add(m);
      rampsList.push({ mesh: m, x: LANES[i === 0 ? 1 : 3], z: -185 - i * 210, triggered: false });
    }
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(padGeo, padMat); m.position.y = 0.05;
      entitiesGroup.add(m);
      boostPads.push({ mesh: m, x: LANES[Math.floor(rng() * 5)], z: -110 - i * 130, triggered: false });
    }
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(oilGeo, oilMat); m.position.y = 0.04;
      entitiesGroup.add(m);
      oilSlicks.push({ mesh: m, x: LANES[i === 0 ? 2 : 4], z: -160 - i * 175 });
    }
  }
}

function buildSeededTurns(seed) {
  const rng = Net.createRng(seed ^ 0x5A5A5A5A);
  const turns = [];
  for (let i = 0; i < 90; i++) {
    const r = rng();
    let dir = 'right', curve = 0.35, text = 'يمين سريع!', arrow = '➡️';
    if (r < 0.35) { dir = 'left'; curve = -0.35; text = 'يسار! يسار حاد!'; arrow = '⬅️'; }
    else if (r < 0.70) { dir = 'right'; curve = 0.35; text = 'يمين سريع!'; arrow = '➡️'; }
    else { dir = 'uturn'; curve = (rng() > 0.5 ? 1 : -1) * 0.48; text = 'عكس الاتجاه!'; arrow = '🔄'; }
    turns.push({ dir, curve, text, arrow });
  }
  return turns;
}

/* -------------------------------------------------------------------
   8. ENVIRONMENT & TIME-OF-DAY SWITCHING
------------------------------------------------------------------- */
function applyEnvironmentAndTime() {
  const env = getActiveEnv();
  const tod = getActiveTime();

  updatePhysicalSkyAndPMREM(tod.id);
  // Crisp lighter fog for (Rain + Morning) so dark wet asphalt & reflections stay razor-sharp!
  const isRainMorning = env.id === 'rain' && tod.id === 'morning';
  const fogHex = isRainMorning ? 0x6b7f96 : tod.fog;
  const fogDen = isRainMorning ? 0.0009 : tod.fogDensity;
  scene.fog = new THREE.FogExp2(fogHex, fogDen);

  sunLight.color.setHex(tod.sunColor);
  sunLight.intensity = tod.sunIntensity;
  hemiLight.color.setHex(tod.hemiSky);
  hemiLight.groundColor.setHex(tod.hemiGround);
  hemiLight.intensity = tod.hemiInt;
  renderer.toneMappingExposure = tod.id === 'morning' ? 0.72 : (tod.id === 'sunset' ? 0.82 : 1.12);

  const rPBR = getRoadPBR(env.id);
  roadMat.map = rPBR.map;
  roadMat.bumpMap = rPBR.bumpMap;
  roadMat.bumpScale = rPBR.bumpScale;
  roadMat.roughnessMap = rPBR.roughnessMap;
  roadMat.color.setHex(isRainMorning ? 0x8b98aa : 0xffffff);
  roadMat.roughness = isRainMorning ? 0.72 : rPBR.roughness;
  roadMat.metalness = isRainMorning ? 0.22 : rPBR.metalness;
  roadMat.needsUpdate = true;

  const gPBR = getGroundPBR(env.id);
  groundMat.map = gPBR.map;
  groundMat.bumpMap = gPBR.bumpMap;
  groundMat.bumpScale = gPBR.bumpScale;
  groundMat.roughnessMap = gPBR.roughnessMap;
  groundMat.roughness = gPBR.roughness;
  groundMat.needsUpdate = true;

  const rkPBR = getRockPBR(env.id);
  rockMat.map = rkPBR.map;
  rockMat.bumpMap = rkPBR.bumpMap;
  rockMat.bumpScale = rkPBR.bumpScale;
  rockMat.roughness = rkPBR.roughness;
  rockMat.needsUpdate = true;

  tunnelGroup.visible = env.id === 'mountain';
  ensureEnvLoadedForCurrentBiome();
  rebuildEnvScenery();

  if (env.id === 'rain') {
    weatherMat.color.setHex(0x93c5fd); weatherMat.size = 0.28; weatherMat.opacity = 0.72;
  } else if (env.id === 'ice') {
    weatherMat.color.setHex(0xffffff); weatherMat.size = 0.34; weatherMat.opacity = 0.85;
  } else {
    weatherMat.opacity = 0.0;
  }

  scene.environmentIntensity = tod.id === 'night' ? 0.45 : (tod.id === 'sunset' ? 0.78 : 1.05);
}

/* -------------------------------------------------------------------
   9. ROAD CURVE FUNCTION
------------------------------------------------------------------- */
function getCurveOffsetAt(zAhead) {
  const d = Math.max(0, zAhead);
  const w = state.distanceM + d;
  if (save.mode === 'random_turns') {
    return state.curveAmp * Math.pow(d / 60, 1.8);
  }
  const amp = save.env === 'mountain' ? 0.0022 : (save.env === 'ice' ? 0.0012 : 0.00075);
  return Math.sin(w * 0.0065) * amp * d * d * 0.12;
}

function updateRoadGeometry() {
  const pos = roadGeo.attributes.position;
  // PlaneGeometry row 0 starts at FAR (-z) and ends at NEAR (+z) so winding normal stays +Y (visible from above!)
  const farZ = -(SEG_COUNT * SEG_LEN) + 28;
  for (let i = 0; i < pos.count; i++) {
    const zBase = farZ + Math.floor(i / 2) * SEG_LEN;
    const isRight = (i % 2) === 1;
    const cx = getCurveOffsetAt(-zBase);
    pos.setXYZ(i, cx + (isRight ? ROAD_HALF_W : -ROAD_HALF_W), 0.015, zBase);
  }
  pos.needsUpdate = true;
  roadMesh.position.z = 0;
  if (roadMat.map) {
    const offY = (state.distanceM / 22) % 1;
    roadMat.map.offset.y = offY;
    if (roadMat.bumpMap) roadMat.bumpMap.offset.y = offY;
    if (roadMat.roughnessMap) roadMat.roughnessMap.offset.y = offY;
  }

  // Update InstancedMesh W-Beam Guardrails (5 draw calls total!)
  let topIdx = 0, midIdx = 0, postIdx = 0;
  for (let i = 0; i < RAIL_SEG_COUNT; i++) {
    const z = 18 - i * SEG_LEN + (state.distanceM % SEG_LEN);
    const cx = getCurveOffsetAt(-z);
    for (let s = 0; s < 2; s++) {
      const isRight = s === 1;
      const faceDir = isRight ? -1 : 1;
      const rx = cx + (isRight ? ROAD_HALF_W + 0.35 : -ROAD_HALF_W - 0.35);

      _tmpObj.scale.set(1, 1, 1);
      _tmpObj.rotation.set(0, 0, 0);

      _tmpObj.position.set(rx + faceDir * 0.06, 0.76, z); _tmpObj.updateMatrix();
      railBeamTopIM.setMatrixAt(topIdx++, _tmpObj.matrix);
      _tmpObj.position.set(rx + faceDir * 0.06, 0.54, z); _tmpObj.updateMatrix();
      railBeamTopIM.setMatrixAt(topIdx++, _tmpObj.matrix);

      _tmpObj.position.set(rx, 0.65, z); _tmpObj.updateMatrix();
      railBeamMidIM.setMatrixAt(midIdx++, _tmpObj.matrix);

      _tmpObj.position.set(rx - faceDir * 0.08, 0.32, z - 1.8); _tmpObj.updateMatrix();
      railPostIM.setMatrixAt(postIdx++, _tmpObj.matrix);
      _tmpObj.position.set(rx - faceDir * 0.08, 0.32, z + 1.8); _tmpObj.updateMatrix();
      railPostIM.setMatrixAt(postIdx++, _tmpObj.matrix);

      _tmpObj.position.set(rx + faceDir * 0.14, 0.76, z); _tmpObj.updateMatrix();
      if (isRight) railReflRightIM.setMatrixAt(i, _tmpObj.matrix);
      else railReflLeftIM.setMatrixAt(i, _tmpObj.matrix);
    }
  }
  railBeamTopIM.instanceMatrix.needsUpdate = true;
  railBeamMidIM.instanceMatrix.needsUpdate = true;
  railPostIM.instanceMatrix.needsUpdate = true;
  railReflLeftIM.instanceMatrix.needsUpdate = true;
  railReflRightIM.instanceMatrix.needsUpdate = true;

  // Update InstancedMesh Scenery (Rocks, Street Lamps, City Towers)
  let winIdx = 0;
  for (let i = 0; i < sceneryItems.length; i++) {
    const it = sceneryItems[i];
    const z = ((it.z + state.distanceM) % 418 + 418) % 418 - 390;
    const cx = getCurveOffsetAt(-z);

    if (rockIM.visible) {
      _tmpObj.position.set(cx + it.side * (it.offX + 12), 0.72 * it.sy - 0.3, z);
      _tmpObj.rotation.set(0, (i * 1.3) % 6.28, 0);
      _tmpObj.scale.set(1.3, it.sy, 1.3);
      _tmpObj.updateMatrix();
      rockIM.setMatrixAt(i, _tmpObj.matrix);
    }

    if (it.treeSlot) {
      it.treeSlot.position.set(cx + it.side * (ROAD_HALF_W + 4.0 + (it.idx % 3) * 2.4), -0.1, z - 5);
    }

    if (bldgIM.visible) {
      const bx = cx + it.side * (ROAD_HALF_W + 15 + (it.idx % 3) * 6);
      _tmpObj.position.set(bx, it.bh * 0.5 - 0.3, z - 4);
      _tmpObj.rotation.set(0, 0, 0);
      _tmpObj.scale.set(it.bw, it.bh, it.bw);
      _tmpObj.updateMatrix();
      bldgIM.setMatrixAt(i, _tmpObj.matrix);

      _tmpObj.position.set(bx, it.bh * 0.38, z - 4);
      _tmpObj.scale.set(it.bw, 5.5, it.bw);
      _tmpObj.updateMatrix();
      bldgWinIM.setMatrixAt(winIdx++, _tmpObj.matrix);
      _tmpObj.position.set(bx, it.bh * 0.72, z - 4);
      _tmpObj.updateMatrix();
      bldgWinIM.setMatrixAt(winIdx++, _tmpObj.matrix);
    }

    let conflict = false;
    if (tunnelGroup.visible) {
      for (const ta of tunnelArches) {
        const tz = ((ta.z + state.distanceM) % 440 + 440) % 440 - 410;
        if (Math.abs(z - tz) < 10) conflict = true;
      }
    }
    if (bridgePylonGroup.visible) {
      for (const bp of bridgePairs) {
        const bz = ((bp.z + state.distanceM) % 520 + 520) % 520 - 480;
        if (Math.abs(z - bz) < 12) conflict = true;
      }
    }

    if (conflict) {
      _tmpObj.position.set(0, -999, 0);
      _tmpObj.scale.set(0.001, 0.001, 0.001);
      _tmpObj.updateMatrix();
      lampPoleIM.setMatrixAt(i, _tmpObj.matrix);
      lampArmIM.setMatrixAt(i, _tmpObj.matrix);
      lampBulbIM.setMatrixAt(i, _tmpObj.matrix);
    } else {
      const lx = cx + it.side * (ROAD_HALF_W + 1.15);
      _tmpObj.rotation.set(0, 0, 0);
      _tmpObj.scale.set(1, 1, 1);
      _tmpObj.position.set(lx, 3.6, z); _tmpObj.updateMatrix();
      lampPoleIM.setMatrixAt(i, _tmpObj.matrix);
      _tmpObj.position.set(lx - it.side * 1.2, 7.3, z); _tmpObj.updateMatrix();
      lampArmIM.setMatrixAt(i, _tmpObj.matrix);
      _tmpObj.position.set(lx - it.side * 2.2, 7.18, z); _tmpObj.updateMatrix();
      lampBulbIM.setMatrixAt(i, _tmpObj.matrix);
    }
  }
  if (rockIM.visible) rockIM.instanceMatrix.needsUpdate = true;
  if (bldgIM.visible) { bldgIM.instanceMatrix.needsUpdate = true; bldgWinIM.instanceMatrix.needsUpdate = true; }
  lampPoleIM.instanceMatrix.needsUpdate = true;
  lampArmIM.instanceMatrix.needsUpdate = true;
  lampBulbIM.instanceMatrix.needsUpdate = true;

  if (fallenTreeSlot.visible) {
    const fz = ((fallenTreeZ + state.distanceM) % 360 + 360) % 360 - 330;
    fallenTreeSlot.position.set(getCurveOffsetAt(-fz) + ROAD_HALF_W + 3.2, -0.15, fz);
  }
  if (bridgePylonGroup.visible) {
    bridgePairs.forEach((bp) => {
      const bz = ((bp.z + state.distanceM) % 520 + 520) % 520 - 480;
      bp.mesh.position.set(getCurveOffsetAt(-bz), 0, bz);
    });
  }
  highwayBackdrop.position.x = getCurveOffsetAt(340);

  // Hide coins, capsules, rivals & obstacles during Start Screen and Garage!
  entitiesGroup.visible = (state.screen === 'race' || state.screen === 'finish');

  if (tunnelGroup.visible) {
    tunnelArches.forEach((ta) => {
      const z = ((ta.z + state.distanceM) % 440 + 440) % 440 - 410;
      ta.mesh.position.set(getCurveOffsetAt(-z), 0, z);
    });
  }

  // Checkpoint gate visibility
  const cpAhead = state.nextCheckpointDist - state.distanceM;
  if (state.screen === 'race' && cpAhead > -15 && cpAhead < 260 && state.nextCheckpointDist < FINISH_DIST) {
    cpGate.visible = true;
    cpGate.position.set(getCurveOffsetAt(cpAhead), 0, -cpAhead);
  } else {
    cpGate.visible = false;
  }

  // Finish gate visibility
  const finAhead = FINISH_DIST - state.distanceM;
  if ((state.screen === 'race' || state.screen === 'finish') && finAhead > -30 && finAhead < 340) {
    finishGate.visible = true;
    finishGate.position.set(getCurveOffsetAt(finAhead), 0, -finAhead);
  } else {
    finishGate.visible = false;
  }
}

/* -------------------------------------------------------------------
   10. CAR LOADING & TUNING APPLICATION
------------------------------------------------------------------- */
const elLoadBanner = document.getElementById('model-loading');
const elLoadText = document.getElementById('model-loading-text');
const elFallbackNote = document.getElementById('fallback-glb-note');
const elFallbackName = document.getElementById('fallback-glb-name');

const elLoadingScreen = document.getElementById('loading-screen');
const elLsFile = document.getElementById('ls-file-text');
const elLsBar = document.getElementById('ls-bar-fill');
const elLsPct = document.getElementById('ls-pct');
const elPerfHud = document.getElementById('perf-hud');
const elPerfFps = document.getElementById('perf-fps');
const elPerfCalls = document.getElementById('perf-calls');
const elPerfTris = document.getElementById('perf-tris');

function setLoadingProgress(show, text = '', pct = 0) {
  elLoadingScreen.classList.toggle('show', !!show);
  if (show) {
    elLsFile.textContent = text;
    elLsBar.style.width = `${clamp(pct, 0, 100)}%`;
    elLsPct.textContent = `${Math.round(clamp(pct, 0, 100))}%`;
  }
}

let bootDone = false;
async function swapActiveCarModel() {
  const spec = getActiveSpec();
  if (!bootDone) setLoadingProgress(true, `جاري تحميل السيارة: ${spec.shortName}.glb`, 15);
  else {
    elLoadBanner.classList.add('show');
    elLoadText.textContent = `جاري تحميل ${spec.shortName}...`;
  }
  elFallbackNote.classList.remove('show');

  const rig = await loadCarRig(spec, (pct) => {
    if (!bootDone) setLoadingProgress(true, `جاري تحميل السيارة: ${spec.shortName}.glb`, 15 + pct * 0.85);
    else elLoadText.textContent = `جاري تحميل ${spec.shortName}... ${pct}%`;
  });

  while (playerCarPivot.children.length) playerCarPivot.remove(playerCarPivot.children[0]);
  playerCarPivot.add(rig.root);
  activeRig = rig;
  activeRig.setShadowCasting(save.gfxQuality === 'high');
  applyActiveCarTuning();
  upgradeBotMeshesToRealGlb();

  // Evict unused car rigs from GPU memory when browsing in Garage or Start screen!
  if (state.screen === 'garage' || state.screen === 'start') {
    evictUnusedRigs(new Set([spec.id]));
  }

  bootDone = true;
  setLoadingProgress(false);
  elLoadBanner.classList.remove('show');

  if (rig.isFallback) {
    elFallbackName.textContent = spec.modelPath;
    elFallbackNote.classList.add('show');
  }
}

function applyGraphicsQuality(q) {
  save.gfxQuality = q;
  Data.persistSave(save);
  const dprBase = window.devicePixelRatio || 1;
  let maxPR = isMobileOrIpad ? 1.25 : 1.5;
  let shadows = false;
  if (q === 'low') { maxPR = 0.85; shadows = false; }
  else if (q === 'high') { maxPR = isMobileOrIpad ? 1.5 : 1.75; shadows = true; }
  renderer.setPixelRatio(Math.min(dprBase, maxPR));
  renderer.setSize(viewW, viewH, false);
  renderer.shadowMap.enabled = shadows;
  sunLight.castShadow = shadows;
  roadMesh.receiveShadow = shadows;
  groundMesh.receiveShadow = shadows;
  if (activeRig) activeRig.setShadowCasting(shadows);
  weatherPoints.visible = q !== 'low';
  highwayBackdrop.visible = !!envAssets.highway && getActiveEnv().id === 'rain' && q === 'high';
  document.querySelectorAll('#gfx-quality-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.gfx === q));
}

function applyActiveCarTuning() {
  if (!activeRig) return;
  const cfg = getActiveCfg();
  const paint = Data.CAR_PAINTS[cfg.paint];
  const rim = Data.RIM_COLORS[cfg.rim];
  const neon = Data.NEON_COLORS[cfg.neon];
  activeRig.applyCustomization(
    paint ? paint.hex : null,
    rim ? rim.hex : null,
    cfg.wing,
    neon ? neon.hex : 0
  );
  activeRig.setLights(0, getActiveTime().headlights, getActiveTime().id, save.gfxQuality !== 'low');
}

/* -------------------------------------------------------------------
   11. DOM HOOKS & UI WIRING
------------------------------------------------------------------- */
const elStart = document.getElementById('start-overlay');
const elGarage = document.getElementById('garage-overlay');
const elHudTop = document.getElementById('hud-top');
const elHudBottom = document.getElementById('hud-bottom');
const elMinimapWrap = document.getElementById('minimap-wrap');
const elTouch = document.getElementById('touch-controls');
const elToast = document.getElementById('milestone-toast');
const elTurnAlert = document.getElementById('turn-alert');
const elTurnText = document.getElementById('turn-alert-text');
const elTurnArrow = document.getElementById('turn-alert-arrow');
const elRadarL = document.getElementById('radar-left');
const elRadarR = document.getElementById('radar-right');
const elSpeedDigital = document.getElementById('speed-digital');
const elGearVal = document.getElementById('gear-value');
const elRpmVal = document.getElementById('rpm-val');
const elRpmFill = document.getElementById('rpm-fill');
const elNitroVal = document.getElementById('nitro-val');
const elNitroFill = document.getElementById('nitro-fill');
const elFlagBrake = document.getElementById('flag-brake');
const elFlagTop = document.getElementById('flag-top');
const elFlagNitro = document.getElementById('flag-nitro');
const elFlagDrift = document.getElementById('flag-drift');
const elDistNum = document.getElementById('stat-dist-num');
const elTime = document.getElementById('stat-time');
const elBest = document.getElementById('stat-best');
const elCoinsHud = document.getElementById('stat-coins');
const elCoinsGarage = document.getElementById('garage-coins');
const elCoinsStart = document.getElementById('start-coins');
const elRankStart = document.getElementById('start-rank');
const elCarBadge = document.getElementById('hud-car-name');
const elCompassMarker = document.getElementById('compass-marker');
const elCompassStatus = document.getElementById('compass-status');
const elDirLeft = document.getElementById('dir-left');
const elDirRight = document.getElementById('dir-right');
const elLaneReadout = document.getElementById('lane-readout');
const elDriftHud = document.getElementById('drift-score-hud');
const elDriftVal = document.getElementById('drift-score-val');
const elDriftCombo = document.getElementById('drift-combo-val');
const elVirtualWheel = document.getElementById('virtual-wheel');
const elGyroDot = document.getElementById('gyro-dot');
const elGyroHint = document.getElementById('gyro-status-hint');
const shiftLeds = Array.from(document.querySelectorAll('#shift-leds .shift-led'));

const elModalAudio = document.getElementById('modal-audio');
const elModalSettings = document.getElementById('modal-settings');
const elModalMissions = document.getElementById('modal-missions');
const elModalFinish = document.getElementById('modal-finish');

// Stage 4 DOM refs
const elModalLobby = document.getElementById('modal-lobby');
const elLobbyTitle = document.getElementById('lobby-title');
const elLobbyStatus = document.getElementById('lobby-status-pill');
const elLobbyPlayers = document.getElementById('lobby-players-grid');
const elInputName = document.getElementById('input-player-name');
const elBtnLobbyReady = document.getElementById('btn-lobby-ready');
const elBtnLobbyStart = document.getElementById('btn-lobby-start');
const elLobbyWaitMsg = document.getElementById('lobby-wait-msg');
const elPanelLan = document.getElementById('panel-lan');
const elPanelOnline = document.getElementById('panel-online');
const elLanQrArea = document.getElementById('lan-qr-area');
const elLanStepLabel = document.getElementById('lan-step-label');
const elLanQrCanvas = document.getElementById('lan-qr-canvas');
const elLanOutCode = document.getElementById('lan-out-code');
const elLanInCode = document.getElementById('lan-in-code');
const elOnlineSetup = document.getElementById('online-setup-box');
const elOnlineActive = document.getElementById('online-room-active');
const elInputRoomCode = document.getElementById('input-room-code');
const elDisplayRoomCode = document.getElementById('display-room-code');
const elBtnLobbyHard = document.getElementById('btn-lobby-hardcore');
const elBtnLobbyFill = document.getElementById('btn-lobby-fillbots');
const elModalQrScan = document.getElementById('modal-qr-scan');
const elQrVideo = document.getElementById('qr-scan-video');
const elQrCanvas = document.getElementById('qr-scan-canvas');
const elQrStatus = document.getElementById('qr-scan-status');
const elRaceStandings = document.getElementById('race-standings');
const elQuickChat = document.getElementById('quick-chat-bar');
const elCountdown = document.getElementById('countdown-overlay');
const elCountdownNum = document.getElementById('countdown-num');
const elFinStandings = document.getElementById('fin-standings');

elInputName.value = save.playerName || 'سائق Apex';

function showToast(text, hyper = false) {
  elToast.textContent = text;
  elToast.classList.toggle('hyper', hyper);
  elToast.classList.add('show');
  state.toastTimer = 2.4;
}

function clearEl(el) { while (el.firstChild) el.removeChild(el.firstChild); }

function syncCoinsAndRankUI() {
  const txt = String(Math.round(save.coins));
  elCoinsHud.textContent = txt; elCoinsGarage.textContent = txt; elCoinsStart.textContent = txt;
  const rk = Data.getRankFromXp(save.xp);
  elRankStart.textContent = `رتبة ${rk.level} • ${rk.title}`;
}

function addCoins(n) { save.coins += n; state.coinsRun += n; syncCoinsAndRankUI(); updateMission('coins', n); }
function addXp(n) { save.xp += n; state.xpRun += n; syncCoinsAndRankUI(); }

function updateMission(id, amount) {
  let changed = false;
  save.missions.forEach(m => {
    if (m.id === id && !m.claimed) {
      m.progress = Math.min(m.target, m.progress + amount);
      changed = true;
    }
  });
  if (changed && Math.random() < 0.15) Data.persistSave(save);
}

/* -------------------------------------------------------------------
   12. START SCREEN SELECTORS (Env, Time of Day, Game Mode)
------------------------------------------------------------------- */
function syncStartSelectors() {
  document.querySelectorAll('#env-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.env === save.env));
  document.querySelectorAll('#tod-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.tod === save.timeOfDay));
  document.querySelectorAll('#mode-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === save.mode));
}
document.querySelectorAll('#env-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  save.env = b.dataset.env; Data.persistSave(save); syncStartSelectors(); applyEnvironmentAndTime();
}));
document.querySelectorAll('#tod-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  save.timeOfDay = b.dataset.tod; Data.persistSave(save); syncStartSelectors(); applyEnvironmentAndTime(); applyActiveCarTuning();
}));
document.querySelectorAll('#mode-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  save.mode = b.dataset.mode; Data.persistSave(save); syncStartSelectors();
}));
syncStartSelectors();

/* -------------------------------------------------------------------
   13. GARAGE 3D & LOCAL GLB IMPORTER
------------------------------------------------------------------- */
const elCarList = document.getElementById('garage-car-list');
const elGarageBody = document.getElementById('garage-panel-body');
const elGarageTitle = document.getElementById('garage-car-title');
const elGarageDesc = document.getElementById('garage-car-desc');
const elGarageAction = document.getElementById('btn-garage-action');

function renderGarageCarList() {
  clearEl(elCarList);
  Data.CAR_SPECS.forEach(spec => {
    const unlocked = save.unlocked.includes(spec.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'g-car-item' + (garageCarId === spec.id ? ' active' : '') + (unlocked ? '' : ' locked');
    const top = document.createElement('div'); top.className = 'g-car-top';
    const nm = document.createElement('span'); nm.className = 'g-car-name'; nm.textContent = spec.shortName;
    const tag = document.createElement('span'); tag.className = 'g-car-tag' + (unlocked ? '' : ' price');
    tag.textContent = unlocked ? spec.category : `${spec.price} كوينز`;
    top.append(nm, tag);
    const meta = document.createElement('div'); meta.className = 'g-car-meta';
    meta.textContent = `${spec.topSpeed} كم/س • ${spec.zeroTo100}ث • ${spec.gears} تروس`;
    btn.append(top, meta);
    btn.addEventListener('click', () => {
      AudioSys.init();
      garageCarId = spec.id;
      if (unlocked) { save.selectedCar = spec.id; Data.persistSave(save); }
      swapActiveCarModel();
      renderGarage();
    });
    elCarList.appendChild(btn);
  });
}

function makeStatBar(label, val, pct, cls) {
  const row = document.createElement('div'); row.className = 'g-stat-row';
  const hd = document.createElement('div'); hd.className = 'g-stat-head';
  const l = document.createElement('span'); l.textContent = label;
  const v = document.createElement('span'); v.className = 'num'; v.textContent = val;
  hd.append(l, v);
  const tr = document.createElement('div'); tr.className = 'g-stat-track';
  const fl = document.createElement('div'); fl.className = 'g-stat-fill ' + cls; fl.style.width = `${clamp(pct, 5, 100)}%`;
  tr.appendChild(fl); row.append(hd, tr); return row;
}

function renderGaragePanel() {
  const spec = Data.getCarById(garageCarId);
  const cfg = save.cars[garageCarId];
  const eff = Data.computeEffectiveStats(spec, cfg);
  const unlocked = save.unlocked.includes(garageCarId);
  elGarageTitle.textContent = spec.name;
  elGarageDesc.textContent = spec.desc;
  elGarageAction.textContent = unlocked ? 'انطلق بهذه السيارة' : `فتح السيارة (${spec.price} كوينز)`;
  elGarageAction.classList.toggle('buy', !unlocked);
  document.querySelectorAll('#garage-tabs .g-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === garageTab));
  clearEl(elGarageBody);

  if (garageTab === 'stats') {
    elGarageBody.append(
      makeStatBar('السرعة القصوى', `${eff.topSpeed} (+${eff.nitroBonus}) كم/س`, eff.barSpeed, 'c-cyan'),
      makeStatBar('التسارع 0-100', `${eff.zeroTo100} ث`, eff.barAccel, 'c-amber'),
      makeStatBar('الثبات والتحكم', `${Math.round(eff.barGrip)}%`, eff.barGrip, 'c-green'),
      makeStatBar('سعة وقوة النيترو', `${eff.nitroMax}%`, eff.barNitro, 'c-purple')
    );
  } else if (garageTab === 'upgrades') {
    Data.UPGRADE_DEFS.forEach(def => {
      const lvl = cfg.upgrades[def.key], max = lvl >= def.maxLevel, cost = Data.getUpgradeCost(def, lvl);
      const card = document.createElement('div'); card.className = 'g-up-card';
      const info = document.createElement('div'); info.className = 'g-up-info';
      const n = document.createElement('div'); n.className = 'g-up-name'; n.textContent = def.name;
      const d = document.createElement('div'); d.className = 'g-up-desc'; d.textContent = def.desc;
      const pips = document.createElement('div'); pips.className = 'g-pips';
      for (let i = 0; i < def.maxLevel; i++) { const p = document.createElement('span'); p.className = 'g-pip' + (i < lvl ? ' on' : ''); pips.appendChild(p); }
      info.append(n, d, pips);
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'g-up-btn' + (max ? ' max' : '');
      btn.textContent = max ? 'الأقصى' : String(cost); btn.disabled = max || !unlocked;
      btn.addEventListener('click', () => {
        if (!unlocked || max) return;
        if (save.coins < cost) { showToast('لا توجد كوينز كافية!'); return; }
        save.coins -= cost; cfg.upgrades[def.key] = lvl + 1; Data.persistSave(save); syncCoinsAndRankUI();
        AudioSys.playPickupChime(); triggerHaptic(22); showToast(`تمت ترقية ${def.name}`); renderGarage();
      });
      card.append(info, btn); elGarageBody.appendChild(card);
    });
  } else {
    const lbl = (t) => { const e = document.createElement('div'); e.className = 'g-custom-label'; e.textContent = t; return e; };
    elGarageBody.appendChild(lbl('لون الهيكل'));
    const pRow = document.createElement('div'); pRow.className = 'g-swatch-row';
    Data.CAR_PAINTS.forEach(p => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'g-swatch' + (cfg.paint === p.id ? ' active' : '');
      b.style.background = p.css; b.title = p.name;
      b.addEventListener('click', () => { cfg.paint = p.id; Data.persistSave(save); applyActiveCarTuning(); renderGaragePanel(); });
      pRow.appendChild(b);
    });
    elGarageBody.appendChild(pRow);

    elGarageBody.appendChild(lbl('لون الجنوط'));
    const rRow = document.createElement('div'); rRow.className = 'g-opt-row';
    Data.RIM_COLORS.forEach(r => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'seg-btn' + (cfg.rim === r.id ? ' active' : '');
      b.textContent = r.name;
      b.addEventListener('click', () => { cfg.rim = r.id; Data.persistSave(save); applyActiveCarTuning(); renderGaragePanel(); });
      rRow.appendChild(b);
    });
    elGarageBody.appendChild(rRow);

    elGarageBody.appendChild(lbl('إضاءة النيون السفلية'));
    const nRow = document.createElement('div'); nRow.className = 'g-swatch-row';
    Data.NEON_COLORS.forEach(n => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'g-swatch' + (cfg.neon === n.id ? ' active' : '');
      b.style.background = n.css; b.title = n.name;
      b.addEventListener('click', () => { cfg.neon = n.id; Data.persistSave(save); applyActiveCarTuning(); renderGaragePanel(); });
      nRow.appendChild(b);
    });
    elGarageBody.appendChild(nRow);
  }
}

function renderGarage() { renderGarageCarList(); renderGaragePanel(); syncCoinsAndRankUI(); }

function openGarage() {
  AudioSys.init(); resetAllInputs(); Data.persistSave(save);
  garageCarId = save.selectedCar; state.screen = 'garage';
  elStart.classList.add('hidden'); elHudTop.classList.add('hidden'); elHudBottom.classList.add('hidden'); elTouch.classList.add('hidden'); elMinimapWrap.classList.add('hidden');
  elRaceStandings.classList.remove('show'); elQuickChat.classList.remove('show'); elCountdown.classList.remove('show');
  elModalFinish.classList.remove('open'); elGarage.classList.add('open');
  renderGarage(); swapActiveCarModel();
}
function closeGarageToStart() {
  elGarage.classList.remove('open'); state.screen = 'start'; elStart.classList.remove('hidden');
  syncCoinsAndRankUI(); swapActiveCarModel();
}

document.querySelectorAll('#garage-tabs .g-tab').forEach(t => t.addEventListener('click', () => { garageTab = t.dataset.tab; renderGaragePanel(); }));
elGarageAction.addEventListener('click', () => {
  AudioSys.init();
  const spec = Data.getCarById(garageCarId);
  if (!save.unlocked.includes(spec.id)) {
    if (save.coins < spec.price) { showToast(`تحتاج إلى ${spec.price - save.coins} كوينز إضافية!`); return; }
    save.coins -= spec.price; save.unlocked.push(spec.id); save.selectedCar = spec.id; Data.persistSave(save);
    AudioSys.playFinishFanfare(); triggerHaptic([30, 20, 45]); showToast(`تم فتح ${spec.name}!`, true); renderGarage(); return;
  }
  save.selectedCar = spec.id; Data.persistSave(save);
  elGarage.classList.remove('open'); startGame(); resetRun();
});
document.getElementById('btn-open-garage').addEventListener('click', openGarage);
document.getElementById('btn-garage-back').addEventListener('click', closeGarageToStart);
document.getElementById('btn-hud-garage').addEventListener('click', openGarage);

// Import local GLB preview
document.getElementById('input-glb').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  elLoadBanner.classList.add('show'); elLoadText.textContent = `جاري استيراد ${file.name}...`;
  try {
    const rig = await importCustomGlbFile(file, getActiveSpec());
    while (playerCarPivot.children.length) playerCarPivot.remove(playerCarPivot.children[0]);
    playerCarPivot.add(rig.root); activeRig = rig; applyActiveCarTuning();
    elFallbackNote.classList.remove('show');
    showToast(`تم تحميل ${file.name} بنجاح!`);
  } catch (_) {
    showToast('تعذّر قراءة ملف GLB');
  }
  elLoadBanner.classList.remove('show');
});

elGarage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.garage-sidebar,.garage-right-panel,.garage-top,#fallback-glb-note')) return;
  garageDragging = true; garagePointerId = e.pointerId; garageDragX = e.clientX;
});
window.addEventListener('pointermove', (e) => { if (!garageDragging || e.pointerId !== garagePointerId) return; garageYaw -= (e.clientX - garageDragX) * 0.009; garageDragX = e.clientX; });
window.addEventListener('pointerup', (e) => { if (e.pointerId === garagePointerId) { garageDragging = false; garagePointerId = null; } });

/* -------------------------------------------------------------------
   14. DAILY MISSIONS, AUDIO STUDIO, SETTINGS & FINISH PODIUM
------------------------------------------------------------------- */
function renderMissions() {
  const body = document.getElementById('missions-body');
  clearEl(body);
  const rk = Data.getRankFromXp(save.xp);
  const rkBox = document.createElement('div'); rkBox.className = 'g-info-chip';
  rkBox.textContent = `رتبة السائق: ${rk.level} — ${rk.title} (${rk.xp} / ${rk.nextXp} XP)`;
  body.appendChild(rkBox);

  save.missions.forEach(m => {
    const card = document.createElement('div'); card.className = 'g-up-card';
    const info = document.createElement('div'); info.className = 'g-up-info';
    const t = document.createElement('div'); t.className = 'g-up-name'; t.textContent = m.title;
    const d = document.createElement('div'); d.className = 'g-up-desc'; d.textContent = `${Math.floor(m.progress)} / ${m.target} • المكافأة: ${m.reward} كوينز + ${m.xp} XP`;
    info.append(t, d);
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'g-up-btn' + (m.claimed ? ' max' : '');
    const done = m.progress >= m.target;
    btn.textContent = m.claimed ? 'تم' : (done ? 'استلم!' : 'جاري');
    btn.disabled = !done || m.claimed;
    btn.addEventListener('click', () => {
      if (!done || m.claimed) return;
      m.claimed = true; addCoins(m.reward); addXp(m.xp); Data.persistSave(save);
      AudioSys.playFinishFanfare(); renderMissions();
    });
    card.append(info, btn); body.appendChild(card);
  });
}
document.getElementById('btn-open-missions').addEventListener('click', () => { renderMissions(); elModalMissions.classList.add('open'); });
document.getElementById('btn-close-missions').addEventListener('click', () => elModalMissions.classList.remove('open'));
elModalMissions.addEventListener('click', (e) => { if (e.target === elModalMissions) elModalMissions.classList.remove('open'); });

// Audio Studio
const elSfxSlider = document.getElementById('slider-sfx'), elMusicSlider = document.getElementById('slider-music');
const elSfxPct = document.getElementById('sfx-pct'), elMusicPct = document.getElementById('music-pct');
function syncAudioUI() {
  document.querySelectorAll('#sound-profile-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.profile === save.soundProfile));
  document.querySelectorAll('#music-genre-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.genre === save.musicGenre));
  elSfxSlider.value = Math.round(save.sfxVolume * 100); elSfxPct.textContent = `${elSfxSlider.value}%`;
  elMusicSlider.value = Math.round(save.musicVolume * 100); elMusicPct.textContent = `${elMusicSlider.value}%`;
}
AudioSys.setSfxVolume(save.sfxVolume); AudioSys.setMusicVolume(save.musicVolume); AudioSys.setMusicGenre(save.musicGenre); syncAudioUI();
document.getElementById('btn-open-audio').addEventListener('click', () => { AudioSys.init(); syncAudioUI(); elModalAudio.classList.add('open'); });
document.getElementById('btn-garage-audio').addEventListener('click', () => { AudioSys.init(); syncAudioUI(); elModalAudio.classList.add('open'); });
document.getElementById('btn-close-audio').addEventListener('click', () => elModalAudio.classList.remove('open'));
elModalAudio.addEventListener('click', (e) => { if (e.target === elModalAudio) elModalAudio.classList.remove('open'); });
document.querySelectorAll('#sound-profile-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  AudioSys.init(); save.soundProfile = b.dataset.profile; Data.persistSave(save); syncAudioUI(); AudioSys.playBackfirePop(0.75);
}));
document.querySelectorAll('#music-genre-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  AudioSys.init(); save.musicGenre = b.dataset.genre; Data.persistSave(save); AudioSys.setMusicGenre(save.musicGenre); syncAudioUI();
}));
elSfxSlider.addEventListener('input', () => { save.sfxVolume = elSfxSlider.value / 100; AudioSys.setSfxVolume(save.sfxVolume); elSfxPct.textContent = `${elSfxSlider.value}%`; Data.persistSave(save); });
elMusicSlider.addEventListener('input', () => { save.musicVolume = elMusicSlider.value / 100; AudioSys.setMusicVolume(save.musicVolume); elMusicPct.textContent = `${elMusicSlider.value}%`; Data.persistSave(save); });
document.getElementById('input-mp3').addEventListener('change', (e) => {
  const f = e.target.files?.[0]; if (!f) return; AudioSys.init();
  const n = AudioSys.loadCustomAudioFile(f); if (n) { save.musicGenre = 'custom'; document.getElementById('mp3-file-label').textContent = `تم التحميل: ${n}`; syncAudioUI(); }
});

// Settings
const elBtnVib = document.getElementById('btn-toggle-vibrate'), elBtnHard = document.getElementById('btn-toggle-hardcore'), elBtnFs = document.getElementById('btn-toggle-fullscreen'), elBtnPerf = document.getElementById('btn-toggle-perf');
const syncToggles = () => {
  elBtnVib.textContent = save.vibration ? 'مفعّل' : 'مغلق'; elBtnVib.classList.toggle('on', save.vibration);
  elBtnHard.textContent = save.hardcore ? 'مفعّل' : 'مغلق'; elBtnHard.classList.toggle('on', save.hardcore);
  elBtnPerf.textContent = save.showPerfHud ? 'مفعّل' : 'مغلق'; elBtnPerf.classList.toggle('on', save.showPerfHud);
  elPerfHud.classList.toggle('show', !!save.showPerfHud);
  const fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
  elBtnFs.textContent = fs ? 'مفعّل' : 'تفعيل'; elBtnFs.classList.toggle('on', fs);
  document.querySelectorAll('#gfx-quality-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.gfx === save.gfxQuality));
};
syncToggles();
document.querySelectorAll('#gfx-quality-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  applyGraphicsQuality(b.dataset.gfx);
  showToast(`جودة الرسوميات: ${b.textContent}`);
}));
elBtnPerf.addEventListener('click', () => { save.showPerfHud = !save.showPerfHud; Data.persistSave(save); syncToggles(); });
elBtnVib.addEventListener('click', () => { save.vibration = !save.vibration; Data.persistSave(save); syncToggles(); if (save.vibration) triggerHaptic(20); });
elBtnHard.addEventListener('click', () => { save.hardcore = !save.hardcore; Data.persistSave(save); syncToggles(); });
elBtnFs.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(()=>{});
  else { document.documentElement.requestFullscreen?.({ navigationUI:'hide' }).catch(()=>{}); screen.orientation?.lock?.('landscape').catch(()=>{}); }
  setTimeout(syncToggles, 180);
});
document.getElementById('btn-settings').addEventListener('click', () => { resetAllInputs(); syncToggles(); elModalSettings.classList.add('open'); });
document.getElementById('btn-start-settings').addEventListener('click', () => { resetAllInputs(); syncToggles(); elModalSettings.classList.add('open'); });
document.getElementById('btn-close-settings').addEventListener('click', () => elModalSettings.classList.remove('open'));
elModalSettings.addEventListener('click', (e) => { if (e.target === elModalSettings) elModalSettings.classList.remove('open'); });

// Finish podium modal buttons (returns to SAME connected room in Multiplayer!)
document.getElementById('btn-finish-retry').addEventListener('click', () => {
  elModalFinish.classList.remove('open');
  if (Net.getTransport() !== 'solo' && Net.isConnected()) {
    if (Net.isHost()) Net.sendBackToLobby();
    openLobbyModal(Net.getTransport());
  } else {
    launchRaceWithSeed({ seed: Net.makeSeed(), settings: { env: save.env, timeOfDay: save.timeOfDay, mode: save.mode, hardcore: save.hardcore, fillWithBots: true, aiDifficulty: save.aiDifficulty }, players: Net.getPlayersList(), startAt: Date.now() + 3100 });
  }
});
document.getElementById('btn-finish-garage').addEventListener('click', () => {
  elModalFinish.classList.remove('open');
  if (Net.getTransport() !== 'solo') Net.disconnect();
  openGarage();
});

/* -------------------------------------------------------------------
   15. CONTROLS, GYRO & RESIZE
------------------------------------------------------------------- */
function resetAllInputs() {
  Object.keys(state.keys).forEach(k => state.keys[k] = false);
  Object.keys(state.touch).forEach(k => state.touch[k] = false);
  state.wheelSteer = 0; state.gyroSteer = 0; wheelPointerId = null;
  elVirtualWheel.classList.remove('active'); elVirtualWheel.style.transform = 'rotate(0deg)';
  document.querySelectorAll('.t-btn.pressed').forEach(b => b.classList.remove('pressed'));
}
window.addEventListener('blur', resetAllInputs);
let loopPaused = false;
let rafId = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetAllInputs();
    loopPaused = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  } else {
    loopPaused = false;
    lastTs = performance.now();
    if (!rafId) rafId = requestAnimationFrame(frame);
  }
});

function onOrient(e) {
  const ang = screen.orientation?.angle ?? window.orientation ?? 90;
  state.gyroRaw = ang === 90 ? (e.beta || 0) : (ang === -90 || ang === 270 ? -(e.beta || 0) : (e.gamma || 0));
}
async function setControlMode(mode, notify = true) {
  if (mode === 'gyro' && !state.gyroListening) {
    try {
      if (typeof DeviceOrientationEvent?.requestPermission === 'function') {
        const p = await DeviceOrientationEvent.requestPermission();
        if (p !== 'granted') mode = 'buttons';
      }
      if (mode === 'gyro') { window.addEventListener('deviceorientation', onOrient, true); state.gyroListening = true; state.gyroZero = state.gyroRaw; }
    } catch (_) { mode = 'buttons'; }
  }
  save.controlMode = mode; Data.persistSave(save);
  elTouch.setAttribute('data-control', mode);
  elGyroHint.style.display = mode === 'gyro' ? 'block' : 'none';
  document.querySelectorAll('#ctrl-mode-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  if (notify) showToast('تم تحديث طريقة التحكم');
}
setControlMode(save.controlMode === 'gyro' ? 'buttons' : save.controlMode, false);
document.querySelectorAll('#ctrl-mode-group .seg-btn').forEach(b => b.addEventListener('click', () => setControlMode(b.dataset.mode, true)));
document.getElementById('btn-gyro-cal').addEventListener('click', () => { state.gyroZero = state.gyroRaw; triggerHaptic(16); showToast('تمت المعايرة'); });

function setKey(code, p) {
  switch (code) {
    case 'ArrowUp': case 'KeyW': state.keys.up = p; return true;
    case 'ArrowDown': case 'KeyS': state.keys.down = p; return true;
    case 'ArrowLeft': case 'KeyA': state.keys.left = p; return true;
    case 'ArrowRight': case 'KeyD': state.keys.right = p; return true;
    case 'Space': state.keys.nitro = p; return true;
    case 'ShiftLeft': case 'ShiftRight': case 'KeyX': state.keys.drift = p; return true;
    default: return false;
  }
}
window.addEventListener('keydown', e => {
  if (e.code === 'KeyH' && state.screen === 'race') { AudioSys.init(); AudioSys.playHorn(); if (Net.getTransport() !== 'solo') { Net.sendHorn(); showToast('📯 بوق!'); } return; }
  if (e.code === 'KeyC' && state.screen === 'race') { state.camMode = (state.camMode + 1) % 3; return; }
  if (e.code === 'KeyR' && state.screen === 'race' && Net.getTransport() === 'solo') { restartSoloRace(); return; }
  if (e.code === 'KeyM') { document.getElementById('btn-mute').click(); return; }
  if (e.code === 'Escape') { elModalAudio.classList.remove('open'); elModalSettings.classList.remove('open'); elModalMissions.classList.remove('open'); elModalIos.classList.remove('open'); return; }
  if (setKey(e.code, true)) { if (state.screen === 'race') e.preventDefault(); AudioSys.init(); }
});
window.addEventListener('keyup', e => setKey(e.code, false));

function bindTouchBtn(id, field) {
  const el = document.getElementById(id); if (!el) return;
  const on = e => { e.preventDefault(); AudioSys.init(); state.touch[field] = true; el.classList.add('pressed'); try { el.setPointerCapture(e.pointerId); } catch (_) {} };
  const off = e => { if (e) e.preventDefault(); state.touch[field] = false; el.classList.remove('pressed'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
}
bindTouchBtn('tc-left','left'); bindTouchBtn('tc-right','right'); bindTouchBtn('tc-gas','up');
bindTouchBtn('tc-brake','down'); bindTouchBtn('tc-nitro','nitro'); bindTouchBtn('tc-drift','drift');
document.getElementById('tc-horn').addEventListener('pointerdown', (e) => {
  e.preventDefault(); AudioSys.init(); AudioSys.playHorn(); triggerHaptic(18);
  if (Net.getTransport() !== 'solo' && Net.isConnected()) { Net.sendHorn(); showToast('📯 بوق!'); }
});

let wheelPointerId = null, wCX = 0, wCY = 0, wSA = 0;
elVirtualWheel.addEventListener('pointerdown', e => {
  e.preventDefault(); AudioSys.init(); wheelPointerId = e.pointerId;
  const r = elVirtualWheel.getBoundingClientRect(); wCX = r.left + r.width/2; wCY = r.top + r.height/2;
  wSA = Math.atan2(e.clientY - wCY, e.clientX - wCX); elVirtualWheel.classList.add('active');
  try { elVirtualWheel.setPointerCapture(e.pointerId); } catch (_) {}
});
elVirtualWheel.addEventListener('pointermove', e => {
  if (wheelPointerId !== e.pointerId) return;
  let d = Math.atan2(e.clientY - wCY, e.clientX - wCX) - wSA;
  while (d > Math.PI) d -= Math.PI*2; while (d < -Math.PI) d += Math.PI*2;
  state.wheelSteer = clamp(d / (Math.PI * 0.42), -1, 1);
  elVirtualWheel.style.transform = `rotate(${(state.wheelSteer * 85).toFixed(1)}deg)`;
});
const relWheel = () => { wheelPointerId = null; state.wheelSteer = 0; elVirtualWheel.classList.remove('active'); elVirtualWheel.style.transform = 'rotate(0deg)'; };
elVirtualWheel.addEventListener('pointerup', relWheel); elVirtualWheel.addEventListener('pointercancel', relWheel);

document.getElementById('btn-camera').addEventListener('click', () => { AudioSys.init(); state.camMode = (state.camMode + 1) % 3; showToast(['خلف السيارة', 'قمرة القيادة', 'منخفضة'][state.camMode]); });
function restartSoloRace() {
  launchRaceWithSeed({
    seed: Net.makeSeed(),
    settings: { env: save.env, timeOfDay: save.timeOfDay, mode: save.mode, hardcore: save.hardcore, fillWithBots: true, aiDifficulty: save.aiDifficulty },
    players: Net.getPlayersList(),
    startAt: Date.now() + 3100,
  });
}
document.getElementById('btn-restart').addEventListener('click', () => {
  if (Net.getTransport() === 'solo') restartSoloRace();
  else { showToast('لا يمكن إعادة السباق الجماعي أثناء التشغيل — انتظر خط النهاية'); }
});
document.getElementById('btn-mute').addEventListener('click', () => {
  AudioSys.init(); const m = AudioSys.toggleMute();
  document.getElementById('icon-vol-on').style.display = m ? 'none' : '';
  document.getElementById('icon-vol-off').style.display = m ? '' : 'none';
  document.getElementById('btn-mute').classList.toggle('muted', m);
});
document.getElementById('btn-start').addEventListener('click', () => {
  Net.setSoloMode();
  launchRaceWithSeed({ seed: Net.makeSeed(), settings: { env: save.env, timeOfDay: save.timeOfDay, mode: save.mode, hardcore: save.hardcore, fillWithBots: true, aiDifficulty: save.aiDifficulty }, players: Net.getPlayersList(), startAt: Date.now() + 3100 });
});

// Stage 4 Start Screen 3-Mode Cards & AI Difficulty
function syncAiDiffUI() {
  document.querySelectorAll('#ai-diff-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.diff === save.aiDifficulty));
}
syncAiDiffUI();
document.querySelectorAll('#ai-diff-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  save.aiDifficulty = b.dataset.diff; Data.persistSave(save); syncAiDiffUI();
}));
document.getElementById('btn-play-solo').addEventListener('click', () => {
  AudioSys.init(); Net.setSoloMode();
  launchRaceWithSeed({ seed: Net.makeSeed(), settings: { env: save.env, timeOfDay: save.timeOfDay, mode: save.mode, hardcore: save.hardcore, fillWithBots: true, aiDifficulty: save.aiDifficulty }, players: Net.getPlayersList(), startAt: Date.now() + 3100 });
});
document.getElementById('btn-play-lan').addEventListener('click', () => { AudioSys.init(); openLobbyModal('lan'); });
document.getElementById('btn-play-online').addEventListener('click', () => { AudioSys.init(); openLobbyModal('online'); });

// Quick Chat Reactions Bar
document.querySelectorAll('#quick-chat-bar .qc-btn').forEach(btn => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); AudioSys.init();
    const emoji = btn.dataset.emoji || '';
    const msg = btn.dataset.msg || '';
    const txt = (emoji + ' ' + msg).trim();
    if (Net.getTransport() !== 'solo' && Net.isConnected()) {
      Net.sendChat(msg, emoji);
    }
    showToast(`أنت: ${txt}`);
    triggerHaptic(12);
  });
});

function startGame() {
  AudioSys.init();
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(()=>{});
  screen.orientation?.lock?.('landscape').catch(()=>{});
  state.screen = 'race';
  elCarBadge.textContent = getActiveSpec().shortName;
  elStart.classList.add('hidden'); elGarage.classList.remove('open'); elModalFinish.classList.remove('open'); elModalLobby.classList.remove('open');
  elHudTop.classList.remove('hidden'); elHudBottom.classList.remove('hidden'); elTouch.classList.remove('hidden'); elMinimapWrap.classList.remove('hidden');
  elRaceStandings.classList.add('show');
  elQuickChat.classList.toggle('show', Net.getTransport() !== 'solo');
  applyEnvironmentAndTime(); applyActiveCarTuning(); syncCoinsAndRankUI();
}

function launchRaceWithSeed(payload) {
  if (payload && payload.settings) {
    save.env = payload.settings.env || save.env;
    save.timeOfDay = payload.settings.timeOfDay || save.timeOfDay;
    save.mode = payload.settings.mode || save.mode;
    if (typeof payload.settings.hardcore === 'boolean') save.hardcore = payload.settings.hardcore;
    syncStartSelectors();
  }
  state.raceSeed = (payload && payload.seed) || Net.makeSeed();
  state.raceRng = Net.createRng(state.raceSeed);
  state.seededTurns = buildSeededTurns(state.raceSeed);
  state.seededTurnIdx = 0;

  startGame();
  resetRun();
  setupRaceParticipants(
    payload?.players || Net.getPlayersList(),
    payload?.settings?.fillWithBots !== false,
    payload?.settings?.aiDifficulty || save.aiDifficulty
  );
  // Synchronized 3-2-1-GO! Countdown
  state.countdownActive = true;
  state.countdownEndAt = payload?.startAt || (Date.now() + 3100);
  state.lastCdSec = -1;
  elCountdown.classList.add('show');
}

function resetRun() {
  resetAllInputs(); Data.persistSave(save);
  const eff = getEffectiveStats();
  state.timeScale = 1.0; state.elapsedRun = 0; state.distanceM = 0; state.speedKmh = 0; state.bestSpeedRun = 0;
  state.coinsRun = 0; state.coinDistAccum = 0; state.xpRun = 0; state.rpm = 950; state.gear = 1;
  state.nitroMax = eff.nitroMax; state.nitro = eff.nitroMax; state.nitroActive = state.prevNitroActive = false;
  state.driftActive = state.prevDriftActive = false; state.driftScore = 0; state.driftCombo = 1; state.driftTimer = 0; state.driftTotalScore = 0;
  state.carX = 0; state.carY = 0; state.carVy = 0; state.carVx = 0; state.carYaw = 0; state.carRoll = 0; state.carPitch = 0;
  state.suspY = 0; state.suspVy = 0; state.spinVel = 0; state.oilTimer = 0; state.smokeTimer = 0; state.invulnTimer = 0;
  state.lastCheckpointDist = 0; state.nextCheckpointDist = CHECKPOINT_STEP; state.hitTopOnce = false;
  state.finishTriggered = false; state.finishDelayTimer = 0; state.fireworksDone = false;
  state.curveAmp = 0; state.targetCurve = 0; state.turnTimer = 2.8; state.turnWarnText = ''; state.ghostRecord = []; state.ghostRecTimer = 0;
  state.finishTimeSelf = 0; state.netSendTimer = 0; state.netPeerBumpCooldown = 0; state.seededTurnIdx = 0;
  if (!state.raceSeed) { state.raceSeed = Net.makeSeed(); state.raceRng = Net.createRng(state.raceSeed); state.seededTurns = buildSeededTurns(state.raceSeed); }
  elTurnAlert.classList.remove('show');
  initEntities();
  showToast(`${getActiveMode().name} • ${getActiveEnv().name}`);
}

function respawnAtCheckpoint(reason) {
  if (save.hardcore) {
    showToast(`الوضع الصعب: ${reason} — إعادة من البداية!`, true);
    resetRun(); return;
  }
  state.distanceM = state.lastCheckpointDist;
  state.carX = 0; state.carVx = 0; state.carY = 0; state.carVy = 0; state.spinVel = 0;
  state.speedKmh = Math.min(state.speedKmh, 110);
  state.invulnTimer = 1.6; state.smokeTimer = 0;
  triggerHaptic([50, 30, 50]);
  showToast(`${reason} — عودة إلى آخر Checkpoint`);
}

let viewW = 1280, viewH = 720, dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r = gameRoot.getBoundingClientRect();
  viewW = Math.max(1, Math.round(r.width || window.innerWidth));
  viewH = Math.max(1, Math.round(r.height || window.innerHeight));
  renderer.setPixelRatio(dpr);
  renderer.setSize(viewW, viewH, false);
  camera.aspect = viewW / viewH; camera.updateProjectionMatrix();
  fxCanvas.width = Math.floor(viewW * dpr); fxCanvas.height = Math.floor(viewH * dpr);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

/* -------------------------------------------------------------------
   16. PHYSICS, COLLISIONS, RANDOM TURNS, PARTICLES & FINISH
------------------------------------------------------------------- */
function updateRandomTurns(dt) {
  if (save.mode !== 'random_turns') { elTurnAlert.classList.remove('show'); return; }
  const diffLevel = 1 + Math.floor(state.elapsedRun / 30) * 0.25;
  state.turnTimer -= dt;
  if (state.turnTimer <= 2.0 && state.turnTimer > 0 && !state.turnWarnText) {
    // Deterministic seeded turns so ALL friends face the exact same sharp turns!
    const tObj = state.seededTurns.length > 0
      ? state.seededTurns[state.seededTurnIdx % state.seededTurns.length]
      : { dir: 'left', curve: -0.35, text: 'يسار! يسار حاد!', arrow: '⬅️' };
    state.seededTurnIdx++;
    state.turnDir = tObj.dir;
    state.targetCurve = tObj.curve * diffLevel;
    state.turnWarnText = tObj.text;
    elTurnArrow.textContent = tObj.arrow;
    elTurnText.textContent = state.turnWarnText;
    elTurnAlert.classList.add('show');
    AudioSys.playNavCue(state.turnDir);
  }
  if (state.turnTimer <= 0) {
    state.turnTimer = Math.max(2.6, 5.2 - diffLevel * 0.5);
    state.turnWarnText = '';
    elTurnAlert.classList.remove('show');
  }
  state.curveAmp = lerp(state.curveAmp, state.targetCurve, clamp(dt * 1.4, 0, 1));
}

function updatePhysics(rawDt) {
  const dt = rawDt * state.timeScale;
  state.time += rawDt;
  if (state.wallCooldown > 0) state.wallCooldown -= rawDt;
  if (state.bumpCooldown > 0) state.bumpCooldown -= rawDt;
  if (state.netPeerBumpCooldown > 0) state.netPeerBumpCooldown -= rawDt;
  if (state.invulnTimer > 0) state.invulnTimer -= rawDt;
  if (state.oilTimer > 0) state.oilTimer -= dt;
  if (state.smokeTimer > 0) state.smokeTimer -= dt;
  if (state.toastTimer > 0) { state.toastTimer -= rawDt; if (state.toastTimer <= 0) elToast.classList.remove('show'); }

  if (state.screen === 'garage' && !garageDragging) garageYaw += rawDt * 0.32;

  const spec = getActiveSpec(), eff = getEffectiveStats(), env = getActiveEnv(), profile = getSoundProfile();

  if (state.screen === 'finish') {
    state.finishDelayTimer -= rawDt;
    if (state.finishDelayTimer <= 0 && !elModalFinish.classList.contains('open')) {
      showFinishModal();
    }
    state.speedKmh = lerp(state.speedKmh, 0, clamp(dt * 0.8, 0, 1));
    state.distanceM += (state.speedKmh / 3.6) * dt;
    updateRemotePeersAndAI(dt, state.speedKmh / 3.6);
    updateParticles(dt);
    AudioSys.update({ speedKmh: state.speedKmh, topSpeed: eff.topSpeed, rpm: 1400, throttle:0, braking:false, nitroActive:false, drifting:false, running:false, profile });
    return;
  }

  if (state.screen !== 'race') {
    AudioSys.update({ speedKmh:0, topSpeed:eff.topSpeed, rpm:950, throttle:0, braking:false, nitroActive:false, drifting:false, running:false, profile });
    updateParticles(rawDt);
    return;
  }

  // Synchronized Start Countdown (3 - 2 - 1 - انطلق!)
  if (state.countdownActive) {
    const remMs = state.countdownEndAt - Date.now();
    const sec = Math.ceil(remMs / 1000);
    if (remMs > 0) {
      if (sec !== state.lastCdSec && sec >= 1 && sec <= 3) {
        state.lastCdSec = sec;
        elCountdownNum.className = '';
        elCountdownNum.textContent = String(sec);
        // Restart pop animation cleanly
        void elCountdownNum.offsetWidth;
        elCountdownNum.style.animation = 'none';
        void elCountdownNum.offsetWidth;
        elCountdownNum.style.animation = '';
        AudioSys.playNavCue('right');
        triggerHaptic(18);
      }
      updateRemotePeersAndAI(rawDt, 0);
      updateParticles(rawDt);
      AudioSys.update({ speedKmh: 0, topSpeed: eff.topSpeed, rpm: 1900 + ((state.keys.up || state.touch.up) ? 2600 : 0), throttle: 0, braking: false, nitroActive: false, drifting: false, running: true, profile });
      return;
    } else {
      state.countdownActive = false;
      elCountdownNum.textContent = 'انطلق!';
      elCountdownNum.className = 'go';
      AudioSys.playCheckpointChime();
      triggerHaptic([35, 20, 45]);
      setTimeout(() => { elCountdown.classList.remove('show'); }, 650);
    }
  }

  state.elapsedRun += dt;
  updateRandomTurns(dt);

  const throttle = (state.keys.up || state.touch.up) ? 1 : 0;
  const braking  = (state.keys.down || state.touch.down) ? 1 : 0;
  const wantNitro = state.keys.nitro || state.touch.nitro;
  const wantDrift = state.keys.drift || state.touch.drift;
  let steerCmd = ((state.keys.right || state.touch.right) ? 1 : 0) - ((state.keys.left || state.touch.left) ? 1 : 0);
  if (save.controlMode === 'wheel' && Math.abs(state.wheelSteer) > 0.02) steerCmd = state.wheelSteer;
  else if (save.controlMode === 'gyro') {
    const diff = state.gyroRaw - state.gyroZero;
    state.gyroSteer = lerp(state.gyroSteer, clamp(Math.abs(diff) < 2.2 ? 0 : (diff - Math.sign(diff)*2.2)/20, -1, 1), clamp(dt*9,0,1));
    elGyroDot.style.left = `${(50 + state.gyroSteer * 42).toFixed(1)}%`;
    if (steerCmd === 0) steerCmd = state.gyroSteer;
  }

  const canNitro = wantNitro && state.nitro > 1.5 && !braking;
  state.nitroActive = canNitro;
  if (canNitro && !state.prevNitroActive) { triggerHaptic(32); state.nitroKick = 1.0; }
  state.prevNitroActive = canNitro;
  state.nitroKick = lerp(state.nitroKick, 0, clamp(dt * 7, 0, 1));
  state.nitroIntensity = lerp(state.nitroIntensity, canNitro ? 1 : 0, clamp(dt * 12, 0, 1));

  // Surface Grip (asphalt / sand / rain -20% / ice / oil slick)
  const onOffroad = Math.abs(state.carX) > ROAD_HALF_W - 1.2;
  let surfaceGrip = env.gripMult * (onOffroad ? spec.sandGrip : 1.0);
  if (state.oilTimer > 0) surfaceGrip *= 0.42;

  const isDrifting = (wantDrift || (env.id === 'ice' && Math.abs(steerCmd) > 0.5)) && state.speedKmh > 58 && Math.abs(steerCmd) > 0.08 && state.carY < 0.08;
  state.driftActive = isDrifting;
  if (isDrifting && !state.prevDriftActive) triggerHaptic(18);
  state.prevDriftActive = isDrifting;

  if (isDrifting) {
    state.driftTimer += dt;
    state.driftCombo = state.driftTimer > 5 ? 5 : (state.driftTimer > 2.8 ? 3 : (state.driftTimer > 1.1 ? 2 : 1));
    const pts = Math.round(dt * state.speedKmh * 1.1 * state.driftCombo);
    state.driftScore += pts; state.driftTotalScore += pts;
    state.coinDistAccum += dt * (save.mode === 'drift' ? 1.8 : 0.6) * state.driftCombo;
    if (Math.random() < 0.06) updateMission('drift', 1);
  } else if (state.driftScore > 0) {
    if (save.mode === 'drift' && state.driftScore > 120) addCoins(Math.min(120, Math.round(state.driftScore / 45)));
    state.driftScore = 0; state.driftTimer = 0; state.driftCombo = 1;
  }

  state.nitroMax = eff.nitroMax;
  if (canNitro) state.nitro = Math.max(0, state.nitro - dt * 15);
  else state.nitro = Math.min(state.nitroMax, state.nitro + dt * (2.6 + (isDrifting ? 18 : 0) + (state.slipstream ? 14 : 0) + (braking && state.speedKmh > 60 ? 9 : 0)) * eff.nitroRegenMult);

  let vMs = state.speedKmh / 3.6;
  const maxNatMs = eff.topSpeed / 3.6;
  const maxNitMs = (eff.topSpeed + eff.nitroBonus) / 3.6;
  const targetMaxMs = canNitro ? maxNitMs : (state.slipstream ? maxNatMs + 16 / 3.6 : maxNatMs);
  const baseAccel = (27.78 / eff.zeroTo100) * spec.launchBoost * eff.accelMult;
  let accel = 0;

  if (throttle && !braking) {
    const ratio = clamp(vMs / maxNatMs, 0, 1.15);
    accel = baseAccel * Math.max(0.14, 1.18 - Math.pow(ratio, 1.55) * 0.96);
    if (state.slipstream) accel *= 1.15;
    if (vMs >= targetMaxMs && !canNitro) accel = -Math.max(0, (vMs - targetMaxMs) * 2.2);
  } else if (!canNitro) {
    accel = -1.8 - Math.pow(vMs / Math.max(maxNatMs, 40), 1.7) * 9.5;
  }
  if (canNitro) {
    accel = Math.max(accel, baseAccel * 0.42) * 1.35 + (3.6 + eff.nitroBonus / 20);
    if (vMs > maxNitMs) accel = -(vMs - maxNitMs) * 4.5;
  }
  if (braking) accel -= eff.brakePower * 0.46 * Math.max(0.55, surfaceGrip) + vMs * 0.16;
  if (isDrifting) accel -= 2.0;
  if (state.shiftTimer > 0) { state.shiftTimer -= dt; if (accel > 0) accel *= 0.30; }

  vMs = clamp(vMs + accel * dt, 0, maxNitMs);
  state.speedKmh = vMs * 3.6;
  if (state.speedKmh > state.bestSpeedRun) state.bestSpeedRun = state.speedKmh;
  if (state.speedKmh > save.bestSpeedAll) save.bestSpeedAll = state.speedKmh;

  const deltaDist = vMs * dt;
  state.distanceM += deltaDist;
  state.wheelAngle -= deltaDist / (spec.bodyClass === 'suv' ? 0.41 : 0.35);
  updateMission('dist', deltaDist);

  // Passive coins from distance
  state.coinDistAccum += deltaDist / 90;
  if (state.coinDistAccum >= 1) { const g = Math.floor(state.coinDistAccum); state.coinDistAccum -= g; addCoins(g); }

  // Record Ghost sample every 0.25s
  state.ghostRecTimer += dt;
  if (state.ghostRecTimer >= 0.25 && state.ghostRecord.length < 1600) {
    state.ghostRecTimer = 0;
    state.ghostRecord.push([Number(state.distanceM.toFixed(1)), Number(state.carX.toFixed(2))]);
  }

  // Gearbox 6-8 speeds
  const gTable = Data.buildGearMaxTable(spec, eff.topSpeed);
  let targetGear = 1;
  for (let g = 1; g <= spec.gears; g++) { if (state.speedKmh <= gTable[g]) { targetGear = g; break; } targetGear = spec.gears; }
  if (targetGear !== state.gear && state.speedKmh > 10) {
    if (targetGear > state.gear) { state.shiftTimer = 0.065; AudioSys.playBackfirePop(0.5); triggerHaptic(14); }
    else { AudioSys.playBackfirePop(0.95); }
    state.gear = targetGear;
  }
  const gMin = state.gear === 1 ? 0 : gTable[state.gear - 1] * 0.72, gMax = gTable[state.gear];
  const targetRpm = state.speedKmh < 2 ? 950 + throttle * 2400 : clamp(2800 + clamp((state.speedKmh - gMin) / Math.max(gMax - gMin, 1), 0, 1) * 5600 + (canNitro ? 350 : 0), 950, 8800);
  state.rpm = lerp(state.rpm, targetRpm, clamp(dt * 12, 0, 1));

  // Steering + curve push + ice/oil long slide!
  const curvePush = (save.mode === 'random_turns' ? state.curveAmp : Math.sin(state.distanceM * 0.0065) * 0.02) * (state.speedKmh / 240) * 14;
  const latScale = (0.72 + smoothstep(0, 180, state.speedKmh) * 0.45) * (isDrifting ? 1.24 * spec.driftFactor : 1.0);
  const steerResp = clamp(dt * (isDrifting ? 4.8 : 9.0) * surfaceGrip, 0, 1);
  const targetVx = steerCmd * 10.2 * eff.grip * latScale - curvePush;
  state.carVx = lerp(state.carVx, targetVx, steerResp) + state.spinVel * dt * 8;
  state.spinVel = lerp(state.spinVel, 0, clamp(dt * 4.5, 0, 1));
  state.carX += state.carVx * dt;

  // Barrier collision + continuous sparks!
  const limX = ROAD_HALF_W - spec.halfWidth;
  if (Math.abs(state.carX) > limX) {
    const side = Math.sign(state.carX);
    const impact = Math.abs(state.carVx);
    state.carX = side * limX;
    state.carVx = -side * Math.max(1.8, impact * 0.45);
    state.speedKmh = Math.max(30, state.speedKmh * 0.94);
    spawnSparks(side * (ROAD_HALF_W - 0.1), 0.5, 0.2, 6);
    if (impact > 4.5 && state.wallCooldown <= 0) {
      state.wallCooldown = 0.45;
      AudioSys.playMetalCrash(clamp(impact / 12, 0.4, 1.0));
      triggerHaptic([45, 20, 30]);
      if (impact > 11.5 && state.invulnTimer <= 0) state.smokeTimer = 2.6;
    }
  }

  // Spring Suspension & Jump Air Time
  if (state.carY > 0 || state.carVy > 0) {
    state.airTime += dt;
    state.carVy -= 19.0 * dt;
    state.carY += state.carVy * dt;
    if (state.carY <= 0) {
      state.carY = 0; state.suspVy = -Math.min(4.2, Math.abs(state.carVy) * 0.35); state.carVy = 0;
      if (state.airTime > 0.35) {
        state.nitro = Math.min(state.nitroMax, state.nitro + 20);
        addCoins(30); addXp(25);
        AudioSys.playPickupChime(); triggerHaptic(26);
        showToast(`قفزة هوائية ${state.airTime.toFixed(1)}ث! +20% نيترو • +30 كوينز`);
      }
      state.airTime = 0;
    }
  }
  // Damped spring vertical bounce
  state.suspVy += (-state.suspY * 68 - state.suspVy * 9) * dt;
  state.suspY += state.suspVy * dt;

  // Chassis attitude
  state.steerInputVisual = lerp(state.steerInputVisual, steerCmd, clamp(dt * 10, 0, 1));
  state.carYaw = lerp(state.carYaw, -state.carVx * (isDrifting ? 0.025 : 0.009) + state.spinVel * 0.18, clamp(dt * 8, 0, 1));
  state.carRoll = lerp(state.carRoll, state.carVx * (isDrifting ? 0.009 : 0.005), clamp(dt * 8, 0, 1));
  const targetPitch = state.carY > 0.05 ? clamp(state.carVy * 0.032, -0.18, 0.24) : (braking ? -0.032 : (throttle || canNitro ? clamp(accel * 0.0024, 0, 0.034) : 0));
  state.carPitch = lerp(state.carPitch, targetPitch, clamp(dt * 9, 0, 1));
  state.brakingVisual = lerp(state.brakingVisual, braking ? 1 : 0, clamp(dt * 14, 0, 1));

  // Tire Dust / Rain Spray / Drift Smoke / Hood Damage Smoke
  if (state.carY < 0.1 && (isDrifting || env.id === 'rain' || (env.id === 'desert' && state.speedKmh > 90))) {
    const pCol = isDrifting ? [0.85, 0.88, 0.92] : (env.id === 'rain' ? [0.7, 0.86, 1.0] : [0.82, 0.62, 0.38]);
    if (Math.random() < 0.55) {
      [-0.85, 0.85].forEach(sx => spawnParticle(state.carX + sx, 0.18, 2.0, (Math.random()-0.5)*1.8, 0.8+Math.random()*1.4, 8+Math.random()*5, pCol[0], pCol[1], pCol[2], 0.55));
    }
  }
  if (state.smokeTimer > 0 && Math.random() < 0.6) {
    spawnParticle(state.carX + (Math.random()-0.5)*0.6, 1.05, -1.5, (Math.random()-0.5)*1.2, 2.2+Math.random()*1.5, 4, 0.35, 0.36, 0.4, 0.9);
  }

  // Update Rivals + Real Car-to-Car Collision Impulse + Radar + Near Miss + Slipstream
  let drafting = false, radarL = false, radarR = false;
  for (const r of rivals) {
    const relMs = vMs - r.speedKmh / 3.6;
    r.z += relMs * dt;
    r.x += r.vx * dt; r.vx = lerp(r.vx, 0, clamp(dt * 4, 0, 1));
    r.mesh.position.set(getCurveOffsetAt(-r.z) + r.x, 0, r.z);
    r.wheelAng -= (r.speedKmh / 3.6) * dt / 0.36;
    if (r.botCtrl) r.botCtrl.updateWheels(r.wheelAng);

    if (r.z > -16 && r.z < 5) {
      if (r.x < state.carX - 0.8 && Math.abs(r.x - state.carX) < 4.5) radarL = true;
      if (r.x > state.carX + 0.8 && Math.abs(r.x - state.carX) < 4.5) radarR = true;
    }
    if (-r.z > 5.5 && -r.z < 34 && Math.abs(r.x - state.carX) < 1.9 && state.speedKmh > 90) drafting = true;

    if (!r.passed && r.z > 2.4) {
      r.passed = true;
      if (Math.abs(r.x - state.carX) < 2.95 && state.speedKmh > 75) {
        state.nitro = Math.min(state.nitroMax, state.nitro + 18);
        addCoins(30); addXp(20); updateMission('drift', 1);
        AudioSys.playPickupChime(); triggerHaptic(18);
        showToast('تجاوز قريب! +18% نيترو • +30 كوينز');
      }
    }

    // Real Car-to-Car AABB Impulse Collision!
    if (state.invulnTimer <= 0 && state.carY < 1.0 && Math.abs(r.x - state.carX) < (spec.halfWidth + 0.92) && Math.abs(r.z) < 4.2 && state.bumpCooldown <= 0) {
      state.bumpCooldown = 0.42;
      const side = Math.sign(state.carX - r.x || 1);
      const relKmh = Math.abs(state.speedKmh - r.speedKmh);
      const severity = clamp(relKmh / 140, 0.35, 1.2);
      // Exchange momentum
      state.carVx += side * (6.5 + severity * 5.0);
      r.vx -= side * (6.0 + severity * 4.5);
      state.spinVel += side * (0.45 + severity * 0.55);
      state.speedKmh = Math.max(35, state.speedKmh * (1 - 0.14 * severity));
      state.shakePower = Math.max(state.shakePower, 1.3 * severity);
      spawnSparks((state.carX + r.x) * 0.5, 0.75, r.z * 0.5, 16);
      AudioSys.playMetalCrash(severity);
      triggerHaptic([60, 25, 40]);

      if (relKmh > 175) {
        state.smokeTimer = 3.0;
        respawnAtCheckpoint('تصادم عنيف!');
      } else {
        showToast('تصادم! فقدان سرعة');
      }
    }

    if (r.z > 32) {
      r.z = -240 - Math.random() * 140; r.lane = Math.floor(Math.random() * 5); r.x = LANES[r.lane]; r.vx = 0; r.passed = false;
      r.speedKmh = 115 + Math.random() * 95;
    } else if (r.z < -420) { r.z = -180 - Math.random() * 120; r.passed = false; }
  }
  state.slipstream = drafting;
  elRadarL.classList.toggle('active', radarL);
  elRadarR.classList.toggle('active', radarR);

  // Update Gold Coins
  for (const c of coinsList) {
    c.z += vMs * dt;
    c.mesh.visible = !c.collected;
    c.mesh.position.set(getCurveOffsetAt(-c.z) + c.x, 0.85, c.z);
    c.mesh.rotation.y += dt * 3.2;
    if (!c.collected && state.carY < 1.5 && Math.abs(c.x - state.carX) < 1.65 && Math.abs(c.z) < 2.5) {
      c.collected = true; addCoins(15); AudioSys.playPickupChime(); triggerHaptic(12);
    }
    if (c.z > 22) { c.z = -210 - Math.random() * 110; c.x = LANES[Math.floor(Math.random() * 5)]; c.collected = false; }
  }

  // Nitro Capsules
  for (const c of capsulesList) {
    c.z += vMs * dt; c.mesh.visible = !c.collected;
    c.mesh.position.set(getCurveOffsetAt(-c.z) + c.x, 0.95 + Math.sin(state.time * 4 + c.z) * 0.16, c.z);
    c.mesh.rotation.y += dt * 2.5;
    if (!c.collected && state.carY < 1.5 && Math.abs(c.x - state.carX) < 1.65 && Math.abs(c.z) < 2.5) {
      c.collected = true; state.nitro = Math.min(state.nitroMax, state.nitro + 32); addCoins(20);
      AudioSys.playPickupChime(); triggerHaptic(20); showToast('كبسولة نيترو! +32%');
    }
    if (c.z > 22) { c.z = -260 - Math.random() * 160; c.x = LANES[Math.floor(Math.random() * 5)]; c.collected = false; }
  }

  // Flying Cones
  for (const cn of conesList) {
    if (!cn.hit) {
      cn.z += vMs * dt;
      cn.mesh.position.set(getCurveOffsetAt(-cn.z) + cn.x, 0.48, cn.z);
      if (state.carY < 0.8 && Math.abs(cn.x - state.carX) < 1.4 && Math.abs(cn.z) < 2.4) {
        cn.hit = true; cn.vx = (cn.x - state.carX) * 6 + (Math.random() - 0.5) * 6;
        cn.vy = 9 + Math.random() * 5; cn.vz = -18; cn.rx = 8; cn.rz = 6;
        AudioSys.playConePop(); triggerHaptic(14);
      }
    } else {
      cn.vy -= 22 * dt; cn.x += cn.vx * dt; cn.y += cn.vy * dt; cn.z += (cn.vz + vMs) * dt;
      cn.mesh.position.set(getCurveOffsetAt(-cn.z) + cn.x, cn.y, cn.z);
      cn.mesh.rotation.x += cn.rx * dt; cn.mesh.rotation.z += cn.rz * dt;
    }
    if (cn.z > 26 || cn.y < -4) {
      cn.z = -240 - Math.random() * 140; cn.x = LANES[Math.floor(Math.random() * 5)]; cn.y = 0.48;
      cn.hit = false; cn.mesh.rotation.set(0, 0, 0);
    }
  }

  // Static Concrete Barrier Blocks
  for (const b of staticBlocks) {
    b.z += vMs * dt;
    b.mesh.position.set(getCurveOffsetAt(-b.z) + b.x, 0.62, b.z);
    if (!b.hit && state.invulnTimer <= 0 && state.carY < 1.2 && Math.abs(b.x - state.carX) < 2.15 && Math.abs(b.z) < 2.6) {
      b.hit = true; spawnSparks(state.carX, 0.7, 0, 22); AudioSys.playMetalCrash(1.1);
      state.smokeTimer = 3.0; respawnAtCheckpoint('اصطدام بحاجز إسمنتي!');
    }
    if (b.z > 26) { b.z = -280 - Math.random() * 150; b.x = LANES[Math.floor(Math.random() * 5)]; b.hit = false; }
  }

  // Launch Ramps, Boost Pads & Oil Slicks
  for (const rp of rampsList) {
    rp.z += vMs * dt; rp.mesh.position.set(getCurveOffsetAt(-rp.z) + rp.x, 0.55, rp.z);
    if (!rp.triggered && state.carY < 0.25 && Math.abs(rp.x - state.carX) < 1.65 && rp.z > -1.0 && rp.z < 3.5 && state.speedKmh > 80) {
      rp.triggered = true; state.carVy = clamp(state.speedKmh * 0.042, 6.2, 12.2); state.carY = 0.25; triggerHaptic(24);
    }
    if (rp.z > 30) { rp.z = -360 - Math.random() * 140; rp.x = LANES[Math.floor(Math.random() * 5)]; rp.triggered = false; }
  }
  for (const bp of boostPads) {
    bp.z += vMs * dt; bp.mesh.position.set(getCurveOffsetAt(-bp.z) + bp.x, 0.05, bp.z);
    if (!bp.triggered && state.carY < 0.2 && Math.abs(bp.x - state.carX) < 1.5 && Math.abs(bp.z) < 3.5) {
      bp.triggered = true; state.speedKmh = Math.min(eff.topSpeed + eff.nitroBonus, state.speedKmh + 42);
      state.nitro = Math.min(state.nitroMax, state.nitro + 12); AudioSys.playPickupChime(); triggerHaptic(22); showToast('شريط تسريع!');
    }
    if (bp.z > 26) { bp.z = -320 - Math.random() * 160; bp.x = LANES[Math.floor(Math.random() * 5)]; bp.triggered = false; }
  }
  for (const ol of oilSlicks) {
    ol.z += vMs * dt; ol.mesh.position.set(getCurveOffsetAt(-ol.z) + ol.x, 0.04, ol.z);
    if (state.carY < 0.15 && Math.abs(ol.x - state.carX) < 1.7 && Math.abs(ol.z) < 2.2) {
      state.oilTimer = 1.6; state.spinVel += (Math.random() > 0.5 ? 1 : -1) * 0.65;
    }
    if (ol.z > 26) { ol.z = -310 - Math.random() * 160; ol.x = LANES[Math.floor(Math.random() * 5)]; }
  }

  // Checkpoint Trigger
  if (state.distanceM >= state.nextCheckpointDist && state.nextCheckpointDist < FINISH_DIST) {
    state.lastCheckpointDist = state.nextCheckpointDist;
    state.nextCheckpointDist += CHECKPOINT_STEP;
    addCoins(50); addXp(40);
    AudioSys.playCheckpointChime();
    showToast(`Checkpoint! تم الحفظ • +50 كوينز`);
  }

  // Finish Gate + Slow-Motion Cinematic Finish + Fireworks!
  if (!state.finishTriggered && state.distanceM >= FINISH_DIST) {
    state.finishTriggered = true;
    state.finishTimeSelf = state.elapsedRun;
    state.screen = 'finish';
    state.timeScale = 0.25;
    state.finishDelayTimer = 2.8;
    Net.sendFinish(state.finishTimeSelf, state.bestSpeedRun);
    spawnFireworks(-10);
    AudioSys.playFinishFanfare();
    triggerHaptic([50, 30, 50, 30, 80]);
    const bonus = save.mode === 'drift' ? Math.round(state.driftTotalScore / 15) : 300;
    addCoins(bonus + 250);
    addXp(320);
    // Save ghost if fastest for this mode
    const prevBest = save.bestTimes[save.mode];
    if (!prevBest || state.elapsedRun < prevBest) {
      save.bestTimes[save.mode] = state.elapsedRun;
      save.ghosts[save.mode] = state.ghostRecord;
    }
    Data.persistSave(save);
    showToast('عبور خط النهاية! تصوير بطيء سينمائي...', true);
  }

  // Update Remote Friends + AI Competitors + Mutual Collisions
  updateRemotePeersAndAI(dt, vMs);

  // Send local car state at 20Hz during multiplayer races
  state.netSendTimer += rawDt;
  if (state.netSendTimer >= 0.05 && Net.getTransport() !== 'solo' && Net.isConnected()) {
    state.netSendTimer = 0;
    Net.sendState({
      s: Number(state.distanceM.toFixed(2)),
      x: Number(state.carX.toFixed(2)),
      y: Number(state.carY.toFixed(2)),
      sp: Number(state.speedKmh.toFixed(1)),
      yw: Number(state.carYaw.toFixed(3)),
      pt: Number(state.carPitch.toFixed(3)),
      rl: Number(state.carRoll.toFixed(3)),
      nt: state.nitroActive ? 1 : 0,
      bk: state.brakingVisual > 0.35 ? 1 : 0,
      dr: state.driftActive ? 1 : 0,
      gr: state.gear,
      fn: state.finishTriggered ? 1 : 0,
      ft: state.finishTimeSelf,
    });
  }

  state.shakePower = lerp(state.shakePower, smoothstep(eff.topSpeed * 0.68, eff.topSpeed + eff.nitroBonus, state.speedKmh) * (canNitro ? 1.15 : 0.65) + state.nitroKick * 0.9, clamp(dt * 8, 0, 1));

  updateParticles(dt);
  AudioSys.update({ speedKmh: state.speedKmh, topSpeed: eff.topSpeed, rpm: state.rpm, throttle, braking: !!braking, nitroActive: canNitro, drifting: isDrifting, running: true, profile });
}

function updateRemotePeersAndAI(dt, playerVMs) {
  const spec = getActiveSpec();
  const now = performance.now();

  remotePeers.forEach((p) => {
    if (p.bumpCd > 0) p.bumpCd -= dt;
    if (p.chatTimer > 0) {
      p.chatTimer -= dt;
      if (p.chatTimer <= 0 && p.chatSprite) p.chatSprite.visible = false;
    }

    if (p.isBot) {
      if (!state.countdownActive) {
        const rubber = clamp((state.distanceM - p.s) * 0.015, -6, 9);
        const tgtMs = clamp(p.baseTopMs + rubber, 28, 122);
        const curMs = p.speedKmh / 3.6;
        const nextMs = clamp(curMs + (curMs < tgtMs ? p.accelRate : -8) * dt, 0, tgtMs);
        p.speedKmh = nextMs * 3.6;
        p.s += nextMs * dt;
        // Smooth lane weaving around traffic / turns
        const weave = Math.sin(state.time * 0.45 + p.s * 0.002 + p.paintHex) * 0.45;
        p.x = lerp(p.x, clamp(p.targetLaneX + weave, -ROAD_HALF_W + 1.8, ROAD_HALF_W - 1.8), clamp(dt * 2.5, 0, 1));
        p.nitro = curMs > p.baseTopMs * 0.92 && rubber > 3;
        if (!p.finished && p.s >= FINISH_DIST) { p.finished = true; p.finishTime = state.elapsedRun; }
      }
    } else {
      // Smooth Interpolation + short Extrapolation for remote friend cars
      const ageSec = Math.min(0.35, (now - p.lastRxTs) / 1000);
      const extrapS = p.targetS + (p.targetSpeed / 3.6) * ageSec * 0.72;
      p.s = lerp(p.s, extrapS, clamp(dt * 12, 0, 1));
      p.x = lerp(p.x, p.targetX, clamp(dt * 12, 0, 1));
      p.y = lerp(p.y, p.targetY, clamp(dt * 14, 0, 1));
      p.speedKmh = lerp(p.speedKmh, p.targetSpeed, clamp(dt * 10, 0, 1));
      p.yaw = lerp(p.yaw, p.targetYaw, clamp(dt * 12, 0, 1));
      p.pitch = lerp(p.pitch, p.targetPitch, clamp(dt * 12, 0, 1));
      p.roll = lerp(p.roll, p.targetRoll, clamp(dt * 12, 0, 1));
    }

    const dz = state.distanceM - p.s;
    p.mesh.visible = dz > -340 && dz < 65;
    if (p.mesh.visible) {
      p.mesh.position.set(getCurveOffsetAt(-dz) + p.x, p.y, dz);
      p.mesh.rotation.set(p.pitch, p.yaw, p.roll);
      p.wheelAng -= (p.speedKmh / 3.6) * dt / 0.36;
      if (p.botCtrl) {
        p.botCtrl.updateWheels(p.wheelAng);
        if (p.botCtrl.setBrake) p.botCtrl.setBrake(p.brake);
        if (p.botCtrl.setNitro) p.botCtrl.setNitro(p.nitro, state.time);
      }
      if (p.drift && Math.random() < 0.35) {
        spawnParticle(getCurveOffsetAt(-dz) + p.x, 0.2, dz + 2.0, (Math.random()-0.5)*1.5, 0.9, 6, 0.85, 0.88, 0.92, 0.5);
      }
    }

    // Mutual Car-to-Car Collision between Player and Remote Friend / AI Racer!
    if (!state.countdownActive && state.screen === 'race' && state.invulnTimer <= 0 && p.bumpCd <= 0 && state.netPeerBumpCooldown <= 0 && Math.abs(dz) < 4.3 && Math.abs(p.x - state.carX) < (spec.halfWidth + 0.95) && Math.abs(p.y - state.carY) < 1.1) {
      p.bumpCd = 0.45;
      state.netPeerBumpCooldown = 0.45;
      const side = Math.sign(state.carX - p.x || 1);
      const relKmh = Math.abs(state.speedKmh - p.speedKmh);
      const sev = clamp(relKmh / 120, 0.35, 1.1);
      const pushX = side * (6.2 + sev * 4.5);
      state.carVx += pushX;
      state.carX += side * 0.28; // separate immediately so cars never stick!
      state.spinVel += side * 0.35;
      state.speedKmh = Math.max(30, state.speedKmh * (1 - 0.10 * sev));
      state.shakePower = Math.max(state.shakePower, 1.2 * sev);
      spawnSparks((state.carX + p.x) * 0.5, 0.75, dz * 0.5, 14);
      AudioSys.playMetalCrash(sev);
      triggerHaptic([55, 22, 38]);
      if (p.isBot) {
        p.x -= side * 0.35;
        p.speedKmh = Math.max(30, p.speedKmh * 0.92);
      } else {
        Net.sendCollision(p.id, -pushX, 0.10 * sev);
      }
      showToast(`احتكاك مع ${p.profile.name}!`);
    }
  });
}

function getSortedStandings() {
  const mySpec = getActiveSpec();
  const myPaint = Data.CAR_PAINTS[getActiveCfg().paint];
  const rows = [{
    id: Net.getMyId(),
    name: save.playerName || 'أنت',
    carName: mySpec.shortName,
    colorHex: myPaint ? myPaint.hex : 0x22d3ee,
    s: state.distanceM,
    finished: state.finishTriggered,
    finishTime: state.finishTimeSelf,
    isMe: true,
    isBot: false,
  }];
  remotePeers.forEach((p) => {
    rows.push({
      id: p.id,
      name: p.profile.name || 'متسابق',
      carName: p.carName || '',
      colorHex: p.paintHex || 0x94a3b8,
      s: p.s,
      finished: p.finished,
      finishTime: p.finishTime,
      isMe: false,
      isBot: p.isBot,
    });
  });
  rows.sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime || 9999) - (b.finishTime || 9999);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.s - a.s;
  });
  return rows;
}

function updateParticles(dt) {
  // Weather particles
  if (weatherMat.opacity > 0.01) {
    const wp = weatherGeo.attributes.position;
    const isRain = save.env === 'rain';
    for (let i = 0; i < WEATHER_COUNT; i++) {
      let y = wp.getY(i) - (isRain ? 28 : 4.2) * dt;
      let z = wp.getZ(i) + (state.speedKmh / 3.6) * dt;
      let x = wp.getX(i) + (isRain ? 0 : Math.sin(state.time + i) * 1.4 * dt);
      if (y < 0 || z > 12) { y = 16 + Math.random() * 8; z = -65 - Math.random() * 15; x = (Math.random() - 0.5) * 44; }
      wp.setXYZ(i, x, y, z);
    }
    wp.needsUpdate = true;
  }

  // Dynamic FX particles
  for (let i = 0; i < FX_MAX; i++) {
    const p = fxData[i];
    if (!p.active) { fxPos[i*3] = 0; fxPos[i*3+1] = -999; fxPos[i*3+2] = 0; continue; }
    p.life -= dt;
    if (p.life <= 0) { p.active = false; continue; }
    p.vy -= 9.8 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    fxPos[i*3] = p.x; fxPos[i*3+1] = p.y; fxPos[i*3+2] = p.z;
  }
  fxGeo.attributes.position.needsUpdate = true;
  fxGeo.attributes.color.needsUpdate = true;
}

function showFinishModal() {
  elHudTop.classList.add('hidden'); elHudBottom.classList.add('hidden'); elTouch.classList.add('hidden'); elMinimapWrap.classList.add('hidden');
  elRaceStandings.classList.remove('show'); elQuickChat.classList.remove('show'); elCountdown.classList.remove('show');
  document.getElementById('fin-time').textContent = formatTime(state.finishTimeSelf || state.elapsedRun);
  document.getElementById('fin-speed').textContent = `${Math.round(state.bestSpeedRun)} كم/س`;
  document.getElementById('fin-coins').textContent = `+${state.coinsRun}`;
  document.getElementById('fin-xp').textContent = `+${state.xpRun} XP`;
  const rk = Data.getRankFromXp(save.xp);
  document.getElementById('fin-rank').textContent = `رتبة ${rk.level} — ${rk.title}`;

  const standings = getSortedStandings();
  const myIdx = standings.findIndex(r => r.isMe);
  const posNames = ['المركز الأول 🏆', 'المركز الثاني 🥈', 'المركز الثالث 🥉', 'المركز الرابع'];
  document.getElementById('fin-pos').textContent = posNames[Math.max(0, myIdx)] || `المركز ${myIdx + 1}`;
  clearEl(elFinStandings);
  standings.forEach((row, i) => {
    const div = document.createElement('div');
    div.className = 'pod-row' + (i === 0 ? ' first' : '') + (row.isMe ? ' me' : '');
    const left = document.createElement('span');
    left.textContent = `#${i + 1}  ${row.name} (${row.carName})`;
    const right = document.createElement('span');
    right.style.fontFamily = 'var(--font-num)';
    right.style.direction = 'ltr';
    right.textContent = row.finished && row.finishTime ? formatTime(row.finishTime) : `${(row.s / 1000).toFixed(2)} km`;
    div.append(left, right);
    elFinStandings.appendChild(div);
  });
  document.getElementById('btn-finish-retry').textContent = (Net.getTransport() !== 'solo' && Net.isConnected()) ? 'سباق جديد (نفس الغرفة)' : 'سباق جديد';
  elModalFinish.classList.add('open');
}

/* -------------------------------------------------------------------
   17. RENDER SCENE, MINI-MAP, SPEEDOMETER & HUD SYNC
------------------------------------------------------------------- */
function formatTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60), d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

function renderScene(dt) {
  updateRoadGeometry();

  const spec = getActiveSpec(), eff = getEffectiveStats();
  const speedFrac = clamp(state.speedKmh / Math.max(eff.topSpeed + eff.nitroBonus, 200), 0, 1);
  const wideT = clamp((camera.aspect - 1.33) / (2.22 - 1.33), 0, 1);

  // Player car transform + invulnerability blink
  playerCarPivot.position.set(state.screen === 'race' || state.screen === 'finish' ? state.carX : 0, (state.screen === 'race' || state.screen === 'finish' ? state.carY + state.suspY : 0), 0);
  playerCarPivot.rotation.set(state.carPitch, state.screen === 'race' ? state.carYaw : 0, state.screen === 'race' ? state.carRoll : 0);
  playerCarPivot.visible = state.invulnTimer <= 0 || Math.floor(state.invulnTimer * 16) % 2 === 0;

  if (activeRig) {
    activeRig.updateWheels(state.wheelAngle, -state.steerInputVisual * 0.24);
    activeRig.setLights(state.brakingVisual, getActiveTime().headlights, getActiveTime().id, save.gfxQuality !== 'low');
    activeRig.setNitroFlames(state.nitroIntensity, state.time);
  }

  // Ghost car playback
  const ghostRec = save.ghosts[save.mode];
  if (state.screen === 'race' && Array.isArray(ghostRec) && ghostRec.length > 4) {
    const idx = Math.floor(state.elapsedRun / 0.25);
    if (idx < ghostRec.length) {
      const [gDist, gX] = ghostRec[idx];
      const dz = state.distanceM - gDist;
      ghostGroup.visible = dz > -120 && dz < 35;
      ghostGroup.position.set(getCurveOffsetAt(-dz) + gX, 0, dz);
    } else ghostGroup.visible = false;
  } else ghostGroup.visible = false;

  // Camera framing
  const baseFov = state.camMode === 1 ? 66 : (state.camMode === 2 ? 62 : lerp(58, 52, wideT));
  const targetFov = state.screen === 'race' ? baseFov + speedFrac * 24 + state.nitroIntensity * 11 + state.nitroKick * 6 : (state.screen === 'finish' ? 46 : lerp(52, 46, wideT));
  state.fovDeg = lerp(state.fovDeg, targetFov, clamp(dt * 6, 0, 1));
  camera.fov = state.fovDeg; camera.updateProjectionMatrix();

  const sx = (Math.sin(state.time * 57) + Math.sin(state.time * 93)) * 0.025 * state.shakePower;
  const sy = (Math.cos(state.time * 68) + Math.sin(state.time * 114)) * 0.02 * state.shakePower;

  if (state.screen === 'garage') {
    const d = (spec.bodyClass === 'suv' ? 7.0 : 6.1) + wideT * 1.1;
    camera.position.set(Math.sin(garageYaw) * d, (spec.bodyClass === 'suv' ? 2.15 : 1.65), Math.cos(garageYaw) * d);
    camera.lookAt(0, spec.bodyClass === 'suv' ? 0.85 : 0.62, 0);
  } else if (state.screen === 'start') {
    const orb = Math.sin(state.time * 0.35) * 0.55;
    camera.position.set(2.8 + orb, (spec.bodyClass === 'suv' ? 2.15 : 1.68), 6.2 + wideT * 0.6);
    camera.lookAt(0, spec.bodyClass === 'suv' ? 0.85 : 0.58, -18);
  } else if (state.screen === 'finish') {
    const a = state.time * 0.9;
    camera.position.set(state.carX + Math.sin(a) * 6.8, 2.2, Math.cos(a) * 6.8);
    camera.lookAt(state.carX, 0.8, 0);
  } else if (state.camMode === 0) {
    state.camX = lerp(state.camX, state.carX * 0.9, clamp(dt * 8, 0, 1));
    camera.position.set(state.camX + sx, (spec.bodyClass === 'suv' ? 3.1 : 2.55) + wideT * 0.25 + state.carY * 0.6 + sy, (spec.bodyClass === 'suv' ? 9.0 : 8.2) + wideT * 1.0 + state.nitroIntensity * 0.6 + state.nitroKick * 0.45);
    camera.lookAt(state.carX * 0.78, lerp(-2.1 - wideT * 0.35, -0.5, speedFrac) + state.carY * 0.4, -24);
  } else if (state.camMode === 1) {
    camera.position.set(state.carX + sx * 0.3, (spec.bodyClass === 'suv' ? 1.55 : 1.10) + state.carY + sy * 0.2, -0.15);
    camera.lookAt(state.carX + state.carVx * 0.14, (spec.bodyClass === 'suv' ? 1.45 : 1.02) + state.carY, -55);
  } else {
    state.camX = lerp(state.camX, state.carX * 0.94, clamp(dt * 11, 0, 1));
    camera.position.set(state.camX + sx * 0.8, 0.68 + state.carY * 0.6, 4.7 + state.nitroIntensity * 0.4);
    camera.lookAt(state.carX * 0.88, 0.5, -45);
  }

  sky.position.copy(camera.position);
  sunLight.position.set(camera.position.x + skySunVec.x * 42, Math.max(12, skySunVec.y * 42), camera.position.z + skySunVec.z * 42);
  sunLight.target.position.set(state.carX, 0, -10);
  renderer.render(scene, camera);
}

function drawSpeedFX(dt) {
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fxCtx.clearRect(0, 0, viewW, viewH);
  if (state.screen !== 'race') return;
  const eff = getEffectiveStats();
  const k = clamp(smoothstep(140, eff.topSpeed + eff.nitroBonus, state.speedKmh) + state.nitroIntensity * 0.45, 0, 1);
  if (k <= 0.04) return;
  const cx = viewW * 0.5, cy = viewH * 0.42, maxR = Math.hypot(cx, cy);
  const vig = fxCtx.createRadialGradient(cx, cy, maxR * 0.32, cx, cy, maxR);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, state.nitroIntensity > 0.1 ? `rgba(2,26,48,${0.38*k})` : `rgba(0,0,0,${0.30*k})`);
  fxCtx.fillStyle = vig; fxCtx.fillRect(0, 0, viewW, viewH);
}

function drawSpeedometer(speedKmh, topSpeed, nitroBonus, isNitro) {
  const ctx = speedoCtx, W = speedoCanvas.width, H = speedoCanvas.height;
  ctx.clearRect(0, 0, W, H);
  const scaleMax = topSpeed <= 305 ? 360 : (topSpeed <= 370 ? 440 : 520);
  const cx = W * 0.5, cy = H * 0.60, r = 88, aS = 140*Math.PI/180, aE = 400*Math.PI/180, sw = aE - aS;
  ctx.lineCap = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath(); ctx.arc(cx, cy, r, aS, aE); ctx.stroke();
  ctx.strokeStyle = 'rgba(34,211,238,0.32)';
  ctx.beginPath(); ctx.arc(cx, cy, r, aS + sw * clamp(topSpeed/scaleMax,0,1), aS + sw * clamp((topSpeed+nitroBonus)/scaleMax,0,1)); ctx.stroke();
  const grad = ctx.createLinearGradient(cx-r, cy+30, cx+r, cy+30);
  grad.addColorStop(0,'#10b981'); grad.addColorStop(0.55,'#f59e0b'); grad.addColorStop(0.78,'#ef4444'); grad.addColorStop(1,'#22d3ee');
  ctx.strokeStyle = grad;
  const f = clamp(speedKmh / scaleMax, 0, 1);
  if (f > 0.002) { ctx.beginPath(); ctx.arc(cx, cy, r, aS, aS + sw * f); ctx.stroke(); }
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(aS + sw * f);
  ctx.fillStyle = isNitro ? '#67e8f9' : '#f87171';
  ctx.beginPath(); ctx.moveTo(12,-3); ctx.lineTo(r-10,-1.2); ctx.lineTo(r-10,1.2); ctx.lineTo(12,3); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI*2); ctx.fill();
}

function drawMinimap() {
  const ctx = minimapCtx, W = minimapCanvas.width, H = minimapCanvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 16; i++) {
    const d = (i / 16) * 240;
    const x = W * 0.5 + getCurveOffsetAt(d) * 1.4;
    const y = H - 14 - (i / 16) * (H - 28);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Traffic Rivals
  ctx.fillStyle = 'rgba(248,113,113,0.65)';
  for (const r of rivals) {
    if (r.z < -240 || r.z > 20) continue;
    const d = -r.z;
    const x = W * 0.5 + getCurveOffsetAt(d) * 1.4 + r.x * 1.2;
    const y = H - 14 - (d / 240) * (H - 28);
    ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  // Friends & AI Competitors in their real paint color!
  remotePeers.forEach((p) => {
    const dz = state.distanceM - p.s;
    if (dz < -240 || dz > 24) return;
    const d = Math.max(0, -dz);
    const x = clamp(W * 0.5 + getCurveOffsetAt(d) * 1.4 + p.x * 1.2, 6, W - 6);
    const y = clamp(H - 14 - (-dz / 240) * (H - 28), 8, H - 6);
    ctx.fillStyle = '#' + (p.paintHex || 0xf59e0b).toString(16).padStart(6, '0');
    ctx.beginPath(); ctx.arc(x, y, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
  });
  // Player dot
  ctx.fillStyle = '#22d3ee';
  ctx.beginPath(); ctx.arc(W * 0.5 + state.carX * 1.2, H - 14, 4.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
}

let standingsTick = 0;
const standingRowPool = [];
function ensureStandingPool() {
  if (standingRowPool.length === 4) return;
  clearEl(elRaceStandings);
  for (let i = 0; i < 4; i++) {
    const el = document.createElement('div'); el.className = 'st-row';
    const left = document.createElement('div'); left.className = 'st-left';
    const pos = document.createElement('span'); pos.className = 'st-pos';
    const dot = document.createElement('span'); dot.className = 'st-dot';
    const nm = document.createElement('span'); nm.className = 'st-name';
    left.append(pos, dot, nm);
    const gap = document.createElement('span'); gap.className = 'st-gap';
    el.append(left, gap);
    elRaceStandings.appendChild(el);
    standingRowPool.push({ el, pos, dot, nm, gap });
  }
}
function renderLiveStandings() {
  standingsTick++;
  if (standingsTick % 20 !== 0) return;
  ensureStandingPool();
  const rows = getSortedStandings();
  const myS = state.distanceM;
  for (let i = 0; i < 4; i++) {
    const slot = standingRowPool[i];
    const r = rows[i];
    if (!r) { slot.el.style.display = 'none'; continue; }
    slot.el.style.display = 'flex';
    slot.el.className = 'st-row' + (r.isMe ? ' me' : '');
    slot.pos.textContent = `${i + 1}`;
    slot.dot.style.background = '#' + (r.colorHex || 0x22d3ee).toString(16).padStart(6, '0');
    slot.nm.textContent = r.name;
    const dm = Math.round(r.s - myS);
    slot.gap.textContent = r.isMe ? 'أنت' : (dm >= 0 ? `+${dm}m` : `${dm}m`);
  }
}

function updateHUD() {
  if (state.screen !== 'race') return;
  const eff = getEffectiveStats();
  const k = Math.round(state.speedKmh);
  elSpeedDigital.textContent = k;
  elSpeedDigital.classList.toggle('fast', k >= eff.topSpeed * 0.85 && k < eff.topSpeed);
  elSpeedDigital.classList.toggle('hyper', k >= eff.topSpeed);
  elGearVal.textContent = state.speedKmh < 2 ? 'N' : String(state.gear);
  elRpmVal.textContent = Math.round(state.rpm);
  const rpmPct = clamp((state.rpm - 950) / 7800, 0, 1);
  elRpmFill.style.width = `${(rpmPct * 100).toFixed(1)}%`;
  shiftLeds.forEach((led, i) => {
    led.className = 'shift-led';
    if (rpmPct >= ((i + 1) / shiftLeds.length) * 0.94) led.classList.add(state.nitroActive ? 'on-c' : (i >= 6 ? 'on-r' : (i >= 4 ? 'on-a' : 'on-g')));
  });
  const np = clamp((state.nitro / Math.max(state.nitroMax, 1)) * 100, 0, 100);
  elNitroVal.textContent = `${Math.round(np)}%`; elNitroFill.style.width = `${np.toFixed(1)}%`;
  elFlagBrake.classList.toggle('active', state.brakingVisual > 0.35);
  elFlagTop.classList.toggle('active', state.speedKmh >= eff.topSpeed - 2);
  elFlagNitro.classList.toggle('active', state.nitroIntensity > 0.15);
  elFlagDrift.classList.toggle('active', state.driftActive);

  elDistNum.textContent = `${(state.distanceM / 1000).toFixed(2)}/${(FINISH_DIST/1000).toFixed(1)}`;
  elTime.textContent = formatTime(state.elapsedRun);
  elBest.textContent = String(Math.round(state.bestSpeedRun));
  elCompassMarker.style.left = `${(50 + (state.carX / ROAD_HALF_W) * 44).toFixed(1)}%`;
  const laneIdx = clamp(Math.round((state.carX + 6.6) / 3.3) + 1, 1, 5);
  elLaneReadout.textContent = `L${laneIdx} • ${Math.round((-state.carYaw * 180) / Math.PI)}°`;
  const gL = state.steerInputVisual < -0.15, gR = state.steerInputVisual > 0.15;
  elDirLeft.classList.toggle('active', gL); elDirRight.classList.toggle('active', gR);
  elCompassStatus.textContent = state.slipstream ? 'سحب هوائي!' : (gL ? 'يسار' : (gR ? 'يمين' : 'استقامة'));

  elDriftHud.classList.toggle('show', state.driftScore > 10);
  elDriftVal.textContent = String(state.driftScore);
  elDriftCombo.textContent = `x${state.driftCombo}`;

  drawSpeedometer(state.speedKmh, eff.topSpeed, eff.nitroBonus, state.nitroIntensity > 0.15 || state.speedKmh >= eff.topSpeed);
  drawMinimap();
  renderLiveStandings();
}

/* -------------------------------------------------------------------
   17B. STAGE 4 LOBBY, WEBRTC QR PAIRING & SUPABASE ONLINE ROOMS
------------------------------------------------------------------- */
let activeLanSlotId = null;
let qrScanStream = null;
let qrScanRaf = 0;

function renderQrCode(targetEl, text) {
  clearEl(targetEl);
  if (typeof window.qrcode !== 'function') {
    const p = document.createElement('div');
    p.style.cssText = 'color:#111;font-size:11px;padding:10px;';
    p.textContent = 'استخدم الكود النصي أدناه';
    targetEl.appendChild(p);
    return;
  }
  try {
    const qr = window.qrcode(0, 'L');
    qr.addData(text);
    qr.make();
    targetEl.innerHTML = qr.createSvgTag(4, 2);
  } catch (err) {
    console.warn('QR generate failed:', err);
  }
}

function stopQrScanner() {
  if (qrScanRaf) { cancelAnimationFrame(qrScanRaf); qrScanRaf = 0; }
  if (qrScanStream) { qrScanStream.getTracks().forEach(t => t.stop()); qrScanStream = null; }
  elModalQrScan.classList.remove('open');
}

async function applyScannedOrPastedLanCode(raw) {
  const code = (raw || '').trim();
  if (!code) return;
  try {
    if (Net.isHost() && activeLanSlotId) {
      await Net.hostAcceptLanAnswer(activeLanSlotId, code);
      elLanStepLabel.textContent = 'تم قبول رد الصديق! جاري إتمام الاتصال...';
      elLanInCode.value = '';
    } else {
      const { answerCode } = await Net.joinLanWithOffer(code);
      elLanQrArea.style.display = 'flex';
      elLanStepLabel.textContent = 'اعرض هذا الـ QR للمضيف ليمسحه ويتصل فوراً!';
      elLanOutCode.value = answerCode;
      renderQrCode(elLanQrCanvas, answerCode);
      elLanInCode.value = '';
    }
  } catch (err) {
    showToast(err.message || 'كود غير صالح!');
    elLobbyStatus.textContent = err.message || 'خطأ في الكود';
  }
}

async function startQrCameraScanner() {
  elModalQrScan.classList.add('open');
  elQrStatus.textContent = 'جاري فتح الكاميرا...';
  try {
    qrScanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    elQrVideo.srcObject = qrScanStream;
    await elQrVideo.play();
    elQrStatus.textContent = 'وجّه الكاميرا نحو باركود QR الخاص بالصديق';
    const ctx = elQrCanvas.getContext('2d', { willReadFrequently: true });
    const scanLoop = () => {
      if (!qrScanStream) return;
      if (elQrVideo.readyState === elQrVideo.HAVE_ENOUGH_DATA && typeof window.jsQR === 'function') {
        elQrCanvas.width = elQrVideo.videoWidth;
        elQrCanvas.height = elQrVideo.videoHeight;
        ctx.drawImage(elQrVideo, 0, 0, elQrCanvas.width, elQrCanvas.height);
        const imgData = ctx.getImageData(0, 0, elQrCanvas.width, elQrCanvas.height);
        const found = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
        if (found && found.data) {
          stopQrScanner();
          triggerHaptic(28);
          showToast('تم مسح الباركود بنجاح!');
          applyScannedOrPastedLanCode(found.data);
          return;
        }
      }
      qrScanRaf = requestAnimationFrame(scanLoop);
    };
    scanLoop();
  } catch (_) {
    elQrStatus.textContent = 'لا يمكن فتح الكاميرا — استخدم "صورة QR" أو الصق الكود النصي';
  }
}

document.getElementById('btn-close-qr-scan').addEventListener('click', stopQrScanner);
document.getElementById('btn-lan-scan').addEventListener('click', startQrCameraScanner);
document.getElementById('input-qr-img').addEventListener('change', (e) => {
  const f = e.target.files?.[0]; if (!f || typeof window.jsQR !== 'function') return;
  const img = new Image();
  img.onload = () => {
    const c = elQrCanvas; c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const res = window.jsQR(data.data, data.width, data.height);
    if (res && res.data) { applyScannedOrPastedLanCode(res.data); showToast('تمت قراءة صورة QR!'); }
    else showToast('لم يتم العثور على QR واضح في الصورة');
  };
  img.src = URL.createObjectURL(f);
});

document.getElementById('btn-lan-host').addEventListener('click', async () => {
  try {
    syncMyNetProfile();
    const { slotId, code } = await Net.hostCreateLanOffer();
    activeLanSlotId = slotId;
    elLanQrArea.style.display = 'flex';
    elLanStepLabel.textContent = '1) ليمسح صديقك هذا الـ QR، ثم امسح أنت QR الرد منه';
    elLanOutCode.value = code;
    renderQrCode(elLanQrCanvas, code);
    elLobbyStatus.textContent = 'غرفة محلية جاهزة للمسح';
  } catch (err) { showToast(err.message || 'تعذّر إنشاء غرفة LAN'); }
});
document.getElementById('btn-lan-join').addEventListener('click', () => {
  activeLanSlotId = null;
  startQrCameraScanner();
});
document.getElementById('btn-lan-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(elLanOutCode.value); showToast('تم نسخ الكود المختصر!'); }
  catch (_) { elLanOutCode.select(); showToast('انسخ الكود المحدد'); }
});
document.getElementById('btn-lan-apply').addEventListener('click', () => applyScannedOrPastedLanCode(elLanInCode.value));

// Online Supabase room controls
document.getElementById('btn-online-host').addEventListener('click', async () => {
  try {
    syncMyNetProfile();
    const { roomCode } = await Net.connectOnlineRoom(true);
    elOnlineSetup.style.display = 'none';
    elOnlineActive.style.display = 'flex';
    elDisplayRoomCode.textContent = roomCode;
    elLobbyStatus.textContent = `غرفة #${roomCode}`;
  } catch (err) { showToast(err.message || 'تعذّر الاتصال أونلاين'); elLobbyStatus.textContent = 'غير متصل بالإنترنت'; }
});
document.getElementById('btn-online-join').addEventListener('click', async () => {
  try {
    syncMyNetProfile();
    const code = elInputRoomCode.value.trim();
    const { roomCode } = await Net.connectOnlineRoom(false, code);
    elOnlineSetup.style.display = 'none';
    elOnlineActive.style.display = 'flex';
    elDisplayRoomCode.textContent = roomCode;
    elLobbyStatus.textContent = `غرفة #${roomCode}`;
  } catch (err) { showToast(err.message || 'تعذّر الدخول للغرفة'); elLobbyStatus.textContent = 'تعذّر الدخول'; }
});
document.getElementById('btn-copy-invite').addEventListener('click', async () => {
  const code = Net.getRoomCode();
  const url = `${location.origin}${location.pathname}?room=${code}`;
  try { await navigator.clipboard.writeText(url); showToast(`تم نسخ رابط الدعوة للغرفة #${code}`); }
  catch (_) { showToast(url); }
});

function syncMyNetProfile() {
  const cfg = save.cars[save.selectedCar];
  const rk = Data.getRankFromXp(save.xp);
  Net.updateMyProfile({
    name: save.playerName || 'سائق Apex',
    rank: rk.level,
    carId: save.selectedCar,
    paint: cfg ? cfg.paint : 0,
    rim: cfg ? cfg.rim : 0,
    neon: cfg ? cfg.neon : 0,
  });
}

function openLobbyModal(mode) {
  syncMyNetProfile();
  Net.updateLobbySettings({ env: save.env, timeOfDay: save.timeOfDay, mode: save.mode, hardcore: save.hardcore, fillWithBots: save.fillWithBots, aiDifficulty: save.aiDifficulty });
  elPanelLan.style.display = mode === 'lan' ? 'flex' : 'none';
  elPanelOnline.style.display = mode === 'online' ? 'flex' : 'none';
  elLobbyTitle.textContent = mode === 'lan' ? 'لوبي أوفلاين (Hotspot / QR)' : 'لوبي أونلاين (Supabase Realtime)';
  if (mode === 'online' && !Net.isConnected()) {
    elOnlineSetup.style.display = 'flex';
    elOnlineActive.style.display = 'none';
  }
  elModalLobby.classList.add('open');
  renderLobbyState({ transport: Net.getTransport(), isHost: Net.isHost(), roomCode: Net.getRoomCode(), connected: Net.isConnected(), settings: Net.getSettings(), players: Net.getPlayersList(), myId: Net.getMyId() });
}

document.getElementById('btn-close-lobby').addEventListener('click', () => {
  stopQrScanner();
  elModalLobby.classList.remove('open');
});
elInputName.addEventListener('input', () => {
  save.playerName = elInputName.value.trim().slice(0, 18) || 'سائق Apex';
  Data.persistSave(save);
  syncMyNetProfile();
});
let myReady = true;
elBtnLobbyReady.addEventListener('click', () => {
  myReady = !myReady;
  elBtnLobbyReady.textContent = myReady ? 'جاهز ✓' : 'غير جاهز';
  Net.updateMyProfile({ ready: myReady });
});

// Lobby Host Track Controls
document.querySelectorAll('#lobby-env-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  if (Net.isConnected() && !Net.isHost()) return;
  save.env = b.dataset.env; Data.persistSave(save); Net.updateLobbySettings({ env: save.env }); syncStartSelectors(); applyEnvironmentAndTime();
}));
document.querySelectorAll('#lobby-tod-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  if (Net.isConnected() && !Net.isHost()) return;
  save.timeOfDay = b.dataset.tod; Data.persistSave(save); Net.updateLobbySettings({ timeOfDay: save.timeOfDay }); syncStartSelectors(); applyEnvironmentAndTime();
}));
document.querySelectorAll('#lobby-mode-group .seg-btn').forEach(b => b.addEventListener('click', () => {
  if (Net.isConnected() && !Net.isHost()) return;
  save.mode = b.dataset.mode; Data.persistSave(save); Net.updateLobbySettings({ mode: save.mode }); syncStartSelectors();
}));
elBtnLobbyHard.addEventListener('click', () => {
  if (Net.isConnected() && !Net.isHost()) return;
  save.hardcore = !save.hardcore; Data.persistSave(save); Net.updateLobbySettings({ hardcore: save.hardcore }); syncToggles();
});
elBtnLobbyFill.addEventListener('click', () => {
  if (Net.isConnected() && !Net.isHost()) return;
  save.fillWithBots = !save.fillWithBots; Data.persistSave(save); Net.updateLobbySettings({ fillWithBots: save.fillWithBots });
});
elBtnLobbyStart.addEventListener('click', () => {
  AudioSys.init();
  const payload = Net.hostStartRace();
  launchRaceWithSeed(payload);
});

function renderLobbyState(info) {
  const s = info.settings || Net.getSettings();
  document.querySelectorAll('#lobby-env-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.env === s.env));
  document.querySelectorAll('#lobby-tod-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.tod === s.timeOfDay));
  document.querySelectorAll('#lobby-mode-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === s.mode));
  elBtnLobbyHard.textContent = `Hardcore: ${s.hardcore ? 'مفعّل' : 'مغلق'}`;
  elBtnLobbyHard.classList.toggle('on', !!s.hardcore);
  elBtnLobbyFill.textContent = `إكمال ببوتات AI: ${s.fillWithBots ? 'مفعّل' : 'مغلق'}`;
  elBtnLobbyFill.classList.toggle('on', !!s.fillWithBots);

  const canHost = !info.connected || info.isHost;
  elBtnLobbyStart.style.display = canHost ? 'block' : 'none';
  elLobbyWaitMsg.style.display = canHost ? 'none' : 'block';
  elLobbyStatus.textContent = info.connected ? `متصل (${info.players.length}/4)` : 'غير متصل';

  clearEl(elLobbyPlayers);
  for (let i = 0; i < 4; i++) {
    const p = info.players[i];
    const card = document.createElement('div');
    if (p) {
      card.className = 'lp-card' + (p.isMe ? ' me' : '');
      const top = document.createElement('div'); top.className = 'lp-top';
      const nm = document.createElement('span'); nm.className = 'lp-name'; nm.textContent = `${p.name} (رتبة ${p.rank || 1})`;
      const bd = document.createElement('span');
      bd.className = 'lp-badge' + (p.isHost ? ' host' : '');
      bd.textContent = p.isHost ? 'المضيف 👑' : (p.ready ? 'جاهز ✓' : 'انتظار');
      top.append(nm, bd);
      const spec = Data.getCarById(p.carId || 'revuelto');
      const paint = Data.CAR_PAINTS[(p.paint || 0) % Data.CAR_PAINTS.length];
      const carLine = document.createElement('div'); carLine.className = 'lp-car';
      const sw = document.createElement('span'); sw.className = 'lp-swatch'; sw.style.background = paint.css;
      const cn = document.createElement('span'); cn.textContent = spec.shortName;
      carLine.append(sw, cn);
      card.append(top, carLine);
    } else if (s.fillWithBots) {
      card.className = 'lp-card empty';
      card.textContent = `مقعد AI (${BOT_NAMES[i - 1] || 'بوت'})`;
    } else {
      card.className = 'lp-card empty';
      card.textContent = 'مقعد فارغ...';
    }
    elLobbyPlayers.appendChild(card);
  }
}

// Register ApexNet Event Handlers
Net.on('onLobbyUpdate', renderLobbyState);
Net.on('onStatus', (msg) => { elLobbyStatus.textContent = msg; showToast(msg); });
Net.on('onStartRace', (payload) => launchRaceWithSeed(payload));
Net.on('onPeerState', (d) => {
  const p = remotePeers.get(d.id);
  if (!p) return;
  p.targetS = d.s ?? p.targetS;
  p.targetX = d.x ?? p.targetX;
  p.targetY = d.y ?? p.targetY;
  p.targetSpeed = d.sp ?? p.targetSpeed;
  p.targetYaw = d.yw ?? p.targetYaw;
  p.targetPitch = d.pt ?? p.targetPitch;
  p.targetRoll = d.rl ?? p.targetRoll;
  p.nitro = !!d.nt;
  p.brake = !!d.bk;
  p.drift = !!d.dr;
  p.gear = d.gr || 1;
  if (d.fn) { p.finished = true; if (d.ft) p.finishTime = d.ft; }
  p.lastRxTs = performance.now();
});
Net.on('onPeerChat', (d) => {
  const txt = ((d.emoji || '') + ' ' + (d.text || '')).trim();
  showPeerChatBubble(d.id, txt, 3.2);
  showToast(`${d.name || 'صديق'}: ${txt}`);
});
Net.on('onPeerHorn', (d) => {
  AudioSys.playHorn();
  showPeerChatBubble(d.id, '📯 بوق!', 1.8);
});
Net.on('onPeerCollision', (d) => {
  if (state.screen !== 'race' || state.invulnTimer > 0) return;
  state.carVx += d.impulseX || 4;
  state.speedKmh = Math.max(30, state.speedKmh * (1 - (d.speedLoss || 0.08)));
  state.shakePower = Math.max(state.shakePower, 1.0);
  spawnSparks(state.carX, 0.75, 0, 12);
  AudioSys.playMetalCrash(0.75);
  triggerHaptic([45, 20, 30]);
});
Net.on('onPeerFinish', (d) => {
  const p = remotePeers.get(d.id);
  if (p) { p.finished = true; p.finishTime = d.finishTime; }
  showToast(`🏁 وصل ${d.name || 'صديق'} إلى خط النهاية!`, true);
});
Net.on('onBackToLobby', () => {
  elModalFinish.classList.remove('open');
  openLobbyModal(Net.getTransport());
});
Net.on('onPeerLeft', (id) => {
  const p = remotePeers.get(id);
  if (p && p.mesh.parent) p.mesh.parent.remove(p.mesh);
  remotePeers.delete(id);
});

// Auto-open Online Join modal if URL has ?room=XXXX invite link
const urlRoom = new URLSearchParams(location.search).get('room');
if (urlRoom && /^\d{4}$/.test(urlRoom) && navigator.onLine) {
  setTimeout(() => {
    openLobbyModal('online');
    elInputRoomCode.value = urlRoom;
    showToast(`رابط دعوة للغرفة #${urlRoom} — اضغط دخول!`);
  }, 550);
}

/* -------------------------------------------------------------------
   18. BOOT & MAIN LOOP
------------------------------------------------------------------- */
applyEnvironmentAndTime();
applyGraphicsQuality(save.gfxQuality || 'medium');
syncCoinsAndRankUI();
swapActiveCarModel();

let lastTs = performance.now();
let fpsFrames = 0;
let fpsClock = 0;
function frame(now) {
  if (loopPaused) { rafId = 0; return; }
  const dt = clamp((now - lastTs) / 1000, 0.001, 0.05);
  lastTs = now;
  updatePhysics(dt);
  renderScene(dt);
  drawSpeedFX(dt);
  updateHUD();

  if (save.showPerfHud) {
    fpsFrames++;
    fpsClock += dt;
    if (fpsClock >= 0.45) {
      const fps = Math.round(fpsFrames / fpsClock);
      elPerfFps.textContent = `${fps} FPS`;
      elPerfCalls.textContent = `${renderer.info.render.calls} DC`;
      elPerfTris.textContent = `${Math.round(renderer.info.render.triangles / 1000)}K TRI`;
      fpsFrames = 0; fpsClock = 0;
    }
  }
  rafId = requestAnimationFrame(frame);
}
rafId = requestAnimationFrame(frame);
