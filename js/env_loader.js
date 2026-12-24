/* =====================================================================
   Apex Turbo — Strict Lazy Environment GLB Asset Loader
   Only loads assets needed by the active biome (no eager boot downloads!)
===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./vendor/three/draco/');
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);

const ENV_FILES = {
  pines:      { url: './assets/env/snowy_pine_trees_pack__ps1_low_poly.glb', targetHeight: 11.2 },
  fallenTree: { url: './assets/env/snowy_fallen_tree.glb',                   targetLength: 7.4  },
  highway:    { url: './assets/env/nfs_undercover_ds_-_highway_battle.glb',  targetLength: 190  },
};

const envCache = {};
const inFlight = new Set();

function normalizeEnvModel(raw, cfg) {
  const root = new THREE.Group();
  const holder = new THREE.Group();
  holder.add(raw);
  root.add(holder);

  holder.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(holder);
  let size = box.getSize(new THREE.Vector3());

  if (cfg.targetHeight && size.y < Math.min(size.x, size.z) * 0.45 && size.z > size.y * 1.5) {
    holder.rotation.x = -Math.PI / 2;
    holder.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(holder);
    size = box.getSize(new THREE.Vector3());
  }

  let scale = 1;
  if (cfg.targetHeight) scale = cfg.targetHeight / Math.max(size.y, 0.01);
  else if (cfg.targetLength) scale = cfg.targetLength / Math.max(size.z, size.x, 0.01);
  holder.scale.multiplyScalar(scale);
  holder.updateMatrixWorld(true);

  box = new THREE.Box3().setFromObject(holder);
  const center = box.getCenter(new THREE.Vector3());
  holder.position.x -= center.x;
  holder.position.z -= center.z;
  holder.position.y -= (box.min.y + 0.30);

  raw.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        const mn = (m.name || '').toLowerCase();
        if (mn.includes('trunk') || mn.includes('bark') || mn.includes('wood')) {
          m.transparent = false; m.alphaTest = 0; m.depthWrite = true;
        } else if (m.transparent && m.alphaTest === 0 && m.map) {
          m.alphaTest = 0.35;
        }
        m.side = THREE.DoubleSide;
      });
    }
  });

  return root;
}

export function loadEnvForBiome(envId, gfxQuality, onReady) {
  const needed = [];
  if (envId === 'mountain' || envId === 'ice') needed.push('pines');
  if (envId === 'ice') needed.push('fallenTree');
  // Highway skyline backdrop only loads on Rain + High quality (594 meshes!)
  if (envId === 'rain' && gfxQuality === 'high') needed.push('highway');

  needed.forEach((key) => {
    if (envCache[key] || inFlight.has(key)) return;
    const cfg = ENV_FILES[key];
    if (!cfg) return;
    inFlight.add(key);
    loader.load(
      cfg.url,
      (gltf) => {
        inFlight.delete(key);
        try {
          envCache[key] = normalizeEnvModel(gltf.scene, cfg);
          if (onReady) onReady(key, envCache[key], envCache);
        } catch (err) {
          console.warn('Env normalize failed:', key, err);
        }
      },
      undefined,
      (err) => {
        inFlight.delete(key);
        console.warn('Env load failed:', cfg.url, err);
      }
    );
  });

  return envCache;
}
