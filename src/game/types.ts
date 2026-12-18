export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type DifficultyLevel = 'easy' | 'normal' | 'hard' | 'extreme';
export type WeatherType = 'sunshine' | 'fog' | 'rain' | 'thunderstorm';
export type CameraPerspective = 'third_person' | 'first_person';
export type PlayerStance = 'stand' | 'crouch' | 'prone' | 'swim';

export type GameModeId =
  | 'free_roam'
  | 'story_campaign'
  | 'survival'
  | 'zombie_survival'
  | 'team_deathmatch'
  | 'battle_royale'
  | 'training_ground'
  | 'offline_practice'
  | 'multiplayer_skirmish';

export type WeaponCategory =
  | 'assault_rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'pistol'
  | 'lmg'
  | 'non_lethal'
  | 'throwable';

export interface WeaponAttachmentConfig {
  scope: 'iron' | 'red_dot' | 'holo' | 'acog_4x' | 'sniper_8x';
  muzzle: 'standard' | 'suppressor' | 'compensator';
  grip: 'none' | 'angled' | 'vertical';
}

export interface WeaponSpec {
  id: string;
  name: string;
  category: WeaponCategory;
  damage: number;
  fireRateRpm: number;
  magSize: number;
  reserveMax: number;
  reloadTime: number;
  range: number;
  spread: number;
  recoil: number;
  pellets?: number;
  automatic: boolean;
  adsZoomFov: number;
  moveSpeedMult: number;
  unlockCost: number;
  description: string;
  color: string;
}

export interface WeaponRuntimeState {
  specId: string;
  ammoInMag: number;
  reserveAmmo: number;
  level: number;
  skinId: string;
  attachments: WeaponAttachmentConfig;
}

export type VehicleCategory =
  | 'sports_car'
  | 'suv'
  | 'jeep'
  | 'motorcycle'
  | 'truck'
  | 'boat'
  | 'helicopter';

export interface VehicleSpec {
  id: string;
  name: string;
  category: VehicleCategory;
  maxSpeed: number;
  acceleration: number;
  handling: number;
  maxHealth: number;
  maxFuel: number;
  seats: number;
  unlockCost: number;
  description: string;
  defaultColor: string;
}

export type CharacterGender = 'male' | 'female';

export interface CharacterConfig {
  gender: CharacterGender;
  skinTone: string;
  hairStyle: 'tactical_short' | 'combat_fade' | 'ponytail' | 'slick_back' | 'buzz';
  hairColor: string;
  outfitId: string;
  facePreset: 'operator' | 'scarred' | 'stealth' | 'veteran';
  companionDrone: boolean;
}

export interface OutfitSpec {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  armorBonus: number;
  cost: number;
}

export type MissionType =
  | 'story'
  | 'rescue'
  | 'survival'
  | 'exploration'
  | 'vehicle'
  | 'treasure'
  | 'base_defense'
  | 'escort'
  | 'boss'
  | 'timed';

export interface MissionSpec {
  id: string;
  title: string;
  type: MissionType;
  region: string;
  description: string;
  targetX: number;
  targetZ: number;
  radius: number;
  targetKills?: number;
  targetTimeSec?: number;
  rewardCredits: number;
  rewardXp: number;
  unlocksRegion?: string;
  spawnVehicleId?: string;
  hasBoss?: boolean;
}

export interface WorldLandmark {
  id: string;
  name: string;
  biome:
    | 'city'
    | 'village'
    | 'forest'
    | 'mountain'
    | 'lake'
    | 'desert'
    | 'military'
    | 'airport'
    | 'factory'
    | 'cave'
    | 'range';
  x: number;
  z: number;
  radius: number;
  fastTravel: boolean;
  description: string;
}

export interface ControlLayoutButton {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
}

export interface GameSettings {
  graphics: GraphicsQuality;
  targetFps: 30 | 60;
  batterySaver: boolean;
  difficulty: DifficultyLevel;
  cameraSensitivity: number;
  aimSensitivity: number;
  autoFire: boolean;
  aimAssist: boolean;
  friendlyFire: boolean;
  gyroscope: boolean;
  musicVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  showTouchControls: 'auto' | 'always' | 'off';
  controlLayout: Record<string, ControlLayoutButton>;
}

export interface InventoryState {
  medkits: number;
  armorPlates: number;
  grenades: number;
  smokeGrenades: number;
  collectibles: number;
  missionItems: string[];
  unlockedWeapons: string[];
  unlockedOutfits: string[];
  unlockedVehicleSkins: string[];
  unlockedVehicles: string[];
  weaponStates: Record<string, WeaponRuntimeState>;
}

export interface AchievementSpec {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCredits: number;
}

export interface ChallengeSpec {
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  metric: 'kills' | 'headshots' | 'distance_driven' | 'missions' | 'crates';
  target: number;
  rewardCredits: number;
}

export interface PlayerProgress {
  slotId: number;
  playerName: string;
  credits: number;
  xp: number;
  level: number;
  kills: number;
  headshots: number;
  missionsCompleted: string[];
  discoveredLocations: string[];
  collectedTreasures: string[];
  distanceDrivenKm: number;
  cratesOpened: number;
  achievementProgress: Record<string, number>;
  dailyClaimedDate: string;
  character: CharacterConfig;
  equippedWeaponIds: string[];
  activeWeaponSlot: number;
  selectedVehicleSkin: string;
  inventory: InventoryState;
  lastSavedAt: string;
}

export interface MultiplayerRoom {
  id: string;
  name: string;
  mode: GameModeId;
  players: number;
  maxPlayers: number;
  pingMs: number;
  isPrivate: boolean;
  mapRegion: string;
}

export interface LeaderboardEntry {
  rank: number;
  callsign: string;
  level: number;
  kills: number;
  winRate: string;
  score: number;
  isPlayer?: boolean;
}

export interface ActiveMissionRuntime {
  spec: MissionSpec;
  stage: 'approach' | 'combat' | 'defend' | 'extract' | 'completed';
  progress: number;
  goal: number;
  timerRemaining: number;
  checkpointReached: boolean;
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  stamina: number;
  maxStamina: number;
  stance: PlayerStance;
  cameraMode: CameraPerspective;
  isAiming: boolean;
  isReloading: boolean;
  reloadProgress: number;
  isGrounded: boolean;
  inWater: boolean;
  activeWeaponId: string;
  activeWeaponName: string;
  ammoInMag: number;
  magSize: number;
  reserveAmmo: number;
  grenades: number;
  medkits: number;
  armorPlates: number;
  inVehicle: boolean;
  vehicleName: string;
  vehicleCategory: VehicleCategory | null;
  vehicleSpeedKmh: number;
  vehicleHealth: number;
  vehicleMaxHealth: number;
  vehicleFuel: number;
  nearbyVehicleName: string | null;
  nearbyInteraction: string | null;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerHeading: number;
  currentBiome: string;
  timeOfDayHours: number;
  weather: WeatherType;
  score: number;
  kills: number;
  wave: number;
  aliveCount: number;
  zoneRadius: number;
  hitMarkerTimer: number;
  hitMarkerCrit: boolean;
  damageFlashTimer: number;
  killFeed: Array<{ id: number; text: string; time: number }>;
  activeMission: ActiveMissionRuntime | null;
  randomEventText: string | null;
  photoMode: boolean;
  fps: number;
}
