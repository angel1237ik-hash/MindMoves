import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  type CubeMove,
  type CubieState,
  type FaceKey,
  type StickerColor,
  STICKER_HEX,
  applyCubeMove,
  parseCubeMove,
} from '@/src/services/cube_engine/cubeState';

export interface RubiksCube3DHandle {
  enqueueMove: (move: CubeMove) => void;
  enqueueSequence: (moves: CubeMove[]) => void;
  resetAndEnqueue: (state: CubieState[], moves: CubeMove[]) => void;
  resetCamera: () => void;
}

interface RubiksCube3DProps {
  cubeState: CubieState[];
  animDurationMs?: number;
  hintMove?: CubeMove | null;
  themeColors?: Record<StickerColor, number>;
  onMoveCommitted?: (move: CubeMove) => void;
  onQueueIdle?: () => void;
}

const CUBIE_SIZE = 0.94;
const SPACING = 1.01;

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _axisVec = new THREE.Vector3();
const _rotQuat = new THREE.Quaternion();

function snapToCardinal3x3(v: THREE.Vector3): THREE.Vector3 {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return new THREE.Vector3(Math.sign(v.x) || 1, 0, 0);
  if (ay >= ax && ay >= az) return new THREE.Vector3(0, Math.sign(v.y) || 1, 0);
  return new THREE.Vector3(0, 0, Math.sign(v.z) || 1);
}

function resolve3x3DragMove(
  axis: 'x' | 'y' | 'z',
  layer: number,
  quarterTurns: 1 | -1 | 2
): CubeMove | null {
  if (layer !== 1 && layer !== -1) return null;
  const base =
    axis === 'x'
      ? layer === 1 ? 'R' : 'L'
      : axis === 'y'
        ? layer === 1 ? 'U' : 'D'
        : layer === 1 ? 'F' : 'B';
  if (quarterTurns === 2) return `${base}2` as CubeMove;
  const cwSign: 1 | -1 = layer === 1 ? -1 : 1;
  const prime = quarterTurns !== cwSign;
  return `${base}${prime ? "'" : ''}` as CubeMove;
}

/**
 * Computes exact 3D point on the circle lying in the plane perpendicular to `axis`
 * at slice offset `offset` and angle `theta` (right-handed rotation around +axis).
 */
function pointOnSliceCircle(
  axis: 'x' | 'y' | 'z',
  offset: number,
  radius: number,
  theta: number
): THREE.Vector3 {
  if (axis === 'x') {
    // Rotating around +X: angle 0 = +Y, +90deg = +Z
    return new THREE.Vector3(offset, radius * Math.cos(theta), radius * Math.sin(theta));
  }
  if (axis === 'y') {
    // Rotating around +Y: angle 0 = +Z, +90deg = +X
    return new THREE.Vector3(radius * Math.sin(theta), offset, radius * Math.cos(theta));
  }
  // Rotating around +Z: angle 0 = +X, +90deg = +Y
  return new THREE.Vector3(radius * Math.cos(theta), radius * Math.sin(theta), offset);
}

/**
 * Builds a glowing curved 3D arrow group showing the exact rotation direction of `move`.
 * Follows the exact right-handed rotation math used by parseCubeMove(move).
 */
function buildHintArrowGroup(move: CubeMove): THREE.Group {
  const spec = parseCubeMove(move);
  const group = new THREE.Group();
  const isDouble = spec.quarterTurns === 2;
  const dir = isDouble ? 1 : spec.quarterTurns; // +1 = CCW around +axis, -1 = CW around +axis
  const layerOffset = spec.layer * SPACING;
  const radius = 2.02;

  // Center the arc on the most camera-visible quadrant for each face from default view (6.6, 5.2, 7.1)
  let centerTheta = Math.PI * 0.25;
  if (spec.axis === 'x') {
    // +Y is theta=0, +Z is theta=PI/2 -> PI/4 sits cleanly on upper-front edge
    centerTheta = Math.PI * 0.25;
  } else if (spec.axis === 'y') {
    // +Z is theta=0, +X is theta=PI/2 -> PI/4 sits cleanly on front-right edge
    centerTheta = Math.PI * 0.25;
  } else {
    // +X is theta=0, +Y is theta=PI/2 -> PI/4 sits cleanly on upper-right edge
    centerTheta = Math.PI * 0.25;
  }

  const arcSpan = isDouble ? Math.PI * 0.92 : Math.PI * 0.62;
  const startTheta = centerTheta - (dir * arcSpan) / 2;
  const endTheta = centerTheta + (dir * arcSpan) / 2;

  // Sample curve points along the arc
  const segments = 28;
  const curvePoints: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = startTheta + (endTheta - startTheta) * t;
    curvePoints.push(pointOnSliceCircle(spec.axis, layerOffset, radius, theta));
  }
  const curve = new THREE.CatmullRomCurve3(curvePoints);

  // Subtle glowing layer indicator band around the slice
  const bandGeo = new THREE.TorusGeometry(radius, 0.028, 8, 56);
  const bandMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.42,
    depthTest: false,
    depthWrite: false,
  });
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  if (spec.axis === 'x') {
    bandMesh.rotation.y = Math.PI / 2;
    bandMesh.position.x = layerOffset;
  } else if (spec.axis === 'y') {
    bandMesh.rotation.x = Math.PI / 2;
    bandMesh.position.y = layerOffset;
  } else {
    bandMesh.position.z = layerOffset;
  }
  bandMesh.renderOrder = 18;
  group.add(bandMesh);

  // Main curved glowing arc shaft (outer soft halo + crisp cyan core)
  const haloGeo = new THREE.TubeGeometry(curve, 32, 0.105, 10, false);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x7c3aed,
    transparent: true,
    opacity: 0.38,
    depthTest: false,
    depthWrite: false,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.renderOrder = 19;
  group.add(haloMesh);

  const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.062, 12, false);
  const tubeMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.96,
    depthTest: false,
    depthWrite: false,
  });
  const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
  tubeMesh.renderOrder = 20;
  group.add(tubeMesh);

  // Crisp arrowhead cone pointing along exact positive tangent at arc end
  const addConeAt = (tParam: number, colorHex: number, scale = 1) => {
    const pos = curve.getPointAt(tParam);
    const tangent = curve.getTangentAt(tParam).normalize();
    const coneGeo = new THREE.ConeGeometry(0.18 * scale, 0.42 * scale, 16);
    const coneMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
      depthWrite: false,
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.copy(pos).addScaledVector(tangent, 0.1 * scale);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    cone.renderOrder = 21;
    group.add(cone);
  };

  addConeAt(1, 0x67e8f9, 1.0);
  // Second trailing arrowhead for 180° double turns (R2, U2, etc.)
  if (isDouble) {
    addConeAt(0.76, 0xc084fc, 0.85);
  }

  // Starting anchor dot so direction origin is unmistakable
  const dotGeo = new THREE.SphereGeometry(0.09, 12, 12);
  const dotMat = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false,
  });
  const dot = new THREE.Mesh(dotGeo, dotMat);
  dot.position.copy(curve.getPointAt(0));
  dot.renderOrder = 21;
  group.add(dot);

  return group;
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}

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

export const RubiksCube3D = forwardRef<RubiksCube3DHandle, RubiksCube3DProps>(
  (
    {
      cubeState,
      animDurationMs = 240,
      hintMove = null,
      themeColors = STICKER_HEX,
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
    const hintMoveRef = useRef<CubeMove | null>(hintMove);
    const themeColorsRef = useRef<Record<StickerColor, number>>(themeColors);

    onMoveCommittedRef.current = onMoveCommitted;
    onQueueIdleRef.current = onQueueIdle;
    animDurationRef.current = animDurationMs;
    cubeStateRef.current = cubeState;
    hintMoveRef.current = hintMove;
    themeColorsRef.current = themeColors;

    const apiRef = useRef<{
      enqueueMove: (move: CubeMove) => void;
      resetCamera: () => void;
      syncFromState: (state: CubieState[]) => void;
      setHintMove: (move: CubeMove | null) => void;
      applyTheme: (colors: Record<StickerColor, number>) => void;
    } | null>(null);

    // Track whether animation is active so external resets sync cleanly
    const isAnimatingRef = useRef(false);

    useImperativeHandle(ref, () => ({
      enqueueMove(move: CubeMove) {
        apiRef.current?.enqueueMove(move);
      },
      enqueueSequence(moves: CubeMove[]) {
        moves.forEach((m) => apiRef.current?.enqueueMove(m));
      },
      resetAndEnqueue(state: CubieState[], moves: CubeMove[]) {
        apiRef.current?.syncFromState(state);
        moves.forEach((m) => apiRef.current?.enqueueMove(m));
      },
      resetCamera() {
        apiRef.current?.resetCamera();
      },
    }));

    // Sync visual sticker colors when external logical state resets/changes while idle
    useEffect(() => {
      if (!isAnimatingRef.current) {
        apiRef.current?.syncFromState(cubeState);
      }
    }, [cubeState]);

    // Sync glowing 3D turn arrow when hintMove changes
    useEffect(() => {
      apiRef.current?.setHintMove(hintMove ?? null);
    }, [hintMove]);

    // Sync sticker palette smoothly when user changes cube color theme
    useEffect(() => {
      apiRef.current?.applyTheme(themeColors);
    }, [themeColors]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const width = container.clientWidth || 320;
      const height = container.clientHeight || 320;

      const scene = new THREE.Scene();

      const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
      const defaultCamPos = new THREE.Vector3(6.6, 5.2, 7.1);
      camera.position.copy(defaultCamPos);
      camera.lookAt(0, -0.15, 0);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Studio environment reflections (RoomEnvironment)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      // Balanced warm/cool 3-point lighting rig
      const hemi = new THREE.HemisphereLight(0xc7d2fe, 0x1e1b4b, 0.55);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.35);
      keyLight.position.set(7, 10, 8);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
      rimLight.position.set(-7, 2, -6);
      scene.add(rimLight);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enablePan = false;
      controls.enableZoom = false;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.target.set(0, -0.15, 0);
      controls.minDistance = 8.0;
      controls.maxDistance = 13.5;

      // Glowing halo energy ring beneath the cube (matching reference screen 8)
      const ringGroup = new THREE.Group();
      const ringGeo1 = new THREE.RingGeometry(1.95, 2.08, 64);
      const ringMat1 = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
      ring1.rotation.x = -Math.PI / 2;
      ring1.position.y = -2.28;
      ringGroup.add(ring1);

      const ringGeo2 = new THREE.RingGeometry(2.38, 2.44, 64);
      const ringMat2 = new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
      ring2.rotation.x = -Math.PI / 2;
      ring2.position.y = -2.32;
      ringGroup.add(ring2);
      scene.add(ringGroup);

      // Build shared geometries & materials (varied roughness: dark matte core vs glossy clearcoat stickers)
      const coreGeo = new THREE.BoxGeometry(CUBIE_SIZE, CUBIE_SIZE, CUBIE_SIZE);
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x0b0f1c,
        roughness: 0.68,
        metalness: 0.12,
      });

      const stickerMatCache = new Map<StickerColor, THREE.MeshPhysicalMaterial>();
      const getStickerMat = (colorKey: StickerColor) => {
        if (!stickerMatCache.has(colorKey)) {
          stickerMatCache.set(
            colorKey,
            new THREE.MeshPhysicalMaterial({
              color: themeColorsRef.current[colorKey],
              roughness: colorKey === 'X' ? 0.68 : 0.24,
              metalness: 0.04,
              clearcoat: colorKey === 'X' ? 0 : 0.72,
              clearcoatRoughness: 0.14,
            })
          );
        }
        return stickerMatCache.get(colorKey)!;
      };

      const stickerGeo = new THREE.PlaneGeometry(CUBIE_SIZE * 0.84, CUBIE_SIZE * 0.84);
      const faceConfigs: Array<{ key: FaceKey; pos: [number, number, number]; rot: [number, number, number] }> = [
        { key: 'px', pos: [CUBIE_SIZE / 2 + 0.004, 0, 0], rot: [0, Math.PI / 2, 0] },
        { key: 'nx', pos: [-CUBIE_SIZE / 2 - 0.004, 0, 0], rot: [0, -Math.PI / 2, 0] },
        { key: 'py', pos: [0, CUBIE_SIZE / 2 + 0.004, 0], rot: [-Math.PI / 2, 0, 0] },
        { key: 'ny', pos: [0, -CUBIE_SIZE / 2 - 0.004, 0], rot: [Math.PI / 2, 0, 0] },
        { key: 'pz', pos: [0, 0, CUBIE_SIZE / 2 + 0.004], rot: [0, 0, 0] },
        { key: 'nz', pos: [0, 0, -CUBIE_SIZE / 2 - 0.004], rot: [0, Math.PI, 0] },
      ];

      // Root container for cubies & active rotating pivot group
      const cubeRoot = new THREE.Group();
      scene.add(cubeRoot);
      const pivotGroup = new THREE.Group();
      cubeRoot.add(pivotGroup);

      interface CubieVisual {
        group: THREE.Group;
        stickers: Record<FaceKey, THREE.Mesh>;
        logical: CubieState;
      }

      const visuals: CubieVisual[] = [];
      const interactiveMeshes: THREE.Mesh[] = [];

      const buildCubies = (state: CubieState[]) => {
        // Clear existing visuals
        while (pivotGroup.children.length > 0) pivotGroup.remove(pivotGroup.children[0]);
        for (const v of visuals) cubeRoot.remove(v.group);
        visuals.length = 0;
        interactiveMeshes.length = 0;

        for (const c of state) {
          const g = new THREE.Group();
          const core = new THREE.Mesh(coreGeo, coreMat);
          g.add(core);
          g.position.set(c.x * SPACING, c.y * SPACING, c.z * SPACING);

          const stickersMap = {} as Record<FaceKey, THREE.Mesh>;
          const vis: CubieVisual = { group: g, stickers: stickersMap, logical: c };
          core.userData.cubieRef = vis;
          interactiveMeshes.push(core);

          for (const cfg of faceConfigs) {
            const mat = getStickerMat(c.stickers[cfg.key]);
            const sMesh = new THREE.Mesh(stickerGeo, mat);
            sMesh.position.set(...cfg.pos);
            sMesh.rotation.set(...cfg.rot);
            if (c.stickers[cfg.key] === 'X') sMesh.visible = false;
            sMesh.userData.cubieRef = vis;
            g.add(sMesh);
            stickersMap[cfg.key] = sMesh;
            interactiveMeshes.push(sMesh);
          }

          cubeRoot.add(g);
          visuals.push(vis);
        }
      };

      const syncFromState = (state: CubieState[]) => {
        if (visuals.length !== state.length) {
          buildCubies(state);
          requestRender();
          return;
        }
        for (let i = 0; i < state.length; i++) {
          const c = state[i];
          const v = visuals[i];
          v.logical = c;
          v.group.position.set(c.x * SPACING, c.y * SPACING, c.z * SPACING);
          v.group.quaternion.identity();
          for (const cfg of faceConfigs) {
            const col = c.stickers[cfg.key];
            const mesh = v.stickers[cfg.key];
            mesh.material = getStickerMat(col);
            mesh.visible = col !== 'X';
          }
        }
        requestRender();
      };

      buildCubies(cubeStateRef.current);

      // Glowing 3D curved turn-arrow overlay for the active hint move
      let activeHintGroup: THREE.Group | null = null;
      const applyHintArrow = (move: CubeMove | null, scheduleRender = true) => {
        if (activeHintGroup) {
          scene.remove(activeHintGroup);
          disposeGroup(activeHintGroup);
          activeHintGroup = null;
        }
        if (move) {
          activeHintGroup = buildHintArrowGroup(move);
          scene.add(activeHintGroup);
        }
        if (scheduleRender) {
          requestRender();
        }
      };

      // Render scheduler obeying software WebGL guard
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
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      // Move animation queue & live pointer drag
      const moveQueue: CubeMove[] = [];
      let activeTurn: {
        commitMove: CubeMove | null;
        axis: 'x' | 'y' | 'z';
        startAngle: number;
        targetAngle: number;
        startTime: number;
        duration: number;
        members: CubieVisual[];
      } | null = null;

      let localMirrorState = cubeStateRef.current;

      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      let isDraggingTurn = false;
      let dragState:
        | {
            phase: 'pending';
            pointerId: number;
            cubie: CubieVisual;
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
            members: CubieVisual[];
          }
        | null = null;

      const startNextMove = (now: number) => {
        const move = moveQueue.shift();
        if (!move) {
          isAnimatingRef.current = false;
          onQueueIdleRef.current?.();
          return;
        }
        isAnimatingRef.current = true;
        const spec = parseCubeMove(move);
        const members = visuals.filter((v) => v.logical[spec.axis] === spec.layer);
        pivotGroup.quaternion.identity();
        pivotGroup.position.set(0, 0, 0);
        for (const m of members) {
          pivotGroup.attach(m.group);
        }
        activeTurn = {
          commitMove: move,
          axis: spec.axis,
          startAngle: 0,
          targetAngle: spec.quarterTurns * (Math.PI / 2),
          startTime: now,
          duration: Math.max(80, animDurationRef.current),
          members,
        };
      };

      const finishActiveTurn = () => {
        if (!activeTurn) return;
        const { commitMove, members } = activeTurn;
        // Return members to cubeRoot and snap to exact updated logical state
        for (const m of members) {
          cubeRoot.attach(m.group);
        }
        pivotGroup.quaternion.identity();
        if (commitMove) {
          localMirrorState = applyCubeMove(localMirrorState, commitMove);
          syncFromState(localMirrorState);
          activeTurn = null;
          onMoveCommittedRef.current?.(commitMove);
        } else {
          syncFromState(localMirrorState);
          activeTurn = null;
        }

        // Fire queue idle immediately when the last queued move finishes
        if (moveQueue.length === 0) {
          isAnimatingRef.current = false;
          onQueueIdleRef.current?.();
        }
      };

      const stepAndRender = (now: number) => {
        if (disposed) return;

        if (!activeTurn && !isDraggingTurn && moveQueue.length > 0) {
          startNextMove(now);
        }

        if (activeTurn) {
          const tRaw = Math.min(1, (now - activeTurn.startTime) / activeTurn.duration);
          const eased = 1 - Math.pow(1 - tRaw, 3);
          const angle =
            activeTurn.startAngle + (activeTurn.targetAngle - activeTurn.startAngle) * eased;
          _axisVec.set(
            activeTurn.axis === 'x' ? 1 : 0,
            activeTurn.axis === 'y' ? 1 : 0,
            activeTurn.axis === 'z' ? 1 : 0
          );
          _rotQuat.setFromAxisAngle(_axisVec, angle);
          pivotGroup.quaternion.copy(_rotQuat);

          if (tRaw >= 1) {
            finishActiveTurn();
          }
        }

        if (!dragState && !isDraggingTurn) {
          controls.update();
        }
        renderer.render(scene, camera);

        const needsMore = Boolean(activeTurn) || moveQueue.length > 0;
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

      const projectToScreen = (worldPos: THREE.Vector3, rect: DOMRect) => {
        const p = worldPos.clone().project(camera);
        return {
          x: ((p.x + 1) * 0.5) * rect.width,
          y: ((-p.y + 1) * 0.5) * rect.height,
        };
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (dragState || isDraggingTurn || moveQueue.length > 0 || interactiveMeshes.length === 0) {
          return;
        }
        if (activeTurn !== null) {
          finishActiveTurn();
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
        const cubie = hit.object.userData.cubieRef as CubieVisual | undefined;
        if (!cubie || !hit.face) return;

        const worldNormal = hit.face.normal
          .clone()
          .transformDirection(hit.object.matrixWorld);
        const faceNormal = snapToCardinal3x3(worldNormal);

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

        const rotAxis = snapToCardinal3x3(
          new THREE.Vector3().crossVectors(dragState.faceNormal, bestDir)
        );
        const axisKey: 'x' | 'y' | 'z' =
          Math.abs(rotAxis.x) > 0.5 ? 'x' : Math.abs(rotAxis.y) > 0.5 ? 'y' : 'z';
        const sign: 1 | -1 = rotAxis[axisKey] >= 0 ? 1 : -1;
        const layer = dragState.cubie.logical[axisKey];
        if (layer !== 1 && layer !== -1) {
          // Lessons engine only models the 6 outer faces (R, L, U, D, F, B)
          return;
        }

        const members = visuals.filter((v) => v.logical[axisKey] === layer);
        pivotGroup.quaternion.identity();
        pivotGroup.position.set(0, 0, 0);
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
              : resolve3x3DragMove(finished.axisKey, finished.layer, snapQuarters);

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

      // Initialize hint arrow after render scheduler state is ready
      applyHintArrow(hintMoveRef.current, false);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      requestRender();

      apiRef.current = {
        enqueueMove(move: CubeMove) {
          moveQueue.push(move);
          requestRender();
        },
        resetCamera() {
          camera.position.copy(defaultCamPos);
          controls.target.set(0, -0.15, 0);
          controls.update();
          requestRender();
        },
        syncFromState(state: CubieState[]) {
          localMirrorState = state;
          syncFromState(state);
        },
        setHintMove(move: CubeMove | null) {
          applyHintArrow(move);
        },
        applyTheme(colors: Record<StickerColor, number>) {
          stickerMatCache.forEach((mat, key) => {
            mat.color.setHex(colors[key]);
          });
          coreMat.color.setHex(colors.X);
          requestRender();
        },
      };

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', endFaceDrag);
        renderer.domElement.removeEventListener('pointercancel', endFaceDrag);
        if (activeHintGroup) {
          scene.remove(activeHintGroup);
          disposeGroup(activeHintGroup);
          activeHintGroup = null;
        }
        controls.dispose();
        coreGeo.dispose();
        coreMat.dispose();
        stickerGeo.dispose();
        stickerMatCache.forEach((m) => m.dispose());
        ringGeo1.dispose();
        ringMat1.dispose();
        ringGeo2.dispose();
        ringMat2.dispose();
        envTex.dispose();
        renderer.dispose();
      };
    }, []);

    return (
      <div
        ref={mountRef}
        className="w-full h-[300px] sm:h-[340px] cursor-grab active:cursor-grabbing touch-none"
        aria-label="Interactive 3D Rubik's Cube"
      />
    );
  }
);

RubiksCube3D.displayName = 'RubiksCube3D';
