import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createBoardMaterialLibrary } from '../arena_3d/textures';
import { buildChessPieceGroup, createSharedPieceGeometries } from '../arena_3d/pieces';
import passPlayHero from '@/src/assets/images/pass_play_hero.jpg';

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 232, 178, 1)');
  grad.addColorStop(0.35, 'rgba(255, 198, 110, 0.55)');
  grad.addColorStop(1, 'rgba(255, 180, 90, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGlowRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(255, 214, 130, 0.52)');
  grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.16)');
  grad.addColorStop(1, 'rgba(10, 18, 48, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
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

export const WaitingChessDiorama3D: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallback(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x060b21, 0);

    const width = Math.max(200, container.clientWidth || 320);
    const height = Math.max(180, container.clientHeight || 228);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x060b21, 0.145);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    const baseTarget = new THREE.Vector3(0.0, 0.72, -0.05);
    camera.position.set(-0.35, 1.38, 4.35);
    camera.lookAt(baseTarget);

    // Warm golden key + cool navy/cyan studio rim lighting matching the reference artwork
    const hemiLight = new THREE.HemisphereLight(0x6e98d8, 0x3b2416, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffd28d, 2.75);
    keyLight.position.set(-3.4, 3.8, 2.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 14;
      const d = 3.2;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
      keyLight.shadow.radius = 3;
    }
    scene.add(keyLight);

    const warmFill = new THREE.PointLight(0xffb454, 4.5, 9, 2);
    warmFill.position.set(-2.3, 2.0, 1.7);
    scene.add(warmFill);

    const coolRim = new THREE.DirectionalLight(0x52c7ff, 1.45);
    coolRim.position.set(3.2, 2.2, -2.5);
    scene.add(coolRim);

    const backAccent = new THREE.PointLight(0x6d5dfc, 2.8, 11, 2);
    backAccent.position.set(1.8, 1.7, -3.2);
    scene.add(backAccent);

    // Reuse exact procedural Staunton geometries & wood material library from 3D Wood Chess
    const maxAniso = isSoftwareGl ? 1 : Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    const mats = createBoardMaterialLibrary(maxAniso);
    const pieceGeos = createSharedPieceGeometries();

    // Slightly warmer ivory tone so pieces glow warmly like the reference mockup
    const ivoryMat = mats.whitePieceMat.clone();
    ivoryMat.color.set(0xfff0d4);
    ivoryMat.roughness = 0.30;
    ivoryMat.clearcoat = 0.55;
    ivoryMat.clearcoatRoughness = 0.20;

    const ebonyMat = mats.blackPieceMat.clone();
    ebonyMat.color.set(0x3a2d25);
    ebonyMat.roughness = 0.32;
    ebonyMat.clearcoat = 0.5;
    ebonyMat.clearcoatRoughness = 0.24;

    const heroMats = {
      ...mats,
      whitePieceMat: ivoryMat,
      blackPieceMat: ebonyMat,
    };

    const stage = new THREE.Group();
    scene.add(stage);

    // Build close-up wooden chessboard patch (5x5 squares) with bevelled walnut base
    const disposables: Array<{ dispose: () => void }> = [];
    const tileGeo = new THREE.BoxGeometry(1, 0.14, 1);
    disposables.push(tileGeo);

    const boardGroup = new THREE.Group();
    const span = 5;
    const half = (span - 1) / 2;
    for (let r = 0; r < span; r++) {
      for (let f = 0; f < span; f++) {
        const isLight = (r + f) % 2 === 0;
        const pool = isLight ? mats.lightSquareMats : mats.darkSquareMats;
        const mat = pool[(r * 3 + f * 5) % pool.length];
        const sq = new THREE.Mesh(tileGeo, mat);
        sq.position.set(f - half, -0.07, r - half);
        sq.receiveShadow = !isSoftwareGl;
        boardGroup.add(sq);
      }
    }

    const slabGeo = new THREE.BoxGeometry(5.55, 0.28, 5.55);
    disposables.push(slabGeo);
    const slab = new THREE.Mesh(slabGeo, mats.frameMat);
    slab.position.set(0, -0.25, 0);
    slab.receiveShadow = !isSoftwareGl;
    boardGroup.add(slab);

    const trimGeo = new THREE.BoxGeometry(5.72, 0.08, 5.72);
    disposables.push(trimGeo);
    const trim = new THREE.Mesh(trimGeo, mats.frameMatVert);
    trim.position.set(0, -0.37, 0);
    boardGroup.add(trim);
    stage.add(boardGroup);

    // Subtle glowing radial halo on the board under the ivory King
    const glowTex = createGlowRingTexture();
    disposables.push(glowTex);
    const glowGeo = new THREE.PlaneGeometry(2.15, 2.15);
    disposables.push(glowGeo);
    const glowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    disposables.push(glowMat);
    const kingHalo = new THREE.Mesh(glowGeo, glowMat);
    kingHalo.rotation.x = -Math.PI / 2;
    kingHalo.position.set(-0.02, 0.008, 0.42);
    stage.add(kingHalo);

    // Hero pieces matching the 2nd reference image:
    // 1. Center front: Ivory King
    const kingGroup = buildChessPieceGroup('k', 'w', pieceGeos, heroMats);
    kingGroup.scale.setScalar(1.08);
    kingGroup.position.set(-0.02, 0, 0.42);
    stage.add(kingGroup);

    // 2. Left behind: Dark Pawn
    const pawnGroup = buildChessPieceGroup('p', 'b', pieceGeos, heroMats);
    pawnGroup.scale.setScalar(1.02);
    pawnGroup.position.set(-1.02, 0, -0.36);
    stage.add(pawnGroup);

    // 3. Right behind: Ivory Knight in profile
    const knightGroup = buildChessPieceGroup('n', 'w', pieceGeos, heroMats);
    knightGroup.scale.setScalar(1.02);
    knightGroup.position.set(0.95, 0, -0.34);
    knightGroup.rotation.y = Math.PI * 0.12;
    stage.add(knightGroup);

    // 4. Distant silhouetted Dark King in the background fog for depth
    const silhouetteMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1530,
      roughness: 0.85,
      metalness: 0.05,
    });
    disposables.push(silhouetteMat);
    const backKing = buildChessPieceGroup('k', 'b', pieceGeos, {
      ...heroMats,
      blackPieceMat: silhouetteMat,
      goldMat: silhouetteMat,
    });
    backKing.scale.setScalar(1.18);
    backKing.position.set(1.65, 0, -2.55);
    stage.add(backKing);

    // Soft warm volumetric light beam cone coming from upper-left
    const beamGeo = new THREE.ConeGeometry(2.55, 6.4, 28, 1, true);
    disposables.push(beamGeo);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffc66d,
      transparent: true,
      opacity: 0.065,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    disposables.push(beamMat);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(-1.75, 2.25, -0.2);
    beam.rotation.z = -0.58;
    beam.rotation.x = 0.14;
    scene.add(beam);

    // Floating golden dust motes drifting lazily through the warm beam
    const moteCount = 46;
    const motePositions = new Float32Array(moteCount * 3);
    const moteSpeeds = new Float32Array(moteCount);
    const motePhases = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 4.8;
      motePositions[i * 3 + 1] = 0.15 + Math.random() * 2.4;
      motePositions[i * 3 + 2] = -1.6 + Math.random() * 2.8;
      moteSpeeds[i] = 0.09 + Math.random() * 0.14;
      motePhases[i] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    disposables.push(moteGeo);

    const moteTex = createSoftParticleTexture();
    disposables.push(moteTex);
    const moteMat = new THREE.PointsMaterial({
      map: moteTex,
      size: 0.13,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    disposables.push(moteMat);
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    // Gentle interactive drag/hover parallax
    let targetYaw = 0;
    let targetPitch = 0;
    let currentYaw = 0;
    let currentPitch = 0;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        targetYaw = THREE.MathUtils.clamp(targetYaw + dx * 0.008, -0.58, 0.58);
        targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.004, -0.22, 0.3);
      } else if (e.pointerType === 'mouse') {
        const rect = container.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        targetYaw = nx * 0.32;
        targetPitch = ny * 0.14;
      }
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onPointerLeave = () => {
      dragging = false;
      targetYaw = 0;
      targetPitch = 0;
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointerleave', onPointerLeave);

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(160, Math.round(entry.contentRect.width));
      const h = Math.max(160, Math.round(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    // Render loop with crisp entrance settle + cool ambient waiting animations
    const clock = new THREE.Clock();
    let elapsed = 0;
    let rafId = 0;

    const easeOutBack = (t: number) => {
      const c1 = 1.15;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    };

    const renderFrame = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      if (!dragging) {
        targetYaw *= 0.985;
        targetPitch *= 0.985;
      }
      currentYaw += (targetYaw - currentYaw) * 0.08;
      currentPitch += (targetPitch - currentPitch) * 0.08;

      if (!reducedMotion) {
        // Entrance drop settle (first 0.9s)
        const pKing = Math.min(1, elapsed / 0.72);
        const pPawn = Math.min(1, Math.max(0, (elapsed - 0.1) / 0.68));
        const pKnight = Math.min(1, Math.max(0, (elapsed - 0.18) / 0.72));
        kingGroup.position.y = (1 - easeOutBack(pKing)) * 0.52;
        pawnGroup.position.y = (1 - easeOutBack(pPawn)) * 0.42;
        knightGroup.position.y = (1 - easeOutBack(pKnight)) * 0.48;

        // Subtle knight head swivel & living presence
        knightGroup.rotation.y = Math.PI * 0.12 + Math.sin(elapsed * 0.95) * 0.14;
        kingGroup.rotation.y = Math.sin(elapsed * 0.55) * 0.08;

        // Gentle breathing sway of stage & camera
        const orbitAngle = Math.sin(elapsed * 0.48) * 0.28 + currentYaw;
        const camY = 1.38 + Math.sin(elapsed * 0.62) * 0.09 + currentPitch;
        const camDist = 4.32 + Math.cos(elapsed * 0.42) * 0.12;
        camera.position.set(
          Math.sin(orbitAngle) * camDist - 0.12,
          THREE.MathUtils.clamp(camY, 0.92, 2.3),
          Math.cos(orbitAngle) * camDist
        );
        camera.lookAt(baseTarget);

        // Pulsing warm halo under King + subtle warm light shimmer
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 1.9);
        glowMat.opacity = 0.46 + pulse * 0.34;
        const haloScale = 0.94 + pulse * 0.13;
        kingHalo.scale.set(haloScale, haloScale, 1);
        warmFill.intensity = 4.2 + pulse * 1.1;
        beamMat.opacity = 0.052 + pulse * 0.024;

        // Floating golden dust motes
        const posAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < moteCount; i++) {
          let y = posAttr.getY(i) + moteSpeeds[i] * dt;
          let x = posAttr.getX(i) + Math.sin(elapsed * 0.9 + motePhases[i]) * 0.04 * dt;
          if (y > 2.6) {
            y = 0.12;
            x = (Math.random() - 0.5) * 4.6;
          }
          posAttr.setXYZ(i, x, y, posAttr.getZ(i));
        }
        posAttr.needsUpdate = true;
      } else {
        camera.position.set(Math.sin(currentYaw) * 4.25 - 0.18, 1.38 + currentPitch, Math.cos(currentYaw) * 4.25);
        camera.lookAt(baseTarget);
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);

      ivoryMat.dispose();
      ebonyMat.dispose();
      pieceGeos.dispose();
      mats.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallback) {
    return (
      <div className="relative w-full max-w-[340px] h-[220px] mx-auto rounded-3xl overflow-hidden border border-indigo-400/20">
        <img
          src={passPlayHero}
          alt="Ivory king, ivory knight, and dark pawn on a wooden chessboard"
          className="w-full h-full object-cover object-center"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060B21] via-transparent to-[#060B21]/25" />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      aria-label="Animated 3D chess diorama waiting for opponent"
      className="relative w-full max-w-[360px] h-[228px] sm:h-[248px] mx-auto rounded-3xl overflow-hidden cursor-grab active:cursor-grabbing touch-none select-none bg-[radial-gradient(ellipse_at_22%_18%,rgba(255,190,98,0.16),rgba(10,20,52,0.58)_46%,rgba(6,11,33,0.94)_85%)]"
    >
      {/* Soft edge fade seamlessly blending the 3D scene into the waiting room background */}
      <div className="pointer-events-none absolute inset-0 z-10 shadow-[inset_0_0_38px_18px_#070B21]" />
    </div>
  );
};
