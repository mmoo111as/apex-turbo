/* =====================================================================
   Apex Turbo — Three.js GLB Loader, Auto-Normalizer, Wheel Pivot Rig,
   Paint/Rim/Light Binder, Local GLB Preview Importer & Fallback Builder
===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./vendor/three/draco/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const loadedCache = new Map();

function buildFallbackCar(spec) {
  const g = new THREE.Group();
  const isSuv = spec.bodyClass === 'suv';
  const bodyH = isSuv ? 1.15 : 0.72;
  const bodyY = isSuv ? 0.92 : 0.60;

  const paintMat = new THREE.MeshPhysicalMaterial({ color: 0x0f8ee0, metalness: 0.72, roughness: 0.2, clearcoat: 1.0 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.3, roughness: 0.55 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0a1420, metalness: 0.2, roughness: 0.05, clearcoat: 1.0 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xff1818, emissive: 0xff1111, emissiveIntensity: 1.2 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfefff, emissiveIntensity: 1.5 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.98, bodyH, spec.targetLength * 0.94), paintMat);
  body.position.set(0, bodyY, 0);
  body.castShadow = true; body.receiveShadow = true;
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
  const wGeo = new THREE.CylinderGeometry(wRadius, wRadius, 0.30, 18);
  wGeo.rotateZ(Math.PI / 2);
  const rGeo = new THREE.CylinderGeometry(wRadius * 0.65, wRadius * 0.65, 0.32, 12);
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
  if (mn === '.001') return true; // Lamborghini Revuelto primary exterior paint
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

function createWingMesh(style) {
  if (style === 0) return null;
  const g = new THREE.Group();
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x161920, metalness: 0.45, roughness: 0.3 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, metalness: 0.5, roughness: 0.25, emissive: 0x0b4a5e, emissiveIntensity: 0.4 });

  if (style === 1) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.045, 0.26), carbonMat);
    blade.castShadow = true;
    g.add(blade);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.025, 0.06), accentMat);
    lip.position.set(0, 0.025, 0.11);
    g.add(lip);
  } else {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.055, 0.40), carbonMat);
    blade.position.y = 0.28; blade.castShadow = true;
    g.add(blade);
    [-0.42, 0.42].forEach(x => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 0.16), carbonMat);
      st.position.set(x, 0.12, -0.02);
      g.add(st);
    });
    [-1.04, 1.04].forEach(x => {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.50), carbonMat);
      ep.position.set(x, 0.26, 0.02);
      g.add(ep);
    });
  }
  return g;
}

function createNitroFlames(rearZ) {
  const group = new THREE.Group();
  const outerGeo = new THREE.ConeGeometry(0.16, 1.65, 10, 1, true);
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 0.82);

  const innerGeo = new THREE.ConeGeometry(0.085, 1.0, 10, 1, true);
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
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gr = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,0.92)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.38)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x22d3ee, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 5.8), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.03;
  return plane;
}

function normalizeCarRig(rawScene, spec, isFallback = false) {
  const root = new THREE.Group();
  const modelHolder = new THREE.Group();
  modelHolder.add(rawScene);
  root.add(modelHolder);

  modelHolder.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(modelHolder);
  const size = box.getSize(new THREE.Vector3());

  // Rotate sideways models so the longest horizontal axis aligns with Z
  if (size.x > size.z * 1.15) {
    modelHolder.rotation.y += Math.PI / 2;
    modelHolder.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(modelHolder);
  }
  const sz = box.getSize(new THREE.Vector3());

  // Detect Z-up models (like unrotated exports where height is tiny along Y)
  if (sz.y < Math.min(sz.x, sz.z) * 0.45 && sz.z > 0.5) {
    modelHolder.rotation.x = -Math.PI / 2;
    modelHolder.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(modelHolder);
  }

  // Scale uniformly to real target length (~4.58 - 4.84m)
  const szFinal = box.getSize(new THREE.Vector3());
  const curLen = Math.max(szFinal.z, 0.01);
  const scale = spec.targetLength / curLen;
  modelHolder.scale.multiplyScalar(scale);
  modelHolder.updateMatrixWorld(true);

  // Deterministic forward (-Z) alignment via spec.modelYawOffset (0 or Math.PI)
  if (typeof spec.modelYawOffset === 'number') {
    if (spec.modelYawOffset !== 0) {
      modelHolder.rotation.y += spec.modelYawOffset;
      modelHolder.updateMatrixWorld(true);
    }
  } else {
    let frontZSum = 0, frontCount = 0, rearZSum = 0, rearCount = 0;
    rawScene.traverse((obj) => {
      const info = classifyWheelName(obj.name);
      if (info) {
        const wb = new THREE.Box3().setFromObject(obj);
        if (!wb.isEmpty()) {
          const c = wb.getCenter(new THREE.Vector3());
          if (info.isFront) { frontZSum += c.z; frontCount++; }
          else { rearZSum += c.z; rearCount++; }
        }
      }
    });
    const frontAvg = frontCount > 0 ? (frontZSum / frontCount) : null;
    const rearAvg  = rearCount  > 0 ? (rearZSum / rearCount)   : null;
    if (frontAvg !== null && rearAvg !== null && frontAvg > rearAvg + 0.25) {
      modelHolder.rotation.y += Math.PI;
      modelHolder.updateMatrixWorld(true);
    }
  }

  // Center X=0, Z=0 and seat tires precisely on Y=0
  box = new THREE.Box3().setFromObject(modelHolder);
  const center = box.getCenter(new THREE.Vector3());
  modelHolder.position.x -= center.x;
  modelHolder.position.z -= center.z;
  modelHolder.position.y -= box.min.y;
  modelHolder.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(modelHolder);
  const normSize = normBox.getSize(new THREE.Vector3());

  // Collect materials & wheel pivots
  const paintMats = [];
  const rimMats = [];
  const tailMats = [];
  const headMats = [];
  const seenMats = new Set();
  const wheelCandidates = [];

  let meshCount = 0;
  rawScene.traverse((obj) => {
    const wInfo = classifyWheelName(obj.name);
    if (wInfo && obj.parent && !wheelCandidates.some(w => w.node === obj)) {
      wheelCandidates.push({ node: obj, ...wInfo });
    }
    if (obj.isMesh) {
      meshCount++;
      obj.castShadow = meshCount < 160; // keep FPS silky smooth on high-poly GLBs
      obj.receiveShadow = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m || seenMats.has(m)) return;
        seenMats.add(m);
        const mn = (m.name || '').toLowerCase();
        const objName = (obj.name || '').toLowerCase();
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

  // Wrap detected wheels in centered spin/steer pivots
  const wheelRigs = [];
  // Filter to top-most matching wheel nodes (avoid double-wrapping children)
  const topWheels = wheelCandidates.filter(c => {
    let p = c.node.parent;
    while (p) {
      if (wheelCandidates.some(other => other.node === p)) return false;
      p = p.parent;
    }
    return true;
  });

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

  // Attachments: Nitro flames, Underglow, Real Headlight SpotLights (clean factory silhouette — NO added black rear wing!)
  const flames = createNitroFlames(normBox.max.z);
  root.add(flames);

  const underglow = createUnderglow();
  root.add(underglow);

  // Real Headlight SpotLights (active at Night/Sunset)
  const headLights = [];
  [-0.72, 0.72].forEach(x => {
    const spot = new THREE.SpotLight(0xfff4e0, 0, 75, Math.PI / 5.2, 0.55, 1.3);
    spot.position.set(x, 0.72, normBox.min.z - 0.1);
    spot.target.position.set(x * 1.1, 0.0, normBox.min.z - 36);
    root.add(spot);
    root.add(spot.target);
    headLights.push(spot);
  });

  const rig = {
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
    headLights,

    applyCustomization(paintHex, rimHex, _wingStyle, neonHex) {
      if (paintHex !== null && this.paintMats.length > 0) {
        this.paintMats.forEach(m => { m.color.setHex(paintHex); });
      }
      if (rimHex !== null && this.rimMats.length > 0) {
        this.rimMats.forEach(m => { m.color.setHex(rimHex); });
      }
      this.neonActive = neonHex > 0;
      if (this.neonActive) {
        this.underglow.material.color.setHex(neonHex);
      } else {
        this.underglow.material.opacity = 0.0;
      }
    },

    setLights(brakeAmt, headlightStrength, todId = 'sunset') {
      const tEm = 0.9 + brakeAmt * 3.8;
      this.tailMats.forEach(m => { m.emissiveIntensity = tEm; });
      const hEm = 0.6 + headlightStrength * 2.6;
      this.headMats.forEach(m => { m.emissiveIntensity = hEm; });
      const spotInt = headlightStrength * 48;
      this.headLights.forEach(s => { s.intensity = spotInt; });
      if (this.neonActive) {
        this.underglow.material.opacity = todId === 'night' ? 0.86 : (todId === 'sunset' ? 0.60 : 0.08);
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

  return rig;
}

export async function loadCarRig(spec, onProgress) {
  if (loadedCache.has(spec.id)) {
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

// Fast clone(true) of a REAL loaded .glb car for rival/traffic bots with unique metallic paint & wheel spin!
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
        const mn = (m.name || '').toLowerCase();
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

  // Subtle glowing brake/tail bar (brightens on braking for realistic MP sync)
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xbb1111 });
  const tl = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.08, 0.06),
    tlMat
  );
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
