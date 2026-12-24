/* =====================================================================
   Apex Turbo — High-Resolution 1024x1024 Procedural PBR Texture Generator
   (Color + Bump/Normal + Roughness maps for Road, Ground & Rocks)
===================================================================== */
import * as THREE from 'three';

const cache = new Map();

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function configureTex(canvas, repeatX, repeatY, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function getRoadPBR(envId) {
  const key = `road_${envId}`;
  if (cache.has(key)) return cache.get(key);

  const S = 1024;
  const colC = document.createElement('canvas'); colC.width = S; colC.height = S;
  const colX = colC.getContext('2d');
  const bmpC = document.createElement('canvas'); bmpC.width = S; bmpC.height = S;
  const bmpX = bmpC.getContext('2d');
  const rghC = document.createElement('canvas'); rghC.width = S; rghC.height = S;
  const rghX = rghC.getContext('2d');

  const rand = seededRand(envId === 'ice' ? 404 : envId === 'rain' ? 303 : envId === 'mountain' ? 202 : 101);

  // Base road tone — ALWAYS sharply distinct from desert sand or snow!
  const baseColor = envId === 'ice' ? '#36546d' : (envId === 'rain' ? '#13171f' : (envId === 'mountain' ? '#1f232b' : '#1b1d22'));
  const baseRough = envId === 'rain' ? 58 : (envId === 'ice' ? 76 : 196);
  colX.fillStyle = baseColor; colX.fillRect(0, 0, S, S);
  bmpX.fillStyle = '#808080'; bmpX.fillRect(0, 0, S, S);
  rghX.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`; rghX.fillRect(0, 0, S, S);

  // Fine asphalt mineral aggregate grain
  const grainCount = 48000;
  for (let i = 0; i < grainCount; i++) {
    const x = rand() * S, y = rand() * S;
    const sz = rand() < 0.85 ? 2 : 3;
    const bright = rand() > 0.5;
    if (envId === 'ice') {
      colX.fillStyle = bright ? 'rgba(215,238,255,0.14)' : 'rgba(18,34,52,0.18)';
    } else {
      colX.fillStyle = bright ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.12)';
    }
    colX.fillRect(x, y, sz, sz);
    const bv = bright ? 168 : 92;
    bmpX.fillStyle = `rgb(${bv},${bv},${bv})`;
    bmpX.fillRect(x, y, sz, sz);
  }

  // Subtle realistic cracks along asphalt
  colX.strokeStyle = envId === 'ice' ? 'rgba(235,248,255,0.34)' : 'rgba(8,10,14,0.55)';
  bmpX.strokeStyle = 'rgba(25,25,25,0.75)';
  colX.lineWidth = 1.6; bmpX.lineWidth = 2.0;
  for (let i = 0; i < 18; i++) {
    let cx = 60 + rand() * (S - 120), cy = rand() * S;
    colX.beginPath(); bmpX.beginPath();
    colX.moveTo(cx, cy); bmpX.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (rand() - 0.5) * 26; cy += 18 + rand() * 34;
      colX.lineTo(cx, cy); bmpX.lineTo(cx, cy);
    }
    colX.stroke(); bmpX.stroke();
  }

  // Shiny polished tire wear tracks in all 5 lanes
  const laneCenters = [0.14, 0.32, 0.50, 0.68, 0.86];
  laneCenters.forEach(lf => {
    [-0.042, 0.042].forEach(off => {
      const tx = (lf + off) * S;
      const gr = colX.createLinearGradient(tx - 24, 0, tx + 24, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(0.5, envId === 'ice' ? 'rgba(180,220,248,0.16)' : 'rgba(0,0,0,0.22)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      colX.fillStyle = gr; colX.fillRect(tx - 24, 0, 48, S);

      const rv = envId === 'rain' ? 28 : (envId === 'ice' ? 42 : 122);
      const rgr = rghX.createLinearGradient(tx - 24, 0, tx + 24, 0);
      rgr.addColorStop(0, `rgba(${baseRough},${baseRough},${baseRough},0)`);
      rgr.addColorStop(0.5, `rgba(${rv},${rv},${rv},0.85)`);
      rgr.addColorStop(1, `rgba(${baseRough},${baseRough},${baseRough},0)`);
      rghX.fillStyle = rgr; rghX.fillRect(tx - 24, 0, 48, S);
    });
  });

  // Wet rain puddles specular sheen
  if (envId === 'rain' || envId === 'ice') {
    for (let i = 0; i < 24; i++) {
      const px = rand() * S, py = rand() * S, pr = 30 + rand() * 85;
      const rg = rghX.createRadialGradient(px, py, 6, px, py, pr);
      rg.addColorStop(0, 'rgba(12,12,12,0.95)');
      rg.addColorStop(1, 'rgba(12,12,12,0)');
      rghX.fillStyle = rg; rghX.beginPath(); rghX.arc(px, py, pr, 0, Math.PI * 2); rghX.fill();
    }
  }

  // Red & White motorsport rumble curbs along outer edges
  const curbW = 28;
  const stripeH = 64;
  for (let y = 0; y < S; y += stripeH) {
    const isRed = (Math.floor(y / stripeH) % 2) === 0;
    const c = envId === 'ice' ? (isRed ? '#0284c7' : '#f1f5f9') : (isRed ? '#d62828' : '#f1f5f9');
    colX.fillStyle = c;
    colX.fillRect(0, y, curbW, stripeH);
    colX.fillRect(S - curbW, y, curbW, stripeH);
    bmpX.fillStyle = '#c8c8c8';
    bmpX.fillRect(0, y, curbW, stripeH - 4);
    bmpX.fillRect(S - curbW, y, curbW, stripeH - 4);
  }

  // Crisp solid yellow/amber outer edge lines
  colX.fillStyle = envId === 'ice' ? '#7dd3fc' : '#f59e0b';
  colX.fillRect(curbW + 14, 0, 12, S);
  colX.fillRect(S - curbW - 26, 0, 12, S);

  // Crisp dashed white lane dividers (5 lanes -> 4 dividers)
  colX.fillStyle = 'rgba(248, 250, 252, 0.92)';
  [0.23, 0.41, 0.59, 0.77].forEach(f => {
    const lx = Math.round(f * S) - 5;
    for (let y = 0; y < S; y += 128) {
      colX.fillRect(lx, y + 18, 10, 68);
    }
  });

  // Subtle cat-eye reflectors between dashes
  colX.fillStyle = '#e0f2fe';
  [0.23, 0.41, 0.59, 0.77].forEach(f => {
    const lx = Math.round(f * S) - 4;
    for (let y = 0; y < S; y += 128) colX.fillRect(lx, y + 104, 8, 8);
  });

  const result = {
    map: configureTex(colC, 1, 14, true),
    bumpMap: configureTex(bmpC, 1, 14, false),
    roughnessMap: configureTex(rghC, 1, 14, false),
    bumpScale: envId === 'rain' ? 0.015 : 0.045,
    roughness: envId === 'rain' ? 0.55 : (envId === 'ice' ? 0.45 : 0.92),
    metalness: envId === 'rain' ? 0.42 : (envId === 'ice' ? 0.28 : 0.08),
  };
  cache.set(key, result);
  return result;
}

export function getGroundPBR(envId) {
  const key = `ground_${envId}`;
  if (cache.has(key)) return cache.get(key);

  const S = 1024;
  const colC = document.createElement('canvas'); colC.width = S; colC.height = S;
  const colX = colC.getContext('2d');
  const bmpC = document.createElement('canvas'); bmpC.width = S; bmpC.height = S;
  const bmpX = bmpC.getContext('2d');
  const rghC = document.createElement('canvas'); rghC.width = S; rghC.height = S;
  const rghX = rghC.getContext('2d');

  const rand = seededRand(envId === 'ice' ? 808 : envId === 'rain' ? 707 : envId === 'mountain' ? 606 : 505);

  if (envId === 'desert') {
    colX.fillStyle = '#c8945e'; colX.fillRect(0, 0, S, S);
    bmpX.fillStyle = '#808080'; bmpX.fillRect(0, 0, S, S);
    rghX.fillStyle = '#ececec'; rghX.fillRect(0, 0, S, S);
    // Wind-rippled golden sand dunes
    for (let y = 0; y < S; y += 6) {
      const w = Math.sin(y * 0.055) * 14 + Math.sin(y * 0.14) * 5;
      const g = Math.floor(110 + (w / 19) * 34);
      colX.fillStyle = w > 0 ? 'rgba(245,204,142,0.22)' : 'rgba(130,78,38,0.22)';
      colX.fillRect(0, y, S, 5);
      bmpX.fillStyle = `rgb(${g},${g},${g})`;
      bmpX.fillRect(0, y, S, 5);
    }
    for (let i = 0; i < 36000; i++) {
      const x = rand() * S, y = rand() * S;
      colX.fillStyle = rand() > 0.5 ? 'rgba(255,228,180,0.14)' : 'rgba(120,72,30,0.14)';
      colX.fillRect(x, y, 2, 2);
    }
  } else if (envId === 'ice') {
    colX.fillStyle = '#dfeef9'; colX.fillRect(0, 0, S, S);
    bmpX.fillStyle = '#909090'; bmpX.fillRect(0, 0, S, S);
    rghX.fillStyle = '#a0a0a0'; rghX.fillRect(0, 0, S, S);
    for (let i = 0; i < 160; i++) {
      const px = rand() * S, py = rand() * S, r = 24 + rand() * 85;
      const g = colX.createRadialGradient(px, py, 4, px, py, r);
      g.addColorStop(0, rand() > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(165,206,236,0.32)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      colX.fillStyle = g; colX.beginPath(); colX.arc(px, py, r, 0, Math.PI * 2); colX.fill();
    }
    for (let i = 0; i < 14000; i++) {
      colX.fillStyle = 'rgba(255,255,255,0.5)'; colX.fillRect(rand()*S, rand()*S, 2, 2);
      rghX.fillStyle = '#383838'; rghX.fillRect(rand()*S, rand()*S, 2, 2);
    }
  } else if (envId === 'rain') {
    colX.fillStyle = '#1f2b29'; colX.fillRect(0, 0, S, S);
    bmpX.fillStyle = '#808080'; bmpX.fillRect(0, 0, S, S);
    rghX.fillStyle = '#6e6e6e'; rghX.fillRect(0, 0, S, S);
    for (let i = 0; i < 24000; i++) {
      colX.fillStyle = rand() > 0.5 ? 'rgba(56,78,72,0.22)' : 'rgba(12,18,16,0.28)';
      colX.fillRect(rand()*S, rand()*S, 3, 3);
    }
  } else {
    // Mountain alpine gravel & pine earth
    colX.fillStyle = '#3f4a3c'; colX.fillRect(0, 0, S, S);
    bmpX.fillStyle = '#808080'; bmpX.fillRect(0, 0, S, S);
    rghX.fillStyle = '#dedede'; rghX.fillRect(0, 0, S, S);
    for (let i = 0; i < 28000; i++) {
      const b = rand() > 0.5;
      colX.fillStyle = b ? 'rgba(98,112,82,0.22)' : 'rgba(34,38,32,0.25)';
      colX.fillRect(rand()*S, rand()*S, 3, 3);
      const gv = b ? 155 : 95; bmpX.fillStyle = `rgb(${gv},${gv},${gv})`; bmpX.fillRect(rand()*S, rand()*S, 3, 3);
    }
  }

  const result = {
    map: configureTex(colC, 18, 18, true),
    bumpMap: configureTex(bmpC, 18, 18, false),
    roughnessMap: configureTex(rghC, 18, 18, false),
    bumpScale: 0.14,
    roughness: envId === 'ice' ? 0.48 : (envId === 'rain' ? 0.42 : 0.94),
  };
  cache.set(key, result);
  return result;
}

export function getRockPBR(envId) {
  const key = `rock_${envId}`;
  if (cache.has(key)) return cache.get(key);

  const S = 512;
  const colC = document.createElement('canvas'); colC.width = S; colC.height = S;
  const colX = colC.getContext('2d');
  const bmpC = document.createElement('canvas'); bmpC.width = S; bmpC.height = S;
  const bmpX = bmpC.getContext('2d');
  const rand = seededRand(909);

  const layers = envId === 'desert'
    ? ['#8c4529', '#a65734', '#70351f', '#bd6c40']
    : envId === 'ice'
      ? ['#9eb4c8', '#cbdbe8', '#758fa6', '#edf5fc']
      : ['#444c59', '#5a626f', '#2f3540', '#697280'];

  colX.fillStyle = layers[0]; colX.fillRect(0, 0, S, S);
  bmpX.fillStyle = '#808080'; bmpX.fillRect(0, 0, S, S);

  // Stratified natural stone bands
  for (let y = 0; y < S; y += 8) {
    colX.fillStyle = layers[Math.floor(rand() * layers.length)];
    colX.globalAlpha = 0.55;
    colX.fillRect(0, y, S, 10 + rand() * 12);
    const bv = Math.floor(80 + rand() * 110);
    bmpX.fillStyle = `rgb(${bv},${bv},${bv})`;
    bmpX.fillRect(0, y, S, 10);
  }
  colX.globalAlpha = 1;
  for (let i = 0; i < 8000; i++) {
    colX.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    colX.fillRect(rand()*S, rand()*S, 3, 2);
  }

  const res = {
    map: configureTex(colC, 2, 2, true),
    bumpMap: configureTex(bmpC, 2, 2, false),
    bumpScale: 0.22,
    roughness: envId === 'ice' ? 0.55 : 0.90,
  };
  cache.set(key, res);
  return res;
}
