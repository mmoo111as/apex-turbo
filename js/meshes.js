/* =====================================================================
   Apex Turbo — Procedural 3D Meshes (SUV, Coupe, Hypercar, Rims, Wings,
   Traffic, Nitro Capsules, Ramps & Highway Environment)
===================================================================== */
window.ApexMeshes = (() => {
  'use strict';

  function createBuilder(gl) {
    return {
      pos: [],
      norm: [],
      col: [],

      pushTri(a, b, c, color, forcedNorm) {
        let nx, ny, nz;
        if (forcedNorm) {
          [nx, ny, nz] = forcedNorm;
        } else {
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
          nx = uy * vz - uz * vy;
          ny = uz * vx - ux * vz;
          nz = ux * vy - uy * vx;
          const len = Math.hypot(nx, ny, nz) || 1;
          nx /= len; ny /= len; nz /= len;
        }
        this.pos.push(a[0],a[1],a[2], b[0],b[1],b[2], c[0],c[1],c[2]);
        this.norm.push(nx,ny,nz, nx,ny,nz, nx,ny,nz);
        this.col.push(color[0],color[1],color[2], color[0],color[1],color[2], color[0],color[1],color[2]);
      },

      addQuad(a, b, c, d, color, hintNormal) {
        const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
        const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
        let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx/=len; ny/=len; nz/=len;
        if (hintNormal && (nx*hintNormal[0] + ny*hintNormal[1] + nz*hintNormal[2]) < 0) {
          this.pushTri(a, c, b, color, [-nx, -ny, -nz]);
          this.pushTri(a, d, c, color, [-nx, -ny, -nz]);
        } else {
          this.pushTri(a, b, c, color, [nx, ny, nz]);
          this.pushTri(a, c, d, color, [nx, ny, nz]);
        }
      },

      addBox(cx, cy, cz, sx, sy, sz, color) {
        const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
        const p000 = [cx-hx, cy-hy, cz-hz], p100 = [cx+hx, cy-hy, cz-hz];
        const p110 = [cx+hx, cy+hy, cz-hz], p010 = [cx-hx, cy+hy, cz-hz];
        const p001 = [cx-hx, cy-hy, cz+hz], p101 = [cx+hx, cy-hy, cz+hz];
        const p111 = [cx+hx, cy+hy, cz+hz], p011 = [cx-hx, cy+hy, cz+hz];
        this.addQuad(p001, p101, p111, p011, color, [0, 0, 1]);
        this.addQuad(p100, p000, p010, p110, color, [0, 0, -1]);
        this.addQuad(p011, p111, p110, p010, color, [0, 1, 0]);
        this.addQuad(p000, p100, p101, p001, color, [0, -1, 0]);
        this.addQuad(p101, p100, p110, p111, color, [1, 0, 0]);
        this.addQuad(p000, p001, p011, p010, color, [-1, 0, 0]);
      },

      addLoft(slices, color, capFront = true, capBack = true) {
        for (let i = 0; i < slices.length - 1; i++) {
          const A = slices[i], B = slices[i + 1];
          const n = A.length;
          let mcx = 0, mcy = 0, mcz = 0;
          for (let k = 0; k < n; k++) {
            mcx += A[k][0] + B[k][0];
            mcy += A[k][1] + B[k][1];
            mcz += A[k][2] + B[k][2];
          }
          mcx /= (2 * n); mcy /= (2 * n); mcz /= (2 * n);
          for (let k = 0; k < n; k++) {
            const kn = (k + 1) % n;
            const midx = (A[k][0]+A[kn][0]+B[k][0]+B[kn][0])*0.25 - mcx;
            const midy = (A[k][1]+A[kn][1]+B[k][1]+B[kn][1])*0.25 - mcy;
            const midz = (A[k][2]+A[kn][2]+B[k][2]+B[kn][2])*0.25 - mcz;
            this.addQuad(A[k], A[kn], B[kn], B[k], color, [midx, midy, midz]);
          }
        }
        if (capFront) {
          const F = slices[0];
          let cx=0,cy=0,cz=0; F.forEach(p=>{cx+=p[0];cy+=p[1];cz+=p[2];});
          cx/=F.length; cy/=F.length; cz/=F.length;
          for (let k = 0; k < F.length; k++) {
            const kn = (k + 1) % F.length;
            this.pushTri([cx,cy,cz], F[kn], F[k], color, [0,0,-1]);
          }
        }
        if (capBack) {
          const L = slices[slices.length - 1];
          let cx=0,cy=0,cz=0; L.forEach(p=>{cx+=p[0];cy+=p[1];cz+=p[2];});
          cx/=L.length; cy/=L.length; cz/=L.length;
          for (let k = 0; k < L.length; k++) {
            const kn = (k + 1) % L.length;
            this.pushTri([cx,cy,cz], L[k], L[kn], color, [0,0,1]);
          }
        }
      },

      addCylinderX(cx, cy, cz, r, width, segs, color) {
        const hx = width * 0.5;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2;
          const a1 = ((i + 1) / segs) * Math.PI * 2;
          const y0 = Math.sin(a0) * r, z0 = Math.cos(a0) * r;
          const y1 = Math.sin(a1) * r, z1 = Math.cos(a1) * r;
          const p0 = [cx - hx, cy + y0, cz + z0];
          const p1 = [cx + hx, cy + y0, cz + z0];
          const p2 = [cx + hx, cy + y1, cz + z1];
          const p3 = [cx - hx, cy + y1, cz + z1];
          this.addQuad(p0, p1, p2, p3, color, [0, (y0+y1)*0.5, (z0+z1)*0.5]);
          this.pushTri([cx + hx, cy, cz], p1, p2, color, [1, 0, 0]);
          this.pushTri([cx - hx, cy, cz], p3, p0, color, [-1, 0, 0]);
        }
      },

      addCylinderY(cx, y0, y1, cz, r0, r1, segs, color) {
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2;
          const a1 = ((i + 1) / segs) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0);
          const c1 = Math.cos(a1), s1 = Math.sin(a1);
          const p0 = [cx + c0*r0, y0, cz + s0*r0];
          const p1 = [cx + c1*r0, y0, cz + s1*r0];
          const p2 = [cx + c1*r1, y1, cz + s1*r1];
          const p3 = [cx + c0*r1, y1, cz + s0*r1];
          this.addQuad(p0, p1, p2, p3, color, [(c0+c1)*0.5, 0.05, (s0+s1)*0.5]);
        }
      },

      addCylinderZ(cx, cy, z0, z1, r0, r1, segs, color) {
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2;
          const a1 = ((i + 1) / segs) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0);
          const c1 = Math.cos(a1), s1 = Math.sin(a1);
          const p0 = [cx + c0*r0, cy + s0*r0, z0];
          const p1 = [cx + c1*r0, cy + s1*r0, z0];
          const p2 = [cx + c1*r1, cy + s1*r1, z1];
          const p3 = [cx + c0*r1, cy + s0*r1, z1];
          this.addQuad(p0, p1, p2, p3, color, [(c0+c1)*0.5, (s0+s1)*0.5, 0]);
        }
      },

      upload() {
        const posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.pos), gl.STATIC_DRAW);
        const normBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.norm), gl.STATIC_DRAW);
        const colBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.col), gl.STATIC_DRAW);
        return { posBuf, normBuf, colBuf, count: this.pos.length / 3 };
      }
    };
  }

  function makeStaticPosBuf(gl, arr) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    return b;
  }

  function ringSlice(z, wBot, yBot, wMid, yMid, wShoulder, yShoulder, wTop, yTop) {
    return [
      [-wBot, yBot, z], [wBot, yBot, z], [wMid, yMid, z], [wShoulder, yShoulder, z],
      [wTop, yTop, z], [-wTop, yTop, z], [-wShoulder, yShoulder, z], [-wMid, yMid, z],
    ];
  }

  const W_WHITE = [1.0, 1.0, 1.0];
  const C_CARBON = [0.09, 0.10, 0.12];
  const C_DARK = [0.04, 0.045, 0.055];
  const C_GLASS = [0.04, 0.075, 0.12];
  const C_METAL = [0.78, 0.82, 0.88];
  const C_CHROME = [0.90, 0.92, 0.96];
  const C_TIRE = [0.055, 0.058, 0.064];
  const C_CALIPER = [0.95, 0.18, 0.12];
  const C_RED_LED = [1.0, 0.08, 0.07];
  const C_HEAD_LED = [0.96, 0.98, 1.0];
  const C_AMBER = [1.0, 0.62, 0.10];

  /* -------------------------------------------------------------------
     SHARED COCKPIT INTERIOR (First-person camera)
  ------------------------------------------------------------------- */
  function buildCockpit(gl) {
    const cockpit = createBuilder(gl);
    cockpit.addBox(0, 0.30, -0.25, 1.88, 0.08, 1.35, C_DARK);
    cockpit.addBox(0, 0.52, -0.90, 1.88, 0.46, 0.10, C_DARK);
    cockpit.addBox(0, 0.73, -0.74, 1.66, 0.24, 0.30, C_CARBON);
    cockpit.addBox(0, 0.89, -0.64, 0.48, 0.04, 0.16, C_DARK);
    cockpit.addBox(0, 0.50, -0.22, 0.30, 0.26, 0.92, C_DARK);
    for (const s of [-1, 1]) {
      cockpit.addLoft([
        [[s*0.70, 0.70, -0.82], [s*0.77, 0.70, -0.82], [s*0.77, 0.78, -0.82], [s*0.70, 0.78, -0.82]],
        [[s*0.58, 1.21, -0.24], [s*0.64, 1.21, -0.24], [s*0.64, 1.26, -0.24], [s*0.58, 1.26, -0.24]],
      ], C_DARK);
      cockpit.addBox(s * 0.82, 0.56, -0.15, 0.12, 0.48, 1.45, C_CARBON);
    }
    cockpit.addBox(0, 1.24, -0.24, 1.34, 0.055, 0.16, C_DARK);
    cockpit.addBox(0, 1.20, -0.26, 0.024, 0.055, 0.032, C_DARK);
    cockpit.addBox(0, 1.168, -0.28, 0.15, 0.028, 0.042, C_CARBON);
    cockpit.addCylinderZ(0, 0.61, -0.62, -0.34, 0.048, 0.042, 10, C_DARK);

    const wheel = createBuilder(gl);
    const wr = 0.145, wSegs = 28, tubeR = 0.017;
    const pts = [];
    for (let i = 0; i < wSegs; i++) {
      const a = (i / wSegs) * Math.PI * 2;
      pts.push([Math.cos(a) * wr, Math.max(Math.sin(a) * wr, -0.105)]);
    }
    for (let i = 0; i < wSegs; i++) {
      const a = pts[i], b = pts[(i + 1) % wSegs];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l, ny = dx / l;
      const isTopMark = ((a[1] + b[1]) * 0.5 > 0.132 && Math.abs((a[0] + b[0]) * 0.5) < 0.03);
      const col = isTopMark ? [0.15, 0.85, 0.98] : C_CARBON;
      const sA = [
        [a[0]-nx*tubeR, a[1]-ny*tubeR, -tubeR], [a[0]+nx*tubeR, a[1]+ny*tubeR, -tubeR],
        [a[0]+nx*tubeR, a[1]+ny*tubeR,  tubeR], [a[0]-nx*tubeR, a[1]-ny*tubeR,  tubeR],
      ];
      const sB = [
        [b[0]-nx*tubeR, b[1]-ny*tubeR, -tubeR], [b[0]+nx*tubeR, b[1]+ny*tubeR, -tubeR],
        [b[0]+nx*tubeR, b[1]+ny*tubeR,  tubeR], [b[0]-nx*tubeR, b[1]-ny*tubeR,  tubeR],
      ];
      wheel.addLoft([sA, sB], col, false, false);
    }
    wheel.addCylinderZ(0, 0, -0.015, 0.022, 0.044, 0.040, 12, C_DARK);
    wheel.addBox(0, -0.052, 0, 0.028, 0.098, 0.018, C_METAL);
    wheel.addBox(0, 0.0, 0, 0.255, 0.026, 0.018, C_METAL);
    wheel.addBox(-0.105, 0.018, -0.03, 0.028, 0.088, 0.010, C_RED_LED);
    wheel.addBox( 0.105, 0.018, -0.03, 0.028, 0.088, 0.010, C_METAL);

    return { cockpit: cockpit.upload(), steeringWheel: wheel.upload() };
  }

  /* -------------------------------------------------------------------
     SHARED RIMS (3 Distinct Styles) & WINGS (3 Styles)
  ------------------------------------------------------------------- */
  function buildRims(gl) {
    const tire = createBuilder(gl);
    tire.addCylinderX(0, 0, 0, 0.35, 0.31, 22, C_TIRE);

    const caliper = createBuilder(gl);
    caliper.addBox(0, 0.06, 0.13, 0.26, 0.15, 0.09, C_CALIPER);

    // Style 0: 10-Spoke Sport
    const rim0 = createBuilder(gl);
    for (const s of [-1, 1]) {
      rim0.addCylinderX(s * 0.145, 0, 0, 0.245, 0.032, 18, C_METAL);
      rim0.addCylinderX(s * 0.156, 0, 0, 0.068, 0.04, 10, C_DARK);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sin = Math.sin(a), cos = Math.cos(a);
      const p0 = [0.16, -0.024*cos + 0.05*sin, 0.024*sin + 0.05*cos];
      const p1 = [0.16,  0.024*cos + 0.05*sin,-0.024*sin + 0.05*cos];
      const p2 = [0.16,  0.018*cos + 0.23*sin,-0.018*sin + 0.23*cos];
      const p3 = [0.16, -0.018*cos + 0.23*sin, 0.018*sin + 0.23*cos];
      rim0.addQuad(p0, p1, p2, p3, C_METAL, [1, 0, 0]);
      rim0.addQuad([-p0[0],p0[1],p0[2]], [-p1[0],p1[1],p1[2]], [-p2[0],p2[1],p2[2]], [-p3[0],p3[1],p3[2]], C_METAL, [-1, 0, 0]);
    }

    // Style 1: Deep 5-Star Forged
    const rim1 = createBuilder(gl);
    for (const s of [-1, 1]) {
      rim1.addCylinderX(s * 0.148, 0, 0, 0.252, 0.035, 18, C_CHROME);
      rim1.addCylinderX(s * 0.158, 0, 0, 0.072, 0.045, 10, C_DARK);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const sin = Math.sin(a), cos = Math.cos(a);
      const p0 = [0.162, -0.046*cos + 0.04*sin, 0.046*sin + 0.04*cos];
      const p1 = [0.162,  0.046*cos + 0.04*sin,-0.046*sin + 0.04*cos];
      const p2 = [0.162,  0.028*cos + 0.235*sin,-0.028*sin + 0.235*cos];
      const p3 = [0.162, -0.028*cos + 0.235*sin, 0.028*sin + 0.235*cos];
      rim1.addQuad(p0, p1, p2, p3, [0.22, 0.24, 0.28], [1, 0, 0]);
      rim1.addQuad([-p0[0],p0[1],p0[2]], [-p1[0],p1[1],p1[2]], [-p2[0],p2[1],p2[2]], [-p3[0],p3[1],p3[2]], [0.22, 0.24, 0.28], [-1, 0, 0]);
    }

    // Style 2: Aero Turbo Disc (Bugatti/hypercar look)
    const rim2 = createBuilder(gl);
    for (const s of [-1, 1]) {
      rim2.addCylinderX(s * 0.150, 0, 0, 0.252, 0.036, 20, C_CARBON);
      rim2.addCylinderX(s * 0.158, 0, 0, 0.20, 0.022, 20, [0.14, 0.72, 0.92]);
      rim2.addCylinderX(s * 0.164, 0, 0, 0.08, 0.03, 12, C_CHROME);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sin = Math.sin(a), cos = Math.cos(a);
      const p0 = [0.166, -0.02*cos + 0.06*sin, 0.02*sin + 0.06*cos];
      const p1 = [0.166,  0.02*cos + 0.06*sin,-0.02*sin + 0.06*cos];
      const p2 = [0.166,  0.04*cos + 0.23*sin,-0.04*sin + 0.23*cos];
      const p3 = [0.166, -0.04*cos + 0.23*sin, 0.04*sin + 0.23*cos];
      rim2.addQuad(p0, p1, p2, p3, C_CHROME, [1, 0, 0]);
      rim2.addQuad([-p0[0],p0[1],p0[2]], [-p1[0],p1[1],p1[2]], [-p2[0],p2[1],p2[2]], [-p3[0],p3[1],p3[2]], C_CHROME, [-1, 0, 0]);
    }

    return {
      tire: tire.upload(),
      caliper: caliper.upload(),
      rims: [rim0.upload(), rim1.upload(), rim2.upload()],
    };
  }

  function buildWings(gl) {
    // Wing 1: Sleek Street / Active Lip Spoiler
    const lip = createBuilder(gl);
    lip.addBox(0, 0.0, 0.0, 1.92, 0.042, 0.28, C_CARBON);
    lip.addBox(0, 0.022, 0.11, 1.92, 0.024, 0.08, W_WHITE);
    for (const s of [-1, 1]) {
      lip.addBox(s * 0.96, -0.01, 0.01, 0.028, 0.16, 0.34, C_CARBON);
      lip.addBox(s * 0.36, -0.14, -0.02, 0.036, 0.28, 0.14, C_CARBON);
    }

    // Wing 2: Huge GT Swan-Neck Racing Wing
    const gt = createBuilder(gl);
    gt.addBox(0, 0.22, 0.02, 2.24, 0.056, 0.44, C_CARBON);
    gt.addBox(0, 0.258, 0.19, 2.24, 0.032, 0.10, W_WHITE);
    for (const s of [-1, 1]) {
      gt.addBox(s * 1.12, 0.19, 0.04, 0.038, 0.38, 0.56, C_CARBON);
      gt.addBox(s * 1.14, 0.19, 0.04, 0.016, 0.20, 0.44, C_RED_LED);
      // Tall swan-neck struts
      gt.addBox(s * 0.46, 0.02, -0.04, 0.044, 0.46, 0.18, C_CARBON);
      gt.addBox(s * 0.46, 0.25, 0.00, 0.044, 0.05, 0.24, C_CARBON);
    }

    return [null, lip.upload(), gt.upload()];
  }

  /* -------------------------------------------------------------------
     CLASS 1: SUV (Mercedes-AMG G 63 & Jeep Trackhawk)
  ------------------------------------------------------------------- */
  function buildCarSUV(gl, variant) {
    const isG63 = variant === 'g63';
    const body = createBuilder(gl);
    const carbon = createBuilder(gl);
    const canopy = createBuilder(gl);
    const headLights = createBuilder(gl);
    const tailLights = createBuilder(gl);
    const hoodOnly = createBuilder(gl);

    if (isG63) {
      // Iconic boxy tall G-Wagon body
      body.addBox(0, 0.62, 0.0, 2.02, 0.72, 4.46, W_WHITE);
      body.addBox(0, 0.88, -1.48, 1.96, 0.24, 1.48, W_WHITE); // raised boxy hood
      // Flared wide AMG fender arches
      for (const s of [-1, 1]) {
        body.addBox(s * 1.06, 0.48, -1.36, 0.20, 0.52, 1.06, W_WHITE);
        body.addBox(s * 1.06, 0.48,  1.32, 0.20, 0.52, 1.06, W_WHITE);
        // Side mirrors
        body.addBox(s * 1.12, 1.14, -0.62, 0.22, 0.16, 0.14, W_WHITE);
      }
      // Tall boxy upper cabin frame painted pillars/roof
      body.addBox(0, 1.62, 0.66, 1.88, 0.12, 2.74, W_WHITE); // flat roof
      for (const s of [-1, 1]) {
        body.addBox(s * 0.90, 1.28, -0.62, 0.10, 0.66, 0.14, W_WHITE); // A-pillar
        body.addBox(s * 0.90, 1.28,  0.48, 0.10, 0.66, 0.16, W_WHITE); // B-pillar
        body.addBox(s * 0.90, 1.28,  1.92, 0.10, 0.66, 0.22, W_WHITE); // D-pillar
      }

      // Carbon/Black AMG trim, grille, bull bar, side steps & side-exit exhausts
      carbon.addBox(0, 0.34, -2.28, 2.08, 0.28, 0.22, C_DARK); // heavy front bumper
      carbon.addBox(0, 0.68, -2.24, 1.24, 0.34, 0.08, C_DARK); // Panamericana grille
      for (let i = -5; i <= 5; i++) carbon.addBox(i * 0.10, 0.68, -2.27, 0.025, 0.32, 0.04, C_CHROME);
      // Iconic brush guard bar
      carbon.addBox(0, 0.62, -2.37, 1.48, 0.06, 0.06, C_DARK);
      carbon.addBox(-0.72, 0.50, -2.37, 0.06, 0.32, 0.06, C_DARK);
      carbon.addBox( 0.72, 0.50, -2.37, 0.06, 0.32, 0.06, C_DARK);
      // Running boards + dual AMG side exhausts!
      for (const s of [-1, 1]) {
        carbon.addBox(s * 1.06, 0.22, 0.0, 0.20, 0.08, 2.05, C_CARBON);
        carbon.addCylinderX(s * 1.12, 0.22, 0.72, 0.045, 0.18, 10, C_CHROME);
        carbon.addCylinderX(s * 1.12, 0.22, 0.88, 0.045, 0.18, 10, C_CHROME);
        // Roof rack rails
        carbon.addBox(s * 0.78, 1.72, 0.70, 0.06, 0.07, 2.35, C_DARK);
      }
      carbon.addBox(0, 0.34, 2.26, 2.08, 0.28, 0.20, C_DARK);

      // Iconic rear-door MOUNTED SPARE TIRE COVER!
      body.addCylinderZ(0.0, 0.96, 2.22, 2.52, 0.44, 0.44, 20, C_CARBON);
      carbon.addCylinderZ(0.0, 0.96, 2.48, 2.55, 0.38, 0.38, 20, C_DARK);
      carbon.addCylinderZ(0.0, 0.96, 2.52, 2.57, 0.14, 0.14, 14, C_CHROME);

      // Windows glass core inside boxy cabin
      canopy.addBox(0, 1.28, 0.66, 1.76, 0.58, 2.66, C_GLASS);

      // Signature G63 glowing round-ring headlights & corner amber turn indicators
      for (const s of [-1, 1]) {
        headLights.addCylinderZ(s * 0.74, 0.72, -2.28, -2.23, 0.14, 0.14, 14, C_HEAD_LED);
        headLights.addBox(s * 0.76, 1.03, -2.02, 0.18, 0.07, 0.14, C_AMBER);
        // Rectangular rear LED lights
        tailLights.addBox(s * 0.74, 0.64, 2.36, 0.34, 0.12, 0.06, C_RED_LED);
      }
      // Roof top LED bar
      headLights.addBox(0, 1.69, -0.62, 1.38, 0.06, 0.08, C_HEAD_LED);

      hoodOnly.addBox(0, 0.86, -1.52, 1.96, 0.22, 1.35, W_WHITE);
      return {
        body: body.upload(), carbon: carbon.upload(), canopy: canopy.upload(),
        headLights: headLights.upload(), tailLights: tailLights.upload(),
        cockpitHood: hoodOnly.upload(),
        wheelCoords: [[-1.00, 0.43, -1.36, true], [1.00, 0.43, -1.36, true], [-1.00, 0.43, 1.32, false], [1.00, 0.43, 1.32, false]],
        wingPos: [0, 1.72, 1.88],
        exhausts: [[-0.78, 0.24, 2.28], [0.78, 0.24, 2.28]],
        tailY: 0.64, tailZ: 2.40,
      };
    }

    // Jeep Grand Cherokee Trackhawk — aggressive sport SUV
    body.addLoft([
      ringSlice(-2.32, 0.92, 0.24, 1.00, 0.56, 0.96, 0.82, 0.84, 0.88),
      ringSlice(-1.45, 0.98, 0.22, 1.07, 0.58, 1.02, 0.90, 0.86, 0.95),
      ringSlice(-0.55, 0.98, 0.22, 1.06, 0.60, 1.00, 0.94, 0.86, 0.98),
      ringSlice( 0.85, 0.98, 0.23, 1.08, 0.62, 1.02, 0.96, 0.86, 0.99),
      ringSlice( 2.02, 0.94, 0.26, 1.04, 0.62, 0.98, 0.94, 0.82, 0.96),
      ringSlice( 2.28, 0.88, 0.30, 0.96, 0.60, 0.90, 0.88, 0.76, 0.90),
    ], W_WHITE, true, true);
    // Sleek sport SUV roof
    body.addLoft([
      ringSlice(-0.62, 0.86, 0.94, 0.84, 1.15, 0.76, 1.40, 0.70, 1.48),
      ringSlice( 0.45, 0.86, 0.97, 0.84, 1.24, 0.78, 1.46, 0.72, 1.52),
      ringSlice( 1.72, 0.82, 0.95, 0.80, 1.20, 0.74, 1.42, 0.68, 1.48),
    ], W_WHITE, true, true);
    for (const s of [-1, 1]) body.addBox(s * 1.08, 0.98, -0.58, 0.20, 0.11, 0.15, W_WHITE);

    canopy.addLoft([
      ringSlice(-0.64, 0.87, 0.97, 0.85, 1.16, 0.78, 1.38, 0.72, 1.43),
      ringSlice( 0.45, 0.87, 1.00, 0.85, 1.22, 0.79, 1.42, 0.73, 1.46),
      ringSlice( 1.76, 0.83, 0.97, 0.81, 1.18, 0.75, 1.38, 0.69, 1.42),
    ], C_GLASS, true, true);

    carbon.addBox(0, 0.24, -2.28, 1.98, 0.12, 0.30, C_DARK); // lower splitter
    carbon.addBox(0, 0.74, -2.30, 1.32, 0.20, 0.08, C_DARK); // 7-slot Jeep grille base
    for (let i = -3; i <= 3; i++) carbon.addBox(i * 0.17, 0.74, -2.33, 0.04, 0.18, 0.05, C_METAL);
    for (const s of [-1, 1]) {
      carbon.addBox(s * 0.38, 0.94, -1.48, 0.26, 0.03, 0.56, C_DARK); // dual heat extractors
      carbon.addBox(s * 1.02, 0.24, 0.0, 0.14, 0.09, 2.25, C_CARBON);
    }
    carbon.addBox(0, 0.32, 2.26, 1.84, 0.26, 0.16, C_DARK);
    for (const ex of [-0.62, -0.44, 0.44, 0.62]) {
      carbon.addCylinderZ(ex, 0.30, 2.22, 2.40, 0.056, 0.062, 12, C_CHROME);
    }
    for (const s of [-1, 1]) {
      headLights.addBox(s * 0.74, 0.74, -2.30, 0.36, 0.09, 0.08, C_HEAD_LED);
      tailLights.addBox(s * 0.68, 0.80, 2.28, 0.48, 0.10, 0.06, C_RED_LED);
    }
    hoodOnly.addBox(0, 0.88, -1.48, 1.90, 0.20, 1.35, W_WHITE);

    return {
      body: body.upload(), carbon: carbon.upload(), canopy: canopy.upload(),
      headLights: headLights.upload(), tailLights: tailLights.upload(),
      cockpitHood: hoodOnly.upload(),
      wheelCoords: [[-1.00, 0.40, -1.36, true], [1.00, 0.40, -1.36, true], [-1.02, 0.40, 1.36, false], [1.02, 0.40, 1.36, false]],
      wingPos: [0, 1.50, 1.82],
      exhausts: [[-0.62, 0.30, 2.40], [-0.44, 0.30, 2.40], [0.44, 0.30, 2.40], [0.62, 0.30, 2.40]],
      tailY: 0.80, tailZ: 2.34,
    };
  }

  /* -------------------------------------------------------------------
     CLASS 2: COUPE (Porsche 911 GT3 RS & Nissan GT-R NISMO)
  ------------------------------------------------------------------- */
  function buildCarCoupe(gl, variant) {
    const isGT3 = variant === 'gt3rs';
    const body = createBuilder(gl);
    const carbon = createBuilder(gl);
    const canopy = createBuilder(gl);
    const headLights = createBuilder(gl);
    const tailLights = createBuilder(gl);
    const hoodOnly = createBuilder(gl);

    body.addLoft([
      ringSlice(-2.28, 0.78, 0.18, 0.90, 0.34, 0.84, 0.52, 0.64, 0.56),
      ringSlice(-1.82, 0.90, 0.18, 0.98, 0.42, 0.94, 0.66, 0.68, 0.65),
      ringSlice(-1.18, 0.92, 0.18, 0.99, 0.46, 0.95, 0.72, 0.70, 0.72),
      ringSlice(-0.20, 0.92, 0.18, 0.98, 0.48, 0.94, 0.76, 0.74, 0.79),
      ringSlice( 0.88, 0.96, 0.19, 1.04, 0.50, 1.00, 0.82, 0.76, 0.84),
      ringSlice( 1.82, 0.94, 0.22, 1.02, 0.52, 0.96, 0.80, 0.74, 0.82),
      ringSlice( 2.26, 0.84, 0.26, 0.92, 0.50, 0.86, 0.74, 0.68, 0.74),
    ], W_WHITE, true, true);

    for (const s of [-1, 1]) {
      body.addBox(s * 0.98, 0.80, -0.52, 0.18, 0.055, 0.09, W_WHITE);
      body.addBox(s * 1.06, 0.84, -0.50, 0.16, 0.08, 0.13, W_WHITE);
    }

    // Coupe sloped roofline canopy
    canopy.addLoft([
      ringSlice(-0.96, 0.68, 0.72, 0.68, 0.76, 0.60, 0.78, 0.48, 0.79),
      ringSlice(-0.28, 0.74, 0.77, 0.70, 0.98, 0.60, 1.16, 0.48, 1.24),
      ringSlice( 0.42, 0.74, 0.80, 0.68, 1.00, 0.58, 1.18, 0.46, 1.25),
      ringSlice( 1.28, 0.68, 0.82, 0.62, 0.96, 0.52, 1.06, 0.36, 1.08),
      ringSlice( 1.88, 0.58, 0.80, 0.52, 0.84, 0.42, 0.86, 0.28, 0.86),
    ], C_GLASS, true, true);

    carbon.addBox(0, 0.14, -2.24, 1.98, 0.06, 0.36, C_CARBON);
    for (const s of [-1, 1]) {
      carbon.addBox(s * 0.98, 0.16, 0.0, 0.14, 0.07, 2.05, isGT3 ? C_CARBON : C_RED_LED);
    }
    carbon.addBox(0, 0.28, 2.24, 1.72, 0.22, 0.18, C_DARK);
    for (let i = -2; i <= 2; i++) carbon.addBox(i * 0.32, 0.22, 2.32, 0.03, 0.18, 0.22, C_CARBON);

    if (isGT3) {
      // GT3 RS fender louvres, round tilted LED eyes, center dual exhaust & sleek LED rear bar
      for (const s of [-1, 1]) {
        carbon.addBox(s * 0.76, 0.72, -1.36, 0.22, 0.03, 0.46, C_DARK);
        headLights.addCylinderZ(s * 0.70, 0.56, -2.14, -2.02, 0.12, 0.10, 14, C_HEAD_LED);
      }
      carbon.addCylinderZ(-0.10, 0.34, 2.22, 2.38, 0.055, 0.060, 12, C_CHROME);
      carbon.addCylinderZ( 0.10, 0.34, 2.22, 2.38, 0.055, 0.060, 12, C_CHROME);
      tailLights.addBox(0, 0.66, 2.29, 1.72, 0.055, 0.04, C_RED_LED);
    } else {
      // GT-R NISMO sharp headlamps, ICONIC QUAD ROUND TAILLIGHTS, quad wide titanium exhausts!
      for (const s of [-1, 1]) {
        headLights.addBox(s * 0.72, 0.54, -2.20, 0.32, 0.065, 0.14, C_HEAD_LED);
        tailLights.addCylinderZ(s * 0.70, 0.66, 2.24, 2.32, 0.115, 0.115, 16, C_RED_LED);
        tailLights.addCylinderZ(s * 0.46, 0.66, 2.24, 2.32, 0.095, 0.095, 16, C_RED_LED);
      }
      for (const ex of [-0.62, -0.44, 0.44, 0.62]) {
        carbon.addCylinderZ(ex, 0.32, 2.22, 2.39, 0.055, 0.062, 12, C_CHROME);
      }
      // GT-R bold dark front grille
      carbon.addBox(0, 0.36, -2.29, 1.12, 0.24, 0.08, C_DARK);
    }

    hoodOnly.addLoft([
      ringSlice(-2.28, 0.78, 0.18, 0.90, 0.34, 0.84, 0.52, 0.64, 0.56),
      ringSlice(-1.82, 0.90, 0.18, 0.98, 0.42, 0.94, 0.66, 0.68, 0.65),
      ringSlice(-0.88, 0.92, 0.18, 0.99, 0.46, 0.95, 0.72, 0.70, 0.72),
    ], W_WHITE, true, true);

    return {
      body: body.upload(), carbon: carbon.upload(), canopy: canopy.upload(),
      headLights: headLights.upload(), tailLights: tailLights.upload(),
      cockpitHood: hoodOnly.upload(),
      wheelCoords: [[-0.93, 0.35, -1.36, true], [0.93, 0.35, -1.36, true], [-0.95, 0.35, 1.34, false], [0.95, 0.35, 1.34, false]],
      wingPos: [0, 0.98, 2.02],
      exhausts: isGT3 ? [[-0.10, 0.34, 2.38], [0.10, 0.34, 2.38]] : [[-0.62, 0.32, 2.39], [-0.44, 0.32, 2.39], [0.44, 0.32, 2.39], [0.62, 0.32, 2.39]],
      tailY: 0.66, tailZ: 2.34,
    };
  }

  /* -------------------------------------------------------------------
     CLASS 3: HYPERCAR (Lamborghini Revuelto & Bugatti Chiron SS)
  ------------------------------------------------------------------- */
  function buildCarHyper(gl, variant) {
    const isLambo = variant === 'revuelto';
    const body = createBuilder(gl);
    const carbon = createBuilder(gl);
    const canopy = createBuilder(gl);
    const headLights = createBuilder(gl);
    const tailLights = createBuilder(gl);
    const hoodOnly = createBuilder(gl);

    body.addLoft([
      ringSlice(-2.40, 0.72, 0.14, 0.88, 0.24, 0.82, 0.36, 0.56, 0.40),
      ringSlice(-2.02, 0.94, 0.16, 1.03, 0.33, 0.96, 0.52, 0.62, 0.55),
      ringSlice(-1.48, 0.98, 0.16, 1.07, 0.42, 1.00, 0.68, 0.64, 0.66),
      ringSlice(-0.85, 0.92, 0.16, 0.98, 0.42, 0.95, 0.69, 0.68, 0.72),
      ringSlice( 0.45, 0.96, 0.17, 1.06, 0.46, 1.02, 0.78, 0.74, 0.81),
      ringSlice( 1.28, 1.02, 0.18, 1.12, 0.48, 1.06, 0.83, 0.74, 0.84),
      ringSlice( 1.98, 0.98, 0.22, 1.05, 0.49, 0.98, 0.77, 0.70, 0.77),
      ringSlice( 2.34, 0.86, 0.26, 0.96, 0.48, 0.88, 0.71, 0.64, 0.70),
    ], W_WHITE, true, true);

    // Sculpted rear engine haunches & shark fin
    for (const s of [-1, 1]) {
      body.addLoft([
        [[s*0.30, 0.84, 0.35], [s*0.66, 0.82, 0.35], [s*0.58, 1.04, 0.35], [s*0.26, 1.08, 0.35]],
        [[s*0.28, 0.83, 1.15], [s*0.74, 0.81, 1.15], [s*0.64, 0.94, 1.15], [s*0.24, 0.97, 1.15]],
        [[s*0.24, 0.77, 2.08], [s*0.66, 0.75, 2.08], [s*0.54, 0.80, 2.08], [s*0.22, 0.81, 2.08]],
      ], W_WHITE);
      body.addBox(s * 1.00, 0.78, -0.58, 0.18, 0.055, 0.09, W_WHITE);
      body.addBox(s * 1.09, 0.82, -0.55, 0.16, 0.08, 0.13, W_WHITE);
    }
    if (isLambo) body.addBox(0, 0.96, 1.32, 0.045, 0.20, 1.55, W_WHITE);

    canopy.addLoft([
      ringSlice(-1.04, 0.64, 0.68, 0.67, 0.72, 0.60, 0.75, 0.48, 0.76),
      ringSlice(-0.42, 0.72, 0.75, 0.70, 0.92, 0.60, 1.07, 0.46, 1.13),
      ringSlice( 0.22, 0.72, 0.79, 0.68, 0.97, 0.56, 1.11, 0.42, 1.16),
      ringSlice( 0.98, 0.62, 0.81, 0.56, 0.91, 0.46, 0.99, 0.28, 1.01),
      ringSlice( 1.78, 0.48, 0.77, 0.44, 0.81, 0.34, 0.83, 0.20, 0.84),
    ], C_GLASS, true, true);
    canopy.addBox(0, 1.17, 0.16, 0.22, 0.08, 0.46, C_CARBON);

    carbon.addBox(0, 0.11, -2.30, 2.08, 0.05, 0.42, C_CARBON);
    for (const s of [-1, 1]) {
      carbon.addBox(s * 1.02, 0.16, -2.22, 0.03, 0.15, 0.32, C_CARBON);
      carbon.addBox(s * 1.00, 0.13, -0.05, 0.16, 0.06, 2.08, C_CARBON);
      carbon.addBox(s * 0.96, 0.56, 0.52, 0.18, 0.32, 0.84, C_DARK);
      if (!isLambo) {
        // Signature Bugatti glowing chrome C-line side blade!
        carbon.addBox(s * 1.06, 0.62, 0.38, 0.03, 0.52, 0.09, C_CHROME);
      }
    }
    carbon.addBox(0, 0.28, 2.28, 1.82, 0.25, 0.24, C_DARK);
    for (let i = -2; i <= 2; i++) carbon.addBox(i * 0.34, 0.22, 2.38, 0.03, 0.22, 0.28, C_CARBON);

    if (isLambo) {
      // LAMBORGHINI REVUELTO Y-SHAPED HEADLIGHTS & Y-SHAPED TAILLIGHTS + High twin exhaust!
      for (const s of [-1, 1]) {
        headLights.addBox(s * 0.72, 0.42, -2.32, 0.28, 0.04, 0.08, C_HEAD_LED);
        headLights.addBox(s * 0.62, 0.46, -2.24, 0.04, 0.14, 0.10, C_HEAD_LED);
        headLights.addBox(s * 0.80, 0.48, -2.20, 0.18, 0.04, 0.10, C_HEAD_LED);

        tailLights.addBox(s * 0.66, 0.64, 2.36, 0.36, 0.042, 0.05, C_RED_LED);
        tailLights.addBox(s * 0.54, 0.69, 2.36, 0.16, 0.038, 0.05, C_RED_LED);
        tailLights.addBox(s * 0.54, 0.59, 2.36, 0.16, 0.038, 0.05, C_RED_LED);
      }
      // High-mounted Revuelto twin hexagonal exhausts
      carbon.addCylinderZ(-0.18, 0.62, 2.26, 2.40, 0.085, 0.095, 6, C_CHROME);
      carbon.addCylinderZ( 0.18, 0.62, 2.26, 2.40, 0.085, 0.095, 6, C_CHROME);
    } else {
      // BUGATTI CHIRON SS — horseshoe grille, unbroken LED tail light blade & quad central exhausts
      carbon.addBox(0, 0.36, -2.38, 0.66, 0.32, 0.08, C_DARK);
      for (const s of [-1, 1]) {
        headLights.addBox(s * 0.72, 0.42, -2.30, 0.36, 0.05, 0.10, C_HEAD_LED);
      }
      tailLights.addBox(0, 0.61, 2.38, 1.80, 0.05, 0.04, C_RED_LED);
      for (const ex of [-0.26, -0.10, 0.10, 0.26]) {
        carbon.addCylinderZ(ex, 0.38, 2.24, 2.42, 0.054, 0.060, 12, C_CHROME);
      }
    }

    hoodOnly.addLoft([
      ringSlice(-2.40, 0.72, 0.14, 0.88, 0.24, 0.82, 0.36, 0.56, 0.40),
      ringSlice(-2.02, 0.94, 0.16, 1.03, 0.33, 0.96, 0.52, 0.62, 0.55),
      ringSlice(-0.88, 0.92, 0.16, 0.98, 0.42, 0.95, 0.69, 0.68, 0.70),
    ], W_WHITE, true, true);

    return {
      body: body.upload(), carbon: carbon.upload(), canopy: canopy.upload(),
      headLights: headLights.upload(), tailLights: tailLights.upload(),
      cockpitHood: hoodOnly.upload(),
      wheelCoords: [[-0.95, 0.35, -1.38, true], [0.95, 0.35, -1.38, true], [-0.98, 0.35, 1.38, false], [0.98, 0.35, 1.38, false]],
      wingPos: [0, 0.96, 2.08],
      exhausts: isLambo ? [[-0.18, 0.62, 2.42], [0.18, 0.62, 2.42]] : [[-0.26, 0.38, 2.42], [-0.10, 0.38, 2.42], [0.10, 0.38, 2.42], [0.26, 0.38, 2.42]],
      tailY: isLambo ? 0.64 : 0.61, tailZ: 2.40,
    };
  }

  /* -------------------------------------------------------------------
     TRAFFIC RIVAL CAR, NITRO CAPSULE & JUMP RAMP
  ------------------------------------------------------------------- */
  function buildProps(gl) {
    // Sleek AI Rival Car (tinted dynamically per vehicle)
    const rival = createBuilder(gl);
    rival.addLoft([
      ringSlice(-2.15, 0.80, 0.22, 0.90, 0.42, 0.84, 0.62, 0.72, 0.66),
      ringSlice(-1.20, 0.86, 0.22, 0.95, 0.50, 0.90, 0.74, 0.74, 0.78),
      ringSlice( 0.85, 0.88, 0.22, 0.96, 0.52, 0.90, 0.78, 0.74, 0.82),
      ringSlice( 2.15, 0.82, 0.25, 0.90, 0.50, 0.84, 0.72, 0.68, 0.74),
    ], W_WHITE, true, true);
    const rivalGlass = createBuilder(gl);
    rivalGlass.addLoft([
      ringSlice(-0.88, 0.66, 0.74, 0.64, 0.94, 0.56, 1.12, 0.48, 1.16),
      ringSlice( 0.65, 0.68, 0.78, 0.64, 0.96, 0.56, 1.12, 0.48, 1.16),
      ringSlice( 1.55, 0.60, 0.76, 0.54, 0.84, 0.44, 0.90, 0.34, 0.92),
    ], C_GLASS, true, true);
    const rivalLights = createBuilder(gl);
    rivalLights.addBox(0, 0.60, 2.16, 1.48, 0.08, 0.04, C_RED_LED);

    // Glowing Floating Nitro Capsule
    const capsule = createBuilder(gl);
    capsule.addCylinderY(0, -0.52, 0.52, 0, 0.34, 0.34, 12, [0.15, 0.88, 1.0]);
    capsule.addCylinderY(0, -0.68, -0.52, 0, 0.20, 0.34, 12, [0.95, 0.98, 1.0]);
    capsule.addCylinderY(0,  0.52,  0.68, 0, 0.34, 0.20, 12, [0.95, 0.98, 1.0]);
    capsule.addBox(0, 0, 0, 0.82, 0.14, 0.82, [1.0, 0.65, 0.12]);

    // Sleek Low Launch Ramp (for jumps + landing nitro recharge!)
    const ramp = createBuilder(gl);
    ramp.addLoft([
      [[-1.65, 0.0, 4.2], [1.65, 0.0, 4.2], [1.65, 0.05, 4.2], [-1.65, 0.05, 4.2]],
      [[-1.65, 0.0, -4.2], [1.65, 0.0, -4.2], [1.65, 1.25, -4.2], [-1.65, 1.25, -4.2]],
    ], [0.16, 0.20, 0.28], true, true);
    const rampTrim = createBuilder(gl);
    rampTrim.addBox(-1.58, 0.66, 0, 0.14, 0.10, 8.4, [0.15, 0.86, 1.0]);
    rampTrim.addBox( 1.58, 0.66, 0, 0.14, 0.10, 8.4, [0.15, 0.86, 1.0]);
    rampTrim.addBox(0, 1.26, -4.10, 3.28, 0.08, 0.24, [1.0, 0.66, 0.10]);

    return {
      rival: rival.upload(),
      rivalGlass: rivalGlass.upload(),
      rivalLights: rivalLights.upload(),
      capsule: capsule.upload(),
      ramp: ramp.upload(),
      rampTrim: rampTrim.upload(),
    };
  }

  /* -------------------------------------------------------------------
     ENVIRONMENT (Streetlights, Palms, Barriers, Gantries, Skyline)
  ------------------------------------------------------------------- */
  function buildEnvironment(gl) {
    const pole = createBuilder(gl);
    pole.addCylinderY(0, 0, 8.75, 0, 0.18, 0.10, 8, [0.36, 0.40, 0.46]);
    pole.addBox(1.5, 8.75, 0, 3.1, 0.13, 0.16, [0.38, 0.42, 0.48]);
    pole.addLoft([
      [[0.0, 7.6, -0.06], [0.0, 7.6, 0.06], [0.0, 7.82, 0.06], [0.0, 7.82, -0.06]],
      [[1.3, 8.68, -0.05], [1.3, 8.68, 0.05], [1.3, 8.78, 0.05], [1.3, 8.78, -0.05]],
    ], [0.36, 0.40, 0.46]);
    pole.addBox(2.95, 8.62, 0, 0.95, 0.10, 0.36, [0.18, 0.20, 0.24]);
    pole.addBox(0, 0.45, 0, 0.50, 0.90, 0.50, [0.30, 0.32, 0.36]);

    const lampBulb = createBuilder(gl);
    lampBulb.addBox(2.95, 8.52, 0, 0.80, 0.08, 0.26, [1.0, 0.88, 0.68]);

    const palm = createBuilder(gl);
    const trunkCol = [0.34, 0.25, 0.17];
    palm.addCylinderY(0, 0, 3.0, 0, 0.28, 0.22, 7, trunkCol);
    palm.addCylinderY(0.16, 2.9, 6.0, 0, 0.22, 0.16, 7, trunkCol);
    palm.addCylinderY(0.28, 5.9, 8.4, 0, 0.16, 0.12, 7, trunkCol);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const sx = -sa * 0.26, sz = ca * 0.26;
      const tx = 0.28, ty = 8.4, tz = 0;
      const mx = tx + ca * 1.65, my = ty + 0.72, mz = tz + sa * 1.65;
      const ex = tx + ca * 3.10, ey = ty - 0.55, ez = tz + sa * 3.10;
      const fc = i % 2 === 0 ? [0.14, 0.32, 0.16] : [0.18, 0.38, 0.18];
      palm.pushTri([tx - sx*0.3, ty, tz - sz*0.3], [mx + sx, my, mz + sz], [mx - sx, my, mz - sz], fc, [0, 1, 0]);
      palm.pushTri([mx - sx, my, mz - sz], [mx + sx, my, mz + sz], [ex, ey, ez], fc, [0, 0.8, 0]);
    }

    const barrier = createBuilder(gl);
    barrier.addLoft([
      [[-0.36, 0, -20.1], [0.36, 0, -20.1], [0.22, 0.88, -20.1], [-0.22, 0.88, -20.1]],
      [[-0.36, 0,  20.1], [0.36, 0,  20.1], [0.22, 0.88,  20.1], [-0.22, 0.88,  20.1]],
    ], [0.56, 0.57, 0.60], false, false);

    const gantry = createBuilder(gl);
    gantry.addCylinderY(-10.2, 0, 10.6, 0, 0.35, 0.28, 8, [0.32, 0.36, 0.42]);
    gantry.addCylinderY( 10.2, 0, 10.6, 0, 0.35, 0.28, 8, [0.32, 0.36, 0.42]);
    gantry.addBox(0, 10.2, 0, 21.0, 0.48, 0.55, [0.28, 0.32, 0.38]);
    gantry.addBox(0, 9.15, 0, 12.6, 2.05, 0.32, [0.06, 0.11, 0.16]);

    const tower = createBuilder(gl);
    tower.addBox(0, 18, 0, 14, 36, 14, [0.16, 0.18, 0.24]);
    tower.addBox(0, 38, 0, 9, 8, 9, [0.19, 0.22, 0.28]);

    const mountain = createBuilder(gl);
    mountain.pushTri([-45, 0, 0], [45, 0, 0], [-4, 24, 0], [0.20, 0.18, 0.24], [0, 0.2, 1]);
    mountain.pushTri([-25, 0, -5], [65, 0, -5], [22, 18, -5], [0.16, 0.15, 0.22], [0, 0.2, 1]);

    const bollard = createBuilder(gl);
    bollard.addBox(0, 0.55, 0, 0.16, 1.1, 0.16, [0.85, 0.88, 0.92]);
    const bollardGlow = createBuilder(gl);
    bollardGlow.addBox(0, 0.92, 0.08, 0.14, 0.24, 0.04, [1.0, 0.65, 0.12]);

    const roadVerts = [-460, 0, -1400, 460, 0, -1400, 460, 0, 30, -460, 0, -1400, 460, 0, 30, -460, 0, 30];
    const skyVerts = [-1,-1, 1,-1, 1,1, -1,-1, 1,1, -1,1];
    const quadPos = [-0.5,-0.5,0, 0.5,-0.5,0, 0.5,0.5,0, -0.5,-0.5,0, 0.5,0.5,0, -0.5,0.5,0];
    const quadUv  = [0,1, 1,1, 1,0, 0,1, 1,0, 0,0];
    const flamePos = [-0.5,0,0, 0.5,0,0, 0.5,0,1, -0.5,0,0, 0.5,0,1, -0.5,0,1];
    const flameUv  = [0,0, 1,0, 1,1, 0,0, 1,1, 0,1];

    return {
      pole: pole.upload(), lampBulb: lampBulb.upload(), palm: palm.upload(),
      barrier: barrier.upload(), gantry: gantry.upload(), tower: tower.upload(),
      mountain: mountain.upload(), bollard: bollard.upload(), bollardGlow: bollardGlow.upload(),
      roadBuf: makeStaticPosBuf(gl, roadVerts),
      skyBuf: makeStaticPosBuf(gl, skyVerts),
      quadPosBuf: makeStaticPosBuf(gl, quadPos),
      quadUvBuf: makeStaticPosBuf(gl, quadUv),
      flamePosBuf: makeStaticPosBuf(gl, flamePos),
      flameUvBuf: makeStaticPosBuf(gl, flameUv),
    };
  }

  function buildAll(gl) {
    return {
      cars: {
        g63:       buildCarSUV(gl, 'g63'),
        trackhawk: buildCarSUV(gl, 'trackhawk'),
        gt3rs:     buildCarCoupe(gl, 'gt3rs'),
        gtr:       buildCarCoupe(gl, 'gtr'),
        revuelto:  buildCarHyper(gl, 'revuelto'),
        chiron:    buildCarHyper(gl, 'chiron'),
      },
      shared: {
        ...buildCockpit(gl),
        ...buildRims(gl),
        wings: buildWings(gl),
      },
      props: buildProps(gl),
      env: buildEnvironment(gl),
    };
  }

  return { buildAll };
})();
