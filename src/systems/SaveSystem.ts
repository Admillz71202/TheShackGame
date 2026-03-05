import { GameState, GameSave } from './GameState';
import { EventBus, EVENTS } from '@utils/EventBus';

declare global {
  interface Window {
    electronAPI?: {
      saveGame: (slot: number, data: GameSave) => Promise<{ success: boolean; error?: string }>;
      loadGame: (slot: number) => Promise<{ success: boolean; data?: GameSave; error?: string }>;
      listSaves: () => Promise<{ success: boolean; saves: Array<{ slot: number; empty?: boolean } & Record<string, unknown>> }>;
      deleteSave: (slot: number) => Promise<{ success: boolean }>;
      saveSettings: (settings: unknown) => Promise<{ success: boolean }>;
      loadSettings: () => Promise<{ success: boolean; settings: unknown }>;
      windowMinimize: () => void;
      windowMaximize: () => void;
      windowClose: () => void;
      getAppVersion: () => Promise<string>;
    };
  }
}

class SaveSystemClass {
  private autoSaveInterval: number = 120; // seconds
  private timeSinceLastSave: number = 0;
  private currentSlot: number = 1;

  async save(slot: number = this.currentSlot): Promise<boolean> {
    const saveData = GameState.toSave();
    this.currentSlot = slot;

    if (window.electronAPI) {
      const result = await window.electronAPI.saveGame(slot, saveData);
      if (result.success) {
        EventBus.emit(EVENTS.GAME_SAVED, slot);
        EventBus.emit(EVENTS.NOTIFICATION, {
          title: 'Game Saved',
          message: `Saved to slot ${slot}`,
          icon: '💾',
          duration: 2000,
        });
        return true;
      }
      console.error('Save failed:', result.error);
      return false;
    }

    // Fallback to localStorage
    try {
      localStorage.setItem(`shack_save_${slot}`, JSON.stringify(saveData));
      EventBus.emit(EVENTS.GAME_SAVED, slot);
      return true;
    } catch (e) {
      console.error('LocalStorage save failed:', e);
      return false;
    }
  }

  async load(slot: number = this.currentSlot): Promise<boolean> {
    this.currentSlot = slot;

    if (window.electronAPI) {
      const result = await window.electronAPI.loadGame(slot);
      if (result.success && result.data) {
        GameState.fromSave(result.data);
        EventBus.emit(EVENTS.GAME_LOADED, slot);
        return true;
      }
      return false;
    }

    // Fallback to localStorage
    try {
      const raw = localStorage.getItem(`shack_save_${slot}`);
      if (!raw) return false;
      const data: GameSave = JSON.parse(raw);
      GameState.fromSave(data);
      EventBus.emit(EVENTS.GAME_LOADED, slot);
      return true;
    } catch (e) {
      console.error('Load failed:', e);
      return false;
    }
  }

  async listSaves(): Promise<Array<{ slot: number; empty?: boolean } & Record<string, unknown>>> {
    if (window.electronAPI) {
      const result = await window.electronAPI.listSaves();
      return result.success ? result.saves : [];
    }

    const saves = [];
    for (let i = 1; i <= 3; i++) {
      const raw = localStorage.getItem(`shack_save_${i}`);
      if (raw) {
        const data: GameSave = JSON.parse(raw);
        saves.push({ slot: i, ...data.meta });
      } else {
        saves.push({ slot: i, empty: true });
      }
    }
    return saves;
  }

  async deleteSave(slot: number): Promise<boolean> {
    if (window.electronAPI) {
      const result = await window.electronAPI.deleteSave(slot);
      return result.success;
    }
    localStorage.removeItem(`shack_save_${slot}`);
    return true;
  }

  update(deltaSeconds: number): void {
    GameState.playTime += deltaSeconds;
    this.timeSinceLastSave += deltaSeconds;
    if (this.timeSinceLastSave >= this.autoSaveInterval) {
      this.timeSinceLastSave = 0;
      this.save().catch(e => console.error('Auto-save failed:', e));
    }
  }

  getCurrentSlot(): number { return this.currentSlot; }
  setCurrentSlot(slot: number): void { this.currentSlot = slot; }
}

export const SaveSystem = new SaveSystemClass();
