import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  PYRA_COLOR_HEX,
  PYRA_VERTICES,
  type PyraminxColor,
  type PyraminxMove,
  type PyraminxSticker,
  type PyraminxVertex,
  applyPyraminxMove,
  getPyraminxMoveSpec,
} from '@/src/services/cube_engine/multiPuzzle';

export interface Pyraminx3DHandle {
  enqueueMove: (move: PyraminxMove) => void;
  enqueueSequence: (moves: PyraminxMove[]) => void;
  resetAndEnqueue: (stickers: PyraminxSticker[], moves: PyraminxMove[]) => void;
  resetCamera: () => void;
}

interface Pyraminx3DProps {
  stickers: PyraminxSticker[];
  animDurationMs?: number;
  hintMove?: PyraminxMove | null;
  onMoveCommitted?: (move: PyraminxMove) => void;
  onQueueIdle?: () => void;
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

/**
 * Builds a slightly inset triangular prism (sticker backing + face) for crisp 3D seams.
 */
function buildTriTileGeometry(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  center: [number, number, number],
  normal: [number, number, number],
  inset = 0.87,
  lift = 0.035
): THREE.BufferGeometry {
  const lerp = (p: [number, number, number]) => [
    center[0] + (p[0] - center[0]) * inset + normal[0] * lift,
    center[1] + (p[1] - center[1]) * inset + normal[1] * lift,
    center[2] + (p[2] - center[2]) * inset + normal[2] * lift,
  ];
  const pA = lerp(a);
  const pB = lerp(b);
  const pC = lerp(c);
  const geo = new THREE.BufferGeometry();
  const verts = new Float32Array([...pA, ...pB, ...pC]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildVertexHintRing(move: PyraminxMove): THREE.Group {
  const spec = getPyraminxMoveSpec(move);
  const group = new THREE.Group();
  const axisVec = new THREE.Vector3(...spec.axis).normalize();
  const ringRadius = spec.isTip ? 0.85 : 1.65;
  const dist = spec.isTip ? 1.72 : 0.72;

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(ringRadius, 0.048, 10, 48),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
    })
  );
  ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axisVec);
  ring.position.copy(axisVec).multiplyScalar(dist);
  ring.renderOrder = 20;
  group.add(ring);

  // Subtle vertex beacon dot
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 14, 14),
    new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
    })
  );
  dot.position.copy(axisVec).multiplyScalar(2.72);
  dot.renderOrder = 21;
  group.add(dot);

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

export const Pyraminx3D = forwardRef<Pyraminx3DHandle, Pyraminx3DProps>(
  ({ stickers, animDurationMs = 240, hintMove = null, onMoveCommitted, onQueueIdle }, ref) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const onMoveCommittedRef = useRef(onMoveCommitted);
    const onQueueIdleRef = useRef(onQueueIdle);
    const animDurationRef = useRef(animDurationMs);
    const stickersRef = useRef(stickers);
    const hintMoveRef = useRef(hintMove);

    onMoveCommittedRef.current = onMoveCommitted;
    onQueueIdleRef.current = onQueueIdle;
    animDurationRef.current = animDurationMs;
    stickersRef.current = stickers;
    hintMoveRef.current = hintMove;

    const apiRef = useRef<{
      enqueueMove: (move: PyraminxMove) => void;
      resetCamera: () => void;
      syncColors: (st: PyraminxSticker[]) => void;
      setHintMove: (move: PyraminxMove | null) => void;
    } | null>(null);
    const isAnimatingRef = useRef(false);

    useImperativeHandle(ref, () => ({
      enqueueMove(move) {
        apiRef.current?.enqueueMove(move);
      },
      enqueueSequence(moves) {
        moves.forEach((m) => apiRef.current?.enqueueMove(m));
      },
      resetAndEnqueue(nextStickers, moves) {
        apiRef.current?.syncColors(nextStickers);
        moves.forEach((m) => apiRef.current?.enqueueMove(m));
      },
      resetCamera() {
        apiRef.current?.resetCamera();
      },
    }));

    useEffect(() => {
      if (!isAnimatingRef.current) {
        apiRef.current?.syncColors(stickers);
      }
    }, [stickers]);

    useEffect(() => {
      apiRef.current?.setHintMove(hintMove ?? null);
    }, [hintMove]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const width = container.clientWidth || 320;
      const height = container.clientHeight || 320;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
      const defaultCamPos = new THREE.Vector3(2.3, 1.05, 8.2);
      camera.position.copy(defaultCamPos);
      camera.lookAt(0, 0.62, 0);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.02;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.setClearColor(0x000000, 0);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e1b4b, 0.65));
      const key = new THREE.DirectionalLight(0xfff4e0, 1.45);
      key.position.set(6, 9, 8);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x60a5fa, 0.9);
      rim.position.set(-6, 3, -6);
      scene.add(rim);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enablePan = false;
      controls.enableZoom = false;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.target.set(0, 0.62, 0);
      controls.minDistance = 7.4;
      controls.maxDistance = 13.5;

      // Halo ring snug underneath the flat triangular base (base lies at y = -0.74 after 0.84 scale)
      const ringGeo = new THREE.RingGeometry(1.92, 2.04, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -0.86;
      scene.add(ring);

      // Dark matte tetrahedral inner body (exact 4 vertex positions scaled slightly inside)
      const rCore = 2.61;
      const coreVerts = new Float32Array([
        // front U L R
        ...PYRA_VERTICES.U.map((v) => v * rCore),
        ...PYRA_VERTICES.L.map((v) => v * rCore),
        ...PYRA_VERTICES.R.map((v) => v * rCore),
        // right U R B
        ...PYRA_VERTICES.U.map((v) => v * rCore),
        ...PYRA_VERTICES.R.map((v) => v * rCore),
        ...PYRA_VERTICES.B.map((v) => v * rCore),
        // left U B L
        ...PYRA_VERTICES.U.map((v) => v * rCore),
        ...PYRA_VERTICES.B.map((v) => v * rCore),
        ...PYRA_VERTICES.L.map((v) => v * rCore),
        // bottom L B R
        ...PYRA_VERTICES.L.map((v) => v * rCore),
        ...PYRA_VERTICES.B.map((v) => v * rCore),
        ...PYRA_VERTICES.R.map((v) => v * rCore),
      ]);
      const coreGeo = new THREE.BufferGeometry();
      coreGeo.setAttribute('position', new THREE.BufferAttribute(coreVerts, 3));
      coreGeo.computeVertexNormals();
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x0b0f1c,
        roughness: 0.65,
        metalness: 0.14,
        side: THREE.DoubleSide,
      });
      const rootGroup = new THREE.Group();
      rootGroup.scale.setScalar(0.84);
      scene.add(rootGroup);
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.userData.isPyraCore = true;
      rootGroup.add(coreMesh);

      const pivotGroup = new THREE.Group();
      rootGroup.add(pivotGroup);

      const matCache = new Map<PyraminxColor, THREE.MeshPhysicalMaterial>();
      const getMat = (col: PyraminxColor) => {
        if (!matCache.has(col)) {
          matCache.set(
            col,
            new THREE.MeshPhysicalMaterial({
              color: PYRA_COLOR_HEX[col],
              roughness: 0.22,
              metalness: 0.05,
              clearcoat: 0.78,
              clearcoatRoughness: 0.12,
              side: THREE.DoubleSide,
            })
          );
        }
        return matCache.get(col)!;
      };

      const stickerMeshes: Array<{
        mesh: THREE.Mesh;
        center: [number, number, number];
        id: number;
      }> = [];
      const stickerGeos: THREE.BufferGeometry[] = [];
      const interactiveMeshes: THREE.Mesh[] = [coreMesh];

      for (const st of stickersRef.current) {
        const geo = buildTriTileGeometry(st.a, st.b, st.c, st.center, st.normal);
        stickerGeos.push(geo);
        const mesh = new THREE.Mesh(geo, getMat(st.color));
        mesh.userData.pyraCenter = st.center;
        rootGroup.add(mesh);
        stickerMeshes.push({ mesh, center: st.center, id: st.id });
        interactiveMeshes.push(mesh);
      }

      const syncColors = (next: PyraminxSticker[]) => {
        for (let i = 0; i < stickerMeshes.length; i++) {
          const item = stickerMeshes[i];
          const src = next[i];
          if (src) {
            item.mesh.material = getMat(src.color);
          }
        }
        requestRender();
      };

      let activeHintGroup: THREE.Group | null = null;
      const applyHint = (move: PyraminxMove | null, schedule = true) => {
        if (activeHintGroup) {
          rootGroup.remove(activeHintGroup);
          disposeGroup(activeHintGroup);
          activeHintGroup = null;
        }
        if (move) {
          activeHintGroup = buildVertexHintRing(move);
          rootGroup.add(activeHintGroup);
        }
        if (schedule) requestRender();
      };

      let frameId = 0;
      let disposed = false;
      let renderBusy = false;
      let renderDirty = false;
      const moveQueue: PyraminxMove[] = [];
      let activeTurn: {
        commitMove: PyraminxMove | null;
        axis: THREE.Vector3;
        startAngle: number;
        targetAngle: number;
        startTime: number;
        duration: number;
        members: THREE.Mesh[];
      } | null = null;
      let localState = stickersRef.current;

      // Live pointer drag state for direct layer & corner-tip rotation
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      let isDraggingTurn = false;
      let dragState:
        | {
            phase: 'pending';
            pointerId: number;
            anchorCenter: [number, number, number];
            hitWorld: THREE.Vector3;
            hitLocal: THREE.Vector3;
            startX: number;
            startY: number;
          }
        | {
            phase: 'turning';
            pointerId: number;
            startX: number;
            startY: number;
            vertex: PyraminxVertex;
            isTip: boolean;
            axis: THREE.Vector3;
            tangentX: number;
            tangentY: number;
            radPerPx: number;
            angle: number;
            members: THREE.Mesh[];
          }
        | null = null;

      const stepAndRender = (now: number) => {
        if (disposed) return;
        let needsMore = false;

        if (!activeTurn && !isDraggingTurn && moveQueue.length > 0) {
          const mv = moveQueue.shift()!;
          const spec = getPyraminxMoveSpec(mv);
          const axis = new THREE.Vector3(...spec.axis).normalize();
          const members = stickerMeshes
            .filter(
              (item) =>
                item.center[0] * spec.axis[0] +
                  item.center[1] * spec.axis[1] +
                  item.center[2] * spec.axis[2] >
                spec.threshold
            )
            .map((item) => item.mesh);
          pivotGroup.quaternion.identity();
          for (const m of members) pivotGroup.attach(m);
          activeTurn = {
            commitMove: mv,
            axis,
            startAngle: 0,
            targetAngle: spec.angleRad,
            startTime: now,
            duration: Math.max(90, animDurationRef.current),
            members,
          };
          isAnimatingRef.current = true;
        }

        if (activeTurn) {
          const rawT = Math.min(1, (now - activeTurn.startTime) / activeTurn.duration);
          const eased = 1 - Math.pow(1 - rawT, 3);
          const angle = activeTurn.startAngle + (activeTurn.targetAngle - activeTurn.startAngle) * eased;
          pivotGroup.quaternion.setFromAxisAngle(activeTurn.axis, angle);

          if (rawT >= 1) {
            const committed = activeTurn.commitMove;
            for (const m of activeTurn.members) {
              rootGroup.attach(m);
              m.position.set(0, 0, 0);
              m.quaternion.identity();
            }
            pivotGroup.quaternion.identity();
            if (committed) {
              localState = applyPyraminxMove(localState, committed);
              syncColors(localState);
              activeTurn = null;
              onMoveCommittedRef.current?.(committed);
            } else {
              syncColors(localState);
              activeTurn = null;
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

        renderBusy = false;
        if (needsMore || renderDirty) {
          renderDirty = false;
          requestRender();
        }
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
      const ro = new ResizeObserver(() => {
        if (!container || disposed) return;
        const w = container.clientWidth || 320;
        const h = container.clientHeight || 320;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      });
      ro.observe(container);

      const handleContextLost = (e: Event) => e.preventDefault();
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

      const projectToScreen = (worldPos: THREE.Vector3, rect: DOMRect) => {
        const p = worldPos.clone().project(camera);
        return {
          x: ((p.x + 1) * 0.5) * rect.width,
          y: ((-p.y + 1) * 0.5) * rect.height,
        };
      };

      const finishQueuedSnapImmediately = () => {
        if (!activeTurn || moveQueue.length > 0) return;
        const committed = activeTurn.commitMove;
        for (const m of activeTurn.members) {
          rootGroup.attach(m);
          m.position.set(0, 0, 0);
          m.quaternion.identity();
        }
        pivotGroup.quaternion.identity();
        activeTurn = null;
        if (committed) {
          localState = applyPyraminxMove(localState, committed);
          syncColors(localState);
          onMoveCommittedRef.current?.(committed);
        } else {
          syncColors(localState);
        }
        isAnimatingRef.current = false;
        onQueueIdleRef.current?.();
      };

      const ALL_VERTICES: PyraminxVertex[] = ['U', 'L', 'R', 'B'];
      const PYRA_R = 2.65;

      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (dragState || isDraggingTurn || moveQueue.length > 0) return;
        if (activeTurn !== null) {
          finishQueuedSnapImmediately();
        }
        if (isAnimatingRef.current) return;

        rootGroup.updateMatrixWorld(true);
        camera.updateMatrixWorld(true);
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        ndc.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(interactiveMeshes, false);
        if (hits.length === 0) return;

        const hit = hits[0];
        const hitLocal = rootGroup.worldToLocal(hit.point.clone());
        let anchorCenter = hit.object.userData.pyraCenter as [number, number, number] | undefined;

        if (!anchorCenter) {
          // Clicked tiny dark seam between stickers — pick nearest sticker center
          let bestDist = Infinity;
          for (const st of stickerMeshes) {
            const d =
              (st.center[0] - hitLocal.x) ** 2 +
              (st.center[1] - hitLocal.y) ** 2 +
              (st.center[2] - hitLocal.z) ** 2;
            if (d < bestDist) {
              bestDist = d;
              anchorCenter = st.center;
            }
          }
        }
        if (!anchorCenter) return;

        dragState = {
          phase: 'pending',
          pointerId: e.pointerId,
          anchorCenter,
          hitWorld: hit.point.clone(),
          hitLocal,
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
          const maxAngle = Math.PI * 0.92;
          const nextAngle = Math.max(-maxAngle, Math.min(maxAngle, projPx * dragState.radPerPx));
          dragState.angle = nextAngle;
          pivotGroup.quaternion.setFromAxisAngle(dragState.axis, nextAngle);
          requestRender();
          return;
        }

        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        const dist = Math.hypot(dx, dy);
        if (dist < 6) return;

        const c = dragState.anchorCenter;
        // Identify whether the clicked triangle is a corner tip or 2-layer vertex section(s)
        const tipVertex = ALL_VERTICES.find((v) => {
          const ax = PYRA_VERTICES[v];
          return c[0] * ax[0] + c[1] * ax[1] + c[2] * ax[2] > 0.52 * PYRA_R;
        });

        const candidateSpecs: Array<{ vertex: PyraminxVertex; isTip: boolean }> = tipVertex
          ? [{ vertex: tipVertex, isTip: true }]
          : ALL_VERTICES.filter((v) => {
              const ax = PYRA_VERTICES[v];
              return c[0] * ax[0] + c[1] * ax[1] + c[2] * ax[2] > 0.02 * PYRA_R;
            }).map((vertex) => ({ vertex, isTip: false }));

        if (candidateSpecs.length === 0) {
          dragState = null;
          controls.enabled = true;
          return;
        }

        const rect = renderer.domElement.getBoundingClientRect();
        const origin2d = projectToScreen(dragState.hitWorld, rect);

        let bestCand: {
          vertex: PyraminxVertex;
          isTip: boolean;
          axis: THREE.Vector3;
          tangentX: number;
          tangentY: number;
          radPerPx: number;
          projPx: number;
        } | null = null;
        let bestAbsDot = -Infinity;

        for (const cand of candidateSpecs) {
          const axTuple = PYRA_VERTICES[cand.vertex];
          const axis = new THREE.Vector3(...axTuple).normalize();
          // Infinitesimal +angle rotation tangent around +axis: T = axis × hitLocal
          const tangentLocal = new THREE.Vector3().crossVectors(axis, dragState.hitLocal);
          const localLen = tangentLocal.length();
          if (localLen < 1e-4) continue;
          const tangentDir = tangentLocal.clone().normalize();
          const tip2d = projectToScreen(
            dragState.hitWorld.clone().addScaledVector(tangentDir, 0.5),
            rect
          );
          const vx = tip2d.x - origin2d.x;
          const vy = tip2d.y - origin2d.y;
          const vLen = Math.hypot(vx, vy);
          if (vLen < 1e-4) continue;
          const absDot = Math.abs(dx * vx + dy * vy) / (dist * vLen);
          if (absDot > bestAbsDot) {
            bestAbsDot = absDot;
            const tangentX = vx / vLen;
            const tangentY = vy / vLen;
            const rPerpWorld = Math.max(0.45, 0.84 * localLen);
            const radPerPx = Math.max(0.007, Math.min(0.032, 0.5 / (rPerpWorld * vLen)));
            bestCand = {
              vertex: cand.vertex,
              isTip: cand.isTip,
              axis,
              tangentX,
              tangentY,
              radPerPx,
              projPx: dx * tangentX + dy * tangentY,
            };
          }
        }

        if (!bestCand || bestAbsDot < 0.22) return;

        const spec = getPyraminxMoveSpec(
          (bestCand.isTip ? bestCand.vertex.toLowerCase() : bestCand.vertex) as PyraminxMove
        );
        const members = stickerMeshes
          .filter(
            (item) =>
              item.center[0] * spec.axis[0] +
                item.center[1] * spec.axis[1] +
                item.center[2] * spec.axis[2] >
              spec.threshold
          )
          .map((item) => item.mesh);

        pivotGroup.quaternion.identity();
        for (const m of members) pivotGroup.attach(m);

        const maxAngle = Math.PI * 0.92;
        const initAngle = Math.max(
          -maxAngle,
          Math.min(maxAngle, bestCand.projPx * bestCand.radPerPx)
        );

        dragState = {
          phase: 'turning',
          pointerId: dragState.pointerId,
          startX: dragState.startX,
          startY: dragState.startY,
          vertex: bestCand.vertex,
          isTip: bestCand.isTip,
          axis: bestCand.axis,
          tangentX: bestCand.tangentX,
          tangentY: bestCand.tangentY,
          radPerPx: bestCand.radPerPx,
          angle: initAngle,
          members,
        };
        isDraggingTurn = true;
        isAnimatingRef.current = true;
        pivotGroup.quaternion.setFromAxisAngle(bestCand.axis, initAngle);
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
          const cancel = e.type === 'pointercancel';
          const absAngle = Math.abs(finished.angle);
          const twoThirdsPi = (2 * Math.PI) / 3;
          let targetAngle = 0;
          let commitMove: PyraminxMove | null = null;

          if (!cancel && absAngle >= Math.PI * 0.10) {
            const positive = finished.angle >= 0;
            targetAngle = positive ? twoThirdsPi : -twoThirdsPi;
            const letter = finished.isTip ? finished.vertex.toLowerCase() : finished.vertex;
            // getPyraminxMoveSpec: positive (+2pi/3) = prime ('), negative (-2pi/3) = CW
            commitMove = (positive ? `${letter}'` : letter) as PyraminxMove;
          }

          const remainingRatio = Math.min(1, Math.abs(targetAngle - finished.angle) / twoThirdsPi);
          activeTurn = {
            commitMove,
            axis: finished.axis,
            startAngle: finished.angle,
            targetAngle,
            startTime: performance.now(),
            duration: Math.max(
              75,
              Math.round(Math.min(190, animDurationRef.current) * Math.max(0.35, remainingRatio))
            ),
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

      applyHint(hintMoveRef.current, false);
      if (!isSoftwareGl) renderer.compile(scene, camera);
      requestRender();

      apiRef.current = {
        enqueueMove(move) {
          moveQueue.push(move);
          requestRender();
        },
        resetCamera() {
          camera.position.copy(defaultCamPos);
          controls.target.set(0, 0.62, 0);
          controls.update();
          requestRender();
        },
        syncColors(next) {
          localState = next;
          syncColors(next);
        },
        setHintMove(move) {
          applyHint(move);
        },
      };

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        ro.disconnect();
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown, true);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerup', endFaceDrag);
        renderer.domElement.removeEventListener('pointercancel', endFaceDrag);
        if (activeHintGroup) {
          rootGroup.remove(activeHintGroup);
          disposeGroup(activeHintGroup);
        }
        controls.dispose();
        coreGeo.dispose();
        coreMat.dispose();
        stickerGeos.forEach((g) => g.dispose());
        matCache.forEach((m) => m.dispose());
        ringGeo.dispose();
        ringMat.dispose();
        envTex.dispose();
        renderer.dispose();
      };
    }, []);

    return (
      <div
        ref={mountRef}
        className="w-full h-[310px] sm:h-[360px] cursor-grab active:cursor-grabbing touch-none"
        aria-label="Interactive 3D Pyraminx Puzzle"
      />
    );
  }
);

Pyraminx3D.displayName = 'Pyraminx3D';
