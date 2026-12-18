import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { InventoryShopModal, PauseMenu } from './components/InGameModals';
import { InteractiveMap } from './components/InteractiveMap';
import { MainMenu } from './components/MainMenu';
import { ControlLayoutEditor, TouchControls } from './components/TouchControls';
import { MISSION_CATALOG } from './game/data';
import { RealStrikeEngine } from './game/engine';
import {
  getActiveSlotId,
  loadSaveSlot,
  loadSettings,
  saveProgressSlot,
  saveSettings,
  setActiveSlotId,
} from './game/storage';
import {
  GameModeId,
  GameSettings,
  HudSnapshot,
  PlayerProgress,
  WeatherType,
} from './game/types';

const WEATHER_ORDER: WeatherType[] = ['sunshine', 'fog', 'rain', 'thunderstorm'];

const INITIAL_HUD: HudSnapshot = {
  health: 100,
  maxHealth: 100,
  armor: 50,
  maxArmor: 100,
  stamina: 100,
  maxStamina: 100,
  stance: 'stand',
  cameraMode: 'third_person',
  isAiming: false,
  isReloading: false,
  reloadProgress: 0,
  isGrounded: true,
  inWater: false,
  activeWeaponId: 'vx47_ar',
  activeWeaponName: 'VX-47 Tactical',
  ammoInMag: 30,
  magSize: 30,
  reserveAmmo: 150,
  grenades: 3,
  medkits: 3,
  armorPlates: 2,
  inVehicle: false,
  vehicleName: '',
  vehicleCategory: null,
  vehicleSpeedKmh: 0,
  vehicleHealth: 0,
  vehicleMaxHealth: 100,
  vehicleFuel: 0,
  nearbyVehicleName: null,
  nearbyInteraction: null,
  playerX: 0,
  playerY: 0,
  playerZ: 12,
  playerHeading: Math.PI,
  currentBiome: 'Nova Metro City',
  timeOfDayHours: 10.5,
  weather: 'sunshine',
  score: 0,
  kills: 0,
  wave: 1,
  aliveCount: 0,
  zoneRadius: 700,
  hitMarkerTimer: 0,
  hitMarkerCrit: false,
  damageFlashTimer: 0,
  killFeed: [],
  activeMission: null,
  randomEventText: null,
  photoMode: false,
  fps: 60,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<RealStrikeEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [progress, setProgress] = useState<PlayerProgress>(() => loadSaveSlot(getActiveSlotId()));
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedMode, setSelectedMode] = useState<GameModeId>('free_roam');

  const [inMenu, setInMenu] = useState(true);
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showInventory, setShowInventory] = useState(false);
  const [showControlEditor, setShowControlEditor] = useState(false);
  const [playerDown, setPlayerDown] = useState(false);
  const [missionBanner, setMissionBanner] = useState<{ title: string; credits: number; xp: number } | null>(null);

  const progressRef = useRef(progress);
  progressRef.current = progress;

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleUpdateProgress = useCallback((next: PlayerProgress) => {
    if (next.slotId !== progressRef.current.slotId) {
      setActiveSlotId(next.slotId);
    }
    const saved = saveProgressSlot(next);
    setProgress(saved);
    engineRef.current?.updateProgressRef(saved);
  }, []);

  // Initialize Three.js Engine once
  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new RealStrikeEngine(
      mountRef.current,
      settings,
      progressRef.current,
      'free_roam',
      {
        onHudUpdate: (snap) => setHud(snap),
        onProgressEvent: (ev) => {
          const cur = progressRef.current;
          const next = { ...cur };
          if (ev.type === 'kill') {
            next.kills += 1;
            next.credits += ev.credits || 0;
            next.xp += ev.xp || 0;
          } else if (ev.type === 'headshot') {
            next.headshots += 1;
          } else if (ev.type === 'crate') {
            next.cratesOpened += 1;
            next.credits += ev.credits || 0;
            next.xp += ev.xp || 0;
          } else if (ev.type === 'treasure' && ev.id) {
            if (!next.collectedTreasures.includes(ev.id)) {
              next.collectedTreasures = [...next.collectedTreasures, ev.id];
              next.credits += ev.credits || 0;
              next.xp += ev.xp || 0;
            }
          } else if (ev.type === 'discover_biome' && ev.id) {
            if (!next.discoveredLocations.includes(ev.id)) {
              next.discoveredLocations = [...next.discoveredLocations, ev.id];
              next.credits += ev.credits || 0;
              next.xp += ev.xp || 0;
            }
          } else if (ev.type === 'drive_km') {
            next.distanceDrivenKm += ev.amount || 0;
          } else if (ev.type === 'mission_complete' && ev.id) {
            if (!next.missionsCompleted.includes(ev.id)) {
              next.missionsCompleted = [...next.missionsCompleted, ev.id];
            }
            next.credits += ev.credits || 0;
            next.xp += ev.xp || 0;
            const spec = MISSION_CATALOG.find((m) => m.id === ev.id);
            if (spec) {
              setMissionBanner({ title: spec.title, credits: spec.rewardCredits, xp: spec.rewardXp });
              setTimeout(() => setMissionBanner(null), 5000);
            }
          } else if (ev.type === 'ammo_sync' && ev.weaponId) {
            const st = next.inventory.weaponStates[ev.weaponId];
            if (st) {
              next.inventory = {
                ...next.inventory,
                weaponStates: {
                  ...next.inventory.weaponStates,
                  [ev.weaponId]: {
                    ...st,
                    ammoInMag: ev.ammoInMag ?? st.ammoInMag,
                    reserveAmmo: ev.reserveAmmo ?? st.reserveAmmo,
                  },
                },
              };
            }
          } else if (ev.type === 'player_dead') {
            setPlayerDown(true);
            return;
          }

          // Level up curve
          const newLevel = 1 + Math.floor(next.xp / 500);
          if (newLevel > next.level) next.level = newLevel;

          const saved = saveProgressSlot(next);
          setProgress(saved);
        },
      }
    );
    engine.setPaused(true);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts for Map, Inventory, Pause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (inMenu) return;
      if (e.code === 'KeyM') {
        setShowMap((prev) => {
          const next = !prev;
          engineRef.current?.setPaused(next || paused || showInventory);
          return next;
        });
      } else if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        setShowInventory((prev) => {
          const next = !prev;
          engineRef.current?.setPaused(next || paused || showMap);
          return next;
        });
      } else if (e.code === 'Escape') {
        if (showMap) {
          setShowMap(false);
          engineRef.current?.setPaused(false);
        } else if (showInventory) {
          setShowInventory(false);
          engineRef.current?.setPaused(false);
        } else {
          setPaused((prev) => {
            const next = !prev;
            engineRef.current?.setPaused(next);
            return next;
          });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inMenu, paused, showMap, showInventory]);

  const handleStartGame = (mode: GameModeId, missionId?: string) => {
    setSelectedMode(mode);
    setInMenu(false);
    setHasActiveSession(true);
    setPaused(false);
    setPlayerDown(false);
    engineRef.current?.audio.init();
    engineRef.current?.startMode(mode);
    if (missionId) {
      const spec = MISSION_CATALOG.find((m) => m.id === missionId);
      if (spec) engineRef.current?.startMission(spec);
    }
    engineRef.current?.setPaused(false);
  };

  const handleResume = () => {
    setInMenu(false);
    setPaused(false);
    engineRef.current?.audio.init();
    engineRef.current?.setPaused(false);
  };

  const handleCycleWeather = () => {
    const idx = WEATHER_ORDER.indexOf(hud.weather);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    engineRef.current?.setWeather(next);
  };

  const handleCapturePhoto = () => {
    const url = engineRef.current?.capturePhotoDataUrl();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `real-strike-${Date.now()}.png`;
    a.click();
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#090c10]">
      {/* Isolated WebGL Viewport Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Active Gameplay HUD & Mobile Touch Controls */}
      {!inMenu && !showMap && !showInventory && !showControlEditor && (
        <>
          <GameHUD
            hud={hud}
            onOpenPause={() => {
              setPaused(true);
              engineRef.current?.setPaused(true);
            }}
            onOpenMap={() => {
              setShowMap(true);
              engineRef.current?.setPaused(true);
            }}
            onOpenInventory={() => {
              setShowInventory(true);
              engineRef.current?.setPaused(true);
            }}
            onToggleCamera={() => engineRef.current?.toggleCameraPerspective()}
            onTogglePhotoMode={() => engineRef.current?.togglePhotoMode()}
            onCapturePhoto={handleCapturePhoto}
            onCycleWeather={handleCycleWeather}
            onCycleTime={() => engineRef.current?.setTimeOfDay(hud.timeOfDayHours + 3)}
            onUseMedkit={() => engineRef.current?.useMedkit()}
            onSwitchWeapon={(slot) => engineRef.current?.switchWeapon(slot)}
          />

          {!hud.photoMode && !paused && !playerDown && (
            <TouchControls
              settings={settings}
              inVehicle={hud.inVehicle}
              nearbyVehicle={Boolean(hud.nearbyVehicleName)}
              nearbyDoor={Boolean(hud.nearbyInteraction)}
              onMove={(x, y, sp) => engineRef.current?.setTouchMove(x, y, sp)}
              onLookDelta={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
              onFire={(a) => engineRef.current?.setTouchFire(a)}
              onAim={(a) => engineRef.current?.setTouchAim(a)}
              onJump={() => engineRef.current?.triggerJump()}
              onCrouch={() => engineRef.current?.toggleCrouch()}
              onReload={() => engineRef.current?.triggerReload()}
              onSwitchWeapon={() => engineRef.current?.switchWeapon()}
              onGrenade={() => engineRef.current?.throwGrenade()}
              onVehicleOrInteract={() => engineRef.current?.toggleVehicleOrInteract()}
              onToggleCamera={() => engineRef.current?.toggleCameraPerspective()}
            />
          )}
        </>
      )}

      {/* Mission Complete Banner */}
      {missionBanner && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-6 py-3 rounded-xl bg-[#11161f] border border-amber-400/50 text-center shadow-2xl">
          <div className="text-xs text-amber-400 font-semibold">Operation Complete</div>
          <div className="font-display text-lg font-bold text-white">{missionBanner.title}</div>
          <div className="font-mono-tabular text-xs text-emerald-400">
            +{missionBanner.credits} CR · +{missionBanner.xp} XP
          </div>
        </div>
      )}

      {/* Player Down / Respawn Modal */}
      {playerDown && (
        <div className="fixed inset-0 z-50 bg-[#090c10]/90 flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl bg-[#11161f] border border-red-500/40 p-6 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold text-red-400">Operator Down</h2>
            <p className="text-xs text-slate-300">
              Eliminations: {hud.kills} · Score: {hud.score}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => handleStartGame(selectedMode)}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
              >
                Redeploy
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlayerDown(false);
                  setInMenu(true);
                }}
                className="flex-1 py-2.5 rounded-xl bg-white/10 text-white text-xs font-semibold"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu */}
      {paused && !inMenu && !showMap && !showInventory && !showControlEditor && (
        <PauseMenu
          onResume={handleResume}
          onOpenMap={() => setShowMap(true)}
          onOpenInventory={() => setShowInventory(true)}
          onOpenSettings={() => {
            setPaused(false);
            setInMenu(true);
          }}
          onExitToMainMenu={() => {
            setPaused(false);
            setInMenu(true);
          }}
        />
      )}

      {/* Interactive GPS Map */}
      {showMap && (
        <InteractiveMap
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          discoveredIds={progress.discoveredLocations}
          activeMission={hud.activeMission}
          vehicles={engineRef.current?.getVehiclePositions() || []}
          onFastTravel={(x, z) => {
            engineRef.current?.teleportPlayer(x, z);
            engineRef.current?.setPaused(false);
          }}
          onStartMission={(mId) => {
            const spec = MISSION_CATALOG.find((m) => m.id === mId);
            if (spec) engineRef.current?.startMission(spec);
            engineRef.current?.setPaused(false);
          }}
          onClose={() => {
            setShowMap(false);
            if (!paused && !inMenu) engineRef.current?.setPaused(false);
          }}
        />
      )}

      {/* Inventory, Shop, Vehicles, Saves */}
      {showInventory && (
        <InventoryShopModal
          progress={progress}
          onUpdateProgress={handleUpdateProgress}
          onUseMedkit={() => engineRef.current?.useMedkit()}
          onUseArmor={() => engineRef.current?.useArmorPlate()}
          onSummonVehicle={(vId) => engineRef.current?.summonVehicle(vId)}
          onClose={() => {
            setShowInventory(false);
            if (!paused && !inMenu) engineRef.current?.setPaused(false);
          }}
        />
      )}

      {/* Mobile Control Layout Editor */}
      {showControlEditor && (
        <ControlLayoutEditor
          settings={settings}
          onSave={handleUpdateSettings}
          onClose={() => setShowControlEditor(false)}
        />
      )}

      {/* Main Menu */}
      {inMenu && !showInventory && !showControlEditor && (
        <MainMenu
          progress={progress}
          settings={settings}
          selectedMode={selectedMode}
          onSelectMode={setSelectedMode}
          onStartGame={handleStartGame}
          onUpdateProgress={handleUpdateProgress}
          onUpdateSettings={handleUpdateSettings}
          onOpenShop={() => setShowInventory(true)}
          onOpenControlEditor={() => setShowControlEditor(true)}
          hasActiveSession={hasActiveSession}
          onResumeSession={handleResume}
        />
      )}
    </main>
  );
}
