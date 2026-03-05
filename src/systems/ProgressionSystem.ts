import { GameState } from './GameState';
import { EventBus, EVENTS } from '@utils/EventBus';
import { uid } from '@utils/helpers';

export class ProgressionSystem {
  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.setupListeners();
  }

  private setupListeners(): void {
    EventBus.on(EVENTS.LEVEL_UP, (data: unknown) => {
      const { level } = data as { level: number };
      this.onLevelUp(level);
    });
  }

  private onLevelUp(level: number): void {
    EventBus.emit(EVENTS.NOTIFICATION, {
      title: `Level Up! → ${level}`,
      message: this.getLevelUpMessage(level),
      icon: '⭐',
      duration: 5000,
      type: 'levelup',
    });

    // Auto-unlock recipes
    for (const [id, recipe] of GameState.recipes) {
      if (recipe.unlockLevel <= level && !GameState.unlockedRecipes.has(id)) {
        GameState.unlockedRecipes.add(id);
        EventBus.emit(EVENTS.UNLOCK_ACHIEVED, { type: 'recipe', id, name: recipe.name });
        EventBus.emit(EVENTS.NOTIFICATION, {
          title: 'Recipe Unlocked!',
          message: recipe.name,
          icon: '📖',
          duration: 3000,
        });
      }
    }
  }

  private getLevelUpMessage(level: number): string {
    const messages: Record<number, string> = {
      2: 'New crops and upgrades available!',
      3: 'Corn unlocked! Better stove available!',
      4: 'Big spenders visit! More upgrades!',
      5: 'Strawberries unlocked! Hire staff!',
      6: 'Your reputation grows...',
      7: 'Premium customers notice your store!',
      8: 'The Shack is becoming famous!',
      9: 'Wholesale contracts available soon!',
      10: 'You are a master shopkeeper!',
    };
    return messages[level] ?? `Keep it up! The Shack grows stronger.`;
  }

  /** Purchase an upgrade. Returns true on success. */
  purchaseUpgrade(upgradeId: string): boolean {
    if (!GameState.canPurchaseUpgrade(upgradeId)) return false;

    const upg = GameState.upgrades.get(upgradeId)!;
    GameState.money -= upg.cost;
    GameState.purchasedUpgrades.add(upgradeId);

    const leveled = GameState.addXP(upg.xpReward);
    if (leveled) EventBus.emit(EVENTS.LEVEL_UP, { level: GameState.level });

    EventBus.emit(EVENTS.UPGRADE_PURCHASED, { upgradeId, upgrade: upg });
    EventBus.emit(EVENTS.MONEY_CHANGED, { amount: -upg.cost, reason: 'upgrade' });
    EventBus.emit(EVENTS.NOTIFICATION, {
      title: 'Upgrade Purchased!',
      message: upg.name,
      icon: '🔧',
      duration: 3000,
    });

    this.applyUpgradeEffect(upg.id, upg.effect);
    return true;
  }

  private applyUpgradeEffect(upgradeId: string, effect: Record<string, unknown>): void {
    switch (effect.type) {
      case 'add_plots': {
        const count = effect.amount as number;
        let unlocked = 0;
        for (const plot of GameState.cropPlots) {
          if (plot.locked && unlocked < count) {
            plot.locked = false;
            unlocked++;
          }
        }
        // Add extra plots if needed
        while (unlocked < count) {
          GameState.cropPlots.push({
            id: uid(),
            plotIndex: GameState.cropPlots.length,
            cropId: null,
            plantedAt: 0,
            growthProgress: 0,
            stage: 'empty',
            reharvestsLeft: 0,
            locked: false,
          });
          unlocked++;
        }
        EventBus.emit('backyard:plots_updated');
        break;
      }

      case 'add_shelf': {
        const shelfId = effect.shelfId as string;
        if (!GameState.shelves.find(s => s.id === shelfId)) {
          GameState.shelves.push({
            id: shelfId,
            shelfIndex: GameState.shelves.length,
            locked: false,
            position: { x: 0, y: 0 },
            slots: Array.from({ length: 4 }, () => ({
              itemId: null,
              amount: 0,
              price: 0,
              maxCapacity: 10,
            })),
          });
        } else {
          const shelf = GameState.shelves.find(s => s.id === shelfId);
          if (shelf) shelf.locked = false;
        }
        EventBus.emit('store:shelves_updated');
        break;
      }

      case 'customer_spawn_rate':
        GameState.signCount++;
        break;

      case 'unlock_staff_slot':
        // Handled by HR portal
        break;
    }
  }

  /** Hire a staff member. */
  hireStaff(roleId: string, name: string): boolean {
    const role = GameState.staffRoles.get(roleId);
    if (!role) return false;

    // Check if slot is unlocked
    const upgradeNeeded: Record<string, string> = {
      farmer: 'hire_farmer',
      stocker: 'hire_stocker',
      cashier: 'hire_cashier',
    };

    const required = upgradeNeeded[roleId];
    if (required && !GameState.hasUpgrade(required)) return false;

    if (GameState.money < role.dailyWage * 3) return false; // Must afford 3 days upfront

    const staff = {
      id: uid(),
      role: roleId,
      name,
      wage: role.dailyWage,
      skill: 1,
      hired: true,
      happiness: 80,
    };

    GameState.hiredStaff.push(staff);
    return true;
  }

  /** Fire a staff member. */
  fireStaff(staffId: string): void {
    GameState.hiredStaff = GameState.hiredStaff.filter(s => s.id !== staffId);
  }

  getUnlockedUpgrades(): string[] {
    return Array.from(GameState.upgrades.keys()).filter(id => {
      const upg = GameState.upgrades.get(id)!;
      return upg.unlockLevel <= GameState.level && !GameState.hasUpgrade(id);
    });
  }

  getPurchasedUpgrades(): string[] {
    return Array.from(GameState.purchasedUpgrades);
  }
}
