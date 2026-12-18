import React, { useState } from 'react';
import {
  Award,
  Backpack,
  Car,
  CloudDownload,
  CloudUpload,
  Coins,
  Gift,
  Heart,
  Save,
  Shield,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS_CATALOG,
  CHALLENGES_CATALOG,
  OUTFIT_CATALOG,
  VEHICLE_CATALOG,
  WEAPON_CATALOG,
  WEAPON_SKINS,
} from '../game/data';
import {
  exportCloudBackupString,
  importCloudBackupString,
  listAllSaveSlots,
} from '../game/storage';
import { PlayerProgress } from '../game/types';

interface InventoryShopModalProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  onUseMedkit: () => void;
  onUseArmor: () => void;
  onSummonVehicle: (vehicleId: string) => void;
  onClose: () => void;
}

export const InventoryShopModal: React.FC<InventoryShopModalProps> = ({
  progress,
  onUpdateProgress,
  onUseMedkit,
  onUseArmor,
  onSummonVehicle,
  onClose,
}) => {
  const [tab, setTab] = useState<'bag' | 'shop' | 'vehicles' | 'challenges' | 'saves'>('bag');
  const [backupCode, setBackupCode] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const todayStr = new Date().toISOString().slice(0, 10);
  const dailyClaimed = progress.dailyClaimedDate === todayStr;

  const claimDaily = () => {
    if (dailyClaimed) return;
    onUpdateProgress({
      ...progress,
      credits: progress.credits + 500,
      dailyClaimedDate: todayStr,
      inventory: {
        ...progress.inventory,
        medkits: progress.inventory.medkits + 2,
        grenades: progress.inventory.grenades + 2,
      },
    });
    setStatusMsg('Daily reward claimed: +500 CR, +2 Medkits, +2 Grenades');
  };

  const buyConsumable = (kind: 'medkit' | 'armor' | 'grenade' | 'ammo', cost: number) => {
    if (progress.credits < cost) {
      setStatusMsg('Not enough credits');
      return;
    }
    const nextInv = { ...progress.inventory };
    if (kind === 'medkit') nextInv.medkits += 1;
    if (kind === 'armor') nextInv.armorPlates += 1;
    if (kind === 'grenade') nextInv.grenades += 2;
    if (kind === 'ammo') {
      const updatedStates = { ...nextInv.weaponStates };
      for (const wId of progress.equippedWeaponIds) {
        const spec = WEAPON_CATALOG.find((w) => w.id === wId);
        if (spec && updatedStates[wId]) {
          updatedStates[wId] = {
            ...updatedStates[wId],
            reserveAmmo: Math.min(spec.reserveMax, updatedStates[wId].reserveAmmo + spec.magSize * 2),
          };
        }
      }
      nextInv.weaponStates = updatedStates;
    }
    onUpdateProgress({ ...progress, credits: progress.credits - cost, inventory: nextInv });
    setStatusMsg('Purchase added to inventory');
  };

  const buyWeapon = (wId: string, cost: number) => {
    if (progress.inventory.unlockedWeapons.includes(wId)) return;
    if (progress.credits < cost) {
      setStatusMsg('Not enough credits');
      return;
    }
    const spec = WEAPON_CATALOG.find((w) => w.id === wId)!;
    onUpdateProgress({
      ...progress,
      credits: progress.credits - cost,
      inventory: {
        ...progress.inventory,
        unlockedWeapons: [...progress.inventory.unlockedWeapons, wId],
        weaponStates: {
          ...progress.inventory.weaponStates,
          [wId]: {
            specId: wId,
            ammoInMag: spec.magSize,
            reserveAmmo: spec.magSize * 4,
            level: 1,
            skinId: 'graphite',
            attachments: { scope: 'red_dot', muzzle: 'standard', grip: 'none' },
          },
        },
      },
    });
    setStatusMsg(`Unlocked ${spec.name}`);
  };

  const equipWeaponSlot = (wId: string, slotIdx: number) => {
    const nextEquipped = [...progress.equippedWeaponIds];
    nextEquipped[slotIdx] = wId;
    onUpdateProgress({ ...progress, equippedWeaponIds: nextEquipped });
    setStatusMsg(`Equipped to Slot ${slotIdx + 1}`);
  };

  const buyOutfit = (oId: string, cost: number) => {
    if (progress.inventory.unlockedOutfits.includes(oId)) {
      onUpdateProgress({ ...progress, character: { ...progress.character, outfitId: oId } });
      return;
    }
    if (progress.credits < cost) {
      setStatusMsg('Not enough credits');
      return;
    }
    onUpdateProgress({
      ...progress,
      credits: progress.credits - cost,
      character: { ...progress.character, outfitId: oId },
      inventory: {
        ...progress.inventory,
        unlockedOutfits: [...progress.inventory.unlockedOutfits, oId],
      },
    });
  };

  const buyVehicle = (vId: string, cost: number) => {
    if (progress.inventory.unlockedVehicles.includes(vId)) {
      onSummonVehicle(vId);
      onClose();
      return;
    }
    if (progress.credits < cost) {
      setStatusMsg('Not enough credits');
      return;
    }
    onUpdateProgress({
      ...progress,
      credits: progress.credits - cost,
      inventory: {
        ...progress.inventory,
        unlockedVehicles: [...progress.inventory.unlockedVehicles, vId],
      },
    });
    setStatusMsg('Vehicle unlocked in Garage');
  };

  const slots = listAllSaveSlots();

  return (
    <div className="fixed inset-0 z-50 bg-[#090c10]/95 flex flex-col">
      <div className="flex items-center justify-between px-6 py-3 border-b border-white/10 bg-[#11161f]">
        <div className="flex items-center gap-4">
          <h2 className="font-display text-lg font-bold text-white">Tactical Loadout & Armory</h2>
          <span className="font-mono-tabular text-sm text-amber-400 flex items-center gap-1.5">
            <Coins className="w-4 h-4" />
            {progress.credits} CR
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
          aria-label="Close Inventory"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 px-6 py-2.5 border-b border-white/10 bg-[#0d121a] overflow-x-auto">
        {[
          { id: 'bag', label: 'Inventory', icon: Backpack },
          { id: 'shop', label: 'Supply Shop', icon: ShoppingBag },
          { id: 'vehicles', label: 'Vehicle Drop', icon: Car },
          { id: 'challenges', label: 'Achievements & Challenges', icon: Award },
          { id: 'saves', label: 'Saves & Cloud Sync', icon: Save },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <div className="px-6 py-2 bg-amber-500/15 border-b border-amber-500/30 text-xs text-amber-200 flex justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="text-amber-400">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-6">
        {tab === 'bag' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-[#11161f] border border-white/10 space-y-4">
              <h3 className="font-display text-base font-bold text-white">Field Supplies</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10 flex flex-col gap-2">
                  <div className="text-xs text-slate-400">Medkits</div>
                  <div className="font-mono-tabular text-xl font-bold text-emerald-400">
                    {progress.inventory.medkits}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUseMedkit();
                      onClose();
                    }}
                    className="py-1.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold hover:bg-emerald-500 hover:text-slate-950 flex items-center justify-center gap-1"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    Use Medkit
                  </button>
                </div>
                <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10 flex flex-col gap-2">
                  <div className="text-xs text-slate-400">Armor Plates</div>
                  <div className="font-mono-tabular text-xl font-bold text-sky-400">
                    {progress.inventory.armorPlates}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUseArmor();
                      onClose();
                    }}
                    className="py-1.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-semibold hover:bg-sky-500 hover:text-slate-950 flex items-center justify-center gap-1"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    Equip Plate
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs pt-2 border-t border-white/10">
                <div>
                  <span className="text-slate-400">Frag Grenades:</span>{' '}
                  <span className="font-mono-tabular text-white font-semibold">{progress.inventory.grenades}</span>
                </div>
                <div>
                  <span className="text-slate-400">Treasures:</span>{' '}
                  <span className="font-mono-tabular text-amber-400 font-semibold">{progress.collectedTreasures.length}/5</span>
                </div>
                <div>
                  <span className="text-slate-400">Level:</span>{' '}
                  <span className="font-mono-tabular text-white font-semibold">{progress.level}</span>
                </div>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-[#11161f] border border-white/10 space-y-3">
              <h3 className="font-display text-base font-bold text-white">Equipped & Unlocked Weapons</h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {WEAPON_CATALOG.filter((w) => progress.inventory.unlockedWeapons.includes(w.id)).map((w) => {
                  const slotIdx = progress.equippedWeaponIds.indexOf(w.id);
                  return (
                    <div
                      key={w.id}
                      className="p-3 rounded-lg bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{w.name}</div>
                        <div className="text-[11px] text-slate-400">
                          DMG {w.damage} · MAG {w.magSize}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        {[0, 1, 2].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => equipWeaponSlot(w.id, s)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border ${
                              slotIdx === s
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                            }`}
                          >
                            Slot {s + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'shop' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Gift className="w-6 h-6 text-amber-400" />
                <div>
                  <div className="text-sm font-bold text-white">Daily Field Supply Drop</div>
                  <div className="text-xs text-slate-300">Free 500 CR, 2 Medkits, and 2 Grenades every day</div>
                </div>
              </div>
              <button
                type="button"
                disabled={dailyClaimed}
                onClick={claimDaily}
                className={`px-4 py-2 rounded-lg text-xs font-semibold ${
                  dailyClaimed
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {dailyClaimed ? 'Claimed Today' : 'Claim Free Reward'}
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { kind: 'medkit' as const, name: 'Combat Medkit', cost: 80 },
                { kind: 'armor' as const, name: 'Ballistic Plate', cost: 100 },
                { kind: 'grenade' as const, name: 'Frag Grenades (x2)', cost: 120 },
                { kind: 'ammo' as const, name: 'Full Ammo Resupply', cost: 90 },
              ].map((c) => (
                <div key={c.kind} className="p-4 rounded-xl bg-[#11161f] border border-white/10 space-y-2">
                  <div className="text-sm font-semibold text-white">{c.name}</div>
                  <div className="font-mono-tabular text-xs text-amber-400">{c.cost} CR</div>
                  <button
                    type="button"
                    onClick={() => buyConsumable(c.kind, c.cost)}
                    className="w-full py-1.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold hover:bg-amber-500 hover:text-slate-950"
                  >
                    Purchase
                  </button>
                </div>
              ))}
            </div>

            <div>
              <h3 className="font-display text-base font-bold text-white mb-3">Weapons & Tactical Outfits</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {WEAPON_CATALOG.filter((w) => w.unlockCost > 0).map((w) => {
                  const owned = progress.inventory.unlockedWeapons.includes(w.id);
                  return (
                    <div key={w.id} className="p-4 rounded-xl bg-[#11161f] border border-white/10 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-white">{w.name}</div>
                        <p className="text-xs text-slate-400 mt-1">{w.description}</p>
                      </div>
                      <button
                        type="button"
                        disabled={owned}
                        onClick={() => buyWeapon(w.id, w.unlockCost)}
                        className={`w-full py-2 rounded-lg text-xs font-semibold ${
                          owned
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        }`}
                      >
                        {owned ? 'Owned' : `Unlock · ${w.unlockCost} CR`}
                      </button>
                    </div>
                  );
                })}
                {OUTFIT_CATALOG.filter((o) => o.cost > 0).map((o) => {
                  const owned = progress.inventory.unlockedOutfits.includes(o.id);
                  const equipped = progress.character.outfitId === o.id;
                  return (
                    <div key={o.id} className="p-4 rounded-xl bg-[#11161f] border border-white/10 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-white">{o.name}</div>
                        <div className="text-xs text-slate-400 mt-1">+{o.armorBonus} Max Armor</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => buyOutfit(o.id, o.cost)}
                        className={`w-full py-2 rounded-lg text-xs font-semibold ${
                          equipped
                            ? 'bg-emerald-500 text-slate-950'
                            : owned
                              ? 'bg-white/10 text-white'
                              : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        }`}
                      >
                        {equipped ? 'Equipped' : owned ? 'Equip Outfit' : `Buy · ${o.cost} CR`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'vehicles' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4">
            {VEHICLE_CATALOG.map((v) => {
              const owned = progress.inventory.unlockedVehicles.includes(v.id);
              return (
                <div key={v.id} className="p-4 rounded-xl bg-[#11161f] border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs text-amber-400 uppercase tracking-wide">{v.category.replace('_', ' ')}</div>
                    <div className="font-display text-base font-bold text-white mt-0.5">{v.name}</div>
                    <p className="text-xs text-slate-400 mt-1">{v.description}</p>
                    <div className="text-[11px] text-slate-300 mt-2 font-mono-tabular">
                      Top Speed {Math.round(v.maxSpeed * 3.6)} km/h · Armor {v.maxHealth}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => buyVehicle(v.id, v.unlockCost)}
                    className={`w-full py-2 rounded-lg text-xs font-semibold ${
                      owned
                        ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    }`}
                  >
                    {owned ? 'Air-Drop Nearby' : `Unlock · ${v.unlockCost} CR`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'challenges' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-white">Daily & Weekly Challenges</h3>
              {CHALLENGES_CATALOG.map((ch) => {
                const val =
                  ch.metric === 'kills'
                    ? progress.kills
                    : ch.metric === 'crates'
                      ? progress.cratesOpened
                      : progress.missionsCompleted.length;
                const pct = Math.min(100, Math.round((val / ch.target) * 100));
                return (
                  <div key={ch.id} className="p-4 rounded-xl bg-[#11161f] border border-white/10 space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-amber-400 font-semibold uppercase">{ch.period}</span>
                      <span className="font-mono-tabular text-slate-300">Reward {ch.rewardCredits} CR</span>
                    </div>
                    <div className="text-sm font-semibold text-white">{ch.title}</div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div style={{ width: `${pct}%` }} className="h-full bg-amber-500" />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-3">
              <h3 className="font-display text-base font-bold text-white">Combat Achievements</h3>
              {ACHIEVEMENTS_CATALOG.map((ach) => {
                const val =
                  ach.id === 'ach_first_blood'
                    ? progress.kills
                    : ach.id === 'ach_sharpshooter'
                      ? progress.headshots
                      : ach.id === 'ach_explorer'
                        ? progress.discoveredLocations.length
                        : ach.id === 'ach_treasure_hunter'
                          ? progress.collectedTreasures.length
                          : progress.missionsCompleted.length;
                const done = val >= ach.target;
                return (
                  <div key={ach.id} className="p-4 rounded-xl bg-[#11161f] border border-white/10 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{ach.title}</div>
                      <div className="text-xs text-slate-400">{ach.description}</div>
                    </div>
                    <div className="text-right font-mono-tabular text-xs">
                      <div className={done ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                        {Math.min(val, ach.target)}/{ach.target}
                      </div>
                      <div className="text-amber-400">{ach.rewardCredits} CR</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'saves' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {slots.map((s) => {
                const active = s.slotId === progress.slotId;
                return (
                  <div
                    key={s.slotId}
                    className={`p-4 rounded-xl border ${
                      active ? 'bg-amber-500/10 border-amber-500/50' : 'bg-[#11161f] border-white/10'
                    } space-y-2`}
                  >
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-bold text-white">Save Slot {s.slotId}</span>
                      {active && <span className="text-amber-400 font-semibold">Active</span>}
                    </div>
                    <div className="text-xs text-slate-300">
                      {s.exists
                        ? `Level ${s.data.level} · ${s.data.credits} CR · ${s.data.missionsCompleted.length} Ops`
                        : 'Empty Slot'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateProgress({ ...progress, slotId: s.slotId });
                        setStatusMsg(`Saved active progress to Slot ${s.slotId}`);
                      }}
                      className="w-full py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400"
                    >
                      Save to Slot {s.slotId}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="p-5 rounded-xl bg-[#11161f] border border-white/10 space-y-3">
              <h3 className="font-display text-base font-bold text-white">Cloud Backup Sync Code</h3>
              <p className="text-xs text-slate-400">
                Export your save state as an encrypted backup code to transfer across devices or restore anytime.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const code = exportCloudBackupString(progress);
                    setBackupCode(code);
                    setStatusMsg('Backup code generated below');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                >
                  <CloudUpload className="w-4 h-4" />
                  Export Cloud Code
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const restored = importCloudBackupString(backupCode, progress.slotId);
                    if (restored) {
                      onUpdateProgress(restored);
                      setStatusMsg('Cloud backup restored successfully');
                    } else {
                      setStatusMsg('Invalid backup code');
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                >
                  <CloudDownload className="w-4 h-4" />
                  Import & Restore
                </button>
              </div>
              <textarea
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value)}
                placeholder="Paste cloud backup code here..."
                rows={3}
                className="w-full p-3 rounded-lg bg-black/40 border border-white/15 text-xs font-mono-tabular text-slate-200"
              />
            </div>

            {/* Keep WEAPON_SKINS imported usage clean */}
            <div className="hidden">{WEAPON_SKINS.length}</div>
          </div>
        )}
      </div>
    </div>
  );
};

interface PauseMenuProps {
  onResume: () => void;
  onOpenSettings: () => void;
  onOpenMap: () => void;
  onOpenInventory: () => void;
  onExitToMainMenu: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  onResume,
  onOpenSettings,
  onOpenMap,
  onOpenInventory,
  onExitToMainMenu,
}) => (
  <div className="fixed inset-0 z-40 bg-[#090c10]/85 flex items-center justify-center p-4">
    <div className="w-full max-w-sm rounded-2xl bg-[#11161f] border border-white/15 p-6 space-y-3 shadow-2xl">
      <h2 className="font-display text-2xl font-bold text-white text-center mb-4">Operation Paused</h2>
      <button
        type="button"
        onClick={onResume}
        className="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400"
      >
        Resume Combat
      </button>
      <button
        type="button"
        onClick={onOpenMap}
        className="w-full py-2.5 rounded-xl bg-white/5 text-white font-medium text-sm border border-white/10 hover:bg-white/10"
      >
        Tactical Map & Fast Travel
      </button>
      <button
        type="button"
        onClick={onOpenInventory}
        className="w-full py-2.5 rounded-xl bg-white/5 text-white font-medium text-sm border border-white/10 hover:bg-white/10"
      >
        Inventory, Shop & Saves
      </button>
      <button
        type="button"
        onClick={onOpenSettings}
        className="w-full py-2.5 rounded-xl bg-white/5 text-white font-medium text-sm border border-white/10 hover:bg-white/10"
      >
        Settings & Controls
      </button>
      <button
        type="button"
        onClick={onExitToMainMenu}
        className="w-full py-2.5 rounded-xl bg-red-500/15 text-red-300 font-medium text-sm border border-red-500/30 hover:bg-red-500/25 flex items-center justify-center gap-2"
      >
        <Trash2 className="w-4 h-4 hidden" />
        Return to Main Menu
      </button>
    </div>
  </div>
);
