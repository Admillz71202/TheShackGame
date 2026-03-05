import { GameState, StationState } from './GameState';
import { EventBus, EVENTS } from '@utils/EventBus';

export class CraftingSystem {
  private scene: Phaser.Scene;
  private stationSpeedMultipliers: Map<string, number> = new Map();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    // Check for upgrades
    if (GameState.hasUpgrade('better_stove')) {
      this.stationSpeedMultipliers.set('stove', 0.7);
    }
  }

  update(deltaMs: number): void {
    const deltaSeconds = deltaMs / 1000;

    for (const station of GameState.stations) {
      if (!station.activeRecipeId) {
        // Try to pick up next from queue
        if (station.craftQueue.length > 0) {
          this.startCraft(station.id, station.craftQueue[0]);
        }
        continue;
      }

      const recipe = GameState.recipes.get(station.activeRecipeId);
      if (!recipe) { station.activeRecipeId = null; continue; }

      const speedMult = this.stationSpeedMultipliers.get(station.type) ?? 1.0;
      const adjustedTime = recipe.craftTimeSeconds * speedMult;
      const increment = deltaSeconds / adjustedTime;
      station.craftProgress = Math.min(1.0, station.craftProgress + increment);

      if (station.craftProgress >= 1.0) {
        this.completeCraft(station);
      }
    }
  }

  canCraft(stationId: string, recipeId: string): { canCraft: boolean; reason?: string } {
    const recipe = GameState.recipes.get(recipeId);
    if (!recipe) return { canCraft: false, reason: 'Unknown recipe' };
    if (recipe.stationId !== stationId) return { canCraft: false, reason: 'Wrong station' };
    if (!GameState.unlockedRecipes.has(recipeId)) return { canCraft: false, reason: 'Recipe not unlocked' };
    if (recipe.unlockLevel > GameState.level) return { canCraft: false, reason: `Requires level ${recipe.unlockLevel}` };

    for (const ing of recipe.ingredients) {
      const have = GameState.countAll(ing.itemId);
      if (have < ing.amount) {
        const item = GameState.items.get(ing.itemId);
        return { canCraft: false, reason: `Need ${ing.amount}x ${item?.name ?? ing.itemId}` };
      }
    }

    return { canCraft: true };
  }

  startCraft(stationId: string, recipeId: string): boolean {
    const station = GameState.stations.find(s => s.id === stationId);
    if (!station) return false;
    if (station.activeRecipeId) return false; // Already crafting

    const { canCraft, reason } = this.canCraft(stationId, recipeId);
    if (!canCraft) return false;

    const recipe = GameState.recipes.get(recipeId)!;

    // Consume ingredients
    for (const ing of recipe.ingredients) {
      // Try inventory first, then storage
      let needed = ing.amount;
      const fromInv = Math.min(needed, GameState.countInventory(ing.itemId));
      if (fromInv > 0) {
        GameState.removeFromInventory(ing.itemId, fromInv);
        needed -= fromInv;
      }
      if (needed > 0) {
        GameState.removeFromStorage(ing.itemId, needed);
      }
    }

    station.activeRecipeId = recipeId;
    station.craftStartedAt = Date.now();
    station.craftProgress = 0;

    // Remove from queue
    const idx = station.craftQueue.indexOf(recipeId);
    if (idx >= 0) station.craftQueue.splice(idx, 1);

    EventBus.emit(EVENTS.CRAFT_STARTED, { stationId, recipeId });
    EventBus.emit(EVENTS.INVENTORY_CHANGED);
    return true;
  }

  queueCraft(stationId: string, recipeId: string): boolean {
    const station = GameState.stations.find(s => s.id === stationId);
    if (!station) return false;

    const { canCraft } = this.canCraft(stationId, recipeId);
    if (!canCraft) return false;

    if (!station.activeRecipeId) {
      return this.startCraft(stationId, recipeId);
    }

    station.craftQueue.push(recipeId);
    return true;
  }

  private completeCraft(station: StationState): void {
    const recipe = GameState.recipes.get(station.activeRecipeId!);
    if (!recipe) { station.activeRecipeId = null; return; }

    // Add outputs to inventory/storage
    for (const output of recipe.outputs) {
      const added = GameState.addToInventory(output.itemId, output.amount);
      if (!added) GameState.addToStorage(output.itemId, output.amount);
    }

    // XP
    const leveled = GameState.addXP(recipe.xpReward);
    EventBus.emit(EVENTS.XP_GAINED, { amount: recipe.xpReward });
    if (leveled) EventBus.emit(EVENTS.LEVEL_UP, { level: GameState.level });

    EventBus.emit(EVENTS.CRAFT_COMPLETED, {
      stationId: station.id,
      recipeId: station.activeRecipeId,
      outputs: recipe.outputs,
    });
    EventBus.emit(EVENTS.INVENTORY_CHANGED);

    const recipeName = recipe.name;
    EventBus.emit(EVENTS.NOTIFICATION, {
      title: 'Crafted!',
      message: `${recipeName} ready!`,
      icon: '✨',
      duration: 2000,
    });

    station.activeRecipeId = null;
    station.craftProgress = 0;
  }

  getRecipesForStation(stationId: string): string[] {
    return Array.from(GameState.recipes.values())
      .filter(r => r.stationId === stationId && GameState.unlockedRecipes.has(r.id))
      .map(r => r.id);
  }

  applySpeedUpgrade(stationId: string, multiplier: number): void {
    this.stationSpeedMultipliers.set(stationId, multiplier);
  }
}
