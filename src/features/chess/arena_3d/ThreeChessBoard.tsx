import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { createBoardMaterialLibrary, createFuturisticArenaMaterialLibrary } from './textures';
import { buildChessPieceGroup, createSharedPieceGeometries } from './pieces';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const BOARD_SURFACE_Y = 0;

/** Generates crisp 1:1 aspect-matched coordinate strips (A-H / 1-8) anchored to the 3D frame lip */
function createCoordStripTexture(
  labels: string[],
  vertical: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  // Exact ~28.5:1 aspect matching the 8.0 x 0.28 plane geometry so glyphs are never flattened or stretched
  const w = vertical ? 72 : 2048;
  const h = vertical ? 2048 : 72;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.font = '600 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(4, 10, 24, 0.72)';
  ctx.shadowBlur = 2;
  ctx.fillStyle = 'rgba(212, 175, 87, 0.88)';

  const count = labels.length;
  for (let i = 0; i < count; i++) {
    const cx = vertical ? w * 0.5 : ((i + 0.5) / count) * w;
    const cy = vertical ? ((i + 0.5) / count) * h : h * 0.5;
    ctx.fillText(labels[i], cx, cy + 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

const _tmpVec = new THREE.Vector3();

function squareToWorld(sq: string): [number, number] {
  const file = FILES.indexOf(sq[0]);
  const rank = parseInt(sq[1], 10) - 1;
  return [file - 3.5, 3.5 - rank];
}

function worldToSquare(x: number, z: number): Square | null {
  const file = Math.floor(x + 4);
  const rank = 7 - Math.floor(z + 4);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

/** Deterministic tray slot placement so captured pieces sit naturally like the reference image */
function getTraySlot(color: 'w' | 'b', idx: number): {
  x: number;
  z: number;
  rotY: number;
  tiltZ: number;
} {
  // Captured Black pieces go on the LEFT tray; captured White pieces go on the RIGHT tray
  const isLeftTray = color === 'b';
  const baseX = isLeftTray ? -5.85 : 5.85;
  const cols = 2;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  // Start near the lower half of the tray (closest to camera) moving back, matching reference screenshot
  const offsetX = isLeftTray
    ? col === 0
      ? -0.52
      : 0.42
    : col === 0
      ? 0.42
      : -0.52;
  const z = 3.15 - row * 0.92 + ((col % 2) * 0.14 - 0.07);
  // Keep pieces slightly angled for natural physical realism
  const rotY = isLeftTray ? 0.35 + (idx % 3) * 0.25 : -0.35 - (idx % 3) * 0.25;
  // Slightly tip over extra pieces far back for charm while keeping front pieces upright/clear
  const tiltZ = idx >= 10 ? (isLeftTray ? -0.35 : 0.35) : 0;
  return { x: baseX + offsetX, z, rotY, tiltZ };
}

interface PieceInstance {
  key: string;
  group: THREE.Group;
  shadowObj: THREE.Object3D | null;
  type: PieceSymbol;
  color: 'w' | 'b';
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  progress: number; // 0..1 move arc animation
  animating: boolean;
  animMode: 'slide' | 'settle' | 'return';
  lift: number;
  targetLift: number;
  isCaptured: boolean;
  targetRotZ: number;
  targetRotY: number;
}

export interface ThreeChessBoardProps {
  fen: string;
  selectedSquare: Square | null;
  legalTargets: Map<string, boolean>; // square -> isCapture
  lastMove: { from: string; to: string } | null;
  checkedKingSquare: Square | null;
  capturedBlack: PieceSymbol[];
  capturedWhite: PieceSymbol[];
  interactive: boolean;
  onSquareTap: (sq: Square) => void;
  /** Optional view controls for Two Player / Online Multiplayer */
  flipped?: boolean;
  cameraYawDeg?: number;
  cameraTiltDeg?: number;
  transparentBackdrop?: boolean;
  reducedMotion?: boolean;
  hintMove?: { from: string; to: string } | null;
  showSideTrays?: boolean;
  /** Allow tapping even when locked (so parent can show turn/color feedback) */
  reportAllTaps?: boolean;
  /** Visual theme — defaults to classic wood so existing 2P/Online boards remain unchanged */
  theme?: 'classic' | 'futuristic';
  /** Tighter viewport framing & lens on mobile for embedded 2P/Online boards */
  compactFraming?: boolean;
  /** Optional color restriction (e.g. online player seat) enabling instant drag-and-drop */
  allowedColor?: 'w' | 'b';
  /** Optional direct move callback for zero-latency drag-and-drop and tap-to-move */
  onDirectMove?: (from: Square, to: Square) => boolean | void;
}

function buildWoodFrame(
  innerW: number,
  innerD: number,
  border: number,
  height: number,
  topLip: number,
  mats: ReturnType<typeof createBoardMaterialLibrary>
): THREE.Group {
  const grp = new THREE.Group();
  const baseY = topLip - height / 2;

  // Front & back rails (horizontal grain)
  const horizGeo = new THREE.BoxGeometry(innerW + border * 2, height, border);
  const frontRail = new THREE.Mesh(horizGeo, mats.frameMat);
  frontRail.position.set(0, baseY, innerD / 2 + border / 2);
  frontRail.castShadow = true;
  frontRail.receiveShadow = true;
  grp.add(frontRail);

  const backRail = new THREE.Mesh(horizGeo, mats.frameMat);
  backRail.position.set(0, baseY, -(innerD / 2 + border / 2));
  backRail.castShadow = true;
  backRail.receiveShadow = true;
  grp.add(backRail);

  // Left & right rails (vertical grain)
  const vertGeo = new THREE.BoxGeometry(border, height, innerD);
  const leftRail = new THREE.Mesh(vertGeo, mats.frameMatVert);
  leftRail.position.set(-(innerW / 2 + border / 2), baseY, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  grp.add(leftRail);

  const rightRail = new THREE.Mesh(vertGeo, mats.frameMatVert);
  rightRail.position.set(innerW / 2 + border / 2, baseY, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  grp.add(rightRail);

  // Subtle chamfered upper trim highlight along all four outer edges
  const bevelH = 0.032;
  const bevelW = 0.055;
  const bevelHGeo = new THREE.BoxGeometry(innerW + border * 2 - 0.04, bevelH, bevelW);
  const bFront = new THREE.Mesh(bevelHGeo, mats.frameMat);
  bFront.position.set(0, topLip + bevelH * 0.35, innerD / 2 + border - bevelW * 0.5);
  grp.add(bFront);
  const bBack = new THREE.Mesh(bevelHGeo, mats.frameMat);
  bBack.position.set(0, topLip + bevelH * 0.35, -(innerD / 2 + border - bevelW * 0.5));
  grp.add(bBack);

  grp.userData.geometries = [horizGeo, vertGeo, bevelHGeo];
  return grp;
}

export const ThreeChessBoard: React.FC<ThreeChessBoardProps> = ({
  fen,
  selectedSquare,
  legalTargets,
  lastMove,
  checkedKingSquare,
  capturedBlack,
  capturedWhite,
  interactive,
  onSquareTap,
  flipped = false,
  cameraYawDeg = 0,
  cameraTiltDeg = 47,
  transparentBackdrop = false,
  reducedMotion = false,
  hintMove = null,
  showSideTrays = true,
  reportAllTaps = false,
  theme = 'classic',
  compactFraming = false,
  allowedColor,
  onDirectMove,
}) => {
  const isFuturistic = theme === 'futuristic';
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onSquareTapRef = useRef(onSquareTap);
  const onDirectMoveRef = useRef(onDirectMove);
  const allowedColorRef = useRef(allowedColor);
  const interactiveRef = useRef(interactive);
  const reportAllTapsRef = useRef(reportAllTaps);
  const reducedMotionRef = useRef(reducedMotion);
  const cameraCfgRef = useRef({
    flipped,
    cameraYawDeg,
    cameraTiltDeg,
    transparentBackdrop,
    showSideTrays,
    compactFraming,
  });

  useEffect(() => {
    onSquareTapRef.current = onSquareTap;
  }, [onSquareTap]);

  useEffect(() => {
    onDirectMoveRef.current = onDirectMove;
  }, [onDirectMove]);

  useEffect(() => {
    allowedColorRef.current = allowedColor;
  }, [allowedColor]);

  useEffect(() => {
    interactiveRef.current = interactive;
  }, [interactive]);

  useEffect(() => {
    reportAllTapsRef.current = reportAllTaps;
  }, [reportAllTaps]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  const applyCameraRef = useRef<(() => void) | null>(null);

  // Ref bridge so React state updates never tear down or reset the WebGL renderer
  const syncStateRef = useRef<
    | ((next: {
        fen: string;
        selectedSquare: Square | null;
        legalTargets: Map<string, boolean>;
        lastMove: { from: string; to: string } | null;
        checkedKingSquare: Square | null;
        capturedBlack: PieceSymbol[];
        capturedWhite: PieceSymbol[];
        hintMove: { from: string; to: string } | null;
      }) => void)
    | null
  >(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const scene = new THREE.Scene();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const camera = new THREE.PerspectiveCamera(isFuturistic ? 33 : 38, width / height, 0.1, 110);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isFuturistic ? 0.90 : 0.94;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // Zero-dependency studio PBR environment reflection for brushed gold & glossy finishes
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mats = isFuturistic
      ? createFuturisticArenaMaterialLibrary(maxAniso)
      : createBoardMaterialLibrary(maxAniso);
    const pieceGeos = createSharedPieceGeometries();

    // Backdrop plane sits seamlessly behind the studio scene (or transparent when embedded in dark UI)
    scene.background = cameraCfgRef.current.transparentBackdrop ? null : mats.backdropMap;

    // 3-point balanced studio lighting rig (neutralized on futuristic mode so charcoal-black squares stay pure neutral black)
    const hemiLight = isFuturistic
      ? new THREE.HemisphereLight(0xf2f0eb, 0x16161a, 0.48)
      : new THREE.HemisphereLight(0xf6ede0, 0x5c442d, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(isFuturistic ? 0xfff8ed : 0xfff1dc, isFuturistic ? 1.42 : 2.05);
    keyLight.position.set(isFuturistic ? 5.2 : 5.5, isFuturistic ? 14.8 : 14.5, isFuturistic ? 6.0 : 6.8);
    keyLight.castShadow = !isSoftwareGl;
    const shadowMapDim = window.innerWidth < 768 ? 1024 : 2048;
    keyLight.shadow.mapSize.width = shadowMapDim;
    keyLight.shadow.mapSize.height = shadowMapDim;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.camera.left = -9.5;
    keyLight.shadow.camera.right = 9.5;
    keyLight.shadow.camera.top = 7.5;
    keyLight.shadow.camera.bottom = -7.5;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    keyLight.shadow.radius = 3.5;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(isFuturistic ? 0xdbe2ec : 0xdbe4ef, isFuturistic ? 0.56 : 0.58);
    fillLight.position.set(-8.5, 7.2, 5.2);
    scene.add(fillLight);

    // Subtle cool grazing rim light defines vertical Black piece silhouettes without flooding horizontal black squares blue
    const rimLight = new THREE.DirectionalLight(isFuturistic ? 0xb8dcf5 : 0xffe1b5, isFuturistic ? 0.86 : 0.75);
    rimLight.position.set(0.0, isFuturistic ? 5.6 : 7.2, -10.5);
    scene.add(rimLight);

    let extraGoldAccentLight: THREE.PointLight | null = null;
    if (isFuturistic) {
      extraGoldAccentLight = new THREE.PointLight(0xd4af57, 0.62, 15, 2);
      extraGoldAccentLight.position.set(0, 2.8, 5.4);
      scene.add(extraGoldAccentLight);
    }

    const trayGroups: THREE.Group[] = [];
    let capturedGroupRef: THREE.Group | null = null;
    let whiteCoordsGroup: THREE.Group | null = null;
    let blackCoordsGroup: THREE.Group | null = null;
    const fitProjVec = new THREE.Vector3();
    let effectiveShowTrays = cameraCfgRef.current.showSideTrays;

    const positionCamera = (w: number, h: number) => {
      const cfg = cameraCfgRef.current;
      const aspect = Math.max(0.45, w / Math.max(1, h));
      camera.aspect = aspect;

      // On portrait/narrow mobile screens, auto-hide wide side trays so the 8x8 board fills full phone width
      effectiveShowTrays = cfg.showSideTrays && aspect >= 1.12;
      const isCompactMobile = Boolean(cfg.compactFraming && !effectiveShowTrays && aspect < 1.05);
      camera.fov = isFuturistic ? (isCompactMobile ? 28.5 : 31.5) : 36.5;
      trayGroups.forEach((g) => {
        g.visible = effectiveShowTrays;
      });
      if (capturedGroupRef) {
        capturedGroupRef.visible = effectiveShowTrays;
      }
      if (whiteCoordsGroup && blackCoordsGroup) {
        whiteCoordsGroup.visible = !cfg.flipped;
        blackCoordsGroup.visible = cfg.flipped;
      }

      // Slightly steeper camera tilt on narrow mobile screens makes the board & back ranks taller and easier to tap
      const baseTilt =
        !effectiveShowTrays && aspect < 1.05 && cfg.cameraTiltDeg <= 50
          ? 54
          : isCompactMobile && cfg.cameraTiltDeg === 61
            ? 64
            : cfg.cameraTiltDeg;
      const clampedTilt = Math.max(26, Math.min(86, baseTilt));
      const tiltRad = THREE.MathUtils.degToRad(clampedTilt);
      const yawRad = THREE.MathUtils.degToRad((cfg.flipped ? 180 : 0) + cfg.cameraYawDeg);

      // Tight world bounding corners of the board (frame rim + front/back King heights without wasted perimeter)
      const halfX = effectiveShowTrays
        ? 7.56
        : isFuturistic
          ? isCompactMobile
            ? 4.40
            : cfg.compactFraming
              ? 4.42
              : 4.44
          : 4.35;
      const halfZ = isFuturistic
        ? isCompactMobile
          ? 4.40
          : cfg.compactFraming
            ? 4.42
            : 4.44
        : 4.35;
      const yBottom = isFuturistic ? -0.46 : -0.35;
      const yBackTop = isFuturistic ? (isCompactMobile ? 1.84 : cfg.compactFraming ? 1.86 : 1.88) : 1.58;
      const bounds: THREE.Vector3[] = [
        new THREE.Vector3(-halfX, yBottom, -halfZ),
        new THREE.Vector3(halfX, yBottom, -halfZ),
        new THREE.Vector3(-halfX, yBottom, halfZ),
        new THREE.Vector3(halfX, yBottom, halfZ),
        new THREE.Vector3(-halfX, 0.1, -halfZ),
        new THREE.Vector3(halfX, 0.1, -halfZ),
        new THREE.Vector3(-halfX, 0.1, halfZ),
        new THREE.Vector3(halfX, 0.1, halfZ),
        new THREE.Vector3(-4.15, yBackTop, -3.65),
        new THREE.Vector3(4.15, yBackTop, -3.65),
        new THREE.Vector3(-4.15, yBackTop, 3.65),
        new THREE.Vector3(4.15, yBackTop, 3.65),
      ];
      if (effectiveShowTrays) {
        bounds.push(
          new THREE.Vector3(-halfX, 0.1, -halfZ),
          new THREE.Vector3(halfX, 0.1, -halfZ),
          new THREE.Vector3(-halfX, 0.1, halfZ),
          new THREE.Vector3(halfX, 0.1, halfZ)
        );
      }

      // Maximized safe viewport fill across desktop, tablet & mobile while keeping all 4 corners unclipped
      const maxNdcX = effectiveShowTrays
        ? 0.965
        : isFuturistic
          ? isCompactMobile
            ? 0.985
            : cfg.compactFraming
              ? 0.974
              : 0.966
          : 0.988;
      const maxNdcY = effectiveShowTrays
        ? 0.95
        : isFuturistic
          ? isCompactMobile
            ? 0.978
            : cfg.compactFraming
              ? 0.966
              : 0.956
          : 0.978;

      const fitsAtDist = (d: number, ly: number) => {
        const horiz = Math.cos(tiltRad) * d;
        const camY = ly + Math.sin(tiltRad) * d;
        camera.position.set(Math.sin(yawRad) * horiz, camY, Math.cos(yawRad) * horiz);
        camera.lookAt(0, ly, 0);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();
        for (let i = 0; i < bounds.length; i++) {
          fitProjVec.copy(bounds[i]).project(camera);
          if (Math.abs(fitProjVec.x) > maxNdcX || Math.abs(fitProjVec.y) > maxNdcY) {
            return false;
          }
        }
        return true;
      };

      const solveDist = (ly: number) => {
        let lo = 5.0;
        let hi = 52.0;
        for (let iter = 0; iter < 18; iter++) {
          const mid = (lo + hi) * 0.5;
          if (fitsAtDist(mid, ly)) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        return hi;
      };

      // Iterative centering around the projected midpoint so bottom-left/right corners never clip
      let lookY = effectiveShowTrays ? -0.04 : 0.0;
      let dist = solveDist(lookY);
      const passes = isFuturistic ? 3 : 1;
      for (let p = 0; p < passes; p++) {
        fitsAtDist(dist, lookY);
        let minY = Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < bounds.length; i++) {
          fitProjVec.copy(bounds[i]).project(camera);
          if (fitProjVec.y < minY) minY = fitProjVec.y;
          if (fitProjVec.y > maxY) maxY = fitProjVec.y;
        }
        const midY = (minY + maxY) * 0.5;
        if (Math.abs(midY) < 0.008) break;
        const halfWorldH = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
        const corr = (midY * halfWorldH) / Math.max(0.45, Math.cos(tiltRad));
        lookY = THREE.MathUtils.clamp(lookY + corr * (isFuturistic ? 0.85 : 0.35), -1.5, 1.5);
        dist = solveDist(lookY);
      }

      // Apply final centered pose with minimal safe breathing margin
      const distMargin = isFuturistic
        ? isCompactMobile
          ? 1.001
          : cfg.compactFraming
            ? 1.003
            : 1.005
        : 1.005;
      fitsAtDist(dist * distMargin, lookY);

      // Rotate key/fill/rim lights gently with the viewer seat so Black's view looks just as rich as White's
      const lightYaw = cfg.flipped ? Math.PI : 0;
      const cosL = Math.cos(lightYaw);
      const sinL = Math.sin(lightYaw);
      const kX = isFuturistic ? 5.2 : 4.5;
      const kY = isFuturistic ? 14.8 : 13.5;
      const kZ = isFuturistic ? 6.0 : 8.5;
      keyLight.position.set(kX * cosL + kZ * sinL, kY, -kX * sinL + kZ * cosL);
      fillLight.position.set(-8.5 * cosL + 5.2 * sinL, 7.2, 8.5 * sinL + 5.2 * cosL);
      rimLight.position.set(-10.5 * sinL, isFuturistic ? 5.6 : 7.2, -10.5 * cosL);
      if (extraGoldAccentLight) {
        extraGoldAccentLight.position.set(5.4 * sinL, 2.8, 5.4 * cosL);
      }
    };
    positionCamera(width, height);

    // Root stage group
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];
    const disposableTextures: THREE.Texture[] = [];

    // Ground contact shadow beneath entire board + trays
    const shadowGeo = new THREE.PlaneGeometry(18.5, 11.4);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: mats.contactShadowMap,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.set(0, -0.44, 0.2);
    stageGroup.add(shadowPlane);
    disposableGeos.push(shadowGeo);
    disposableMats.push(shadowMat);

    // Solid board underside plinth
    const frameBorder = isFuturistic ? 0.38 : 0.32;
    const frameHeight = isFuturistic ? 0.54 : 0.48;
    const frameTopLip = isFuturistic ? 0.075 : 0.065;
    const plinthSize = isFuturistic ? 8.76 : 8.62;
    const plinthH = isFuturistic ? 0.46 : 0.40;
    const boardBaseGeo = new THREE.BoxGeometry(plinthSize, plinthH, plinthSize);
    const boardBase = new THREE.Mesh(boardBaseGeo, mats.frameMat);
    boardBase.position.set(0, isFuturistic ? -0.24 : -0.21, 0);
    boardBase.receiveShadow = true;
    boardBase.castShadow = true;
    stageGroup.add(boardBase);
    disposableGeos.push(boardBaseGeo);

    // 8x8 Chess Squares (a1 = bottom-left is DARK, h1 = bottom-right is LIGHT)
    const sqGeo = new THREE.PlaneGeometry(1, 1);
    sqGeo.rotateX(-Math.PI / 2);
    disposableGeos.push(sqGeo);

    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        // (0 + 0) % 2 === 0 -> dark square (a1 is dark!)
        const isLight = (file + rank) % 2 === 1;
        const variantIdx = (file * 3 + rank * 5) % 4;
        const mat = isLight ? mats.lightSquareMats[variantIdx] : mats.darkSquareMats[variantIdx];
        const sqMesh = new THREE.Mesh(sqGeo, mat);
        sqMesh.position.set(file - 3.5, BOARD_SURFACE_Y, 3.5 - rank);
        sqMesh.receiveShadow = true;
        stageGroup.add(sqMesh);
      }
    }

    // Raised bevelled frame around the 8x8 board
    const boardFrame = buildWoodFrame(8.0, 8.0, frameBorder, frameHeight, frameTopLip, mats);
    stageGroup.add(boardFrame);
    if (Array.isArray(boardFrame.userData.geometries)) {
      disposableGeos.push(...boardFrame.userData.geometries);
    }

    // Refined futuristic metallic gold frame trim, subtle coordinates & restrained icy-blue perimeter glow
    if (isFuturistic && mats.blueGlowMat && mats.goldGlowMat) {
      const addStrip = (
        w: number,
        h: number,
        d: number,
        x: number,
        y: number,
        z: number,
        mat: THREE.Material
      ) => {
        const g = new THREE.BoxGeometry(w, h, d);
        const mesh = new THREE.Mesh(g, mat);
        mesh.position.set(x, y, z);
        stageGroup.add(mesh);
        disposableGeos.push(g);
      };

      const outerEdge = 4.0 + frameBorder;

      // Crisp inner hairline gold border framing all 64 squares cleanly
      const inH = 0.022;
      const inT = 0.028;
      addStrip(8.08, inH, inT, 0, 0.022, 4.018, mats.goldMat);
      addStrip(8.08, inH, inT, 0, 0.022, -4.018, mats.goldMat);
      addStrip(inT, inH, 8.08, -4.018, 0.022, 0, mats.goldMat);
      addStrip(inT, inH, 8.08, 4.018, 0.022, 0, mats.goldMat);

      // Sleek outer metallic gold bevel rim along top frame edge
      const outT = 0.048;
      addStrip(outerEdge * 2 + 0.04, 0.036, outT, 0, frameTopLip + 0.004, outerEdge, mats.goldMat);
      addStrip(outerEdge * 2 + 0.04, 0.036, outT, 0, frameTopLip + 0.004, -outerEdge, mats.goldMat);
      addStrip(outT, 0.036, outerEdge * 2 + 0.04, -outerEdge, frameTopLip + 0.004, 0, mats.goldMat);
      addStrip(outT, 0.036, outerEdge * 2 + 0.04, outerEdge, frameTopLip + 0.004, 0, mats.goldMat);

      // Sleek, thin, symmetrical L-shaped gold corner brackets matching outer rim thickness
      const brkLen = 0.36;
      const brkThick = 0.056;
      const brkH = 0.036;
      const cornerArmXGeo = new THREE.BoxGeometry(brkLen, brkH, brkThick);
      const cornerArmZGeo = new THREE.BoxGeometry(brkThick, brkH, brkLen);
      const brkOffset = brkLen * 0.5 - brkThick * 0.5;
      const brkY = frameTopLip + 0.0055;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const armX = new THREE.Mesh(cornerArmXGeo, mats.goldGlowMat);
          armX.position.set(sx * (outerEdge - brkOffset), brkY, sz * outerEdge);
          stageGroup.add(armX);
          const armZ = new THREE.Mesh(cornerArmZGeo, mats.goldGlowMat);
          armZ.position.set(sx * outerEdge, brkY, sz * (outerEdge - brkOffset));
          stageGroup.add(armZ);
        }
      }
      disposableGeos.push(cornerArmXGeo, cornerArmZGeo);

      // Sleek gold front centerpiece trim bar matching rim thickness
      addStrip(1.0, 0.034, 0.048, 0, frameTopLip + 0.0055, outerEdge, mats.goldGlowMat);

      // Restrained icy-blue ambient underglow perimeter strip
      addStrip(outerEdge * 2 + 0.06, 0.024, 0.048, 0, -0.458, outerEdge, mats.blueGlowMat);
      addStrip(outerEdge * 2 + 0.06, 0.024, 0.048, 0, -0.458, -outerEdge, mats.blueGlowMat);
      addStrip(0.048, 0.024, outerEdge * 2 + 0.06, -outerEdge, -0.458, 0, mats.blueGlowMat);
      addStrip(0.048, 0.024, outerEdge * 2 + 0.06, outerEdge, -0.458, 0, mats.blueGlowMat);

      // Subtle 3D chessboard coordinates (A-H files, 1-8 ranks) with exact 1:1 undistorted aspect ratio
      const fileStripGeo = new THREE.PlaneGeometry(8.0, 0.28);
      fileStripGeo.rotateX(-Math.PI / 2);
      const rankStripGeo = new THREE.PlaneGeometry(0.28, 8.0);
      rankStripGeo.rotateX(-Math.PI / 2);
      disposableGeos.push(fileStripGeo, rankStripGeo);

      const makeCoordMat = (labels: string[], vertical: boolean) => {
        const tex = createCoordStripTexture(labels, vertical, maxAniso);
        disposableTextures.push(tex);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        disposableMats.push(mat);
        return mat;
      };

      const lipOffset = 4.0 + frameBorder * 0.5;
      const lipY = frameTopLip + 0.009;

      whiteCoordsGroup = new THREE.Group();
      const wFiles = new THREE.Mesh(fileStripGeo, makeCoordMat(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], false));
      wFiles.position.set(0, lipY, lipOffset);
      const wRanks = new THREE.Mesh(rankStripGeo, makeCoordMat(['8', '7', '6', '5', '4', '3', '2', '1'], true));
      wRanks.position.set(-lipOffset, lipY, 0);
      whiteCoordsGroup.add(wFiles, wRanks);
      whiteCoordsGroup.visible = !cameraCfgRef.current.flipped;
      stageGroup.add(whiteCoordsGroup);

      blackCoordsGroup = new THREE.Group();
      const bFiles = new THREE.Mesh(fileStripGeo, makeCoordMat(['H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'], false));
      bFiles.position.set(0, lipY, -lipOffset);
      bFiles.rotation.y = Math.PI;
      const bRanks = new THREE.Mesh(rankStripGeo, makeCoordMat(['1', '2', '3', '4', '5', '6', '7', '8'], true));
      bRanks.position.set(lipOffset, lipY, 0);
      bRanks.rotation.y = Math.PI;
      blackCoordsGroup.add(bFiles, bRanks);
      blackCoordsGroup.visible = cameraCfgRef.current.flipped;
      stageGroup.add(blackCoordsGroup);

      // Soft dark reflective arena plinth shadow pad beneath the board
      const arenaFloorGeo = new THREE.PlaneGeometry(16, 14);
      arenaFloorGeo.rotateX(-Math.PI / 2);
      const arenaFloorMat = new THREE.MeshPhysicalMaterial({
        color: 0x050e22,
        roughness: 0.34,
        metalness: 0.42,
        clearcoat: 0.38,
        clearcoatRoughness: 0.28,
        transparent: true,
        opacity: cameraCfgRef.current.transparentBackdrop ? 0.24 : 0.52,
      });
      const arenaFloor = new THREE.Mesh(arenaFloorGeo, arenaFloorMat);
      arenaFloor.position.set(0, -0.49, 0);
      arenaFloor.receiveShadow = true;
      stageGroup.add(arenaFloor);
      disposableGeos.push(arenaFloorGeo);
      disposableMats.push(arenaFloorMat);
    }

    // Left and Right Side Trays (same perspective)
    const trayW = 2.65;
    const trayD = 8.0;
    const trayBorder = 0.22;
    const trayFloorGeo = new THREE.PlaneGeometry(trayW, trayD);
    trayFloorGeo.rotateX(-Math.PI / 2);
    const trayBaseGeo = new THREE.BoxGeometry(trayW + trayBorder * 2, 0.36, trayD + trayBorder * 2);
    disposableGeos.push(trayFloorGeo, trayBaseGeo);

    for (const side of [-1, 1]) {
      const trayGroup = new THREE.Group();
      const trayCenterX = side * (4.32 + 0.14 + trayBorder + trayW / 2);
      trayGroup.position.set(trayCenterX, -0.04, 0);
      trayGroup.visible = effectiveShowTrays;

      const tBase = new THREE.Mesh(trayBaseGeo, mats.frameMat);
      tBase.position.y = -0.19;
      tBase.castShadow = true;
      tBase.receiveShadow = true;
      trayGroup.add(tBase);

      const tFloor = new THREE.Mesh(trayFloorGeo, mats.trayFloorMat);
      tFloor.position.y = 0.005;
      tFloor.receiveShadow = true;
      trayGroup.add(tFloor);

      const tFrame = buildWoodFrame(trayW, trayD, trayBorder, 0.42, 0.055, mats);
      trayGroup.add(tFrame);
      if (Array.isArray(tFrame.userData.geometries)) {
        disposableGeos.push(...tFrame.userData.geometries);
      }

      if (isFuturistic && mats.blueGlowMat) {
        const addTrayStrip = (
          w: number,
          h: number,
          d: number,
          x: number,
          y: number,
          z: number,
          mat: THREE.Material
        ) => {
          const g = new THREE.BoxGeometry(w, h, d);
          const m = new THREE.Mesh(g, mat);
          m.position.set(x, y, z);
          trayGroup.add(m);
          disposableGeos.push(g);
        };

        // Single sleek gold outer rim lining the tray
        const outerW = trayW + trayBorder * 2;
        const outerD = trayD + trayBorder * 2;
        addTrayStrip(outerW + 0.02, 0.03, 0.036, 0, 0.058, outerD / 2, mats.goldMat);
        addTrayStrip(outerW + 0.02, 0.03, 0.036, 0, 0.058, -outerD / 2, mats.goldMat);
        addTrayStrip(0.036, 0.03, outerD + 0.02, -outerW / 2, 0.058, 0, mats.goldMat);
        addTrayStrip(0.036, 0.03, outerD + 0.02, outerW / 2, 0.058, 0, mats.goldMat);

        // Subtle recessed electric-blue inner perimeter strip
        addTrayStrip(trayW + 0.01, 0.022, 0.036, 0, 0.018, trayD / 2 - 0.015, mats.blueGlowMat);
        addTrayStrip(trayW + 0.01, 0.022, 0.036, 0, 0.018, -trayD / 2 + 0.015, mats.blueGlowMat);
        addTrayStrip(0.036, 0.022, trayD + 0.01, -trayW / 2 + 0.015, 0.018, 0, mats.blueGlowMat);
        addTrayStrip(0.036, 0.022, trayD + 0.01, trayW / 2 - 0.015, 0.018, 0, mats.blueGlowMat);
      }

      trayGroups.push(trayGroup);
      stageGroup.add(trayGroup);
    }

    // Highlight overlays group (last move, selected square, legal dots/rings, check)
    const overlayGroup = new THREE.Group();
    stageGroup.add(overlayGroup);

    const lastMoveGeo = new THREE.PlaneGeometry(0.98, 0.98);
    lastMoveGeo.rotateX(-Math.PI / 2);
    const lastMoveMat = new THREE.MeshBasicMaterial({
      color: isFuturistic ? 0xd4af57 : 0xe6a832,
      transparent: true,
      opacity: isFuturistic ? 0.24 : 0.32,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const selFillGeo = new THREE.PlaneGeometry(0.95, 0.95);
    selFillGeo.rotateX(-Math.PI / 2);
    const selFillMat = new THREE.MeshBasicMaterial({
      color: 0xd4af57,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const selRingGeo = new THREE.RingGeometry(isFuturistic ? 0.415 : 0.38, isFuturistic ? 0.462 : 0.465, 32);
    selRingGeo.rotateX(-Math.PI / 2);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: isFuturistic ? 0xe2be63 : 0xf4b644,
      transparent: true,
      opacity: isFuturistic ? 0.92 : 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const legalDotGeo = new THREE.CircleGeometry(isFuturistic ? 0.128 : 0.16, 24);
    legalDotGeo.rotateX(-Math.PI / 2);
    const legalDotMat = new THREE.MeshBasicMaterial({
      color: isFuturistic ? 0x4ca8e8 : 0xe88b2e,
      transparent: true,
      opacity: isFuturistic ? 0.88 : 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const captureRingGeo = new THREE.RingGeometry(isFuturistic ? 0.375 : 0.34, isFuturistic ? 0.445 : 0.45, 32);
    captureRingGeo.rotateX(-Math.PI / 2);
    const captureRingMat = new THREE.MeshBasicMaterial({
      color: isFuturistic ? 0xd4af57 : 0xeb6a2c,
      transparent: true,
      opacity: isFuturistic ? 0.92 : 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const checkFillGeo = new THREE.PlaneGeometry(0.95, 0.95);
    checkFillGeo.rotateX(-Math.PI / 2);
    const checkFillMat = new THREE.MeshBasicMaterial({
      color: 0xd95a5a,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const checkRingGeo = new THREE.RingGeometry(0.355, 0.46, 32);
    checkRingGeo.rotateX(-Math.PI / 2);
    const checkRingMat = new THREE.MeshBasicMaterial({
      color: isFuturistic ? 0xd94848 : 0xd93832,
      transparent: true,
      opacity: isFuturistic ? 0.9 : 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const hintFromRingGeo = new THREE.RingGeometry(0.36, 0.46, 32);
    hintFromRingGeo.rotateX(-Math.PI / 2);
    const hintFromRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const hintToRingGeo = new THREE.RingGeometry(0.33, 0.46, 32);
    hintToRingGeo.rotateX(-Math.PI / 2);
    const hintToRingMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const hintArrowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const hintArrowGeos: THREE.BufferGeometry[] = [];

    // Reused hover highlight & subtle expanding capture impact ring (futuristic mode only)
    const hoverGroup = new THREE.Group();
    hoverGroup.visible = false;
    const hoverFillGeo = new THREE.PlaneGeometry(0.95, 0.95);
    hoverFillGeo.rotateX(-Math.PI / 2);
    const hoverFillMat = new THREE.MeshBasicMaterial({
      color: 0xe5c879,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const hoverRingGeo = new THREE.RingGeometry(0.415, 0.468, 32);
    hoverRingGeo.rotateX(-Math.PI / 2);
    const hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0xe5c879,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    if (isFuturistic) {
      const hFill = new THREE.Mesh(hoverFillGeo, hoverFillMat);
      hFill.position.y = BOARD_SURFACE_Y + 0.008;
      const hRing = new THREE.Mesh(hoverRingGeo, hoverRingMat);
      hRing.position.y = BOARD_SURFACE_Y + 0.011;
      hoverGroup.add(hFill, hRing);
      stageGroup.add(hoverGroup);
    }

    const pulseRingGeo = new THREE.RingGeometry(0.32, 0.43, 32);
    pulseRingGeo.rotateX(-Math.PI / 2);
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0xe5c879,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const pulseRingMesh = new THREE.Mesh(pulseRingGeo, pulseRingMat);
    pulseRingMesh.visible = false;
    if (isFuturistic) {
      stageGroup.add(pulseRingMesh);
    }
    let pulseActive = false;
    let pulseProgress = 1;

    // One-shot selection ring settle pop & check warning ripple (futuristic mode only)
    const selPulseGeo = new THREE.RingGeometry(0.41, 0.455, 32);
    selPulseGeo.rotateX(-Math.PI / 2);
    const selPulseMat = new THREE.MeshBasicMaterial({
      color: 0xd4af57,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const selPulseMesh = new THREE.Mesh(selPulseGeo, selPulseMat);
    selPulseMesh.visible = false;
    if (isFuturistic) {
      stageGroup.add(selPulseMesh);
    }
    let selPulseActive = false;
    let selPulseProgress = 1;
    let prevSelectedSquare: Square | null = null;

    const checkPulseGeo = new THREE.RingGeometry(0.36, 0.445, 32);
    checkPulseGeo.rotateX(-Math.PI / 2);
    const checkPulseMat = new THREE.MeshBasicMaterial({
      color: 0xd95a5a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const checkPulseMesh = new THREE.Mesh(checkPulseGeo, checkPulseMat);
    checkPulseMesh.visible = false;
    if (isFuturistic) {
      stageGroup.add(checkPulseMesh);
    }
    let checkPulseActive = false;
    let checkPulseProgress = 1;
    let prevCheckedSquare: Square | null = null;

    const exitingPieces: Array<{ group: THREE.Group; progress: number }> = [];

    disposableGeos.push(
      lastMoveGeo,
      selFillGeo,
      selRingGeo,
      legalDotGeo,
      captureRingGeo,
      checkFillGeo,
      checkRingGeo,
      hintFromRingGeo,
      hintToRingGeo,
      hoverFillGeo,
      hoverRingGeo,
      pulseRingGeo,
      selPulseGeo,
      checkPulseGeo
    );
    disposableMats.push(
      lastMoveMat,
      selFillMat,
      selRingMat,
      legalDotMat,
      captureRingMat,
      checkFillMat,
      checkRingMat,
      hintFromRingMat,
      hintToRingMat,
      hintArrowMat,
      hoverFillMat,
      hoverRingMat,
      pulseRingMat,
      selPulseMat,
      checkPulseMat
    );

    // Pieces container
    const piecesGroup = new THREE.Group();
    stageGroup.add(piecesGroup);
    const capturedGroup = new THREE.Group();
    capturedGroup.visible = effectiveShowTrays;
    capturedGroupRef = capturedGroup;
    stageGroup.add(capturedGroup);

    const activePieces = new Map<string, PieceInstance>();
    const capturedMeshes: THREE.Group[] = [];

    const disposePieceGroup = (grp: THREE.Group) => {
      grp.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.userData.disposeMat) {
          ((obj as THREE.Mesh).material as THREE.Material).dispose();
        }
      });
    };

    const clearCapturedMeshes = () => {
      for (const g of capturedMeshes) {
        capturedGroup.remove(g);
        disposePieceGroup(g);
      }
      capturedMeshes.length = 0;
    };

    const clearOverlays = () => {
      while (overlayGroup.children.length > 0) {
        overlayGroup.remove(overlayGroup.children[0]);
      }
      while (hintArrowGeos.length > 0) {
        hintArrowGeos.pop()?.dispose();
      }
    };

    // Analytical math planes for ultra-fast, zero-GC square picking & silky 3D drag-and-drop
    const hitMathPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BOARD_SURFACE_Y + 0.02));
    const dragMathPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BOARD_SURFACE_Y + 0.44));
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    const intersectBoardPlane = (e: PointerEvent, plane: THREE.Plane, out: THREE.Vector3): boolean => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      return Boolean(raycaster.ray.intersectPlane(plane, out));
    };

    const pickSquareAtEvent = (e: PointerEvent): Square | null => {
      if (!intersectBoardPlane(e, hitMathPlane, hitPoint)) return null;
      return worldToSquare(hitPoint.x, hitPoint.z);
    };

    let hoveredSquare: Square | null = null;
    let latestFen = fen;
    let latestTurn: 'w' | 'b' = 'w';
    let latestSelectedSquare: Square | null = null;
    let latestLegalTargets: Map<string, boolean> = new Map();
    let cachedChess: Chess | null = null;
    let cachedChessFen = '';

    const getChessForFen = (): Chess | null => {
      if (cachedChess && cachedChessFen === latestFen) return cachedChess;
      try {
        cachedChess = new Chess(latestFen);
        cachedChessFen = latestFen;
        return cachedChess;
      } catch {
        return null;
      }
    };

    const getLegalMovesForSquare = (sq: Square): Set<string> => {
      const c = getChessForFen();
      const set = new Set<string>();
      if (!c || c.isGameOver()) return set;
      try {
        const moves = c.moves({ square: sq, verbose: true });
        for (const m of moves) set.add(m.to);
      } catch {
        // ignore invalid square
      }
      return set;
    };

    let dragState: {
      pointerId: number;
      fromSq: Square;
      piece: PieceInstance;
      originX: number;
      originZ: number;
      startX: number;
      startY: number;
      startedDrag: boolean;
      wasAlreadySelected: boolean;
      legalSet: Set<string>;
      overSq: Square | null;
    } | null = null;
    let pendingDropMeta: {
      from: Square;
      to: Square;
      x: number;
      y: number;
      z: number;
      atMs: number;
    } | null = null;
    let simpleDown: { pointerId: number; x: number; y: number } | null = null;

    const resetPieceShadow = (p: PieceInstance, liftAmount: number) => {
      if (!p.shadowObj) return;
      const s = 1 + liftAmount * 0.42;
      p.shadowObj.scale.set(s, s, 1);
      p.shadowObj.position.y = -liftAmount + 0.004;
    };

    const springPieceBack = (p: PieceInstance, originX: number, originZ: number) => {
      p.fromPos.copy(p.group.position);
      p.toPos.set(originX, BOARD_SURFACE_Y, originZ);
      p.progress = 0;
      p.animating = true;
      p.animMode = 'return';
      p.group.rotation.set(0, 0, 0);
      p.group.scale.set(1, 1, 1);
      requestRender();
    };

    const updateHoverHighlight = (sq: Square | null, forceLegalSet?: Set<string>) => {
      if (!isFuturistic) return;
      if (!sq || !interactiveRef.current) {
        if (hoverGroup.visible) {
          hoverGroup.visible = false;
          requestRender();
        }
        return;
      }
      const [hx, hz] = squareToWorld(sq);
      const isLegal = forceLegalSet ? forceLegalSet.has(sq) : latestLegalTargets.has(sq);
      const piece = activePieces.get(sq);
      const isOwnSelectable = Boolean(
        piece &&
          piece.color === latestTurn &&
          (!allowedColorRef.current || piece.color === allowedColorRef.current)
      );

      hoverGroup.position.set(hx, 0, hz);
      if (isLegal) {
        hoverFillMat.color.setHex(0x80cfff);
        hoverRingMat.color.setHex(0x80cfff);
        hoverFillMat.opacity = 0.22;
        hoverRingMat.opacity = 0.9;
      } else if (isOwnSelectable) {
        hoverFillMat.color.setHex(0xe5c879);
        hoverRingMat.color.setHex(0xe5c879);
        hoverFillMat.opacity = 0.16;
        hoverRingMat.opacity = 0.8;
      } else {
        hoverFillMat.color.setHex(0x4da9e8);
        hoverRingMat.color.setHex(0x80cfff);
        hoverFillMat.opacity = 0.08;
        hoverRingMat.opacity = 0.34;
      }
      hoverGroup.visible = true;
      requestRender();
    };

    const cancelActiveDrag = () => {
      if (!dragState) return;
      const d = dragState;
      dragState = null;
      if (d.startedDrag && activePieces.get(d.fromSq) === d.piece) {
        springPieceBack(d.piece, d.originX, d.originZ);
      }
      updateHoverHighlight(null);
      renderer.domElement.style.cursor = 'default';
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const sq = pickSquareAtEvent(e);
      if (!sq) {
        simpleDown = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }

      if (!interactiveRef.current) {
        simpleDown = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }

      // Chess.com-style instant press-to-move when a legal destination square is clicked/tapped
      if (
        latestSelectedSquare &&
        latestSelectedSquare !== sq &&
        latestLegalTargets.has(sq)
      ) {
        simpleDown = null;
        if (onDirectMoveRef.current) {
          const handled = onDirectMoveRef.current(latestSelectedSquare, sq);
          if (handled === false) onSquareTapRef.current(sq);
        } else {
          onSquareTapRef.current(sq);
        }
        return;
      }

      // Picking up one of the player's own pieces selects immediately and enables smooth 3D drag
      const piece = activePieces.get(sq);
      const canMoveThisPiece = Boolean(
        piece &&
          piece.color === latestTurn &&
          (!allowedColorRef.current || piece.color === allowedColorRef.current)
      );

      if (piece && canMoveThisPiece) {
        const [ox, oz] = squareToWorld(sq);
        const wasSelected = latestSelectedSquare === sq;
        const legalSet = getLegalMovesForSquare(sq);
        dragState = {
          pointerId: e.pointerId,
          fromSq: sq,
          piece,
          originX: ox,
          originZ: oz,
          startX: e.clientX,
          startY: e.clientY,
          startedDrag: false,
          wasAlreadySelected: wasSelected,
          legalSet,
          overSq: sq,
        };
        simpleDown = null;
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture unavailable
        }
        renderer.domElement.style.cursor = 'grabbing';
        if (!wasSelected) {
          onSquareTapRef.current(sq);
        }
        return;
      }

      // Tapping an opponent piece or empty square falls through to tap handler
      simpleDown = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (dragState && e.pointerId === dragState.pointerId) {
        const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
        if (!dragState.startedDrag && dist > 6) {
          dragState.startedDrag = true;
          dragState.piece.animating = false;
          dragState.piece.group.rotation.set(0, 0, 0);
          dragState.piece.group.scale.set(1, 1, 1);
        }
        if (dragState.startedDrag) {
          if (intersectBoardPlane(e, dragMathPlane, hitPoint)) {
            const clampedX = Math.max(-4.35, Math.min(4.35, hitPoint.x));
            const clampedZ = Math.max(-4.35, Math.min(4.35, hitPoint.z));
            const liftY = BOARD_SURFACE_Y + 0.44;
            dragState.piece.group.position.set(clampedX, liftY, clampedZ);
            dragState.piece.lift = 0.44;
            resetPieceShadow(dragState.piece, 0.44);
          }
          const overSq = pickSquareAtEvent(e);
          if (overSq !== dragState.overSq) {
            dragState.overSq = overSq;
            hoveredSquare = overSq;
            updateHoverHighlight(overSq, dragState.legalSet);
          }
          requestRender();
        }
        return;
      }

      if (!interactiveRef.current && !reportAllTapsRef.current) {
        renderer.domElement.style.cursor = 'default';
        if (hoveredSquare !== null) {
          hoveredSquare = null;
          updateHoverHighlight(null);
        }
        return;
      }
      const sq = pickSquareAtEvent(e);
      if (sq !== hoveredSquare) {
        hoveredSquare = sq;
        const p = sq ? activePieces.get(sq) : null;
        const isOwn = Boolean(
          p &&
            p.color === latestTurn &&
            (!allowedColorRef.current || p.color === allowedColorRef.current)
        );
        renderer.domElement.style.cursor =
          sq && interactiveRef.current ? (isOwn ? 'grab' : latestLegalTargets.has(sq) ? 'pointer' : 'default') : 'default';
        updateHoverHighlight(sq);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dragState && e.pointerId === dragState.pointerId) {
        const d = dragState;
        dragState = null;
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        renderer.domElement.style.cursor = 'default';

        if (d.startedDrag) {
          const dropSq = pickSquareAtEvent(e);
          if (dropSq && dropSq !== d.fromSq && d.legalSet.has(dropSq)) {
            pendingDropMeta = {
              from: d.fromSq,
              to: dropSq,
              x: d.piece.group.position.x,
              y: d.piece.group.position.y,
              z: d.piece.group.position.z,
              atMs: performance.now(),
            };
            const prevFenBeforeCall = latestFen;
            let movedHandled = false;
            if (onDirectMoveRef.current) {
              movedHandled = onDirectMoveRef.current(d.fromSq, dropSq) !== false;
            } else {
              onSquareTapRef.current(dropSq);
              movedHandled = true;
            }
            // If move opened pawn promotion or didn't immediately update FEN, settle piece gracefully
            if (!movedHandled) {
              pendingDropMeta = null;
              if (activePieces.get(d.fromSq) === d.piece) {
                springPieceBack(d.piece, d.originX, d.originZ);
              }
            } else if (latestFen === prevFenBeforeCall) {
              // Wait one microtask/frame for React prop sync; if still unchanged (e.g. promo picker), return cleanly
              const pieceRef = d.piece;
              const fromSq = d.fromSq;
              const ox = d.originX;
              const oz = d.originZ;
              window.setTimeout(() => {
                if (
                  !disposed &&
                  latestFen === prevFenBeforeCall &&
                  activePieces.get(fromSq) === pieceRef &&
                  !dragState
                ) {
                  springPieceBack(pieceRef, ox, oz);
                }
              }, 80);
            }
          } else {
            // Invalid drop or dropped back onto origin -> smooth return glide
            if (activePieces.get(d.fromSq) === d.piece) {
              springPieceBack(d.piece, d.originX, d.originZ);
            }
          }
          hoveredSquare = dropSq;
          updateHoverHighlight(null);
          return;
        }

        // Short tap on an already-selected piece toggles deselect
        if (d.wasAlreadySelected) {
          onSquareTapRef.current(d.fromSq);
        }
        return;
      }

      if (!simpleDown || simpleDown.pointerId !== e.pointerId) return;
      const dist = Math.hypot(e.clientX - simpleDown.x, e.clientY - simpleDown.y);
      simpleDown = null;
      if (dist > 22) return;
      if (!interactiveRef.current && !reportAllTapsRef.current) return;
      const sq = pickSquareAtEvent(e);
      if (sq) onSquareTapRef.current(sq);
    };

    const handlePointerCancel = (e: PointerEvent) => {
      if (dragState && e.pointerId === dragState.pointerId) {
        cancelActiveDrag();
      }
      if (simpleDown && simpleDown.pointerId === e.pointerId) {
        simpleDown = null;
      }
    };

    const handlePointerLeave = () => {
      if (dragState) return; // captured pointer continues cleanly
      renderer.domElement.style.cursor = 'default';
      if (hoveredSquare !== null || hoverGroup.visible) {
        hoveredSquare = null;
        updateHoverHighlight(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointercancel', handlePointerCancel);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    const handleContextRestored = () => {
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Render-on-demand + paced animation loop (follows software-WebGL guidelines strictly)
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let hasMotion = false;
    let lastTime = performance.now();
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const scheduleFrame = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      if (!hasMotion) {
        lastTime = performance.now();
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const elapsedSec = (now - lastTime) / 1000;
        const rawDt = !hasMotion ? 1 / 60 : Math.max(0.001, Math.min(0.05, elapsedSec));
        const dt = rawDt;
        lastTime = now;

        let stillMoving = false;
        activePieces.forEach((p) => {
          // Never fight live pointer dragging on the active piece
          if (dragState && dragState.startedDrag && dragState.piece === p) {
            return;
          }

          if (p.animating) {
            if (reducedMotionRef.current) {
              p.progress = 1;
              p.group.position.copy(p.toPos);
              p.group.rotation.set(0, 0, 0);
              p.group.scale.set(1, 1, 1);
              p.animating = false;
              p.lift = p.targetLift;
            } else {
              // Chess.com-snappy ease-out cubic: instant response on frame 1, crisp settle
              const speed =
                p.animMode === 'settle'
                  ? 17.5
                  : p.animMode === 'return'
                    ? 13.5
                    : p.type === 'n'
                      ? 9.5
                      : 11.5;
              p.progress = Math.min(1, p.progress + rawDt * speed);
              const t = p.progress;
              const e = 1 - Math.pow(1 - t, 3);
              _tmpVec.lerpVectors(p.fromPos, p.toPos, e);

              if (p.animMode === 'slide') {
                const arcHeight = p.type === 'n' ? 0.42 : isFuturistic ? 0.08 : 0.14;
                _tmpVec.y += Math.sin(t * Math.PI) * arcHeight;
              }
              p.group.position.copy(_tmpVec);

              if (p.shadowObj) {
                const currentLift = Math.max(0, _tmpVec.y - BOARD_SURFACE_Y);
                const s = 1 + currentLift * 0.42;
                p.shadowObj.scale.set(s, s, 1);
                p.shadowObj.position.y = -currentLift + 0.004;
              }

              if (p.progress >= 1) {
                p.group.position.copy(p.toPos);
                p.group.rotation.set(0, 0, 0);
                p.group.scale.set(1, 1, 1);
                p.animating = false;
                p.lift = p.targetLift;
              } else {
                stillMoving = true;
              }
            }
          }

          if (!p.animating) {
            // Snappy tactile lift when selected
            const nextLift = reducedMotionRef.current
              ? p.targetLift
              : THREE.MathUtils.damp(p.lift, p.targetLift, 38, dt);
            if (Math.abs(nextLift - p.targetLift) > 0.002) {
              p.lift = nextLift;
              stillMoving = true;
            } else {
              p.lift = p.targetLift;
            }
            p.group.position.y = BOARD_SURFACE_Y + p.lift;
            resetPieceShadow(p, p.lift);
          }
        });

        // Fast smooth shrink-and-sink exit for captured pieces (futuristic mode only)
        if (isFuturistic && exitingPieces.length > 0) {
          for (let i = exitingPieces.length - 1; i >= 0; i--) {
            const ex = exitingPieces[i];
            if (reducedMotionRef.current) {
              ex.progress = 1;
            } else {
              ex.progress = Math.min(1, ex.progress + rawDt * 14.5);
              const e = ex.progress * ex.progress;
              const s = Math.max(0.01, 1 - e);
              ex.group.scale.setScalar(s);
              ex.group.position.y = BOARD_SURFACE_Y - e * 0.12;
            }
            if (ex.progress >= 1) {
              piecesGroup.remove(ex.group);
              disposePieceGroup(ex.group);
              exitingPieces.splice(i, 1);
            } else {
              stillMoving = true;
            }
          }
        }

        // Smooth ease-out expanding capture impact ring pulse (futuristic mode only)
        if (isFuturistic && pulseActive) {
          if (reducedMotionRef.current) {
            pulseActive = false;
            pulseRingMesh.visible = false;
          } else {
            pulseProgress = Math.min(1, pulseProgress + rawDt * 6.2);
            const eased = 1 - Math.pow(1 - pulseProgress, 3);
            const scale = 0.58 + eased * 1.05;
            pulseRingMesh.scale.set(scale, scale, 1);
            pulseRingMat.opacity = Math.pow(1 - pulseProgress, 2) * 0.82;
            if (pulseProgress >= 1) {
              pulseActive = false;
              pulseRingMesh.visible = false;
            } else {
              stillMoving = true;
            }
          }
        }

        // One-shot golden selection ring expand-to-rest pulse (futuristic mode only)
        if (isFuturistic && selPulseActive) {
          if (reducedMotionRef.current) {
            selPulseActive = false;
            selPulseMesh.visible = false;
          } else {
            selPulseProgress = Math.min(1, selPulseProgress + rawDt * 7.5);
            const eased = 1 - Math.pow(1 - selPulseProgress, 3);
            const scale = 0.88 + eased * 0.36;
            selPulseMesh.scale.set(scale, scale, 1);
            selPulseMat.opacity = (1 - selPulseProgress) * 0.68;
            if (selPulseProgress >= 1) {
              selPulseActive = false;
              selPulseMesh.visible = false;
            } else {
              stillMoving = true;
            }
          }
        }

        // One-shot crimson check warning ripple (futuristic mode only)
        if (isFuturistic && checkPulseActive) {
          if (reducedMotionRef.current) {
            checkPulseActive = false;
            checkPulseMesh.visible = false;
          } else {
            checkPulseProgress = Math.min(1, checkPulseProgress + rawDt * 4.8);
            const eased = 1 - Math.pow(1 - checkPulseProgress, 3);
            const scale = 0.72 + eased * 1.15;
            checkPulseMesh.scale.set(scale, scale, 1);
            checkPulseMat.opacity = Math.pow(1 - checkPulseProgress, 1.8) * 0.85;
            if (checkPulseProgress >= 1) {
              checkPulseActive = false;
              checkPulseMesh.visible = false;
            } else {
              stillMoving = true;
            }
          }
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          hasMotion = stillMoving;
          if (disposed) return;
          if (renderDirty || hasMotion) {
            scheduleFrame();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const requestRender = () => {
      scheduleFrame();
    };

    // Sync scene pieces, highlights, and captured trays cleanly against current chess state
    let prevFenBoard = '';
    let prevTotalCaptured = 0;
    const applyState = (next: {
      fen: string;
      selectedSquare: Square | null;
      legalTargets: Map<string, boolean>;
      lastMove: { from: string; to: string } | null;
      checkedKingSquare: Square | null;
      capturedBlack: PieceSymbol[];
      capturedWhite: PieceSymbol[];
      hintMove: { from: string; to: string } | null;
    }) => {
      const fenParts = next.fen.split(' ');
      const fenBoard = fenParts[0];
      latestFen = next.fen;
      latestTurn = fenParts[1] === 'b' ? 'b' : 'w';
      latestSelectedSquare = next.selectedSquare;
      latestLegalTargets = next.legalTargets;
      const boardChanged = fenBoard !== prevFenBoard;
      const hadPrevBoard = prevFenBoard !== '';
      const totalCaptured = next.capturedBlack.length + next.capturedWhite.length;
      const isCaptureTransition = totalCaptured > prevTotalCaptured;

      if (boardChanged) {
        // Safely cancel any active drag if the board updated externally (e.g. opponent moved online / undo)
        if (dragState) {
          dragState = null;
          renderer.domElement.style.cursor = 'default';
        }
        const chess = new Chess(next.fen);
        cachedChess = chess;
        cachedChessFen = next.fen;
        const grid = chess.board();
        const prevMap = new Map(activePieces);
        activePieces.clear();

        const usedPrevKeys = new Set<string>();

        // 1. Keep pieces standing still on their exact square
        for (let r = 0; r < 8; r++) {
          for (let f = 0; f < 8; f++) {
            const piece = grid[r][f];
            if (!piece) continue;
            const sq = `${FILES[f]}${8 - r}`;
            const existing = prevMap.get(sq);
            if (existing && existing.type === piece.type && existing.color === piece.color) {
              usedPrevKeys.add(sq);
              activePieces.set(sq, existing);
            }
          }
        }

        // 2. Match remaining pieces (slide from previous square, including castling/lastMove)
        const unmatchedPrev: PieceInstance[] = [];
        prevMap.forEach((inst, sq) => {
          if (!usedPrevKeys.has(sq)) unmatchedPrev.push(inst);
        });

        for (let r = 0; r < 8; r++) {
          for (let f = 0; f < 8; f++) {
            const piece = grid[r][f];
            if (!piece) continue;
            const sq = `${FILES[f]}${8 - r}`;
            if (activePieces.has(sq)) continue;

            const [tx, tz] = squareToWorld(sq);
            const targetVec = new THREE.Vector3(tx, BOARD_SURFACE_Y, tz);

            // Prefer matching from lastMove.from if applicable
            let matchIdx = -1;
            if (next.lastMove && next.lastMove.to === sq) {
              matchIdx = unmatchedPrev.findIndex(
                (p) =>
                  p.key === next.lastMove!.from &&
                  p.type === piece.type &&
                  p.color === piece.color
              );
            }
            if (matchIdx === -1) {
              matchIdx = unmatchedPrev.findIndex(
                (p) => p.type === piece.type && p.color === piece.color
              );
            }

            if (matchIdx !== -1) {
              const moved = unmatchedPrev.splice(matchIdx, 1)[0];
              const isDroppedHere =
                pendingDropMeta &&
                pendingDropMeta.to === sq &&
                moved.key === pendingDropMeta.from &&
                performance.now() - pendingDropMeta.atMs < 900;
              if (isDroppedHere && pendingDropMeta) {
                moved.fromPos.set(pendingDropMeta.x, pendingDropMeta.y, pendingDropMeta.z);
                moved.animMode = 'settle';
                pendingDropMeta = null;
              } else {
                moved.fromPos.copy(moved.group.position);
                moved.fromPos.y = BOARD_SURFACE_Y;
                moved.animMode = 'slide';
              }
              moved.toPos.copy(targetVec);
              moved.progress = 0;
              moved.animating = true;
              moved.key = sq;
              moved.group.rotation.set(0, 0, 0);
              moved.group.scale.set(1, 1, 1);
              activePieces.set(sq, moved);
            } else {
              // Newly promoted or initial spawn piece
              const grp = buildChessPieceGroup(piece.type, piece.color, pieceGeos, mats);
              grp.position.copy(targetVec);
              piecesGroup.add(grp);
              activePieces.set(sq, {
                key: sq,
                group: grp,
                shadowObj: grp.getObjectByName('contact-shadow') ?? null,
                type: piece.type,
                color: piece.color,
                fromPos: targetVec.clone(),
                toPos: targetVec.clone(),
                progress: 1,
                animating: false,
                animMode: 'slide',
                lift: 0,
                targetLift: 0,
                isCaptured: false,
                targetRotZ: 0,
                targetRotY: 0,
              });
            }
          }
        }
        if (pendingDropMeta && performance.now() - pendingDropMeta.atMs > 900) {
          pendingDropMeta = null;
        }

        // Trigger restrained expanding impact ring strictly when a capture occurs
        if (isFuturistic && hadPrevBoard && isCaptureTransition && next.lastMove) {
          const [px, pz] = squareToWorld(next.lastMove.to);
          pulseRingMesh.position.set(px, BOARD_SURFACE_Y + 0.017, pz);
          pulseRingMesh.scale.set(0.55, 0.55, 1);
          pulseRingMat.opacity = 0.78;
          pulseRingMesh.visible = true;
          pulseProgress = 0;
          pulseActive = true;
        }
        prevTotalCaptured = totalCaptured;

        // Remove replaced/captured board meshes (smooth shrink exit on captures in futuristic mode)
        for (const leftover of unmatchedPrev) {
          if (isFuturistic && hadPrevBoard && isCaptureTransition && !reducedMotionRef.current) {
            exitingPieces.push({ group: leftover.group, progress: 0 });
          } else {
            piecesGroup.remove(leftover.group);
            disposePieceGroup(leftover.group);
          }
        }

        // Rebuild captured pieces neatly in Left (Black) & Right (White) wooden trays when trays are configured
        clearCapturedMeshes();
        if (cameraCfgRef.current.showSideTrays) {
          const placeTray = (list: PieceSymbol[], color: 'w' | 'b') => {
            list.forEach((pType, idx) => {
              const slot = getTraySlot(color, idx);
              const grp = buildChessPieceGroup(pType, color, pieceGeos, mats);
              grp.scale.setScalar(0.84);
              grp.position.set(slot.x, -0.025 + (slot.tiltZ !== 0 ? 0.14 : 0), slot.z);
              grp.rotation.set(0, slot.rotY, slot.tiltZ);
              capturedGroup.add(grp);
              capturedMeshes.push(grp);
            });
          };
          placeTray(next.capturedBlack, 'b');
          placeTray(next.capturedWhite, 'w');
          capturedGroup.visible = effectiveShowTrays;
        }

        prevFenBoard = fenBoard;
      }

      // Update lift for currently selected piece & trigger one-shot selection/check ripples
      activePieces.forEach((p, sq) => {
        p.targetLift = next.selectedSquare === sq ? (isFuturistic ? 0.30 : 0.34) : 0;
      });
      if (isFuturistic) {
        if (next.selectedSquare && next.selectedSquare !== prevSelectedSquare && !reducedMotionRef.current) {
          const [sx, sz] = squareToWorld(next.selectedSquare);
          selPulseMesh.position.set(sx, BOARD_SURFACE_Y + 0.015, sz);
          selPulseMesh.scale.set(0.88, 0.88, 1);
          selPulseMat.opacity = 0.68;
          selPulseMesh.visible = true;
          selPulseProgress = 0;
          selPulseActive = true;
        }
        prevSelectedSquare = next.selectedSquare;

        if (next.checkedKingSquare && next.checkedKingSquare !== prevCheckedSquare && !reducedMotionRef.current) {
          const [cx, cz] = squareToWorld(next.checkedKingSquare);
          checkPulseMesh.position.set(cx, BOARD_SURFACE_Y + 0.017, cz);
          checkPulseMesh.scale.set(0.72, 0.72, 1);
          checkPulseMat.opacity = 0.85;
          checkPulseMesh.visible = true;
          checkPulseProgress = 0;
          checkPulseActive = true;
        }
        prevCheckedSquare = next.checkedKingSquare;
      }

      // Rebuild square highlights
      clearOverlays();
      if (next.lastMove) {
        for (const s of [next.lastMove.from, next.lastMove.to]) {
          const [x, z] = squareToWorld(s);
          const m = new THREE.Mesh(lastMoveGeo, lastMoveMat);
          m.position.set(x, BOARD_SURFACE_Y + 0.005, z);
          overlayGroup.add(m);
        }
      }
      if (next.selectedSquare) {
        const [x, z] = squareToWorld(next.selectedSquare);
        if (isFuturistic) {
          const fill = new THREE.Mesh(selFillGeo, selFillMat);
          fill.position.set(x, BOARD_SURFACE_Y + 0.008, z);
          overlayGroup.add(fill);
        }
        const m = new THREE.Mesh(selRingGeo, selRingMat);
        m.position.set(x, BOARD_SURFACE_Y + 0.012, z);
        overlayGroup.add(m);
      }
      if (next.checkedKingSquare) {
        const [x, z] = squareToWorld(next.checkedKingSquare);
        if (isFuturistic) {
          const cFill = new THREE.Mesh(checkFillGeo, checkFillMat);
          cFill.position.set(x, BOARD_SURFACE_Y + 0.009, z);
          overlayGroup.add(cFill);
        }
        const m = new THREE.Mesh(checkRingGeo, checkRingMat);
        m.position.set(x, BOARD_SURFACE_Y + 0.014, z);
        overlayGroup.add(m);
      }
      next.legalTargets.forEach((isCap, sq) => {
        const [x, z] = squareToWorld(sq);
        const m = new THREE.Mesh(isCap ? captureRingGeo : legalDotGeo, isCap ? captureRingMat : legalDotMat);
        m.position.set(x, BOARD_SURFACE_Y + 0.016, z);
        overlayGroup.add(m);
      });
      if (hoveredSquare && isFuturistic) {
        updateHoverHighlight(hoveredSquare);
      }

      // Hint rings & directional arrow when Stockfish hint is shown
      if (next.hintMove && next.hintMove.from !== next.hintMove.to) {
        const [fx, fz] = squareToWorld(next.hintMove.from);
        const [tx, tz] = squareToWorld(next.hintMove.to);
        const fRing = new THREE.Mesh(hintFromRingGeo, hintFromRingMat);
        fRing.position.set(fx, BOARD_SURFACE_Y + 0.018, fz);
        overlayGroup.add(fRing);
        const tRing = new THREE.Mesh(hintToRingGeo, hintToRingMat);
        tRing.position.set(tx, BOARD_SURFACE_Y + 0.018, tz);
        overlayGroup.add(tRing);

        const dx = tx - fx;
        const dz = tz - fz;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25) {
          const headLen = Math.min(0.42, dist * 0.42);
          const shaftLen = Math.max(0.08, dist - headLen - 0.18);
          const ux = dx / dist;
          const uz = dz / dist;
          const angle = Math.atan2(dx, dz);
          const shaftGeo = new THREE.PlaneGeometry(0.14, shaftLen);
          shaftGeo.rotateX(-Math.PI / 2);
          shaftGeo.rotateY(angle);
          const shaft = new THREE.Mesh(shaftGeo, hintArrowMat);
          shaft.position.set(
            fx + ux * (0.18 + shaftLen / 2),
            BOARD_SURFACE_Y + 0.022,
            fz + uz * (0.18 + shaftLen / 2)
          );
          overlayGroup.add(shaft);

          const headGeo = new THREE.BufferGeometry();
          const hTip = headLen * 0.65;
          const hBack = -headLen * 0.35;
          const verts = new Float32Array([
            0, 0, hTip,
            0.24, 0, hBack,
            -0.24, 0, hBack,
          ]);
          headGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
          headGeo.computeVertexNormals();
          headGeo.rotateY(angle);
          const head = new THREE.Mesh(headGeo, hintArrowMat);
          head.position.set(
            tx - ux * (headLen * 0.45),
            BOARD_SURFACE_Y + 0.023,
            tz - uz * (headLen * 0.45)
          );
          overlayGroup.add(head);
          hintArrowGeos.push(shaftGeo, headGeo);
        }
      }

      requestRender();
    };

    applyCameraRef.current = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      scene.background = cameraCfgRef.current.transparentBackdrop ? null : mats.backdropMap;
      trayGroups.forEach((g) => {
        g.visible = cameraCfgRef.current.showSideTrays;
      });
      positionCamera(w, h);
      requestRender();
    };

    syncStateRef.current = applyState;
    applyState({
      fen,
      selectedSquare,
      legalTargets,
      lastMove,
      checkedKingSquare,
      capturedBlack,
      capturedWhite,
      hintMove,
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      positionCamera(w, h);
      renderer.setSize(w, h);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      requestRender();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    return () => {
      disposed = true;
      syncStateRef.current = null;
      applyCameraRef.current = null;
      resizeObs.disconnect();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointercancel', handlePointerCancel);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      activePieces.forEach((p) => disposePieceGroup(p.group));
      for (const ex of exitingPieces) {
        piecesGroup.remove(ex.group);
        disposePieceGroup(ex.group);
      }
      exitingPieces.length = 0;
      clearCapturedMeshes();
      clearOverlays();
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTextures.forEach((t) => t.dispose());
      pieceGeos.dispose();
      mats.dispose();
      envTex.dispose();
      if (extraGoldAccentLight) scene.remove(extraGoldAccentLight);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isFuturistic]);

  // Push camera/view setting updates without tearing down WebGL
  useEffect(() => {
    cameraCfgRef.current = {
      flipped,
      cameraYawDeg,
      cameraTiltDeg,
      transparentBackdrop,
      showSideTrays,
      compactFraming,
    };
    applyCameraRef.current?.();
  }, [flipped, cameraYawDeg, cameraTiltDeg, transparentBackdrop, showSideTrays, compactFraming]);

  // Push React prop updates smoothly into the running Three.js scene without rebuilding WebGL
  useEffect(() => {
    syncStateRef.current?.({
      fen,
      selectedSquare,
      legalTargets,
      lastMove,
      checkedKingSquare,
      capturedBlack,
      capturedWhite,
      hintMove,
    });
  }, [fen, selectedSquare, legalTargets, lastMove, checkedKingSquare, capturedBlack, capturedWhite, hintMove]);

  return <div ref={mountRef} className="w-full h-full touch-none select-none" />;
};
