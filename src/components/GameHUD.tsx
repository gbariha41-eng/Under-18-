import React from 'react';
import {
  Backpack,
  Camera,
  CloudRain,
  Compass,
  Heart,
  Pause,
  Shield,
  Sun,
} from 'lucide-react';
import { HudSnapshot, WeatherType } from '../game/types';
import { MiniMap } from './InteractiveMap';

interface GameHUDProps {
  hud: HudSnapshot;
  onOpenPause: () => void;
  onOpenMap: () => void;
  onOpenInventory: () => void;
  onToggleCamera: () => void;
  onTogglePhotoMode: () => void;
  onCapturePhoto: () => void;
  onCycleWeather: () => void;
  onCycleTime: () => void;
  onUseMedkit: () => void;
  onSwitchWeapon: (slot?: number) => void;
}

const WEATHER_LABELS: Record<WeatherType, string> = {
  sunshine: 'Clear',
  fog: 'Fog',
  rain: 'Rain',
  thunderstorm: 'Storm',
};

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  onOpenPause,
  onOpenMap,
  onOpenInventory,
  onToggleCamera,
  onTogglePhotoMode,
  onCapturePhoto,
  onCycleWeather,
  onCycleTime,
  onUseMedkit,
  onSwitchWeapon,
}) => {
  const formatTime = (h: number) => {
    const hrs = Math.floor(h) % 24;
    const mins = Math.floor((h - Math.floor(h)) * 60);
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
  };

  if (hud.photoMode) {
    return (
      <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-5">
        <div className="flex justify-between items-center pointer-events-auto">
          <div className="px-4 py-2 rounded-lg bg-[#090c10]/85 border border-white/15 text-xs text-slate-200">
            Photo Mode · Drag to Orbit · Scroll to Zoom
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCapturePhoto}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400"
            >
              Save Snapshot PNG
            </button>
            <button
              type="button"
              onClick={onTogglePhotoMode}
              className="px-4 py-2 rounded-lg bg-[#090c10]/85 text-white border border-white/15 text-xs font-semibold"
            >
              Exit Photo Mode
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Damage Red Vignette */}
      {hud.damageFlashTimer > 0 && (
        <div className="absolute inset-0 border-[18px] border-red-600/45 pointer-events-none" />
      )}

      {/* Center Dynamic Crosshair + Hitmarker */}
      {!hud.inVehicle && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            className={`relative flex items-center justify-center transition-transform ${
              hud.isAiming ? 'scale-75' : 'scale-100'
            }`}
          >
            <div className="w-1 h-1 rounded-full bg-white shadow" />
            <div className="absolute -top-2.5 w-0.5 h-1.5 bg-white/85" />
            <div className="absolute -bottom-2.5 w-0.5 h-1.5 bg-white/85" />
            <div className="absolute -left-2.5 h-0.5 w-1.5 bg-white/85" />
            <div className="absolute -right-2.5 h-0.5 w-1.5 bg-white/85" />
          </div>

          {hud.hitMarkerTimer > 0 && (
            <div
              className={`absolute inset-0 flex items-center justify-center ${
                hud.hitMarkerCrit ? 'text-red-500 scale-125' : 'text-amber-300'
              }`}
            >
              <span className="font-bold text-lg leading-none">×</span>
            </div>
          )}

          {hud.isReloading && (
            <div className="mt-6 w-20 h-1.5 rounded-full bg-black/60 overflow-hidden">
              <div
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                className="h-full bg-amber-400"
              />
            </div>
          )}
        </div>
      )}

      {/* Top Row: Mini-Map + Mission Objective (Left) & Quick Actions + Kill Feed (Right) */}
      <div className="flex items-start justify-between p-3 md:p-4 gap-3">
        <div className="flex items-start gap-3 pointer-events-auto">
          <MiniMap
            playerX={hud.playerX}
            playerZ={hud.playerZ}
            playerHeading={hud.playerHeading}
            activeMission={hud.activeMission}
            onOpenFullMap={onOpenMap}
          />

          <div className="bg-[#090c10]/85 border border-white/10 rounded-xl px-3.5 py-2.5 max-w-xs space-y-1">
            <div className="text-[11px] text-amber-400 font-semibold">
              {hud.currentBiome}
            </div>
            <div className="text-[11px] text-slate-400 font-mono-tabular">
              {formatTime(hud.timeOfDayHours)} · {WEATHER_LABELS[hud.weather]} · {hud.fps} FPS
            </div>
            {hud.activeMission ? (
              <div className="pt-1 border-t border-white/10">
                <div className="text-xs font-bold text-white">{hud.activeMission.spec.title}</div>
                <div className="text-[11px] text-slate-300 font-mono-tabular">
                  {hud.activeMission.stage === 'completed'
                    ? 'Operation Complete'
                    : `Eliminations ${hud.activeMission.progress}/${hud.activeMission.goal}`}
                  {hud.activeMission.timerRemaining > 0 &&
                    ` · ${Math.ceil(hud.activeMission.timerRemaining)}s`}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-300 font-mono-tabular">
                Score {hud.score} · Kills {hud.kills} · Hostiles {hud.aliveCount}
              </div>
            )}
          </div>
        </div>

        {/* Top-Right Compact Utility Buttons & Kill Feed */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={onCycleTime}
              title="Advance Time of Day"
              className="p-2 rounded-lg bg-[#090c10]/85 border border-white/15 text-slate-200 hover:border-amber-400"
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCycleWeather}
              title="Cycle Weather"
              className="p-2 rounded-lg bg-[#090c10]/85 border border-white/15 text-slate-200 hover:border-amber-400"
            >
              <CloudRain className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePhotoMode}
              title="Photo Mode"
              className="p-2 rounded-lg bg-[#090c10]/85 border border-white/15 text-slate-200 hover:border-amber-400"
            >
              <Camera className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenMap}
              title="Map (M)"
              className="p-2 rounded-lg bg-[#090c10]/85 border border-white/15 text-slate-200 hover:border-amber-400"
            >
              <Compass className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenInventory}
              title="Inventory & Shop (I)"
              className="p-2 rounded-lg bg-[#090c10]/85 border border-white/15 text-slate-200 hover:border-amber-400"
            >
              <Backpack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              title="Pause (Esc)"
              className="p-2 rounded-lg bg-[#090c10]/85 border border-white/15 text-slate-200 hover:border-amber-400"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Kill Feed & World Events */}
          {hud.randomEventText && (
            <div className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-xs text-amber-200">
              {hud.randomEventText}
            </div>
          )}
          <div className="flex flex-col items-end gap-1">
            {hud.killFeed.map((kf) => (
              <div
                key={kf.id}
                className="px-2.5 py-1 rounded bg-[#090c10]/80 border border-white/10 text-[11px] text-slate-200"
              >
                {kf.text}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Contextual Interaction Prompt */}
      {(hud.nearbyVehicleName || hud.nearbyInteraction) && !hud.inVehicle && (
        <div className="absolute left-1/2 bottom-28 -translate-x-1/2 px-4 py-1.5 rounded-lg bg-[#090c10]/90 border border-amber-400/40 text-xs font-semibold text-amber-300">
          {hud.nearbyVehicleName
            ? `Press E to Drive ${hud.nearbyVehicleName}`
            : `Press E to ${hud.nearbyInteraction}`}
        </div>
      )}

      {/* Bottom Status Strip: Vitals (Bottom-Left on Desktop) & Weapon/Vehicle Readout (Bottom-Right on Desktop) */}
      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-4">
        <div className="bg-[#090c10]/85 border border-white/10 rounded-xl p-3 w-56 space-y-1.5 pointer-events-auto">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 text-emerald-400 font-semibold">
              <Heart className="w-3.5 h-3.5" /> HP
            </span>
            <span className="font-mono-tabular text-white font-bold">
              {hud.health}/{hud.maxHealth}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${(hud.health / hud.maxHealth) * 100}%` }}
              className="h-full bg-emerald-500"
            />
          </div>

          <div className="flex items-center justify-between text-xs pt-0.5">
            <span className="flex items-center gap-1 text-sky-400 font-semibold">
              <Shield className="w-3.5 h-3.5" /> Armor
            </span>
            <span className="font-mono-tabular text-white font-bold">
              {hud.armor}/{hud.maxArmor}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${(hud.armor / hud.maxArmor) * 100}%` }}
              className="h-full bg-sky-500"
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
            <span className="capitalize">Stance: {hud.stance}</span>
            <button
              type="button"
              onClick={onUseMedkit}
              className="text-emerald-400 hover:underline font-semibold"
            >
              Heal ({hud.medkits})
            </button>
          </div>
        </div>

        {/* Desktop controls hint */}
        <div className="hidden xl:block px-3.5 py-1.5 rounded-lg bg-[#090c10]/75 border border-white/10 text-[11px] text-slate-300">
          WASD Move · Click Shoot · Right-Click ADS · R Reload · V Camera ({hud.cameraMode === 'first_person' ? '1P' : '3P'}) · E Vehicle · G Grenade · M Map
        </div>

        {/* Weapon / Vehicle Telemetry Card */}
        {hud.inVehicle ? (
          <div className="bg-[#090c10]/85 border border-white/10 rounded-xl p-3 w-56 space-y-1 text-right">
            <div className="text-xs font-bold text-amber-400">{hud.vehicleName}</div>
            <div className="font-mono-tabular text-2xl font-bold text-white">
              {hud.vehicleSpeedKmh} <span className="text-xs text-slate-400">KM/H</span>
            </div>
            <div className="text-[11px] text-slate-300 font-mono-tabular">
              Hull {hud.vehicleHealth}/{hud.vehicleMaxHealth} · Fuel {hud.vehicleFuel}
            </div>
            {hud.vehicleCategory === 'helicopter' && (
              <div className="text-[10px] text-sky-300">Space Ascend · C Descend</div>
            )}
          </div>
        ) : (
          <div className="bg-[#090c10]/85 border border-white/10 rounded-xl p-3 w-56 space-y-1 text-right pointer-events-auto">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <button
                type="button"
                onClick={onToggleCamera}
                className="hover:text-amber-400 font-semibold"
              >
                {hud.cameraMode === 'first_person' ? '1P View' : '3P View'}
              </button>
              <button
                type="button"
                onClick={() => onSwitchWeapon()}
                className="text-amber-400 hover:underline font-semibold"
              >
                Switch
              </button>
            </div>
            <div className="text-xs font-bold text-white truncate">{hud.activeWeaponName}</div>
            <div className="font-mono-tabular text-2xl font-bold text-amber-400">
              {hud.ammoInMag}{' '}
              <span className="text-sm text-slate-400 font-normal">/ {hud.reserveAmmo}</span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono-tabular">
              Grenades {hud.grenades} · Plates {hud.armorPlates}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
