import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TacticalAudioEngine } from './audio';
import {
  MISSION_CATALOG,
  OUTFIT_CATALOG,
  VEHICLE_CATALOG,
  VEHICLE_SKINS,
  WATER_LEVEL,
  WEAPON_CATALOG,
  WEAPON_SKINS,
  WORLD_HALF_SIZE,
  WORLD_LANDMARKS,
} from './data';
import {
  CharacterRig,
  createCharacterRig,
  createCompanionDrone,
  createFirstPersonWeaponRig,
  createVehicleRig,
  VehicleRig,
} from './models';
import { createProceduralTexturePack, ProceduralTexturePack } from './textures';
import {
  ActiveMissionRuntime,
  CameraPerspective,
  GameModeId,
  GameSettings,
  HudSnapshot,
  MissionSpec,
  PlayerProgress,
  PlayerStance,
  VehicleCategory,
  VehicleSpec,
  WeatherType,
} from './types';
import { buildOpenWorld, getBiomeAt, groundHeightAt, WorldContext } from './world';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onProgressEvent: (event: {
    type:
      | 'kill'
      | 'headshot'
      | 'mission_complete'
      | 'treasure'
      | 'crate'
      | 'discover_biome'
      | 'drive_km'
      | 'player_dead'
      | 'ammo_sync';
    amount?: number;
    id?: string;
    credits?: number;
    xp?: number;
    weaponId?: string;
    ammoInMag?: number;
    reserveAmmo?: number;
  }) => void;
}

interface EnemyActor {
  id: number;
  role: 'enemy' | 'ally' | 'boss' | 'zombie';
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: 'patrol' | 'guard' | 'alert' | 'combat' | 'cover' | 'search' | 'retreat';
  homeX: number;
  homeZ: number;
  patrolAngle: number;
  lastKnownPlayerX: number;
  lastKnownPlayerZ: number;
  fireCooldown: number;
  strafeDir: number;
  strafeTimer: number;
  stunTimer: number;
  dead: boolean;
  respawnTimer: number;
}

interface WorldVehicle {
  uid: string;
  spec: VehicleSpec;
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  vy: number;
  health: number;
  fuel: number;
  occupiedByPlayer: boolean;
}

interface TracerEffect {
  line: THREE.Line;
  life: number;
}

interface ExplosionEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface GrenadeProjectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
}

// Reusable math helpers to avoid per-frame GC
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

export class RealStrikeEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private settings: GameSettings;
  private progress: PlayerProgress;
  private mode: GameModeId = 'free_roam';

  private isSoftwareGl = false;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTexturePack;
  private world!: WorldContext;
  public audio = new TacticalAudioEngine();

  private playerRig!: CharacterRig;
  private fpWeaponRig: THREE.Group | null = null;
  private droneMesh: THREE.Group | null = null;
  private stormCylinder: THREE.Mesh | null = null;

  private enemies: EnemyActor[] = [];
  private vehicles: WorldVehicle[] = [];
  private tracers: TracerEffect[] = [];
  private explosions: ExplosionEffect[] = [];
  private grenades: GrenadeProjectile[] = [];
  private raycaster = new THREE.Raycaster();

  private frameId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private paused = false;
  private disposed = false;

  // Player state
  private px = 0;
  private py = 2;
  private pz = 12;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private playerYaw = Math.PI;
  private camYaw = Math.PI;
  private camPitch = 0.14;
  private cameraMode: CameraPerspective = 'third_person';
  private stance: PlayerStance = 'stand';
  private isGrounded = true;
  private inWater = false;

  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private maxArmor = 100;
  private stamina = 100;
  private maxStamina = 100;

  // Combat state
  private activeSlot = 0;
  private fireCooldown = 0;
  private reloading = false;
  private reloadTimer = 0;
  private recoilPitch = 0;
  private cameraShake = 0;
  private muzzleFlashTimer = 0;
  private hitMarkerTimer = 0;
  private hitMarkerCrit = false;
  private damageFlashTimer = 0;
  private footstepTimer = 0;

  // Vehicle state
  private activeVehicle: WorldVehicle | null = null;
  private drivenAccumKm = 0;

  // Mode / Mission / Weather state
  private timeOfDayHours = 10.5;
  private weather: WeatherType = 'sunshine';
  private score = 0;
  private sessionKills = 0;
  private wave = 1;
  private zoneRadius = 700;
  private activeMission: ActiveMissionRuntime | null = null;
  private killFeed: Array<{ id: number; text: string; time: number }> = [];
  private killFeedSeq = 1;
  private randomEventText: string | null = null;
  private randomEventTimer = 0;
  private worldEventCooldown = 28;
  private hudEmitTimer = 0;
  private fpsSmooth = 60;

  // Photo mode
  private photoMode = false;
  private photoYaw = 0;
  private photoPitch = 0.25;
  private photoDist = 5.5;

  // Input state
  private keys: Record<string, boolean> = {};
  private pointerDownFire = false;
  private pointerDownAim = false;
  private touchMove = { x: 0, y: 0, sprint: false };
  private touchFire = false;
  private touchAim = false;
  private gyroEnabled = false;
  private lastGyroBeta: number | null = null;
  private lastGyroGamma: number | null = null;

  constructor(
    container: HTMLElement,
    settings: GameSettings,
    progress: PlayerProgress,
    mode: GameModeId,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = settings;
    this.progress = progress;
    this.mode = mode;
    this.callbacks = callbacks;

    this.initRendererAndScene();
    this.initWorldAndActors();
    this.bindInputEvents();
    this.startMode(mode);
    this.startLoop();
  }

  private initRendererAndScene(): void {
    this.isSoftwareGl = (() => {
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
    })();

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.settings.graphics !== 'low',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // supports Photo Mode capture
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const maxPr = this.settings.graphics === 'low' || this.settings.batterySaver ? 1 : 2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, maxPr));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.graphics !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, w / h, 0.12, 1150);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.textures = createProceduralTexturePack(this.renderer.capabilities.getMaxAnisotropy());
  }

  private initWorldAndActors(): void {
    this.world = buildOpenWorld(this.scene, this.textures, this.settings.graphics, this.isSoftwareGl);

    // Player character rig
    this.playerRig = createCharacterRig(this.progress.character, 'player', this.textures);
    this.py = groundHeightAt(this.px, this.pz);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.scene.add(this.playerRig.root);

    // Outfit armor bonus
    const outfit = OUTFIT_CATALOG.find((o) => o.id === this.progress.character.outfitId);
    this.maxArmor = 100 + (outfit?.armorBonus || 0);
    this.armor = Math.min(this.maxArmor, 50 + (outfit?.armorBonus || 0));

    // Companion Drone
    if (this.progress.character.companionDrone) {
      this.droneMesh = createCompanionDrone();
      this.scene.add(this.droneMesh);
    }

    this.rebuildFirstPersonWeapon();
    this.spawnWorldVehicles();

    // Battle Royale storm ring visual (hidden unless BR mode)
    const stormGeo = new THREE.CylinderGeometry(1, 1, 90, 48, 1, true);
    const stormMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.stormCylinder = new THREE.Mesh(stormGeo, stormMat);
    this.stormCylinder.visible = false;
    this.scene.add(this.stormCylinder);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private rebuildFirstPersonWeapon(): void {
    if (this.fpWeaponRig) {
      this.camera.remove(this.fpWeaponRig);
      this.fpWeaponRig = null;
    }
    const wId = this.progress.equippedWeaponIds[this.activeSlot] || 'vx47_ar';
    const spec = WEAPON_CATALOG.find((w) => w.id === wId) || WEAPON_CATALOG[0];
    const wState = this.progress.inventory.weaponStates[wId];
    const skin = WEAPON_SKINS.find((s) => s.id === wState?.skinId)?.hex || spec.color;
    this.fpWeaponRig = createFirstPersonWeaponRig(
      spec,
      skin,
      wState?.attachments?.muzzle || 'standard',
      wState?.attachments?.scope || 'red_dot'
    );
    this.fpWeaponRig.position.set(0.24, -0.22, -0.42);
    this.fpWeaponRig.visible = this.cameraMode === 'first_person' && !this.activeVehicle;
    this.camera.add(this.fpWeaponRig);
  }

  private spawnWorldVehicles(): void {
    const spawns: Array<{ id: string; x: number; z: number; yaw: number }> = [
      { id: 'apex_gt', x: -12, z: 24, yaw: 0.5 },
      { id: 'atlas_suv', x: 16, z: 32, yaw: -0.6 },
      { id: 'viper_moto', x: -265, z: 180, yaw: 1.2 },
      { id: 'nomad_jeep', x: 390, z: -145, yaw: -1.1 },
      { id: 'titan_truck', x: -22, z: 390, yaw: 0.1 },
      { id: 'riptide_boat', x: 252, z: 235, yaw: 0.9 },
      { id: 'kestrel_heli', x: 340, z: -430, yaw: 0 },
      { id: 'kestrel_heli', x: -32, z: -12, yaw: 0.4 }, // city plaza helipad access
    ];
    const skinHex =
      VEHICLE_SKINS.find((s) => s.id === this.progress.selectedVehicleSkin)?.hex || '';

    spawns.forEach((sp, i) => {
      const spec = VEHICLE_CATALOG.find((v) => v.id === sp.id) || VEHICLE_CATALOG[0];
      const rig = createVehicleRig(spec, skinHex, this.textures);
      const y =
        spec.category === 'boat'
          ? WATER_LEVEL - 0.15
          : Math.max(WATER_LEVEL + 0.1, groundHeightAt(sp.x, sp.z));
      rig.root.position.set(sp.x, y, sp.z);
      rig.root.rotation.y = sp.yaw;
      this.scene.add(rig.root);
      this.vehicles.push({
        uid: `veh_${i}_${spec.id}`,
        spec,
        rig,
        x: sp.x,
        y,
        z: sp.z,
        yaw: sp.yaw,
        speed: 0,
        vy: 0,
        health: spec.maxHealth,
        fuel: spec.maxFuel,
        occupiedByPlayer: false,
      });
    });
  }

  public startMode(mode: GameModeId): void {
    this.mode = mode;
    this.clearEnemies();
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.score = 0;
    this.sessionKills = 0;
    this.wave = 1;
    this.zoneRadius = 700;
    this.activeMission = null;

    if (this.activeVehicle) {
      this.exitVehicle();
    }

    if (mode === 'training_ground') {
      this.teleportPlayer(150, -96);
      this.timeOfDayHours = 11.5;
      this.weather = 'sunshine';
      this.spawnEnemyGroup(150, -135, 3, 'enemy');
    } else if (mode === 'zombie_survival') {
      this.teleportPlayer(-280, 190);
      this.timeOfDayHours = 22.5;
      this.weather = 'fog';
      this.spawnWave(1, 'zombie');
    } else if (mode === 'survival') {
      this.teleportPlayer(340, -410);
      this.timeOfDayHours = 16.5;
      this.weather = 'sunshine';
      this.spawnWave(1, 'enemy');
    } else if (mode === 'team_deathmatch' || mode === 'multiplayer_skirmish') {
      this.teleportPlayer(0, 85);
      this.timeOfDayHours = 13;
      this.weather = 'sunshine';
      // 4 Allies vs 6 Enemies
      this.spawnEnemyGroup(0, 65, 4, 'ally');
      this.spawnEnemyGroup(0, -65, 6, 'enemy');
    } else if (mode === 'battle_royale') {
      this.teleportPlayer(20, -20);
      this.timeOfDayHours = 17.2;
      this.weather = 'sunshine';
      this.zoneRadius = 460;
      this.spawnEnemyGroup(80, -80, 5, 'enemy');
      this.spawnEnemyGroup(-140, 120, 5, 'enemy');
      this.spawnEnemyGroup(220, 180, 4, 'enemy');
    } else if (mode === 'story_campaign') {
      const nextMission =
        MISSION_CATALOG.find((m) => !this.progress.missionsCompleted.includes(m.id)) ||
        MISSION_CATALOG[0];
      this.teleportPlayer(0, 12);
      this.startMission(nextMission);
    } else {
      // Free Roam / Offline Practice
      this.teleportPlayer(0, 12);
      this.timeOfDayHours = 10.5;
      this.weather = 'sunshine';
      this.spawnOpenWorldPatrols();
    }

    if (this.stormCylinder) {
      this.stormCylinder.visible = mode === 'battle_royale';
    }
  }

  private spawnOpenWorldPatrols(): void {
    this.spawnEnemyGroup(35, -35, 3, 'enemy');
    this.spawnEnemyGroup(-280, 190, 3, 'enemy');
    this.spawnEnemyGroup(340, -430, 5, 'enemy');
    this.spawnEnemyGroup(420, -160, 4, 'enemy');
    this.spawnEnemyGroup(-40, 430, 4, 'enemy');
    this.spawnEnemyGroup(-460, -390, 3, 'enemy');
  }

  private clearEnemies(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
    }
    this.enemies = [];
  }

  private spawnEnemyGroup(
    cx: number,
    cz: number,
    count: number,
    role: 'enemy' | 'ally' | 'boss' | 'zombie'
  ): void {
    const diffMult =
      this.settings.difficulty === 'easy'
        ? 0.7
        : this.settings.difficulty === 'hard'
          ? 1.35
          : this.settings.difficulty === 'extreme'
            ? 1.75
            : 1.0;

    for (let i = 0; i < count; i++) {
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 10 + Math.random() * 24;
      const ex = cx + Math.cos(angle) * dist;
      const ez = cz + Math.sin(angle) * dist;
      const ey = Math.max(WATER_LEVEL + 0.2, groundHeightAt(ex, ez));
      const rig = createCharacterRig(this.progress.character, role, this.textures);
      rig.root.position.set(ex, ey, ez);
      this.scene.add(rig.root);

      const baseHp = role === 'boss' ? 480 : role === 'zombie' ? 85 : 100;
      const maxHp = Math.round(baseHp * (role === 'ally' ? 1.2 : diffMult));

      this.enemies.push({
        id: Math.floor(Math.random() * 1e9),
        role,
        rig,
        x: ex,
        y: ey,
        z: ez,
        vx: 0,
        vz: 0,
        yaw: Math.random() * Math.PI * 2,
        hp: maxHp,
        maxHp,
        state: 'patrol',
        homeX: ex,
        homeZ: ez,
        patrolAngle: Math.random() * Math.PI * 2,
        lastKnownPlayerX: this.px,
        lastKnownPlayerZ: this.pz,
        fireCooldown: 0.6 + Math.random(),
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        strafeTimer: 1.5,
        stunTimer: 0,
        dead: false,
        respawnTimer: 0,
      });
    }
  }

  private spawnWave(waveNum: number, role: 'enemy' | 'zombie'): void {
    this.wave = waveNum;
    const count = 4 + waveNum * 2;
    const angleOffset = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const a = angleOffset + (i / count) * Math.PI * 2;
      const sx = this.px + Math.cos(a) * (42 + Math.random() * 20);
      const sz = this.pz + Math.sin(a) * (42 + Math.random() * 20);
      this.spawnEnemyGroup(sx, sz, 1, role);
    }
    this.pushKillFeed(`Wave ${waveNum} incoming (${count} hostiles)`);
  }

  public startMission(spec: MissionSpec): void {
    this.clearEnemies();
    this.activeMission = {
      spec,
      stage: 'approach',
      progress: 0,
      goal: spec.targetKills || 5,
      timerRemaining: spec.targetTimeSec || 0,
      checkpointReached: false,
    };
    this.spawnEnemyGroup(spec.targetX, spec.targetZ, spec.targetKills || 5, 'enemy');
    if (spec.hasBoss) {
      this.spawnEnemyGroup(spec.targetX + 8, spec.targetZ - 6, 1, 'boss');
    }
    if (spec.spawnVehicleId) {
      this.summonVehicle(spec.spawnVehicleId);
    }
    this.audio.playCommsCue();
    this.pushKillFeed(`Operation Started: ${spec.title}`);
  }

  public summonVehicle(vehicleId: string): void {
    const spec = VEHICLE_CATALOG.find((v) => v.id === vehicleId);
    if (!spec) return;
    const skinHex =
      VEHICLE_SKINS.find((s) => s.id === this.progress.selectedVehicleSkin)?.hex || '';
    const rig = createVehicleRig(spec, skinHex, this.textures);
    const sx = this.px + Math.sin(this.camYaw) * 7;
    const sz = this.pz + Math.cos(this.camYaw) * 7;
    const sy = spec.category === 'boat' ? WATER_LEVEL - 0.15 : Math.max(WATER_LEVEL + 0.1, groundHeightAt(sx, sz));
    rig.root.position.set(sx, sy, sz);
    rig.root.rotation.y = this.camYaw;
    this.scene.add(rig.root);
    this.vehicles.push({
      uid: `summon_${Date.now()}`,
      spec,
      rig,
      x: sx,
      y: sy,
      z: sz,
      yaw: this.camYaw,
      speed: 0,
      vy: 0,
      health: spec.maxHealth,
      fuel: spec.maxFuel,
      occupiedByPlayer: false,
    });
    this.pushKillFeed(`Delivered ${spec.name} nearby`);
  }

  public teleportPlayer(x: number, z: number): void {
    if (this.activeVehicle) this.exitVehicle();
    this.px = x;
    this.pz = z;
    this.py = Math.max(WATER_LEVEL - 0.3, groundHeightAt(x, z));
    this.pvy = 0;
    this.playerRig.root.position.set(this.px, this.py, this.pz);
  }

  public updateSettings(next: GameSettings): void {
    this.settings = next;
    this.audio.setVolumes(next.musicVolume, next.sfxVolume, next.voiceVolume);
    this.gyroEnabled = next.gyroscope;
    const maxPr = next.graphics === 'low' || next.batterySaver ? 1 : 2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, maxPr));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.graphics !== 'low';
  }

  public updateProgressRef(next: PlayerProgress): void {
    const prevChar = this.progress.character;
    this.progress = next;
    this.activeSlot = next.activeWeaponSlot;

    const charChanged =
      prevChar.gender !== next.character.gender ||
      prevChar.skinTone !== next.character.skinTone ||
      prevChar.hairStyle !== next.character.hairStyle ||
      prevChar.hairColor !== next.character.hairColor ||
      prevChar.outfitId !== next.character.outfitId ||
      prevChar.facePreset !== next.character.facePreset;

    if (charChanged && this.playerRig) {
      const wasVisible = this.playerRig.root.visible;
      this.scene.remove(this.playerRig.root);
      this.playerRig = createCharacterRig(next.character, 'player', this.textures);
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.root.visible = wasVisible;
      this.scene.add(this.playerRig.root);

      const outfit = OUTFIT_CATALOG.find((o) => o.id === next.character.outfitId);
      this.maxArmor = 100 + (outfit?.armorBonus || 0);
      this.armor = Math.min(this.maxArmor, this.armor);
    }

    if (next.character.companionDrone && !this.droneMesh) {
      this.droneMesh = createCompanionDrone();
      this.scene.add(this.droneMesh);
    } else if (!next.character.companionDrone && this.droneMesh) {
      this.scene.remove(this.droneMesh);
      this.droneMesh = null;
    }

    this.rebuildFirstPersonWeapon();
  }

  public setWeather(w: WeatherType): void {
    this.weather = w;
    this.audio.setWeatherRain(w === 'rain' || w === 'thunderstorm');
  }

  public setTimeOfDay(hours: number): void {
    this.timeOfDayHours = ((hours % 24) + 24) % 24;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
  }

  public toggleCameraPerspective(): void {
    this.cameraMode = this.cameraMode === 'third_person' ? 'first_person' : 'third_person';
    this.playerRig.root.visible = this.cameraMode === 'third_person' || Boolean(this.activeVehicle);
    if (this.fpWeaponRig) {
      this.fpWeaponRig.visible = this.cameraMode === 'first_person' && !this.activeVehicle;
    }
  }

  public togglePhotoMode(): void {
    this.photoMode = !this.photoMode;
    if (this.photoMode) {
      this.photoYaw = this.camYaw;
      this.photoPitch = 0.25;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
  }

  public capturePhotoDataUrl(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public toggleCrouch(): void {
    if (this.stance === 'stand') this.stance = 'crouch';
    else if (this.stance === 'crouch') this.stance = 'prone';
    else this.stance = 'stand';
  }

  public triggerJump(): void {
    if (this.activeVehicle && this.activeVehicle.spec.category === 'helicopter') return;
    if (this.isGrounded && !this.inWater) {
      this.pvy = 8.4;
      this.isGrounded = false;
      this.stance = 'stand';
    }
  }

  public triggerReload(): void {
    if (this.reloading || this.activeVehicle) return;
    const wId = this.progress.equippedWeaponIds[this.activeSlot];
    const spec = WEAPON_CATALOG.find((w) => w.id === wId);
    const wState = this.progress.inventory.weaponStates[wId];
    if (!spec || !wState) return;
    if (wState.ammoInMag >= spec.magSize || wState.reserveAmmo <= 0) return;
    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.audio.playReload();
  }

  public switchWeapon(slotIndex?: number): void {
    if (this.reloading) {
      this.reloading = false;
      this.reloadTimer = 0;
    }
    const count = this.progress.equippedWeaponIds.length;
    if (count === 0) return;
    this.activeSlot =
      typeof slotIndex === 'number'
        ? Math.max(0, Math.min(count - 1, slotIndex))
        : (this.activeSlot + 1) % count;
    this.rebuildFirstPersonWeapon();
  }

  public throwGrenade(): void {
    if (this.progress.inventory.grenades <= 0 || this.activeVehicle) return;
    this.progress.inventory.grenades -= 1;
    const gMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.4, metalness: 0.6 })
    );
    const origin = new THREE.Vector3(this.px, this.py + 1.5, this.pz);
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    gMesh.position.copy(origin);
    this.scene.add(gMesh);
    this.grenades.push({
      mesh: gMesh,
      pos: origin,
      vel: dir.multiplyScalar(22).add(new THREE.Vector3(0, 6.5, 0)),
      fuse: 1.9,
    });
    this.audio.playCommsCue();
  }

  public useMedkit(): void {
    if (this.progress.inventory.medkits <= 0 || this.health >= this.maxHealth) return;
    this.progress.inventory.medkits -= 1;
    this.health = Math.min(this.maxHealth, this.health + 55);
    this.audio.playCommsCue();
  }

  public useArmorPlate(): void {
    if (this.progress.inventory.armorPlates <= 0 || this.armor >= this.maxArmor) return;
    this.progress.inventory.armorPlates -= 1;
    this.armor = Math.min(this.maxArmor, this.armor + 50);
    this.audio.playCommsCue();
  }

  public toggleVehicleOrInteract(): void {
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }

    // Check nearby door
    for (const d of this.world.doors) {
      if (Math.hypot(this.px - d.x, this.pz - d.z) < 4.2) {
        d.isOpen = !d.isOpen;
        this.audio.playReload();
        return;
      }
    }

    // Check nearby vehicle
    let bestVeh: WorldVehicle | null = null;
    let bestDist = 5.5;
    for (const v of this.vehicles) {
      const dist = Math.hypot(this.px - v.x, this.pz - v.z);
      if (dist < bestDist && v.health > 0) {
        bestDist = dist;
        bestVeh = v;
      }
    }
    if (bestVeh) {
      this.enterVehicle(bestVeh);
    }
  }

  private enterVehicle(v: WorldVehicle): void {
    this.activeVehicle = v;
    v.occupiedByPlayer = true;
    this.playerRig.root.visible = false;
    if (this.fpWeaponRig) this.fpWeaponRig.visible = false;
    this.audio.playCommsCue();
  }

  private exitVehicle(): void {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    v.occupiedByPlayer = false;
    this.px = v.x + Math.cos(v.yaw) * 3.2;
    this.pz = v.z - Math.sin(v.yaw) * 3.2;
    this.py = Math.max(WATER_LEVEL - 0.2, groundHeightAt(this.px, this.pz));
    this.activeVehicle = null;
    this.playerRig.root.visible = this.cameraMode === 'third_person';
    if (this.fpWeaponRig) this.fpWeaponRig.visible = this.cameraMode === 'first_person';
    this.audio.updateVehicleEngine(false, 0);
  }

  // Touch input bridges
  public setTouchMove(x: number, y: number, sprint: boolean): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
    this.touchMove.sprint = sprint;
  }

  public addLookDelta(dx: number, dy: number): void {
    const sens = (this.pointerDownAim || this.touchAim ? this.settings.aimSensitivity : this.settings.cameraSensitivity) * 0.0042;
    if (this.photoMode) {
      this.photoYaw -= dx * sens;
      this.photoPitch = THREE.MathUtils.clamp(this.photoPitch + dy * sens, -0.6, 1.2);
      return;
    }
    this.camYaw -= dx * sens;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens, -1.15, 1.15);
  }

  public setTouchFire(active: boolean): void {
    this.audio.init();
    this.touchFire = active;
  }

  public setTouchAim(active: boolean): void {
    this.touchAim = active;
  }

  private bindInputEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('deviceorientation', this.onDeviceOrientation);

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private onWheel = (e: WheelEvent) => {
    if (this.photoMode) {
      this.photoDist = THREE.MathUtils.clamp(this.photoDist + e.deltaY * 0.005, 2.5, 16);
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    this.audio.init();
    if (this.paused || this.photoMode) return;
    if (document.pointerLockElement !== this.renderer.domElement && window.innerWidth > 900) {
      this.renderer.domElement.requestPointerLock?.();
    }
    if (e.button === 0) this.pointerDownFire = true;
    if (e.button === 2) this.pointerDownAim = true;
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.pointerDownFire = false;
    if (e.button === 2) this.pointerDownAim = false;
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.paused) return;
    if (document.pointerLockElement === this.renderer.domElement || this.photoMode && e.buttons === 1) {
      this.addLookDelta(e.movementX, e.movementY);
    }
  };

  private onDeviceOrientation = (e: DeviceOrientationEvent) => {
    if (!this.gyroEnabled || this.paused) return;
    if (e.beta === null || e.gamma === null) return;
    if (this.lastGyroBeta !== null && this.lastGyroGamma !== null) {
      const dGamma = (e.gamma - this.lastGyroGamma) * 0.015;
      const dBeta = (e.beta - this.lastGyroBeta) * 0.012;
      this.camYaw -= dGamma;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dBeta, -1.1, 1.1);
    }
    this.lastGyroBeta = e.beta;
    this.lastGyroGamma = e.gamma;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;
    if (this.paused) return;
    if (e.code === 'KeyV') this.toggleCameraPerspective();
    if (e.code === 'KeyC') this.toggleCrouch();
    if (e.code === 'KeyZ') this.stance = this.stance === 'prone' ? 'stand' : 'prone';
    if (e.code === 'KeyR') this.triggerReload();
    if (e.code === 'KeyE') this.toggleVehicleOrInteract();
    if (e.code === 'KeyG') this.throwGrenade();
    if (e.code === 'KeyH') this.useMedkit();
    if (e.code === 'KeyB') this.useArmorPlate();
    if (e.code === 'Digit1') this.switchWeapon(0);
    if (e.code === 'Digit2') this.switchWeapon(1);
    if (e.code === 'Digit3') this.switchWeapon(2);
    if (e.code === 'Space') this.triggerJump();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private pushKillFeed(text: string): void {
    this.killFeed.unshift({ id: this.killFeedSeq++, text, time: 5.5 });
    if (this.killFeed.length > 4) this.killFeed.pop();
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      if (rawDt > 0) {
        this.fpsSmooth = THREE.MathUtils.lerp(this.fpsSmooth, Math.min(60, 1 / rawDt), 0.1);
      }

      if (!this.paused) {
        this.updateGame(dt);
      }
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateGame(dt: number): void {
    this.elapsed += dt;
    // Advance day/night slowly (1 game hour per ~50 real seconds)
    this.timeOfDayHours = (this.timeOfDayHours + dt * 0.02) % 24;

    if (this.photoMode) {
      this.updateCamera(dt);
      return;
    }

    if (this.activeVehicle) {
      this.updateVehicleControl(dt);
    } else {
      this.updatePlayerMovement(dt);
    }

    this.updateCombat(dt);
    this.updateEnemies(dt);
    this.updateEffectsAndGrenades(dt);
    this.updatePickupsAndBiomes(dt);
    this.updateMissionsAndEvents(dt);
    this.updateCamera(dt);

    const thunder = this.world.updateEnvironment(
      dt,
      this.elapsed,
      this.timeOfDayHours,
      this.weather,
      _v1.set(this.px, this.py, this.pz),
      this.isSoftwareGl
    );
    if (thunder) {
      this.audio.playThunder();
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.06) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayerMovement(dt: number): void {
    const wId = this.progress.equippedWeaponIds[this.activeSlot];
    const spec = WEAPON_CATALOG.find((w) => w.id === wId) || WEAPON_CATALOG[0];

    let fwd = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
    let strafe = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0);
    if (Math.abs(this.touchMove.x) > 0.08 || Math.abs(this.touchMove.y) > 0.08) {
      strafe = this.touchMove.x;
      fwd = -this.touchMove.y;
    }

    const wantSprint = (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchMove.sprint) && fwd > 0.2;
    const sprinting = wantSprint && this.stamina > 5 && this.stance === 'stand';
    if (sprinting) {
      this.stamina = Math.max(0, this.stamina - dt * 22);
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + dt * 16);
    }

    const gh = groundHeightAt(this.px, this.pz);
    this.inWater = gh < WATER_LEVEL - 0.55;
    if (this.inWater) {
      this.stance = 'swim';
    } else if (this.stance === 'swim') {
      this.stance = 'stand';
    }

    const isAiming = this.pointerDownAim || this.touchAim;
    let baseSpeed = 6.8 * spec.moveSpeedMult;
    if (sprinting) baseSpeed *= 1.55;
    else if (this.stance === 'crouch') baseSpeed *= 0.62;
    else if (this.stance === 'prone') baseSpeed *= 0.36;
    else if (this.stance === 'swim') baseSpeed *= 0.58;
    if (isAiming) baseSpeed *= 0.72;

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    // Forward direction is (-sinY, -cosY) when camYaw=0 looks down -Z
    const moveX = -sinY * fwd + cosY * strafe;
    const moveZ = -cosY * fwd - sinY * strafe;
    const mag = Math.hypot(moveX, moveZ);

    if (mag > 0.01) {
      this.pvx = (moveX / mag) * baseSpeed;
      this.pvz = (moveZ / mag) * baseSpeed;
      // Rotate character smoothly toward camera or move heading
      const targetYaw = isAiming || this.cameraMode === 'first_person' ? this.camYaw + Math.PI : Math.atan2(this.pvx, this.pvz);
      const diff = Math.atan2(Math.sin(targetYaw - this.playerYaw), Math.cos(targetYaw - this.playerYaw));
      this.playerYaw += diff * Math.min(1, dt * 14);
    } else {
      this.pvx = THREE.MathUtils.damp(this.pvx, 0, 14, dt);
      this.pvz = THREE.MathUtils.damp(this.pvz, 0, 14, dt);
      if (isAiming) {
        const targetYaw = this.camYaw + Math.PI;
        const diff = Math.atan2(Math.sin(targetYaw - this.playerYaw), Math.cos(targetYaw - this.playerYaw));
        this.playerYaw += diff * Math.min(1, dt * 16);
      }
    }

    let nextX = THREE.MathUtils.clamp(this.px + this.pvx * dt, -WORLD_HALF_SIZE + 12, WORLD_HALF_SIZE - 12);
    let nextZ = THREE.MathUtils.clamp(this.pz + this.pvz * dt, -WORLD_HALF_SIZE + 12, WORLD_HALF_SIZE - 12);

    // Building collider resolution + parkour low-ledge step
    for (const c of this.world.colliders) {
      if (this.py < c.maxY - 1.2) {
        const pad = 0.55;
        if (nextX > c.minX - pad && nextX < c.maxX + pad && nextZ > c.minZ - pad && nextZ < c.maxZ + pad) {
          const dLeft = Math.abs(nextX - (c.minX - pad));
          const dRight = Math.abs(nextX - (c.maxX + pad));
          const dTop = Math.abs(nextZ - (c.minZ - pad));
          const dBot = Math.abs(nextZ - (c.maxZ + pad));
          const m = Math.min(dLeft, dRight, dTop, dBot);
          if (m === dLeft) nextX = c.minX - pad;
          else if (m === dRight) nextX = c.maxX + pad;
          else if (m === dTop) nextZ = c.minZ - pad;
          else nextZ = c.maxZ + pad;
        }
      }
    }

    this.px = nextX;
    this.pz = nextZ;

    // Vertical physics & swimming buoyancy
    const newGh = groundHeightAt(this.px, this.pz);
    const floorY = this.inWater ? WATER_LEVEL - 0.9 : newGh;
    if (!this.isGrounded || this.py > floorY + 0.05) {
      this.pvy -= 22 * dt;
      this.py += this.pvy * dt;
      if (this.py <= floorY) {
        this.py = floorY;
        this.pvy = 0;
        this.isGrounded = true;
      }
    } else {
      this.py = floorY;
      this.pvy = 0;
      this.isGrounded = true;
    }

    const horizSpeed = Math.hypot(this.pvx, this.pvz);
    if (horizSpeed > 0.8 && this.isGrounded) {
      this.footstepTimer -= dt * (sprinting ? 1.5 : 1);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.36;
        const surf = this.inWater ? 'water' : Math.hypot(this.px - 420, this.pz + 160) < 200 ? 'sand' : Math.hypot(this.px, this.pz) < 170 ? 'asphalt' : 'grass';
        this.audio.playFootstep(surf);
      }
    }

    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.animate(dt, horizSpeed, this.stance, isAiming, this.elapsed);

    // Companion Drone follow & assist pulse
    if (this.droneMesh) {
      const targetDx = this.px + Math.cos(this.camYaw) * 1.4;
      const targetDy = this.py + 2.35 + Math.sin(this.elapsed * 3) * 0.14;
      const targetDz = this.pz - Math.sin(this.camYaw) * 1.4;
      this.droneMesh.position.lerp(_v1.set(targetDx, targetDy, targetDz), Math.min(1, dt * 6));
      this.droneMesh.rotation.y = this.camYaw + Math.PI;
    }
  }

  private updateVehicleControl(dt: number): void {
    const v = this.activeVehicle!;
    const spec = v.spec;

    let throttle = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
    let steer = (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) - (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0);
    if (Math.abs(this.touchMove.x) > 0.08 || Math.abs(this.touchMove.y) > 0.08) {
      steer = -this.touchMove.x;
      throttle = -this.touchMove.y;
    }

    if (v.fuel <= 0) throttle = 0;

    if (spec.category === 'helicopter') {
      const ascend = (this.keys['Space'] || this.touchFire ? 1 : 0) - (this.keys['KeyC'] ? 1 : 0);
      v.vy = THREE.MathUtils.damp(v.vy, ascend * 14, 4, dt);
      v.y = Math.max(groundHeightAt(v.x, v.z) + 0.2, v.y + v.vy * dt);
      v.speed = THREE.MathUtils.damp(v.speed, throttle * spec.maxSpeed, 2.5, dt);
      v.yaw += steer * spec.handling * dt;
      const moveDist = v.speed * dt;
      v.x += Math.sin(v.yaw) * moveDist;
      v.z += Math.cos(v.yaw) * moveDist;
      v.rig.root.rotation.x = THREE.MathUtils.damp(v.rig.root.rotation.x, throttle * 0.22, 5, dt);
      v.rig.root.rotation.z = THREE.MathUtils.damp(v.rig.root.rotation.z, steer * 0.28, 5, dt);
      if (v.rig.mainRotor) v.rig.mainRotor.rotation.y += dt * 26;
      if (v.rig.tailRotor) v.rig.tailRotor.rotation.x += dt * 32;
    } else {
      if (throttle !== 0) {
        v.speed = THREE.MathUtils.clamp(
          v.speed + throttle * spec.acceleration * dt,
          -spec.maxSpeed * 0.4,
          spec.maxSpeed
        );
        v.fuel = Math.max(0, v.fuel - dt * 0.6);
      } else {
        v.speed = THREE.MathUtils.damp(v.speed, 0, 2.6, dt);
      }

      const steerFactor = Math.min(1, Math.abs(v.speed) / 8) * (v.speed >= 0 ? 1 : -1);
      v.yaw += steer * spec.handling * steerFactor * dt;

      const nx = THREE.MathUtils.clamp(v.x + Math.sin(v.yaw) * v.speed * dt, -WORLD_HALF_SIZE + 15, WORLD_HALF_SIZE - 15);
      const nz = THREE.MathUtils.clamp(v.z + Math.cos(v.yaw) * v.speed * dt, -WORLD_HALF_SIZE + 15, WORLD_HALF_SIZE - 15);

      const nextGh = groundHeightAt(nx, nz);
      if (spec.category === 'boat') {
        if (nextGh < WATER_LEVEL - 0.1) {
          v.x = nx;
          v.z = nz;
        } else {
          v.speed *= -0.25;
        }
        v.y = WATER_LEVEL - 0.15 + Math.sin(this.elapsed * 3) * 0.08;
      } else {
        // Ground vehicles avoid deep water & building walls
        let hitWall = false;
        for (const c of this.world.colliders) {
          if (nx > c.minX - 1.5 && nx < c.maxX + 1.5 && nz > c.minZ - 1.5 && nz < c.maxZ + 1.5) {
            hitWall = true;
            break;
          }
        }
        if (hitWall || nextGh < WATER_LEVEL - 0.8) {
          v.speed *= -0.35;
        } else {
          v.x = nx;
          v.z = nz;
        }
        v.y = groundHeightAt(v.x, v.z);
        const aheadY = groundHeightAt(v.x + Math.sin(v.yaw) * 2, v.z + Math.cos(v.yaw) * 2);
        v.rig.root.rotation.x = THREE.MathUtils.damp(v.rig.root.rotation.x, -Math.atan2(aheadY - v.y, 2) * 0.7, 8, dt);
      }

      for (const w of v.rig.wheels) {
        w.rotation.x += (v.speed * dt) / 0.42;
      }
    }

    v.rig.root.position.set(v.x, v.y, v.z);
    v.rig.root.rotation.y = v.yaw;
    this.px = v.x;
    this.py = v.y;
    this.pz = v.z;

    const kmDelta = (Math.abs(v.speed) * dt) / 1000;
    this.drivenAccumKm += kmDelta;
    if (this.drivenAccumKm >= 0.1) {
      this.callbacks.onProgressEvent({ type: 'drive_km', amount: this.drivenAccumKm });
      this.drivenAccumKm = 0;
    }

    this.audio.updateVehicleEngine(true, Math.abs(v.speed) / spec.maxSpeed, spec.category === 'helicopter');
  }

  private updateCombat(dt: number): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer -= dt;
    if (this.damageFlashTimer > 0) this.damageFlashTimer -= dt;
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0 && this.fpWeaponRig) {
        const fl = this.fpWeaponRig.getObjectByName('muzzleFlash');
        if (fl) fl.visible = false;
      }
    }

    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 10, dt);

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.finishReload();
      }
      return;
    }

    if (this.activeVehicle) return;

    const wId = this.progress.equippedWeaponIds[this.activeSlot];
    const spec = WEAPON_CATALOG.find((w) => w.id === wId) || WEAPON_CATALOG[0];
    const wState = this.progress.inventory.weaponStates[wId];

    // Optional Auto-Fire when crosshair aligns with an enemy
    let autoTrigger = false;
    if (this.settings.autoFire) {
      this.camera.getWorldPosition(_rayOrigin);
      this.camera.getWorldDirection(_rayDir);
      for (const e of this.enemies) {
        if (e.dead || e.role === 'ally') continue;
        _v1.set(e.x, e.y + 1.25, e.z).sub(_rayOrigin);
        const dist = _v1.length();
        if (dist < spec.range) {
          _v1.normalize();
          if (_v1.dot(_rayDir) > 0.9965) {
            autoTrigger = true;
            break;
          }
        }
      }
    }

    // Optional Aim Assist subtle lock-on while aiming
    if (this.settings.aimAssist && (this.pointerDownAim || this.touchAim)) {
      this.camera.getWorldPosition(_rayOrigin);
      this.camera.getWorldDirection(_rayDir);
      for (const e of this.enemies) {
        if (e.dead || e.role === 'ally') continue;
        _v1.set(e.x, e.y + 1.3, e.z).sub(_rayOrigin);
        const d = _v1.length();
        if (d < 85) {
          _v1.normalize();
          if (_v1.dot(_rayDir) > 0.975) {
            const targetYaw = Math.atan2(-_v1.x, -_v1.z);
            const diffYaw = Math.atan2(Math.sin(targetYaw - this.camYaw), Math.cos(targetYaw - this.camYaw));
            this.camYaw += diffYaw * Math.min(1, dt * 4.5);
            break;
          }
        }
      }
    }

    const firing = this.pointerDownFire || this.touchFire || autoTrigger;
    if (firing && this.fireCooldown <= 0) {
      if (wState && wState.ammoInMag > 0) {
        this.fireWeapon(spec, wState);
        if (!spec.automatic) {
          this.pointerDownFire = false;
        }
      } else {
        this.triggerReload();
      }
    }
  }

  private finishReload(): void {
    this.reloading = false;
    const wId = this.progress.equippedWeaponIds[this.activeSlot];
    const spec = WEAPON_CATALOG.find((w) => w.id === wId);
    const wState = this.progress.inventory.weaponStates[wId];
    if (!spec || !wState) return;
    const needed = spec.magSize - wState.ammoInMag;
    const transfer = Math.min(needed, wState.reserveAmmo);
    wState.ammoInMag += transfer;
    wState.reserveAmmo -= transfer;
    this.callbacks.onProgressEvent({
      type: 'ammo_sync',
      weaponId: wId,
      ammoInMag: wState.ammoInMag,
      reserveAmmo: wState.reserveAmmo,
    });
  }

  private fireWeapon(spec: typeof WEAPON_CATALOG[0], wState: PlayerProgress['inventory']['weaponStates'][string]): void {
    wState.ammoInMag -= 1;
    this.fireCooldown = 60 / spec.fireRateRpm;
    const suppressed = wState.attachments?.muzzle === 'suppressor';
    const levelMult = 1 + (wState.level - 1) * 0.12;
    const dmg = spec.damage * levelMult;

    this.audio.playGunshot(spec.category, suppressed, 0);
    this.recoilPitch += spec.recoil;
    this.cameraShake = Math.min(0.25, this.cameraShake + spec.recoil * 1.4);

    if (this.fpWeaponRig) {
      const fl = this.fpWeaponRig.getObjectByName('muzzleFlash');
      if (fl) {
        fl.visible = true;
        fl.rotation.z = Math.random() * Math.PI;
      }
      this.muzzleFlashTimer = 0.055;
    }

    // Alert enemies within gunshot radius
    const alertRad = suppressed ? 26 : 85;
    for (const e of this.enemies) {
      if (!e.dead && e.role !== 'ally' && Math.hypot(e.x - this.px, e.z - this.pz) < alertRad) {
        e.state = 'combat';
        e.lastKnownPlayerX = this.px;
        e.lastKnownPlayerZ = this.pz;
      }
    }

    const pellets = spec.pellets || 1;
    const isAiming = this.pointerDownAim || this.touchAim;
    const spreadAmt = spec.spread * (isAiming ? 0.38 : 1.0);

    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldDirection(_rayDir);

    for (let p = 0; p < pellets; p++) {
      _v2.copy(_rayDir);
      _v2.x += (Math.random() - 0.5) * spreadAmt;
      _v2.y += (Math.random() - 0.5) * spreadAmt;
      _v2.z += (Math.random() - 0.5) * spreadAmt;
      _v2.normalize();

      let closestT = spec.range;
      let hitEnemy: EnemyActor | null = null;
      let isHeadshot = false;
      let hitDestructible: typeof this.world.destructibles[0] | null = null;

      // Ray-cylinder check against Enemies
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (e.role === 'ally' && !this.settings.friendlyFire) continue;
        const ex = e.x - _rayOrigin.x;
        const ez = e.z - _rayOrigin.z;
        const proj = ex * _v2.x + ez * _v2.z;
        if (proj < 0.8 || proj > closestT) continue;
        const hitX = _rayOrigin.x + _v2.x * proj;
        const hitY = _rayOrigin.y + _v2.y * proj;
        const hitZ = _rayOrigin.z + _v2.z * proj;
        const rad = e.role === 'boss' ? 0.72 : 0.52;
        const distHoriz = Math.hypot(hitX - e.x, hitZ - e.z);
        const relY = hitY - e.y;
        if (distHoriz <= rad && relY >= 0 && relY <= (e.role === 'boss' ? 2.4 : 1.9)) {
          closestT = proj;
          hitEnemy = e;
          isHeadshot = relY >= (e.role === 'boss' ? 1.85 : 1.48);
        }
      }

      // Ray check against destructibles (barrels, crates, shooting targets)
      for (const d of this.world.destructibles) {
        if (d.destroyed) continue;
        _v3.set(d.x - _rayOrigin.x, d.y + 0.75 - _rayOrigin.y, d.z - _rayOrigin.z);
        const proj = _v3.dot(_v2);
        if (proj < 0.5 || proj > closestT) continue;
        const perpSq = _v3.lengthSq() - proj * proj;
        if (perpSq < 0.75) {
          closestT = proj;
          hitEnemy = null;
          hitDestructible = d;
        }
      }

      const endPoint = _v3.copy(_rayOrigin).addScaledVector(_v2, closestT);
      const startTracer =
        this.cameraMode === 'first_person'
          ? _v1.copy(_rayOrigin).addScaledVector(_v2, 0.9).add(new THREE.Vector3(0, -0.1, 0))
          : _v1.set(this.px, this.py + 1.45, this.pz);
      this.spawnTracer(startTracer, endPoint, spec.category === 'non_lethal' ? 0x22d3ee : 0xfde047);

      if (hitEnemy) {
        const finalDmg = dmg * (isHeadshot ? 1.85 : 1.0);
        this.damageEnemy(hitEnemy, finalDmg, isHeadshot, spec.category === 'non_lethal');
      } else if (hitDestructible) {
        this.damageDestructible(hitDestructible, dmg);
      }
    }

    this.callbacks.onProgressEvent({
      type: 'ammo_sync',
      weaponId: spec.id,
      ammoInMag: wState.ammoInMag,
      reserveAmmo: wState.reserveAmmo,
    });
  }

  private damageEnemy(e: EnemyActor, amount: number, crit: boolean, stun = false): void {
    e.hp -= amount;
    e.state = 'combat';
    e.lastKnownPlayerX = this.px;
    e.lastKnownPlayerZ = this.pz;
    if (stun) e.stunTimer = 2.6;

    this.hitMarkerTimer = 0.16;
    this.hitMarkerCrit = crit;
    this.audio.playHitmarker(crit);

    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      e.rig.root.visible = false;
      e.respawnTimer = this.mode === 'free_roam' || this.mode === 'training_ground' ? 22 : 9999;

      this.sessionKills += 1;
      const pts = e.role === 'boss' ? 500 : crit ? 150 : 100;
      this.score += pts;
      this.pushKillFeed(
        `${e.role === 'boss' ? 'Eliminated Commander' : e.role === 'zombie' ? 'Infected Down' : 'Hostile Eliminated'}${crit ? ' (Headshot)' : ''}`
      );
      this.callbacks.onProgressEvent({ type: 'kill', credits: e.role === 'boss' ? 250 : 35, xp: e.role === 'boss' ? 180 : 30 });
      if (crit) this.callbacks.onProgressEvent({ type: 'headshot' });

      if (this.activeMission && this.activeMission.stage !== 'completed') {
        this.activeMission.progress += 1;
      }
    }
  }

  private damageDestructible(d: typeof this.world.destructibles[0], amount: number): void {
    d.hp -= amount;
    this.hitMarkerTimer = 0.12;
    this.hitMarkerCrit = false;
    this.audio.playHitmarker(false);
    if (d.hp <= 0 && !d.destroyed) {
      d.destroyed = true;
      d.mesh.visible = false;
      d.respawnTimer = d.type === 'target' ? 4 : 30;
      if (d.type === 'barrel') {
        this.triggerExplosion(d.x, d.y + 0.6, d.z, 9, 130);
      } else if (d.type === 'crate') {
        this.score += 40;
        this.callbacks.onProgressEvent({ type: 'crate', credits: 45, xp: 20 });
        this.pushKillFeed('Supply Crate Broken (+45 CR)');
      } else if (d.type === 'target') {
        this.score += 50;
      }
    }
  }

  private triggerExplosion(x: number, y: number, z: number, radius: number, maxDamage: number): void {
    const distToPlayer = Math.hypot(x - this.px, z - this.pz);
    this.audio.playExplosion(Math.min(1, distToPlayer / 95));
    this.cameraShake = Math.max(this.cameraShake, Math.max(0, 1 - distToPlayer / 40) * 0.45);

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 })
    );
    sphere.position.set(x, y, z);
    this.scene.add(sphere);
    this.explosions.push({ mesh: sphere, life: 0.45, maxLife: 0.45 });

    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < radius) {
        this.damageEnemy(e, maxDamage * (1 - d / radius), false);
      }
    }
    if (distToPlayer < radius) {
      this.applyDamageToPlayer(maxDamage * 0.45 * (1 - distToPlayer / radius));
    }
  }

  private applyDamageToPlayer(amount: number): void {
    if (this.activeVehicle) {
      this.activeVehicle.health = Math.max(0, this.activeVehicle.health - amount * 0.65);
      if (this.activeVehicle.health <= 0) {
        this.triggerExplosion(this.activeVehicle.x, this.activeVehicle.y + 1, this.activeVehicle.z, 8, 90);
        this.exitVehicle();
      }
      return;
    }

    let remaining = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, remaining * 0.65);
      this.armor -= absorbed;
      remaining -= absorbed;
    }
    this.health = Math.max(0, this.health - remaining);
    this.damageFlashTimer = 0.28;
    if (this.health <= 0) {
      this.callbacks.onProgressEvent({ type: 'player_dead' });
      this.paused = true;
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.88 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.08 });
  }

  private updateEnemies(dt: number): void {
    const diffFireRate =
      this.settings.difficulty === 'easy'
        ? 1.65
        : this.settings.difficulty === 'hard'
          ? 0.72
          : this.settings.difficulty === 'extreme'
            ? 0.5
            : 1.0;

    for (const e of this.enemies) {
      if (e.dead) {
        if (e.respawnTimer < 5000) {
          e.respawnTimer -= dt;
          if (e.respawnTimer <= 0) {
            e.dead = false;
            e.hp = e.maxHp;
            e.x = e.homeX;
            e.z = e.homeZ;
            e.y = groundHeightAt(e.x, e.z);
            e.rig.root.visible = true;
          }
        }
        continue;
      }

      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        continue;
      }

      // Target acquisition (Enemy targets Player or Allies; Allies target Enemies)
      let targetX = this.px;
      let targetZ = this.pz;
      let distToTarget = Math.hypot(this.px - e.x, this.pz - e.z);

      if (e.role === 'ally') {
        let nearestEnemy: EnemyActor | null = null;
        let minD = 95;
        for (const other of this.enemies) {
          if (!other.dead && other.role !== 'ally') {
            const d = Math.hypot(other.x - e.x, other.z - e.z);
            if (d < minD) {
              minD = d;
              nearestEnemy = other;
            }
          }
        }
        if (nearestEnemy) {
          targetX = nearestEnemy.x;
          targetZ = nearestEnemy.z;
          distToTarget = minD;
          e.state = 'combat';
        } else {
          // Follow player loosely
          targetX = this.px + 6;
          targetZ = this.pz + 6;
          e.state = 'patrol';
        }
      } else {
        // Enemy perception
        const detectRange = e.role === 'zombie' ? 95 : 58;
        if (distToTarget < detectRange) {
          if (e.hp < e.maxHp * 0.22 && e.role !== 'zombie' && e.role !== 'boss') {
            e.state = 'retreat';
          } else {
            e.state = 'combat';
            e.lastKnownPlayerX = this.px;
            e.lastKnownPlayerZ = this.pz;
          }
        } else if (e.state === 'combat') {
          e.state = 'search';
        }
      }

      let moveSpeed = e.role === 'zombie' ? 5.6 : e.role === 'boss' ? 3.5 : 4.6;
      let desiredVx = 0;
      let desiredVz = 0;

      if (e.state === 'patrol') {
        e.patrolAngle += dt * 0.55;
        const tx = e.homeX + Math.cos(e.patrolAngle) * 10;
        const tz = e.homeZ + Math.sin(e.patrolAngle) * 10;
        const dx = tx - e.x;
        const dz = tz - e.z;
        const d = Math.hypot(dx, dz) || 1;
        desiredVx = (dx / d) * 2.4;
        desiredVz = (dz / d) * 2.4;
      } else if (e.state === 'retreat') {
        const dx = e.x - targetX;
        const dz = e.z - targetZ;
        const d = Math.hypot(dx, dz) || 1;
        desiredVx = (dx / d) * moveSpeed;
        desiredVz = (dz / d) * moveSpeed;
      } else if (e.state === 'search') {
        const dx = e.lastKnownPlayerX - e.x;
        const dz = e.lastKnownPlayerZ - e.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.5) {
          desiredVx = (dx / d) * moveSpeed * 0.85;
          desiredVz = (dz / d) * moveSpeed * 0.85;
        } else {
          e.state = 'patrol';
        }
      } else if (e.state === 'combat') {
        const dx = targetX - e.x;
        const dz = targetZ - e.z;
        const d = Math.hypot(dx, dz) || 1;

        if (e.role === 'zombie') {
          desiredVx = (dx / d) * moveSpeed;
          desiredVz = (dz / d) * moveSpeed;
          if (d < 2.2) {
            e.fireCooldown -= dt;
            if (e.fireCooldown <= 0) {
              e.fireCooldown = 1.05;
              this.applyDamageToPlayer(14);
            }
          }
        } else {
          // Tactical range keeping & cover strafing
          e.strafeTimer -= dt;
          if (e.strafeTimer <= 0) {
            e.strafeTimer = 1.4 + Math.random() * 1.5;
            e.strafeDir *= -1;
          }
          const perpX = (-dz / d) * e.strafeDir;
          const perpZ = (dx / d) * e.strafeDir;
          const approach = d > 24 ? 0.8 : d < 12 ? -0.45 : 0;
          desiredVx = ((dx / d) * approach + perpX * 0.75) * moveSpeed;
          desiredVz = ((dz / d) * approach + perpZ * 0.75) * moveSpeed;

          e.fireCooldown -= dt;
          if (e.fireCooldown <= 0 && d < 62) {
            e.fireCooldown = (e.role === 'boss' ? 0.45 : 0.95) * diffFireRate + Math.random() * 0.4;
            const start = _v1.set(e.x, e.y + 1.45, e.z);
            const aimEnd = _v2.set(targetX + (Math.random() - 0.5) * 2.2, this.py + 1.15, targetZ + (Math.random() - 0.5) * 2.2);
            this.spawnTracer(start, aimEnd, e.role === 'ally' ? 0x60a5fa : 0xf87171);
            this.audio.playGunshot('assault_rifle', false, Math.min(1, distToTarget / 90));

            if (e.role !== 'ally') {
              const hitChance = this.settings.difficulty === 'easy' ? 0.28 : this.settings.difficulty === 'hard' ? 0.58 : this.settings.difficulty === 'extreme' ? 0.72 : 0.42;
              if (Math.random() < hitChance) {
                this.applyDamageToPlayer(e.role === 'boss' ? 14 : 8);
              }
            } else {
              // Ally damages enemy
              for (const other of this.enemies) {
                if (!other.dead && other.role !== 'ally' && Math.hypot(other.x - targetX, other.z - targetZ) < 2) {
                  this.damageEnemy(other, 24, false);
                  break;
                }
              }
            }
          }
        }
      }

      e.x += desiredVx * dt;
      e.z += desiredVz * dt;
      e.y = Math.max(WATER_LEVEL + 0.1, groundHeightAt(e.x, e.z));
      e.yaw = Math.atan2(targetX - e.x, targetZ - e.z);

      e.rig.root.position.set(e.x, e.y, e.z);
      e.rig.root.rotation.y = e.yaw;
      e.rig.animate(dt, Math.hypot(desiredVx, desiredVz), 'stand', e.state === 'combat', this.elapsed);
    }
  }

  private updateEffectsAndGrenades(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.life -= dt;
      const p = 1 - ex.life / ex.maxLife;
      ex.mesh.scale.setScalar(1 + p * 8);
      (ex.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - p));
      if (ex.life <= 0) {
        this.scene.remove(ex.mesh);
        ex.mesh.geometry.dispose();
        (ex.mesh.material as THREE.Material).dispose();
        this.explosions.splice(i, 1);
      }
    }

    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= 18 * dt;
      g.pos.addScaledVector(g.vel, dt);
      const gh = groundHeightAt(g.pos.x, g.pos.z);
      if (g.pos.y < gh + 0.14) {
        g.pos.y = gh + 0.14;
        g.vel.y = Math.abs(g.vel.y) * 0.4;
        g.vel.x *= 0.65;
        g.vel.z *= 0.65;
      }
      g.mesh.position.copy(g.pos);
      if (g.fuse <= 0) {
        this.triggerExplosion(g.pos.x, g.pos.y, g.pos.z, 11, 165);
        this.scene.remove(g.mesh);
        g.mesh.geometry.dispose();
        (g.mesh.material as THREE.Material).dispose();
        this.grenades.splice(i, 1);
      }
    }

    for (const d of this.world.destructibles) {
      if (d.destroyed && d.respawnTimer > 0) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.destroyed = false;
          d.hp = d.maxHp;
          d.mesh.visible = true;
        }
      }
    }
  }

  private updatePickupsAndBiomes(_dt: number): void {
    for (const p of this.world.pickups) {
      if (p.collected) continue;
      if (Math.hypot(this.px - p.x, this.pz - p.z) < 2.4) {
        p.collected = true;
        p.mesh.visible = false;
        p.respawnTimer = p.kind === 'treasure' ? 0 : 25;
        this.audio.playMissionComplete();

        if (p.kind === 'medkit') {
          this.health = Math.min(this.maxHealth, this.health + 45);
          this.progress.inventory.medkits += 1;
          this.pushKillFeed('Picked up Medkit (+45 HP)');
        } else if (p.kind === 'armor') {
          this.armor = Math.min(this.maxArmor, this.armor + 45);
          this.progress.inventory.armorPlates += 1;
          this.pushKillFeed('Picked up Armor Plate');
        } else if (p.kind === 'ammo') {
          const wId = this.progress.equippedWeaponIds[this.activeSlot];
          const wState = this.progress.inventory.weaponStates[wId];
          const spec = WEAPON_CATALOG.find((w) => w.id === wId);
          if (wState && spec) {
            wState.reserveAmmo = Math.min(spec.reserveMax, wState.reserveAmmo + spec.magSize * 2);
          }
          this.pushKillFeed('Resupplied Ammunition');
        } else if (p.kind === 'treasure') {
          this.callbacks.onProgressEvent({ type: 'treasure', id: p.id, credits: p.value, xp: 200 });
          this.pushKillFeed(`Secret Treasure Found (+${p.value} CR)`);
        }
      }
    }

    for (const lm of WORLD_LANDMARKS) {
      if (!this.progress.discoveredLocations.includes(lm.id)) {
        if (Math.hypot(this.px - lm.x, this.pz - lm.z) < lm.radius * 0.75) {
          this.callbacks.onProgressEvent({ type: 'discover_biome', id: lm.id, credits: 100, xp: 120 });
          this.pushKillFeed(`Discovered: ${lm.name}`);
        }
      }
    }
  }

  private updateMissionsAndEvents(dt: number): void {
    // Active Mission progression
    if (this.activeMission && this.activeMission.stage !== 'completed') {
      const m = this.activeMission;
      const dist = Math.hypot(this.px - m.spec.targetX, this.pz - m.spec.targetZ);
      if (!m.checkpointReached && dist < m.spec.radius) {
        m.checkpointReached = true;
        m.stage = 'combat';
        this.audio.playCommsCue();
      }
      if (m.spec.targetTimeSec && m.timerRemaining > 0) {
        m.timerRemaining -= dt;
        if (m.timerRemaining <= 0 && m.progress < m.goal) {
          this.pushKillFeed('Mission Timed Out — Retry from Menu');
          this.activeMission = null;
          return;
        }
      }
      if (m.progress >= m.goal) {
        m.stage = 'completed';
        this.audio.playMissionComplete();
        this.callbacks.onProgressEvent({
          type: 'mission_complete',
          id: m.spec.id,
          credits: m.spec.rewardCredits,
          xp: m.spec.rewardXp,
        });
        this.pushKillFeed(`Operation Complete: ${m.spec.title}`);
      }
    }

    // Survival & Zombie Waves
    if (this.mode === 'survival' || this.mode === 'zombie_survival') {
      const alive = this.enemies.filter((e) => !e.dead && e.role !== 'ally').length;
      if (alive === 0) {
        this.health = Math.min(this.maxHealth, this.health + 25);
        this.spawnWave(this.wave + 1, this.mode === 'zombie_survival' ? 'zombie' : 'enemy');
      }
    }

    // Battle Royale shrinking storm zone
    if (this.mode === 'battle_royale' && this.stormCylinder) {
      this.zoneRadius = Math.max(45, this.zoneRadius - dt * 2.2);
      this.stormCylinder.scale.set(this.zoneRadius, 1, this.zoneRadius);
      this.stormCylinder.position.set(0, 20, 0);
      if (Math.hypot(this.px, this.pz) > this.zoneRadius) {
        this.applyDamageToPlayer(dt * 7.5);
      }
    }

    // Random World Events in Free Roam
    if (this.mode === 'free_roam') {
      this.worldEventCooldown -= dt;
      if (this.worldEventCooldown <= 0) {
        this.worldEventCooldown = 45;
        const evX = this.px + (Math.random() - 0.5) * 90;
        const evZ = this.pz + (Math.random() - 0.5) * 90;
        this.spawnEnemyGroup(evX, evZ, 3, 'enemy');
        this.randomEventText = 'World Event: Rogue Recon Squad spotted nearby';
        this.randomEventTimer = 7;
        this.audio.playCommsCue();
      }
    }

    if (this.randomEventTimer > 0) {
      this.randomEventTimer -= dt;
      if (this.randomEventTimer <= 0) this.randomEventText = null;
    }

    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].time -= dt;
      if (this.killFeed[i].time <= 0) this.killFeed.splice(i, 1);
    }
  }

  private updateCamera(dt: number): void {
    const wId = this.progress.equippedWeaponIds[this.activeSlot];
    const spec = WEAPON_CATALOG.find((w) => w.id === wId) || WEAPON_CATALOG[0];
    const isAiming = (this.pointerDownAim || this.touchAim) && !this.activeVehicle;

    const targetFov = this.photoMode ? 55 : isAiming ? spec.adsZoomFov : this.activeVehicle ? 72 : 65;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.photoMode) {
      const cx = this.px + Math.sin(this.photoYaw) * Math.cos(this.photoPitch) * this.photoDist;
      const cz = this.pz + Math.cos(this.photoYaw) * Math.cos(this.photoPitch) * this.photoDist;
      const cy = Math.max(groundHeightAt(cx, cz) + 0.5, this.py + 1.4 + Math.sin(this.photoPitch) * this.photoDist);
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.px, this.py + 1.2, this.pz);
      return;
    }

    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;

    if (this.activeVehicle) {
      const dist = this.activeVehicle.spec.category === 'helicopter' ? 11.5 : 7.8;
      const height = this.activeVehicle.spec.category === 'helicopter' ? 4.2 : 2.9;
      const targetCamX = this.activeVehicle.x + Math.sin(this.camYaw) * dist;
      const targetCamZ = this.activeVehicle.z + Math.cos(this.camYaw) * dist;
      const targetCamY = Math.max(
        groundHeightAt(targetCamX, targetCamZ) + 0.8,
        this.activeVehicle.y + height + Math.sin(this.camPitch) * 3.5
      );
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 9, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 9, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 9, dt);
      this.camera.lookAt(this.activeVehicle.x, this.activeVehicle.y + 1.3, this.activeVehicle.z);
      return;
    }

    if (this.cameraMode === 'first_person') {
      const eyeH = this.stance === 'crouch' ? 1.15 : this.stance === 'prone' ? 0.55 : 1.62;
      this.camera.position.set(this.px, this.py + eyeH + shakeY * 0.3, this.pz);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.camYaw;
      this.camera.rotation.x = THREE.MathUtils.clamp(-this.camPitch + this.recoilPitch, -1.35, 1.35);
      this.camera.rotation.z = 0;

      if (this.fpWeaponRig) {
        this.fpWeaponRig.visible = true;
        const targetX = isAiming ? 0 : 0.23;
        const targetY = isAiming ? -0.115 : -0.21;
        const targetZ = isAiming ? -0.34 : -0.42;
        const reloadTilt = this.reloading ? -0.65 : 0;
        this.fpWeaponRig.position.x = THREE.MathUtils.damp(this.fpWeaponRig.position.x, targetX, 16, dt);
        this.fpWeaponRig.position.y = THREE.MathUtils.damp(this.fpWeaponRig.position.y, targetY, 16, dt);
        this.fpWeaponRig.position.z = THREE.MathUtils.damp(this.fpWeaponRig.position.z, targetZ + this.recoilPitch * 0.3, 16, dt);
        this.fpWeaponRig.rotation.x = THREE.MathUtils.damp(this.fpWeaponRig.rotation.x, reloadTilt + this.recoilPitch * 0.5, 14, dt);
      }
    } else {
      if (this.fpWeaponRig) this.fpWeaponRig.visible = false;
      const shoulderDist = isAiming ? 2.1 : 4.1;
      const rightOffset = isAiming ? 0.55 : 0.65;
      const eyeH = this.stance === 'crouch' ? 1.2 : this.stance === 'prone' ? 0.75 : 1.65;

      const sinY = Math.sin(this.camYaw);
      const cosY = Math.cos(this.camYaw);
      let desiredX = this.px + sinY * shoulderDist * Math.cos(this.camPitch) + cosY * rightOffset + shakeX;
      let desiredZ = this.pz + cosY * shoulderDist * Math.cos(this.camPitch) - sinY * rightOffset;
      let desiredY = this.py + eyeH + Math.sin(this.camPitch) * shoulderDist + shakeY;

      // Camera ground collision prevention
      const minCamY = groundHeightAt(desiredX, desiredZ) + 0.45;
      if (desiredY < minCamY) desiredY = minCamY;

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredX, 16, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredY, 16, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredZ, 16, dt);

      const lookX = this.px - sinY * 14;
      const lookZ = this.pz - cosY * 14;
      const lookY = this.py + eyeH - Math.sin(this.camPitch - this.recoilPitch) * 14;
      this.camera.lookAt(lookX, lookY, lookZ);
    }
  }

  private emitHud(): void {
    const wId = this.progress.equippedWeaponIds[this.activeSlot] || 'vx47_ar';
    const spec = WEAPON_CATALOG.find((w) => w.id === wId) || WEAPON_CATALOG[0];
    const wState = this.progress.inventory.weaponStates[wId];

    let nearbyVehicleName: string | null = null;
    if (!this.activeVehicle) {
      for (const v of this.vehicles) {
        if (Math.hypot(this.px - v.x, this.pz - v.z) < 5.5 && v.health > 0) {
          nearbyVehicleName = v.spec.name;
          break;
        }
      }
    }

    let nearbyInteraction: string | null = null;
    for (const d of this.world.doors) {
      if (Math.hypot(this.px - d.x, this.pz - d.z) < 4.2) {
        nearbyInteraction = d.isOpen ? 'Close Door' : 'Open Door';
        break;
      }
    }

    const aliveCount = this.enemies.filter((e) => !e.dead && e.role !== 'ally').length;

    this.callbacks.onHudUpdate({
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      armor: Math.round(this.armor),
      maxArmor: this.maxArmor,
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      stance: this.stance,
      cameraMode: this.cameraMode,
      isAiming: (this.pointerDownAim || this.touchAim) && !this.activeVehicle,
      isReloading: this.reloading,
      reloadProgress: this.reloading ? Math.max(0, 1 - this.reloadTimer / spec.reloadTime) : 0,
      isGrounded: this.isGrounded,
      inWater: this.inWater,
      activeWeaponId: spec.id,
      activeWeaponName: spec.name,
      ammoInMag: wState?.ammoInMag ?? spec.magSize,
      magSize: spec.magSize,
      reserveAmmo: wState?.reserveAmmo ?? spec.reserveMax,
      grenades: this.progress.inventory.grenades,
      medkits: this.progress.inventory.medkits,
      armorPlates: this.progress.inventory.armorPlates,
      inVehicle: Boolean(this.activeVehicle),
      vehicleName: this.activeVehicle?.spec.name || '',
      vehicleCategory: (this.activeVehicle?.spec.category as VehicleCategory) || null,
      vehicleSpeedKmh: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0,
      vehicleHealth: this.activeVehicle ? Math.round(this.activeVehicle.health) : 0,
      vehicleMaxHealth: this.activeVehicle ? this.activeVehicle.spec.maxHealth : 100,
      vehicleFuel: this.activeVehicle ? Math.round(this.activeVehicle.fuel) : 0,
      nearbyVehicleName,
      nearbyInteraction,
      playerX: this.px,
      playerY: this.py,
      playerZ: this.pz,
      playerHeading: this.camYaw,
      currentBiome: getBiomeAt(this.px, this.pz),
      timeOfDayHours: this.timeOfDayHours,
      weather: this.weather,
      score: this.score,
      kills: this.sessionKills,
      wave: this.wave,
      aliveCount,
      zoneRadius: Math.round(this.zoneRadius),
      hitMarkerTimer: this.hitMarkerTimer,
      hitMarkerCrit: this.hitMarkerCrit,
      damageFlashTimer: this.damageFlashTimer,
      killFeed: [...this.killFeed],
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      randomEventText: this.randomEventText,
      photoMode: this.photoMode,
      fps: Math.round(this.fpsSmooth),
    });
  }

  public getVehiclePositions(): Array<{ name: string; x: number; z: number }> {
    return this.vehicles.map((v) => ({ name: v.spec.name, x: v.x, z: v.z }));
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('deviceorientation', this.onDeviceOrientation);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);

    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('wheel', this.onWheel);

    this.audio.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
