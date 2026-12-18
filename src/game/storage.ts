import { createInitialProgress, DEFAULT_CONTROL_LAYOUT, DEFAULT_SETTINGS } from './data';
import { GameSettings, PlayerProgress } from './types';

const SETTINGS_KEY = 'real_strike_settings_v1';
const SLOT_PREFIX = 'real_strike_save_slot_';
const ACTIVE_SLOT_KEY = 'real_strike_active_slot_v1';

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      controlLayout: {
        ...DEFAULT_CONTROL_LAYOUT,
        ...(parsed.controlLayout || {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage limits
  }
}

export function getActiveSlotId(): number {
  try {
    const raw = localStorage.getItem(ACTIVE_SLOT_KEY);
    const num = raw ? parseInt(raw, 10) : 1;
    return num >= 1 && num <= 3 ? num : 1;
  } catch {
    return 1;
  }
}

export function setActiveSlotId(slotId: number): void {
  try {
    localStorage.setItem(ACTIVE_SLOT_KEY, String(slotId));
  } catch {
    // ignore
  }
}

export function loadSaveSlot(slotId: number): PlayerProgress {
  try {
    const raw = localStorage.getItem(`${SLOT_PREFIX}${slotId}`);
    if (!raw) return createInitialProgress(slotId);
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const base = createInitialProgress(slotId);
    return {
      ...base,
      ...parsed,
      character: { ...base.character, ...(parsed.character || {}) },
      inventory: {
        ...base.inventory,
        ...(parsed.inventory || {}),
        weaponStates: {
          ...base.inventory.weaponStates,
          ...((parsed.inventory && parsed.inventory.weaponStates) || {}),
        },
      },
    };
  } catch {
    return createInitialProgress(slotId);
  }
}

export function saveProgressSlot(progress: PlayerProgress): PlayerProgress {
  const updated: PlayerProgress = {
    ...progress,
    lastSavedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(`${SLOT_PREFIX}${updated.slotId}`, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function listAllSaveSlots(): Array<{ slotId: number; exists: boolean; data: PlayerProgress }> {
  return [1, 2, 3].map((slotId) => {
    const raw = localStorage.getItem(`${SLOT_PREFIX}${slotId}`);
    return {
      slotId,
      exists: Boolean(raw),
      data: loadSaveSlot(slotId),
    };
  });
}

export function exportCloudBackupString(progress: PlayerProgress): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(progress))));
}

export function importCloudBackupString(code: string, targetSlotId: number): PlayerProgress | null {
  try {
    const decoded = decodeURIComponent(escape(atob(code.trim())));
    const parsed = JSON.parse(decoded) as PlayerProgress;
    if (!parsed || typeof parsed.credits !== 'number' || !parsed.inventory) return null;
    const merged: PlayerProgress = {
      ...createInitialProgress(targetSlotId),
      ...parsed,
      slotId: targetSlotId,
      lastSavedAt: new Date().toISOString(),
    };
    saveProgressSlot(merged);
    return merged;
  } catch {
    return null;
  }
}
