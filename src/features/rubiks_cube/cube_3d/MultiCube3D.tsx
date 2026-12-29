import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  type FaceKey,
  type StickerColor,
} from '@/src/services/cube_engine/cubeState';
import {
  type AnyCubeMove,
  type CubeFinishId,
  type CubieNState,
  type Mat3,
  applyAnyCubeMove,
  getFinishStickerHex,
  getMirrorLayerDims,
  parseAnyCubeMove,
} from '@/src/services/cube_engine/multiPuzzle';

export interface MultiCube3DHandle {
  enqueueMove: (move: AnyCubeMove) => void;
  enqueueSequence: (moves: AnyCubeMove[]) => void;
  resetAndEnqueue: (state: CubieNState[], moves: AnyCubeMove[]) => void;
  resetCamera: () => void;
}

interface MultiCube3DProps {
  size: number;
  cubeState: CubieNState[];
  finish: CubeFinishId;
  mirrorStyle?: 'silver' | 'gold';
  animDurationMs?: number;
  hintMove?: AnyCubeMove | null;
  onMoveCommitted?: (move: AnyCubeMove) => void;
  onQueueIdle?: () => void;
}

const TOTAL_CUBE_SPAN = 2.86;
const _axisVec = new THREE.Vector3();
const _rotQuat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _homeVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeCanvasTexture(
  kind: 'carbon' | 'wood' | 'brushed'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (kind === 'carbon') {
      ctx.fillStyle = '#d4d4d8';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 16) {
        for (let x = 0; x < 256; x += 16) {
          const alt = ((x + y) / 16) % 2 === 0;
          ctx.fillStyle = alt ? 'rgba(20,20,24,0.38)' : 'rgba(255,255,255,0.12)';
          ctx.fillRect(x, y, 8, 16);
          ctx.fillStyle = alt ? 'rgba(255,255,255,0.08)' : 'rgba(15,15,20,0.42)';
          ctx.fillRect(x + 8, y, 8, 16);
        }
      }
    } else if (kind === 'wood') {
      ctx.fillStyle = '#f3e5cc';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 2) {
        const wave = Math.sin(y * 0.14) * 14;
        const alpha = 0.08 + 0.09 * Math.abs(Math.sin((y + wave) * 0.09));
        ctx.fillStyle = `rgba(92,52,22,${alpha.toFixed(3)})`;
        ctx.fillRect(0, y, 256, 2);
      }
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = 'rgba(70,38,14,0.06)';
        ctx.fillRect(0, (i * 19) % 256, 256, 1);
      }
    } else {
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y++) {
        const v = 215 + Math.floor(Math.sin(y * 0.85) * 18 + (Math.random() - 0.5) * 14);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, 256, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mat3ToMatrix4(m: Mat3): THREE.Matrix4 {
  return _mat4.set(
    m[0], m[1], m[2], 0,
    m[3], m[4], m[5], 0,
    m[6], m[7], m[8], 0,
    0, 0, 0, 1
  );
}

function coordToIndex(val: number): number {
  if (val < 0) return 0;
  if (val > 0) return 2;
  return 1;
}

function snapToCardinal(v: THREE.Vector3): THREE.Vector3 {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return new THREE.Vector3(Math.sign(v.x) || 1, 0, 0);
  if (ay >= ax && ay >= az) return new THREE.Vector3(0, Math.sign(v.y) || 1, 0);
  return new THREE.Vector3(0, 0, Math.sign(v.z) || 1);
}

function resolveDragMove(
  axis: 'x' | 'y' | 'z',
  layer: number,
  quarterTurns: 1 | -1 | 2,
  size: number
): AnyCubeMove | null {
  const max = size - 1;
  const inner = max - 2;

  const format = (base: string, cwSign: 1 | -1, prefix = ''): AnyCubeMove => {
    if (quarterTurns === 2) {
      return `${prefix}${base}2` as AnyCubeMove;
    }
    const prime = quarterTurns !== cwSign;
    return `${prefix}${base}${prime ? "'" : ''}` as AnyCubeMove;
  };

  if (layer === max) {
    const base = axis === 'x' ? 'R' : axis === 'y' ? 'U' : 'F';
    return format(base, -1);
  }
  if (layer === -max) {
    const base = axis === 'x' ? 'L' : axis === 'y' ? 'D' : 'B';
    return format(base, 1);
  }
  // Middle slices on odd cubes (3x3, Mirror Bump, 5x5 center): M follows L, E follows D, S follows F
  if (layer === 0 && size % 2 === 1) {
    if (axis === 'x') return format('M', 1);
    if (axis === 'y') return format('E', 1);
    return format('S', -1);
  }
  // Individual inner slices on 4x4 & 5x5 (rotate just that layer, preserving wide Rw buttons separately)
  if (size >= 4) {
    if (layer === inner) {
      const base = axis === 'x' ? 'R' : axis === 'y' ? 'U' : 'F';
      return format(base, -1, '2');
    }
    if (layer === -inner) {
      const base = axis === 'x' ? 'L' : axis === 'y' ? 'D' : 'B';
      return format(base, 1, '2');
    }
  }
  return null;
}

function getSliceLayersForDrag(
  axis: 'x' | 'y' | 'z',
  layer: number,
  size: number
): number[] | null {
  const probe = resolveDragMove(axis, layer, 1, size);
  if (!probe) return null;
  return parseAnyCubeMove(probe, size).layers;
}

function pointOnSliceCircle(
  axis: 'x' | 'y' | 'z',
  offset: number,
  radius: number,
  theta: number
): THREE.Vector3 {
  if (axis === 'x') return new THREE.Vector3(offset, radius * Math.cos(theta), radius * Math.sin(theta));
  if (axis === 'y') return new THREE.Vector3(radius * Math.sin(theta), offset, radius * Math.cos(theta));
  return new THREE.Vector3(radius * Math.cos(theta), radius * Math.sin(theta), offset);
}

function buildHintArrowGroup(move: AnyCubeMove, size: number): THREE.Group {
  const spec = parseAnyCubeMove(move, size);
  const group = new THREE.Group();
  const isDouble = spec.quarterTurns === 2;
  const dir = isDouble ? 1 : spec.quarterTurns;
  const avgLayer = spec.layers.reduce((a, b) => a + b, 0) / spec.layers.length;
  const cellStep = TOTAL_CUBE_SPAN / size;
  const layerOffset = (avgLayer / 2) * cellStep;
  const radius = Math.abs(avgLayer) === 0 ? 2.15 : 2.08;

  const centerTheta = Math.PI * 0.25;
  const arcSpan = isDouble ? Math.PI * 0.92 : Math.PI * 0.62;
  const startTheta = centerTheta - (dir * arcSpan) / 2;
  const endTheta = centerTheta + (dir * arcSpan) / 2;

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 26; i++) {
    const theta = startTheta + ((endTheta - startTheta) * i) / 26;
    pts.push(pointOnSliceCircle(spec.axis, layerOffset, radius, theta));
  }
  const curve = new THREE.CatmullRomCurve3(pts);

  const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.062, 10, false);
  const tubeMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false,
  });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.renderOrder = 20;
  group.add(tube);

  const addCone = (t: number, colorHex: number, scale = 1) => {
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.17 * scale, 0.4 * scale, 14),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.98,
        depthTest: false,
        depthWrite: false,
      })
    );
    cone.position.copy(pos).addScaledVector(tangent, 0.1 * scale);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    cone.renderOrder = 21;
    group.add(cone);
  };

  addCone(1, 0x67e8f9, 1);
  if (isDouble) addCone(0.75, 0xc084fc, 0.85);

  const band = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.026, 8, 52),
    new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.42,
      depthTest: false,
      depthWrite: false,
    })
  );
  if (spec.axis === 'x') {
    band.rotation.y = Math.PI / 2;
    band.position.x = layerOffset;
  } else if (spec.axis === 'y') {
    band.rotation.x = Math.PI / 2;
    band.position.y = layerOffset;
  } else {
    band.position.z = layerOffset;
  }
  band.renderOrder = 18;
  group.add(band);

  return group;
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });
}

export const MultiCube3D = forwardRef<MultiCube3DHandle, MultiCube3DProps>(
  (
    {
      size,
      cubeState,
      finish,
      mirrorStyle,
      animDurationMs = 220,
      hintMove = null,
      onMoveCommitted,
      onQueueIdle,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const onMoveCommittedRef = useRef(onMoveCommitted);
    const onQueueIdleRef = useRef(onQueueIdle);
    const animDurationRef = useRef(animDurationMs);
    const cubeStateRef = useRef(cubeState);
    const hintMoveRef = useRef(hintMove);

    onMoveCommittedRef.current = onMoveCommitted;
    onQueueIdleRef.current = onQueueIdle;
    animDurationRef.current = animDurationMs;
    cubeStateRef.current = cubeState;
    hintMoveRef.current = hintMove;

    const apiRef = useRef<{
      enqueueMove: (move: AnyCubeMove) => void;
      resetCamera: () => void;
      syncFromState: (state: CubieNState[]) => void;
      setHintMove: (move: AnyCubeMove | null) => void;
    } | null>(null);
    const isAnimatingRef = useRef(false);

    useImperativeHandle(ref, () => ({
      enqueueMove(move) {
        apiRef.current?.enqueueMove(move);
      },
      enqueueSequence(moves) {
        moves.forEach((m) => apiRef.current?.enqueueMove(m));
      },
      resetAndEnqueue(state, moves) {
        apiRef.current?.syncFromState(state);
        moves.forEach((m) => apiRef.current?.enqueueMove(m));
      },
      resetCamera() {
        apiRef.current?.resetCamera();
      },
    }));

    useEffect(() => {
      if (!isAnimatingRef.current) {
        apiRef.current?.syncFromState(cubeState);
      }
    }, [cubeState]);

    useEffect(() => {
      apiRef.current?.setHintMove(hintMove ?? null);
    }, [hintMove]);

    // Rebuild scene cleanly when puzzle size, surface finish, or mirror style changes
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const width = container.clientWidth || 320;
      const height = container.clientHeight || 320;
      const isMirror = Boolean(mirrorStyle);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
      const defaultCamPos = new THREE.Vector3(7.1, 5.4, 7.6);
      camera.position.copy(defaultCamPos);
      camera.lookAt(0, -0.15, 0);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isMirror ? 1.15 : 0.98;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e1b4b, isMirror ? 0.85 : 0.6));
      const keyLight = new THREE.DirectionalLight(0xfff4e0, isMirror ? 1.85 : 1.4);
      keyLight.position.set(7, 10, 8);
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0x60a5fa, isMirror ? 1.3 : 0.85);
      rimLight.position.set(-7, 3, -6);
      scene.add(rimLight);
      if (isMirror) {
        const fill = new THREE.DirectionalLight(0xc084fc, 0.7);
        fill.position.set(0, -6, 8);
        scene.add(fill);
      }

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enablePan = false;
      controls.enableZoom = false;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.target.set(0, -0.15, 0);
      controls.minDistance = 7.8;
      controls.maxDistance = 13.5;

      // Subtle glowing halo beneath cube
      const ringGeo1 = new THREE.RingGeometry(1.98, 2.1, 64);
      const ringMat1 = new THREE.MeshBasicMaterial({
        color: mirrorStyle === 'gold' ? 0xfbbf24 : finish === 'neon' ? 0x22d3ee : 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
      ring1.rotation.x = -Math.PI / 2;
      ring1.position.y = -2.35;
      scene.add(ring1);

      const texturesToDispose: THREE.Texture[] = [];
      const carbonTex = finish === 'carbon' ? makeCanvasTexture('carbon') : null;
      const woodTex = finish === 'wood' ? makeCanvasTexture('wood') : null;
      const brushedTex = finish === 'metallic' || isMirror ? makeCanvasTexture('brushed') : null;
      if (carbonTex) texturesToDispose.push(carbonTex);
      if (woodTex) texturesToDispose.push(woodTex);
      if (brushedTex) texturesToDispose.push(brushedTex);

      const cellStep = TOTAL_CUBE_SPAN / size;
      const gapRatio = finish === 'stickerless' ? 0.96 : size >= 5 ? 0.93 : 0.945;
      const stickerRatio = finish === 'stickerless' ? 0.92 : finish === 'neon' ? 0.78 : 0.84;

      const coreColor =
        finish === 'stickerless'
          ? 0x1e293b
          : finish === 'wood'
            ? 0x3b2314
            : finish === 'neon'
              ? 0x050816
              : mirrorStyle === 'gold'
                ? 0x3d2e10
                : isMirror
                  ? 0x1f2937
                  : 0x0b0f1c;

      const coreMat = new THREE.MeshStandardMaterial({
        color: coreColor,
        roughness: finish === 'neon' ? 0.45 : isMirror ? 0.35 : 0.65,
        metalness: isMirror ? 0.65 : 0.14,
      });

      const mirrorPlateMat = new THREE.MeshPhysicalMaterial({
        color: mirrorStyle === 'gold' ? 0xf5c869 : 0xe2e8f0,
        map: brushedTex,
        metalness: 0.92,
        roughness: 0.18,
        clearcoat: 0.85,
        clearcoatRoughness: 0.1,
      });

      const stickerMatCache = new Map<StickerColor, THREE.MeshPhysicalMaterial>();
      const getStickerMat = (col: StickerColor) => {
        if (!stickerMatCache.has(col)) {
          const hex = getFinishStickerHex(col, finish);
          const isNeon = finish === 'neon' && col !== 'X';
          stickerMatCache.set(
            col,
            new THREE.MeshPhysicalMaterial({
              color: hex,
              map:
                col === 'X'
                  ? null
                  : finish === 'carbon'
                    ? carbonTex
                    : finish === 'wood'
                      ? woodTex
                      : finish === 'metallic'
                        ? brushedTex
                        : null,
              roughness:
                finish === 'metallic'
                  ? 0.22
                  : finish === 'wood'
                    ? 0.56
                    : finish === 'carbon'
                      ? 0.34
                      : 0.24,
              metalness: finish === 'metallic' ? 0.78 : finish === 'carbon' ? 0.28 : 0.05,
              clearcoat: finish === 'wood' ? 0.22 : 0.72,
              clearcoatRoughness: 0.14,
              emissive: isNeon ? hex : 0x000000,
              emissiveIntensity: isNeon ? 0.28 : 0,
            })
          );
        }
        return stickerMatCache.get(col)!;
      };

      const neonEdgeMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 });
      const geometriesToDispose: THREE.BufferGeometry[] = [];
      const sharedCoreGeo = isMirror
        ? null
        : new THREE.BoxGeometry(cellStep * gapRatio, cellStep * gapRatio, cellStep * gapRatio);
      const sharedStickerGeo = isMirror
        ? null
        : new THREE.PlaneGeometry(cellStep * gapRatio * stickerRatio, cellStep * gapRatio * stickerRatio);
      if (sharedCoreGeo) geometriesToDispose.push(sharedCoreGeo);
      if (sharedStickerGeo) geometriesToDispose.push(sharedStickerGeo);

      const mirrorDims = isMirror ? getMirrorLayerDims() : null;
      const mirrorGap = 0.065;

      const cubeRoot = new THREE.Group();
      scene.add(cubeRoot);
      const pivotGroup = new THREE.Group();
      cubeRoot.add(pivotGroup);

      const faceConfigs: Array<{
        key: FaceKey;
        dir: [number, number, number];
        rot: [number, number, number];
      }> = [
        { key: 'px', dir: [1, 0, 0], rot: [0, Math.PI / 2, 0] },
        { key: 'nx', dir: [-1, 0, 0], rot: [0, -Math.PI / 2, 0] },
        { key: 'py', dir: [0, 1, 0], rot: [-Math.PI / 2, 0, 0] },
        { key: 'ny', dir: [0, -1, 0], rot: [Math.PI / 2, 0, 0] },
        { key: 'pz', dir: [0, 0, 1], rot: [0, 0, 0] },
        { key: 'nz', dir: [0, 0, -1], rot: [0, Math.PI, 0] },
      ];

      interface VisualCubie {
        group: THREE.Group;
        logical: CubieNState;
        homeCenter: THREE.Vector3;
        stickers?: Record<FaceKey, THREE.Mesh>;
      }

      const visuals: VisualCubie[] = [];
      const interactiveMeshes: THREE.Mesh[] = [];

      const applyVisualPose = (v: VisualCubie, st: CubieNState) => {
        v.logical = st;
        if (isMirror) {
          const mat4 = mat3ToMatrix4(st.rot);
          _homeVec.copy(v.homeCenter).applyMatrix4(mat4);
          v.group.position.copy(_homeVec);
          v.group.quaternion.setFromRotationMatrix(mat4);
        } else {
          v.group.position.set(
            (st.x / 2) * cellStep,
            (st.y / 2) * cellStep,
            (st.z / 2) * cellStep
          );
          v.group.quaternion.identity();
          if (v.stickers) {
            for (const cfg of faceConfigs) {
              const col = st.stickers[cfg.key];
              const m = v.stickers[cfg.key];
              m.material = getStickerMat(col);
              m.visible = col !== 'X';
            }
          }
        }
      };

      const buildVisuals = (state: CubieNState[]) => {
        while (pivotGroup.children.length > 0) pivotGroup.remove(pivotGroup.children[0]);
        for (const v of visuals) cubeRoot.remove(v.group);
        visuals.length = 0;
        interactiveMeshes.length = 0;

        for (const st of state) {
          const g = new THREE.Group();
          const homeCenter = new THREE.Vector3();

          if (isMirror && mirrorDims) {
            const ix = coordToIndex(st.hx);
            const iy = coordToIndex(st.hy);
            const iz = coordToIndex(st.hz);
            const bw = mirrorDims.xSizes[ix] - mirrorGap;
            const bh = mirrorDims.ySizes[iy] - mirrorGap;
            const bd = mirrorDims.zSizes[iz] - mirrorGap;
            homeCenter.set(
              mirrorDims.xCenters[ix],
              mirrorDims.yCenters[iy],
              mirrorDims.zCenters[iz]
            );
            const boxGeo = new THREE.BoxGeometry(bw, bh, bd);
            geometriesToDispose.push(boxGeo);
            const mirrorMesh = new THREE.Mesh(boxGeo, mirrorPlateMat);
            g.add(mirrorMesh);

            // Crisp metallic bevel outline for clear readability of every seam
            const edgesGeo = new THREE.EdgesGeometry(boxGeo);
            geometriesToDispose.push(edgesGeo);
            const edgeMat = new THREE.LineBasicMaterial({
              color: mirrorStyle === 'gold' ? 0x451a03 : 0x0f172a,
              transparent: true,
              opacity: 0.65,
            });
            g.add(new THREE.LineSegments(edgesGeo, edgeMat));
            const vis: VisualCubie = { group: g, logical: st, homeCenter };
            mirrorMesh.userData.cubieRef = vis;
            interactiveMeshes.push(mirrorMesh);
            applyVisualPose(vis, st);
            cubeRoot.add(g);
            visuals.push(vis);
          } else {
            const coreMesh = new THREE.Mesh(sharedCoreGeo!, coreMat);
            g.add(coreMesh);
            if (finish === 'neon') {
              const edgesGeo = new THREE.EdgesGeometry(sharedCoreGeo!);
              geometriesToDispose.push(edgesGeo);
              g.add(new THREE.LineSegments(edgesGeo, neonEdgeMat));
            }
            const half = (cellStep * gapRatio) / 2 + 0.004;
            const stickers = {} as Record<FaceKey, THREE.Mesh>;
            const vis: VisualCubie = { group: g, logical: st, homeCenter, stickers };
            for (const cfg of faceConfigs) {
              const m = new THREE.Mesh(sharedStickerGeo!, getStickerMat(st.stickers[cfg.key]));
              m.position.set(cfg.dir[0] * half, cfg.dir[1] * half, cfg.dir[2] * half);
              m.rotation.set(...cfg.rot);
              m.visible = st.stickers[cfg.key] !== 'X';
              m.userData.cubieRef = vis;
              g.add(m);
              stickers[cfg.key] = m;
              interactiveMeshes.push(m);
            }
            coreMesh.userData.cubieRef = vis;
            interactiveMeshes.push(coreMesh);
            applyVisualPose(vis, st);
            cubeRoot.add(g);
            visuals.push(vis);
          }
        }
      };

      const syncFromState = (state: CubieNState[]) => {
        if (visuals.length !== state.length) {
          buildVisuals(state);
          requestRender();
          return;
        }
        // Match by cubie id for exact Mirror Bump geometry tracking
        const byId = new Map(state.map((s) => [s.id, s]));
        for (const v of visuals) {
          const updated = byId.get(v.logical.id);
          if (updated) applyVisualPose(v, updated);
        }
        requestRender();
      };

      let activeHintGroup: THREE.Group | null = null;
      const applyHintArrow = (move: AnyCubeMove | null, schedule = true) => {
        if (activeHintGroup) {
          scene.remove(activeHintGroup);
          disposeGroup(activeHintGroup);
          activeHintGroup = null;
        }
        if (move) {
          activeHintGroup = buildHintArrowGroup(move, size);
          scene.add(activeHintGroup);
        }
        if (schedule) requestRender();
      };

      let frameId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
          else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const moveQueue: AnyCubeMove[] = [];
      let activeTurn: {
        commitMove: AnyCubeMove | null;
        axis: 'x' | 'y' | 'z';
        startAngle: number;
        targetAngle: number;
        startTime: number;
        duration: number;
        members: VisualCubie[];
      } | null = null;

      let localMirrorState = cubeStateRef.current;

      const stepAndRender = (now: number) => {
        if (disposed) return;
        let needsMore = false;

        if (!activeTurn && !isDraggingTurn && moveQueue.length > 0) {
          const nextMove = moveQueue.shift()!;
          const spec = parseAnyCubeMove(nextMove, size);
          const members = visuals.filter((v) => spec.layers.includes(v.logical[spec.axis]));
          pivotGroup.rotation.set(0, 0, 0);
          for (const m of members) pivotGroup.attach(m.group);
          activeTurn = {
            commitMove: nextMove,
            axis: spec.axis,
            startAngle: 0,
            targetAngle: spec.quarterTurns * (Math.PI / 2),
            startTime: now,
            duration: Math.max(80, animDurationRef.current),
            members,
          };
          isAnimatingRef.current = true;
        }

        if (activeTurn) {
          const elapsed = now - activeTurn.startTime;
          const rawT = Math.max(0, Math.min(1, elapsed / activeTurn.duration));
          const eased = 1 - Math.pow(1 - rawT, 3);
          const angle =
            activeTurn.startAngle + (activeTurn.targetAngle - activeTurn.startAngle) * eased;
          _axisVec.set(
            activeTurn.axis === 'x' ? 1 : 0,
            activeTurn.axis === 'y' ? 1 : 0,
            activeTurn.axis === 'z' ? 1 : 0
          );
          _rotQuat.setFromAxisAngle(_axisVec, angle);
          pivotGroup.quaternion.copy(_rotQuat);

          if (rawT >= 1) {
            const committedMove = activeTurn.commitMove;
            const prevMembers = activeTurn.members;
            for (const m of prevMembers) cubeRoot.attach(m.group);
            pivotGroup.quaternion.identity();
            activeTurn = null;

            if (committedMove) {
              localMirrorState = applyAnyCubeMove(localMirrorState, committedMove, size);
              syncFromState(localMirrorState);
              onMoveCommittedRef.current?.(committedMove);
            } else {
              syncFromState(localMirrorState);
            }

            if (moveQueue.length === 0) {
              isAnimatingRef.current = false;
              onQueueIdleRef.current?.();
            } else {
              needsMore = true;
            }
          } else {
            needsMore = true;
          }
        }

        if (controls.enableDamping && !dragState && !isDraggingTurn) controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (needsMore || renderDirty) {
            renderDirty = false;
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      };

      function requestRender() {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(stepAndRender);
      }

      controls.addEventListener('change', requestRender);
      const resizeObserver = new ResizeObserver(() => {
        if (!container || disposed) return;
        const w = container.clientWidth || 320;
        const h = container.clientHeight || 320;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      });
      resizeObserver.observe(container);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

      // Direct live drag-to-turn on all cube layers (outer, middle M/E/S, and inner slices)
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      let isDraggingTurn = false;
      let dragState:
        | {
            phase: 'pending';
            pointerId: number;
            cubie: VisualCubie;
            faceNormal: THREE.Vector3;
            hitPoint: THREE.Vector3;
            startX: number;
            startY: number;
          }
        | {
            phase: 'turning';
            pointerId: number;
            startX: number;
            startY: number;
            axisKey: 'x' | 'y' | 'z';
            layer: number;
            sign: 1 | -1;
            tangentX: number;
            tangentY: number;
            radPerPx: number;
            angle: number;
            members: VisualCubie[];
          }
        | null = null;

      const projectToScreen = (worldPos: THREE.Vector3, rect: DOMRect) => {
        const p = worldPos.clone().project(camera);
        return {
          x: ((p.x + 1) * 0.5) * rect.width,
          y: ((-p.y + 1) * 0.5) * rect.height,
        };
      };

      const finishQueuedSnapTurnImmediately = () => {
        if (!activeTurn || moveQueue.length > 0) return;
        const committedMove = activeTurn.commitMove;
        for (const m of activeTurn.members) cubeRoot.attach(m.group);
        pivotGroup.quaternion.identity();
        activeTurn = null;
        if (committedMove) {
          localMirrorState = applyAnyCubeMove(localMirrorState, committedMove, size);
          syncFromState(localMirrorState);
          onMoveCommittedRef.current?.(committedMove);
        } else {
          syncFromState(localMirrorState);
        }
        isAnimatingRef.current = false;
        onQueueIdleRef.current?.();
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (dragState || isDraggingTurn || moveQueue.length > 0 || interactiveMeshes.length === 0) {
          return;
        }
        if (activeTurn !== null) {
          // Fast-finish interactive snap-back/snap-forward so rapid consecutive face drags stay instant
          finishQueuedSnapTurnImmediately();
        }
        if (isAnimatingRef.current) return;

        cubeRoot.updateMatrixWorld(true);
        camera.updateMatrixWorld(true);
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        ndc.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster
          .intersectObjects(interactiveMeshes, false)
          .filter((h) => h.object.visible);
        if (hits.length === 0) return;

        const hit = hits[0];
        const cubie = hit.object.userData.cubieRef as VisualCubie | undefined;
        if (!cubie || !hit.face) return;

        const worldNormal = hit.face.normal
          .clone()
          .transformDirection(hit.object.matrixWorld);
        const faceNormal = snapToCardinal(worldNormal);

        dragState = {
          phase: 'pending',
          pointerId: e.pointerId,
          cubie,
          faceNormal,
          hitPoint: hit.point.clone(),
          startX: e.clientX,
          startY: e.clientY,
        };
        controls.enabled = false;
        e.stopImmediatePropagation();
        e.stopPropagation();
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;

        if (dragState.phase === 'turning') {
          const dx = e.clientX - dragState.startX;
          const dy = e.clientY - dragState.startY;
          const projPx = dx * dragState.tangentX + dy * dragState.tangentY;
          const maxAngle = Math.PI * 1.15;
          const nextAngle = Math.max(
            -maxAngle,
            Math.min(maxAngle, dragState.sign * projPx * dragState.radPerPx)
          );
          dragState.angle = nextAngle;
          _axisVec.set(
            dragState.axisKey === 'x' ? 1 : 0,
            dragState.axisKey === 'y' ? 1 : 0,
            dragState.axisKey === 'z' ? 1 : 0
          );
          _rotQuat.setFromAxisAngle(_axisVec, nextAngle);
          pivotGroup.quaternion.copy(_rotQuat);
          requestRender();
          return;
        }

        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        const dist = Math.hypot(dx, dy);
        if (dist < 6) return;

        const rect = renderer.domElement.getBoundingClientRect();
        const origin2d = projectToScreen(dragState.hitPoint, rect);
        const candidates: THREE.Vector3[] = [];
        if (Math.abs(dragState.faceNormal.x) < 0.5) {
          candidates.push(new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0));
        }
        if (Math.abs(dragState.faceNormal.y) < 0.5) {
          candidates.push(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0));
        }
        if (Math.abs(dragState.faceNormal.z) < 0.5) {
          candidates.push(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));
        }

        let bestDir: THREE.Vector3 | null = null;
        let bestDot = -Infinity;
        let bestVx = 0;
        let bestVy = 0;
        let bestVLen = 1;
        for (const dir of candidates) {
          const tip2d = projectToScreen(
            dragState.hitPoint.clone().addScaledVector(dir, 0.5),
            rect
          );
          const vx = tip2d.x - origin2d.x;
          const vy = tip2d.y - origin2d.y;
          const vLen = Math.hypot(vx, vy);
          if (vLen < 1e-4) continue;
          const dot = (dx * vx + dy * vy) / (dist * vLen);
          if (dot > bestDot) {
            bestDot = dot;
            bestDir = dir;
            bestVx = vx;
            bestVy = vy;
            bestVLen = vLen;
          }
        }

        if (!bestDir || bestDot < 0.25) return;

        const rotAxis = snapToCardinal(
          new THREE.Vector3().crossVectors(dragState.faceNormal, bestDir)
        );
        const axisKey: 'x' | 'y' | 'z' =
          Math.abs(rotAxis.x) > 0.5 ? 'x' : Math.abs(rotAxis.y) > 0.5 ? 'y' : 'z';
        const sign: 1 | -1 = rotAxis[axisKey] >= 0 ? 1 : -1;
        const layer = dragState.cubie.logical[axisKey];
        const sliceLayers = getSliceLayersForDrag(axisKey, layer, size);
        if (!sliceLayers || sliceLayers.length === 0) {
          dragState = null;
          controls.enabled = true;
          return;
        }

        const members = visuals.filter((v) => sliceLayers.includes(v.logical[axisKey]));
        pivotGroup.rotation.set(0, 0, 0);
        for (const m of members) pivotGroup.attach(m.group);

        const tangentX = bestVx / bestVLen;
        const tangentY = bestVy / bestVLen;
        const p = dragState.hitPoint;
        const rPerp = Math.max(
          0.75,
          axisKey === 'x'
            ? Math.hypot(p.y, p.z)
            : axisKey === 'y'
              ? Math.hypot(p.x, p.z)
              : Math.hypot(p.x, p.y)
        );
        const radPerPx = Math.max(0.006, Math.min(0.026, 0.5 / (rPerp * bestVLen)));
        const projPx = dx * tangentX + dy * tangentY;
        const initAngle = Math.max(
          -Math.PI * 1.15,
          Math.min(Math.PI * 1.15, sign * projPx * radPerPx)
        );

        dragState = {
          phase: 'turning',
          pointerId: dragState.pointerId,
          startX: dragState.startX,
          startY: dragState.startY,
          axisKey,
          layer,
          sign,
          tangentX,
          tangentY,
          radPerPx,
          angle: initAngle,
          members,
        };
        isDraggingTurn = true;
        isAnimatingRef.current = true;

        _axisVec.set(
          axisKey === 'x' ? 1 : 0,
          axisKey === 'y' ? 1 : 0,
          axisKey === 'z' ? 1 : 0
        );
        _rotQuat.setFromAxisAngle(_axisVec, initAngle);
        pivotGroup.quaternion.copy(_rotQuat);
        requestRender();
      };

      const endFaceDrag = (e: PointerEvent) => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }

        const finished = dragState;
        dragState = null;
        controls.enabled = true;

        if (finished.phase === 'turning') {
          isDraggingTurn = false;
          const absAngle = Math.abs(finished.angle);
          const cancel = e.type === 'pointercancel';
          let snapQuarters: 0 | 1 | -1 | 2 = 0;
          if (!cancel && absAngle >= Math.PI * 0.72) {
            snapQuarters = 2;
          } else if (!cancel && absAngle >= Math.PI * 0.085) {
            snapQuarters = (finished.angle >= 0 ? 1 : -1) as 1 | -1;
          }

          const targetAngle =
            snapQuarters === 0
              ? 0
              : snapQuarters === 2
                ? Math.sign(finished.angle || finished.sign) * Math.PI
                : snapQuarters * (Math.PI / 2);

          const commitMove =
            snapQuarters === 0
              ? null
              : resolveDragMove(finished.axisKey, finished.layer, snapQuarters, size);

          const remainingRatio = Math.min(1, Math.abs(targetAngle - finished.angle) / (Math.PI / 2));
          activeTurn = {
            commitMove,
            axis: finished.axisKey,
            startAngle: finished.angle,
            targetAngle,
            startTime: performance.now(),
            duration: Math.max(70, Math.round(Math.min(180, animDurationRef.current) * Math.max(0.35, remainingRatio))),
            members: finished.members,
          };
          isAnimatingRef.current = true;
          requestRender();
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown, true);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerup', endFaceDrag);
      renderer.domElement.addEventListener('pointercancel', endFaceDrag);

      buildVisuals(cubeStateRef.current);
      applyHintArrow(hintMoveRef.current, false);
      if (!isSoftwareGl) renderer.compile(scene, camera);
      requestRender();

      apiRef.current = {
        enqueueMove(move) {
          moveQueue.push(move);
          requestRender();
        },
        resetCamera() {
          camera.position.copy(defaultCamPos);
          controls.target.set(0, -0.15, 0);
          controls.update();
          requestRender();
        },
        syncFromState(state) {
          localMirrorState = state;
          syncFromState(state);
        },
        setHintMove(move) {
          applyHintArrow(move);
        },
      };

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', endFaceDrag);
        renderer.domElement.removeEventListener('pointercancel', endFaceDrag);
        if (activeHintGroup) {
          scene.remove(activeHintGroup);
          disposeGroup(activeHintGroup);
        }
        controls.dispose();
        geometriesToDispose.forEach((g) => g.dispose());
        texturesToDispose.forEach((t) => t.dispose());
        coreMat.dispose();
        mirrorPlateMat.dispose();
        neonEdgeMat.dispose();
        stickerMatCache.forEach((m) => m.dispose());
        ringGeo1.dispose();
        ringMat1.dispose();
        envTex.dispose();
        renderer.dispose();
      };
    }, [size, finish, mirrorStyle]);

    return (
      <div
        ref={mountRef}
        className="w-full h-[310px] sm:h-[360px] cursor-grab active:cursor-grabbing touch-none"
        aria-label={`Interactive 3D ${size}x${size} Puzzle Cube`}
      />
    );
  }
);

MultiCube3D.displayName = 'MultiCube3D';
