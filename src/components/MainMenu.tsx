import React, { useState } from 'react';
import {
  Car,
  Crosshair,
  Gamepad2,
  Map,
  Play,
  Settings,
  Shield,
  ShoppingBag,
  Sliders,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  GAME_MODES,
  LEADERBOARD_SEED,
  MISSION_CATALOG,
  MULTIPLAYER_ROOMS,
  OUTFIT_CATALOG,
  VEHICLE_CATALOG,
  VEHICLE_SKINS,
  WEAPON_CATALOG,
  WEAPON_SKINS,
} from '../game/data';
import {
  DifficultyLevel,
  GameModeId,
  GameSettings,
  GraphicsQuality,
  MultiplayerRoom,
  PlayerProgress,
  WeaponAttachmentConfig,
} from '../game/types';

export type MenuSection =
  | 'home'
  | 'modes'
  | 'multiplayer'
  | 'character'
  | 'weapons'
  | 'vehicles'
  | 'missions'
  | 'settings';

interface MainMenuProps {
  progress: PlayerProgress;
  settings: GameSettings;
  selectedMode: GameModeId;
  onSelectMode: (mode: GameModeId) => void;
  onStartGame: (mode: GameModeId, missionId?: string) => void;
  onUpdateProgress: (next: PlayerProgress) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onOpenShop: () => void;
  onOpenControlEditor: () => void;
  hasActiveSession: boolean;
  onResumeSession: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  progress,
  settings,
  selectedMode,
  onSelectMode,
  onStartGame,
  onUpdateProgress,
  onUpdateSettings,
  onOpenShop,
  onOpenControlEditor,
  hasActiveSession,
  onResumeSession,
}) => {
  const [section, setSection] = useState<MenuSection>('home');
  const [rooms, setRooms] = useState<MultiplayerRoom[]>(MULTIPLAYER_ROOMS);
  const [newRoomName, setNewRoomName] = useState('');
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [selectedWeaponId, setSelectedWeaponId] = useState(progress.equippedWeaponIds[0] || 'vx47_ar');
  const [feedback, setFeedback] = useState<string | null>(null);

  const navItems: Array<{ id: MenuSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Command', icon: Play },
    { id: 'modes', label: 'Game Modes', icon: Gamepad2 },
    { id: 'multiplayer', label: 'Multiplayer', icon: Users },
    { id: 'character', label: 'Character', icon: User },
    { id: 'weapons', label: 'Weapons', icon: Crosshair },
    { id: 'vehicles', label: 'Vehicles', icon: Car },
    { id: 'missions', label: 'Missions', icon: Map },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const upgradeWeapon = (wId: string) => {
    const st = progress.inventory.weaponStates[wId];
    if (!st) return;
    const cost = st.level * 350;
    if (progress.credits < cost) {
      setFeedback(`Need ${cost} CR to upgrade`);
      return;
    }
    onUpdateProgress({
      ...progress,
      credits: progress.credits - cost,
      inventory: {
        ...progress.inventory,
        weaponStates: {
          ...progress.inventory.weaponStates,
          [wId]: { ...st, level: Math.min(5, st.level + 1) },
        },
      },
    });
    setFeedback(`Upgraded to Level ${Math.min(5, st.level + 1)}`);
  };

  const setWeaponSkin = (wId: string, skinId: string, cost: number) => {
    const st = progress.inventory.weaponStates[wId];
    if (!st) return;
    if (cost > 0 && st.skinId !== skinId && progress.credits < cost) {
      setFeedback(`Need ${cost} CR for this skin`);
      return;
    }
    onUpdateProgress({
      ...progress,
      credits: st.skinId === skinId ? progress.credits : progress.credits - cost,
      inventory: {
        ...progress.inventory,
        weaponStates: {
          ...progress.inventory.weaponStates,
          [wId]: { ...st, skinId },
        },
      },
    });
  };

  const setAttachment = (wId: string, patch: Partial<WeaponAttachmentConfig>) => {
    const st = progress.inventory.weaponStates[wId];
    if (!st) return;
    onUpdateProgress({
      ...progress,
      inventory: {
        ...progress.inventory,
        weaponStates: {
          ...progress.inventory.weaponStates,
          [wId]: { ...st, attachments: { ...st.attachments, ...patch } },
        },
      },
    });
  };

  const createCustomRoom = () => {
    if (!newRoomName.trim()) return;
    const room: MultiplayerRoom = {
      id: `rm_${Date.now()}`,
      name: newRoomName.trim(),
      mode: 'team_deathmatch',
      players: 1,
      maxPlayers: 12,
      pingMs: 18,
      isPrivate: true,
      mapRegion: 'Nova Metro City',
    };
    setRooms([room, ...rooms]);
    setNewRoomName('');
    setFeedback(`Created room "${room.name}"`);
  };

  const activeWeaponSpec = WEAPON_CATALOG.find((w) => w.id === selectedWeaponId) || WEAPON_CATALOG[0];
  const activeWeaponState = progress.inventory.weaponStates[selectedWeaponId];

  const leaderboardWithPlayer = [
    ...LEADERBOARD_SEED,
    {
      rank: 6,
      callsign: progress.playerName,
      level: progress.level,
      kills: progress.kills,
      winRate: '61%',
      score: progress.xp * 12 + progress.kills * 120,
      isPlayer: true,
    },
  ].sort((a, b) => b.score - a.score);

  return (
    <div className="fixed inset-0 z-40 bg-[#090c10]/88 flex flex-col">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-6 px-6 py-3.5 border-b border-white/10 bg-[#11161f]/95">
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap">
            REAL STRIKE
          </span>
        </div>

        <nav className="flex items-center gap-1.5 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setFeedback(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenShop}
            className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-semibold text-amber-400 hover:bg-white/10 flex items-center gap-1.5 whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="font-mono-tabular">{progress.credits} CR</span>
          </button>
        </div>
      </header>

      {feedback && (
        <div className="px-6 py-2 bg-amber-500/15 border-b border-amber-500/30 text-xs text-amber-200 flex justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-amber-400">
            Close
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {section === 'home' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 p-6 rounded-2xl bg-[#11161f]/95 border border-white/10 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="text-xs text-amber-400 font-medium">
                  Open-World Tactical Combat · Level {progress.level}
                </div>
                <h1 className="font-display text-4xl font-bold text-white leading-tight">
                  Deploy Into Nova Metro & The Frontier
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Explore 10 seamless biomes including skyscrapers, deserts, mountain ridges, coastal waters, and military compounds. Switch between third-person and first-person combat, command 7 vehicle classes, and complete operations offline or in squad skirmishes.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                {hasActiveSession ? (
                  <button
                    type="button"
                    onClick={onResumeSession}
                    className="px-6 py-3 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm hover:bg-amber-400 flex items-center gap-2"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Continue Active Session
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onStartGame(selectedMode)}
                  className={`px-6 py-3 rounded-xl font-bold text-sm flex items-center gap-2 ${
                    hasActiveSession
                      ? 'bg-white/10 text-white border border-white/15 hover:bg-white/15'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  {hasActiveSession ? 'Start Fresh Match' : 'Start Game'}
                </button>
                <button
                  type="button"
                  onClick={() => setSection('modes')}
                  className="px-5 py-3 rounded-xl bg-white/5 text-slate-200 border border-white/10 text-sm font-semibold hover:bg-white/10"
                >
                  Select Mode ({GAME_MODES.find((m) => m.id === selectedMode)?.title})
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 p-6 rounded-2xl bg-[#11161f]/95 border border-white/10 space-y-4">
              <h2 className="font-display text-base font-bold text-white">Operator Profile</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10">
                  <div className="text-slate-400">Callsign</div>
                  <div className="font-semibold text-white mt-0.5">{progress.playerName}</div>
                </div>
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10">
                  <div className="text-slate-400">Total Kills</div>
                  <div className="font-mono-tabular font-bold text-white mt-0.5">{progress.kills}</div>
                </div>
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10">
                  <div className="text-slate-400">Operations Cleared</div>
                  <div className="font-mono-tabular font-bold text-amber-400 mt-0.5">
                    {progress.missionsCompleted.length}/{MISSION_CATALOG.length}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10">
                  <div className="text-slate-400">Regions Discovered</div>
                  <div className="font-mono-tabular font-bold text-emerald-400 mt-0.5">
                    {progress.discoveredLocations.length}/10
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSection('character')}
                  className="px-3 py-1.5 rounded-lg bg-white/5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  Customize Operator
                </button>
                <button
                  type="button"
                  onClick={() => setSection('weapons')}
                  className="px-3 py-1.5 rounded-lg bg-white/5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  Weapon Armory
                </button>
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="px-3 py-1.5 rounded-lg bg-white/5 text-xs font-medium text-amber-300 hover:bg-white/10"
                >
                  Shop & Daily Rewards
                </button>
              </div>
            </div>
          </div>
        )}

        {section === 'modes' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4">
            {GAME_MODES.map((m) => {
              const selected = m.id === selectedMode;
              return (
                <div
                  key={m.id}
                  className={`p-5 rounded-xl border flex flex-col justify-between gap-4 ${
                    selected
                      ? 'bg-amber-500/10 border-amber-500/50'
                      : 'bg-[#11161f]/95 border-white/10'
                  }`}
                >
                  <div>
                    <div className="text-[11px] text-slate-400 mb-1">
                      {m.offline ? 'Offline Ready' : 'Online & Bot Skirmish'}
                    </div>
                    <h3 className="font-display text-base font-bold text-white">{m.title}</h3>
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{m.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectMode(m.id);
                      onStartGame(m.id);
                    }}
                    className="w-full py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400"
                  >
                    Deploy Mode
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {section === 'multiplayer' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="p-4 rounded-xl bg-[#11161f]/95 border border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="Private room name..."
                    className="px-3 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={createCustomRoom}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold"
                  >
                    Create Room
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setVoiceMuted(!voiceMuted)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-200 flex items-center gap-1.5"
                >
                  {voiceMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                  Voice Chat: {voiceMuted ? 'Muted' : 'Active'}
                </button>
              </div>

              <div className="space-y-2.5">
                {rooms.map((r) => (
                  <div
                    key={r.id}
                    className="p-4 rounded-xl bg-[#11161f]/95 border border-white/10 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">{r.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {r.mapRegion} · {r.players}/{r.maxPlayers} Operatives · {r.pingMs} ms ·{' '}
                        {r.isPrivate ? 'Private' : 'Public'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartGame(r.mode)}
                      className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 shrink-0"
                    >
                      Join Match
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 p-5 rounded-xl bg-[#11161f]/95 border border-white/10 space-y-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                <h3 className="font-display text-base font-bold text-white">Global Leaderboard</h3>
              </div>
              <div className="space-y-2">
                {leaderboardWithPlayer.map((row, idx) => (
                  <div
                    key={row.callsign}
                    className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                      row.isPlayer
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                        : 'bg-white/[0.02] border-white/10 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-tabular font-bold w-5">#{idx + 1}</span>
                      <span className="font-semibold text-white">{row.callsign}</span>
                      <span className="text-slate-400">Lv.{row.level}</span>
                    </div>
                    <div className="font-mono-tabular text-right">
                      {row.score.toLocaleString()} pts
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {section === 'character' && (
          <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-[#11161f]/95 border border-white/10 space-y-4">
              <h3 className="font-display text-base font-bold text-white">Identity & Appearance</h3>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Operator Callsign</label>
                <input
                  type="text"
                  value={progress.playerName}
                  onChange={(e) => onUpdateProgress({ ...progress, playerName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-sm text-white"
                />
              </div>

              <div>
                <div className="text-xs text-slate-400 mb-1.5">Gender</div>
                <div className="flex gap-2">
                  {(['male', 'female'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() =>
                        onUpdateProgress({
                          ...progress,
                          character: { ...progress.character, gender: g },
                        })
                      }
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold capitalize border ${
                        progress.character.gender === g
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400 mb-1.5">Hair Style</div>
                <div className="flex flex-wrap gap-1.5">
                  {(['tactical_short', 'combat_fade', 'ponytail', 'slick_back', 'buzz'] as const).map(
                    (style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() =>
                          onUpdateProgress({
                            ...progress,
                            character: { ...progress.character, hairStyle: style },
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs capitalize border ${
                          progress.character.hairStyle === style
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-white/5 text-slate-300 border-white/10'
                        }`}
                      >
                        {style.replace('_', ' ')}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs text-slate-400 mb-1.5">Skin Tone</div>
                  <div className="flex gap-2">
                    {['#f2cbb2', '#d9a787', '#b57b56', '#7c4d32', '#4a2e1d'].map((tone) => (
                      <button
                        key={tone}
                        type="button"
                        aria-label={`Skin tone ${tone}`}
                        onClick={() =>
                          onUpdateProgress({
                            ...progress,
                            character: { ...progress.character, skinTone: tone },
                          })
                        }
                        style={{ backgroundColor: tone }}
                        className={`w-6 h-6 rounded-full border-2 ${
                          progress.character.skinTone === tone ? 'border-amber-400 scale-110' : 'border-white/25'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-400 mb-1.5">Hair Color</div>
                  <div className="flex gap-2">
                    {['#1f1b18', '#4a3222', '#9c6b3b', '#cbd5e1', '#7f1d1d'].map((col) => (
                      <button
                        key={col}
                        type="button"
                        aria-label={`Hair color ${col}`}
                        onClick={() =>
                          onUpdateProgress({
                            ...progress,
                            character: { ...progress.character, hairColor: col },
                          })
                        }
                        style={{ backgroundColor: col }}
                        className={`w-6 h-6 rounded-full border-2 ${
                          progress.character.hairColor === col ? 'border-amber-400 scale-110' : 'border-white/25'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400 mb-1.5">Face & Eyewear</div>
                <div className="flex flex-wrap gap-1.5">
                  {(['operator', 'scarred', 'stealth', 'veteran'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        onUpdateProgress({
                          ...progress,
                          character: { ...progress.character, facePreset: preset },
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-xs capitalize border ${
                        progress.character.facePreset === preset
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div>
                  <div className="text-xs font-semibold text-white">Tactical Companion Drone</div>
                  <div className="text-[11px] text-slate-400">Hovers beside you during field operations</div>
                </div>
                <input
                  type="checkbox"
                  checked={progress.character.companionDrone}
                  onChange={(e) =>
                    onUpdateProgress({
                      ...progress,
                      character: { ...progress.character, companionDrone: e.target.checked },
                    })
                  }
                  className="accent-amber-500 w-4 h-4"
                />
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#11161f]/95 border border-white/10 space-y-3">
              <h3 className="font-display text-base font-bold text-white">Tactical Outfits</h3>
              {OUTFIT_CATALOG.map((o) => {
                const owned = progress.inventory.unlockedOutfits.includes(o.id);
                const equipped = progress.character.outfitId === o.id;
                return (
                  <div
                    key={o.id}
                    className="p-3 rounded-lg bg-white/[0.03] border border-white/10 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        style={{ backgroundColor: o.primaryColor }}
                        className="w-7 h-7 rounded border border-white/25"
                      />
                      <div>
                        <div className="text-xs font-semibold text-white">{o.name}</div>
                        <div className="text-[11px] text-slate-400">+{o.armorBonus} Max Armor</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (owned) {
                          onUpdateProgress({
                            ...progress,
                            character: { ...progress.character, outfitId: o.id },
                          });
                        } else if (progress.credits >= o.cost) {
                          onUpdateProgress({
                            ...progress,
                            credits: progress.credits - o.cost,
                            character: { ...progress.character, outfitId: o.id },
                            inventory: {
                              ...progress.inventory,
                              unlockedOutfits: [...progress.inventory.unlockedOutfits, o.id],
                            },
                          });
                        } else {
                          setFeedback(`Need ${o.cost} CR`);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        equipped
                          ? 'bg-emerald-500 text-slate-950'
                          : owned
                            ? 'bg-white/10 text-white'
                            : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {equipped ? 'Equipped' : owned ? 'Equip' : `${o.cost} CR`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === 'weapons' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-2">
              {WEAPON_CATALOG.map((w) => {
                const owned = progress.inventory.unlockedWeapons.includes(w.id);
                const selected = w.id === selectedWeaponId;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setSelectedWeaponId(w.id)}
                    className={`w-full text-left p-3.5 rounded-xl border flex items-center justify-between ${
                      selected
                        ? 'bg-amber-500/15 border-amber-500/50'
                        : 'bg-[#11161f]/95 border-white/10 hover:bg-white/5'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold text-white">{w.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {w.category.replace('_', ' ')} · DMG {w.damage}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-amber-400">
                      {owned ? 'Owned' : `${w.unlockCost} CR`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 p-6 rounded-xl bg-[#11161f]/95 border border-white/10 space-y-5">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <h3 className="font-display text-2xl font-bold text-white">
                    {activeWeaponSpec.name}
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">{activeWeaponSpec.description}</p>
                </div>
                {activeWeaponState && (
                  <button
                    type="button"
                    onClick={() => upgradeWeapon(activeWeaponSpec.id)}
                    className="px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold shrink-0"
                  >
                    Upgrade Lv.{activeWeaponState.level} ({activeWeaponState.level * 350} CR)
                  </button>
                )}
              </div>

              {activeWeaponState ? (
                <>
                  <div className="grid grid-cols-3 gap-3 text-xs font-mono-tabular">
                    <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10">
                      Damage: {Math.round(activeWeaponSpec.damage * (1 + (activeWeaponState.level - 1) * 0.12))}
                    </div>
                    <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10">
                      Fire Rate: {activeWeaponSpec.fireRateRpm} RPM
                    </div>
                    <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10">
                      Range: {activeWeaponSpec.range}m
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-400 mb-2">Optics & Muzzle Attachments</div>
                    <div className="flex flex-wrap gap-2">
                      {(['iron', 'red_dot', 'holo', 'acog_4x', 'sniper_8x'] as const).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setAttachment(activeWeaponSpec.id, { scope: sc })}
                          className={`px-2.5 py-1.5 rounded text-xs border ${
                            activeWeaponState.attachments.scope === sc
                              ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                              : 'bg-white/5 text-slate-300 border-white/10'
                          }`}
                        >
                          {sc.replace('_', ' ')}
                        </button>
                      ))}
                      {(['standard', 'suppressor', 'compensator'] as const).map((mz) => (
                        <button
                          key={mz}
                          type="button"
                          onClick={() => setAttachment(activeWeaponSpec.id, { muzzle: mz })}
                          className={`px-2.5 py-1.5 rounded text-xs border ${
                            activeWeaponState.attachments.muzzle === mz
                              ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                              : 'bg-white/5 text-slate-300 border-white/10'
                          }`}
                        >
                          {mz}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-slate-400 mb-2">Weapon Skins</div>
                    <div className="flex flex-wrap gap-2">
                      {WEAPON_SKINS.map((sk) => (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => setWeaponSkin(activeWeaponSpec.id, sk.id, sk.cost)}
                          className={`px-3 py-1.5 rounded-lg text-xs border flex items-center gap-2 ${
                            activeWeaponState.skinId === sk.id
                              ? 'border-amber-400 bg-amber-500/15 text-white font-semibold'
                              : 'border-white/10 bg-white/5 text-slate-300'
                          }`}
                        >
                          <span style={{ backgroundColor: sk.hex }} className="w-3 h-3 rounded-full" />
                          {sk.name} {sk.cost > 0 ? `(${sk.cost})` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
                >
                  Unlock in Supply Shop ({activeWeaponSpec.unlockCost} CR)
                </button>
              )}
            </div>
          </div>
        )}

        {section === 'vehicles' && (
          <div className="max-w-5xl mx-auto space-y-5">
            <div className="p-4 rounded-xl bg-[#11161f]/95 border border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300 font-semibold">Global Garage Vehicle Finish</div>
              <div className="flex flex-wrap gap-2">
                {VEHICLE_SKINS.map((sk) => (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => onUpdateProgress({ ...progress, selectedVehicleSkin: sk.id })}
                    className={`px-3 py-1.5 rounded-lg text-xs border ${
                      progress.selectedVehicleSkin === sk.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                        : 'bg-white/5 text-slate-300 border-white/10'
                    }`}
                  >
                    {sk.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {VEHICLE_CATALOG.map((v) => {
                const owned = progress.inventory.unlockedVehicles.includes(v.id);
                return (
                  <div
                    key={v.id}
                    className="p-4 rounded-xl bg-[#11161f]/95 border border-white/10 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs text-amber-400 uppercase">{v.category.replace('_', ' ')}</div>
                      <div className="font-display text-base font-bold text-white">{v.name}</div>
                      <p className="text-xs text-slate-400 mt-1">{v.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (owned) {
                          onStartGame('free_roam');
                        } else if (progress.credits >= v.unlockCost) {
                          onUpdateProgress({
                            ...progress,
                            credits: progress.credits - v.unlockCost,
                            inventory: {
                              ...progress.inventory,
                              unlockedVehicles: [...progress.inventory.unlockedVehicles, v.id],
                            },
                          });
                        } else {
                          setFeedback(`Need ${v.unlockCost} CR`);
                        }
                      }}
                      className="w-full py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold"
                    >
                      {owned ? 'Deploy & Drive' : `Unlock · ${v.unlockCost} CR`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === 'missions' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
            {MISSION_CATALOG.map((m) => {
              const completed = progress.missionsCompleted.includes(m.id);
              return (
                <div
                  key={m.id}
                  className="p-5 rounded-xl bg-[#11161f]/95 border border-white/10 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-amber-400 font-semibold uppercase">{m.type} · {m.region}</span>
                      {completed && <span className="text-emerald-400 font-semibold">Completed</span>}
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">{m.title}</h3>
                    <p className="text-xs text-slate-300 mt-1">{m.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <span className="font-mono-tabular text-xs text-amber-300">
                      +{m.rewardCredits} CR · +{m.rewardXp} XP
                    </span>
                    <button
                      type="button"
                      onClick={() => onStartGame('story_campaign', m.id)}
                      className="px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
                    >
                      Launch Operation
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {section === 'settings' && (
          <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-[#11161f]/95 border border-white/10 space-y-4">
              <h3 className="font-display text-base font-bold text-white">Graphics & Optimization</h3>
              <div>
                <div className="text-xs text-slate-400 mb-1.5">Graphics Quality</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, graphics: q })}
                      className={`py-1.5 rounded text-xs font-semibold capitalize border ${
                        settings.graphics === q
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-400 mb-1.5">Enemy AI Difficulty</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['easy', 'normal', 'hard', 'extreme'] as DifficultyLevel[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, difficulty: d })}
                      className={`py-1.5 rounded text-xs font-semibold capitalize border ${
                        settings.difficulty === d
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between text-xs text-slate-200">
                <span>Battery Saver Mode (30 FPS Cap)</span>
                <input
                  type="checkbox"
                  checked={settings.batterySaver}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      batterySaver: e.target.checked,
                      targetFps: e.target.checked ? 30 : 60,
                    })
                  }
                  className="accent-amber-500 w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-slate-200">
                <span>Aim Assist</span>
                <input
                  type="checkbox"
                  checked={settings.aimAssist}
                  onChange={(e) => onUpdateSettings({ ...settings, aimAssist: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-slate-200">
                <span>Auto-Fire on Target</span>
                <input
                  type="checkbox"
                  checked={settings.autoFire}
                  onChange={(e) => onUpdateSettings({ ...settings, autoFire: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-slate-200">
                <span>Friendly Fire</span>
                <input
                  type="checkbox"
                  checked={settings.friendlyFire}
                  onChange={(e) => onUpdateSettings({ ...settings, friendlyFire: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
            </div>

            <div className="p-5 rounded-xl bg-[#11161f]/95 border border-white/10 space-y-4">
              <h3 className="font-display text-base font-bold text-white">Audio & Mobile Controls</h3>
              {[
                { label: 'Music Volume', key: 'musicVolume' as const },
                { label: 'Sound Effects Volume', key: 'sfxVolume' as const },
                { label: 'Comms & Voice Volume', key: 'voiceVolume' as const },
              ].map((s) => (
                <div key={s.key}>
                  <div className="flex justify-between text-xs text-slate-300 mb-1">
                    <span>{s.label}</span>
                    <span className="font-mono-tabular">{Math.round(settings[s.key] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings[s.key]}
                    onChange={(e) => onUpdateSettings({ ...settings, [s.key]: parseFloat(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>
              ))}

              <div>
                <div className="text-xs text-slate-400 mb-1.5">On-Screen Touch Controls</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['auto', 'always', 'off'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, showTouchControls: opt })}
                      className={`py-1.5 rounded text-xs font-semibold capitalize border ${
                        settings.showTouchControls === opt
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-white/5 text-slate-300 border-white/10'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenControlEditor}
                className="w-full py-2.5 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-semibold hover:bg-sky-500 hover:text-slate-950 flex items-center justify-center gap-2"
              >
                <Sliders className="w-4 h-4" />
                Customize Mobile Button Layout
              </button>

              <div className="hidden">
                <Shield />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
