import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export interface WoodTextureOptions {
  baseHex: string;
  grainHex: string;
  highlightHex: string;
  seed: number;
  size?: number;
  streaks?: number;
  waveAmp?: number;
  vertical?: boolean;
  anisotropy?: number;
}

/**
 * Generates a realistic seamless procedural wood-grain albedo CanvasTexture (sRGB).
 */
export function createWoodTexture(opts: WoodTextureOptions): THREE.CanvasTexture {
  const size = opts.size ?? 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const rand = mulberry32(opts.seed);
  const base = hexToRgb(opts.baseHex);
  const grain = hexToRgb(opts.grainHex);
  const hi = hexToRgb(opts.highlightHex);

  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Multi-harmonic frequencies for organic cathedrals & growth rings
  const f1 = (opts.streaks ?? 18) * 0.032;
  const f2 = (opts.streaks ?? 18) * 0.095;
  const amp = opts.waveAmp ?? 0.35;
  const phase1 = rand() * Math.PI * 2;
  const phase2 = rand() * Math.PI * 2;
  const phase3 = rand() * Math.PI * 2;
  const knotX = rand() * size;
  const knotY = rand() * size;
  const hasKnot = rand() > 0.55;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = opts.vertical ? y : x;
      const v = opts.vertical ? x : y;

      let warp =
        Math.sin(u * 0.014 + phase1) * 18 * amp +
        Math.sin(u * 0.037 + v * 0.008 + phase2) * 9 * amp +
        Math.cos(u * 0.006 - v * 0.012 + phase3) * 14 * amp;

      if (hasKnot) {
        const dx = x - knotX;
        const dy = (y - knotY) * (opts.vertical ? 0.45 : 1.0);
        const dist = Math.hypot(dx, dy);
        warp += Math.exp(-dist * dist / 6500) * 24;
      }

      const ringCoord = v + warp;
      const ring = 0.5 + 0.5 * Math.sin(ringCoord * f1 * Math.PI);
      const fine = 0.5 + 0.5 * Math.sin(ringCoord * f2 * Math.PI + Math.sin(u * 0.05) * 1.4);
      const fiber = 0.5 + 0.5 * Math.sin(ringCoord * 0.85 + Math.sin(u * 0.12 + phase2) * 0.9);
      const speckle = (rand() - 0.5) * 0.08;

      const t = Math.max(0, Math.min(1, ring * 0.58 + fine * 0.25 + fiber * 0.17 + speckle));

      let r: number;
      let g: number;
      let b: number;
      if (t < 0.52) {
        const k = t / 0.52;
        r = grain[0] + (base[0] - grain[0]) * k;
        g = grain[1] + (base[1] - grain[1]) * k;
        b = grain[2] + (base[2] - grain[2]) * k;
      } else {
        const k = (t - 0.52) / 0.48;
        r = base[0] + (hi[0] - base[0]) * k * 0.72;
        g = base[1] + (hi[1] - base[1]) * k * 0.72;
        b = base[2] + (hi[2] - base[2]) * k * 0.72;
      }

      // Subtle long plank streak darkening
      const pore = Math.pow(Math.sin(ringCoord * 1.4 + u * 0.025 + phase3) * 0.5 + 0.5, 9) * 0.14;
      const idx = (y * size + x) * 4;
      data[idx] = clampByte(r * (1 - pore));
      data[idx + 1] = clampByte(g * (1 - pore));
      data[idx + 2] = clampByte(b * (1 - pore));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (opts.anisotropy) tex.anisotropy = opts.anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a linear bump/grain relief map so light catches fine wood pores at grazing angles.
 */
export function createWoodBumpTexture(
  seed: number,
  size = 256,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const p = rand() * Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = Math.sin(x * 0.03 + p) * 6 + Math.cos(x * 0.08 - y * 0.02) * 3;
      const ridge = 0.5 + 0.5 * Math.sin((y + warp) * 0.65);
      const pores = (rand() - 0.5) * 0.22;
      const val = clampByte((0.48 + (ridge - 0.5) * 0.45 + pores) * 255);
      const idx = (y * size + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a matte charcoal tray surface texture with delicate micro-grain.
 */
export function createTraySurfaceTexture(anisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(9917);

  ctx.fillStyle = '#33312F';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const noise = (rand() - 0.5) * 10;
      const grad = (Math.sin(x * 0.03) * Math.cos(y * 0.03)) * 3;
      const idx = (y * size + x) * 4;
      d[idx] = clampByte(52 + noise + grad);
      d[idx + 1] = clampByte(50 + noise + grad);
      d[idx + 2] = clampByte(48 + noise + grad);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft elliptical contact shadow texture for grounding boards, trays, and pieces.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.5
  );
  g.addColorStop(0, 'rgba(20, 14, 10, 0.72)');
  g.addColorStop(0.45, 'rgba(24, 17, 12, 0.42)');
  g.addColorStop(0.75, 'rgba(30, 22, 16, 0.14)');
  g.addColorStop(1, 'rgba(30, 22, 16, 0)');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the soft blurred beige/sepia studio backdrop with gentle diagonal light streaks
 * matching the warm atmospheric tone of the reference screenshot.
 */
export function createBackdropTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 576;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm sepia/beige base gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#5E4D3B');
  baseGrad.addColorStop(0.28, '#B8A28A');
  baseGrad.addColorStop(0.62, '#A79078');
  baseGrad.addColorStop(1, '#7D6852');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft unfocused ambient patches (warm sunlit room bokeh)
  const patches: Array<{ x: number; y: number; r: number; c: string }> = [
    { x: w * 0.14, y: h * 0.22, r: 240, c: 'rgba(240, 224, 198, 0.46)' },
    { x: w * 0.46, y: h * 0.12, r: 280, c: 'rgba(65, 50, 36, 0.42)' },
    { x: w * 0.85, y: h * 0.24, r: 260, c: 'rgba(232, 214, 186, 0.40)' },
    { x: w * 0.28, y: h * 0.78, r: 300, c: 'rgba(222, 200, 170, 0.42)' },
    { x: w * 0.72, y: h * 0.82, r: 280, c: 'rgba(92, 74, 56, 0.36)' },
    { x: w * 0.52, y: h * 0.48, r: 360, c: 'rgba(245, 232, 208, 0.34)' },
  ];
  for (const p of patches) {
    const rad = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, p.r);
    rad.addColorStop(0, p.c);
    rad.addColorStop(1, 'rgba(180, 160, 136, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  // Gentle diagonal light streaks across the top & bottom flanks
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-0.34);
  const streakDefs = [
    { x: -380, width: 120, alpha: 0.16 },
    { x: -160, width: 180, alpha: 0.11 },
    { x: 110, width: 130, alpha: 0.18 },
    { x: 340, width: 150, alpha: 0.12 },
  ];
  for (const s of streakDefs) {
    const lg = ctx.createLinearGradient(s.x - s.width / 2, 0, s.x + s.width / 2, 0);
    lg.addColorStop(0, 'rgba(255, 244, 224, 0)');
    lg.addColorStop(0.5, `rgba(255, 244, 224, ${s.alpha})`);
    lg.addColorStop(1, 'rgba(255, 244, 224, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(s.x - s.width / 2, -h, s.width, h * 2);
  }
  ctx.restore();

  // Gentle outer vignette
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.24, w / 2, h / 2, w * 0.65);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(42, 31, 22, 0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface BoardMaterialLibrary {
  lightSquareMaps: THREE.CanvasTexture[];
  darkSquareMaps: THREE.CanvasTexture[];
  frameWoodMap: THREE.CanvasTexture;
  frameWoodMapVert: THREE.CanvasTexture;
  whitePieceWoodMap: THREE.CanvasTexture;
  blackPieceWoodMap: THREE.CanvasTexture;
  woodBumpMap: THREE.CanvasTexture;
  trayFloorMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  backdropMap: THREE.CanvasTexture;
  lightSquareMats: THREE.MeshStandardMaterial[];
  darkSquareMats: THREE.MeshStandardMaterial[];
  frameMat: THREE.MeshStandardMaterial;
  frameMatVert: THREE.MeshStandardMaterial;
  trayFloorMat: THREE.MeshStandardMaterial;
  whitePieceMat: THREE.MeshPhysicalMaterial;
  blackPieceMat: THREE.MeshPhysicalMaterial;
  goldMat: THREE.MeshPhysicalMaterial;
  /** Optional futuristic accent materials (undefined on classic wood boards) */
  blueAccentMat?: THREE.MeshPhysicalMaterial;
  blueGlowMat?: THREE.MeshStandardMaterial;
  goldGlowMat?: THREE.MeshStandardMaterial;
  whiteBaseRingMat?: THREE.MeshPhysicalMaterial;
  blackBaseRingMat?: THREE.MeshPhysicalMaterial;
  isFuturistic?: boolean;
  dispose: () => void;
}

export function createBoardMaterialLibrary(anisotropy: number): BoardMaterialLibrary {
  // Multiple subtly shifted wood grain variants so adjacent squares never look cloned
  const lightSquareMaps = [0, 1, 2, 3].map((i) =>
    createWoodTexture({
      baseHex: '#CDB592',
      grainHex: '#B29671',
      highlightHex: '#DFCAA8',
      seed: 101 + i * 37,
      size: 256,
      streaks: 16,
      waveAmp: 0.38,
      anisotropy,
    })
  );

  const darkSquareMaps = [0, 1, 2, 3].map((i) =>
    createWoodTexture({
      baseHex: '#332E2A',
      grainHex: '#201C19',
      highlightHex: '#48413B',
      seed: 503 + i * 41,
      size: 256,
      streaks: 18,
      waveAmp: 0.42,
      anisotropy,
    })
  );

  const frameWoodMap = createWoodTexture({
    baseHex: '#8A6A50',
    grainHex: '#634833',
    highlightHex: '#A78467',
    seed: 907,
    size: 512,
    streaks: 22,
    waveAmp: 0.3,
    anisotropy,
  });

  const frameWoodMapVert = createWoodTexture({
    baseHex: '#8A6A50',
    grainHex: '#634833',
    highlightHex: '#A78467',
    seed: 977,
    size: 512,
    streaks: 22,
    waveAmp: 0.3,
    vertical: true,
    anisotropy,
  });

  const whitePieceWoodMap = createWoodTexture({
    baseHex: '#D8C6A5',
    grainHex: '#B6A07B',
    highlightHex: '#E9DBC0',
    seed: 221,
    size: 512,
    streaks: 20,
    waveAmp: 0.48,
    vertical: true,
    anisotropy,
  });

  const blackPieceWoodMap = createWoodTexture({
    baseHex: '#3E3732',
    grainHex: '#25201C',
    highlightHex: '#594F47',
    seed: 337,
    size: 512,
    streaks: 20,
    waveAmp: 0.48,
    vertical: true,
    anisotropy,
  });

  const woodBumpMap = createWoodBumpTexture(701, 256, anisotropy);
  const trayFloorMap = createTraySurfaceTexture(anisotropy);
  const contactShadowMap = createContactShadowTexture();
  const backdropMap = createBackdropTexture();

  const lightSquareMats = lightSquareMaps.map(
    (map, idx) =>
      new THREE.MeshStandardMaterial({
        map,
        bumpMap: woodBumpMap,
        bumpScale: 0.008,
        roughness: 0.42 + (idx % 2) * 0.04,
        metalness: 0.02,
      })
  );

  const darkSquareMats = darkSquareMaps.map(
    (map, idx) =>
      new THREE.MeshStandardMaterial({
        map,
        bumpMap: woodBumpMap,
        bumpScale: 0.01,
        roughness: 0.44 + (idx % 2) * 0.04,
        metalness: 0.04,
      })
  );

  const frameMat = new THREE.MeshStandardMaterial({
    map: frameWoodMap,
    bumpMap: woodBumpMap,
    bumpScale: 0.012,
    roughness: 0.36,
    metalness: 0.04,
  });

  const frameMatVert = new THREE.MeshStandardMaterial({
    map: frameWoodMapVert,
    bumpMap: woodBumpMap,
    bumpScale: 0.012,
    roughness: 0.36,
    metalness: 0.04,
  });

  const trayFloorMat = new THREE.MeshStandardMaterial({
    map: trayFloorMap,
    roughness: 0.82,
    metalness: 0.02,
  });

  // Soft gloss turned-wood piece materials with clearcoat sheen
  const whitePieceMat = new THREE.MeshPhysicalMaterial({
    map: whitePieceWoodMap,
    bumpMap: woodBumpMap,
    bumpScale: 0.006,
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.48,
    clearcoatRoughness: 0.24,
  });

  const blackPieceMat = new THREE.MeshPhysicalMaterial({
    map: blackPieceWoodMap,
    bumpMap: woodBumpMap,
    bumpScale: 0.007,
    color: 0xffffff,
    roughness: 0.36,
    metalness: 0.05,
    clearcoat: 0.44,
    clearcoatRoughness: 0.28,
  });

  // Brushed gold accents for kings, queens, rooks, bishop finials & knight mane crest
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9a841,
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.35,
    clearcoatRoughness: 0.18,
  });

  return {
    lightSquareMaps,
    darkSquareMaps,
    frameWoodMap,
    frameWoodMapVert,
    whitePieceWoodMap,
    blackPieceWoodMap,
    woodBumpMap,
    trayFloorMap,
    contactShadowMap,
    backdropMap,
    lightSquareMats,
    darkSquareMats,
    frameMat,
    frameMatVert,
    trayFloorMat,
    whitePieceMat,
    blackPieceMat,
    goldMat,
    dispose: () => {
      lightSquareMaps.forEach((t) => t.dispose());
      darkSquareMaps.forEach((t) => t.dispose());
      frameWoodMap.dispose();
      frameWoodMapVert.dispose();
      whitePieceWoodMap.dispose();
      blackPieceWoodMap.dispose();
      woodBumpMap.dispose();
      trayFloorMap.dispose();
      contactShadowMap.dispose();
      backdropMap.dispose();
      lightSquareMats.forEach((m) => m.dispose());
      darkSquareMats.forEach((m) => m.dispose());
      frameMat.dispose();
      frameMatVert.dispose();
      trayFloorMat.dispose();
      whitePieceMat.dispose();
      blackPieceMat.dispose();
      goldMat.dispose();
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  FUTURISTIC 3D ARENA PROCEDURAL TEXTURES & PBR MATERIALS                   */
/* -------------------------------------------------------------------------- */

function createGlossMarbleTexture(
  baseHex: string,
  veinHex: string,
  sheenHex: string,
  seed: number,
  size: number,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);
  const base = hexToRgb(baseHex);
  const vein = hexToRgb(veinHex);
  const sheen = hexToRgb(sheenHex);

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      const swirl =
        Math.sin(nx * 6.5 + Math.cos(ny * 4.8 + p1) * 1.4) +
        0.5 * Math.cos(ny * 8.2 + Math.sin(nx * 5.6 + p2) * 1.2);
      const veinMask = Math.pow(Math.max(0, 1 - Math.abs(swirl) * 0.85), 5.5);
      const grad = 0.5 + 0.5 * Math.sin((nx + ny) * Math.PI + p1 * 0.5);
      const grain = (rand() - 0.5) * 0.025;

      let r = base[0] + (sheen[0] - base[0]) * grad * 0.35;
      let g = base[1] + (sheen[1] - base[1]) * grad * 0.35;
      let b = base[2] + (sheen[2] - base[2]) * grad * 0.35;

      r = r + (vein[0] - r) * veinMask * 0.28 + grain * 255;
      g = g + (vein[1] - g) * veinMask * 0.28 + grain * 255;
      b = b + (vein[2] - b) * veinMask * 0.28 + grain * 255;

      const idx = (y * size + x) * 4;
      d[idx] = clampByte(r);
      d[idx + 1] = clampByte(g);
      d[idx + 2] = clampByte(b);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Crisp subtle edge bevel sheen around each tile
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Clean satin square tile with crisp subtle boundary for instant 64-square readability */
function createCleanSquareTexture(
  baseHex: string,
  edgeHex: string,
  highlightHex: string,
  seed: number,
  size: number,
  anisotropy: number,
  flat = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);

  if (flat) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
  } else {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    const shift = (rand() - 0.5) * 0.08;
    grad.addColorStop(0, baseHex);
    grad.addColorStop(0.5 + shift, highlightHex);
    grad.addColorStop(1, baseHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  // Subtle crisp boundary line so every square edge reads cleanly without heavy texture
  ctx.strokeStyle = edgeHex;
  ctx.lineWidth = flat ? 2 : 3;
  ctx.strokeRect(flat ? 1 : 1.5, flat ? 1 : 1.5, size - (flat ? 2 : 3), size - (flat ? 2 : 3));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createFuturisticTrayTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep glossy midnight-navy gradient base
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#071430');
  g.addColorStop(0.5, '#050E24');
  g.addColorStop(1, '#081838');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Soft electric-blue ambient edge spill inside the tray
  const innerGlow = ctx.createRadialGradient(w / 2, h / 2, w * 0.14, w / 2, h / 2, w * 0.68);
  innerGlow.addColorStop(0, 'rgba(6, 18, 48, 0)');
  innerGlow.addColorStop(0.75, 'rgba(20, 96, 220, 0.14)');
  innerGlow.addColorStop(1, 'rgba(38, 148, 255, 0.34)');
  ctx.fillStyle = innerGlow;
  ctx.fillRect(0, 0, w, h);

  // Subtle etched checkered pedestal beneath the knight watermark (matching reference tray)
  ctx.save();
  ctx.translate(w / 2, h * 0.56);
  const sq = 42;
  for (let row = 0; row < 3; row++) {
    for (let col = -2; col <= 1; col++) {
      if ((row + col + 4) % 2 === 0) {
        const skew = row * 12;
        ctx.fillStyle = `rgba(90, 145, 220, ${0.12 - row * 0.025})`;
        ctx.beginPath();
        ctx.moveTo(col * sq + skew * 0.4, row * (sq * 0.58));
        ctx.lineTo((col + 1) * sq + skew * 0.4, row * (sq * 0.58));
        ctx.lineTo((col + 1) * sq + (skew + 12) * 0.4, (row + 1) * (sq * 0.58));
        ctx.lineTo(col * sq + (skew + 12) * 0.4, (row + 1) * (sq * 0.58));
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Subtle etched knight silhouette emblem
  ctx.save();
  ctx.translate(w / 2, h * 0.45);
  ctx.scale(1.18, 1.18);
  ctx.fillStyle = 'rgba(110, 165, 235, 0.15)';
  ctx.beginPath();
  ctx.moveTo(-58, 92);
  ctx.lineTo(58, 92);
  ctx.lineTo(44, 62);
  ctx.bezierCurveTo(38, 24, 24, -10, 26, -34);
  ctx.lineTo(64, -14);
  ctx.quadraticCurveTo(84, -18, 78, -42);
  ctx.lineTo(42, -74);
  ctx.lineTo(24, -108);
  ctx.lineTo(2, -96);
  ctx.bezierCurveTo(-30, -90, -58, -58, -62, -16);
  ctx.bezierCurveTo(-66, 20, -48, 48, -44, 62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Fine recessed electric-blue pinstripe border
  ctx.strokeStyle = 'rgba(56, 178, 255, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createFuturisticBackdropTexture(): THREE.CanvasTexture {
  const w = 1280;
  const h = 720;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep midnight navy arena sky-to-floor gradient
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#020611');
  base.addColorStop(0.28, '#040C22');
  base.addColorStop(0.55, '#071738');
  base.addColorStop(0.82, '#04102A');
  base.addColorStop(1, '#020816');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Electric blue side arena light pools flanking the board
  for (const fx of [0.12, 0.88]) {
    const rad = ctx.createRadialGradient(w * fx, h * 0.42, 10, w * fx, h * 0.42, w * 0.34);
    rad.addColorStop(0, 'rgba(32, 138, 255, 0.48)');
    rad.addColorStop(0.45, 'rgba(18, 86, 200, 0.20)');
    rad.addColorStop(1, 'rgba(5, 16, 42, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle warm gold center crown/horizon halo behind board center
  const goldHalo = ctx.createRadialGradient(w * 0.5, h * 0.14, 8, w * 0.5, h * 0.14, w * 0.26);
  goldHalo.addColorStop(0, 'rgba(244, 192, 86, 0.22)');
  goldHalo.addColorStop(0.5, 'rgba(200, 142, 52, 0.08)');
  goldHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = goldHalo;
  ctx.fillRect(0, 0, w, h);

  // Sweeping horizontal electric-blue stadium horizon ribbons
  const drawArcRibbon = (yBase: number, curve: number, lineW: number, alpha: number, color: string) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(-40, yBase);
    ctx.quadraticCurveTo(w * 0.5, yBase + curve, w + 40, yBase);
    ctx.stroke();
    ctx.restore();
  };

  drawArcRibbon(h * 0.24, -42, 26, 0.18, '#2898FF');
  drawArcRibbon(h * 0.24, -42, 4, 0.52, '#78CEFF');
  drawArcRibbon(h * 0.30, -34, 12, 0.14, '#1C7EF2');

  // Sweeping foreground electric-blue curved arena rail near bottom
  drawArcRibbon(h * 0.87, 86, 34, 0.22, '#228BFF');
  drawArcRibbon(h * 0.87, 86, 5, 0.72, '#8AD8FF');
  drawArcRibbon(h * 0.90, 92, 16, 0.18, '#196CE0');

  // Subtle gold reflection flare at center bottom beneath front edge of the board
  const floorGold = ctx.createRadialGradient(w * 0.5, h * 0.76, 6, w * 0.5, h * 0.76, w * 0.24);
  floorGold.addColorStop(0, 'rgba(255, 200, 96, 0.28)');
  floorGold.addColorStop(0.5, 'rgba(220, 148, 44, 0.08)');
  floorGold.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = floorGold;
  ctx.fillRect(0, 0, w, h);

  // Subtle outer vignette keeping focus dead-center on the chessboard
  const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.24, w / 2, h / 2, w * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2, 6, 18, 0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBrushedMetalTexture(baseHex: string, streakHex: string, seed: number, anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed);
  const base = hexToRgb(baseHex);
  const streak = hexToRgb(streakHex);

  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const rowTint = (rand() - 0.5) * 0.32;
    for (let x = 0; x < size; x++) {
      const k = Math.max(0, Math.min(1, 0.5 + rowTint + (rand() - 0.5) * 0.14));
      const idx = (y * size + x) * 4;
      d[idx] = clampByte(base[0] + (streak[0] - base[0]) * k);
      d[idx + 1] = clampByte(base[1] + (streak[1] - base[1]) * k);
      d[idx + 2] = clampByte(base[2] + (streak[2] - base[2]) * k);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createFuturisticArenaMaterialLibrary(anisotropy: number): BoardMaterialLibrary {
  // Premium neutral charcoal-black (#1A1A1E / #202024) and clean warm ivory-white (#F1F0EB / #F3F2EE)
  const lightSquareMaps = [0, 1, 2, 3].map((i) =>
    createCleanSquareTexture(
      i % 2 === 0 ? '#F1F0EB' : '#F3F2EE',
      'rgba(26, 26, 30, 0.12)',
      '#F3F2EE',
      1401 + i * 29,
      256,
      anisotropy,
      true
    )
  );
  const darkSquareMaps = [0, 1, 2, 3].map((i) =>
    createCleanSquareTexture(
      i % 2 === 0 ? '#1A1A1E' : '#202024',
      'rgba(241, 240, 235, 0.09)',
      '#202024',
      2401 + i * 31,
      256,
      anisotropy,
      true
    )
  );

  // Deep midnight navy brushed metallic board frame (#0B1428 / #162544)
  const frameWoodMap = createBrushedMetalTexture('#0B1428', '#162544', 3001, anisotropy);
  const frameWoodMapVert = createBrushedMetalTexture('#0B1428', '#162544', 3009, anisotropy);
  // Subtle refined pearl-ivory and deep charcoal-obsidian textures
  const whitePieceWoodMap = createGlossMarbleTexture('#EAE4D2', '#D8D0BB', '#F0ECE0', 3101, 256, anisotropy);
  const blackPieceWoodMap = createGlossMarbleTexture('#15191F', '#1E2736', '#101621', 3201, 256, anisotropy);
  const woodBumpMap = createWoodBumpTexture(3301, 128, anisotropy);
  const trayFloorMap = createFuturisticTrayTexture(anisotropy);
  const contactShadowMap = createContactShadowTexture();
  const backdropMap = createFuturisticBackdropTexture();

  // Satin warm ivory squares: balanced brightness, low env reflection (no glare/overexposure)
  const lightSquareMats = lightSquareMaps.map(
    (map) =>
      new THREE.MeshPhysicalMaterial({
        map,
        roughness: 0.58,
        metalness: 0.02,
        clearcoat: 0.05,
        clearcoatRoughness: 0.52,
        envMapIntensity: 0.26,
      })
  );

  // Satin neutral charcoal-black squares: zero blue tint, controlled reflections
  const darkSquareMats = darkSquareMaps.map(
    (map) =>
      new THREE.MeshPhysicalMaterial({
        map,
        roughness: 0.62,
        metalness: 0.06,
        clearcoat: 0.06,
        clearcoatRoughness: 0.56,
        envMapIntensity: 0.22,
      })
  );

  const frameMat = new THREE.MeshStandardMaterial({
    map: frameWoodMap,
    color: 0xffffff,
    roughness: 0.36,
    metalness: 0.68,
    envMapIntensity: 0.62,
  });

  const frameMatVert = new THREE.MeshStandardMaterial({
    map: frameWoodMapVert,
    color: 0xffffff,
    roughness: 0.36,
    metalness: 0.68,
    envMapIntensity: 0.62,
  });

  const trayFloorMat = new THREE.MeshPhysicalMaterial({
    map: trayFloorMap,
    roughness: 0.34,
    metalness: 0.2,
    clearcoat: 0.35,
    clearcoatRoughness: 0.32,
  });

  // Warm satin ivory-pearl porcelain (distinct edge definition against ivory-white squares)
  const whitePieceMat = new THREE.MeshPhysicalMaterial({
    map: whitePieceWoodMap,
    bumpMap: woodBumpMap,
    bumpScale: 0.0025,
    color: 0xe4dcc9,
    roughness: 0.42,
    metalness: 0.14,
    clearcoat: 0.16,
    clearcoatRoughness: 0.38,
    sheen: 0.26,
    sheenColor: new THREE.Color(0xd4af57),
    sheenRoughness: 0.56,
    envMapIntensity: 0.48,
  });

  // Deep satin charcoal-obsidian pieces with subtle icy-blue edge separation against black squares
  const blackPieceMat = new THREE.MeshPhysicalMaterial({
    map: blackPieceWoodMap,
    color: 0x15191f,
    roughness: 0.44,
    metalness: 0.16,
    clearcoat: 0.14,
    clearcoatRoughness: 0.42,
    sheen: 0.26,
    sheenColor: new THREE.Color(0x8ad6ff),
    sheenRoughness: 0.54,
    envMapIntensity: 0.42,
  });

  // Refined satin metallic gold accents (#D4AF57)
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af57,
    metalness: 0.85,
    roughness: 0.28,
    clearcoat: 0.18,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.72,
  });

  // Controlled metallic icy-blue accents (#80CFFF)
  const blueAccentMat = new THREE.MeshPhysicalMaterial({
    color: 0x80cfff,
    emissive: 0x3b8cc4,
    emissiveIntensity: 0.30,
    metalness: 0.68,
    roughness: 0.28,
    clearcoat: 0.26,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.68,
  });

  // Subtle icy-blue perimeter underglow strip
  const blueGlowMat = new THREE.MeshStandardMaterial({
    color: 0x80cfff,
    emissive: 0x4da9e8,
    emissiveIntensity: 0.64,
    roughness: 0.3,
    metalness: 0.14,
  });

  // Soft muted gold accent trim
  const goldGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd4af57,
    emissive: 0x8f702e,
    emissiveIntensity: 0.34,
    roughness: 0.28,
    metalness: 0.58,
  });

  // Grounding base ring accents (subtly elevated so piece silhouettes pop cleanly on matching square tones)
  const whiteBaseRingMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af57,
    emissive: 0x735216,
    emissiveIntensity: 0.20,
    metalness: 0.86,
    roughness: 0.26,
    envMapIntensity: 0.72,
  });

  const blackBaseRingMat = new THREE.MeshPhysicalMaterial({
    color: 0x80cfff,
    emissive: 0x3b96d4,
    emissiveIntensity: 0.56,
    metalness: 0.52,
    roughness: 0.26,
    envMapIntensity: 0.68,
  });

  return {
    lightSquareMaps,
    darkSquareMaps,
    frameWoodMap,
    frameWoodMapVert,
    whitePieceWoodMap,
    blackPieceWoodMap,
    woodBumpMap,
    trayFloorMap,
    contactShadowMap,
    backdropMap,
    lightSquareMats,
    darkSquareMats,
    frameMat,
    frameMatVert,
    trayFloorMat,
    whitePieceMat,
    blackPieceMat,
    goldMat,
    blueAccentMat,
    blueGlowMat,
    goldGlowMat,
    whiteBaseRingMat,
    blackBaseRingMat,
    isFuturistic: true,
    dispose: () => {
      lightSquareMaps.forEach((t) => t.dispose());
      darkSquareMaps.forEach((t) => t.dispose());
      frameWoodMap.dispose();
      frameWoodMapVert.dispose();
      whitePieceWoodMap.dispose();
      blackPieceWoodMap.dispose();
      woodBumpMap.dispose();
      trayFloorMap.dispose();
      contactShadowMap.dispose();
      backdropMap.dispose();
      lightSquareMats.forEach((m) => m.dispose());
      darkSquareMats.forEach((m) => m.dispose());
      frameMat.dispose();
      frameMatVert.dispose();
      trayFloorMat.dispose();
      whitePieceMat.dispose();
      blackPieceMat.dispose();
      goldMat.dispose();
      blueAccentMat.dispose();
      blueGlowMat.dispose();
      goldGlowMat.dispose();
      whiteBaseRingMat.dispose();
      blackBaseRingMat.dispose();
    },
  };
}
