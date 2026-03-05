import { GameState } from '@systems/GameState';
import { CraftingSystem } from '@systems/CraftingSystem';
import { EventBus, EVENTS } from '@utils/EventBus';

export class CraftingPanel {
  private scene: Phaser.Scene;
  private craftingSystem: CraftingSystem;
  private container: Phaser.GameObjects.Container | null = null;
  private width: number;
  private height: number;
  isOpen: boolean = false;
  private currentStationId: string = '';

  constructor(scene: Phaser.Scene, w: number, h: number, craftingSystem: CraftingSystem) {
    this.scene = scene;
    this.width = w;
    this.height = h;
    this.craftingSystem = craftingSystem;

    EventBus.on(EVENTS.CRAFT_COMPLETED, () => { if (this.isOpen) this.refresh(); });
    EventBus.on(EVENTS.INVENTORY_CHANGED, () => { if (this.isOpen) this.refresh(); });
  }

  open(stationId: string): void {
    if (this.container) this.close();
    this.isOpen = true;
    this.currentStationId = stationId;
    this.buildPanel(stationId);
  }

  close(): void {
    if (this.container) {
      this.scene.tweens.add({
        targets: this.container,
        scaleY: 0, alpha: 0, duration: 150,
        onComplete: () => { this.container?.destroy(); this.container = null; },
      });
    }
    this.isOpen = false;
  }

  refresh(): void {
    if (!this.isOpen) return;
    this.close();
    this.scene.time.delayedCall(10, () => this.open(this.currentStationId));
  }

  private buildPanel(stationId: string): void {
    const station = GameState.stations.find(s => s.id === stationId);
    if (!station) return;

    const PW = 360, PH = 480;
    const panelX = this.width / 2 - PW / 2;
    const panelY = this.height / 2 - PH / 2;

    const container = this.scene.add.container(panelX, panelY).setDepth(100);
    this.container = container;

    // Overlay
    const overlay = this.scene.add.graphics();
    overlay.fillStyle(0x000000, 0.5);
    overlay.fillRect(-panelX, -panelY, this.width, this.height);
    overlay.setInteractive();
    overlay.on('pointerdown', () => this.close());
    container.add(overlay);

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x1c1c2e, 0.98);
    bg.fillRoundedRect(0, 0, PW, PH, 16);
    bg.lineStyle(1, 0x444466);
    bg.strokeRoundedRect(0, 0, PW, PH, 16);
    container.add(bg);

    const stationDef = { stove: { icon: '🍳', name: 'Stove' }, workbench: { icon: '🔨', name: 'Workbench' } };
    const def = stationDef[stationId as keyof typeof stationDef] ?? { icon: '⚙️', name: stationId };

    const title = this.scene.add.text(PW / 2, 22, `${def.icon} ${def.name}`, {
      fontSize: '18px', fontFamily: 'Georgia, serif', color: '#e0e0ff',
    }).setOrigin(0.5);
    container.add(title);

    const closeBtn = this.scene.add.text(PW - 14, 12, '✕', {
      fontSize: '18px', color: '#666688',
    }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
    closeBtn.on('pointerdown', () => this.close());
    container.add(closeBtn);

    // Active crafting bar
    if (station.activeRecipeId) {
      const recipe = GameState.recipes.get(station.activeRecipeId)!;
      const pb = this.scene.add.graphics();
      pb.fillStyle(0x1a1a3a);
      pb.fillRoundedRect(16, 44, PW - 32, 18, 6);
      pb.fillStyle(0x7c6aff);
      pb.fillRoundedRect(16, 44, (PW - 32) * station.craftProgress, 18, 6);
      const craftLabel = this.scene.add.text(PW / 2, 53, `⚙️ Crafting: ${recipe.name}...`, {
        fontSize: '10px', fontFamily: '"Courier New", monospace', color: '#b06aff',
      }).setOrigin(0.5);
      container.add([pb, craftLabel]);
    }

    // Recipe list
    const recipes = this.craftingSystem.getRecipesForStation(stationId);
    const scrollY = 72;

    const recipeLabel = this.scene.add.text(16, scrollY - 14, 'AVAILABLE RECIPES:', {
      fontSize: '10px', fontFamily: '"Courier New", monospace', color: '#6666aa', letterSpacing: 2,
    });
    container.add(recipeLabel);

    recipes.forEach((recipeId, i) => {
      const recipe = GameState.recipes.get(recipeId)!;
      const ry = scrollY + i * 76;
      if (ry + 76 > PH - 20) return; // Overflow guard

      const { canCraft, reason } = this.craftingSystem.canCraft(stationId, recipeId);

      const rowBg = this.scene.add.graphics();
      rowBg.fillStyle(canCraft ? 0x1e2e1e : 0x1a1a2a, 0.9);
      rowBg.fillRoundedRect(12, ry, PW - 24, 70, 8);
      rowBg.lineStyle(1, canCraft ? 0x3a5a3a : 0x333333);
      rowBg.strokeRoundedRect(12, ry, PW - 24, 70, 8);

      const recipeName = this.scene.add.text(24, ry + 10, recipe.name, {
        fontSize: '14px', color: canCraft ? '#c8eec8' : '#888888',
      });
      const recipeDesc = this.scene.add.text(24, ry + 30, recipe.description, {
        fontSize: '9px', color: '#666688', wordWrap: { width: PW - 120 },
      });

      // Ingredients
      const ingStr = recipe.ingredients.map(ing => {
        const have = GameState.countAll(ing.itemId);
        const item = GameState.items.get(ing.itemId);
        const ok = have >= ing.amount;
        return `${ok ? '✓' : '✗'} ${item?.name} (${have}/${ing.amount})`;
      }).join('  ');

      const ingText = this.scene.add.text(24, ry + 50, ingStr, {
        fontSize: '9px', color: canCraft ? '#6a9c6a' : '#885555',
      });

      // XP reward
      const xpText = this.scene.add.text(PW - 80, ry + 10, `+${recipe.xpReward} XP`, {
        fontSize: '10px', color: '#b06aff',
      });

      // Craft time
      const timeText = this.scene.add.text(PW - 80, ry + 26, `${recipe.craftTimeSeconds}s`, {
        fontSize: '10px', color: '#8888aa',
      });

      // Craft button
      const craftBtnBg = this.scene.add.graphics();
      const bx = PW - 88, by = ry + 40, bw = 76, bh = 24;
      craftBtnBg.fillStyle(canCraft ? 0x2a5a2a : 0x1a1a1a);
      craftBtnBg.fillRoundedRect(bx, by, bw, bh, 6);
      craftBtnBg.lineStyle(1, canCraft ? 0x4a8a4a : 0x333333);
      craftBtnBg.strokeRoundedRect(bx, by, bw, bh, 6);

      const craftBtn = this.scene.add.text(bx + bw / 2, by + bh / 2,
        station.activeRecipeId ? 'QUEUED' : (canCraft ? 'CRAFT' : reason ?? 'N/A'),
        {
          fontSize: '9px', fontFamily: '"Courier New", monospace',
          color: canCraft ? '#00cc66' : '#666666', letterSpacing: 1,
        }
      ).setOrigin(0.5);

      container.add([rowBg, recipeName, recipeDesc, ingText, xpText, timeText, craftBtnBg, craftBtn]);

      if (canCraft && !station.activeRecipeId) {
        craftBtnBg.setInteractive(new Phaser.Geom.Rectangle(bx, by, bw, bh), Phaser.Geom.Rectangle.Contains);
        craftBtnBg.on('pointerover', () => {
          craftBtnBg.clear();
          craftBtnBg.fillStyle(0x3a7a3a);
          craftBtnBg.fillRoundedRect(bx, by, bw, bh, 6);
          craftBtnBg.lineStyle(1, 0x5aaa5a);
          craftBtnBg.strokeRoundedRect(bx, by, bw, bh, 6);
        });
        craftBtnBg.on('pointerdown', () => {
          this.craftingSystem.startCraft(stationId, recipeId);
          this.close();
        });
      }
    });

    if (recipes.length === 0) {
      container.add(this.scene.add.text(PW / 2, 120, 'No recipes available yet.\nLevel up to unlock more!', {
        fontSize: '13px', color: '#555577', align: 'center',
      }).setOrigin(0.5));
    }

    // Animate
    container.setAlpha(0);
    container.y = panelY + 10;
    this.scene.tweens.add({
      targets: container,
      y: panelY, alpha: 1, duration: 200, ease: 'Power2',
    });
  }
}
