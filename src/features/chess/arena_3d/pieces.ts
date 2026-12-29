import * as THREE from 'three';
import type { PieceSymbol } from 'chess.js';
import type { BoardMaterialLibrary } from './textures';

/**
 * Generates smooth, thick lathe-turned Staunton profiles with proper flat base at y = 0.
 */
function buildLathe(pts: Array<[number, number]>, segments = 32): THREE.LatheGeometry {
  const vecs = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

export interface SharedPieceGeometries {
  pawnBody: THREE.LatheGeometry;
  pawnHead: THREE.SphereGeometry;
  rookBody: THREE.LatheGeometry;
  rookTurretRing: THREE.TorusGeometry;
  rookMerlon: THREE.BoxGeometry;
  bishopBody: THREE.LatheGeometry;
  bishopHead: THREE.LatheGeometry;
  bishopFinial: THREE.SphereGeometry;
  queenBody: THREE.LatheGeometry;
  queenCrownBand: THREE.TorusGeometry;
  queenSpike: THREE.ConeGeometry;
  queenFinial: THREE.SphereGeometry;
  kingBody: THREE.LatheGeometry;
  kingCrownBand: THREE.TorusGeometry;
  kingCrossV: THREE.BoxGeometry;
  kingCrossH: THREE.BoxGeometry;
  knightBase: THREE.LatheGeometry;
  knightHead: THREE.ExtrudeGeometry;
  knightEar: THREE.ConeGeometry;
  knightManeSeg: THREE.BoxGeometry;
  knightEye: THREE.SphereGeometry;
  pieceShadowDisc: THREE.PlaneGeometry;
  baseRingPawn: THREE.TorusGeometry;
  baseRingStd: THREE.TorusGeometry;
  baseRingQueen: THREE.TorusGeometry;
  baseRingKing: THREE.TorusGeometry;
  collarRingPawn: THREE.TorusGeometry;
  futKnightHead: THREE.ExtrudeGeometry;
  futKnightMane: THREE.ExtrudeGeometry;
  futKnightEar: THREE.ExtrudeGeometry;
  futKnightCollar: THREE.TorusGeometry;
  futKnightBridle: THREE.BoxGeometry;
  bishopMiterBand: THREE.TorusGeometry;
  dispose: () => void;
}

/**
 * Builds shared procedural Staunton piece geometries once per scene.
 * Every piece sits flush at y = 0 and scales harmoniously inside a 1.0 x 1.0 world square.
 */
export function createSharedPieceGeometries(): SharedPieceGeometries {
  const pawnBody = buildLathe([
    [0.0, 0.0],
    [0.33, 0.0],
    [0.34, 0.05],
    [0.30, 0.12],
    [0.26, 0.19],
    [0.20, 0.25],
    [0.16, 0.34],
    [0.135, 0.46],
    [0.12, 0.54],
    [0.195, 0.57],
    [0.195, 0.61],
    [0.125, 0.64],
    [0.0, 0.65],
  ]);
  const pawnHead = new THREE.SphereGeometry(0.175, 24, 18);

  const rookBody = buildLathe([
    [0.0, 0.0],
    [0.36, 0.0],
    [0.37, 0.06],
    [0.33, 0.13],
    [0.28, 0.21],
    [0.22, 0.30],
    [0.19, 0.48],
    [0.18, 0.68],
    [0.24, 0.74],
    [0.285, 0.79],
    [0.285, 0.89],
    [0.22, 0.89],
    [0.22, 0.82],
    [0.0, 0.82],
  ]);
  const rookTurretRing = new THREE.TorusGeometry(0.275, 0.025, 10, 28);
  const rookMerlon = new THREE.BoxGeometry(0.125, 0.12, 0.085);

  const bishopBody = buildLathe([
    [0.0, 0.0],
    [0.355, 0.0],
    [0.365, 0.06],
    [0.32, 0.13],
    [0.27, 0.20],
    [0.21, 0.28],
    [0.165, 0.46],
    [0.135, 0.66],
    [0.225, 0.70],
    [0.23, 0.745],
    [0.14, 0.78],
    [0.0, 0.79],
  ]);
  const bishopHead = buildLathe([
    [0.0, 0.76],
    [0.14, 0.78],
    [0.21, 0.90],
    [0.19, 1.04],
    [0.12, 1.15],
    [0.04, 1.22],
    [0.0, 1.23],
  ]);
  const bishopFinial = new THREE.SphereGeometry(0.055, 16, 12);

  const queenBody = buildLathe([
    [0.0, 0.0],
    [0.385, 0.0],
    [0.395, 0.07],
    [0.35, 0.15],
    [0.295, 0.24],
    [0.23, 0.34],
    [0.185, 0.56],
    [0.155, 0.80],
    [0.25, 0.85],
    [0.255, 0.90],
    [0.17, 0.94],
    [0.21, 1.05],
    [0.285, 1.19],
    [0.25, 1.22],
    [0.18, 1.17],
    [0.0, 1.18],
  ]);
  const queenCrownBand = new THREE.TorusGeometry(0.265, 0.028, 10, 32);
  const queenSpike = new THREE.ConeGeometry(0.042, 0.11, 10);
  const queenFinial = new THREE.SphereGeometry(0.072, 18, 14);

  const kingBody = buildLathe([
    [0.0, 0.0],
    [0.40, 0.0],
    [0.41, 0.08],
    [0.365, 0.16],
    [0.305, 0.26],
    [0.24, 0.38],
    [0.195, 0.64],
    [0.165, 0.90],
    [0.265, 0.96],
    [0.27, 1.015],
    [0.18, 1.06],
    [0.225, 1.18],
    [0.295, 1.32],
    [0.26, 1.38],
    [0.18, 1.40],
    [0.09, 1.41],
    [0.0, 1.415],
  ]);
  const kingCrownBand = new THREE.TorusGeometry(0.275, 0.03, 10, 32);
  const kingCrossV = new THREE.BoxGeometry(0.075, 0.28, 0.068);
  const kingCrossH = new THREE.BoxGeometry(0.21, 0.068, 0.068);

  const knightBase = buildLathe([
    [0.0, 0.0],
    [0.36, 0.0],
    [0.37, 0.06],
    [0.33, 0.13],
    [0.28, 0.20],
    [0.245, 0.26],
    [0.225, 0.31],
    [0.0, 0.315],
  ]);

  // Sculpted carved horse-head silhouette (extruded with smooth bevels)
  const horseShape = new THREE.Shape();
  horseShape.moveTo(-0.18, 0.0);
  horseShape.bezierCurveTo(-0.22, 0.14, -0.21, 0.32, -0.17, 0.48); // back of neck
  horseShape.bezierCurveTo(-0.13, 0.62, -0.05, 0.72, 0.04, 0.76); // crest curve
  horseShape.lineTo(0.09, 0.81); // forehead base
  horseShape.lineTo(0.23, 0.70); // bridge of nose
  horseShape.lineTo(0.31, 0.56); // snout upper
  horseShape.quadraticCurveTo(0.33, 0.49, 0.27, 0.46); // muzzle tip
  horseShape.lineTo(0.16, 0.47); // lower lip
  horseShape.quadraticCurveTo(0.11, 0.44, 0.08, 0.49); // chin notch
  horseShape.bezierCurveTo(0.04, 0.40, 0.12, 0.26, 0.18, 0.12); // throat & chest
  horseShape.quadraticCurveTo(0.21, 0.05, 0.17, 0.0);
  horseShape.closePath();

  const knightHead = new THREE.ExtrudeGeometry(horseShape, {
    depth: 0.20,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.038,
    bevelSegments: 4,
    curveSegments: 16,
  });
  knightHead.translate(0, 0, -0.10);
  knightHead.computeVertexNormals();

  const knightEar = new THREE.ConeGeometry(0.042, 0.16, 8);
  const knightManeSeg = new THREE.BoxGeometry(0.095, 0.075, 0.09);
  const knightEye = new THREE.SphereGeometry(0.022, 10, 8);

  const pieceShadowDisc = new THREE.PlaneGeometry(0.92, 0.92);
  pieceShadowDisc.rotateX(-Math.PI / 2);

  const baseRingPawn = new THREE.TorusGeometry(0.328, 0.022, 10, 28);
  const baseRingStd = new THREE.TorusGeometry(0.356, 0.023, 10, 28);
  const baseRingQueen = new THREE.TorusGeometry(0.382, 0.024, 10, 32);
  const baseRingKing = new THREE.TorusGeometry(0.398, 0.025, 10, 32);
  const collarRingPawn = new THREE.TorusGeometry(0.188, 0.017, 10, 24);

  // --- Sculpted futuristic royal knight (refined equine brow, tapered muzzle, cohesive swept mane) ---
  const futHorseShape = new THREE.Shape();
  futHorseShape.moveTo(-0.185, 0.0);
  futHorseShape.bezierCurveTo(-0.265, 0.16, -0.255, 0.41, -0.16, 0.61); // graceful S-curve neck back
  futHorseShape.bezierCurveTo(-0.105, 0.75, -0.02, 0.84, 0.065, 0.835); // proud sculpted poll crest
  futHorseShape.quadraticCurveTo(0.115, 0.815, 0.145, 0.765); // refined brow ridge
  futHorseShape.bezierCurveTo(0.22, 0.695, 0.305, 0.61, 0.365, 0.54); // tapered equine nasal bridge
  futHorseShape.lineTo(0.425, 0.475); // crisp forward snout tip
  futHorseShape.quadraticCurveTo(0.44, 0.405, 0.355, 0.355); // clean nostril/muzzle undercut
  futHorseShape.lineTo(0.25, 0.382); // defined lower lip
  futHorseShape.quadraticCurveTo(0.155, 0.355, 0.115, 0.445); // deep jaw notch negative space
  futHorseShape.bezierCurveTo(0.035, 0.39, 0.125, 0.265, 0.235, 0.145); // arched chest profile
  futHorseShape.quadraticCurveTo(0.255, 0.045, 0.175, 0.0);
  futHorseShape.closePath();

  const futKnightHead = new THREE.ExtrudeGeometry(futHorseShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.046,
    bevelSize: 0.026,
    bevelSegments: 5,
    curveSegments: 24,
  });
  futKnightHead.translate(0, 0, -0.06);
  futKnightHead.computeVertexNormals();

  // Tighter, sleeker layered swept mane crest hugging the S-curve neck cleanly
  const futManeShape = new THREE.Shape();
  futManeShape.moveTo(-0.185, 0.06);
  futManeShape.lineTo(-0.275, 0.12);
  futManeShape.lineTo(-0.23, 0.17);
  futManeShape.lineTo(-0.32, 0.27);
  futManeShape.lineTo(-0.255, 0.33);
  futManeShape.lineTo(-0.325, 0.45);
  futManeShape.lineTo(-0.245, 0.50);
  futManeShape.lineTo(-0.285, 0.64);
  futManeShape.lineTo(-0.19, 0.685);
  futManeShape.quadraticCurveTo(-0.075, 0.855, 0.085, 0.885); // crisp forward-swept forelock
  futManeShape.quadraticCurveTo(0.12, 0.848, 0.045, 0.805);
  futManeShape.bezierCurveTo(-0.065, 0.735, -0.145, 0.58, -0.185, 0.365);
  futManeShape.bezierCurveTo(-0.215, 0.205, -0.205, 0.105, -0.16, 0.06);
  futManeShape.closePath();

  const futKnightMane = new THREE.ExtrudeGeometry(futManeShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.013,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 16,
  });
  futKnightMane.translate(0, 0, -0.021);
  futKnightMane.computeVertexNormals();

  // Sharper sculpted angular horse ears
  const futEarShape = new THREE.Shape();
  futEarShape.moveTo(-0.035, 0.0);
  futEarShape.quadraticCurveTo(-0.044, 0.088, -0.005, 0.182);
  futEarShape.lineTo(0.005, 0.182);
  futEarShape.quadraticCurveTo(0.042, 0.088, 0.035, 0.0);
  futEarShape.closePath();

  const futKnightEar = new THREE.ExtrudeGeometry(futEarShape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 12,
  });
  futKnightEar.translate(0, 0, -0.01);
  futKnightEar.computeVertexNormals();

  const futKnightCollar = new THREE.TorusGeometry(0.228, 0.024, 12, 32);
  const futKnightBridle = new THREE.BoxGeometry(0.125, 0.018, 0.216);
  const bishopMiterBand = new THREE.TorusGeometry(0.186, 0.014, 10, 32);

  return {
    pawnBody,
    pawnHead,
    rookBody,
    rookTurretRing,
    rookMerlon,
    bishopBody,
    bishopHead,
    bishopFinial,
    queenBody,
    queenCrownBand,
    queenSpike,
    queenFinial,
    kingBody,
    kingCrownBand,
    kingCrossV,
    kingCrossH,
    knightBase,
    knightHead,
    knightEar,
    knightManeSeg,
    knightEye,
    pieceShadowDisc,
    baseRingPawn,
    baseRingStd,
    baseRingQueen,
    baseRingKing,
    collarRingPawn,
    futKnightHead,
    futKnightMane,
    futKnightEar,
    futKnightCollar,
    futKnightBridle,
    bishopMiterBand,
    dispose: () => {
      pawnBody.dispose();
      pawnHead.dispose();
      rookBody.dispose();
      rookTurretRing.dispose();
      rookMerlon.dispose();
      bishopBody.dispose();
      bishopHead.dispose();
      bishopFinial.dispose();
      queenBody.dispose();
      queenCrownBand.dispose();
      queenSpike.dispose();
      queenFinial.dispose();
      kingBody.dispose();
      kingCrownBand.dispose();
      kingCrossV.dispose();
      kingCrossH.dispose();
      knightBase.dispose();
      knightHead.dispose();
      knightEar.dispose();
      knightManeSeg.dispose();
      knightEye.dispose();
      pieceShadowDisc.dispose();
      baseRingPawn.dispose();
      baseRingStd.dispose();
      baseRingQueen.dispose();
      baseRingKing.dispose();
      collarRingPawn.dispose();
      futKnightHead.dispose();
      futKnightMane.dispose();
      futKnightEar.dispose();
      futKnightCollar.dispose();
      futKnightBridle.dispose();
      bishopMiterBand.dispose();
    },
  };
}

function addShadowDisc(
  group: THREE.Group,
  geos: SharedPieceGeometries,
  mats: BoardMaterialLibrary
) {
  const mat = new THREE.MeshBasicMaterial({
    map: mats.contactShadowMap,
    transparent: true,
    opacity: mats.isFuturistic ? 0.72 : 0.36,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(geos.pieceShadowDisc, mat);
  disc.position.y = 0.004;
  disc.name = 'contact-shadow';
  disc.userData.disposeMat = true;
  group.add(disc);
}

function enableShadows(mesh: THREE.Mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
}

/**
 * Creates a composite multi-part 3D Staunton chess piece pivoted at bottom-center (y = 0).
 * White pieces face toward -Z (north); Black pieces face toward +Z (south).
 * Gold accents adorn Kings, Queens, Rooks, Bishop finials, and Knight mane crests
 * matching the reference screenshot closely.
 */
export function buildChessPieceGroup(
  type: PieceSymbol,
  color: 'w' | 'b',
  geos: SharedPieceGeometries,
  mats: BoardMaterialLibrary
): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = color === 'w' ? mats.whitePieceMat : mats.blackPieceMat;
  const isFut = Boolean(mats.isFuturistic);

  // In futuristic arena mode:
  // - White pieces wear gold accents & base rings.
  // - Black pieces wear electric-blue accents & base rings, EXCEPT the Black Queen
  //   which wears a gold crown matching the target arena reference!
  const accentMat =
    isFut && color === 'b' && mats.blueAccentMat ? mats.blueAccentMat : mats.goldMat;
  const crownMat =
    type === 'q' ? mats.goldMat : accentMat;
  const baseRingMat =
    isFut
      ? color === 'w'
        ? mats.whiteBaseRingMat ?? mats.goldMat
        : mats.blackBaseRingMat ?? accentMat
      : null;

  const addBaseRing = (geo: THREE.TorusGeometry, y = 0.032) => {
    if (!baseRingMat) return;
    const ring = new THREE.Mesh(geo, baseRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  };

  if (type === 'p') {
    const body = new THREE.Mesh(geos.pawnBody, bodyMat);
    enableShadows(body);
    group.add(body);

    const head = new THREE.Mesh(geos.pawnHead, bodyMat);
    head.position.y = 0.77;
    enableShadows(head);
    group.add(head);

    if (isFut) {
      const collar = new THREE.Mesh(geos.collarRingPawn, accentMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.59;
      group.add(collar);
      addBaseRing(geos.baseRingPawn, 0.028);
    }
  } else if (type === 'r') {
    const body = new THREE.Mesh(geos.rookBody, bodyMat);
    enableShadows(body);
    group.add(body);

    const ring = new THREE.Mesh(geos.rookTurretRing, accentMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.895;
    enableShadows(ring);
    group.add(ring);

    const merlonCount = 6;
    for (let i = 0; i < merlonCount; i++) {
      const ang = (i / merlonCount) * Math.PI * 2;
      const merlon = new THREE.Mesh(geos.rookMerlon, accentMat);
      merlon.position.set(Math.cos(ang) * 0.24, 0.94, Math.sin(ang) * 0.24);
      merlon.rotation.y = -ang + Math.PI / 2;
      enableShadows(merlon);
      group.add(merlon);
    }
    addBaseRing(geos.baseRingStd, 0.032);
  } else if (type === 'b') {
    const body = new THREE.Mesh(geos.bishopBody, bodyMat);
    enableShadows(body);
    group.add(body);

    const head = new THREE.Mesh(geos.bishopHead, bodyMat);
    enableShadows(head);
    group.add(head);

    const finial = new THREE.Mesh(geos.bishopFinial, accentMat);
    finial.position.y = 1.26;
    enableShadows(finial);
    group.add(finial);

    if (isFut) {
      const collar = new THREE.Mesh(geos.collarRingPawn, accentMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.72;
      collar.scale.setScalar(1.18);
      group.add(collar);

      // Diagonal miter groove/trim band so Bishop reads crisply from every angle
      const miter = new THREE.Mesh(geos.bishopMiterBand, accentMat);
      miter.position.y = 1.015;
      miter.rotation.set(Math.PI / 2 - 0.52, 0.14, 0);
      group.add(miter);

      addBaseRing(geos.baseRingStd, 0.032);
    }
  } else if (type === 'q') {
    const body = new THREE.Mesh(geos.queenBody, bodyMat);
    enableShadows(body);
    group.add(body);

    const band = new THREE.Mesh(geos.queenCrownBand, crownMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = isFut ? 1.195 : 1.21;
    if (isFut) band.scale.setScalar(1.03);
    enableShadows(band);
    group.add(band);

    const spikeCount = 8;
    for (let i = 0; i < spikeCount; i++) {
      const ang = (i / spikeCount) * Math.PI * 2;
      const spike = new THREE.Mesh(geos.queenSpike, crownMat);
      const r = isFut ? 0.272 : 0.255;
      spike.position.set(Math.cos(ang) * r, isFut ? 1.268 : 1.275, Math.sin(ang) * r);
      const tilt = isFut ? 0.30 : 0.22;
      spike.rotation.z = -Math.cos(ang) * tilt;
      spike.rotation.x = Math.sin(ang) * tilt;
      if (isFut) spike.scale.set(1.04, 1.24, 1.04);
      enableShadows(spike);
      group.add(spike);
    }

    const finial = new THREE.Mesh(geos.queenFinial, crownMat);
    finial.position.y = isFut ? 1.285 : 1.31;
    if (isFut) finial.scale.setScalar(0.92);
    enableShadows(finial);
    group.add(finial);

    addBaseRing(geos.baseRingQueen, 0.034);
  } else if (type === 'k') {
    const body = new THREE.Mesh(geos.kingBody, bodyMat);
    enableShadows(body);
    group.add(body);

    const band = new THREE.Mesh(geos.kingCrownBand, accentMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.36;
    if (isFut) band.scale.setScalar(1.045);
    enableShadows(band);
    group.add(band);

    if (isFut) {
      // Distinct royal orb pedestal beneath the cross so King towers unmistakably over Queen
      const seatOrb = new THREE.Mesh(geos.bishopFinial, accentMat);
      seatOrb.position.y = 1.435;
      seatOrb.scale.set(1.18, 0.92, 1.18);
      enableShadows(seatOrb);
      group.add(seatOrb);
    }

    const crossV = new THREE.Mesh(geos.kingCrossV, accentMat);
    crossV.position.y = isFut ? 1.59 : 1.54;
    if (isFut) crossV.scale.set(1.18, 1.18, 1.18);
    enableShadows(crossV);
    group.add(crossV);

    const crossH = new THREE.Mesh(geos.kingCrossH, accentMat);
    crossH.position.y = isFut ? 1.62 : 1.565;
    if (isFut) crossH.scale.set(1.22, 1.16, 1.16);
    enableShadows(crossH);
    group.add(crossH);

    addBaseRing(geos.baseRingKing, 0.036);
  } else if (type === 'n') {
    const base = new THREE.Mesh(geos.knightBase, bodyMat);
    enableShadows(base);
    group.add(base);

    const headGroup = new THREE.Group();
    headGroup.position.y = 0.28;

    if (isFut) {
      // Dramatic 3/4 forward-facing orientation (~45° off axis) reveals the full S-curve neck,
      // jutting muzzle, jaw notch, ears, and swept mane crest cleanly from the elevated camera!
      headGroup.rotation.y = color === 'w' ? Math.PI * 0.25 : -Math.PI * 0.75;

      const collar = new THREE.Mesh(geos.futKnightCollar, accentMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.035;
      enableShadows(collar);
      headGroup.add(collar);

      const head = new THREE.Mesh(geos.futKnightHead, bodyMat);
      enableShadows(head);
      headGroup.add(head);

      // Swept layered metallic mane crest hugging the deep curved neck
      const mane = new THREE.Mesh(geos.futKnightMane, accentMat);
      enableShadows(mane);
      headGroup.add(mane);

      // Twin sharp sculpted ears seated flush into the poll crest
      const earL = new THREE.Mesh(geos.futKnightEar, bodyMat);
      earL.position.set(0.048, 0.775, 0.064);
      earL.rotation.set(0.22, -0.22, -0.26);
      enableShadows(earL);
      headGroup.add(earL);

      const earR = new THREE.Mesh(geos.futKnightEar, bodyMat);
      earR.position.set(0.048, 0.775, -0.064);
      earR.rotation.set(-0.22, 0.22, -0.26);
      enableShadows(earR);
      headGroup.add(earR);

      // Refined slim metallic cheek/bridle trim accent wrapping tapered snout bridge
      const bridle = new THREE.Mesh(geos.futKnightBridle, accentMat);
      bridle.position.set(0.285, 0.49, 0);
      bridle.rotation.z = -0.84;
      enableShadows(bridle);
      headGroup.add(bridle);

      // Subtle recessed metallic eyes
      const eyeL = new THREE.Mesh(geos.knightEye, accentMat);
      eyeL.position.set(0.145, 0.655, 0.102);
      headGroup.add(eyeL);
      const eyeR = new THREE.Mesh(geos.knightEye, accentMat);
      eyeR.position.set(0.145, 0.655, -0.102);
      headGroup.add(eyeR);
    } else {
      // Classic wooden Staunton knight (unchanged for Two Player / Online Multiplayer boards)
      headGroup.rotation.y = color === 'w' ? Math.PI * 0.36 : -Math.PI * 0.64;

      const head = new THREE.Mesh(geos.knightHead, bodyMat);
      enableShadows(head);
      headGroup.add(head);

      const earL = new THREE.Mesh(geos.knightEar, bodyMat);
      earL.position.set(0.03, 0.85, 0.068);
      earL.rotation.set(0.18, 0, -0.22);
      enableShadows(earL);
      headGroup.add(earL);

      const earR = new THREE.Mesh(geos.knightEar, bodyMat);
      earR.position.set(0.03, 0.85, -0.068);
      earR.rotation.set(-0.18, 0, -0.22);
      enableShadows(earR);
      headGroup.add(earR);

      const manePositions: Array<[number, number, number]> = [
        [-0.21, 0.14, 0.15],
        [-0.215, 0.28, 0.12],
        [-0.20, 0.41, 0.08],
        [-0.16, 0.54, -0.08],
        [-0.095, 0.66, -0.30],
        [-0.015, 0.745, -0.58],
      ];
      for (const [mx, my, rotZ] of manePositions) {
        const seg = new THREE.Mesh(geos.knightManeSeg, accentMat);
        seg.position.set(mx, my, 0);
        seg.rotation.z = rotZ;
        enableShadows(seg);
        headGroup.add(seg);
      }

      const eyeL = new THREE.Mesh(geos.knightEye, accentMat);
      eyeL.position.set(0.12, 0.64, 0.135);
      headGroup.add(eyeL);
      const eyeR = new THREE.Mesh(geos.knightEye, accentMat);
      eyeR.position.set(0.12, 0.64, -0.135);
      headGroup.add(eyeR);
    }

    group.add(headGroup);
    addBaseRing(geos.baseRingStd, 0.032);
  }

  addShadowDisc(group, geos, mats);
  group.userData.type = type;
  group.userData.color = color;
  return group;
}
