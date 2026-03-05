import { GameState, CropPlotState } from './GameState';
import { EventBus, EVENTS } from '@utils/EventBus';
import { randInt } from '@utils/helpers';

export class CropSystem {
  private scene: Phaser.Scene;
  private realSecondsPerGameDay: number = 600;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  setDaySpeed(realSecondsPerDay: number): void {
    this.realSecondsPerGameDay = realSecondsPerDay;
  }

  update(deltaMs: number): void {
    const deltaSeconds = deltaMs / 1000;
    const gameSecondsElapsed = (deltaSeconds / this.realSecondsPerGameDay) * 86400;

    for (const plot of GameState.cropPlots) {
      if (plot.locked || !plot.cropId) continue;

      const cropDef = GameState.crops.get(plot.cropId);
      if (!cropDef) continue;

      if (plot.stage === 'mature') continue;

      const prevProgress = plot.growthProgress;
      const increment = gameSecondsElapsed / cropDef.growthTimeSeconds;
      plot.growthProgress = Math.min(1.0, plot.growthProgress + increment);

      // Update stage
      const stages = cropDef.stages;
      const thresholds = cropDef.stageThresholds;
      let newStage = stages[0];
      for (let i = thresholds.length - 1; i >= 0; i--) {
        if (plot.growthProgress >= thresholds[i]) {
          newStage = stages[i];
          break;
        }
      }

      if (newStage !== plot.stage) {
        plot.stage = newStage;
        EventBus.emit(EVENTS.CROP_GREW, { plotId: plot.id, stage: newStage, cropId: plot.cropId });

        if (newStage === 'mature') {
          EventBus.emit(EVENTS.CROP_READY, { plotId: plot.id, cropId: plot.cropId });
          EventBus.emit(EVENTS.NOTIFICATION, {
            title: 'Crop Ready!',
            message: `${cropDef.name} is ready to harvest!`,
            icon: '🌿',
            duration: 2500,
          });
        }
      }
    }
  }

  plant(plotIndex: number, seedItemId: string): boolean {
    const plot = GameState.cropPlots.find(p => p.plotIndex === plotIndex);
    if (!plot || plot.locked || plot.cropId) return false;

    // Find crop def by seed item
    const cropDef = Array.from(GameState.crops.values()).find(c => c.seedItemId === seedItemId);
    if (!cropDef) return false;

    if (cropDef.unlockLevel > GameState.level) return false;

    // Check inventory for seed
    if (GameState.countInventory(seedItemId) < 1) return false;

    GameState.removeFromInventory(seedItemId, 1);

    plot.cropId = cropDef.id;
    plot.plantedAt = Date.now();
    plot.growthProgress = 0;
    plot.stage = cropDef.stages[0];
    plot.reharvestsLeft = cropDef.canReharvestTimes;

    EventBus.emit(EVENTS.CROP_PLANTED, { plotId: plot.id, cropId: cropDef.id });
    EventBus.emit(EVENTS.INVENTORY_CHANGED);
    return true;
  }

  harvest(plotIndex: number): { itemId: string; amount: number } | null {
    const plot = GameState.cropPlots.find(p => p.plotIndex === plotIndex);
    if (!plot || plot.locked || !plot.cropId || plot.stage !== 'mature') return null;

    const cropDef = GameState.crops.get(plot.cropId);
    if (!cropDef) return null;

    const amount = randInt(cropDef.harvestAmountMin, cropDef.harvestAmountMax);

    // Determine quality based on timing (harvesting immediately = better quality)
    const quality = this.determineQuality(plot);

    // Add to inventory (prefer) or storage
    const addedToInv = GameState.addToInventory(cropDef.harvestItemId, amount, quality);
    if (!addedToInv) {
      GameState.addToStorage(cropDef.harvestItemId, amount, quality);
    }

    // XP reward
    const leveled = GameState.addXP(cropDef.xpPerHarvest);
    EventBus.emit(EVENTS.XP_GAINED, { amount: cropDef.xpPerHarvest });
    if (leveled) {
      EventBus.emit(EVENTS.LEVEL_UP, { level: GameState.level });
    }

    EventBus.emit(EVENTS.CROP_HARVESTED, {
      plotId: plot.id,
      cropId: plot.cropId,
      amount,
      quality,
    });
    EventBus.emit(EVENTS.INVENTORY_CHANGED);

    // Re-harvest or clear
    if (plot.reharvestsLeft > 0) {
      plot.reharvestsLeft--;
      plot.growthProgress = 0;
      plot.stage = cropDef.stages[0];
    } else {
      plot.cropId = null;
      plot.growthProgress = 0;
      plot.stage = 'empty';
      plot.reharvestsLeft = 0;
    }

    return { itemId: cropDef.harvestItemId, amount };
  }

  private determineQuality(plot: CropPlotState): 'normal' | 'good' | 'great' | 'premium' {
    const roll = Math.random();
    const bonus = Math.min(GameState.level * 0.02, 0.2); // Level bonus
    if (roll < 0.05 + bonus) return 'premium';
    if (roll < 0.2 + bonus) return 'great';
    if (roll < 0.45 + bonus) return 'good';
    return 'normal';
  }

  canPlant(plotIndex: number): boolean {
    const plot = GameState.cropPlots.find(p => p.plotIndex === plotIndex);
    return !!(plot && !plot.locked && !plot.cropId);
  }

  canHarvest(plotIndex: number): boolean {
    const plot = GameState.cropPlots.find(p => p.plotIndex === plotIndex);
    return !!(plot && !plot.locked && plot.cropId && plot.stage === 'mature');
  }

  unlockPlot(plotIndex: number): void {
    const plot = GameState.cropPlots.find(p => p.plotIndex === plotIndex);
    if (plot) plot.locked = false;
  }
}
