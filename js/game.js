/* =====================================================================
   Apex Turbo — Main WebGL Engine, Realistic Physics, Real Nitro,
   3D Garage & Tuning, Traffic Rivals, Capsules, Jumps & Audio Studio
===================================================================== */
(() => {
  'use strict';

  const Data = window.ApexData;
  const Meshes = window.ApexMeshes;
  const AudioSys = window.ApexAudio;

  /* -------------------------------------------------------------------
     0. PWA SERVICE WORKER & INSTALL PROMPT
  ------------------------------------------------------------------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  let deferredInstallPrompt = null;
  const elBtnInstall = document.getElementById('btn-install');
  const elModalIos = document.getElementById('modal-ios');

  const isStandalone = () =>
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  const isIOS = () =>
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  if (isIOS() && !isStandalone()) elBtnInstall.classList.add('visible');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isStandalone()) elBtnInstall.classList.add('visible');
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    elBtnInstall.classList.remove('visible');
  });
  elBtnInstall.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        const res = await deferredInstallPrompt.userChoice;
        if (res && res.outcome === 'accepted') elBtnInstall.classList.remove('visible');
      } catch (_) {}
      deferredInstallPrompt = null;
    } else if (isIOS()) {
      elModalIos.classList.add('open');
    }
  });
  document.getElementById('btn-close-ios').addEventListener('click', () => elModalIos.classList.remove('open'));
  elModalIos.addEventListener('click', (e) => { if (e.target === elModalIos) elModalIos.classList.remove('open'); });

  /* -------------------------------------------------------------------
     1. MATH UTILITIES
  ------------------------------------------------------------------- */
  const Mat4 = {
    create() { const m = new Float32Array(16); m[0]=m[5]=m[10]=m[15]=1; return m; },
    multiply(out, a, b) {
      const a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7];
      const a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
      let b0,b1,b2,b3;
      b0=b[0];b1=b[1];b2=b[2];b3=b[3];
      out[0]=b0*a00+b1*a10+b2*a20+b3*a30; out[1]=b0*a01+b1*a11+b2*a21+b3*a31;
      out[2]=b0*a02+b1*a12+b2*a22+b3*a32; out[3]=b0*a03+b1*a13+b2*a23+b3*a33;
      b0=b[4];b1=b[5];b2=b[6];b3=b[7];
      out[4]=b0*a00+b1*a10+b2*a20+b3*a30; out[5]=b0*a01+b1*a11+b2*a21+b3*a31;
      out[6]=b0*a02+b1*a12+b2*a22+b3*a32; out[7]=b0*a03+b1*a13+b2*a23+b3*a33;
      b0=b[8];b1=b[9];b2=b[10];b3=b[11];
      out[8]=b0*a00+b1*a10+b2*a20+b3*a30; out[9]=b0*a01+b1*a11+b2*a21+b3*a31;
      out[10]=b0*a02+b1*a12+b2*a22+b3*a32; out[11]=b0*a03+b1*a13+b2*a23+b3*a33;
      b0=b[12];b1=b[13];b2=b[14];b3=b[15];
      out[12]=b0*a00+b1*a10+b2*a20+b3*a30; out[13]=b0*a01+b1*a11+b2*a21+b3*a31;
      out[14]=b0*a02+b1*a12+b2*a22+b3*a32; out[15]=b0*a03+b1*a13+b2*a23+b3*a33;
      return out;
    },
    perspective(out, fovyRad, aspect, near, far) {
      const f = 1.0 / Math.tan(fovyRad * 0.5);
      out.fill(0);
      out[0] = f / aspect; out[5] = f; out[11] = -1;
      const nf = 1 / (near - far);
      out[10] = (far + near) * nf; out[14] = (2 * far * near) * nf;
      return out;
    },
    lookAt(out, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
      let zx = ex - cx, zy = ey - cy, zz = ez - cz;
      let len = Math.hypot(zx, zy, zz) || 1;
      zx/=len; zy/=len; zz/=len;
      let xx = uy*zz - uz*zy, xy = uz*zx - ux*zz, xz = ux*zy - uy*zx;
      len = Math.hypot(xx, xy, xz) || 1;
      xx/=len; xy/=len; xz/=len;
      const yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
      out[0]=xx; out[1]=yx; out[2]=zx; out[3]=0;
      out[4]=xy; out[5]=yy; out[6]=zy; out[7]=0;
      out[8]=xz; out[9]=yz; out[10]=zz; out[11]=0;
      out[12]=-(xx*ex+xy*ey+xz*ez); out[13]=-(yx*ex+yy*ey+yz*ez); out[14]=-(zx*ex+zy*ey+zz*ez); out[15]=1;
      return out;
    },
    composeTRS(out, tx, ty, tz, rx, ry, rz, sx, sy, sz) {
      const cx=Math.cos(rx), sxr=Math.sin(rx), cy=Math.cos(ry), syr=Math.sin(ry), cz=Math.cos(rz), szr=Math.sin(rz);
      out[0]=(cy*cz+syr*sxr*szr)*sx; out[1]=(cx*szr)*sx; out[2]=(-syr*cz+cy*sxr*szr)*sx; out[3]=0;
      out[4]=(-cy*szr+syr*sxr*cz)*sy; out[5]=(cx*cz)*sy; out[6]=(syr*szr+cy*sxr*cz)*sy; out[7]=0;
      out[8]=(syr*cx)*sz; out[9]=(-sxr)*sz; out[10]=(cy*cx)*sz; out[11]=0;
      out[12]=tx; out[13]=ty; out[14]=tz; out[15]=1;
      return out;
    }
  };

  function invertMat4(out, a) {
    const a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7];
    const a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
    const b00=a00*a11-a01*a10, b01=a00*a12-a02*a10, b02=a00*a13-a03*a10, b03=a01*a12-a02*a11;
    const b04=a01*a13-a03*a11, b05=a02*a13-a03*a12, b06=a20*a31-a21*a30, b07=a20*a32-a22*a30;
    const b08=a20*a33-a23*a30, b09=a21*a32-a22*a31, b10=a21*a33-a23*a31, b11=a22*a33-a23*a32;
    let det = b00*b11 - b01*b10 + b02*b09 + b03*b08 - b04*b07 + b05*b06;
    if (!det) return out;
    det = 1.0 / det;
    out[0]=(a11*b11-a12*b10+a13*b09)*det; out[1]=(a02*b10-a01*b11-a03*b09)*det;
    out[2]=(a31*b05-a32*b04+a33*b03)*det; out[3]=(a22*b04-a21*b05-a23*b03)*det;
    out[4]=(a12*b08-a10*b11-a13*b07)*det; out[5]=(a00*b11-a02*b08+a03*b07)*det;
    out[6]=(a32*b02-a30*b05-a33*b01)*det; out[7]=(a20*b05-a22*b02+a23*b01)*det;
    out[8]=(a10*b10-a11*b08+a13*b06)*det; out[9]=(a01*b08-a00*b10-a03*b06)*det;
    out[10]=(a30*b04-a31*b02+a33*b00)*det; out[11]=(a21*b02-a20*b04-a23*b00)*det;
    out[12]=(a11*b07-a10*b09-a12*b06)*det; out[13]=(a00*b09-a01*b07+a02*b06)*det;
    out[14]=(a31*b01-a30*b03-a32*b00)*det; out[15]=(a20*b03-a21*b01+a22*b00)*det;
    return out;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function mixRGB(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  /* -------------------------------------------------------------------
     2. WEBGL SETUP & SHADERS
  ------------------------------------------------------------------- */
  const gameRoot = document.getElementById('game-root');
  const glCanvas = document.getElementById('gl-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  const fxCtx = fxCanvas.getContext('2d');
  const speedoCanvas = document.getElementById('speedo-canvas');
  const speedoCtx = speedoCanvas.getContext('2d');

  const gl = glCanvas.getContext('webgl', { antialias: true, alpha: false, depth: true, powerPreference: 'high-performance' })
    || glCanvas.getContext('experimental-webgl');

  if (!gl) {
    document.getElementById('webgl-error').style.display = 'flex';
    return;
  }

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Shader error:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  function createProgram(vsSrc, fsSrc, attribs, uniforms) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    const loc = { program: p, a: {}, u: {} };
    attribs.forEach(n => { loc.a[n] = gl.getAttribLocation(p, n); });
    uniforms.forEach(n => { loc.u[n] = gl.getUniformLocation(p, n); });
    return loc;
  }

  const skyProg = createProgram(
    `attribute vec2 aPos; varying vec2 vUv; void main() { vUv = aPos; gl_Position = vec4(aPos, 0.9999, 1.0); }`,
    `precision highp float; varying vec2 vUv;
     uniform mat4 uInvVP; uniform vec3 uSunDir, uSkyTop, uSkyMid, uSkyHorizon, uSunColor;
     uniform float uTime, uStars;
     float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
     float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
       return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
     float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.07; a*=0.5; } return v; }
     void main() {
       vec4 wf = uInvVP * vec4(vUv, 1.0, 1.0);
       vec3 dir = normalize(wf.xyz / wf.w);
       float elev = max(dir.y, -0.05);
       vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.24, elev));
       col = mix(col, uSkyTop, smoothstep(0.18, 0.78, elev));
       vec3 sDir = normalize(uSunDir);
       float sd = max(dot(dir, sDir), 0.0);
       col += uSunColor * pow(sd, 7.0) * 0.42 + uSunColor * pow(sd, 48.0) * 0.65;
       col += vec3(1.0, 0.97, 0.9) * smoothstep(0.9968, 0.9991, sd) * 1.45;
       if (dir.y > 0.015) {
         vec2 cp = dir.xz / (dir.y + 0.16) * 1.35 + vec2(uTime*0.004, -uTime*0.014);
         float c = fbm(cp) * fbm(cp*0.55 + 3.2);
         float cm = smoothstep(0.18, 0.52, c) * smoothstep(0.015, 0.18, dir.y) * smoothstep(0.85, 0.2, dir.y);
         col = mix(col, mix(uSkyMid*1.15, uSunColor*1.25+vec3(0.18), pow(sd,2.0)*0.8+0.15), cm*0.52);
       }
       if (uStars > 0.01 && dir.y > 0.08) {
         vec2 sp = floor((dir.xz / (dir.y + 0.25)) * 180.0);
         float st = hash(sp);
         if (st > 0.993) col += vec3(0.82, 0.9, 1.0) * (st - 0.993) * 110.0 * uStars * (0.6 + 0.4*sin(uTime*2.5+st*90.0)) * smoothstep(0.08, 0.35, dir.y);
       }
       if (dir.y < 0.0) col = mix(uSkyHorizon, uSkyHorizon*0.42, smoothstep(0.0, -0.25, dir.y));
       gl_FragColor = vec4(col, 1.0);
     }`,
    ['aPos'], ['uInvVP','uSunDir','uSkyTop','uSkyMid','uSkyHorizon','uSunColor','uTime','uStars']
  );

  const roadProg = createProgram(
    `attribute vec3 aPos; uniform mat4 uVP; varying vec3 vWorldPos; void main(){ vWorldPos=aPos; gl_Position=uVP*vec4(aPos,1.0); }`,
    `precision highp float; varying vec3 vWorldPos;
     uniform float uDist, uCarX, uBraking, uNitro, uLampSpacing, uFogDensity, uLampGlow;
     uniform vec3 uCamPos, uSunDir, uSunColor, uFogColor, uSkyHorizon, uNeonColor;
     float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
     float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
       return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
     void main() {
       float x = vWorldPos.x, z = vWorldPos.z, worldZ = -z + uDist;
       float distCam = length(vWorldPos - uCamPos), absX = abs(x);
       vec3 V = normalize(uCamPos - vWorldPos), L = normalize(uSunDir), N = vec3(0,1,0);
       vec3 col; float specPow = 24.0, specAmt = 0.25;
       if (absX < 8.75) {
         float grain = noise(vec2(x*7.5, worldZ*1.8));
         float micro = noise(vec2(x*26.0, worldZ*9.0));
         float base = 0.075 + grain*0.032 + micro*0.02 + noise(vec2(x*2.2, worldZ*0.09))*0.018;
         float lanePos = mod(x + 8.5, 3.4) - 1.7;
         float tireTrack = exp(-pow((abs(lanePos)-0.85)*3.8, 2.0));
         base -= tireTrack*0.016;
         col = vec3(base*0.96, base*0.98, base*1.05);
         float fadeAA = smoothstep(380.0, 40.0, abs(z));
         float d1 = abs(absX-1.7), d2 = abs(absX-5.1);
         col = mix(col, vec3(0.92,0.94,0.98), clamp((step(d1,0.075)+step(d2,0.075))*step(0.45,fract(worldZ/12.0))*(0.65+0.35*fadeAA),0.0,1.0));
         col = mix(col, vec3(0.98,0.72,0.16), smoothstep(0.11,0.05,abs(absX-8.28))*0.92);
         float studZ = abs(fract((worldZ+2.8)/12.0)-0.5);
         col += vec3(0.85,0.96,1.0) * (smoothstep(0.12,0.04,d1)+smoothstep(0.12,0.04,d2)) * smoothstep(0.032,0.008,studZ) * 0.95;
         col += uSkyHorizon * pow(1.0-max(dot(N,V),0.0), 4.0) * (0.28 + tireTrack*0.24);
         specPow = mix(36.0, 74.0, tireTrack); specAmt = mix(0.28, 0.58, tireTrack);
       } else if (absX < 9.25) {
         col = mix(vec3(0.76,0.11,0.11), vec3(0.88,0.89,0.92), step(0.5, fract(worldZ/3.2))); specAmt = 0.08;
       } else {
         float sandN = noise(vec2(x*0.14, worldZ*0.09))*0.65 + noise(vec2(x*0.55, worldZ*0.32))*0.35;
         col = mix(mix(vec3(0.16,0.14,0.13), vec3(0.27,0.22,0.18), sandN), vec3(0.21,0.22,0.25), (1.0-smoothstep(9.25,13.0,absX))*0.88);
         specAmt = 0.03;
       }
       vec3 H = normalize(L+V);
       col += uSunColor * pow(max(dot(N,H),0.0), specPow) * specAmt;
       float localZ = mod(worldZ + uLampSpacing*0.5, uLampSpacing) - uLampSpacing*0.5;
       float pools = exp(-pow((x+6.4)*0.18,2.0)-pow(localZ*0.14,2.0)) + exp(-pow((x-6.4)*0.18,2.0)-pow(localZ*0.14,2.0));
       col += vec3(1.0,0.72,0.34) * pools * uLampGlow * (absX<12.0?0.26:0.08);
       float dxCar = x - uCarX;
       float ahead = -z - 2.0;
       if (ahead > 0.0 && ahead < 85.0) {
         float spread = 0.85 + ahead*0.11;
         float beams = exp(-pow((dxCar+0.65)/spread,2.0)*1.9) + exp(-pow((dxCar-0.65)/spread,2.0)*1.9);
         col += vec3(0.82,0.93,1.0) * beams * exp(-ahead*0.034) * smoothstep(0.0,1.5,ahead) * 0.42;
       }
       float behind = z - 2.0;
       if (behind > 0.0 && behind < 18.0) {
         float redGlow = exp(-pow(dxCar/(1.0+behind*0.22),2.0)*2.2) * exp(-behind*0.25);
         col += vec3(1.0,0.12,0.10) * redGlow * (0.28 + uBraking*0.95);
       }
       if (uNitro > 0.01 && behind > -0.5 && behind < 22.0) {
         float nGlow = exp(-pow(dxCar/(0.9+max(behind,0.0)*0.18),2.0)*3.0) * exp(-max(behind,0.0)*0.19);
         col += mix(vec3(0.15,0.76,1.0), vec3(1.0,0.48,0.12), 0.35) * nGlow * uNitro * 1.15;
       }
       // Customizable Underglow Neon Projection
       float neonAmt = uNeonColor.r + uNeonColor.g + uNeonColor.b;
       if (neonAmt > 0.01) {
         float ng = exp(-pow(dxCar / 1.55, 2.0) * 1.7) * exp(-pow(z / 2.65, 2.0) * 1.9);
         col += uNeonColor * ng * 0.92;
       }
       float shadowX = smoothstep(1.42, 0.72, abs(dxCar));
       float shadowZ = smoothstep(2.90, 1.85, abs(z));
       col *= (1.0 - shadowX * shadowZ * 0.72);
       float fogF = 1.0 - exp(-pow(distCam * uFogDensity, 1.65));
       gl_FragColor = vec4(mix(col, uFogColor, clamp(fogF,0.0,1.0)), 1.0);
     }`,
    ['aPos'],
    ['uVP','uDist','uCarX','uBraking','uNitro','uLampSpacing','uCamPos','uSunDir','uSunColor','uFogColor','uSkyHorizon','uFogDensity','uLampGlow','uNeonColor']
  );

  const solidProg = createProgram(
    `attribute vec3 aPos, aNorm, aColor; uniform mat4 uVP, uModel;
     varying vec3 vWorldPos, vWorldNorm, vColor;
     void main() {
       vec4 wp = uModel * vec4(aPos, 1.0); vWorldPos = wp.xyz;
       vWorldNorm = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNorm);
       vColor = aColor; gl_Position = uVP * wp;
     }`,
    `precision highp float; varying vec3 vWorldPos, vWorldNorm, vColor;
     uniform vec3 uTint, uEmissive, uCamPos, uSunDir, uSunColor, uSkyTop, uSkyHorizon, uFogColor;
     uniform float uRoughness, uMetallic, uClearcoat, uAlpha, uFogDensity, uUseFog, uDoubleSided;
     void main() {
       vec3 N = normalize(vWorldNorm), V = normalize(uCamPos - vWorldPos);
       if (uDoubleSided > 0.5 && dot(N, V) < 0.0) N = -N;
       vec3 L = normalize(uSunDir), base = vColor * uTint;
       vec3 amb = mix(vec3(0.11,0.12,0.15), mix(uSkyHorizon, uSkyTop, 0.45), N.y*0.5+0.5) * 0.78;
       vec3 diff = base * (amb + uSunColor * max(dot(N,L),0.0) * (1.0-uMetallic*0.55) * 0.92);
       vec3 H = normalize(L+V);
       vec3 specCol = mix(vec3(1.0), base, uMetallic) * uSunColor * pow(max(dot(N,H),0.0), mix(128.0,12.0,uRoughness)) * mix(1.4,0.12,uRoughness);
       vec3 R = reflect(-V, N);
       vec3 envRefl = mix(uSkyHorizon, uSkyTop, smoothstep(-0.08,0.65,R.y)) + uSunColor*pow(max(dot(R,L),0.0),18.0)*0.55;
       float fres = pow(1.0-max(dot(N,V),0.0), 4.0);
       vec3 col = diff + specCol + envRefl * mix(0.06,0.85,max(uMetallic*0.85,uClearcoat)) * (0.35+0.65*fres) * (1.0-uRoughness*0.7) + uEmissive;
       if (uUseFog > 0.5) {
         float fogF = 1.0 - exp(-pow(length(vWorldPos-uCamPos)*uFogDensity, 1.65));
         col = mix(col, uFogColor, clamp(fogF,0.0,1.0));
       }
       gl_FragColor = vec4(col, uAlpha);
     }`,
    ['aPos','aNorm','aColor'],
    ['uVP','uModel','uTint','uEmissive','uRoughness','uMetallic','uClearcoat','uAlpha','uCamPos','uSunDir','uSunColor','uSkyTop','uSkyHorizon','uFogColor','uFogDensity','uUseFog','uDoubleSided']
  );

  const glowProg = createProgram(
    `attribute vec3 aPos; attribute vec2 aUv; uniform mat4 uVP, uModel; varying vec2 vUv;
     void main(){ vUv=aUv; gl_Position=uVP*uModel*vec4(aPos,1.0); }`,
    `precision highp float; varying vec2 vUv; uniform vec3 uColor; uniform float uAlpha, uMode;
     void main() {
       float k = uMode < 0.5
         ? exp(-pow(length(vUv-0.5)*2.0,2.0)*4.5)*smoothstep(1.0,0.25,length(vUv-0.5)*2.0)
         : pow(max(1.0-abs(vUv.x-0.5)*2.0,0.0),1.8)*pow(max(1.0-vUv.y,0.0),0.75);
       gl_FragColor = vec4(uColor*k*uAlpha, k*uAlpha);
     }`,
    ['aPos','aUv'], ['uVP','uModel','uColor','uAlpha','uMode']
  );

  const texProg = createProgram(
    `attribute vec3 aPos; attribute vec2 aUv; uniform mat4 uVP, uModel; varying vec2 vUv; varying vec3 vWorldPos;
     void main(){ vUv=aUv; vec4 wp=uModel*vec4(aPos,1.0); vWorldPos=wp.xyz; gl_Position=uVP*wp; }`,
    `precision highp float; varying vec2 vUv; varying vec3 vWorldPos; uniform sampler2D uTex;
     uniform vec3 uCamPos, uFogColor; uniform float uFogDensity, uBrightness, uUseFog;
     void main() {
       vec4 tc = texture2D(uTex, vUv); vec3 col = tc.rgb * uBrightness;
       if (uUseFog > 0.5) col = mix(col, uFogColor, clamp(1.0-exp(-pow(length(vWorldPos-uCamPos)*uFogDensity,1.65)),0.0,1.0));
       gl_FragColor = vec4(col, tc.a);
     }`,
    ['aPos','aUv'], ['uVP','uModel','uTex','uCamPos','uFogColor','uFogDensity','uBrightness','uUseFog']
  );

  /* -------------------------------------------------------------------
     3. BUILD ALL 3D ASSETS & TEXTURES
  ------------------------------------------------------------------- */
  const assets = Meshes.buildAll(gl);

  function createTexture(canvas) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  const gantryCanvas = document.createElement('canvas');
  gantryCanvas.width = 1024; gantryCanvas.height = 176;
  const gantryCtx = gantryCanvas.getContext('2d');
  const gantryTex = createTexture(gantryCanvas);
  let lastGantryKm = -1;

  function updateGantryTexture(kmNumber) {
    const ctx = gantryCtx;
    ctx.fillStyle = '#07111b'; ctx.fillRect(0, 0, 1024, 176);
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, 1004, 156);
    [135, 320, 512, 704, 889].forEach(cx => {
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.moveTo(cx, 150); ctx.lineTo(cx-22, 118); ctx.lineTo(cx-9, 118);
      ctx.lineTo(cx-9, 98); ctx.lineTo(cx+9, 98); ctx.lineTo(cx+9, 118); ctx.lineTo(cx+22, 118);
      ctx.closePath(); ctx.fill();
    });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 50px system-ui, Segoe UI, Tahoma, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(kmNumber % 2 === 0 ? `${kmNumber} كم  •  APEX TURBO` : `أبيكس توربو  •  طريق السرعة الحقيقية`, 512, 58);
    gl.bindTexture(gl.TEXTURE_2D, gantryTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gantryCanvas);
  }
  updateGantryTexture(1);

  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512; dashCanvas.height = 160;
  const dashCtx = dashCanvas.getContext('2d');
  const dashTex = createTexture(dashCanvas);

  function updateCockpitDashTexture(speedKmh, topSpeed, gearLabel, rpmFrac, nitroFrac, isBraking, isNitro) {
    const ctx = dashCtx;
    ctx.fillStyle = '#040811'; ctx.fillRect(0, 0, 512, 160);
    for (let i = 0; i < 20; i++) {
      const f = i / 20;
      ctx.fillStyle = rpmFrac >= f ? (isNitro ? '#22d3ee' : (f > 0.8 ? '#ef4444' : (f > 0.58 ? '#f59e0b' : '#10b981'))) : 'rgba(255,255,255,0.12)';
      ctx.fillRect(28 + i * 23, 14, 18, 16);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 72px ui-monospace, monospace';
    ctx.fillStyle = isNitro ? '#67e8f9' : (speedKmh >= topSpeed * 0.96 ? '#fde68a' : '#ffffff');
    ctx.fillText(String(Math.round(speedKmh)), 256, 86);
    ctx.font = '700 18px system-ui, sans-serif'; ctx.fillStyle = '#94a3b8'; ctx.fillText('KM/H', 256, 134);
    ctx.fillStyle = isNitro ? '#22d3ee' : '#f59e0b'; ctx.font = '900 58px ui-monospace, monospace'; ctx.fillText(gearLabel, 84, 92);
    ctx.font = '700 14px system-ui, sans-serif'; ctx.fillStyle = '#64748b'; ctx.fillText('GEAR', 84, 134);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2; ctx.strokeRect(364, 72, 118, 22);
    ctx.fillStyle = '#22d3ee'; ctx.fillRect(366, 74, 114 * clamp(nitroFrac, 0, 1), 18);
    ctx.font = '700 15px system-ui, sans-serif'; ctx.fillStyle = isBraking ? '#ef4444' : '#38bdf8';
    ctx.fillText(isBraking ? 'BRAKE' : 'NITRO', 423, 118);
    gl.bindTexture(gl.TEXTURE_2D, dashTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, dashCanvas);
  }

  /* -------------------------------------------------------------------
     4. SAVE STATE, ECONOMY & GAME STATE
  ------------------------------------------------------------------- */
  const save = Data.loadSave();
  let garageCarId = save.selectedCar;
  let garageTab = 'stats'; // 'stats' | 'upgrades' | 'custom'
  let garageYaw = 0.65;
  let garageDragging = false;
  let garageDragX = 0;
  let garagePointerId = null;

  const SKY_KEYS = [
    { top:[0.09,0.14,0.30], mid:[0.34,0.23,0.36], hor:[0.94,0.49,0.24], sun:[1.0,0.72,0.42], fog:[0.74,0.42,0.28], sunElev:0.11, lampGlow:0.85, stars:0.12 },
    { top:[0.06,0.09,0.22], mid:[0.22,0.16,0.32], hor:[0.78,0.30,0.26], sun:[1.0,0.48,0.30], fog:[0.52,0.24,0.25], sunElev:0.05, lampGlow:1.25, stars:0.45 },
    { top:[0.02,0.04,0.11], mid:[0.05,0.10,0.22], hor:[0.16,0.28,0.46], sun:[0.65,0.80,1.0], fog:[0.11,0.19,0.32], sunElev:0.03, lampGlow:1.75, stars:0.95 },
    { top:[0.14,0.30,0.56], mid:[0.42,0.48,0.68], hor:[0.95,0.68,0.48], sun:[1.0,0.88,0.68], fog:[0.72,0.58,0.52], sunElev:0.15, lampGlow:0.45, stars:0.05 },
  ];

  const CAM_NAMES = ['خلف السيارة', 'قمرة القيادة', 'قريب من الأرض'];
  const LANES = [-6.8, -3.4, 0, 3.4, 6.8];
  const MAX_X = 6.8;
  const LAMP_SPACING = 38.0;
  const GANTRY_SPACING = 400.0;

  const RIVAL_COLORS = [
    [0.88, 0.88, 0.92], [0.78, 0.14, 0.16], [0.16, 0.42, 0.85], [0.18, 0.65, 0.44], [0.92, 0.62, 0.12], [0.22, 0.24, 0.28]
  ];

  const state = {
    screen: 'start', // 'start' | 'garage' | 'race'
    camMode: 0,
    time: 0,
    elapsedRun: 0,
    distanceM: 0,
    speedKmh: 0,
    bestSpeedRun: 0,
    coinsEarnedRun: 0,
    coinDistAccum: 0,
    rpm: 950,
    gear: 1,
    shiftTimer: 0,
    backfireTimer: 0,
    nitro: 100,
    nitroMax: 100,
    nitroActive: false,
    prevNitroActive: false,
    nitroKick: 0,
    driftActive: false,
    prevDriftActive: false,
    slipstream: false,
    nitroIntensity: 0,
    carX: 0,
    carY: 0,
    carVy: 0,
    carVx: 0,
    carYaw: 0,
    carRoll: 0,
    carPitch: 0,
    wheelAngle: 0,
    wingLift: 0,
    wingTilt: 0,
    steerInputVisual: 0,
    brakingVisual: 0,
    shakePower: 0,
    toastTimer: 0,
    wallCooldown: 0,
    bumpCooldown: 0,
    hitTopOnce: false,
    keys: { up:false, down:false, left:false, right:false, nitro:false, drift:false },
    touch: { up:false, down:false, left:false, right:false, nitro:false, drift:false },
    wheelSteer: 0,
    gyroRaw: 0, gyroZero: 0, gyroSteer: 0, gyroListening: false,
    camX: 0, fovDeg: 54,
    rivals: [],
    capsules: [],
    ramps: [],
  };

  function getActiveCarId() {
    return state.screen === 'garage' ? garageCarId : save.selectedCar;
  }

  function getActiveSpec() {
    return Data.getCarById(getActiveCarId());
  }

  function getActiveCarCfg() {
    return save.cars[getActiveCarId()];
  }

  function getEffectiveStats() {
    return Data.computeEffectiveStats(getActiveSpec(), getActiveCarCfg());
  }

  function getActiveSoundProfile() {
    return save.soundProfile === 'auto' ? getActiveSpec().soundProfile : save.soundProfile;
  }

  function triggerHaptic(pattern) {
    if (!save.vibration) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(pattern); } catch (_) {}
    }
  }

  /* -------------------------------------------------------------------
     5. TRAFFIC RIVALS, NITRO CAPSULES & JUMP RAMPS SPAWNING
  ------------------------------------------------------------------- */
  function initWorldEntities() {
    state.rivals = [];
    for (let i = 0; i < 6; i++) {
      state.rivals.push({
        lane: i % 5,
        x: LANES[i % 5],
        z: -65 - i * 48,
        speedKmh: 120 + (i % 4) * 26,
        color: RIVAL_COLORS[i % RIVAL_COLORS.length],
        passed: false,
      });
    }
    state.capsules = [];
    for (let i = 0; i < 4; i++) {
      const l = (i * 2 + 1) % 5;
      state.capsules.push({ x: LANES[l], z: -90 - i * 95, collected: false });
    }
    state.ramps = [
      { x: LANES[1], z: -210, triggered: false },
      { x: LANES[3], z: -430, triggered: false },
    ];
  }
  initWorldEntities();

  /* -------------------------------------------------------------------
     6. DOM HOOKS & UI HELPERS
  ------------------------------------------------------------------- */
  const elStart = document.getElementById('start-overlay');
  const elGarage = document.getElementById('garage-overlay');
  const elHudTop = document.getElementById('hud-top');
  const elHudBottom = document.getElementById('hud-bottom');
  const elTouch = document.getElementById('touch-controls');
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
  const elCarBadge = document.getElementById('hud-car-name');
  const elCamLabel = document.getElementById('cam-label');
  const elCompassMarker = document.getElementById('compass-marker');
  const elCompassStatus = document.getElementById('compass-status');
  const elDirLeft = document.getElementById('dir-left');
  const elDirRight = document.getElementById('dir-right');
  const elLaneReadout = document.getElementById('lane-readout');
  const elToast = document.getElementById('milestone-toast');
  const elModalSettings = document.getElementById('modal-settings');
  const elModalAudio = document.getElementById('modal-audio');
  const elBtnToggleVibrate = document.getElementById('btn-toggle-vibrate');
  const elBtnToggleFullscreen = document.getElementById('btn-toggle-fullscreen');
  const elGyroHint = document.getElementById('gyro-status-hint');
  const elGyroDot = document.getElementById('gyro-dot');
  const elVirtualWheel = document.getElementById('virtual-wheel');
  const shiftLeds = Array.from(document.querySelectorAll('#shift-leds .shift-led'));

  const elCarList = document.getElementById('garage-car-list');
  const elGaragePanelBody = document.getElementById('garage-panel-body');
  const elGarageCarTitle = document.getElementById('garage-car-title');
  const elGarageCarDesc = document.getElementById('garage-car-desc');
  const elGarageActionBtn = document.getElementById('btn-garage-action');

  function showToast(text, hyper = false) {
    elToast.textContent = text;
    elToast.classList.toggle('hyper', hyper);
    elToast.classList.add('show');
    state.toastTimer = 2.4;
  }

  function syncCoinsUI() {
    const txt = String(Math.round(save.coins));
    elCoinsHud.textContent = txt;
    elCoinsGarage.textContent = txt;
    elCoinsStart.textContent = txt;
  }
  syncCoinsUI();

  function addCoins(amount) {
    save.coins += amount;
    state.coinsEarnedRun += amount;
    syncCoinsUI();
  }

  /* -------------------------------------------------------------------
     7. GARAGE 3D & TUNING UI (Pure DOM API, Zero innerHTML)
  ------------------------------------------------------------------- */
  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function renderGarageCarList() {
    clearEl(elCarList);
    Data.CAR_SPECS.forEach((spec) => {
      const unlocked = save.unlocked.includes(spec.id);
      const selected = garageCarId === spec.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'g-car-item' + (selected ? ' active' : '') + (unlocked ? '' : ' locked');

      const topRow = document.createElement('div');
      topRow.className = 'g-car-top';
      const nameEl = document.createElement('span');
      nameEl.className = 'g-car-name';
      nameEl.textContent = spec.shortName;
      const tag = document.createElement('span');
      tag.className = 'g-car-tag' + (unlocked ? '' : ' price');
      tag.textContent = unlocked ? spec.category : `${spec.price} كوينز`;
      topRow.appendChild(nameEl);
      topRow.appendChild(tag);

      const meta = document.createElement('div');
      meta.className = 'g-car-meta';
      meta.textContent = `${spec.topSpeed} كم/س • 0-100: ${spec.zeroTo100}ث • ${spec.gears} تروس`;

      btn.appendChild(topRow);
      btn.appendChild(meta);
      btn.addEventListener('click', () => {
        garageCarId = spec.id;
        AudioSys.init();
        if (unlocked) {
          save.selectedCar = spec.id;
          Data.persistSave(save);
        }
        renderGarage();
      });
      elCarList.appendChild(btn);
    });
  }

  function makeStatBar(label, valueText, pct, colorClass) {
    const row = document.createElement('div');
    row.className = 'g-stat-row';
    const head = document.createElement('div');
    head.className = 'g-stat-head';
    const l = document.createElement('span'); l.textContent = label;
    const v = document.createElement('span'); v.className = 'num'; v.textContent = valueText;
    head.appendChild(l); head.appendChild(v);
    const track = document.createElement('div');
    track.className = 'g-stat-track';
    const fill = document.createElement('div');
    fill.className = 'g-stat-fill ' + colorClass;
    fill.style.width = `${clamp(pct, 5, 100)}%`;
    track.appendChild(fill);
    row.appendChild(head); row.appendChild(track);
    return row;
  }

  function renderGaragePanel() {
    const spec = Data.getCarById(garageCarId);
    const cfg = save.cars[garageCarId];
    const eff = Data.computeEffectiveStats(spec, cfg);
    const unlocked = save.unlocked.includes(garageCarId);

    elGarageCarTitle.textContent = spec.name;
    elGarageCarDesc.textContent = spec.desc;

    if (unlocked) {
      elGarageActionBtn.textContent = 'انطلق بهذه السيارة';
      elGarageActionBtn.classList.remove('buy');
    } else {
      elGarageActionBtn.textContent = `فتح السيارة (${spec.price} كوينز)`;
      elGarageActionBtn.classList.add('buy');
    }

    document.querySelectorAll('#garage-tabs .g-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === garageTab);
    });

    clearEl(elGaragePanelBody);

    if (garageTab === 'stats') {
      elGaragePanelBody.appendChild(makeStatBar('السرعة القصوى', `${eff.topSpeed} (+${eff.nitroBonus} نيترو) كم/س`, eff.barSpeed, 'c-cyan'));
      elGaragePanelBody.appendChild(makeStatBar('التسارع 0-100', `${eff.zeroTo100} ثانية`, eff.barAccel, 'c-amber'));
      elGaragePanelBody.appendChild(makeStatBar('الثبات والتحكم', `${Math.round(eff.barGrip)}%`, eff.barGrip, 'c-green'));
      elGaragePanelBody.appendChild(makeStatBar('قوة وسعة النيترو', `${eff.nitroMax}%`, eff.barNitro, 'c-purple'));
      const gearsLine = document.createElement('div');
      gearsLine.className = 'g-info-chip';
      gearsLine.textContent = `ناقل حركة أوتوماتيكي: ${spec.gears} تروس • فئة: ${spec.category}`;
      elGaragePanelBody.appendChild(gearsLine);
    } else if (garageTab === 'upgrades') {
      Data.UPGRADE_DEFS.forEach(def => {
        const lvl = cfg.upgrades[def.key];
        const isMax = lvl >= def.maxLevel;
        const cost = Data.getUpgradeCost(def, lvl);
        const card = document.createElement('div');
        card.className = 'g-up-card';

        const left = document.createElement('div');
        left.className = 'g-up-info';
        const t = document.createElement('div'); t.className = 'g-up-name'; t.textContent = def.name;
        const d = document.createElement('div'); d.className = 'g-up-desc'; d.textContent = def.desc;
        const pips = document.createElement('div'); pips.className = 'g-pips';
        for (let i = 0; i < def.maxLevel; i++) {
          const p = document.createElement('span');
          p.className = 'g-pip' + (i < lvl ? ' on' : '');
          pips.appendChild(p);
        }
        left.appendChild(t); left.appendChild(d); left.appendChild(pips);

        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = 'g-up-btn' + (isMax ? ' max' : '');
        buyBtn.textContent = isMax ? 'الأقصى' : `${cost}`;
        buyBtn.disabled = isMax || !unlocked;
        buyBtn.addEventListener('click', () => {
          if (!unlocked || isMax) return;
          if (save.coins < cost) {
            showToast('لا توجد كوينز كافية للترقية!');
            return;
          }
          save.coins -= cost;
          cfg.upgrades[def.key] = lvl + 1;
          Data.persistSave(save);
          syncCoinsUI();
          AudioSys.playPickupChime();
          triggerHaptic(22);
          showToast(`تمت ترقية ${def.name} إلى المستوى ${lvl + 1}`);
          renderGarage();
        });

        card.appendChild(left); card.appendChild(buyBtn);
        elGaragePanelBody.appendChild(card);
      });
    } else {
      // Custom tab: Paint, Rims, Wing, Neon Underglow
      const makeLabel = (txt) => {
        const el = document.createElement('div');
        el.className = 'g-custom-label';
        el.textContent = txt;
        return el;
      };

      elGaragePanelBody.appendChild(makeLabel('لون الهيكل'));
      const pRow = document.createElement('div'); pRow.className = 'g-swatch-row';
      Data.CAR_PAINTS.forEach(p => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'g-swatch' + (cfg.paint === p.id ? ' active' : '');
        b.style.background = p.css; b.title = p.name;
        b.addEventListener('click', () => { cfg.paint = p.id; Data.persistSave(save); renderGaragePanel(); });
        pRow.appendChild(b);
      });
      elGaragePanelBody.appendChild(pRow);

      elGaragePanelBody.appendChild(makeLabel('نوع الجنوط'));
      const rRow = document.createElement('div'); rRow.className = 'g-opt-row';
      Data.RIM_STYLES.forEach(r => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'seg-btn' + (cfg.rim === r.id ? ' active' : '');
        b.textContent = r.name;
        b.addEventListener('click', () => { cfg.rim = r.id; Data.persistSave(save); renderGaragePanel(); });
        rRow.appendChild(b);
      });
      elGaragePanelBody.appendChild(rRow);

      elGaragePanelBody.appendChild(makeLabel('الجناح الخلفي'));
      const wRow = document.createElement('div'); wRow.className = 'g-opt-row';
      Data.WING_STYLES.forEach(w => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'seg-btn' + (cfg.wing === w.id ? ' active' : '');
        b.textContent = w.name;
        b.addEventListener('click', () => { cfg.wing = w.id; Data.persistSave(save); renderGaragePanel(); });
        wRow.appendChild(b);
      });
      elGaragePanelBody.appendChild(wRow);

      elGaragePanelBody.appendChild(makeLabel('إضاءة النيون السفلية'));
      const nRow = document.createElement('div'); nRow.className = 'g-swatch-row';
      Data.NEON_COLORS.forEach(n => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'g-swatch' + (cfg.neon === n.id ? ' active' : '');
        b.style.background = n.css; b.title = n.name;
        b.addEventListener('click', () => { cfg.neon = n.id; Data.persistSave(save); renderGaragePanel(); });
        nRow.appendChild(b);
      });
      elGaragePanelBody.appendChild(nRow);
    }
  }

  function renderGarage() {
    renderGarageCarList();
    renderGaragePanel();
    syncCoinsUI();
  }

  function openGarage() {
    AudioSys.init();
    resetAllInputs();
    Data.persistSave(save);
    garageCarId = save.selectedCar;
    state.screen = 'garage';
    elStart.classList.add('hidden');
    elHudTop.classList.add('hidden');
    elHudBottom.classList.add('hidden');
    elTouch.classList.add('hidden');
    elGarage.classList.add('open');
    renderGarage();
  }

  function closeGarageToStart() {
    elGarage.classList.remove('open');
    state.screen = 'start';
    elStart.classList.remove('hidden');
    syncCoinsUI();
  }

  document.querySelectorAll('#garage-tabs .g-tab').forEach(t => {
    t.addEventListener('click', () => { garageTab = t.dataset.tab; renderGaragePanel(); });
  });

  elGarageActionBtn.addEventListener('click', () => {
    AudioSys.init();
    const spec = Data.getCarById(garageCarId);
    const unlocked = save.unlocked.includes(spec.id);
    if (!unlocked) {
      if (save.coins < spec.price) {
        showToast(`تحتاج إلى ${spec.price - save.coins} كوينز إضافية لفتح ${spec.shortName}!`);
        return;
      }
      save.coins -= spec.price;
      save.unlocked.push(spec.id);
      save.selectedCar = spec.id;
      Data.persistSave(save);
      AudioSys.playPickupChime();
      triggerHaptic([35, 25, 45]);
      showToast(`مبروك! تم فتح ${spec.name}!`, true);
      renderGarage();
      return;
    }
    save.selectedCar = spec.id;
    Data.persistSave(save);
    elGarage.classList.remove('open');
    startGame();
    resetRun();
  });

  document.getElementById('btn-open-garage').addEventListener('click', openGarage);
  document.getElementById('btn-garage-back').addEventListener('click', closeGarageToStart);
  document.getElementById('btn-hud-garage').addEventListener('click', openGarage);

  // Smooth touch/mouse drag to orbit camera in 3D Garage
  elGarage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.garage-sidebar, .garage-right-panel, .garage-top')) return;
    garageDragging = true;
    garagePointerId = e.pointerId;
    garageDragX = e.clientX;
  });
  window.addEventListener('pointermove', (e) => {
    if (!garageDragging || e.pointerId !== garagePointerId) return;
    const dx = e.clientX - garageDragX;
    garageDragX = e.clientX;
    garageYaw -= dx * 0.009;
  });
  window.addEventListener('pointerup', (e) => {
    if (e.pointerId === garagePointerId) { garageDragging = false; garagePointerId = null; }
  });
  window.addEventListener('pointercancel', () => { garageDragging = false; garagePointerId = null; });

  /* -------------------------------------------------------------------
     8. AUDIO STUDIO MODAL
  ------------------------------------------------------------------- */
  const elSfxSlider = document.getElementById('slider-sfx');
  const elMusicSlider = document.getElementById('slider-music');
  const elSfxPct = document.getElementById('sfx-pct');
  const elMusicPct = document.getElementById('music-pct');
  const elMp3Input = document.getElementById('input-mp3');
  const elMp3Label = document.getElementById('mp3-file-label');

  function syncAudioStudioUI() {
    document.querySelectorAll('#sound-profile-group .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.profile === save.soundProfile);
    });
    document.querySelectorAll('#music-genre-group .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.genre === save.musicGenre);
    });
    elSfxSlider.value = Math.round(save.sfxVolume * 100);
    elMusicSlider.value = Math.round(save.musicVolume * 100);
    elSfxPct.textContent = `${Math.round(save.sfxVolume * 100)}%`;
    elMusicPct.textContent = `${Math.round(save.musicVolume * 100)}%`;
  }
  AudioSys.setSfxVolume(save.sfxVolume);
  AudioSys.setMusicVolume(save.musicVolume);
  AudioSys.setMusicGenre(save.musicGenre);
  syncAudioStudioUI();

  function openAudioStudio() { AudioSys.init(); syncAudioStudioUI(); elModalAudio.classList.add('open'); }
  function closeAudioStudio() { elModalAudio.classList.remove('open'); }

  document.getElementById('btn-open-audio').addEventListener('click', openAudioStudio);
  document.getElementById('btn-garage-audio').addEventListener('click', openAudioStudio);
  document.getElementById('btn-close-audio').addEventListener('click', closeAudioStudio);
  elModalAudio.addEventListener('click', (e) => { if (e.target === elModalAudio) closeAudioStudio(); });

  document.querySelectorAll('#sound-profile-group .seg-btn').forEach(b => {
    b.addEventListener('click', () => {
      AudioSys.init();
      save.soundProfile = b.dataset.profile;
      Data.persistSave(save);
      syncAudioStudioUI();
      AudioSys.playBackfirePop(0.75);
      showToast('تم تغيير صوت المحرك');
    });
  });

  document.querySelectorAll('#music-genre-group .seg-btn').forEach(b => {
    b.addEventListener('click', () => {
      AudioSys.init();
      save.musicGenre = b.dataset.genre;
      Data.persistSave(save);
      AudioSys.setMusicGenre(save.musicGenre);
      syncAudioStudioUI();
    });
  });

  elSfxSlider.addEventListener('input', () => {
    save.sfxVolume = Number(elSfxSlider.value) / 100;
    AudioSys.setSfxVolume(save.sfxVolume);
    elSfxPct.textContent = `${elSfxSlider.value}%`;
    Data.persistSave(save);
  });
  elMusicSlider.addEventListener('input', () => {
    save.musicVolume = Number(elMusicSlider.value) / 100;
    AudioSys.setMusicVolume(save.musicVolume);
    elMusicPct.textContent = `${elMusicSlider.value}%`;
    Data.persistSave(save);
  });
  elMp3Input.addEventListener('change', () => {
    const file = elMp3Input.files && elMp3Input.files[0];
    if (!file) return;
    AudioSys.init();
    const name = AudioSys.loadCustomAudioFile(file);
    if (name) {
      save.musicGenre = 'custom';
      elMp3Label.textContent = `تم التحميل: ${name}`;
      syncAudioStudioUI();
      showToast('تم تشغيل ملف الموسيقى المحلي');
    }
  });

  /* -------------------------------------------------------------------
     9. FULLSCREEN, ORIENTATION, INPUTS & SETTINGS
  ------------------------------------------------------------------- */
  async function enterFullscreenAndLandscape() {
    const docEl = document.documentElement;
    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        if (docEl.requestFullscreen) await docEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => docEl.requestFullscreen());
        else if (docEl.webkitRequestFullscreen) docEl.webkitRequestFullscreen();
      }
    } catch (_) {}
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') await screen.orientation.lock('landscape');
    } catch (_) {}
    syncFullscreenBtn();
  }

  function exitFullscreen() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (_) {}
    try { if (screen.orientation && typeof screen.orientation.unlock === 'function') screen.orientation.unlock(); } catch (_) {}
  }

  function syncFullscreenBtn() {
    const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
    elBtnToggleFullscreen.textContent = active ? 'مفعّل' : 'تفعيل';
    elBtnToggleFullscreen.classList.toggle('on', active);
  }
  document.addEventListener('fullscreenchange', () => { syncFullscreenBtn(); resize(); });
  document.addEventListener('webkitfullscreenchange', () => { syncFullscreenBtn(); resize(); });

  function resetAllInputs() {
    state.keys.up = state.keys.down = state.keys.left = state.keys.right = state.keys.nitro = state.keys.drift = false;
    state.touch.up = state.touch.down = state.touch.left = state.touch.right = state.touch.nitro = state.touch.drift = false;
    state.wheelSteer = 0; state.gyroSteer = 0;
    wheelPointerId = null;
    elVirtualWheel.classList.remove('active');
    elVirtualWheel.style.transform = 'rotate(0deg)';
    document.querySelectorAll('.t-btn.pressed').forEach(btn => btn.classList.remove('pressed'));
  }

  window.addEventListener('blur', resetAllInputs);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetAllInputs(); });

  function startGame() {
    AudioSys.init();
    enterFullscreenAndLandscape();
    const eff = getEffectiveStats();
    state.screen = 'race';
    state.nitroMax = eff.nitroMax;
    state.nitro = eff.nitroMax;
    elCarBadge.textContent = getActiveSpec().shortName;
    elStart.classList.add('hidden');
    elGarage.classList.remove('open');
    elHudTop.classList.remove('hidden');
    elHudBottom.classList.remove('hidden');
    elTouch.classList.remove('hidden');
    syncCoinsUI();
    showToast(`انطلق بـ ${getActiveSpec().shortName} • السرعة القصوى ${eff.topSpeed} كم/س`);
  }

  function resetRun() {
    AudioSys.init();
    resetAllInputs();
    Data.persistSave(save);
    const eff = getEffectiveStats();
    state.elapsedRun = 0;
    state.distanceM = 0;
    state.speedKmh = 0;
    state.bestSpeedRun = 0;
    state.coinsEarnedRun = 0;
    state.coinDistAccum = 0;
    state.rpm = 950;
    state.gear = 1;
    state.shiftTimer = 0;
    state.backfireTimer = 0;
    state.nitroMax = eff.nitroMax;
    state.nitro = eff.nitroMax;
    state.nitroActive = state.prevNitroActive = false;
    state.driftActive = state.prevDriftActive = false;
    state.slipstream = false;
    state.nitroIntensity = 0;
    state.nitroKick = 0;
    state.carX = 0; state.carY = 0; state.carVy = 0; state.carVx = 0;
    state.carYaw = 0; state.carRoll = 0; state.carPitch = 0;
    state.hitTopOnce = false;
    state.wallCooldown = 0; state.bumpCooldown = 0;
    lastGantryKm = -1;
    updateGantryTexture(1);
    initWorldEntities();
    showToast('انطلاق جديد!');
  }

  function cycleCamera() {
    state.camMode = (state.camMode + 1) % 3;
    elCamLabel.textContent = CAM_NAMES[state.camMode];
    showToast('زاوية الكاميرا: ' + CAM_NAMES[state.camMode]);
  }

  document.getElementById('btn-start').addEventListener('click', startGame);
  document.getElementById('btn-camera').addEventListener('click', () => { AudioSys.init(); cycleCamera(); });
  document.getElementById('btn-restart').addEventListener('click', () => { startGame(); resetRun(); });
  document.getElementById('btn-mute').addEventListener('click', () => {
    AudioSys.init();
    const m = AudioSys.toggleMute();
    document.getElementById('icon-vol-on').style.display = m ? 'none' : '';
    document.getElementById('icon-vol-off').style.display = m ? '' : 'none';
    document.getElementById('btn-mute').classList.toggle('muted', m);
  });

  // Settings Modal & Control Modes
  function onDeviceOrientation(e) {
    const angle = (screen.orientation && typeof screen.orientation.angle === 'number')
      ? screen.orientation.angle : (typeof window.orientation === 'number' ? window.orientation : 90);
    state.gyroRaw = angle === 90 ? (e.beta || 0) : (angle === -90 || angle === 270 ? -(e.beta || 0) : (e.gamma || 0));
  }

  async function enableGyroListener() {
    if (state.gyroListening) return true;
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') { showToast('تم رفض إذن مستشعر الميل — تم الرجوع للأزرار'); return false; }
      }
      window.addEventListener('deviceorientation', onDeviceOrientation, true);
      state.gyroListening = true;
      state.gyroZero = state.gyroRaw;
      return true;
    } catch (_) {
      showToast('جهازك لا يدعم إمالة الهاتف حالياً');
      return false;
    }
  }

  async function setControlMode(mode, notify = true) {
    if (mode === 'gyro' && !(await enableGyroListener())) mode = 'buttons';
    save.controlMode = mode;
    Data.persistSave(save);
    elTouch.setAttribute('data-control', mode);
    elGyroHint.style.display = mode === 'gyro' ? 'block' : 'none';
    document.querySelectorAll('#ctrl-mode-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    state.wheelSteer = 0; state.gyroSteer = 0;
    if (notify) {
      const names = { buttons: 'أزرار لمس', wheel: 'مقود افتراضي', gyro: 'إمالة الهاتف' };
      showToast('نمط التحكم: ' + names[mode]);
    }
  }
  setControlMode(save.controlMode === 'gyro' ? 'buttons' : save.controlMode, false);

  document.querySelectorAll('#ctrl-mode-group .seg-btn').forEach(b => {
    b.addEventListener('click', () => setControlMode(b.dataset.mode, true));
  });
  document.getElementById('btn-gyro-cal').addEventListener('click', () => {
    state.gyroZero = state.gyroRaw; triggerHaptic(18); showToast('تمت معايرة زاوية الميل');
  });

  function syncVibrateUI() {
    elBtnToggleVibrate.textContent = save.vibration ? 'مفعّل' : 'مغلق';
    elBtnToggleVibrate.classList.toggle('on', save.vibration);
  }
  syncVibrateUI();
  elBtnToggleVibrate.addEventListener('click', () => {
    save.vibration = !save.vibration; Data.persistSave(save); syncVibrateUI();
    if (save.vibration) triggerHaptic(22);
  });
  elBtnToggleFullscreen.addEventListener('click', () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) exitFullscreen();
    else enterFullscreenAndLandscape();
  });

  function openSettings() { resetAllInputs(); syncFullscreenBtn(); elModalSettings.classList.add('open'); }
  function closeSettings() { elModalSettings.classList.remove('open'); }
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('btn-start-settings').addEventListener('click', openSettings);
  document.getElementById('btn-close-settings').addEventListener('click', closeSettings);
  elModalSettings.addEventListener('click', (e) => { if (e.target === elModalSettings) closeSettings(); });

  function setKey(code, pressed) {
    switch (code) {
      case 'ArrowUp': case 'KeyW': state.keys.up = pressed; return true;
      case 'ArrowDown': case 'KeyS': state.keys.down = pressed; return true;
      case 'ArrowLeft': case 'KeyA': state.keys.left = pressed; return true;
      case 'ArrowRight': case 'KeyD': state.keys.right = pressed; return true;
      case 'Space': state.keys.nitro = pressed; return true;
      case 'ShiftLeft': case 'ShiftRight': case 'KeyX': state.keys.drift = pressed; return true;
      default: return false;
    }
  }
  window.addEventListener('keydown', e => {
    if (e.repeat && ['KeyC','KeyR','KeyM','Escape'].includes(e.code)) return;
    if (e.code === 'Escape') { closeSettings(); closeAudioStudio(); elModalIos.classList.remove('open'); return; }
    if (e.code === 'Enter' && state.screen === 'start') { startGame(); return; }
    if (e.code === 'KeyC' && state.screen === 'race') { cycleCamera(); return; }
    if (e.code === 'KeyR' && state.screen === 'race') { resetRun(); return; }
    if (e.code === 'KeyM') { document.getElementById('btn-mute').click(); return; }
    if (setKey(e.code, true)) { if (state.screen === 'race') e.preventDefault(); AudioSys.init(); }
  });
  window.addEventListener('keyup', e => setKey(e.code, false));

  function bindTouchBtn(id, field) {
    const el = document.getElementById(id);
    const on = e => {
      e.preventDefault(); AudioSys.init();
      state.touch[field] = true; el.classList.add('pressed');
      if (el.setPointerCapture && e.pointerId != null) try { el.setPointerCapture(e.pointerId); } catch (_) {}
    };
    const off = e => { if (e) e.preventDefault(); state.touch[field] = false; el.classList.remove('pressed'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  }
  bindTouchBtn('tc-left', 'left'); bindTouchBtn('tc-right', 'right');
  bindTouchBtn('tc-gas', 'up'); bindTouchBtn('tc-brake', 'down');
  bindTouchBtn('tc-nitro', 'nitro'); bindTouchBtn('tc-drift', 'drift');

  let wheelPointerId = null, wheelCenterX = 0, wheelCenterY = 0, wheelStartAng = 0;
  elVirtualWheel.addEventListener('pointerdown', (e) => {
    e.preventDefault(); AudioSys.init(); wheelPointerId = e.pointerId;
    const rect = elVirtualWheel.getBoundingClientRect();
    wheelCenterX = rect.left + rect.width * 0.5; wheelCenterY = rect.top + rect.height * 0.5;
    wheelStartAng = Math.atan2(e.clientY - wheelCenterY, e.clientX - wheelCenterX);
    elVirtualWheel.classList.add('active');
    if (elVirtualWheel.setPointerCapture) try { elVirtualWheel.setPointerCapture(e.pointerId); } catch (_) {}
  });
  elVirtualWheel.addEventListener('pointermove', (e) => {
    if (wheelPointerId !== e.pointerId) return;
    e.preventDefault();
    let delta = Math.atan2(e.clientY - wheelCenterY, e.clientX - wheelCenterX) - wheelStartAng;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const steer = clamp(delta / (Math.PI * 0.42), -1, 1);
    state.wheelSteer = steer;
    elVirtualWheel.style.transform = `rotate(${(steer * 85).toFixed(1)}deg)`;
  });
  function releaseWheel(e) {
    if (e && wheelPointerId !== null && e.pointerId !== wheelPointerId) return;
    wheelPointerId = null; state.wheelSteer = 0;
    elVirtualWheel.classList.remove('active'); elVirtualWheel.style.transform = 'rotate(0deg)';
  }
  elVirtualWheel.addEventListener('pointerup', releaseWheel);
  elVirtualWheel.addEventListener('pointercancel', releaseWheel);
  elVirtualWheel.addEventListener('lostpointercapture', releaseWheel);

  /* -------------------------------------------------------------------
     10. RESIZE & SPEED FX
  ------------------------------------------------------------------- */
  let viewW = 1280, viewH = 720, dpr = 1;
  const speedLines = Array.from({ length: 64 }, () => ({
    angle: Math.random() * Math.PI * 2, dist: 0.25 + Math.random() * 0.85,
    len: 0.08 + Math.random() * 0.22, speed: 0.9 + Math.random() * 1.4,
    width: 0.8 + Math.random() * 1.8, alpha: 0.25 + Math.random() * 0.65
  }));

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = gameRoot.getBoundingClientRect();
    viewW = Math.max(1, Math.round(rect.width || window.innerWidth));
    viewH = Math.max(1, Math.round(rect.height || window.innerHeight));
    glCanvas.width = Math.floor(viewW * dpr); glCanvas.height = Math.floor(viewH * dpr);
    fxCanvas.width = Math.floor(viewW * dpr); fxCanvas.height = Math.floor(viewH * dpr);
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();

  function drawSpeedFX(dt) {
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxCtx.clearRect(0, 0, viewW, viewH);
    if (state.screen !== 'race') return;

    const eff = getEffectiveStats();
    const lineFactor = smoothstep(140, eff.topSpeed + eff.nitroBonus, state.speedKmh);
    if (lineFactor <= 0.01 && state.nitroIntensity <= 0.05) return;

    const intensity = clamp(lineFactor + state.nitroIntensity * 0.45, 0, 1);
    const cx = viewW * 0.5, cy = viewH * (state.camMode === 2 ? 0.44 : 0.40);
    const maxR = Math.hypot(cx, cy) * 1.1;

    const vig = fxCtx.createRadialGradient(cx, cy, maxR * 0.30, cx, cy, maxR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, state.nitroIntensity > 0.1
      ? `rgba(2, 26, 48, ${0.42 * intensity})`
      : (state.slipstream ? `rgba(14, 165, 233, ${0.28 * intensity})` : `rgba(0, 0, 0, ${0.34 * intensity})`));
    fxCtx.fillStyle = vig;
    fxCtx.fillRect(0, 0, viewW, viewH);

    const count = Math.floor(speedLines.length * (0.2 + 0.8 * intensity));
    for (let i = 0; i < count; i++) {
      const s = speedLines[i];
      s.dist += dt * s.speed * (0.8 + intensity * 2.4);
      if (s.dist > 1.25) { s.dist = 0.22 + Math.random() * 0.25; s.angle = Math.random() * Math.PI * 2; }
      const r0 = s.dist * maxR, r1 = (s.dist + s.len * (0.35 + intensity * 0.85)) * maxR;
      const isCyan = (state.nitroIntensity > 0.15 || state.slipstream) && (i % 3 === 0);
      const isAmber = state.nitroIntensity > 0.25 && (i % 5 === 0);
      const a = s.alpha * intensity * (state.nitroIntensity > 0.15 ? 0.65 : 0.40);
      fxCtx.strokeStyle = isAmber ? `rgba(251, 146, 60, ${a})` : (isCyan ? `rgba(103, 232, 249, ${a})` : `rgba(248, 250, 252, ${a})`);
      fxCtx.lineWidth = s.width * (0.8 + intensity * 0.7);
      fxCtx.beginPath();
      fxCtx.moveTo(cx + Math.cos(s.angle) * r0, cy + Math.sin(s.angle) * r0);
      fxCtx.lineTo(cx + Math.cos(s.angle) * r1, cy + Math.sin(s.angle) * r1);
      fxCtx.stroke();
    }
  }

  /* -------------------------------------------------------------------
     11. DYNAMIC SPEEDOMETER (Calibrated to each car's real speed!)
  ------------------------------------------------------------------- */
  function drawSpeedometer(speedKmh, topSpeed, nitroBonus, isNitro) {
    const ctx = speedoCtx;
    const W = speedoCanvas.width, H = speedoCanvas.height;
    ctx.clearRect(0, 0, W, H);

    const scaleMax = topSpeed <= 305 ? 360 : (topSpeed <= 370 ? 440 : 520);
    const cx = W * 0.5, cy = H * 0.60, r = 88;
    const aStart = (140 * Math.PI) / 180, aEnd = (400 * Math.PI) / 180, sweep = aEnd - aStart;
    const frac = clamp(speedKmh / scaleMax, 0, 1);
    const topFrac = clamp(topSpeed / scaleMax, 0, 1);
    const nitroEndFrac = clamp((topSpeed + nitroBonus) / scaleMax, 0, 1);

    ctx.lineCap = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(cx, cy, r, aStart, aEnd); ctx.stroke();

    // Real Nitro boost zone arc beyond car's natural top speed!
    ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(34, 211, 238, 0.30)';
    ctx.beginPath(); ctx.arc(cx, cy, r, aStart + sweep * topFrac, aStart + sweep * nitroEndFrac); ctx.stroke();

    const grad = ctx.createLinearGradient(cx - r, cy + 32, cx + r, cy + 32);
    grad.addColorStop(0, '#10b981'); grad.addColorStop(0.55, '#f59e0b');
    grad.addColorStop(0.78, '#ef4444'); grad.addColorStop(1, '#22d3ee');
    ctx.lineWidth = 12; ctx.strokeStyle = grad;
    if (frac > 0.002) { ctx.beginPath(); ctx.arc(cx, cy, r, aStart, aStart + sweep * frac); ctx.stroke(); }

    ctx.lineCap = 'butt';
    for (let v = 0; v <= scaleMax; v += 40) {
      const a = aStart + (v / scaleMax) * sweep;
      const major = v % 80 === 0;
      const rIn = major ? r - 18 : r - 13, rOut = r - 7;
      ctx.lineWidth = major ? 2.8 : 1.6;
      ctx.strokeStyle = v >= topSpeed ? '#67e8f9' : (v >= topSpeed * 0.78 ? '#fcd34d' : 'rgba(248,250,252,0.72)');
      ctx.beginPath(); ctx.moveTo(cx+Math.cos(a)*rIn, cy+Math.sin(a)*rIn); ctx.lineTo(cx+Math.cos(a)*rOut, cy+Math.sin(a)*rOut); ctx.stroke();
    }

    const nAng = aStart + sweep * frac;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(nAng);
    ctx.shadowColor = isNitro ? '#22d3ee' : '#ef4444'; ctx.shadowBlur = 12;
    ctx.fillStyle = isNitro ? '#67e8f9' : '#f87171';
    ctx.beginPath(); ctx.moveTo(12, -3); ctx.lineTo(r-10, -1.2); ctx.lineTo(r-10, 1.2); ctx.lineTo(12, 3); ctx.closePath(); ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  }

  /* -------------------------------------------------------------------
     12. REALISTIC PHYSICS UPDATE (Real speeds, 6-8 gears, Real Nitro,
         Slipstream, Jumps, Near-miss Overtakes, Nitro Capsules)
  ------------------------------------------------------------------- */
  let saveTimer = 0;

  function updatePhysics(dt) {
    state.time += dt;
    if (state.wallCooldown > 0) state.wallCooldown -= dt;
    if (state.bumpCooldown > 0) state.bumpCooldown -= dt;

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) elToast.classList.remove('show');
    }

    if (state.screen === 'garage' && !garageDragging) {
      garageYaw += dt * 0.34;
    }

    const spec = getActiveSpec();
    const eff = getEffectiveStats();
    const profile = getActiveSoundProfile();

    if (state.screen !== 'race') {
      state.carPitch = Math.sin(state.time * 3.8) * 0.002;
      state.wheelAngle = 0;
      state.wingLift = 0.02;
      state.wingTilt = 0;
      AudioSys.update({ speedKmh:0, topSpeed:eff.topSpeed, rpm:950, throttle:0, braking:false, nitroActive:false, drifting:false, running:false, profile });
      return;
    }

    state.elapsedRun += dt;
    saveTimer += dt;
    if (saveTimer > 6.0) { saveTimer = 0; Data.persistSave(save); }

    const throttle = (state.keys.up || state.touch.up) ? 1 : 0;
    const braking  = (state.keys.down || state.touch.down) ? 1 : 0;
    const steerL   = (state.keys.left || state.touch.left) ? 1 : 0;
    const steerR   = (state.keys.right || state.touch.right) ? 1 : 0;
    const wantNitro = (state.keys.nitro || state.touch.nitro);
    const wantDrift = (state.keys.drift || state.touch.drift);

    let steerCmd = steerR - steerL;
    if (save.controlMode === 'wheel' && Math.abs(state.wheelSteer) > 0.02) {
      steerCmd = state.wheelSteer;
    } else if (save.controlMode === 'gyro') {
      const diff = state.gyroRaw - state.gyroZero;
      const dead = Math.abs(diff) < 2.2 ? 0 : (diff - Math.sign(diff) * 2.2);
      state.gyroSteer = lerp(state.gyroSteer, clamp(dead / 20.0, -1, 1), clamp(dt * 9, 0, 1));
      elGyroDot.style.left = `${(50 + state.gyroSteer * 42).toFixed(1)}%`;
      if (steerCmd === 0) steerCmd = state.gyroSteer;
    }

    // Real Nitro activation & recoil kick
    const canNitro = wantNitro && state.nitro > 1.5 && !braking;
    state.nitroActive = canNitro;
    if (canNitro && !state.prevNitroActive) {
      triggerHaptic(32);
      state.nitroKick = 1.0;
    }
    state.prevNitroActive = canNitro;
    state.nitroKick = lerp(state.nitroKick, 0, clamp(dt * 7, 0, 1));
    state.nitroIntensity = lerp(state.nitroIntensity, canNitro ? 1 : 0, clamp(dt * 12, 0, 1));

    const isDrifting = wantDrift && state.speedKmh > 65 && Math.abs(steerCmd) > 0.08 && state.carY < 0.08;
    state.driftActive = isDrifting;
    if (isDrifting && !state.prevDriftActive) triggerHaptic(18);
    state.prevDriftActive = isDrifting;

    // Nitro consumption & automatic recharge (drift, slipstream, clean coast/brake)
    state.nitroMax = eff.nitroMax;
    if (canNitro) {
      state.nitro = Math.max(0, state.nitro - dt * 15.5);
    } else {
      let regen = 2.6;
      if (isDrifting) { regen += 18.0; state.coinDistAccum += dt * 4.5; }
      if (state.slipstream) regen += 14.0;
      if (braking && state.speedKmh > 60) regen += 9.5;
      state.nitro = Math.min(state.nitroMax, state.nitro + dt * regen * eff.nitroRegenMult);
    }

    // Realistic Acceleration Curve calibrated from car's exact 0-100 time & top speed!
    let vMs = state.speedKmh / 3.6;
    const maxNatMs = eff.topSpeed / 3.6;
    const maxNitMs = (eff.topSpeed + eff.nitroBonus) / 3.6;
    const targetMaxMs = canNitro ? maxNitMs : (state.slipstream ? maxNatMs + 16 / 3.6 : maxNatMs);

    // Base launch accel tuned from 0-100 time: 27.78 m/s divided by zeroTo100
    const baseAccel = (27.78 / eff.zeroTo100) * spec.launchBoost * eff.accelMult;
    let accel = 0;

    if (throttle && !braking) {
      const ratio = clamp(vMs / maxNatMs, 0, 1.15);
      // Taper torque realistically near natural top speed
      const torqueCurve = Math.max(0.14, 1.18 - Math.pow(ratio, 1.55) * 0.96);
      accel = baseAccel * torqueCurve;
      if (state.slipstream) accel *= 1.14;
      if (vMs >= targetMaxMs && !canNitro) {
        accel = -Math.max(0, (vMs - targetMaxMs) * 2.2);
      }
    } else if (!canNitro) {
      accel = -1.6 - Math.pow(vMs / Math.max(maxNatMs, 40), 1.7) * 9.5;
    }

    // Real Nitro: +35% instant acceleration torque + extra boost thrust up to topSpeed + nitroBonus!
    if (canNitro) {
      accel = Math.max(accel, baseAccel * 0.42);
      accel = accel * 1.35 + (3.6 + (eff.nitroBonus / 20));
      if (vMs > maxNitMs) accel = -(vMs - maxNitMs) * 4.5;
    }

    if (braking) accel -= eff.brakePower * 0.45 + vMs * 0.18;
    if (isDrifting) accel -= 2.4;

    if (state.shiftTimer > 0) { state.shiftTimer -= dt; if (accel > 0) accel *= 0.30; }
    if (state.backfireTimer > 0) state.backfireTimer -= dt;

    vMs = clamp(vMs + accel * dt, 0, maxNitMs);
    state.speedKmh = vMs * 3.6;

    if (state.speedKmh > state.bestSpeedRun) state.bestSpeedRun = state.speedKmh;
    if (state.speedKmh > save.bestSpeedAll) save.bestSpeedAll = state.speedKmh;

    const deltaDist = vMs * dt;
    state.distanceM += deltaDist;
    state.wheelAngle -= (deltaDist / spec.wheelRadius);

    // Earn coins passively for every ~80m driven
    state.coinDistAccum += deltaDist / 80;
    if (state.coinDistAccum >= 1) {
      const gained = Math.floor(state.coinDistAccum);
      state.coinDistAccum -= gained;
      addCoins(gained);
    }

    if (!state.hitTopOnce && state.speedKmh >= eff.topSpeed - 1) {
      state.hitTopOnce = true;
      showToast(`وصلت للسرعة القصوى ${eff.topSpeed} كم/س! فعّل النيترو لتجاوزها`, true);
    }

    // Realistic 6–8 Speed Automatic Gearbox
    const gearMax = Data.buildGearMaxTable(spec, eff.topSpeed);
    let targetGear = 1;
    for (let g = 1; g <= spec.gears; g++) {
      if (state.speedKmh <= gearMax[g]) { targetGear = g; break; }
      targetGear = spec.gears;
    }
    if (targetGear !== state.gear && state.speedKmh > 10) {
      if (targetGear > state.gear) {
        state.shiftTimer = 0.065;
        if (state.speedKmh > 90) state.backfireTimer = 0.08;
        AudioSys.playBackfirePop(0.55);
        triggerHaptic(14);
      } else {
        state.backfireTimer = 0.14;
        AudioSys.playBackfirePop(0.95);
      }
      state.gear = targetGear;
    }

    const gMin = state.gear === 1 ? 0 : gearMax[state.gear - 1] * 0.72;
    const gMax = gearMax[state.gear];
    const gFrac = clamp((state.speedKmh - gMin) / Math.max(gMax - gMin, 1), 0, 1);
    const targetRpm = state.speedKmh < 2
      ? 950 + throttle * 2400
      : clamp(2800 + gFrac * 5600 + (canNitro ? 350 : 0), 950, 8800);
    state.rpm = lerp(state.rpm, targetRpm, clamp(dt * (state.shiftTimer > 0 ? 18 : 11), 0, 1));

    // Lateral Grip & Drift Physics (scaled per car + tire upgrades!)
    const ag = eff.grip * (isDrifting ? 1.24 * spec.driftFactor : 1.0);
    const latSpeedScale = 0.72 + smoothstep(0, 180, state.speedKmh) * 0.45;
    const targetVx = steerCmd * 9.8 * ag * latSpeedScale;
    state.carVx = lerp(state.carVx, targetVx, clamp(dt * (isDrifting ? 6.0 : 9.2 * eff.grip), 0, 1));
    state.carX += state.carVx * dt;

    if (state.carX > MAX_X) {
      if (Math.abs(state.carVx) > 2.0 && state.wallCooldown <= 0) {
        triggerHaptic([40, 20, 25]); AudioSys.playBumpThud(); state.wallCooldown = 0.35;
      }
      state.carX = MAX_X; state.carVx = Math.min(state.carVx, 0);
    } else if (state.carX < -MAX_X) {
      if (Math.abs(state.carVx) > 2.0 && state.wallCooldown <= 0) {
        triggerHaptic([40, 20, 25]); AudioSys.playBumpThud(); state.wallCooldown = 0.35;
      }
      state.carX = -MAX_X; state.carVx = Math.max(state.carVx, 0);
    }

    // Jump Gravity Physics
    if (state.carY > 0 || state.carVy > 0) {
      state.carVy -= 18.5 * dt;
      state.carY += state.carVy * dt;
      if (state.carY <= 0) {
        state.carY = 0; state.carVy = 0;
        triggerHaptic(24);
        state.nitro = Math.min(state.nitroMax, state.nitro + 18);
        addCoins(25);
        showToast('هبوط رائع! +18% نيترو • +25 كوينز');
      }
    }

    // Chassis Attitude & Active Rear Wing
    state.steerInputVisual = lerp(state.steerInputVisual, steerCmd, clamp(dt * 10, 0, 1));
    const yawK = isDrifting ? 0.022 : 0.0085;
    const rollK = isDrifting ? 0.008 : 0.0044;
    state.carYaw = lerp(state.carYaw, -state.carVx * yawK, clamp(dt * 9, 0, 1));
    state.carRoll = lerp(state.carRoll, state.carVx * rollK, clamp(dt * 9, 0, 1));
    const airPitch = state.carY > 0.05 ? clamp(state.carVy * 0.032, -0.18, 0.24) : 0;
    const groundPitch = braking ? -0.028 : ((throttle || canNitro) ? clamp(accel * 0.0022, 0, 0.030) : 0);
    state.carPitch = lerp(state.carPitch, state.carY > 0.05 ? airPitch : groundPitch, clamp(dt * 8, 0, 1));
    state.brakingVisual = lerp(state.brakingVisual, braking ? 1 : 0, clamp(dt * 14, 0, 1));

    const targetWingLift = smoothstep(90, 220, state.speedKmh) * 0.12 + (braking && state.speedKmh > 80 ? 0.07 : 0);
    const targetWingTilt = braking && state.speedKmh > 80 ? -0.45 : (smoothstep(160, eff.topSpeed, state.speedKmh) * 0.08);
    state.wingLift = lerp(state.wingLift, targetWingLift, clamp(dt * 7, 0, 1));
    state.wingTilt = lerp(state.wingTilt, targetWingTilt, clamp(dt * 9, 0, 1));

    // Update Traffic Rivals + Slipstream + Close Overtake + Collision
    let drafting = false;
    for (const r of state.rivals) {
      const relMs = vMs - (r.speedKmh / 3.6);
      r.z += relMs * dt;
      // Slipstream check when directly behind a rival car ahead
      const aheadDist = -r.z;
      if (aheadDist > 5.5 && aheadDist < 34 && Math.abs(r.x - state.carX) < 1.9 && state.speedKmh > 90) {
        drafting = true;
      }
      // Close Overtake / Near-miss reward!
      if (!r.passed && r.z > 2.2) {
        r.passed = true;
        if (Math.abs(r.x - state.carX) < 2.95 && state.speedKmh > 80) {
          state.nitro = Math.min(state.nitroMax, state.nitro + 18);
          addCoins(30);
          AudioSys.playPickupChime();
          triggerHaptic(18);
          showToast('تجاوز قريب! +18% نيترو • +30 كوينز');
        }
      }
      // Gentle collision deflection (never breaks the flow)
      if (state.carY < 0.95 && Math.abs(r.x - state.carX) < 1.72 && Math.abs(r.z) < 4.0 && state.bumpCooldown <= 0) {
        state.bumpCooldown = 0.55;
        state.speedKmh = Math.max(40, state.speedKmh * 0.80);
        state.carVx = Math.sign(state.carX - r.x || 1) * 7.5;
        AudioSys.playBumpThud();
        triggerHaptic([55, 25, 35]);
        showToast('احتكاك جانبي!');
      }
      // Respawn rival far ahead or far behind
      if (r.z > 32) {
        r.z = -240 - Math.random() * 140;
        r.lane = Math.floor(Math.random() * 5);
        r.x = LANES[r.lane];
        r.speedKmh = 115 + Math.random() * 95;
        r.color = RIVAL_COLORS[Math.floor(Math.random() * RIVAL_COLORS.length)];
        r.passed = false;
      } else if (r.z < -420) {
        r.z = -180 - Math.random() * 120;
        r.passed = false;
      }
    }
    state.slipstream = drafting;

    // Update Nitro Capsules
    for (const c of state.capsules) {
      c.z += vMs * dt;
      if (!c.collected && state.carY < 1.4 && Math.abs(c.x - state.carX) < 1.65 && Math.abs(c.z) < 2.6) {
        c.collected = true;
        state.nitro = Math.min(state.nitroMax, state.nitro + 30);
        addCoins(20);
        AudioSys.playPickupChime();
        triggerHaptic(22);
        showToast('كبسولة نيترو! +30% • +20 كوينز');
      }
      if (c.z > 24) {
        c.z = -260 - Math.random() * 160;
        c.x = LANES[Math.floor(Math.random() * 5)];
        c.collected = false;
      }
    }

    // Update Launch Ramps
    for (const ramp of state.ramps) {
      ramp.z += vMs * dt;
      if (!ramp.triggered && state.carY < 0.25 && Math.abs(ramp.x - state.carX) < 1.65 && ramp.z > -1.0 && ramp.z < 3.5 && state.speedKmh > 100) {
        ramp.triggered = true;
        state.carVy = clamp(state.speedKmh * 0.036, 5.5, 11.0);
        state.carY = 0.2;
        triggerHaptic(26);
        showToast('قفزة هوائية!');
      }
      if (ramp.z > 30) {
        ramp.z = -380 - Math.random() * 180;
        ramp.x = LANES[Math.floor(Math.random() * 5)];
        ramp.triggered = false;
      }
    }

    state.shakePower = smoothstep(eff.topSpeed * 0.65, eff.topSpeed + eff.nitroBonus, state.speedKmh) * (canNitro ? 1.45 : 0.85)
      + state.nitroKick * 0.9 + (isDrifting ? 0.22 : 0);

    const curKm = Math.max(1, Math.floor(state.distanceM / 1000) + 1);
    if (curKm !== lastGantryKm) { lastGantryKm = curKm; updateGantryTexture(curKm); }

    AudioSys.update({
      speedKmh: state.speedKmh, topSpeed: eff.topSpeed, rpm: state.rpm,
      throttle, braking: !!braking, nitroActive: canNitro, drifting: isDrifting, running: true, profile
    });
  }

  /* -------------------------------------------------------------------
     13. RENDERING (Pre-allocated matrices — Zero GC per frame)
  ------------------------------------------------------------------- */
  const projMat = Mat4.create(), viewMat = Mat4.create(), vpMat = Mat4.create(), invVpMat = Mat4.create();
  const modelMat = Mat4.create(), carMat = Mat4.create(), subMat = Mat4.create(), tmpMat = Mat4.create();

  function drawSolidMesh(mesh, mat, opts) {
    if (!mesh) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(solidProg.a.aPos);
    gl.vertexAttribPointer(solidProg.a.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(solidProg.a.aNorm);
    gl.vertexAttribPointer(solidProg.a.aNorm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.colBuf);
    gl.enableVertexAttribArray(solidProg.a.aColor);
    gl.vertexAttribPointer(solidProg.a.aColor, 3, gl.FLOAT, false, 0, 0);

    gl.uniformMatrix4fv(solidProg.u.uModel, false, mat);
    gl.uniform3fv(solidProg.u.uTint, opts.tint || [1, 1, 1]);
    gl.uniform3fv(solidProg.u.uEmissive, opts.emissive || [0, 0, 0]);
    gl.uniform1f(solidProg.u.uRoughness, opts.rough ?? 0.5);
    gl.uniform1f(solidProg.u.uMetallic, opts.metal ?? 0.0);
    gl.uniform1f(solidProg.u.uClearcoat, opts.coat ?? 0.0);
    gl.uniform1f(solidProg.u.uAlpha, opts.alpha ?? 1.0);
    gl.uniform1f(solidProg.u.uUseFog, opts.noFog ? 0.0 : 1.0);
    gl.uniform1f(solidProg.u.uDoubleSided, opts.doubleSided ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function getSkyPalette() {
    const cycle = (state.elapsedRun * 0.012 + state.distanceM * 0.000045) % SKY_KEYS.length;
    const i0 = Math.floor(cycle), i1 = (i0 + 1) % SKY_KEYS.length;
    const f = smoothstep(0.15, 0.85, cycle - i0);
    const A = SKY_KEYS[i0], B = SKY_KEYS[i1];
    return {
      top: mixRGB(A.top, B.top, f), mid: mixRGB(A.mid, B.mid, f), hor: mixRGB(A.hor, B.hor, f),
      sun: mixRGB(A.sun, B.sun, f), fog: mixRGB(A.fog, B.fog, f),
      sunElev: lerp(A.sunElev, B.sunElev, f), lampGlow: lerp(A.lampGlow, B.lampGlow, f), stars: lerp(A.stars, B.stars, f),
    };
  }

  function renderScene(dt) {
    const spec = getActiveSpec();
    const cfg = getActiveCarCfg();
    const eff = getEffectiveStats();
    const paint = Data.CAR_PAINTS[cfg.paint] || Data.CAR_PAINTS[0];
    const neon = Data.NEON_COLORS[cfg.neon] || Data.NEON_COLORS[0];
    const carMesh = assets.cars[spec.id] || assets.cars.revuelto;
    const rimMesh = assets.shared.rims[cfg.rim] || assets.shared.rims[0];
    const wingMesh = assets.shared.wings[cfg.wing] || null;

    const sky = getSkyPalette();
    const sunDir = [0.16, sky.sunElev, -0.98];
    const fogDensity = 0.0024;
    const speedFrac = clamp(state.speedKmh / Math.max(eff.topSpeed + eff.nitroBonus, 200), 0, 1);
    const aspect = viewW / Math.max(viewH, 1);
    const wideT = clamp((aspect - 1.33) / (2.22 - 1.33), 0, 1);

    const baseFov = state.camMode === 1 ? 66 : (state.camMode === 2 ? 62 : lerp(58, 52, wideT));
    const targetFov = state.screen === 'race'
      ? baseFov + speedFrac * 26 + state.nitroIntensity * 12 + state.nitroKick * 6
      : (state.screen === 'garage' ? lerp(52, 46, wideT) : lerp(54, 48, wideT));
    state.fovDeg = lerp(state.fovDeg, targetFov, clamp(dt * 6, 0, 1));

    const sk = state.shakePower * (state.camMode === 2 ? 1.4 : (state.camMode === 1 ? 0.65 : 1.0));
    const sx = (Math.sin(state.time * 57.3) + Math.sin(state.time * 93.1)) * 0.025 * sk;
    const sy = (Math.cos(state.time * 68.7) + Math.sin(state.time * 114.9)) * 0.020 * sk;

    let eyeX, eyeY, eyeZ, lookX, lookY, lookZ;
    if (state.screen === 'garage') {
      const dist = (spec.bodyClass === 'suv' ? 6.9 : 6.1) + wideT * 1.1;
      eyeX = Math.sin(garageYaw) * dist;
      eyeZ = Math.cos(garageYaw) * dist;
      eyeY = (spec.bodyClass === 'suv' ? 2.05 : 1.55) + wideT * 0.15;
      lookX = 0; lookY = spec.bodyClass === 'suv' ? 0.85 : 0.62; lookZ = 0;
    } else if (state.screen === 'start') {
      const orbit = Math.sin(state.time * 0.35) * 0.55;
      eyeX = 2.6 + orbit;
      eyeY = (spec.bodyClass === 'suv' ? 2.05 : 1.65) + wideT * 0.14;
      eyeZ = 5.9 + wideT * 0.6;
      lookX = 0.0; lookY = spec.bodyClass === 'suv' ? 0.80 : 0.58; lookZ = -18.0;
    } else if (state.camMode === 0) {
      state.camX = lerp(state.camX, state.carX * 0.92, clamp(dt * 8, 0, 1));
      eyeX = state.camX + sx;
      eyeY = (spec.bodyClass === 'suv' ? 2.85 : 2.48) + wideT * 0.30 - speedFrac * 0.16 + state.carY * 0.65 + sy;
      eyeZ = (spec.bodyClass === 'suv' ? 8.85 : 8.15) + wideT * 1.15 + speedFrac * 0.65 + state.nitroIntensity * 0.6 + state.nitroKick * 0.45;
      lookX = state.carX * 0.78 + sx * 0.4;
      lookY = lerp(-2.25 - wideT * 0.45, -0.55, speedFrac) + state.carY * 0.45;
      lookZ = -24.0;
    } else if (state.camMode === 1) {
      eyeX = state.carX + sx * 0.35;
      eyeY = (spec.bodyClass === 'suv' ? 1.38 : 0.99) + state.carY + sy * 0.22 + state.carPitch * 0.35;
      eyeZ = 0.04;
      lookX = state.carX + state.carVx * 0.14 + sx * 0.3;
      lookY = (spec.bodyClass === 'suv' ? 1.30 : 0.92) + state.carY + state.carPitch * 0.7;
      lookZ = -58.0;
    } else {
      state.camX = lerp(state.camX, state.carX * 0.95, clamp(dt * 11, 0, 1));
      eyeX = state.camX + sx * 0.9;
      eyeY = 0.62 + wideT * 0.10 + state.carY * 0.7 + sy * 0.7;
      eyeZ = 4.65 + wideT * 0.45 + state.nitroIntensity * 0.45;
      lookX = state.carX * 0.88 + sx * 0.5;
      lookY = 0.45 + state.carY * 0.4;
      lookZ = -48.0;
    }

    const camPos = [eyeX, eyeY, eyeZ];
    Mat4.perspective(projMat, (state.fovDeg * Math.PI) / 180, aspect, 0.15, 1600);
    Mat4.lookAt(viewMat, eyeX, eyeY, eyeZ, lookX, lookY, lookZ, 0, 1, 0);
    Mat4.multiply(vpMat, projMat, viewMat);
    invertMat4(invVpMat, vpMat);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. SKY
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.useProgram(skyProg.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.skyBuf);
    gl.enableVertexAttribArray(skyProg.a.aPos);
    gl.vertexAttribPointer(skyProg.a.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(skyProg.u.uInvVP, false, invVpMat);
    gl.uniform3fv(skyProg.u.uSunDir, sunDir);
    gl.uniform3fv(skyProg.u.uSkyTop, sky.top); gl.uniform3fv(skyProg.u.uSkyMid, sky.mid);
    gl.uniform3fv(skyProg.u.uSkyHorizon, sky.hor); gl.uniform3fv(skyProg.u.uSunColor, sky.sun);
    gl.uniform1f(skyProg.u.uTime, state.time); gl.uniform1f(skyProg.u.uStars, sky.stars);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);

    // 2. ROAD
    gl.useProgram(roadProg.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.roadBuf);
    gl.enableVertexAttribArray(roadProg.a.aPos);
    gl.vertexAttribPointer(roadProg.a.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(roadProg.u.uVP, false, vpMat);
    gl.uniform1f(roadProg.u.uDist, state.distanceM);
    gl.uniform1f(roadProg.u.uCarX, state.screen === 'race' ? state.carX : 0);
    gl.uniform1f(roadProg.u.uBraking, state.brakingVisual);
    gl.uniform1f(roadProg.u.uNitro, state.nitroIntensity);
    gl.uniform1f(roadProg.u.uLampSpacing, LAMP_SPACING);
    gl.uniform3fv(roadProg.u.uCamPos, camPos);
    gl.uniform3fv(roadProg.u.uSunDir, sunDir);
    gl.uniform3fv(roadProg.u.uSunColor, sky.sun);
    gl.uniform3fv(roadProg.u.uFogColor, sky.fog);
    gl.uniform3fv(roadProg.u.uSkyHorizon, sky.hor);
    gl.uniform1f(roadProg.u.uFogDensity, fogDensity);
    gl.uniform1f(roadProg.u.uLampGlow, sky.lampGlow);
    gl.uniform3fv(roadProg.u.uNeonColor, neon.rgb);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 3. SOLID 3D ENVIRONMENT & PROPS
    gl.useProgram(solidProg.program);
    gl.uniformMatrix4fv(solidProg.u.uVP, false, vpMat);
    gl.uniform3fv(solidProg.u.uCamPos, camPos);
    gl.uniform3fv(solidProg.u.uSunDir, sunDir);
    gl.uniform3fv(solidProg.u.uSunColor, sky.sun);
    gl.uniform3fv(solidProg.u.uSkyTop, sky.top);
    gl.uniform3fv(solidProg.u.uSkyHorizon, sky.hor);
    gl.uniform3fv(solidProg.u.uFogColor, sky.fog);
    gl.uniform1f(solidProg.u.uFogDensity, fogDensity);

    [[-190,-820,4.2,5.2],[-40,-880,5.2,6.4],[140,-850,4.6,5.8],[290,-810,4.0,4.6]].forEach(([mx,mz,sxm,sym]) => {
      Mat4.composeTRS(modelMat, mx, -2, mz, 0, 0, 0, sxm, sym, 1);
      drawSolidMesh(assets.env.mountain, modelMat, { rough: 0.95, doubleSided: true });
    });
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      Mat4.composeTRS(modelMat, side * (95 + (i % 3) * 42), 0, -720 + i * 28, 0, 0, 0, 1.35, 1.6 + ((i * 7) % 5) * 0.45, 1.35);
      drawSolidMesh(assets.env.tower, modelMat, { rough: 0.65, metal: 0.25 });
    }

    const bOff = state.distanceM % 40.0;
    for (let i = 0; i < 16; i++) {
      const z = 12 - i * 40.0 + bOff;
      Mat4.composeTRS(modelMat, -9.55, 0, z, 0, 0, 0, 1, 1, 1); drawSolidMesh(assets.env.barrier, modelMat, { rough: 0.88 });
      Mat4.composeTRS(modelMat,  9.55, 0, z, 0, 0, 0, 1, 1, 1); drawSolidMesh(assets.env.barrier, modelMat, { rough: 0.88 });
    }

    const lOff = state.distanceM % LAMP_SPACING;
    const glowPositions = [];
    const lampEm = [1.0 * sky.lampGlow * 1.4, 0.78 * sky.lampGlow * 1.2, 0.45 * sky.lampGlow * 0.9];
    for (let i = 0; i < 24; i++) {
      const z = 14 - i * LAMP_SPACING + lOff;
      if (z < -880 || z > 22) continue;
      Mat4.composeTRS(modelMat, -9.9, 0, z, 0, 0, 0, 1, 1, 1);
      drawSolidMesh(assets.env.pole, modelMat, { rough: 0.35, metal: 0.7 });
      drawSolidMesh(assets.env.lampBulb, modelMat, { emissive: lampEm, rough: 0.2 });
      Mat4.composeTRS(modelMat, 9.9, 0, z, 0, Math.PI, 0, 1, 1, 1);
      drawSolidMesh(assets.env.pole, modelMat, { rough: 0.35, metal: 0.7 });
      drawSolidMesh(assets.env.lampBulb, modelMat, { emissive: lampEm, rough: 0.2 });
      if (i < 16) { glowPositions.push([-6.95, 8.45, z]); glowPositions.push([6.95, 8.45, z]); }
      const pz = z - LAMP_SPACING * 0.5;
      const sa = ((Math.floor(state.distanceM / LAMP_SPACING) + i) % 2 === 0) ? 0 : 1;
      Mat4.composeTRS(modelMat, -15.5 - sa * 2.5, 0, pz, 0, i * 1.3, 0, 1.05, 1.05 + sa * 0.15, 1.05);
      drawSolidMesh(assets.env.palm, modelMat, { rough: 0.85, doubleSided: true });
      Mat4.composeTRS(modelMat,  15.5 + (1 - sa) * 2.5, 0, pz, 0, -i * 1.1, 0, 1.05, 1.18 - sa * 0.12, 1.05);
      drawSolidMesh(assets.env.palm, modelMat, { rough: 0.85, doubleSided: true });
      Mat4.composeTRS(modelMat, -10.35, 0, pz, 0, 0, 0, 1, 1, 1);
      drawSolidMesh(assets.env.bollard, modelMat, { rough: 0.5 });
      drawSolidMesh(assets.env.bollardGlow, modelMat, { emissive: [1.0, 0.58, 0.08], rough: 0.2 });
      Mat4.composeTRS(modelMat,  10.35, 0, pz, 0, 0, 0, 1, 1, 1);
      drawSolidMesh(assets.env.bollard, modelMat, { rough: 0.5 });
      drawSolidMesh(assets.env.bollardGlow, modelMat, { emissive: [1.0, 0.58, 0.08], rough: 0.2 });
    }

    const gOff = state.distanceM % GANTRY_SPACING;
    const gantryZs = [];
    for (let i = 0; i < 3; i++) {
      const gz = -90 - i * GANTRY_SPACING + gOff;
      if (gz < -1050 || gz > 20) continue;
      Mat4.composeTRS(modelMat, 0, 0, gz, 0, 0, 0, 1, 1, 1);
      drawSolidMesh(assets.env.gantry, modelMat, { rough: 0.45, metal: 0.65 });
      gantryZs.push(gz);
    }

    // Draw Highway Rivals, Nitro Capsules & Ramps during race
    if (state.screen === 'race') {
      for (const r of state.rivals) {
        if (r.z < -420 || r.z > 25) continue;
        Mat4.composeTRS(modelMat, r.x, 0, r.z, 0, 0, 0, 1, 1, 1);
        drawSolidMesh(assets.props.rival, modelMat, { tint: r.color, rough: 0.24, metal: 0.55, coat: 0.8 });
        drawSolidMesh(assets.props.rivalGlass, modelMat, { rough: 0.06, metal: 0.35 });
        drawSolidMesh(assets.props.rivalLights, modelMat, { emissive: [1.8, 0.12, 0.10], rough: 0.1 });
      }
      for (const c of state.capsules) {
        if (c.collected || c.z < -380 || c.z > 20) continue;
        Mat4.composeTRS(modelMat, c.x, 0.95 + Math.sin(state.time * 4.2 + c.z) * 0.18, c.z, 0.25, state.time * 2.6, 0, 1, 1, 1);
        drawSolidMesh(assets.props.capsule, modelMat, { emissive: [0.18, 0.82, 1.0], rough: 0.18, metal: 0.6 });
      }
      for (const ramp of state.ramps) {
        if (ramp.z < -420 || ramp.z > 24) continue;
        Mat4.composeTRS(modelMat, ramp.x, 0, ramp.z, 0, 0, 0, 1, 1, 1);
        drawSolidMesh(assets.props.ramp, modelMat, { rough: 0.45, metal: 0.3 });
        drawSolidMesh(assets.props.rampTrim, modelMat, { emissive: [0.2, 0.95, 1.0], rough: 0.15 });
      }
    }

    // 4. PLAYER CAR (Dynamic model per selected vehicle + rims + wing + neon!)
    const vibY = state.screen === 'race' ? Math.sin(state.time * 72) * 0.005 * state.shakePower : 0;
    const vibX = state.screen === 'race' ? Math.cos(state.time * 64) * 0.004 * state.shakePower : 0;
    const drawX = state.screen === 'race' ? state.carX + vibX : 0;
    const drawY = (state.screen === 'race' ? state.carY : 0) + vibY;
    Mat4.composeTRS(carMat, drawX, drawY, 0, state.carPitch, state.screen === 'race' ? state.carYaw : 0, state.screen === 'race' ? state.carRoll : 0, 1, 1, 1);

    if (state.camMode === 1 && state.screen === 'race') {
      drawSolidMesh(carMesh.cockpitHood, carMat, { tint: paint.rgb, rough: paint.rough, metal: paint.metal, coat: 1.0, noFog: true });
      drawSolidMesh(assets.shared.cockpit, carMat, { rough: 0.55, metal: 0.15, noFog: true });
      Mat4.composeTRS(subMat, 0, spec.bodyClass === 'suv' ? 1.08 : 0.685, -0.34, 0.22, 0, -state.steerInputVisual * 0.42, 1, 1, 1);
      Mat4.multiply(tmpMat, carMat, subMat);
      drawSolidMesh(assets.shared.steeringWheel, tmpMat, { rough: 0.35, metal: 0.3, noFog: true });
    } else {
      drawSolidMesh(carMesh.body, carMat, { tint: paint.rgb, rough: paint.rough, metal: paint.metal, coat: 1.0, noFog: true });
      drawSolidMesh(carMesh.carbon, carMat, { rough: 0.34, metal: 0.35, coat: 0.4, noFog: true });
      drawSolidMesh(carMesh.canopy, carMat, { rough: 0.05, metal: 0.4, coat: 1.0, noFog: true });
      if (wingMesh) {
        const [wx, wy, wz] = carMesh.wingPos;
        Mat4.composeTRS(subMat, wx, wy + state.wingLift, wz, state.wingTilt, 0, 0, 1, 1, 1);
        Mat4.multiply(tmpMat, carMat, subMat);
        drawSolidMesh(wingMesh, tmpMat, { rough: 0.28, metal: 0.45, coat: 0.6, noFog: true });
      }
      const brkBoost = 0.85 + state.brakingVisual * 3.4;
      drawSolidMesh(carMesh.tailLights, carMat, { emissive: [1.4 * brkBoost, 0.09 * brkBoost, 0.07 * brkBoost], rough: 0.1, noFog: true });
    }

    drawSolidMesh(carMesh.headLights, carMat, { emissive: [1.5, 1.7, 2.0], rough: 0.1, noFog: true });

    // 4 Rotating Wheels scaled to vehicle's real tire size!
    const wheelScale = spec.wheelRadius / 0.35;
    const hotBrake = state.brakingVisual * smoothstep(80, eff.topSpeed, state.speedKmh);
    const caliperEm = [hotBrake * 1.4, hotBrake * 0.25, hotBrake * 0.08];
    for (const [wx, wy, wz, isFront] of carMesh.wheelCoords) {
      const steerYaw = isFront ? -state.steerInputVisual * 0.18 : 0;
      const wScaleX = isFront ? spec.tireWidth * 0.92 : spec.tireWidth;
      Mat4.composeTRS(subMat, wx, wy, wz, 0, steerYaw, 0, wheelScale, wheelScale, wheelScale);
      Mat4.multiply(tmpMat, carMat, subMat);
      drawSolidMesh(assets.shared.caliper, tmpMat, { emissive: caliperEm, rough: 0.32, metal: 0.5, noFog: true });

      Mat4.composeTRS(subMat, wx, wy, wz, state.wheelAngle, steerYaw, 0, wScaleX, wheelScale, wheelScale);
      Mat4.multiply(tmpMat, carMat, subMat);
      drawSolidMesh(assets.shared.tire, tmpMat, { rough: 0.85, noFog: true });
      drawSolidMesh(rimMesh, tmpMat, { rough: 0.18, metal: 0.92, coat: 0.5, noFog: true });
    }

    // 5. TEXTURED SIGNS & COCKPIT DASH
    gl.useProgram(texProg.program);
    gl.uniformMatrix4fv(texProg.u.uVP, false, vpMat);
    gl.uniform3fv(texProg.u.uCamPos, camPos); gl.uniform3fv(texProg.u.uFogColor, sky.fog);
    gl.uniform1f(texProg.u.uFogDensity, fogDensity);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(texProg.u.uTex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.quadPosBuf);
    gl.enableVertexAttribArray(texProg.a.aPos); gl.vertexAttribPointer(texProg.a.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.quadUvBuf);
    gl.enableVertexAttribArray(texProg.a.aUv); gl.vertexAttribPointer(texProg.a.aUv, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gantryTex);
    gl.uniform1f(texProg.u.uUseFog, 1.0); gl.uniform1f(texProg.u.uBrightness, 1.25);
    for (const gz of gantryZs) {
      Mat4.composeTRS(modelMat, 0, 9.15, gz + 0.22, 0, 0, 0, 12.2, 1.92, 1);
      gl.uniformMatrix4fv(texProg.u.uModel, false, modelMat);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    if (state.camMode === 1 && state.screen === 'race') {
      updateCockpitDashTexture(state.speedKmh, eff.topSpeed, state.speedKmh < 2 ? 'N' : String(state.gear), (state.rpm - 950) / 7800, state.nitro / state.nitroMax, state.brakingVisual > 0.3, state.nitroIntensity > 0.2);
      gl.bindTexture(gl.TEXTURE_2D, dashTex);
      gl.uniform1f(texProg.u.uUseFog, 0.0); gl.uniform1f(texProg.u.uBrightness, 1.38);
      Mat4.composeTRS(subMat, 0, spec.bodyClass === 'suv' ? 1.20 : 0.815, -0.575, -0.14, 0, 0, 0.36, 0.105, 1);
      Mat4.multiply(tmpMat, carMat, subMat);
      gl.uniformMatrix4fv(texProg.u.uModel, false, tmpMat);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 6. ADDITIVE GLOWS (Streetlights, Brake Flares, Dual-Tone Blue/Orange Nitro Flames!)
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
    gl.useProgram(glowProg.program);
    gl.uniformMatrix4fv(glowProg.u.uVP, false, vpMat);
    gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.quadPosBuf);
    gl.enableVertexAttribArray(glowProg.a.aPos); gl.vertexAttribPointer(glowProg.a.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.quadUvBuf);
    gl.enableVertexAttribArray(glowProg.a.aUv); gl.vertexAttribPointer(glowProg.a.aUv, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(glowProg.u.uMode, 0.0);

    gl.uniform3fv(glowProg.u.uColor, [1.0, 0.72, 0.34]);
    gl.uniform1f(glowProg.u.uAlpha, clamp(sky.lampGlow * 0.58, 0.1, 0.95));
    for (const [gx, gy, gz] of glowPositions) {
      Mat4.composeTRS(modelMat, gx, gy, gz, 0, 0, 0, 3.2, 3.2, 1);
      gl.uniformMatrix4fv(glowProg.u.uModel, false, modelMat);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    if (state.camMode !== 1 || state.screen !== 'race') {
      const flareA = 0.28 + state.brakingVisual * 0.85;
      gl.uniform3fv(glowProg.u.uColor, [1.0, 0.12, 0.08]);
      gl.uniform1f(glowProg.u.uAlpha, flareA);
      for (const fx of [-0.72, 0, 0.72]) {
        Mat4.composeTRS(subMat, fx, carMesh.tailY, carMesh.tailZ, 0, 0, 0, fx === 0 ? 1.5 : 1.0, 0.48, 1);
        Mat4.multiply(tmpMat, carMat, subMat);
        gl.uniformMatrix4fv(glowProg.u.uModel, false, tmpMat);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }

    const flamePow = Math.max(state.nitroIntensity, state.backfireTimer > 0 ? 0.75 : 0);
    if (flamePow > 0.03 && (state.camMode !== 1 || state.screen !== 'race')) {
      gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.flamePosBuf);
      gl.vertexAttribPointer(glowProg.a.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, assets.env.flameUvBuf);
      gl.vertexAttribPointer(glowProg.a.aUv, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(glowProg.u.uMode, 1.0);

      const isPop = state.backfireTimer > 0 && state.nitroIntensity < 0.2;
      const outerCol = isPop ? [1.0, 0.42, 0.08] : [1.0, 0.48, 0.10]; // vibrant orange outer!
      const coreCol  = isPop ? [1.0, 0.92, 0.60] : [0.16, 0.88, 1.0]; // electric blue core!
      const flicker = 0.82 + Math.sin(state.time * 85) * 0.18 + Math.random() * 0.16;
      const fLen = (isPop ? 0.92 : (1.55 + speedFrac * 1.45)) * flamePow * flicker;

      for (const [ex, ey, ez] of carMesh.exhausts) {
        for (const roll of [0, Math.PI * 0.5]) {
          gl.uniform3fv(glowProg.u.uColor, outerCol); gl.uniform1f(glowProg.u.uAlpha, 0.88 * flamePow);
          Mat4.composeTRS(subMat, ex, ey, ez, 0, 0, roll, 0.24, 0.24, fLen);
          Mat4.multiply(tmpMat, carMat, subMat);
          gl.uniformMatrix4fv(glowProg.u.uModel, false, tmpMat); gl.drawArrays(gl.TRIANGLES, 0, 6);

          gl.uniform3fv(glowProg.u.uColor, coreCol); gl.uniform1f(glowProg.u.uAlpha, 0.98 * flamePow);
          Mat4.composeTRS(subMat, ex, ey, ez, 0, 0, roll, 0.13, 0.13, fLen * 0.62);
          Mat4.multiply(tmpMat, carMat, subMat);
          gl.uniformMatrix4fv(glowProg.u.uModel, false, tmpMat); gl.drawArrays(gl.TRIANGLES, 0, 6);
        }
      }
    }

    gl.disable(gl.BLEND); gl.depthMask(true);
  }

  /* -------------------------------------------------------------------
     14. HUD SYNC (Zero innerHTML — Pure textContent)
  ------------------------------------------------------------------- */
  function formatTime(sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60), d = Math.floor((sec % 1) * 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
  }

  function updateHUD() {
    if (state.screen !== 'race') return;
    const eff = getEffectiveStats();
    const k = Math.round(state.speedKmh);
    elSpeedDigital.textContent = k;
    elSpeedDigital.classList.toggle('fast', k >= eff.topSpeed * 0.85 && k < eff.topSpeed);
    elSpeedDigital.classList.toggle('hyper', k >= eff.topSpeed);

    elGearVal.textContent = state.speedKmh < 2 ? 'N' : String(state.gear);
    elGearVal.classList.toggle('hyper', state.gear >= getActiveSpec().gears);

    elRpmVal.textContent = Math.round(state.rpm);
    const rpmPct = clamp((state.rpm - 950) / 7800, 0, 1);
    elRpmFill.style.width = `${(rpmPct * 100).toFixed(1)}%`;

    shiftLeds.forEach((led, i) => {
      const th = (i + 1) / shiftLeds.length;
      led.className = 'shift-led';
      if (rpmPct >= th * 0.94) {
        led.classList.add(state.nitroActive ? 'on-c' : (i >= 6 ? 'on-r' : (i >= 4 ? 'on-a' : 'on-g')));
      }
    });

    const nitroPct = clamp((state.nitro / Math.max(state.nitroMax, 1)) * 100, 0, 100);
    elNitroVal.textContent = `${Math.round(nitroPct)}%`;
    elNitroFill.style.width = `${nitroPct.toFixed(1)}%`;

    elFlagBrake.classList.toggle('active', state.brakingVisual > 0.35);
    elFlagTop.classList.toggle('active', state.speedKmh >= eff.topSpeed - 2);
    elFlagNitro.classList.toggle('active', state.nitroIntensity > 0.15);
    elFlagDrift.classList.toggle('active', state.driftActive);

    elDistNum.textContent = (state.distanceM / 1000).toFixed(2);
    elTime.textContent = formatTime(state.elapsedRun);
    elBest.textContent = String(Math.round(state.bestSpeedRun));

    const markerPct = 50 + (state.carX / MAX_X) * 44;
    elCompassMarker.style.left = `${markerPct.toFixed(1)}%`;
    const laneIdx = clamp(Math.round((state.carX + 6.8) / 3.4) + 1, 1, 5);
    const headingDeg = Math.round((-state.carYaw * 180) / Math.PI);
    elLaneReadout.textContent = `L${laneIdx} • ${headingDeg > 0 ? '+' : ''}${headingDeg}°`;

    const goingL = state.steerInputVisual < -0.15, goingR = state.steerInputVisual > 0.15;
    elDirLeft.classList.toggle('active', goingL); elDirRight.classList.toggle('active', goingR);
    elCompassStatus.textContent = state.slipstream ? 'سحب هوائي!' : (goingL ? 'انحياز يسار' : (goingR ? 'انحياز يمين' : 'استقامة تامة'));
    elCompassStatus.classList.toggle('shifting', goingL || goingR || state.slipstream);

    drawSpeedometer(state.speedKmh, eff.topSpeed, eff.nitroBonus, state.nitroIntensity > 0.15 || state.speedKmh >= eff.topSpeed);
  }

  /* -------------------------------------------------------------------
     15. MAIN 60 FPS GAME LOOP
  ------------------------------------------------------------------- */
  let lastTs = performance.now();
  function frame(now) {
    const dt = clamp((now - lastTs) / 1000, 0.001, 0.05);
    lastTs = now;
    updatePhysics(dt);
    renderScene(dt);
    drawSpeedFX(dt);
    updateHUD();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
