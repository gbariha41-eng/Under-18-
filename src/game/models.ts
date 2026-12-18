import * as THREE from 'three';
import { OUTFIT_CATALOG } from './data';
import { ProceduralTexturePack } from './textures';
import { CharacterConfig, PlayerStance, VehicleSpec, WeaponSpec } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  animate: (dt: number, speed: number, stance: PlayerStance, isAiming: boolean, elapsed: number) => void;
}

// Cached organic human silhouette geometries so multiple NPCs share GPU buffers
let cachedTorsoMale: THREE.LatheGeometry | null = null;
let cachedTorsoFemale: THREE.LatheGeometry | null = null;
let cachedHeadGeo: THREE.LatheGeometry | null = null;
let cachedVestGeo: THREE.ExtrudeGeometry | null = null;

function getTorsoGeometry(isFemale: boolean): THREE.LatheGeometry {
  if (isFemale && cachedTorsoFemale) return cachedTorsoFemale;
  if (!isFemale && cachedTorsoMale) return cachedTorsoMale;

  const pts = isFemale
    ? [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.14, 0.02),
        new THREE.Vector2(0.155, 0.1), // hips
        new THREE.Vector2(0.12, 0.24), // slim waist
        new THREE.Vector2(0.15, 0.4), // ribcage
        new THREE.Vector2(0.165, 0.52), // upper chest
        new THREE.Vector2(0.11, 0.59), // collarbone
        new THREE.Vector2(0.055, 0.62), // neck base
        new THREE.Vector2(0.0, 0.62),
      ]
    : [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.145, 0.02),
        new THREE.Vector2(0.15, 0.1), // pelvis
        new THREE.Vector2(0.142, 0.24), // waist
        new THREE.Vector2(0.175, 0.4), // lats/ribs
        new THREE.Vector2(0.195, 0.53), // broad chest
        new THREE.Vector2(0.13, 0.59), // trapezius
        new THREE.Vector2(0.062, 0.62), // neck base
        new THREE.Vector2(0.0, 0.62),
      ];
  const geo = new THREE.LatheGeometry(pts, 18);
  // Slightly flatten front-to-back for human anatomical cross-section
  geo.scale(1.18, 1.0, 0.72);
  geo.computeVertexNormals();
  if (isFemale) cachedTorsoFemale = geo;
  else cachedTorsoMale = geo;
  return geo;
}

function getHeadGeometry(): THREE.LatheGeometry {
  if (cachedHeadGeo) return cachedHeadGeo;
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.055, 0.02), // chin base
    new THREE.Vector2(0.095, 0.07), // jaw
    new THREE.Vector2(0.106, 0.14), // cheekbones
    new THREE.Vector2(0.108, 0.21), // brow/temples
    new THREE.Vector2(0.094, 0.27), // forehead
    new THREE.Vector2(0.052, 0.305), // crown
    new THREE.Vector2(0.0, 0.315),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.scale(0.92, 1.0, 1.06);
  geo.computeVertexNormals();
  cachedHeadGeo = geo;
  return geo;
}

function getPlateCarrierGeometry(): THREE.ExtrudeGeometry {
  if (cachedVestGeo) return cachedVestGeo;
  const shape = new THREE.Shape();
  shape.moveTo(-0.14, 0);
  shape.lineTo(0.14, 0);
  shape.lineTo(0.155, 0.24);
  shape.lineTo(0.11, 0.36);
  shape.lineTo(-0.11, 0.36);
  shape.lineTo(-0.155, 0.24);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.23,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -0.115);
  geo.computeVertexNormals();
  cachedVestGeo = geo;
  return geo;
}

export function createCharacterRig(
  config: CharacterConfig,
  role: 'player' | 'enemy' | 'ally' | 'boss' | 'zombie',
  textures: ProceduralTexturePack
): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const outfit = OUTFIT_CATALOG.find((o) => o.id === config.outfitId) || OUTFIT_CATALOG[0];
  const isFemale = config.gender === 'female' && role === 'player';
  const scaleMult = role === 'boss' ? 1.28 : 1.0;

  let primaryHex = outfit.primaryColor;
  let secondaryHex = outfit.secondaryColor;
  let skinHex = config.skinTone;

  if (role === 'enemy') {
    primaryHex = '#4a2323';
    secondaryHex = '#23262d';
    skinHex = '#c89a7a';
  } else if (role === 'ally') {
    primaryHex = '#1e3a8a';
    secondaryHex = '#1e293b';
  } else if (role === 'boss') {
    primaryHex = '#3b0d0c';
    secondaryHex = '#18181b';
  } else if (role === 'zombie') {
    primaryHex = '#374435';
    secondaryHex = '#292524';
    skinHex = '#6c8d64';
  }

  // Physically-calibrated PBR materials with woven fabric & organic skin sheen
  const fabricMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    map: textures.tacticalFabric,
    roughness: 0.84,
    metalness: 0.04,
    sheen: 0.35,
    sheenRoughness: 0.75,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: secondaryHex,
    map: textures.brushedMetal,
    roughness: 0.36,
    metalness: 0.58,
  });
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinHex,
    map: textures.skinDetail,
    roughness: 0.64,
    metalness: 0.0,
    sheen: 0.22,
    sheenColor: new THREE.Color(0xffb49a),
  });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.48, metalness: 0.15 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.65, metalness: 0.1 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x26231f, roughness: 0.6, metalness: 0.25 });

  // Pelvis & Tactical Gun Belt
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.y = 0.88;
  bodyPivot.add(pelvisGroup);

  const pelvisMesh = new THREE.Mesh(
    new THREE.SphereGeometry(isFemale ? 0.175 : 0.17, 16, 12),
    fabricMat
  );
  pelvisMesh.scale.set(1.15, 0.78, 0.8);
  pelvisMesh.castShadow = true;
  pelvisGroup.add(pelvisMesh);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.165 : 0.175, isFemale ? 0.17 : 0.18, 0.07, 16),
    beltMat
  );
  belt.scale.set(1.15, 1, 0.82);
  belt.position.y = 0.06;
  pelvisGroup.add(belt);

  // Belt Magazine Pouches
  [-0.16, 0.16].forEach((px) => {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.07), armorMat);
    pouch.position.set(px, 0.05, 0.11);
    pelvisGroup.add(pouch);
  });

  // Upper Torso Pivot (for breathing & upper-body lean)
  const upperTorso = new THREE.Group();
  upperTorso.position.y = 0.92;
  bodyPivot.add(upperTorso);

  const torsoMesh = new THREE.Mesh(getTorsoGeometry(isFemale), fabricMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  upperTorso.add(torsoMesh);

  // Plate Carrier Tactical Vest + Hydration Pack + Radio Antenna
  if (role !== 'zombie') {
    const vest = new THREE.Mesh(getPlateCarrierGeometry(), armorMat);
    vest.position.set(0, 0.16, 0);
    vest.scale.set(isFemale ? 0.9 : 1.0, 1.0, 1.0);
    vest.castShadow = true;
    upperTorso.add(vest);

    // Chest MOLLE triple mag pouches
    for (let m = -1; m <= 1; m++) {
      const magPouch = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.12, 0.045), beltMat);
      magPouch.position.set(m * 0.075, 0.27, 0.155);
      upperTorso.add(magPouch);
    }

    // Tactical Backpack
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.12), beltMat);
    pack.position.set(0, 0.34, -0.18);
    pack.castShadow = true;
    upperTorso.add(pack);

    // Shoulder Radio Antenna
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.26, 6), bootMat);
    antenna.position.set(-0.15, 0.62, -0.12);
    upperTorso.add(antenna);
  }

  // Boss heavy pauldrons & ballistic collar
  if (role === 'boss') {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 18), armorMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.56;
    upperTorso.add(collar);
  }

  // Anatomical Neck + Sculpted Head & Facial Features
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.14, 14), skinMat);
  neck.position.set(0, 0.63, 0.01);
  neck.castShadow = true;
  upperTorso.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.68, 0.01);
  upperTorso.add(headPivot);

  const cranium = new THREE.Mesh(getHeadGeometry(), skinMat);
  cranium.castShadow = true;
  headPivot.add(cranium);

  // Nose bridge & tip
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.065, 6), skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.135, 0.115);
  headPivot.add(nose);

  // Sculpted Ears
  [-0.098, 0.098].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), skinMat);
    ear.scale.set(0.42, 1.15, 0.72);
    ear.position.set(ex, 0.155, -0.005);
    headPivot.add(ear);
  });

  // Realistic Eyes (Sclera + Iris + Pupil) + Eyebrows
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 });
  const irisColor = role === 'zombie' ? 0x84cc16 : role === 'enemy' ? 0x7f1d1d : 0x3b82f6;
  const irisMat = new THREE.MeshStandardMaterial({
    color: irisColor,
    roughness: 0.18,
    emissive: role === 'zombie' ? 0x4d7c0f : 0x000000,
    emissiveIntensity: role === 'zombie' ? 0.6 : 0,
  });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.1 });
  const hairMat = new THREE.MeshStandardMaterial({ color: config.hairColor, roughness: 0.82 });

  [-0.036, 0.036].forEach((eyeX) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), scleraMat);
    sclera.scale.set(1.1, 0.85, 0.6);
    sclera.position.set(eyeX, 0.17, 0.096);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), irisMat);
    iris.position.set(eyeX, 0.17, 0.105);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 6, 6), pupilMat);
    pupil.position.set(eyeX, 0.17, 0.109);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.009, 0.015), hairMat);
    brow.position.set(eyeX, 0.195, 0.103);
    brow.rotation.z = eyeX < 0 ? -0.08 : 0.08;
    headPivot.add(sclera, iris, pupil, brow);
  });

  // Mouth / Lips
  const lips = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.011, 0.014),
    new THREE.MeshStandardMaterial({ color: role === 'zombie' ? 0x3f4d3b : 0x9f5f58, roughness: 0.6 })
  );
  lips.position.set(0, 0.075, 0.098);
  headPivot.add(lips);

  // Hair / Ballistic Helmet + NVG Mount / Tactical Goggles
  if (role === 'player') {
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.114, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairCap.scale.set(0.95, 0.96, 1.07);
    hairCap.position.set(0, 0.195, -0.006);
    headPivot.add(hairCap);

    if (config.hairStyle === 'ponytail' || isFemale) {
      const ponytail = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.14, 6, 10), hairMat);
      ponytail.position.set(0, 0.15, -0.125);
      ponytail.rotation.x = 0.45;
      headPivot.add(ponytail);
    } else if (config.hairStyle === 'slick_back') {
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.14), hairMat);
      crest.position.set(0, 0.29, 0.01);
      headPivot.add(crest);
    }

    // Tactical ballistic sunglasses on stealth / operator presets
    if (config.facePreset === 'stealth' || config.facePreset === 'operator') {
      const shades = new THREE.Mesh(
        new THREE.BoxGeometry(0.145, 0.032, 0.035),
        new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.85, clearcoat: 1 })
      );
      shades.position.set(0, 0.172, 0.106);
      headPivot.add(shades);
    }
  } else if (role !== 'zombie') {
    // Ops-Core FAST Tactical Helmet + Ear Pro + NVG Shroud
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      armorMat
    );
    helmet.scale.set(0.98, 0.98, 1.1);
    helmet.position.set(0, 0.19, -0.005);
    helmet.castShadow = true;
    headPivot.add(helmet);

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.025), bootMat);
    shroud.position.set(0, 0.245, 0.125);
    headPivot.add(shroud);

    [-0.12, 0.12].forEach((hx) => {
      const earCup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.03, 12), bootMat);
      earCup.rotation.z = Math.PI / 2;
      earCup.position.set(hx, 0.155, 0);
      headPivot.add(earCup);
    });

    if (role === 'boss') {
      const visor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.124, 0.124, 0.11, 14, 1, true, -Math.PI * 0.35, Math.PI * 0.7),
        new THREE.MeshPhysicalMaterial({
          color: 0xef4444,
          emissive: 0x991b1b,
          emissiveIntensity: 0.5,
          roughness: 0.15,
          metalness: 0.7,
        })
      );
      visor.position.set(0, 0.155, 0.01);
      headPivot.add(visor);
    }
  }

  // Multi-Jointed Arms (Deltoid -> Upper Arm -> Elbow -> Forearm -> Tactical Glove & Fingers)
  const shoulderX = isFemale ? 0.215 : 0.245;
  const buildArm = (side: -1 | 1) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * shoulderX, 0.52, 0);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), fabricMat);
    shoulderPivot.add(deltoid);

    if (role === 'boss') {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), armorMat);
      pauldron.rotation.z = -side * 0.6;
      pauldron.position.set(side * 0.02, 0.02, 0);
      shoulderPivot.add(pauldron);
    }

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.19, 6, 12), fabricMat);
    upperArm.position.y = -0.13;
    upperArm.castShadow = true;
    shoulderPivot.add(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.26, 0);
    shoulderPivot.add(elbowPivot);

    const elbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), armorMat);
    elbowPivot.add(elbowPad);

    const forearmMat = role === 'zombie' ? skinMat : fabricMat;
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.036, 0.23, 12), forearmMat);
    forearm.position.y = -0.12;
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const wristPivot = new THREE.Group();
    wristPivot.position.set(0, -0.25, 0);
    elbowPivot.add(wristPivot);

    const handMat = role === 'zombie' ? skinMat : gloveMat;
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.035), handMat);
    palm.position.y = -0.03;
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.028), handMat);
    fingers.position.set(0, -0.075, 0.015);
    fingers.rotation.x = 0.4;
    wristPivot.add(palm, fingers);

    upperTorso.add(shoulderPivot);
    return { shoulderPivot, elbowPivot, wristPivot };
  };

  const leftArmRig = buildArm(-1);
  const rightArmRig = buildArm(1);

  // Detailed 3D Rifle / Carbine held by Right Hand
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.05, 0.05);
  if (role !== 'zombie') {
    const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.32, metalness: 0.85 });
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.1, 0.22), bootMat);
    stock.position.set(0, -0.01, -0.12);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.085, 0.32), gunMetal);
    receiver.position.set(0, 0.01, 0.12);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.065, 0.24), armorMat);
    handguard.position.set(0, 0.015, 0.38);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.24, 10), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.022, 0.56);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.058), gunMetal);
    mag.position.set(0, -0.07, 0.16);
    mag.rotation.x = 0.22;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.09), bootMat);
    optic.position.set(0, 0.068, 0.12);
    weaponMount.add(stock, receiver, handguard, barrel, mag, optic);
  }
  rightArmRig.wristPivot.add(weaponMount);

  // Multi-Jointed Legs (Hip -> Sculpted Thigh -> Knee Pad & Joint -> Calf -> Laced Combat Boot)
  const hipX = isFemale ? 0.105 : 0.115;
  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * hipX, 0.85, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.066, 0.38, 14), fabricMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    hipPivot.add(thigh);

    // Tactical drop-leg pistol holster on right thigh
    if (side === 1 && role !== 'zombie') {
      const holster = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.095), beltMat);
      holster.position.set(0.078, -0.18, 0.01);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.01, 6, 14), beltMat);
      strap.rotation.x = Math.PI / 2;
      strap.position.y = -0.16;
      hipPivot.add(holster, strap);
    }

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.4, 0);
    hipPivot.add(kneePivot);

    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 10), fabricMat);
    kneePivot.add(kneeJoint);

    if (role !== 'zombie') {
      const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.1, 0.045), armorMat);
      kneePad.position.set(0, 0, 0.056);
      kneePivot.add(kneePad);
    }

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.048, 0.34, 14), fabricMat);
    calf.position.y = -0.18;
    calf.castShadow = true;
    kneePivot.add(calf);

    // Combat Boot (Ankle shaft + sole + toe box)
    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.052, 0.14, 12), bootMat);
    bootShaft.position.set(0, -0.35, 0);
    const bootFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.11, 6, 10), bootMat);
    bootFoot.rotation.x = Math.PI / 2;
    bootFoot.scale.set(1.05, 1.0, 0.72);
    bootFoot.position.set(0, -0.415, 0.045);
    bootFoot.castShadow = true;
    kneePivot.add(bootShaft, bootFoot);

    bodyPivot.add(hipPivot);
    return { hipPivot, kneePivot };
  };

  const leftLegRig = buildLeg(-1);
  const rightLegRig = buildLeg(1);

  // Ground Contact Shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  root.scale.setScalar(scaleMult);

  const animate = (dt: number, speed: number, stance: PlayerStance, isAiming: boolean, elapsed: number) => {
    const isMoving = speed > 0.35;
    const breath = Math.sin(elapsed * 2.3) * 0.012;

    if (stance === 'swim') {
      bodyPivot.scale.y = THREE.MathUtils.damp(bodyPivot.scale.y, 1.0, 10, dt);
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 1.25, 10, dt);
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, 0.35, 10, dt);
      const stroke = Math.sin(elapsed * 6);
      leftArmRig.shoulderPivot.rotation.x = stroke * 0.9 - 1.4;
      rightArmRig.shoulderPivot.rotation.x = -stroke * 0.9 - 1.4;
      leftArmRig.elbowPivot.rotation.x = -0.35;
      rightArmRig.elbowPivot.rotation.x = -0.35;
      leftLegRig.hipPivot.rotation.x = -stroke * 0.45;
      rightLegRig.hipPivot.rotation.x = stroke * 0.45;
      leftLegRig.kneePivot.rotation.x = 0.25;
      rightLegRig.kneePivot.rotation.x = 0.25;
      return;
    }

    if (stance === 'prone') {
      bodyPivot.scale.y = THREE.MathUtils.damp(bodyPivot.scale.y, 1.0, 12, dt);
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 1.42, 12, dt);
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, 0.2, 12, dt);
      const crawl = isMoving ? Math.sin(elapsed * 7) * 0.35 : 0;
      leftArmRig.shoulderPivot.rotation.x = -1.6 + crawl;
      rightArmRig.shoulderPivot.rotation.x = -1.6 - crawl;
      leftArmRig.elbowPivot.rotation.x = -0.7;
      rightArmRig.elbowPivot.rotation.x = -0.7;
      leftLegRig.hipPivot.rotation.x = -crawl * 0.4;
      rightLegRig.hipPivot.rotation.x = crawl * 0.4;
      leftLegRig.kneePivot.rotation.x = 0.15;
      rightLegRig.kneePivot.rotation.x = 0.15;
      return;
    }

    bodyPivot.scale.y = THREE.MathUtils.damp(bodyPivot.scale.y, 1.0, 12, dt);
    bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0, 12, dt);

    const crouchFactor = stance === 'crouch' ? 1 : 0;
    const freq = Math.min(14, 5.5 + speed * 0.85);
    const walkSin = isMoving ? Math.sin(elapsed * freq) : 0;
    const walkCos = isMoving ? Math.cos(elapsed * freq) : 0;
    const amp = Math.min(0.75, speed * 0.085);

    // Natural pelvis vertical bounce + crouch drop
    const targetPelvisY = crouchFactor ? -0.26 : isMoving ? Math.abs(walkCos) * 0.035 : 0;
    bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, targetPelvisY, 14, dt);

    // Upper torso breathing & slight forward combat lean
    upperTorso.rotation.x = THREE.MathUtils.damp(
      upperTorso.rotation.x,
      (crouchFactor ? 0.25 : isMoving ? 0.12 : 0.03) + breath,
      10,
      dt
    );
    upperTorso.rotation.y = THREE.MathUtils.damp(
      upperTorso.rotation.y,
      isAiming ? -0.18 : isMoving ? -walkSin * 0.08 : 0,
      10,
      dt
    );

    // Articulated Hip & Knee kinematics
    const lHipTarget = (crouchFactor ? -0.65 : 0) + walkSin * amp;
    const rHipTarget = (crouchFactor ? -0.65 : 0) - walkSin * amp;
    const lKneeTarget = crouchFactor ? 1.15 : Math.max(0.06, -walkSin * amp * 1.1 + (isMoving ? 0.28 : 0.04));
    const rKneeTarget = crouchFactor ? 1.15 : Math.max(0.06, walkSin * amp * 1.1 + (isMoving ? 0.28 : 0.04));

    leftLegRig.hipPivot.rotation.x = THREE.MathUtils.damp(leftLegRig.hipPivot.rotation.x, lHipTarget, 14, dt);
    rightLegRig.hipPivot.rotation.x = THREE.MathUtils.damp(rightLegRig.hipPivot.rotation.x, rHipTarget, 14, dt);
    leftLegRig.kneePivot.rotation.x = THREE.MathUtils.damp(leftLegRig.kneePivot.rotation.x, lKneeTarget, 14, dt);
    rightLegRig.kneePivot.rotation.x = THREE.MathUtils.damp(rightLegRig.kneePivot.rotation.x, rKneeTarget, 14, dt);

    // Articulated Arm & Elbow kinematics
    if (role === 'zombie') {
      leftArmRig.shoulderPivot.rotation.x = -1.35 + Math.sin(elapsed * 4) * 0.14;
      rightArmRig.shoulderPivot.rotation.x = -1.35 - Math.sin(elapsed * 4) * 0.14;
      leftArmRig.elbowPivot.rotation.x = -0.35;
      rightArmRig.elbowPivot.rotation.x = -0.35;
    } else if (isAiming) {
      rightArmRig.shoulderPivot.rotation.x = THREE.MathUtils.damp(rightArmRig.shoulderPivot.rotation.x, -1.25, 16, dt);
      rightArmRig.shoulderPivot.rotation.z = THREE.MathUtils.damp(rightArmRig.shoulderPivot.rotation.z, 0.08, 16, dt);
      rightArmRig.elbowPivot.rotation.x = THREE.MathUtils.damp(rightArmRig.elbowPivot.rotation.x, -0.45, 16, dt);

      leftArmRig.shoulderPivot.rotation.x = THREE.MathUtils.damp(leftArmRig.shoulderPivot.rotation.x, -1.05, 16, dt);
      leftArmRig.shoulderPivot.rotation.y = THREE.MathUtils.damp(leftArmRig.shoulderPivot.rotation.y, 0.48, 16, dt);
      leftArmRig.elbowPivot.rotation.x = THREE.MathUtils.damp(leftArmRig.elbowPivot.rotation.x, -0.85, 16, dt);
    } else {
      leftArmRig.shoulderPivot.rotation.x = THREE.MathUtils.damp(leftArmRig.shoulderPivot.rotation.x, -walkSin * amp * 0.72, 14, dt);
      leftArmRig.shoulderPivot.rotation.y = THREE.MathUtils.damp(leftArmRig.shoulderPivot.rotation.y, 0.05, 12, dt);
      leftArmRig.elbowPivot.rotation.x = THREE.MathUtils.damp(leftArmRig.elbowPivot.rotation.x, -0.38 - Math.abs(walkSin) * 0.25, 14, dt);

      rightArmRig.shoulderPivot.rotation.x = THREE.MathUtils.damp(rightArmRig.shoulderPivot.rotation.x, -0.45 + walkSin * amp * 0.25, 14, dt);
      rightArmRig.shoulderPivot.rotation.z = THREE.MathUtils.damp(rightArmRig.shoulderPivot.rotation.z, -0.05, 12, dt);
      rightArmRig.elbowPivot.rotation.x = THREE.MathUtils.damp(rightArmRig.elbowPivot.rotation.x, -0.75, 14, dt);
    }
  };

  return {
    root,
    bodyPivot,
    headPivot,
    leftArm: leftArmRig.shoulderPivot,
    rightArm: rightArmRig.shoulderPivot,
    leftLeg: leftLegRig.hipPivot,
    rightLeg: rightLegRig.hipPivot,
    weaponMount,
    animate,
  };
}

export function createFirstPersonWeaponRig(
  spec: WeaponSpec,
  skinHex: string,
  muzzleType: 'standard' | 'suppressor' | 'compensator',
  scopeType: string
): THREE.Group {
  const rig = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: skinHex || spec.color, roughness: 0.38, metalness: 0.65 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.24, metalness: 0.88 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.5 });

  const isPistol = spec.category === 'pistol' || spec.category === 'non_lethal';
  const len = isPistol ? 0.32 : spec.category === 'sniper' ? 0.92 : 0.62;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.095, len * 0.58), bodyMat);
  receiver.position.set(0, 0, -len * 0.2);
  rig.add(receiver);

  const barrelLen = len * 0.52;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, barrelLen, 10), darkMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, -len * 0.62);
  rig.add(barrel);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.11, 0.055), darkMetal);
  grip.position.set(0, -0.075, -0.04);
  grip.rotation.x = 0.28;
  rig.add(grip);

  const mag = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, spec.category === 'lmg' ? 0.16 : 0.13, 0.065),
    darkMetal
  );
  mag.position.set(0, -0.09, -0.18);
  mag.rotation.x = -0.18;
  rig.add(mag);

  if (muzzleType === 'suppressor') {
    const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.18, 12), darkMetal);
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, 0.025, -len * 0.92);
    rig.add(sup);
  } else if (muzzleType === 'compensator') {
    const comp = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.08), darkMetal);
    comp.position.set(0, 0.025, -len * 0.88);
    rig.add(comp);
  }

  if (scopeType !== 'iron') {
    const scopeMount = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.046, scopeType === 'sniper_8x' ? 0.24 : 0.11),
      darkMetal
    );
    scopeMount.position.set(0, 0.068, -0.18);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), glassMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.068, -0.23);
    rig.add(scopeMount, lens);
  }

  // Muzzle flash sprite mesh
  const flash = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.18, 6),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9 })
  );
  flash.name = 'muzzleFlash';
  flash.rotation.x = -Math.PI / 2;
  flash.position.set(0, 0.025, -len * 0.98);
  flash.visible = false;
  rig.add(flash);

  return rig;
}

export interface VehicleRig {
  root: THREE.Group;
  wheels: THREE.Mesh[];
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
  paintMeshes: THREE.Mesh[];
}

export function createVehicleRig(
  spec: VehicleSpec,
  skinColor: string,
  textures: ProceduralTexturePack
): VehicleRig {
  const root = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const paintMeshes: THREE.Mesh[] = [];

  const colorHex = skinColor || spec.defaultColor;
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: spec.category === 'sports_car' ? 0.22 : 0.45,
    metalness: 0.6,
    clearcoat: spec.category === 'sports_car' ? 0.9 : 0.3,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65, metalness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    roughness: 0.1,
    metalness: 0.15,
    transparent: true,
    opacity: 0.65,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.85, metalness: 0.08 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.88 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 0.8,
  });

  const addWheel = (x: number, y: number, z: number, radius: number, width: number) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 12), rimMat);
    tire.add(rim);
    tire.position.set(x, y, z);
    tire.castShadow = true;
    root.add(tire);
    wheels.push(tire);
  };

  let mainRotor: THREE.Group | undefined;
  let tailRotor: THREE.Group | undefined;

  if (spec.category === 'helicopter') {
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.8, 5.2), bodyMat);
    fuselage.position.y = 1.6;
    fuselage.castShadow = true;
    paintMeshes.push(fuselage);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.25, 1.5), glassMat);
    nose.position.set(0, 1.5, 3.0);
    nose.rotation.x = 0.28;

    const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 4.4), bodyMat);
    tailBoom.position.set(0, 1.85, -4.4);
    paintMeshes.push(tailBoom);

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.3, 0.8), bodyMat);
    tailFin.position.set(0, 2.35, -6.3);
    paintMeshes.push(tailFin);

    // Skids
    [-0.95, 0.95].forEach((sx) => {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.6, 8), trimMat);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx, 0.14, 0.2);
      const strutF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.12), trimMat);
      strutF.position.set(sx, 0.5, 1.4);
      const strutB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.12), trimMat);
      strutB.position.set(sx, 0.5, -1.0);
      root.add(skid, strutF, strutB);
    });

    mainRotor = new THREE.Group();
    mainRotor.position.set(0, 2.75, 0);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 10), trimMat);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.06, 0.34), trimMat);
    blade1.position.y = 0.25;
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 9.2), trimMat);
    blade2.position.y = 0.25;
    mainRotor.add(mast, blade1, blade2);

    tailRotor = new THREE.Group();
    tailRotor.position.set(0.28, 2.45, -6.3);
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.18), trimMat);
    tailRotor.add(tBlade);

    root.add(fuselage, nose, tailBoom, tailFin, mainRotor, tailRotor);
  } else if (spec.category === 'boat') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 6.2), bodyMat);
    hull.position.y = 0.55;
    hull.castShadow = true;
    paintMeshes.push(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.9, 4), bodyMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.scale.set(1.25, 1, 0.65);
    bow.position.set(0, 0.65, 3.8);
    paintMeshes.push(bow);

    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.2), trimMat);
    consoleBox.position.set(0, 1.35, 0.4);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.12), glassMat);
    windshield.position.set(0, 1.85, 0.95);
    windshield.rotation.x = -0.35;

    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.6), trimMat);
    motor.position.set(0, 0.85, -3.25);

    root.add(hull, bow, consoleBox, windshield, motor);
  } else if (spec.category === 'motorcycle') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 1.85), bodyMat);
    frame.position.y = 0.68;
    frame.castShadow = true;
    paintMeshes.push(frame);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.78), trimMat);
    seat.position.set(0, 0.98, -0.2);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.82, 8), rimMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 1.15, 0.62);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.14), headlightMat);
    lamp.position.set(0, 0.96, 0.95);

    root.add(frame, seat, handle, lamp);
    addWheel(0, 0.36, 0.82, 0.36, 0.16);
    addWheel(0, 0.36, -0.82, 0.36, 0.18);
  } else {
    // Cars, SUV, Jeep, Truck
    const isTruck = spec.category === 'truck';
    const isSport = spec.category === 'sports_car';
    const isJeep = spec.category === 'jeep';

    const w = isTruck ? 2.5 : 2.15;
    const l = isTruck ? 6.4 : isSport ? 4.5 : 4.7;
    const h = isTruck ? 1.35 : isSport ? 0.68 : 0.95;

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), bodyMat);
    chassis.position.y = 0.48 + h / 2;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    paintMeshes.push(chassis);
    root.add(chassis);

    const cabH = isTruck ? 1.1 : isSport ? 0.56 : 0.82;
    const cabL = isTruck ? 2.1 : isSport ? 2.1 : 2.4;
    const cabZ = isTruck ? 1.5 : -0.15;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, cabH, cabL), isJeep ? trimMat : bodyMat);
    cabin.position.set(0, 0.48 + h + cabH / 2, cabZ);
    cabin.castShadow = true;
    if (!isJeep) paintMeshes.push(cabin);
    root.add(cabin);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, cabH * 0.78, cabL + 0.06), glassMat);
    windshield.position.set(0, 0.48 + h + cabH * 0.46, cabZ);
    root.add(windshield);

    if (isSport) {
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.1, 0.35), trimMat);
      spoiler.position.set(0, 0.48 + h + 0.34, -l / 2 + 0.25);
      root.add(spoiler);
    }

    // Headlights & Taillights
    [-w * 0.34, w * 0.34].forEach((lx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), headlightMat);
      hl.position.set(lx, 0.48 + h * 0.55, l / 2 + 0.02);
      const tl = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.18, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.7 })
      );
      tl.position.set(lx, 0.48 + h * 0.55, -l / 2 - 0.02);
      root.add(hl, tl);
    });

    const wheelRad = isTruck ? 0.56 : isSport ? 0.38 : 0.45;
    const wz = l * 0.34;
    const wx = w * 0.48;
    addWheel(-wx, wheelRad, wz, wheelRad, 0.3);
    addWheel(wx, wheelRad, wz, wheelRad, 0.3);
    addWheel(-wx, wheelRad, -wz, wheelRad, 0.3);
    addWheel(wx, wheelRad, -wz, wheelRad, 0.3);
  }

  // Contact shadow beneath vehicle
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 6.4),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  root.add(shadow);

  return { root, wheels, mainRotor, tailRotor, paintMeshes };
}

export function createCompanionDrone(): THREE.Group {
  const grp = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 1),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.85 })
  );
  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.1 })
  );
  eye.position.z = 0.22;
  grp.add(hull, eye);

  [
    [-0.36, 0.06, -0.36],
    [0.36, 0.06, -0.36],
    [-0.36, 0.06, 0.36],
    [0.36, 0.06, 0.36],
  ].forEach(([rx, ry, rz]) => {
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.03, 10),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.6 })
    );
    rotor.position.set(rx, ry, rz);
    grp.add(rotor);
  });
  return grp;
}
