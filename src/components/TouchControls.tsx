import React, { useRef, useState } from 'react';
import {
  Camera,
  Car,
  Crosshair,
  Flame,
  RefreshCw,
  Repeat,
  Shield,
  Sliders,
  X,
} from 'lucide-react';
import { DEFAULT_CONTROL_LAYOUT } from '../game/data';
import { ControlLayoutButton, GameSettings } from '../game/types';

interface TouchControlsProps {
  settings: GameSettings;
  inVehicle: boolean;
  nearbyVehicle: boolean;
  nearbyDoor: boolean;
  onMove: (x: number, y: number, sprint: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFire: (active: boolean) => void;
  onAim: (active: boolean) => void;
  onJump: () => void;
  onCrouch: () => void;
  onReload: () => void;
  onSwitchWeapon: () => void;
  onGrenade: () => void;
  onVehicleOrInteract: () => void;
  onToggleCamera: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  settings,
  inVehicle,
  nearbyVehicle,
  nearbyDoor,
  onMove,
  onLookDelta,
  onFire,
  onAim,
  onJump,
  onCrouch,
  onReload,
  onSwitchWeapon,
  onGrenade,
  onVehicleOrInteract,
  onToggleCamera,
}) => {
  const [joyVec, setJoyVec] = useState({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);
  const joyTouchId = useRef<number | null>(null);
  const joyCenter = useRef({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lastLook = useRef({ x: 0, y: 0 });

  const layout = settings.controlLayout;

  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 1024);

  const visible =
    settings.showTouchControls === 'always' ||
    (settings.showTouchControls === 'auto' && isTouchDevice);

  if (!visible) return null;

  const handleJoyStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    const touch = e.changedTouches[0];
    if (!touch) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    joyTouchId.current = touch.identifier;
    joyCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  const handleJoyMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        const maxR = 44;
        let dx = t.clientX - joyCenter.current.x;
        let dy = t.clientY - joyCenter.current.y;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        const nx = dx / maxR;
        const ny = dy / maxR;
        setJoyVec({ x: dx, y: dy });
        onMove(nx, ny, sprintLocked || -ny > 0.85);
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        setJoyVec({ x: 0, y: 0 });
        onMove(0, 0, false);
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    if (!t || lookTouchId.current !== null) return;
    lookTouchId.current = t.identifier;
    lastLook.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lastLook.current.x;
        const dy = t.clientY - lastLook.current.y;
        lastLook.current = { x: t.clientX, y: t.clientY };
        onLookDelta(dx * 1.4, dy * 1.4);
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
      }
    }
  };

  const btnStyle = (cfg: ControlLayoutButton): React.CSSProperties => ({
    left: `${cfg.xPct}%`,
    top: `${cfg.yPct}%`,
    opacity: cfg.opacity,
    transform: `translate(-50%, -50%) scale(${cfg.scale})`,
  });

  return (
    <div className="absolute inset-0 z-20 pointer-events-none select-none">
      {/* Right-half camera look zone */}
      <div
        className="absolute right-0 top-0 bottom-0 w-1/2 pointer-events-auto"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Virtual Joystick */}
      <div
        style={btnStyle(layout.joystick)}
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        onTouchCancel={handleJoyEnd}
        className="absolute w-28 h-28 rounded-full bg-slate-900/65 border-2 border-white/25 pointer-events-auto flex items-center justify-center touch-none"
      >
        <div
          style={{ transform: `translate(${joyVec.x}px, ${joyVec.y}px)` }}
          className="w-12 h-12 rounded-full bg-amber-500/85 border border-white/50 shadow-lg"
        />
      </div>

      {/* Sprint Toggle */}
      <button
        type="button"
        style={btnStyle(layout.sprint)}
        onClick={() => {
          const next = !sprintLocked;
          setSprintLocked(next);
          onMove(joyVec.x / 44, joyVec.y / 44, next);
        }}
        className={`absolute w-12 h-12 rounded-full border pointer-events-auto flex items-center justify-center text-[11px] font-semibold ${
          sprintLocked
            ? 'bg-amber-500 text-slate-950 border-amber-300'
            : 'bg-slate-900/75 text-slate-100 border-white/25'
        }`}
      >
        RUN
      </button>

      {/* Fire Button */}
      <button
        type="button"
        style={btnStyle(layout.fire)}
        onTouchStart={(e) => {
          e.stopPropagation();
          onFire(true);
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          onFire(false);
        }}
        onMouseDown={() => onFire(true)}
        onMouseUp={() => onFire(false)}
        className="absolute w-16 h-16 rounded-full bg-red-600/85 active:bg-red-500 border-2 border-white/40 text-white pointer-events-auto flex items-center justify-center shadow-lg"
        aria-label="Fire Weapon"
      >
        <Flame className="w-7 h-7" />
      </button>

      {/* Aim / ADS Button */}
      <button
        type="button"
        style={btnStyle(layout.aim)}
        onTouchStart={(e) => {
          e.stopPropagation();
          onAim(true);
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          onAim(false);
        }}
        onMouseDown={() => onAim(true)}
        onMouseUp={() => onAim(false)}
        className="absolute w-13 h-13 rounded-full bg-slate-900/80 active:bg-amber-500 border border-white/30 text-white pointer-events-auto flex items-center justify-center"
        aria-label="Aim Down Sights"
      >
        <Crosshair className="w-5 h-5" />
      </button>

      {/* Jump */}
      <button
        type="button"
        style={btnStyle(layout.jump)}
        onClick={onJump}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 active:bg-slate-700 border border-white/25 text-xs font-semibold text-white pointer-events-auto flex items-center justify-center"
      >
        JUMP
      </button>

      {/* Crouch / Prone */}
      <button
        type="button"
        style={btnStyle(layout.crouch)}
        onClick={onCrouch}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 active:bg-slate-700 border border-white/25 text-[11px] font-semibold text-white pointer-events-auto flex items-center justify-center"
      >
        DUCK
      </button>

      {/* Reload */}
      <button
        type="button"
        style={btnStyle(layout.reload)}
        onClick={onReload}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 active:bg-slate-700 border border-white/25 text-white pointer-events-auto flex items-center justify-center"
        aria-label="Reload"
      >
        <RefreshCw className="w-5 h-5" />
      </button>

      {/* Switch Weapon */}
      <button
        type="button"
        style={btnStyle(layout.switch_weapon)}
        onClick={onSwitchWeapon}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 active:bg-slate-700 border border-white/25 text-white pointer-events-auto flex items-center justify-center"
        aria-label="Switch Weapon"
      >
        <Repeat className="w-5 h-5" />
      </button>

      {/* Throw Grenade */}
      <button
        type="button"
        style={btnStyle(layout.grenade)}
        onClick={onGrenade}
        className="absolute w-12 h-12 rounded-full bg-slate-900/75 active:bg-slate-700 border border-white/25 text-white pointer-events-auto flex items-center justify-center"
        aria-label="Throw Grenade"
      >
        <Shield className="w-5 h-5" />
      </button>

      {/* Vehicle / Door Interact */}
      {(inVehicle || nearbyVehicle || nearbyDoor) && (
        <button
          type="button"
          style={btnStyle(layout.vehicle)}
          onClick={onVehicleOrInteract}
          className="absolute px-3 h-11 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs border border-amber-300 pointer-events-auto flex items-center gap-1.5 shadow-lg"
        >
          <Car className="w-4 h-4" />
          <span>{inVehicle ? 'Exit' : nearbyDoor ? 'Door' : 'Enter'}</span>
        </button>
      )}

      {/* Camera 1P/3P Switch */}
      <button
        type="button"
        style={btnStyle(layout.camera)}
        onClick={onToggleCamera}
        className="absolute w-11 h-11 rounded-full bg-slate-900/75 active:bg-slate-700 border border-white/25 text-white pointer-events-auto flex items-center justify-center"
        aria-label="Toggle Camera"
      >
        <Camera className="w-4 h-4" />
      </button>
    </div>
  );
};

interface ControlEditorProps {
  settings: GameSettings;
  onSave: (next: GameSettings) => void;
  onClose: () => void;
}

export const ControlLayoutEditor: React.FC<ControlEditorProps> = ({ settings, onSave, onClose }) => {
  const [draft, setDraft] = useState<GameSettings>(() => JSON.parse(JSON.stringify(settings)));
  const [selectedId, setSelectedId] = useState<string>('fire');
  const stageRef = useRef<HTMLDivElement>(null);

  const selected = draft.controlLayout[selectedId];

  const handleDrag = (e: React.PointerEvent) => {
    if (e.buttons !== 1 || !stageRef.current || !selected) return;
    const rect = stageRef.current.getBoundingClientRect();
    const xPct = Math.round(Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.round(Math.max(12, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100)));
    setDraft((prev) => ({
      ...prev,
      controlLayout: {
        ...prev.controlLayout,
        [selectedId]: { ...prev.controlLayout[selectedId], xPct, yPct },
      },
    }));
  };

  const updateSelected = (patch: Partial<ControlLayoutButton>) => {
    setDraft((prev) => ({
      ...prev,
      controlLayout: {
        ...prev.controlLayout,
        [selectedId]: { ...prev.controlLayout[selectedId], ...patch },
      },
    }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#090c10] flex flex-col">
      <div className="flex items-center justify-between px-6 py-3 border-b border-white/10 bg-[#11161f]">
        <div className="flex items-center gap-3">
          <Sliders className="w-5 h-5 text-amber-400" />
          <h2 className="font-display text-lg font-bold text-white">Mobile HUD Layout Editor</h2>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              setDraft((p) => ({ ...p, controlLayout: JSON.parse(JSON.stringify(DEFAULT_CONTROL_LAYOUT)) }))
            }
            className="px-3 py-1.5 text-xs font-medium text-slate-300 border border-white/15 rounded-lg hover:bg-white/5"
          >
            Reset Default
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-4 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400"
          >
            Save Layout
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white"
            aria-label="Close Editor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Interactive Drag Canvas */}
        <div
          ref={stageRef}
          onPointerMove={handleDrag}
          className="relative flex-1 bg-[#0d121a] border-r border-white/10 overflow-hidden cursor-crosshair"
        >
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-600 text-sm">
            Click a button and drag anywhere to reposition
          </div>
          {Object.values(draft.controlLayout).map((btn) => {
            const active = btn.id === selectedId;
            return (
              <button
                key={btn.id}
                type="button"
                onPointerDown={() => setSelectedId(btn.id)}
                style={{
                  left: `${btn.xPct}%`,
                  top: `${btn.yPct}%`,
                  opacity: btn.opacity,
                  transform: `translate(-50%, -50%) scale(${btn.scale})`,
                }}
                className={`absolute px-3 py-2 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-white ring-2 ring-amber-400'
                    : 'bg-slate-800/90 text-slate-200 border-white/25'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        {/* Properties Sidebar */}
        <div className="w-full md:w-80 bg-[#11161f] p-5 space-y-5 overflow-y-auto">
          {selected && (
            <>
              <div>
                <div className="text-xs text-slate-400 mb-1">Selected Control</div>
                <div className="font-display text-base font-bold text-white">{selected.label}</div>
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-300 mb-1">
                  <span>Button Size</span>
                  <span className="font-mono-tabular">{selected.scale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={1.5}
                  step={0.05}
                  value={selected.scale}
                  onChange={(e) => updateSelected({ scale: parseFloat(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-300 mb-1">
                  <span>Transparency</span>
                  <span className="font-mono-tabular">{Math.round(selected.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={1.0}
                  step={0.05}
                  value={selected.opacity}
                  onChange={(e) => updateSelected({ opacity: parseFloat(e.target.value) })}
                  className="w-full accent-amber-500"
                />
              </div>
            </>
          )}

          <div className="border-t border-white/10 pt-4 space-y-4">
            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Camera Sensitivity</span>
                <span className="font-mono-tabular">{draft.cameraSensitivity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.2}
                step={0.05}
                value={draft.cameraSensitivity}
                onChange={(e) => setDraft({ ...draft, cameraSensitivity: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
              <span>Gyroscope Aiming</span>
              <input
                type="checkbox"
                checked={draft.gyroscope}
                onChange={(e) => setDraft({ ...draft, gyroscope: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
              <span>Auto-Fire on Target</span>
              <input
                type="checkbox"
                checked={draft.autoFire}
                onChange={(e) => setDraft({ ...draft, autoFire: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
