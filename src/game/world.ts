import * as THREE from 'three';
import { WATER_LEVEL, WORLD_HALF_SIZE, WORLD_LANDMARKS } from './data';
import { ProceduralTexturePack } from './textures';
import { WeatherType } from './types';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  mesh?: THREE.Object3D;
}

export interface DestructibleProp {
  id: string;
  type: 'barrel' | 'crate' | 'target';
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  respawnTimer: number;
}

export interface InteractiveDoor {
  id: string;
  pivot: THREE.Group;
  x: number;
  y: number;
  z: number;
  isOpen: boolean;
  openProgress: number;
}

export interface PickupItem {
  id: string;
  kind: 'medkit' | 'armor' | 'ammo' | 'treasure' | 'crate_loot';
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
  value: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic multi-biome terrain height function.
 * Keeps city, airport, military base, and roads smoothly graded while elevating mountains
 * and carving the Azure Bay lake basin below WATER_LEVEL.
 */
export function groundHeightAt(x: number, z: number): number {
  // Base gentle rolling hills
  let h =
    Math.sin(x * 0.008) * Math.cos(z * 0.008) * 3.5 +
    Math.sin(x * 0.022 + 1.2) * Math.sin(z * 0.019) * 1.4;

  // Mountain Ridge in North-West (-260, -480)
  const distMt = Math.hypot(x + 260, z + 480);
  if (distMt < 260) {
    const f = 1 - smoothstep(30, 260, distMt);
    h += f * (26 + Math.sin(x * 0.05) * 4 + Math.cos(z * 0.045) * 4);
  }

  // Desert Dunes in East (420, -160)
  const distDes = Math.hypot(x - 420, z + 160);
  if (distDes < 210) {
    const f = 1 - smoothstep(40, 210, distDes);
    h += f * (Math.sin(x * 0.045 + z * 0.02) * 3.6 + 2.5);
  }

  // Lake & Beach Basin in South-East (260, 270)
  const distLake = Math.hypot(x - 260, z - 270);
  if (distLake < 195) {
    const f = 1 - smoothstep(95, 195, distLake);
    h -= f * 9.5;
  }

  // River Channel curving toward the lake
  const riverZ = 270 + Math.sin(x * 0.014) * 55;
  const distRiver = Math.abs(z - riverZ);
  if (x > -80 && x < 260 && distRiver < 28) {
    const rf = 1 - smoothstep(8, 28, distRiver);
    h -= rf * 5.5;
  }

  // Outer perimeter coastal ocean drop or mountain rim
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > 780) {
    const ef = smoothstep(780, 940, edgeDist);
    // North & West edge rise to cliffs, South & East dip to ocean
    if (z < 0 || x < -300) {
      h += ef * 32;
    } else {
      h -= ef * 12;
    }
  }

  // Flatten key playable zones so buildings, runways, and bases sit cleanly
  const flatZones: Array<[number, number, number, number]> = [
    [0, 0, 185, 0.2], // Nova Metro City
    [-280, 190, 90, 1.2], // Pinewood Village
    [340, -430, 130, 3.0], // Fort Vanguard Military Base
    [-40, 430, 165, 0.4], // Skyport Airfield & Factory
    [150, -110, 65, 0.5], // Shooting Range
    [-460, -390, 45, 7.5], // Whispering Cavern entrance
  ];

  for (const [fx, fz, rad, targetH] of flatZones) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < rad) {
      const blend = 1 - smoothstep(rad * 0.55, rad, d);
      h = THREE.MathUtils.lerp(h, targetH, blend);
    }
  }

  return h;
}

export function getBiomeAt(x: number, z: number): string {
  let closest = 'Wilderness Frontier';
  let minD = Infinity;
  for (const lm of WORLD_LANDMARKS) {
    const d = Math.hypot(x - lm.x, z - lm.z);
    if (d <= lm.radius && d < minD) {
      minD = d;
      closest = lm.name;
    }
  }
  if (closest !== 'Wilderness Frontier') return closest;
  if (groundHeightAt(x, z) < WATER_LEVEL) return 'Azure Coastal Waters';
  if (x > 250 && z < 80) return 'Redrock Badlands';
  if (z < -260) return 'Ironpeak Highlands';
  return 'Frontier Valley';
}

export interface WorldContext {
  group: THREE.Group;
  colliders: ColliderBox[];
  destructibles: DestructibleProp[];
  doors: InteractiveDoor[];
  pickups: PickupItem[];
  roadGraph: Array<[number, number, number, number]>;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  cloudsGroup: THREE.Group;
  birdsGroup: THREE.Group;
  waterMesh: THREE.Mesh;
  rainPoints: THREE.Points;
  grassInstanced: THREE.InstancedMesh | null;
  updateEnvironment: (
    dt: number,
    elapsed: number,
    timeHours: number,
    weather: WeatherType,
    playerPos: THREE.Vector3,
    isSoftwareGl: boolean
  ) => boolean;
}

export function buildOpenWorld(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  graphicsQuality: 'low' | 'medium' | 'high' | 'ultra',
  isSoftwareGl: boolean
): WorldContext {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const destructibles: DestructibleProp[] = [];
  const doors: InteractiveDoor[] = [];
  const pickups: PickupItem[] = [];

  // 1. Lighting Rig (Warm Sun Key + Cool Sky/Ground Hemisphere)
  const hemiLight = new THREE.HemisphereLight(0x9bd2ff, 0x3b3328, 0.72);
  hemiLight.position.set(0, 120, 0);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff0d4, 1.85);
  sunLight.position.set(140, 210, 120);
  sunLight.castShadow = !isSoftwareGl && graphicsQuality !== 'low';
  const shadowRes = graphicsQuality === 'ultra' ? 2048 : graphicsQuality === 'high' ? 1024 : 512;
  sunLight.shadow.mapSize.set(shadowRes, shadowRes);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 520;
  const sd = 130;
  sunLight.shadow.camera.left = -sd;
  sunLight.shadow.camera.right = sd;
  sunLight.shadow.camera.top = sd;
  sunLight.shadow.camera.bottom = -sd;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  group.add(sunLight);
  group.add(sunLight.target);

  // 2. Terrain Mesh with Vertex Colors per Biome
  const segs = graphicsQuality === 'low' ? 110 : 160;
  const terrainGeo = new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2, WORLD_HALF_SIZE * 2, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color('#446438');
  const cForest = new THREE.Color('#2f4c2b');
  const cSand = new THREE.Color('#c8aa78');
  const cRock = new THREE.Color('#5a5f68');
  const cSnow = new THREE.Color('#cbd5e1');
  const cCity = new THREE.Color('#39404b');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    tmpCol.copy(cGrass);
    // Desert tint
    const distDes = Math.hypot(x - 420, z + 160);
    if (distDes < 240) {
      tmpCol.lerp(cSand, 1 - smoothstep(100, 240, distDes));
    }
    // Beach sand near water
    if (y < WATER_LEVEL + 1.8) {
      tmpCol.lerp(cSand, 0.85);
    }
    // Forest darker moss
    const distFor = Math.hypot(x + 360, z + 180);
    if (distFor < 190) {
      tmpCol.lerp(cForest, 0.75 * (1 - smoothstep(90, 190, distFor)));
    }
    // City & Airport concrete base
    if (Math.hypot(x, z) < 175 || Math.hypot(x + 40, z - 430) < 145) {
      tmpCol.lerp(cCity, 0.82);
    }
    // Mountain rock & peak snow
    if (y > 9) {
      tmpCol.lerp(cRock, smoothstep(9, 18, y));
    }
    if (y > 22) {
      tmpCol.lerp(cSnow, smoothstep(22, 28, y));
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.grass,
    roughness: 0.92,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 3. Water Surface (Lake, River & Outer Sea)
  const waterGeo = new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2.4, WORLD_HALF_SIZE * 2.4, 32, 32);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x16658a,
    roughness: 0.14,
    metalness: 0.2,
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    transparent: true,
    opacity: 0.86,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // 4. Roads, Bridges & Airfield Runway
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughness: 0.85,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const roadGraph: Array<[number, number, number, number]> = [
    [-160, 0, 160, 0],
    [0, -160, 0, 160],
    [-140, -140, 140, -140],
    [-140, 140, 140, 140],
    [0, 140, -40, 360], // City to Airport
    [-140, 40, -280, 190], // City to Village
    [140, -40, 380, -150], // City to Desert
    [140, -140, 310, -390], // City to Fort Vanguard
    [-120, -140, -230, -410], // City to Mountains
  ];

  const addRoadSegment = (x1: number, z1: number, x2: number, z2: number, width = 11) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(4, Math.ceil(len / 18));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const mx = THREE.MathUtils.lerp(x1, x2, (t0 + t1) * 0.5);
      const mz = THREE.MathUtils.lerp(z1, z2, (t0 + t1) * 0.5);
      const sx = THREE.MathUtils.lerp(x1, x2, t0);
      const sz = THREE.MathUtils.lerp(z1, z2, t0);
      const ex = THREE.MathUtils.lerp(x1, x2, t1);
      const ez = THREE.MathUtils.lerp(z1, z2, t1);
      const segLen = Math.hypot(ex - sx, ez - sz) + 0.6;
      const y0 = groundHeightAt(sx, sz);
      const y1 = groundHeightAt(ex, ez);
      const my = Math.max(WATER_LEVEL + 0.55, (y0 + y1) * 0.5 + 0.08);
      const pitch = Math.atan2(y1 - y0, segLen);
      const yaw = Math.atan2(ex - sx, ez - sz);

      const segGeo = new THREE.BoxGeometry(width, 0.25, segLen);
      const segMesh = new THREE.Mesh(segGeo, roadMat);
      segMesh.position.set(mx, my, mz);
      segMesh.rotation.order = 'YXZ';
      segMesh.rotation.y = yaw;
      segMesh.rotation.x = -pitch;
      segMesh.receiveShadow = true;
      group.add(segMesh);
    }
  };

  for (const [x1, z1, x2, z2] of roadGraph) {
    addRoadSegment(x1, z1, x2, z2, 11);
  }

  // Bridge Guardrails over river crossing (near x=-12, z=250)
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65, metalness: 0.4 });
  [-5.8, 5.8].forEach((offset) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.3, 46), bridgeMat);
    const by = Math.max(WATER_LEVEL + 1.2, groundHeightAt(-15, 260) + 0.65);
    rail.position.set(-15 + offset, by, 260);
    rail.castShadow = true;
    group.add(rail);
  });

  // 5. Modern City Skyscrapers + Enterable Command Building
  const facadeMat = new THREE.MeshStandardMaterial({
    map: textures.buildingFacade,
    roughness: 0.35,
    metalness: 0.45,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.7, metalness: 0.3 });

  const cityBlocks: Array<[number, number, number, number, number]> = [
    [-55, -55, 24, 24, 52],
    [55, -55, 22, 26, 68],
    [-60, 58, 28, 22, 42],
    [60, 58, 24, 24, 58],
    [-108, -48, 22, 28, 36],
    [108, -52, 26, 22, 48],
    [-108, 55, 26, 24, 34],
    [108, 55, 22, 26, 44],
    [-55, -108, 24, 22, 40],
    [55, -108, 26, 24, 62],
    [-58, 108, 22, 24, 32],
    [58, 108, 24, 22, 38],
  ];

  for (const [bx, bz, bw, bd, bh] of cityBlocks) {
    const gy = groundHeightAt(bx, bz);
    const bGroup = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), facadeMat);
    tower.position.y = bh / 2;
    tower.castShadow = true;
    tower.receiveShadow = true;
    bGroup.add(tower);

    // Roof crown & spire
    const crown = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.78, 3.2, bd * 0.78), roofMat);
    crown.position.y = bh + 1.6;
    bGroup.add(crown);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 9, 8), roofMat);
    spire.position.y = bh + 6.5;
    bGroup.add(spire);

    bGroup.position.set(bx, gy, bz);
    group.add(bGroup);

    colliders.push({
      minX: bx - bw / 2,
      maxX: bx + bw / 2,
      minZ: bz - bd / 2,
      maxZ: bz + bd / 2,
      maxY: gy + bh + 3.2,
    });
  }

  // Enterable Tactical Safehouse with Interactive Door in City Plaza (x=22, z=22)
  {
    const sx = 22;
    const sz = 22;
    const gy = groundHeightAt(sx, sz);
    const shGroup = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.75, metalness: 0.15 });

    // Back, Left, Right, Roof, Front left/right leaving doorway
    const back = new THREE.Mesh(new THREE.BoxGeometry(12, 4.5, 0.6), wallMat);
    back.position.set(0, 2.25, -5);
    const leftW = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.5, 10), wallMat);
    leftW.position.set(-5.7, 2.25, 0);
    const rightW = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.5, 10), wallMat);
    rightW.position.set(5.7, 2.25, 0);
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.5, 0.6), wallMat);
    frontL.position.set(-3.9, 2.25, 5);
    const frontR = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.5, 0.6), wallMat);
    frontR.position.set(3.9, 2.25, 5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.5, 11), roofMat);
    roof.position.set(0, 4.75, 0);

    [back, leftW, rightW, frontL, frontR, roof].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      shGroup.add(m);
    });

    // Interactive hinged door
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-1.7, 0, 5);
    const doorLeaf = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 3.8, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.5, metalness: 0.35 })
    );
    doorLeaf.position.set(1.7, 1.9, 0);
    doorPivot.add(doorLeaf);
    shGroup.add(doorPivot);

    shGroup.position.set(sx, gy, sz);
    group.add(shGroup);

    doors.push({
      id: 'city_safehouse_door',
      pivot: doorPivot,
      x: sx,
      y: gy,
      z: sz + 5,
      isOpen: false,
      openProgress: 0,
    });

    // Wall colliders leaving doorway open
    colliders.push(
      { minX: sx - 6, maxX: sx + 6, minZ: sz - 5.3, maxZ: sz - 4.7, maxY: gy + 5 },
      { minX: sx - 6, maxX: sx - 5.4, minZ: sz - 5, maxZ: sz + 5, maxY: gy + 5 },
      { minX: sx + 5.4, maxX: sx + 6, minZ: sz - 5, maxZ: sz + 5, maxY: gy + 5 }
    );
  }

  // 6. Pinewood Village Houses (-280, 190)
  const houseWallMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.85, metalness: 0.05 });
  const houseRoofMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.72, metalness: 0.1 });
  const villageCoords: Array<[number, number, number]> = [
    [-258, 175, 0.2],
    [-302, 170, -0.4],
    [-265, 215, 1.1],
    [-305, 212, 0.6],
    [-280, 238, 0],
  ];
  for (const [vx, vz, rot] of villageCoords) {
    const gy = groundHeightAt(vx, vz);
    const hGroup = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.2, 8.2), houseWallMat);
    body.position.y = 2.1;
    body.castShadow = true;
    body.receiveShadow = true;
    const roofCone = new THREE.Mesh(new THREE.ConeGeometry(7.2, 3.4, 4), houseRoofMat);
    roofCone.position.y = 5.8;
    roofCone.rotation.y = Math.PI / 4;
    roofCone.castShadow = true;
    hGroup.add(body, roofCone);
    hGroup.position.set(vx, gy, vz);
    hGroup.rotation.y = rot;
    group.add(hGroup);
    colliders.push({
      minX: vx - 4.8,
      maxX: vx + 4.8,
      minZ: vz - 4.8,
      maxZ: vz + 4.8,
      maxY: gy + 7,
    });
  }

  // 7. Fort Vanguard Military Base (340, -430)
  {
    const mx = 340;
    const mz = -430;
    const my = groundHeightAt(mx, mz);
    const milMat = new THREE.MeshStandardMaterial({ map: textures.concrete, color: 0x6b7280, roughness: 0.8 });
    const hangarMat = new THREE.MeshStandardMaterial({ color: 0x3f4a3c, roughness: 0.55, metalness: 0.45 });

    // Concrete helipad
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.35, 24), milMat);
    pad.position.set(mx, my + 0.18, mz);
    pad.receiveShadow = true;
    group.add(pad);

    // Hangar
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(28, 10, 22), hangarMat);
    hangar.position.set(mx - 32, my + 5, mz - 12);
    hangar.castShadow = true;
    hangar.receiveShadow = true;
    group.add(hangar);
    colliders.push({
      minX: mx - 46,
      maxX: mx - 18,
      minZ: mz - 23,
      maxZ: mz - 1,
      maxY: my + 10,
    });

    // 4 Watchtowers at corners
    const towerOffsets: Array<[number, number]> = [
      [-55, -55],
      [55, -55],
      [-55, 55],
      [55, 55],
    ];
    for (const [ox, oz] of towerOffsets) {
      const tx = mx + ox;
      const tz = mz + oz;
      const ty = groundHeightAt(tx, tz);
      const tGroup = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(4, 11, 4), milMat);
      base.position.y = 5.5;
      base.castShadow = true;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.2, 6.2), hangarMat);
      cab.position.y = 12.6;
      cab.castShadow = true;
      tGroup.add(base, cab);
      tGroup.position.set(tx, ty, tz);
      group.add(tGroup);
      colliders.push({ minX: tx - 2.4, maxX: tx + 2.4, minZ: tz - 2.4, maxZ: tz + 2.4, maxY: ty + 14 });
    }
  }

  // 8. Skyport Airfield & Abandoned Factory (-40, 430)
  {
    const ax = -40;
    const az = 430;
    const ay = groundHeightAt(ax, az);
    const runway = new THREE.Mesh(new THREE.BoxGeometry(24, 0.25, 190), roadMat);
    runway.position.set(ax, ay + 0.14, az);
    runway.receiveShadow = true;
    group.add(runway);

    // Control Tower
    const ctrl = new THREE.Mesh(
      new THREE.BoxGeometry(10, 22, 10),
      new THREE.MeshStandardMaterial({ map: textures.buildingFacade, roughness: 0.45, metalness: 0.4 })
    );
    ctrl.position.set(ax + 26, ay + 11, az - 20);
    ctrl.castShadow = true;
    group.add(ctrl);
    colliders.push({ minX: ax + 21, maxX: ax + 31, minZ: az - 25, maxZ: az - 15, maxY: ay + 22 });

    // Abandoned Factory Complex
    const rustMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.82, metalness: 0.35 });
    const fac = new THREE.Mesh(new THREE.BoxGeometry(34, 11, 24), rustMat);
    fac.position.set(ax - 62, ay + 5.5, az + 25);
    fac.castShadow = true;
    group.add(fac);
    colliders.push({ minX: ax - 79, maxX: ax - 45, minZ: az + 13, maxZ: az + 37, maxY: ay + 11 });

    // Smokestacks
    for (let s = 0; s < 2; s++) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 24, 12), rustMat);
      stack.position.set(ax - 70 + s * 14, ay + 12, az + 42);
      stack.castShadow = true;
      group.add(stack);
    }
  }

  // 9. Azure Bay Pier (-12m dock over water at 245, 225)
  {
    const pierMat = new THREE.MeshStandardMaterial({ map: textures.woodCrate, roughness: 0.82 });
    const pier = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 34), pierMat);
    pier.position.set(245, WATER_LEVEL + 0.6, 225);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
  }

  // 10. Whispering Cavern Arch (-460, -390)
  {
    const cx = -460;
    const cz = -390;
    const cy = groundHeightAt(cx, cz);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.94, metalness: 0.05 });
    const archL = new THREE.Mesh(new THREE.DodecahedronGeometry(9, 1), rockMat);
    archL.position.set(cx - 8, cy + 4, cz);
    const archR = new THREE.Mesh(new THREE.DodecahedronGeometry(9, 1), rockMat);
    archR.position.set(cx + 8, cy + 4, cz);
    const archTop = new THREE.Mesh(new THREE.DodecahedronGeometry(11, 1), rockMat);
    archTop.scale.set(1.6, 0.7, 1.4);
    archTop.position.set(cx, cy + 10.5, cz - 2);
    [archL, archR, archTop].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    });
  }

  // 11. Tactical Shooting Range (150, -110)
  {
    const rx = 150;
    const rz = -110;
    const ry = groundHeightAt(rx, rz);
    const booth = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.4, 8),
      new THREE.MeshStandardMaterial({ map: textures.concrete, roughness: 0.8 })
    );
    booth.position.set(rx, ry + 0.2, rz + 14);
    booth.receiveShadow = true;
    group.add(booth);

    // Pop-up destructible targets at 15m, 30m, 45m
    const targetMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.2 });
    const standMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.6 });
    for (let lane = -2; lane <= 2; lane++) {
      const tx = rx + lane * 4.2;
      const tz = rz - 12 - Math.abs(lane) * 6;
      const ty = groundHeightAt(tx, tz);
      const tGroup = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.1, 0.25), standMat);
      post.position.y = 0.55;
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.14, 16), targetMat);
      plate.rotation.x = Math.PI / 2;
      plate.position.y = 1.45;
      tGroup.add(post, plate);
      tGroup.position.set(tx, ty, tz);
      group.add(tGroup);
      destructibles.push({
        id: `range_target_${lane}`,
        type: 'target',
        mesh: tGroup,
        x: tx,
        y: ty,
        z: tz,
        hp: 40,
        maxHp: 40,
        destroyed: false,
        respawnTimer: 0,
      });
    }
  }

  // 12. Instanced Forest Trees & Rocks (Zero draw-call bloat!)
  const treeCount = graphicsQuality === 'low' ? 220 : 420;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 3.6, 7);
  trunkGeo.translate(0, 1.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.92 });
  const crownGeo = new THREE.ConeGeometry(2.3, 6.2, 8);
  crownGeo.translate(0, 5.8, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2d5a27, roughness: 0.86 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  trunkInst.castShadow = !isSoftwareGl && graphicsQuality !== 'low';
  crownInst.castShadow = !isSoftwareGl && graphicsQuality !== 'low';

  const dummy = new THREE.Object3D();
  const treeTint = new THREE.Color();
  let placedTrees = 0;
  let attempts = 0;
  while (placedTrees < treeCount && attempts < treeCount * 8) {
    attempts++;
    // Bias heavily toward Emerald Woods (-360, -180) and Village (-280, 190)
    const inForest = attempts % 3 !== 0;
    const tx = inForest
      ? -360 + (Math.random() - 0.5) * 340
      : (Math.random() - 0.5) * 1400;
    const tz = inForest
      ? -180 + (Math.random() - 0.5) * 340
      : (Math.random() - 0.5) * 1400;

    // Avoid city, runway, base, lake water, desert
    if (Math.hypot(tx, tz) < 185) continue;
    if (Math.hypot(tx - 420, tz + 160) < 190) continue;
    if (Math.hypot(tx - 340, tz + 430) < 120) continue;
    if (Math.hypot(tx + 40, tz - 430) < 130) continue;
    const ty = groundHeightAt(tx, tz);
    if (ty < WATER_LEVEL + 0.8 || ty > 20) continue;

    const scale = 0.85 + Math.random() * 0.45;
    dummy.position.set(tx, ty, tz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale * (0.9 + Math.random() * 0.25), scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setMatrixAt(placedTrees, dummy.matrix);

    treeTint.setHSL(0.28 + (Math.random() - 0.5) * 0.05, 0.48, 0.26 + Math.random() * 0.12);
    crownInst.setColorAt(placedTrees, treeTint);
    placedTrees++;
  }
  trunkInst.count = placedTrees;
  crownInst.count = placedTrees;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  group.add(trunkInst, crownInst);

  // Instanced Grass Tufts around playable meadows
  let grassInstanced: THREE.InstancedMesh | null = null;
  if (graphicsQuality !== 'low') {
    const grassCount = graphicsQuality === 'ultra' ? 900 : 500;
    const bladeGeo = new THREE.ConeGeometry(0.16, 0.75, 4);
    bladeGeo.translate(0, 0.37, 0);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x4c7a34, roughness: 0.85 });
    grassInstanced = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount);
    let gPlaced = 0;
    for (let i = 0; i < grassCount * 3 && gPlaced < grassCount; i++) {
      const gx = (Math.random() - 0.5) * 900;
      const gz = (Math.random() - 0.5) * 900;
      if (Math.hypot(gx, gz) < 165) continue;
      const gy = groundHeightAt(gx, gz);
      if (gy < WATER_LEVEL + 1 || gy > 14) continue;
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      const gs = 0.8 + Math.random() * 0.5;
      dummy.scale.set(gs, gs, gs);
      dummy.updateMatrix();
      grassInstanced.setMatrixAt(gPlaced, dummy.matrix);
      gPlaced++;
    }
    grassInstanced.count = gPlaced;
    grassInstanced.instanceMatrix.needsUpdate = true;
    grassInstanced.computeBoundingSphere();
    group.add(grassInstanced);
  }

  // 13. Destructible Crates & Explosive Barrels across Biomes
  const barrelMat = new THREE.MeshStandardMaterial({
    map: textures.hazardBarrel,
    roughness: 0.45,
    metalness: 0.55,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.woodCrate,
    roughness: 0.82,
    metalness: 0.08,
  });

  const propAnchors: Array<[number, number]> = [
    [28, -28],
    [-34, 34],
    [45, 42],
    [-265, 190],
    [335, -405],
    [360, -445],
    [-40, 415],
    [410, -155],
    [248, 212],
    [-455, -385],
  ];

  propAnchors.forEach(([px, pz], idx) => {
    // Barrel
    const bx = px + 3.2;
    const bz = pz - 2.1;
    const by = groundHeightAt(bx, bz);
    const bGrp = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.35, 14), barrelMat);
    cyl.position.y = 0.675;
    cyl.castShadow = true;
    bGrp.add(cyl);
    bGrp.position.set(bx, by, bz);
    group.add(bGrp);
    destructibles.push({
      id: `barrel_${idx}`,
      type: 'barrel',
      mesh: bGrp,
      x: bx,
      y: by,
      z: bz,
      hp: 45,
      maxHp: 45,
      destroyed: false,
      respawnTimer: 0,
    });

    // Wood Crate
    const cx = px - 2.5;
    const cz = pz + 1.8;
    const cy = groundHeightAt(cx, cz);
    const cGrp = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), crateMat);
    box.position.y = 0.65;
    box.castShadow = true;
    cGrp.add(box);
    cGrp.position.set(cx, cy, cz);
    group.add(cGrp);
    destructibles.push({
      id: `crate_${idx}`,
      type: 'crate',
      mesh: cGrp,
      x: cx,
      y: cy,
      z: cz,
      hp: 60,
      maxHp: 60,
      destroyed: false,
      respawnTimer: 0,
    });
  });

  // 14. Hidden Treasure Vaults & Supply Pickups
  const treasureLocations: Array<[string, number, number]> = [
    ['tr_cave', -460, -390],
    ['tr_peak', -260, -480],
    ['tr_factory', -105, 455],
    ['tr_desert', 455, -180],
    ['tr_island', 295, 295],
  ];
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.88,
    emissive: 0x78350f,
    emissiveIntensity: 0.4,
  });
  treasureLocations.forEach(([id, tx, tz]) => {
    const ty = Math.max(WATER_LEVEL + 0.5, groundHeightAt(tx, tz));
    const tGrp = new THREE.Group();
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.9), goldMat);
    chest.position.y = 0.45;
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.15;
    tGrp.add(chest, halo);
    tGrp.position.set(tx, ty, tz);
    group.add(tGrp);
    pickups.push({
      id,
      kind: 'treasure',
      mesh: tGrp,
      x: tx,
      y: ty,
      z: tz,
      collected: false,
      respawnTimer: 0,
      value: 350,
    });
  });

  // Field Medkit, Armor & Ammo pickups around City & Bases
  const fieldPickups: Array<[PickupItem['kind'], number, number]> = [
    ['medkit', 14, -14],
    ['armor', -18, 20],
    ['ammo', 24, 18],
    ['medkit', -275, 185],
    ['ammo', 330, -420],
    ['armor', -42, 410],
    ['medkit', 148, -96],
  ];
  fieldPickups.forEach(([kind, px, pz], i) => {
    const py = groundHeightAt(px, pz);
    const pGrp = new THREE.Group();
    const color = kind === 'medkit' ? 0x10b981 : kind === 'armor' ? 0x3b82f6 : 0xf59e0b;
    const itemMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.45, 0.65),
      new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.3, emissive: color, emissiveIntensity: 0.25 })
    );
    itemMesh.position.y = 0.55;
    pGrp.add(itemMesh);
    pGrp.position.set(px, py, pz);
    group.add(pGrp);
    pickups.push({
      id: `field_${kind}_${i}`,
      kind,
      mesh: pGrp,
      x: px,
      y: py,
      z: pz,
      collected: false,
      respawnTimer: 0,
      value: 35,
    });
  });

  // 15. Moving Clouds & Wildlife Birds
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.95, transparent: true, opacity: 0.78 });
  for (let i = 0; i < 24; i++) {
    const cGrp = new THREE.Group();
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(14 + Math.random() * 10, 8, 6), cloudMat);
      puff.scale.set(1.8, 0.45, 1.3);
      puff.position.set((p - 1) * 14, Math.random() * 3, (Math.random() - 0.5) * 8);
      cGrp.add(puff);
    }
    cGrp.position.set((Math.random() - 0.5) * 1500, 125 + Math.random() * 25, (Math.random() - 0.5) * 1500);
    cloudsGroup.add(cGrp);
  }
  group.add(cloudsGroup);

  const birdsGroup = new THREE.Group();
  const birdMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  for (let b = 0; b < 14; b++) {
    const bird = new THREE.Group();
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.25), birdMat);
    wingL.position.x = -0.45;
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.25), birdMat);
    wingR.position.x = 0.45;
    bird.add(wingL, wingR);
    bird.userData = {
      angle: (b / 14) * Math.PI * 2,
      radius: 45 + (b % 5) * 28,
      height: 36 + (b % 4) * 9,
      speed: 0.22 + (b % 3) * 0.06,
    };
    birdsGroup.add(bird);
  }
  group.add(birdsGroup);

  // 16. Rain Particle System
  const rainCount = 1200;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 90;
    rainPos[i * 3 + 1] = Math.random() * 35;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.PointsMaterial({ color: 0xbfdbfe, size: 0.22, transparent: true, opacity: 0.65 });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  group.add(rainPoints);

  scene.add(group);

  // Sky / Fog / Lightning state
  const dayColor = new THREE.Color('#7ec2f4');
  const sunsetColor = new THREE.Color('#f08a5d');
  const nightColor = new THREE.Color('#0c1424');
  const stormColor = new THREE.Color('#273344');
  const skyColor = new THREE.Color();
  let lightningTimer = 6;
  let flashRemaining = 0;

  const updateEnvironment = (
    dt: number,
    elapsed: number,
    timeHours: number,
    weather: WeatherType,
    playerPos: THREE.Vector3,
    softGl: boolean
  ): boolean => {
    let thunderTriggered = false;
    // Day/night sun orbit (6:00 sunrise, 12:00 zenith, 18:00 sunset, 0:00 midnight)
    const sunAngle = ((timeHours - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);

    sunLight.position.set(
      playerPos.x + sunX * 160,
      Math.max(25, sunY * 180),
      playerPos.z + 90
    );
    sunLight.target.position.set(playerPos.x, playerPos.y, playerPos.z);
    sunLight.target.updateMatrixWorld();

    // Sky color blending
    if (sunY > 0.25) {
      skyColor.copy(dayColor);
    } else if (sunY > -0.1) {
      const t = (sunY + 0.1) / 0.35;
      skyColor.copy(sunsetColor).lerp(dayColor, t);
    } else {
      const t = Math.min(1, Math.abs(sunY + 0.1) / 0.35);
      skyColor.copy(sunsetColor).lerp(nightColor, t);
    }

    if (weather === 'rain' || weather === 'thunderstorm' || weather === 'fog') {
      skyColor.lerp(stormColor, weather === 'fog' ? 0.55 : 0.68);
    }

    // Lightning flash in thunderstorm
    if (weather === 'thunderstorm') {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        lightningTimer = 5 + Math.random() * 9;
        flashRemaining = 0.24;
        thunderTriggered = true;
      }
    }
    if (flashRemaining > 0) {
      flashRemaining -= dt;
      skyColor.lerp(new THREE.Color('#e2e8f0'), 0.75);
    }

    scene.background = skyColor;
    const fogDensity =
      weather === 'fog' ? 0.0095 : weather === 'thunderstorm' ? 0.0055 : weather === 'rain' ? 0.0038 : 0.0014;
    if (!(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(skyColor.getHex(), fogDensity);
    } else {
      scene.fog.color.copy(skyColor);
      scene.fog.density = fogDensity;
    }

    // Light intensities
    const daylight = Math.max(0.18, smoothstep(-0.2, 0.4, sunY));
    const weatherDim = weather === 'thunderstorm' ? 0.45 : weather === 'rain' ? 0.65 : weather === 'fog' ? 0.72 : 1;
    sunLight.intensity = daylight * 1.95 * weatherDim + (flashRemaining > 0 ? 2.5 : 0);
    hemiLight.intensity = 0.38 + daylight * 0.45;
    sunLight.castShadow = !softGl && graphicsQuality !== 'low';

    // Animate clouds
    cloudsGroup.children.forEach((c, idx) => {
      c.position.x += dt * (2.5 + (idx % 3) * 0.8);
      if (c.position.x > 800) c.position.x = -800;
    });

    // Animate birds
    birdsGroup.children.forEach((b) => {
      const u = b.userData;
      u.angle += dt * u.speed;
      b.position.set(
        Math.cos(u.angle) * u.radius,
        u.height + Math.sin(elapsed * 2 + u.angle) * 1.8,
        Math.sin(u.angle) * u.radius
      );
      b.rotation.y = -u.angle;
      const flap = Math.sin(elapsed * 10 + u.angle * 3) * 0.45;
      if (b.children[0]) b.children[0].rotation.z = flap;
      if (b.children[1]) b.children[1].rotation.z = -flap;
    });

    // Animate water ripples
    textures.waterNormal.offset.x = elapsed * 0.03;
    textures.waterNormal.offset.y = elapsed * 0.022;

    // Animate rain
    const isRaining = weather === 'rain' || weather === 'thunderstorm';
    rainPoints.visible = isRaining;
    if (isRaining) {
      rainPoints.position.set(playerPos.x, playerPos.y, playerPos.z);
      const rArr = rainGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rainCount; i++) {
        let ry = rArr.getY(i) - dt * 36;
        if (ry < -4) ry = 32;
        rArr.setY(i, ry);
      }
      rArr.needsUpdate = true;
    }

    // Animate floating pickups & door pivots
    pickups.forEach((p) => {
      if (!p.collected) {
        p.mesh.rotation.y += dt * 1.4;
      } else if (p.kind !== 'treasure' && p.respawnTimer > 0) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.collected = false;
          p.mesh.visible = true;
        }
      }
    });

    doors.forEach((d) => {
      const target = d.isOpen ? 1 : 0;
      d.openProgress = THREE.MathUtils.damp(d.openProgress, target, 8, dt);
      d.pivot.rotation.y = -d.openProgress * (Math.PI * 0.48);
    });

    return thunderTriggered;
  };

  return {
    group,
    colliders,
    destructibles,
    doors,
    pickups,
    roadGraph,
    sunLight,
    hemiLight,
    cloudsGroup,
    birdsGroup,
    waterMesh,
    rainPoints,
    grassInstanced,
    updateEnvironment,
  };
}
