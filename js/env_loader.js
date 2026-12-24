/* =====================================================================
   Apex Turbo — Real 3D Environment GLB Asset Loader & Auto-Normalizer
   (Palms, Snowy Pines, Fallen Tree — no giant concert fence or flying bridge!)
===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./vendor/three/draco/');
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);

const ENV_FILES = {
  palm2:      { url: './assets/env/realistic_palm_tree_2_free.glb',          targetHeight: 11.2, singlePalm: true },
  palm4:      { url: './assets/env/realistic_palm_tree_4_free.glb',          targetHeight: 10.6 },
  pines:      { url: './assets/env/snowy_pine_trees_pack__ps1_low_poly.glb', targetHeight: 11.2 },
  fallenTree: { url: './assets/env/snowy_fallen_tree.glb',                   targetLength: 7.4  },
  highway:    { url: './assets/env/nfs_undercover_ds_-_highway_battle.glb',  targetLength: 190 },
};

function normalizeEnvModel(rawInput, cfg) {
  let raw = rawInput;
  const root = new THREE.Group();
  const holder = new THREE.Group();

  // Extract one complete hero palm (M_Palm_P2_31) with solid trunk from the multi-palm pack
  if (cfg.singlePalm) {
    let chosen = null;
    raw.traverse((o) => {
      if (!chosen && !o.isMesh && o.name && o.name.includes('M_Palm_P2_31')) chosen = o;
    });
    if (chosen) raw = chosen;
  }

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
  // Embed slightly below y=0 (-0.3m) so bases are always firmly planted in ground!
  holder.position.y -= (box.min.y + 0.30);

  raw.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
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

export function loadAllEnvAssets(onReady) {
  const out = {};
  Object.entries(ENV_FILES).forEach(([key, cfg]) => {
    loader.load(
      cfg.url,
      (gltf) => {
        try {
          out[key] = normalizeEnvModel(gltf.scene, cfg);
          if (onReady) onReady(key, out[key], out);
        } catch (err) {
          console.warn('Env normalize failed:', key, err);
        }
      },
      undefined,
      (err) => console.warn('Env load failed:', cfg.url, err)
    );
  });
  return out;
}
