import React, { useState } from 'react';
import { Compass, MapPin, Navigation, X, ZoomIn, ZoomOut } from 'lucide-react';
import { MISSION_CATALOG, WORLD_HALF_SIZE, WORLD_LANDMARKS } from '../game/data';
import { ActiveMissionRuntime } from '../game/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  activeMission: ActiveMissionRuntime | null;
  onOpenFullMap: () => void;
}

export const MiniMap: React.FC<MinimapProps> = ({
  playerX,
  playerZ,
  playerHeading,
  activeMission,
  onOpenFullMap,
}) => {
  const size = 128;
  const scale = 0.24; // meters to px

  const toLocal = (wx: number, wz: number) => ({
    x: size / 2 + (wx - playerX) * scale,
    y: size / 2 + (wz - playerZ) * scale,
  });

  const missionPt = activeMission ? toLocal(activeMission.spec.targetX, activeMission.spec.targetZ) : null;

  return (
    <button
      type="button"
      onClick={onOpenFullMap}
      title="Open Tactical Map (M)"
      className="relative w-32 h-32 rounded-full bg-[#0c1118]/90 border-2 border-white/20 overflow-hidden shadow-xl hover:border-amber-400 transition-colors"
    >
      {/* Compass cardinal */}
      <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[9px] font-bold text-amber-400">
        N
      </span>

      {/* Landmarks */}
      {WORLD_LANDMARKS.map((lm) => {
        const pt = toLocal(lm.x, lm.z);
        if (pt.x < -10 || pt.x > size + 10 || pt.y < -10 || pt.y > size + 10) return null;
        return (
          <div
            key={lm.id}
            style={{ left: pt.x, top: pt.y }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400/75"
          />
        );
      })}

      {/* Mission Target */}
      {missionPt && (
        <div
          style={{
            left: Math.max(8, Math.min(size - 8, missionPt.x)),
            top: Math.max(8, Math.min(size - 8, missionPt.y)),
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-sm bg-amber-400 border border-slate-950"
        />
      )}

      {/* Player Center Arrow */}
      <div
        style={{ transform: `translate(-50%, -50%) rotate(${-playerHeading}rad)` }}
        className="absolute left-1/2 top-1/2 w-0 h-0 border-l-[5px] border-r-[5px] border-b-[11px] border-l-transparent border-r-transparent border-b-emerald-400"
      />
    </button>
  );
};

interface InteractiveMapProps {
  playerX: number;
  playerZ: number;
  discoveredIds: string[];
  activeMission: ActiveMissionRuntime | null;
  vehicles: Array<{ name: string; x: number; z: number }>;
  onFastTravel: (x: number, z: number) => void;
  onStartMission: (missionId: string) => void;
  onClose: () => void;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  playerX,
  playerZ,
  discoveredIds,
  activeMission,
  vehicles,
  onFastTravel,
  onStartMission,
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);
  const [customPin, setCustomPin] = useState<{ x: number; z: number } | null>(null);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>('metro_city');

  const mapSize = 560;
  const worldSpan = WORLD_HALF_SIZE * 2;
  const toMap = (wx: number, wz: number) => ({
    x: ((wx + WORLD_HALF_SIZE) / worldSpan) * mapSize,
    y: ((wz + WORLD_HALF_SIZE) / worldSpan) * mapSize,
  });

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / zoom;
    const py = (e.clientY - rect.top) / zoom;
    const wx = (px / mapSize) * worldSpan - WORLD_HALF_SIZE;
    const wz = (py / mapSize) * worldSpan - WORLD_HALF_SIZE;
    setCustomPin({ x: Math.round(wx), z: Math.round(wz) });
  };

  const selectedLm = WORLD_LANDMARKS.find((l) => l.id === selectedLandmarkId);
  const playerPt = toMap(playerX, playerZ);
  const pinPt = customPin ? toMap(customPin.x, customPin.z) : null;

  return (
    <div className="fixed inset-0 z-50 bg-[#090c10]/95 flex flex-col">
      <div className="flex items-center justify-between px-6 py-3 border-b border-white/10 bg-[#11161f]">
        <div className="flex items-center gap-3">
          <Compass className="w-5 h-5 text-amber-400" />
          <h2 className="font-display text-lg font-bold text-white">Tactical Island Map & GPS</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))}
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200"
            aria-label="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono-tabular text-xs text-slate-300 w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.0, z + 0.25))}
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200"
            aria-label="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-4 p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
            aria-label="Close Map"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Interactive Map Canvas */}
        <div className="flex-1 overflow-auto flex items-center justify-center p-4 bg-[#070a0e]">
          <div
            onClick={handleMapClick}
            style={{
              width: mapSize * zoom,
              height: mapSize * zoom,
            }}
            className="relative rounded-xl border border-white/15 bg-[#121c24] overflow-hidden cursor-crosshair shrink-0"
          >
            <div
              style={{
                width: mapSize,
                height: mapSize,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
              className="relative"
            >
              {/* Biome visual zones */}
              <div className="absolute inset-0 opacity-25 bg-[radial-gradient(circle_at_64%_64%,#0284c7_0%,transparent_28%),radial-gradient(circle_at_72%_41%,#d97706_0%,transparent_22%),radial-gradient(circle_at_30%_38%,#15803d_0%,transparent_26%)]" />

              {/* Grid lines */}
              <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:56px_56px]" />

              {/* GPS route line to active mission or custom pin */}
              {(activeMission || pinPt) && (
                <svg className="absolute inset-0 w-full h-full pointer-events-none">
                  <line
                    x1={playerPt.x}
                    y1={playerPt.y}
                    x2={
                      pinPt
                        ? pinPt.x
                        : toMap(activeMission!.spec.targetX, activeMission!.spec.targetZ).x
                    }
                    y2={
                      pinPt
                        ? pinPt.y
                        : toMap(activeMission!.spec.targetX, activeMission!.spec.targetZ).y
                    }
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                </svg>
              )}

              {/* Vehicles */}
              {vehicles.map((v, i) => {
                const pt = toMap(v.x, v.z);
                return (
                  <div
                    key={i}
                    style={{ left: pt.x, top: pt.y }}
                    title={v.name}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-sm bg-sky-400 border border-slate-950"
                  />
                );
              })}

              {/* Landmarks */}
              {WORLD_LANDMARKS.map((lm) => {
                const pt = toMap(lm.x, lm.z);
                const discovered = discoveredIds.includes(lm.id);
                const selected = lm.id === selectedLandmarkId;
                return (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedLandmarkId(lm.id);
                    }}
                    style={{ left: pt.x, top: pt.y }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap border ${
                      selected
                        ? 'bg-amber-500 text-slate-950 border-white font-bold z-10'
                        : discovered
                          ? 'bg-slate-900/90 text-slate-100 border-white/25'
                          : 'bg-slate-900/70 text-slate-400 border-white/10'
                    }`}
                  >
                    {lm.name}
                  </button>
                );
              })}

              {/* Custom Pin */}
              {pinPt && (
                <div
                  style={{ left: pinPt.x, top: pinPt.y }}
                  className="absolute -translate-x-1/2 -translate-y-full text-amber-400"
                >
                  <MapPin className="w-5 h-5 fill-amber-500/40" />
                </div>
              )}

              {/* Player Position */}
              <div
                style={{ left: playerPt.x, top: playerPt.y }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-emerald-400 border-2 border-slate-950 shadow-lg"
                title="Player"
              />
            </div>
          </div>
        </div>

        {/* Right Info & Fast Travel Panel */}
        <div className="w-full lg:w-88 bg-[#11161f] border-l border-white/10 p-5 flex flex-col gap-5 overflow-y-auto">
          {selectedLm && (
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="text-xs text-amber-400 font-medium">
                {discoveredIds.includes(selectedLm.id) ? 'Discovered Region' : 'Unexplored Sector'}
              </div>
              <h3 className="font-display text-lg font-bold text-white">{selectedLm.name}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{selectedLm.description}</p>
              <div className="pt-2 flex gap-2">
                {selectedLm.fastTravel && (
                  <button
                    type="button"
                    onClick={() => {
                      onFastTravel(selectedLm.x, selectedLm.z);
                      onClose();
                    }}
                    className="flex-1 py-2 px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    Fast Travel
                  </button>
                )}
              </div>
            </div>
          )}

          {customPin && (
            <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-300 font-mono-tabular">
                Custom Pin ({customPin.x}, {customPin.z})
              </span>
              <button
                type="button"
                onClick={() => {
                  onFastTravel(customPin.x, customPin.z);
                  onClose();
                }}
                className="px-2.5 py-1 rounded bg-sky-500 text-slate-950 font-semibold"
              >
                Deploy Here
              </button>
            </div>
          )}

          <div>
            <h4 className="text-xs font-semibold text-slate-400 mb-2">Available Operations</h4>
            <div className="space-y-2">
              {MISSION_CATALOG.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-lg bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{m.title}</div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {m.region} · {m.rewardCredits} CR
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onStartMission(m.id);
                      onClose();
                    }}
                    className="px-2.5 py-1.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-semibold hover:bg-amber-500 hover:text-slate-950 shrink-0"
                  >
                    Track
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
