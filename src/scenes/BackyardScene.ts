import { GameState } from '@systems/GameState';
import { TimeSystem } from '@systems/TimeSystem';
import { CropSystem } from '@systems/CropSystem';
import { CraftingSystem } from '@systems/CraftingSystem';
import { SaveSystem } from '@systems/SaveSystem';
import { EventBus, EVENTS } from '@utils/EventBus';
import { hexToNum } from '@utils/helpers';
import { InventoryPanel } from '@ui/InventoryPanel';
import { CraftingPanel } from '@ui/CraftingPanel';

const TILE = 64;
const COLS = 20;
const ROWS = 11;

interface PlotSprite {
  plotIndex: number;
  bg: Phaser.GameObjects.Graphics;
  cropGraphic: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text;
  progressBar: Phaser.GameObjects.Graphics;
  hitArea: Phaser.GameObjects.Rectangle;
}

interface StationSprite {
  id: string;
  bg: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Text;
  label: Phaser.GameObjects.Text;
  progressBar: Phaser.GameObjects.Graphics;
  progressBg: Phaser.GameObjects.Graphics;
  hitArea: Phaser.GameObjects.Rectangle;
}

export class BackyardScene extends Phaser.Scene {
  private timeSystem!: TimeSystem;
  private cropSystem!: CropSystem;
  private craftingSystem!: CraftingSystem;

  private plotSprites: PlotSprite[] = [];
  private stationSprites: StationSprite[] = [];
  private skyBg!: Phaser.GameObjects.Graphics;
  private groundTiles!: Phaser.GameObjects.Graphics;
  private fenceGraphic!: Phaser.GameObjects.Graphics;
  private storeDoor!: Phaser.GameObjects.Container;
  private computerDesk!: Phaser.GameObjects.Container;
  private storageCrate!: Phaser.GameObjects.Container;

  private selectedSeedId: string | null = null;
  private inventoryPanel!: InventoryPanel;
  private craftingPanel!: CraftingPanel;
  private selectedSeedLabel!: Phaser.GameObjects.Text;

  private worldContainer!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'Backyard' }); }

  create(): void {
    const { width, height } = this.scale;

    // Systems
    this.timeSystem = new TimeSystem(this);
    this.cropSystem = new CropSystem(this);
    this.craftingSystem = new CraftingSystem(this);

    this.cropSystem.setDaySpeed(600);
    (this.timeSystem as any).realSecondsPerGameDay = 600;

    // World container (everything scrollable)
    this.worldContainer = this.add.container(0, 30);

    this.createSky(width, height);
    this.createGround(width, height);
    this.createFences(width, height);
    this.createCropArea();
    this.createStations();
    this.createStoreDoor(width, height);
    this.createComputerDesk(width, height);
    this.createStorageCrate(width, height);
    this.createUI(width, height);

    // Event listeners
    EventBus.on(EVENTS.INVENTORY_CHANGED, () => this.inventoryPanel?.refresh());
    EventBus.on(EVENTS.CROP_GREW, (data: unknown) => {
      const { plotId } = data as { plotId: string };
      this.refreshPlotSprite(plotId);
    });
    EventBus.on(EVENTS.CROP_HARVESTED, (data: unknown) => {
      const { plotId } = data as { plotId: string };
      this.refreshPlotSprite(plotId);
      this.showFloatingText('+harvest!', 0x00ff88, this.getPlotPos(plotId));
    });
    EventBus.on(EVENTS.XP_GAINED, (data: unknown) => {
      const { amount } = data as { amount: number };
      const scene = this.scene.get('UI') as any;
      scene?.showXPGain?.(amount);
    });
    EventBus.on(EVENTS.LEVEL_UP, (data: unknown) => {
      const { level } = data as { level: number };
      this.showLevelUpEffect(level);
    });
    EventBus.on('backyard:plots_updated', () => this.rebuildPlots());

    // Camera
    this.cameras.main.setBounds(0, 0, COLS * TILE, ROWS * TILE + 60);
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown && p.button === 2) {
        this.cameras.main.scrollX -= p.velocity.x * 0.5;
        this.cameras.main.scrollY -= p.velocity.y * 0.5;
      }
    });

    // Day start notification
    EventBus.emit(EVENTS.NOTIFICATION, {
      title: `Day ${GameState.day}`,
      message: 'Good morning! Time to work.',
      icon: '🌅',
      duration: 3000,
    });
  }

  update(time: number, delta: number): void {
    this.timeSystem.update(delta);
    this.cropSystem.update(delta);
    this.craftingSystem.update(delta);
    SaveSystem.update(delta / 1000);

    this.updateSky();
    this.updatePlotProgress();
    this.updateStationProgress();
  }

  // ---- SKY ----

  private createSky(w: number, h: number): void {
    this.skyBg = this.add.graphics();
    this.skyBg.fillStyle(0x0d1b2a);
    this.skyBg.fillRect(0, 0, w, h);
  }

  private updateSky(): void {
    const color = this.timeSystem.getSkyColor();
    this.skyBg.clear();
    this.skyBg.fillStyle(color);
    this.skyBg.fillRect(0, 0, this.scale.width, this.scale.height);

    // Sun or moon
    const t = GameState.timeOfDay;
    if (t > 0.28 && t < 0.85) {
      const sunProgress = (t - 0.28) / (0.85 - 0.28);
      const sunX = sunProgress * this.scale.width;
      const sunY = 60 + Math.sin(sunProgress * Math.PI) * -80;
      this.skyBg.fillStyle(0xfff176, 0.9);
      this.skyBg.fillCircle(sunX, sunY, 22);
      this.skyBg.fillStyle(0xffd740, 0.15);
      this.skyBg.fillCircle(sunX, sunY, 35);
    } else {
      const moonT = t > 0.85 ? (t - 0.85) / 0.15 : (t + 0.15) / 0.28;
      const moonX = moonT * this.scale.width * 0.4 + this.scale.width * 0.1;
      const moonY = 80;
      this.skyBg.fillStyle(0xe8e0d0, 0.85);
      this.skyBg.fillCircle(moonX, moonY, 16);
      this.skyBg.fillStyle(0x0d1b2a, 0.5);
      this.skyBg.fillCircle(moonX + 8, moonY - 4, 13);
    }
  }

  // ---- GROUND ----

  private createGround(w: number, h: number): void {
    const g = this.add.graphics();
    const groundY = 160;

    // Main ground
    g.fillStyle(0x3d6b2a);
    g.fillRect(0, groundY, w * 2, h);

    // Darker grass base
    g.fillStyle(0x2a5a1a);
    for (let x = 0; x < w * 2; x += 32) {
      g.fillRect(x, groundY, 16, h * 0.15);
    }

    // Path to store door (right side)
    g.fillStyle(0x8a7060);
    g.fillRect(w - 80, groundY + 30, 80, h);
    g.fillStyle(0x9a8070);
    for (let y = groundY; y < h; y += 40) {
      g.fillRect(w - 75, y, 70, 20);
    }

    this.groundTiles = g;
  }

  // ---- FENCES ----

  private createFences(w: number, h: number): void {
    this.fenceGraphic = this.add.graphics();
    const f = this.fenceGraphic;
    const groundY = 165;

    // Horizontal top fence
    f.fillStyle(0x8B6914);
    f.fillRect(40, groundY - 8, w - 120, 12);
    for (let x = 40; x < w - 120; x += 40) {
      f.fillRect(x - 4, groundY - 20, 8, 24);
      f.fillStyle(0x6B4914);
      f.fillRect(x - 4, groundY - 20, 8, 4);
      f.fillStyle(0x8B6914);
    }

    // Left fence
    for (let y = groundY; y < h - 40; y += 40) {
      f.fillRect(36, y, 8, 30);
    }
    f.fillRect(36, groundY - 8, 8, h);

    // Back wall of store
    f.fillStyle(0x5a4a30);
    f.fillRect(w - 120, groundY - 30, 12, h);
  }

  // ---- CROP PLOTS ----

  private createCropArea(): void {
    const startX = 80;
    const startY = 200;
    const plotSize = 96;
    const gap = 12;

    // Area label
    this.add.text(startX, startY - 30, 'CROP FIELDS', {
      fontSize: '11px',
      fontFamily: '"Courier New", monospace',
      color: '#7ab870',
      letterSpacing: 3,
    });

    this.rebuildPlots();
  }

  private rebuildPlots(): void {
    this.plotSprites.forEach(p => {
      p.bg.destroy(); p.cropGraphic.destroy(); p.label.destroy();
      p.progressBar.destroy(); p.hitArea.destroy();
    });
    this.plotSprites = [];

    const startX = 80;
    const startY = 200;
    const plotSize = 96;
    const gap = 12;
    const perRow = 4;

    GameState.cropPlots.forEach((plot, index) => {
      const col = index % perRow;
      const row = Math.floor(index / perRow);
      const x = startX + col * (plotSize + gap);
      const y = startY + row * (plotSize + gap);

      this.buildPlotSprite(plot.plotIndex, x, y, plotSize);
    });
  }

  private buildPlotSprite(plotIndex: number, x: number, y: number, size: number): void {
    const plot = GameState.cropPlots.find(p => p.plotIndex === plotIndex);
    if (!plot) return;

    const bg = this.add.graphics();
    const cropG = this.add.graphics();
    const progBg = this.add.graphics();
    const progBar = this.add.graphics();

    this.drawPlotBg(bg, x, y, size, plot.locked);
    if (!plot.locked && plot.cropId) {
      this.drawCrop(cropG, x + size / 2, y + size / 2, plot);
      this.drawPlotProgress(progBg, progBar, x, y, size, plot.growthProgress, plot.stage);
    }

    const labelText = plot.locked ? '🔒' :
      !plot.cropId ? 'Empty\n(click to plant)' :
        plot.stage === 'mature' ? `✅ HARVEST` :
          `${GameState.crops.get(plot.cropId)?.name ?? ''}\n${(plot.growthProgress * 100).toFixed(0)}%`;

    const label = this.add.text(x + size / 2, y + size - 12, labelText, {
      fontSize: '10px',
      fontFamily: '"Courier New", monospace',
      color: plot.locked ? '#555' : plot.stage === 'mature' ? '#00ff88' : '#ccddcc',
      align: 'center',
    }).setOrigin(0.5, 1);

    // Hit area
    const hit = this.add.rectangle(x + size / 2, y + size / 2, size - 4, size - 4)
      .setInteractive({ useHandCursor: true });

    hit.on('pointerover', () => {
      bg.setAlpha(0.85);
      this.input.setDefaultCursor('pointer');
    });
    hit.on('pointerout', () => {
      bg.setAlpha(1);
    });
    hit.on('pointerdown', () => this.onPlotClicked(plotIndex));

    this.plotSprites.push({
      plotIndex,
      bg, cropGraphic: cropG, label, progressBar: progBar, hitArea: hit,
    });
  }

  private drawPlotBg(g: Phaser.GameObjects.Graphics, x: number, y: number, size: number, locked: boolean): void {
    g.clear();
    if (locked) {
      g.fillStyle(0x1a1a1a, 0.7);
      g.fillRoundedRect(x, y, size, size, 6);
      g.lineStyle(1, 0x333333);
      g.strokeRoundedRect(x, y, size, size, 6);
      return;
    }
    // Soil texture
    g.fillStyle(0x5a3a1a);
    g.fillRoundedRect(x, y, size, size, 6);
    g.fillStyle(0x6B4226);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        if ((i + j) % 2 === 0) {
          g.fillRect(x + 8 + i * 20, y + 8 + j * 20, 16, 16);
        }
      }
    }
    g.lineStyle(2, 0x8B6530, 0.8);
    g.strokeRoundedRect(x, y, size, size, 6);
  }

  private drawCrop(g: Phaser.GameObjects.Graphics, cx: number, cy: number, plot: typeof GameState.cropPlots[0]): void {
    g.clear();
    const stage = plot.stage;
    const cropId = plot.cropId;

    if (stage === 'seed' || stage === 'empty') {
      g.fillStyle(0x6B4226); g.fillCircle(cx, cy, 4);
      return;
    }
    if (stage === 'sprout') {
      g.fillStyle(0x4a7c2a); g.fillRect(cx - 2, cy - 12, 4, 16);
      g.fillStyle(0x5aac3a); g.fillEllipse(cx - 4, cy - 14, 14, 10);
      return;
    }
    if (stage === 'growing') {
      g.fillStyle(0x3a6c1a); g.fillRect(cx - 3, cy - 20, 6, 24);
      g.fillStyle(0x5aac3a); g.fillEllipse(cx, cy - 22, 20, 16);
      g.fillStyle(0x4a9c2a); g.fillEllipse(cx - 10, cy - 14, 12, 10); g.fillEllipse(cx + 10, cy - 14, 12, 10);
      return;
    }
    // Mature - draw based on crop type
    if (cropId === 'tomato') {
      g.fillStyle(0x2a5c0a); g.fillRect(cx - 3, cy - 24, 6, 28);
      g.fillStyle(0x4aac2a); g.fillEllipse(cx, cy - 26, 24, 18);
      g.fillStyle(0xff4444); g.fillCircle(cx - 9, cy - 6, 6); g.fillCircle(cx + 9, cy - 6, 6); g.fillCircle(cx, cy + 2, 7);
      g.fillStyle(0xff7777); g.fillCircle(cx - 8, cy - 8, 3); g.fillCircle(cx + 8, cy - 8, 3); g.fillCircle(cx, cy, 3);
    } else if (cropId === 'potato') {
      g.fillStyle(0x2a5c0a); g.fillRect(cx - 2, cy - 18, 5, 14);
      g.fillStyle(0x4aac2a); g.fillEllipse(cx, cy - 20, 20, 14);
      g.fillStyle(0xc8a060); g.fillEllipse(cx - 8, cy + 2, 12, 8); g.fillEllipse(cx + 6, cy, 10, 7);
      g.fillStyle(0xdaba80); g.fillEllipse(cx - 8, cy, 8, 5); g.fillEllipse(cx + 6, cy - 2, 6, 4);
    } else if (cropId === 'corn') {
      g.fillStyle(0x2a6c0a); g.fillRect(cx - 3, cy - 30, 6, 34);
      g.fillStyle(0x4acc2a); g.fillEllipse(cx - 10, cy - 10, 14, 24); g.fillEllipse(cx + 10, cy - 10, 14, 24);
      g.fillStyle(0xffd700); g.fillRoundedRect(cx - 4, cy - 20, 8, 20, 3);
      g.fillStyle(0xffaa00); for (let i = 0; i < 8; i++) g.fillRect(cx - 3, cy - 19 + i * 2.5, 6, 1.5);
    } else if (cropId === 'strawberry') {
      g.fillStyle(0x2a7c0a); g.fillRect(cx - 2, cy - 16, 4, 12);
      g.fillStyle(0x4aac2a); g.fillEllipse(cx - 8, cy - 18, 12, 10); g.fillEllipse(cx + 8, cy - 18, 12, 10);
      g.fillStyle(0xff2244); g.fillTriangle(cx, cy - 14, cx - 9, cy + 4, cx + 9, cy + 4);
      g.fillStyle(0xff4466); g.fillCircle(cx, cy - 4, 4);
      g.fillStyle(0xffff55); for (let i = 0; i < 5; i++) g.fillCircle(cx - 6 + i * 3, cy - 6 + Math.abs(2 - i), 1.5);
    }
  }

  private drawPlotProgress(
    bg: Phaser.GameObjects.Graphics,
    bar: Phaser.GameObjects.Graphics,
    x: number, y: number, size: number,
    progress: number, stage: string
  ): void {
    bg.clear(); bar.clear();
    if (stage === 'mature' || stage === 'empty' || !stage) return;

    const barX = x + 8, barY = y + 6, barW = size - 16, barH = 5;
    bg.fillStyle(0x1a1a1a, 0.6);
    bg.fillRoundedRect(barX, barY, barW, barH, 2);

    const colors = { seed: 0x8B4513, sprout: 0x7ac23a, growing: 0x4aac2a };
    const color = colors[stage as keyof typeof colors] ?? 0x7ac23a;
    bar.fillStyle(color);
    bar.fillRoundedRect(barX, barY, barW * progress, barH, 2);
  }

  private onPlotClicked(plotIndex: number): void {
    if (this.craftingPanel?.isOpen || this.inventoryPanel?.isOpen) return;

    // If mature — harvest
    if (this.cropSystem.canHarvest(plotIndex)) {
      const result = this.cropSystem.harvest(plotIndex);
      if (result) {
        const itemDef = GameState.items.get(result.itemId);
        this.showFloatingText(`+${result.amount} ${itemDef?.icon ?? ''} ${itemDef?.name ?? ''}`, 0x00ff88,
          this.getPlotCenter(plotIndex));
        this.refreshPlotSprite(GameState.cropPlots[plotIndex]?.id ?? '');
      }
      return;
    }

    // If empty — open planting UI
    if (this.cropSystem.canPlant(plotIndex)) {
      this.openPlantingUI(plotIndex);
      return;
    }
  }

  private openPlantingUI(plotIndex: number): void {
    // Show seed selection from inventory
    const seeds = GameState.inventory.filter(s => {
      const item = GameState.items.get(s.itemId);
      return item?.category === 'seed';
    });

    if (seeds.length === 0) {
      EventBus.emit(EVENTS.NOTIFICATION, {
        title: 'No Seeds',
        message: 'Buy seeds from the computer (ShackNet).',
        icon: '🌱',
        duration: 2500,
      });
      return;
    }

    // Quick popup
    const { width, height } = this.scale;
    const pos = this.getPlotCenter(plotIndex);
    const popup = this.add.container(pos.x, pos.y - 60);
    const bg = this.add.graphics();
    bg.fillStyle(0x1c1c2e, 0.96);
    bg.fillRoundedRect(-100, -60, 200, seeds.length * 44 + 20, 10);
    bg.lineStyle(1, 0x333366);
    bg.strokeRoundedRect(-100, -60, 200, seeds.length * 44 + 20, 10);
    popup.add(bg);

    seeds.forEach((slot, i) => {
      const item = GameState.items.get(slot.itemId)!;
      const btn = this.add.container(0, -40 + i * 44);
      const btnBg = this.add.graphics();
      btnBg.fillStyle(0x2a3a2a);
      btnBg.fillRoundedRect(-85, -16, 170, 34, 6);
      const btnTxt = this.add.text(0, 0, `${item.icon} ${item.name} (×${slot.amount})`, {
        fontSize: '12px',
        color: '#88cc88',
      }).setOrigin(0.5);
      btn.add([btnBg, btnTxt]);
      btn.setSize(170, 34);
      btn.setInteractive({ useHandCursor: true });
      btn.on('pointerdown', () => {
        popup.destroy();
        this.cropSystem.plant(plotIndex, slot.itemId);
        this.refreshPlotSprite(GameState.cropPlots[plotIndex]?.id ?? '');
      });
      btn.on('pointerover', () => { btnBg.clear(); btnBg.fillStyle(0x3a5a3a); btnBg.fillRoundedRect(-85, -16, 170, 34, 6); });
      btn.on('pointerout', () => { btnBg.clear(); btnBg.fillStyle(0x2a3a2a); btnBg.fillRoundedRect(-85, -16, 170, 34, 6); });
      popup.add(btn);
    });

    // Close on outside click
    const closer = this.add.rectangle(0, 0, this.scale.width * 2, this.scale.height * 2, 0, 0).setInteractive();
    closer.on('pointerdown', () => { popup.destroy(); closer.destroy(); });
    popup.setDepth(100);
  }

  // ---- STATIONS ----

  private createStations(): void {
    const stoveX = 560, stoveY = 220;
    const benchX = 700, benchY = 380;

    this.buildStationSprite('stove', '🍳', 'STOVE', stoveX, stoveY, 0x3a1a0a);
    this.buildStationSprite('workbench', '🔨', 'WORKBENCH', benchX, benchY, 0x2a1a0a);
  }

  private buildStationSprite(id: string, icon: string, label: string, x: number, y: number, bgColor: number): void {
    const W = 110, H = 90;

    const bg = this.add.graphics();
    bg.fillStyle(bgColor);
    bg.fillRoundedRect(x, y, W, H, 8);
    bg.lineStyle(2, 0x8B6530);
    bg.strokeRoundedRect(x, y, W, H, 8);

    // Top bar decoration
    bg.fillStyle(0x5a4a30);
    bg.fillRoundedRect(x + 4, y + 4, W - 8, 16, 4);

    const iconText = this.add.text(x + W / 2, y + 18, icon, { fontSize: '28px' }).setOrigin(0.5);
    const labelText = this.add.text(x + W / 2, y + H - 22, label, {
      fontSize: '9px',
      fontFamily: '"Courier New", monospace',
      color: '#aa8844',
      letterSpacing: 2,
    }).setOrigin(0.5);

    const progBg = this.add.graphics();
    progBg.fillStyle(0x1a1a1a, 0.6);
    progBg.fillRoundedRect(x + 8, y + H - 14, W - 16, 6, 3);

    const progressBar = this.add.graphics();

    const hit = this.add.rectangle(x + W / 2, y + H / 2, W - 4, H - 4).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => this.onStationClicked(id));
    hit.on('pointerover', () => bg.setAlpha(0.85));
    hit.on('pointerout', () => bg.setAlpha(1));

    this.stationSprites.push({ id, bg, icon: iconText, label: labelText, progressBar, progressBg: progBg, hitArea: hit });
  }

  private onStationClicked(stationId: string): void {
    this.craftingPanel.open(stationId);
  }

  // ---- STORE DOOR ----

  private createStoreDoor(w: number, h: number): void {
    const doorX = w - 100;
    const doorY = 180;

    const container = this.add.container(doorX, doorY);

    const bg = this.add.graphics();
    bg.fillStyle(0x5a4a30);
    bg.fillRect(-30, 0, 60, h);
    bg.fillStyle(0x3a2a10);
    bg.fillRect(-20, 10, 40, 70);
    bg.fillStyle(0x8B6914, 0.8);
    bg.fillCircle(12, 45, 4);

    // Open/close sign
    const storeSignBg = this.add.graphics();
    storeSignBg.fillStyle(GameState.isStoreOpen ? 0x1a4a1a : 0x4a1a1a);
    storeSignBg.fillRoundedRect(-40, -30, 80, 24, 5);
    storeSignBg.lineStyle(1, GameState.isStoreOpen ? 0x00aa44 : 0xaa2222);
    storeSignBg.strokeRoundedRect(-40, -30, 80, 24, 5);

    const storeSign = this.add.text(0, -18, GameState.isStoreOpen ? 'OPEN' : 'CLOSED', {
      fontSize: '11px',
      fontFamily: '"Courier New", monospace',
      color: GameState.isStoreOpen ? '#00ff88' : '#ff4444',
      letterSpacing: 2,
    }).setOrigin(0.5);

    const enterBtn = this.add.text(0, 85, '→ STORE', {
      fontSize: '12px',
      fontFamily: '"Courier New", monospace',
      color: '#ffd700',
      letterSpacing: 2,
      backgroundColor: '#1a1a00',
      padding: { x: 8, y: 4 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    enterBtn.on('pointerover', () => enterBtn.setStyle({ color: '#ffffff' }));
    enterBtn.on('pointerout', () => enterBtn.setStyle({ color: '#ffd700' }));
    enterBtn.on('pointerdown', () => this.goToStore());

    container.add([bg, storeSignBg, storeSign, enterBtn]);
    this.storeDoor = container;

    // Update sign when store opens/closes
    EventBus.on(EVENTS.STORE_OPENED, () => {
      storeSignBg.clear();
      storeSignBg.fillStyle(0x1a4a1a);
      storeSignBg.fillRoundedRect(-40, -30, 80, 24, 5);
      storeSignBg.lineStyle(1, 0x00aa44);
      storeSignBg.strokeRoundedRect(-40, -30, 80, 24, 5);
      storeSign.setText('OPEN').setStyle({ color: '#00ff88' });
    });

    EventBus.on(EVENTS.STORE_CLOSED, () => {
      storeSignBg.clear();
      storeSignBg.fillStyle(0x4a1a1a);
      storeSignBg.fillRoundedRect(-40, -30, 80, 24, 5);
      storeSignBg.lineStyle(1, 0xaa2222);
      storeSignBg.strokeRoundedRect(-40, -30, 80, 24, 5);
      storeSign.setText('CLOSED').setStyle({ color: '#ff4444' });
    });
  }

  // ---- COMPUTER DESK ----

  private createComputerDesk(w: number, h: number): void {
    const x = w - 200, y = 350;
    const container = this.add.container(x, y);

    const desk = this.add.graphics();
    desk.fillStyle(0x6B4226);
    desk.fillRoundedRect(-40, 0, 80, 50, 6);
    desk.fillStyle(0x8B5a2a);
    desk.fillRoundedRect(-40, 0, 80, 12, 6);

    // Monitor
    desk.fillStyle(0x222233);
    desk.fillRoundedRect(-28, -48, 56, 44, 4);
    desk.lineStyle(2, 0x444466);
    desk.strokeRoundedRect(-28, -48, 56, 44, 4);

    // Screen content
    desk.fillStyle(0x0d1b4a, 0.9);
    desk.fillRoundedRect(-24, -44, 48, 36, 3);

    // Screen glow - pulsing "on" indicator
    const screenGlow = this.add.graphics();
    screenGlow.fillStyle(0x4488ff, 0.15);
    screenGlow.fillRect(-24, -44, 48, 36);

    // Monitor stand
    desk.fillStyle(0x333344);
    desk.fillRect(-4, -4, 8, 8);

    // Keyboard
    desk.fillStyle(0x2a2a3a);
    desk.fillRoundedRect(-30, 12, 60, 18, 3);
    desk.fillStyle(0x3a3a4a);
    for (let ki = 0; ki < 8; ki++) {
      for (let kj = 0; kj < 3; kj++) {
        desk.fillRect(-26 + ki * 7, 14 + kj * 5, 5, 4);
      }
    }

    const label = this.add.text(0, 56, 'COMPUTER\n(click)', {
      fontSize: '9px',
      fontFamily: '"Courier New", monospace',
      color: '#4488ff',
      align: 'center',
      letterSpacing: 1,
    }).setOrigin(0.5, 0);

    // Screen text lines
    const screenText = this.add.text(0, -28, '> ShackOS v1.0', {
      fontSize: '6px',
      fontFamily: '"Courier New", monospace',
      color: '#00ccff',
    }).setOrigin(0.5);

    container.add([desk, screenGlow, label, screenText]);
    container.setSize(80, 120);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerdown', () => this.openComputer());
    container.on('pointerover', () => {
      screenGlow.clear();
      screenGlow.fillStyle(0x4488ff, 0.4);
      screenGlow.fillRect(-24, -44, 48, 36);
      this.tweens.add({ targets: container, scaleX: 1.04, scaleY: 1.04, duration: 100 });
    });
    container.on('pointerout', () => {
      screenGlow.clear();
      screenGlow.fillStyle(0x4488ff, 0.15);
      screenGlow.fillRect(-24, -44, 48, 36);
      this.tweens.add({ targets: container, scaleX: 1, scaleY: 1, duration: 100 });
    });

    // Pulse the screen glow
    this.tweens.add({
      targets: screenGlow,
      alpha: { from: 0.6, to: 1 },
      duration: 2000,
      yoyo: true,
      repeat: -1,
    });

    this.computerDesk = container;
  }

  // ---- STORAGE CRATE ----

  private createStorageCrate(w: number, h: number): void {
    const x = 440, y = 380;
    const container = this.add.container(x, y);

    const crate = this.add.graphics();
    crate.fillStyle(0x8B5a2a);
    crate.fillRoundedRect(-30, -25, 60, 50, 6);
    crate.lineStyle(2, 0x6B4226);
    crate.strokeRoundedRect(-30, -25, 60, 50, 6);
    // Cross hatch
    crate.lineStyle(1, 0x5a3a1a, 0.5);
    crate.lineBetween(-30, 0, 30, 0);
    crate.lineBetween(0, -25, 0, 25);

    const label = this.add.text(0, 34, '📦 STORAGE\n(click)', {
      fontSize: '9px',
      fontFamily: '"Courier New", monospace',
      color: '#aa8844',
      align: 'center',
    }).setOrigin(0.5, 0);

    container.add([crate, label]);
    container.setSize(60, 90);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerdown', () => this.inventoryPanel.toggle());
    container.on('pointerover', () => {
      this.tweens.add({ targets: container, scaleX: 1.05, scaleY: 1.05, duration: 100 });
    });
    container.on('pointerout', () => {
      this.tweens.add({ targets: container, scaleX: 1, scaleY: 1, duration: 100 });
    });

    this.storageCrate = container;
  }

  // ---- UI ----

  private createUI(w: number, h: number): void {
    this.inventoryPanel = new InventoryPanel(this, w, h);
    this.craftingPanel = new CraftingPanel(this, w, h, this.craftingSystem);

    // Selected seed label at bottom
    this.selectedSeedLabel = this.add.text(w / 2, h - 8, '', {
      fontSize: '11px',
      fontFamily: '"Courier New", monospace',
      color: '#88cc88',
    }).setOrigin(0.5, 1).setDepth(200);
  }

  // ---- HELPERS ----

  private refreshPlotSprite(plotId: string): void {
    const plot = GameState.cropPlots.find(p => p.id === plotId);
    if (!plot) return;

    const sprite = this.plotSprites.find(s => s.plotIndex === plot.plotIndex);
    if (!sprite) return;

    // Update label
    const labelText = !plot.cropId ? 'Empty\n(click to plant)' :
      plot.stage === 'mature' ? `✅ HARVEST` :
        `${GameState.crops.get(plot.cropId)?.name ?? ''}\n${(plot.growthProgress * 100).toFixed(0)}%`;
    sprite.label.setText(labelText);
    sprite.label.setStyle({
      color: plot.stage === 'mature' ? '#00ff88' : '#ccddcc',
    });

    // Redraw crop
    const pos = this.getPlotCenterByIndex(plot.plotIndex);
    this.drawCrop(sprite.cropGraphic, pos.x, pos.y, plot);
  }

  private updatePlotProgress(): void {
    for (const sprite of this.plotSprites) {
      const plot = GameState.cropPlots.find(p => p.plotIndex === sprite.plotIndex);
      if (!plot || !plot.cropId || plot.stage === 'mature') continue;

      const pos = this.getPlotCenterByIndex(plot.plotIndex);
      const startX = 80;
      const startY = 200;
      const plotSize = 96;
      const gap = 12;
      const perRow = 4;
      const col = plot.plotIndex % perRow;
      const row = Math.floor(plot.plotIndex / perRow);
      const x = startX + col * (plotSize + gap);
      const y = startY + row * (plotSize + gap);

      this.drawPlotProgress(
        sprite.progressBar, sprite.progressBar,
        x, y, plotSize, plot.growthProgress, plot.stage
      );

      // Update label periodically
      if (plot.cropId) {
        sprite.label.setText(`${GameState.crops.get(plot.cropId)?.name ?? ''}\n${(plot.growthProgress * 100).toFixed(0)}%`);
      }

      // Redraw crop
      this.drawCrop(sprite.cropGraphic, x + plotSize / 2, y + plotSize / 2, plot);
    }
  }

  private updateStationProgress(): void {
    for (const sprite of this.stationSprites) {
      const station = GameState.stations.find(s => s.id === sprite.id);
      if (!station) continue;

      sprite.progressBar.clear();
      if (station.activeRecipeId) {
        const stX = sprite.hitArea.x - sprite.hitArea.width / 2 + 8;
        const stY = sprite.hitArea.y + sprite.hitArea.height / 2 - 14;
        const barW = sprite.hitArea.width - 20;

        sprite.progressBar.fillStyle(0x7c6aff);
        sprite.progressBar.fillRoundedRect(stX, stY, barW * station.craftProgress, 6, 3);
      }
    }
  }

  private getPlotCenter(plotIndex: number): { x: number; y: number } {
    return this.getPlotCenterByIndex(plotIndex);
  }

  private getPlotCenterByIndex(plotIndex: number): { x: number; y: number } {
    const startX = 80, startY = 200, plotSize = 96, gap = 12, perRow = 4;
    const col = plotIndex % perRow;
    const row = Math.floor(plotIndex / perRow);
    return {
      x: startX + col * (plotSize + gap) + plotSize / 2,
      y: startY + row * (plotSize + gap) + plotSize / 2,
    };
  }

  private getPlotPos(plotId: string): { x: number; y: number } {
    const plot = GameState.cropPlots.find(p => p.id === plotId);
    if (!plot) return { x: 400, y: 300 };
    return this.getPlotCenterByIndex(plot.plotIndex);
  }

  private showFloatingText(text: string, color: number, pos: { x: number; y: number }): void {
    const hex = '#' + color.toString(16).padStart(6, '0');
    const t = this.add.text(pos.x, pos.y, text, {
      fontSize: '14px',
      fontFamily: '"Courier New", monospace',
      color: hex,
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(0.5).setDepth(150);

    this.tweens.add({
      targets: t,
      y: pos.y - 50,
      alpha: { from: 1, to: 0 },
      duration: 1200,
      ease: 'Power2',
      onComplete: () => t.destroy(),
    });
  }

  private showLevelUpEffect(level: number): void {
    const { width, height } = this.scale;
    const flash = this.add.rectangle(width / 2, height / 2, width, height, 0xffd700, 0.3).setDepth(200);
    this.tweens.add({
      targets: flash, alpha: 0, duration: 600,
      onComplete: () => flash.destroy(),
    });
    this.showFloatingText(`LEVEL UP! → ${level} ⭐`, 0xffd700, { x: width / 2, y: height / 2 - 40 });
  }

  private goToStore(): void {
    EventBus.emit(EVENTS.SCENE_TRANSITION);
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.time.delayedCall(400, () => {
      this.scene.start('Store');
    });
  }

  private openComputer(): void {
    EventBus.emit(EVENTS.COMPUTER_OPENED);
  }
}
