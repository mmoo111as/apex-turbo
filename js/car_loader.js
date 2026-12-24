/* =====================================================================
   Apex Turbo — Optimized Three.js GLB Loader (Draco + Lazy Load + Dispose)
   - Contact Shadow Plane under every car (zero GPU shadow-map heat!)
   - Runtime KHR_materials_transmission stripper (prevents 2x render pass!)
   - Explicit GPU .dispose() cache eviction when switching cars
   - Wheel pivot rigging, Paint/Rim/Light binding, Nitro flames & Underglow
===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./vendor/three/draco/');
dracoLoader.preload();

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const loadedCache = new Map();
let sharedShadowTex = null;
let sharedUnderglowTex = null;

function getContactShadowTexture() {
  if (sharedShadowTex) return sharedShadowTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.68)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
  sharedShadowTex = new THREE.CanvasTexture(c);
  return sharedShadowTex;
}

function getUnderglowTexture() {
  if (sharedUnderglowTex) return sharedUnderglowTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,0.92)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.38)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
  sharedUnderglowTex = new THREE.CanvasTexture(c);
  return sharedUnderglowTex;
}

function createContactShadow(width = 2.55, length = 5.25) {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.024;
  return plane;
}

function buildFallbackCar(spec) {
  const g = new THREE.Group();
  const isSuv = spec.bodyClass === 'suv';
  const bodyH = isSuv ? 1.15 : 0.72;
  const bodyY = isSuv ? 0.92 : 0.60;

  const paintMat = new THREE.MeshStandardMaterial({ color: 0x0f8ee0, metalness: 0.65, roughness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.3, roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a1420, metalness: 0.4, roughness: 0.1 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xff1818, emissive: 0xff1111, emissiveIntensity: 1.2 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfefff, emissiveIntensity: 1.5 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.98, bodyH, spec.targetLength * 0.94), paintMat);
  body.position.set(0, bodyY, 0);
  body.name = 'fallback_paint';
  g.add(body);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.68, isSuv ? 0.68 : 0.44, isSuv ? 2.5 : 1.9), glassMat);
  cabin.position.set(0, bodyY + bodyH * 0.5 + (isSuv ? 0.26 : 0.18), isSuv ? 0.25 : 0.2);
  g.add(cabin);

  const hl = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 0.08), headMat);
  hl.position.set(0, bodyY, -spec.targetLength * 0.47);
  g.add(hl);

  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 0.08), redMat);
  tl.position.set(0, bodyY + 0.06, spec.targetLength * 0.47);
  g.add(tl);

  const wRadius = isSuv ? 0.42 : 0.35;
  const wGeo = new THREE.CylinderGeometry(wRadius, wRadius, 0.30, 14);
  wGeo.rotateZ(Math.PI / 2);
  const rGeo = new THREE.CylinderGeometry(wRadius * 0.65, wRadius * 0.65, 0.32, 10);
  rGeo.rotateZ(Math.PI / 2);

  [
    ['3DWheel Front L', -0.96, wRadius, -1.42],
    ['3DWheel Front R',  0.96, wRadius, -1.42],
    ['3DWheel Rear L',  -0.96, wRadius,  1.40],
    ['3DWheel Rear R',   0.96, wRadius,  1.40],
  ].forEach(([name, x, y, z]) => {
    const wg = new THREE.Group();
    wg.name = name;
    wg.position.set(x, y, z);
    wg.add(new THREE.Mesh(wGeo, darkMat));
    wg.add(new THREE.Mesh(rGeo, rimMat));
    g.add(wg);
  });

  return g;
}

function isCarPaintMat(m, objName) {
  if (!m) return false;
  const mn = (m.name || '').toLowerCase();
  const on = (objName || '').toLowerCase();
  if (on === 'fallback_paint') return true;
  if (mn === '.001') return true;
  if (mn.includes('paint') && !mn.includes('black_paint') && !mn.includes('caliper') && !mn.includes('interior')) return true;
  return false;
}

function classifyWheelName(name) {
  const n = (name || '').toLowerCase();
  const compact = n.replace(/[._\s-]/g, '');
  if (compact.includes('calliper') || compact.includes('caliper') || compact.includes('badge') || compact.includes('brake')) return null;
  if (compact.includes('wheelfl') || (compact.includes('3dwheel') && compact.includes('front') && (compact.endsWith('l') || n.includes('front l')))) return { isWheel: true, isFront: true, side: -1 };
  if (compact.includes('wheelfr') || (compact.includes('3dwheel') && compact.includes('front') && (compact.endsWith('r') || n.includes('front r')))) return { isWheel: true, isFront: true, side:  1 };
  if (compact.includes('wheelrl') || (compact.includes('3dwheel') && compact.includes('rear')  && (compact.endsWith('l') || n.includes('rear l'))))  return { isWheel: true, isFront: false, side: -1 };
  if (compact.includes('wheelrr') || (compact.includes('3dwheel') && compact.includes('rear')  && (compact.endsWith('r') || n.includes('rear r'))))  return { isWheel: true, isFront: false, side:  1 };
  return null;
}

function createNitroFlames(rearZ) {
  const group = new THREE.Group();
  const outerGeo = new THREE.ConeGeometry(0.16, 1.65, 8, 1, true);
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 0.82);

  const innerGeo = new THREE.ConeGeometry(0.085, 1.0, 8, 1, true);
  innerGeo.rotateX(Math.PI / 2);
  innerGeo.translate(0, 0, 0.50);

  const outerMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const innerMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

  [-0.28, 0.28].forEach(x => {
    const f = new THREE.Group();
    f.position.set(x, 0.38, rearZ + 0.02);
    f.add(new THREE.Mesh(outerGeo, outerMat));
    f.add(new THREE.Mesh(innerGeo, innerMat));
    group.add(f);
  });
  group.visible = false;
  return group;
}

function createUnderglow() {
  const mat = new THREE.MeshBasicMaterial({
    map: getUnderglowTexture(),
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 5.8), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.03;
  return plane;
}

function stripHeavyTransmission(m) {
  if (!m) return;
  if ('transmission' in m && m.transmission > 0) {
    m.transmission = 0;
    m.transparent = true;
    m.opacity = Math.min(m.opacity || 1, 0.42);
    m.roughness = 0.08;
    m.metalness = 0.25;
  }
}

function normalizeCarRig(rawScene, spec, isFallback = false) {
  const root = new THREE.Group();
  const modelHolder = new THREE.Group();
  modelHolder.add(rawScene);
  root.add(modelHolder);

  modelHolder.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(modelHolder);
  const size = box.getSize(new THREE.Vector3());

  if (size.x > size.z * 1.15) {
    modelHolder.rotation.y += Math.PI / 2;
    modelHolder.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(modelHolder);
  }
  const sz = box.getSize(new THREE.Vector3());

  if (sz.y < Math.min(sz.x, sz.z) * 0.45 && sz.z > 0.5) {
    modelHolder.rotation.x = -Math.PI / 2;
    modelHolder.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(modelHolder);
  }

  const szFinal = box.getSize(new THREE.Vector3());
  const curLen = Math.max(szFinal.z, 0.01);
  const scale = spec.targetLength / curLen;
  modelHolder.scale.multiplyScalar(scale);
  modelHolder.updateMatrixWorld(true);

  if (typeof spec.modelYawOffset === 'number' && spec.modelYawOffset !== 0) {
    modelHolder.rotation.y += spec.modelYawOffset;
    modelHolder.updateMatrixWorld(true);
  }

  box = new THREE.Box3().setFromObject(modelHolder);
  const center = box.getCenter(new THREE.Vector3());
  modelHolder.position.x -= center.x;
  modelHolder.position.z -= center.z;
  modelHolder.position.y -= box.min.y;
  modelHolder.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(modelHolder);
  const normSize = normBox.getSize(new THREE.Vector3());

  const paintMats = [];
  const rimMats = [];
  const tailMats = [];
  const headMats = [];
  const seenMats = new Set();
  const wheelCandidates = [];
  const allMeshes = [];

  rawScene.traverse((obj) => {
    const wInfo = classifyWheelName(obj.name);
    if (wInfo && obj.parent && !wheelCandidates.some(w => w.node === obj)) {
      wheelCandidates.push({ node: obj, ...wInfo });
    }
    if (obj.isMesh) {
      allMeshes.push(obj);
      // Heavy real-time shadow casting disabled by default — replaced by Contact Shadow Plane!
      obj.castShadow = false;
      obj.receiveShadow = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m || seenMats.has(m)) return;
        seenMats.add(m);
        stripHeavyTransmission(m);
        const mn = (m.name || '').toLowerCase();
        if (mn.includes('red_glass') || mn.includes('taillight') || mn.includes('brake_light')) {
          m.emissive = new THREE.Color(0xff1414);
          m.emissiveIntensity = 1.25;
          tailMats.push(m);
        } else if (mn.includes('lighta') || mn.includes('headlight') || mn.includes('drl')) {
          m.emissive = new THREE.Color(0xf2f8ff);
          m.emissiveIntensity = 1.3;
          headMats.push(m);
        } else if (isCarPaintMat(m, obj.name)) {
          paintMats.push(m);
        } else if (mn.includes('wheel1a') || mn.includes('rim_main') || mn.includes('rim_secondary')) {
          rimMats.push(m);
        }
      });
    }
  });

  const topWheels = wheelCandidates.filter(c => {
    let p = c.node.parent;
    while (p) {
      if (wheelCandidates.some(other => other.node === p)) return false;
      p = p.parent;
    }
    return true;
  });

  const wheelRigs = [];
  topWheels.forEach((wc) => {
    const parent = wc.node.parent;
    if (!parent) return;
    const wb = new THREE.Box3().setFromObject(wc.node);
    if (wb.isEmpty()) return;
    const worldCenter = wb.getCenter(new THREE.Vector3());
    const localCenter = parent.worldToLocal(worldCenter.clone());

    const steerPivot = new THREE.Group();
    steerPivot.position.copy(localCenter);
    const spinPivot = new THREE.Group();
    spinPivot.userData.isSpinPivot = true;
    steerPivot.add(spinPivot);

    parent.add(steerPivot);
    steerPivot.updateMatrixWorld(true);
    spinPivot.attach(wc.node);
    wheelRigs.push({ steerPivot, spinPivot, isFront: wc.isFront });
  });

  // Soft Contact Shadow Plane underneath car (huge GPU savings vs PCFSoftShadowMap!)
  const contactShadow = createContactShadow(normSize.x * 1.28, normSize.z * 1.16);
  root.add(contactShadow);

  const flames = createNitroFlames(normBox.max.z);
  root.add(flames);

  const underglow = createUnderglow();
  root.add(underglow);

  // SpotLights created only once and kept zero-intensity unless Night/Sunset + High/Medium
  const headLights = [];
  [-0.72, 0.72].forEach(x => {
    const spot = new THREE.SpotLight(0xfff4e0, 0, 68, Math.PI / 5.2, 0.55, 1.3);
    spot.position.set(x, 0.72, normBox.min.z - 0.1);
    spot.target.position.set(x * 1.1, 0.0, normBox.min.z - 34);
    root.add(spot);
    root.add(spot.target);
    headLights.push(spot);
  });

  return {
    id: spec.id,
    root,
    modelHolder,
    isFallback,
    boxSize: normSize,
    rearZ: normBox.max.z,
    frontZ: normBox.min.z,
    paintMats, rimMats, tailMats, headMats,
    wheelRigs,
    flames,
    underglow,
    contactShadow,
    headLights,
    allMeshes,

    setShadowCasting(enabled) {
      this.contactShadow.visible = !enabled;
      for (let i = 0; i < this.allMeshes.length; i++) {
        this.allMeshes[i].castShadow = enabled && i < 32;
      }
    },

    applyCustomization(paintHex, rimHex, _wingStyle, neonHex) {
      if (paintHex !== null && this.paintMats.length > 0) {
        this.paintMats.forEach(m => { m.color.setHex(paintHex); });
      }
      if (rimHex !== null && this.rimMats.length > 0) {
        this.rimMats.forEach(m => { m.color.setHex(rimHex); });
      }
      this.neonActive = neonHex > 0;
      if (this.neonActive) this.underglow.material.color.setHex(neonHex);
      else this.underglow.material.opacity = 0.0;
    },

    setLights(brakeAmt, headlightStrength, todId = 'sunset', allowSpotLights = true) {
      const tEm = 0.9 + brakeAmt * 3.8;
      this.tailMats.forEach(m => { m.emissiveIntensity = tEm; });
      const hEm = 0.6 + headlightStrength * 2.6;
      this.headMats.forEach(m => { m.emissiveIntensity = hEm; });
      const spotInt = allowSpotLights ? headlightStrength * 44 : 0;
      this.headLights.forEach(s => { s.intensity = spotInt; });
      if (this.neonActive) {
        this.underglow.material.opacity = todId === 'night' ? 0.86 : (todId === 'sunset' ? 0.58 : 0.08);
      } else {
        this.underglow.material.opacity = 0.0;
      }
    },

    updateWheels(wheelAngle, steerAngle) {
      for (const w of this.wheelRigs) {
        w.spinPivot.rotation.x = wheelAngle;
        if (w.isFront) w.steerPivot.rotation.y = steerAngle;
      }
    },

    setNitroFlames(intensity, time) {
      if (intensity <= 0.03) { this.flames.visible = false; return; }
      this.flames.visible = true;
      const pulse = 0.85 + Math.sin(time * 78) * 0.16 + Math.random() * 0.12;
      this.flames.scale.set(0.85 + intensity * 0.35, 0.85 + intensity * 0.35, (0.7 + intensity * 1.15) * pulse);
    }
  };
}

export function disposeCarRig(rig) {
  if (!rig || !rig.root) return;
  const disposedGeos = new Set();
  const disposedMats = new Set();
  const disposedTex = new Set();
  rig.root.traverse((obj) => {
    if (obj.geometry && !disposedGeos.has(obj.geometry)) {
      disposedGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m || disposedMats.has(m)) return;
        disposedMats.add(m);
        ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap'].forEach(k => {
          const tex = m[k];
          if (tex && tex !== sharedShadowTex && tex !== sharedUnderglowTex && !disposedTex.has(tex)) {
            disposedTex.add(tex);
            tex.dispose();
          }
        });
        m.dispose();
      });
    }
  });
}

export function evictUnusedRigs(keepIdsSet) {
  for (const [id, rig] of loadedCache.entries()) {
    if (!keepIdsSet.has(id)) {
      disposeCarRig(rig);
      loadedCache.delete(id);
    }
  }
}

export async function loadCarRig(spec, onProgress) {
  if (loadedCache.has(spec.id)) {
    if (onProgress) onProgress(100);
    return loadedCache.get(spec.id);
  }
  try {
    const gltf = await new Promise((resolve, reject) => {
      gltfLoader.load(
        spec.modelPath,
        resolve,
        (evt) => {
          if (onProgress && evt.total > 0) onProgress(Math.round((evt.loaded / evt.total) * 100));
        },
        reject
      );
    });
    const rig = normalizeCarRig(gltf.scene, spec, false);
    loadedCache.set(spec.id, rig);
    return rig;
  } catch (err) {
    console.warn(`Failed loading ${spec.modelPath}, using fallback:`, err);
    const fb = buildFallbackCar(spec);
    const rig = normalizeCarRig(fb, spec, true);
    return rig;
  }
}

export async function importCustomGlbFile(file, spec) {
  const url = URL.createObjectURL(file);
  try {
    const gltf = await new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));
    if (loadedCache.has(spec.id)) disposeCarRig(loadedCache.get(spec.id));
    const rig = normalizeCarRig(gltf.scene, spec, false);
    loadedCache.set(spec.id, rig);
    return rig;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function getLoadedRigList() {
  return Array.from(loadedCache.values()).filter(r => !r.isFallback);
}

export function createBotCloneFromRig(sourceRig, paintHex) {
  const clone = sourceRig.modelHolder.clone(true);
  const wheelPivots = [];
  const matCloneMap = new Map();

  clone.traverse((obj) => {
    if (obj.userData && obj.userData.isSpinPivot) {
      wheelPivots.push({ node: obj });
    }
    if (obj.isMesh && obj.material) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const newMats = mats.map((m) => {
        if (!m) return m;
        if (isCarPaintMat(m, obj.name)) {
          if (!matCloneMap.has(m)) {
            const cm = m.clone();
            cm.color = new THREE.Color(paintHex);
            matCloneMap.set(m, cm);
          }
          return matCloneMap.get(m);
        }
        return m;
      });
      obj.material = Array.isArray(obj.material) ? newMats : newMats[0];
    }
  });

  const wrap = new THREE.Group();
  wrap.add(clone);

  // Soft Contact Shadow under cloned AI/friend car
  const sh = createContactShadow(sourceRig.boxSize.x * 1.24, sourceRig.boxSize.z * 1.12);
  wrap.add(sh);

  // Glowing brake/tail bar
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xbb1111 });
  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.06), tlMat);
  tl.position.set(0, 0.72, sourceRig.rearZ - 0.08);
  wrap.add(tl);

  // Nitro flames for remote multiplayer racers
  const flames = createNitroFlames(sourceRig.rearZ);
  wrap.add(flames);

  return {
    root: wrap,
    paintMats: Array.from(matCloneMap.values()),
    updateWheels(wheelAngle) {
      for (const w of wheelPivots) w.node.rotation.x = wheelAngle;
    },
    setBrake(active) {
      tlMat.color.setHex(active ? 0xff2222 : 0x7a0d0d);
      tl.scale.setScalar(active ? 1.12 : 1.0);
    },
    setNitro(active, time = 0) {
      flames.visible = !!active;
      if (active) {
        const pulse = 0.85 + Math.sin(time * 74) * 0.16;
        flames.scale.set(1.0, 1.0, 1.25 * pulse);
      }
    }
  };
}
