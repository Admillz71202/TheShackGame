import { GameState, ShelfSlot } from '@systems/GameState';
import { TimeSystem } from '@systems/TimeSystem';
import { StoreSystem } from '@systems/StoreSystem';
import { NPCSystem, setStoreWaypoints } from '@systems/NPCSystem';
import { SaveSystem } from '@systems/SaveSystem';
import { EventBus, EVENTS } from '@utils/EventBus';
import { randInt } from '@utils/helpers';

interface ShelfSprite {
  shelfId: string;
  x: number;
  y: number;
  bg: Phaser.GameObjects.Graphics;
  slotGraphics: Phaser.GameObjects.Graphics[];
  slotLabels: Phaser.GameObjects.Text[];
  priceTags: Phaser.GameObjects.Text[];
  hitAreas: Phaser.GameObjects.Rectangle[];
}

interface CustomerSprite {
  id: string;
  body: Phaser.GameObjects.Graphics;
  shadow: Phaser.GameObjects.Graphics;
  emoji: Phaser.GameObjects.Text;
  speechBubble: Phaser.GameObjects.Container | null;
}

export class StoreScene extends Phaser.Scene {
  private timeSystem!: TimeSystem;
  private storeSystem!: StoreSystem;
  private npcSystem!: NPCSystem;

  private skyBg!: Phaser.GameObjects.Graphics;
  private floorGraphic!: Phaser.GameObjects.Graphics;
  private wallsGraphic!: Phaser.GameObjects.Graphics;
  private shelfSprites: ShelfSprite[] = [];
  private customerSprites: Map<string, CustomerSprite> = new Map();
  private checkoutCounter!: Phaser.GameObjects.Container;
  private storeDoor!: Phaser.GameObjects.Container;
  private computerDeskStore!: Phaser.GameObjects.Container;

  private shelfPanel!: ShelfManagementPanel;

  constructor() { super({ key: 'Store' }); }

  create(): void {
    const { width, height } = this.scale;

    this.timeSystem = new TimeSystem(this);
    this.storeSystem = new StoreSystem(this);
    this.npcSystem = new NPCSystem(this, this.storeSystem);

    (this.timeSystem as any).realSecondsPerGameDay = 600;

    setStoreWaypoints({
      entrance: { x: width / 2, y: height - 80 },
      checkout: { x: width - 180, y: height / 2 - 30 },
      exit: { x: width / 2, y: height - 40 },
      shelves: GameState.shelves.filter(s => !s.locked).map((s, i) => ({
        x: 200 + i * 280,
        y: height / 2,
      })),
    });

    this.createBackground(width, height);
    this.createFloor(width, height);
    this.createWalls(width, height);
    this.createShelves(width, height);
    this.createCheckoutCounter(width, height);
    this.createStoreDoor(width, height);
    this.createComputerDesk(width, height);
    this.createUI(width, height);

    // Event listeners
    EventBus.on(EVENTS.SALE_MADE, (data: unknown) => {
      const { itemId, price } = data as { itemId: string; price: number };
      this.onSaleMade(itemId, price);
    });
    EventBus.on(EVENTS.SHELF_STOCKED, () => this.refreshShelfSprites());
    EventBus.on(EVENTS.SHELF_DEPLETED, () => this.refreshShelfSprites());
    EventBus.on('store:shelves_updated', () => this.rebuildShelves(width, height));
    EventBus.on(EVENTS.STORE_OPENED, () => this.onStoreOpened());
    EventBus.on(EVENTS.STORE_CLOSED, () => this.onStoreClosed());

    this.cameras.main.fadeIn(400, 0, 0, 0);

    if (GameState.isStoreOpen) {
      this.showOpenIndicator();
    }
  }

  update(time: number, delta: number): void {
    this.timeSystem.update(delta);
    this.npcSystem.update(delta);
    SaveSystem.update(delta / 1000);

    this.updateSky();
    this.updateCustomerSprites();
  }

  // ---- BACKGROUND ----

  private createBackground(w: number, h: number): void {
    this.skyBg = this.add.graphics();
    this.skyBg.fillStyle(0x87ceeb);
    this.skyBg.fillRect(0, 0, w, h * 0.35);
  }

  private updateSky(): void {
    const color = this.timeSystem.getSkyColor();
    const { width, height } = this.scale;
    this.skyBg.clear();
    this.skyBg.fillStyle(color);
    this.skyBg.fillRect(0, 0, width, height * 0.35);
  }

  // ---- FLOOR ----

  private createFloor(w: number, h: number): void {
    const floorY = h * 0.35;
    const floorH = h * 0.65;
    const g = this.add.graphics();
    this.floorGraphic = g;

    // Main floor
    g.fillStyle(0xe8d8b0);
    g.fillRect(0, floorY, w, floorH);

    // Tile grid
    g.lineStyle(1, 0xd4c49a, 0.4);
    const tileSize = 64;
    for (let x = 0; x <= w; x += tileSize) g.lineBetween(x, floorY, x, floorY + floorH);
    for (let y = floorY; y <= floorY + floorH; y += tileSize) g.lineBetween(0, y, w, y);

    // Floor highlights
    for (let x = 0; x < w; x += tileSize * 2) {
      for (let y = floorY; y < floorY + floorH; y += tileSize * 2) {
        g.fillStyle(0xfff0d0, 0.2);
        g.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
      }
    }

    // Checkout lane carpet
    g.fillStyle(0xcc4444, 0.3);
    g.fillRect(w - 240, floorY, 200, floorH);
    g.lineStyle(2, 0xcc4444, 0.4);
    g.strokeRect(w - 240, floorY, 200, floorH);
  }

  // ---- WALLS ----

  private createWalls(w: number, h: number): void {
    const wallH = h * 0.35;
    const g = this.add.graphics();
    this.wallsGraphic = g;

    // Back wall
    g.fillStyle(0xd4c4a0);
    g.fillRect(0, 0, w, wallH + 4);

    // Wall trim
    g.fillStyle(0xc4b490);
    g.fillRect(0, wallH - 8, w, 16);
    g.fillStyle(0xb4a480);
    g.fillRect(0, wallH, w, 4);

    // Wall details
    g.lineStyle(1, 0xc4b490, 0.3);
    for (let x = 0; x < w; x += 80) g.lineBetween(x, 0, x, wallH);

    // Store name sign on wall
    const signW = 300, signX = w / 2 - signW / 2, signY = 30;
    g.fillStyle(0x8B4513);
    g.fillRoundedRect(signX, signY, signW, 50, 8);
    g.lineStyle(3, 0xffd700);
    g.strokeRoundedRect(signX, signY, signW, 50, 8);

    this.add.text(w / 2, signY + 25, GameState.storeName.toUpperCase(), {
      fontSize: '22px',
      fontFamily: 'Georgia, serif',
      color: '#ffd700',
      stroke: '#3a1a00',
      strokeThickness: 3,
    }).setOrigin(0.5);

    // Wall shelf brackets
    g.fillStyle(0x8B5a30);
    g.fillRect(80, wallH - 30, 200, 8);
    g.fillRect(380, wallH - 30, 200, 8);
    g.fillRect(680, wallH - 30, 200, 8);
  }

  // ---- SHELVES ----

  private createShelves(w: number, h: number): void {
    this.rebuildShelves(w, h);
  }

  private rebuildShelves(w: number, h: number): void {
    this.shelfSprites.forEach(s => {
      s.bg.destroy();
      s.slotGraphics.forEach(sg => sg.destroy());
      s.slotLabels.forEach(l => l.destroy());
      s.priceTags.forEach(p => p.destroy());
      s.hitAreas.forEach(a => a.destroy());
    });
    this.shelfSprites = [];

    const floorY = h * 0.35;
    const shelfPositions = [
      { x: 80, y: floorY + 20 },
      { x: 380, y: floorY + 20 },
      { x: 680, y: floorY + 20 },
    ];

    GameState.shelves.forEach((shelf, i) => {
      if (shelf.locked) return;
      const pos = shelfPositions[i] ?? { x: 80 + i * 300, y: floorY + 20 };
      this.buildShelfSprite(shelf.id, pos.x, pos.y, w, h);
    });

    // Update NPC waypoints
    setStoreWaypoints({
      entrance: { x: w / 2, y: h - 80 },
      checkout: { x: w - 180, y: h / 2 - 30 },
      exit: { x: w / 2, y: h - 40 },
      shelves: this.shelfSprites.map(s => ({ x: s.x + 100, y: s.y + 80 })),
    });
  }

  private buildShelfSprite(shelfId: string, sx: number, sy: number, w: number, h: number): void {
    const shelf = GameState.shelves.find(s => s.id === shelfId);
    if (!shelf) return;

    const SW = 200, SH = 160;
    const slotW = 44, slotH = 54;
    const slotsPerRow = 4;
    const slotPad = 6;

    // Shelf background
    const bg = this.add.graphics();
    bg.fillStyle(0x8B5a2a);
    bg.fillRoundedRect(sx, sy, SW, SH, 6);
    bg.lineStyle(2, 0x6B3a1a);
    bg.strokeRoundedRect(sx, sy, SW, SH, 6);

    // Shelf planks
    bg.fillStyle(0x9B6a3a);
    bg.fillRect(sx + 4, sy + 4, SW - 8, 12);
    bg.fillRect(sx + 4, sy + 70, SW - 8, 12);
    bg.fillRect(sx + 4, sy + 136, SW - 8, 12);

    // Vertical supports
    bg.fillStyle(0x7B4a1a);
    bg.fillRect(sx, sy, 8, SH);
    bg.fillRect(sx + SW - 8, sy, 8, SH);

    // Shelf label
    this.add.text(sx + SW / 2, sy - 18, `📋 SHELF ${shelf.shelfIndex + 1}`, {
      fontSize: '10px',
      fontFamily: '"Courier New", monospace',
      color: '#aa8844',
      letterSpacing: 2,
    }).setOrigin(0.5);

    const slotGraphics: Phaser.GameObjects.Graphics[] = [];
    const slotLabels: Phaser.GameObjects.Text[] = [];
    const priceTags: Phaser.GameObjects.Text[] = [];
    const hitAreas: Phaser.GameObjects.Rectangle[] = [];

    shelf.slots.forEach((slot, slotIndex) => {
      const col = slotIndex % slotsPerRow;
      const row = Math.floor(slotIndex / slotsPerRow);
      const slotX = sx + 8 + col * (slotW + slotPad);
      const slotY = sy + 20 + row * (slotH + 20);

      const slotG = this.add.graphics();
      this.drawShelfSlot(slotG, slotX, slotY, slotW, slotH, slot);
      slotGraphics.push(slotG);

      // Item icon/name
      const itemDef = slot.itemId ? GameState.items.get(slot.itemId) : null;
      const iconLabel = this.add.text(
        slotX + slotW / 2, slotY + slotH / 2 - 8,
        slot.itemId && slot.amount > 0 ? (itemDef?.icon ?? '?') : '',
        { fontSize: '18px' }
      ).setOrigin(0.5);
      slotLabels.push(iconLabel);

      // Quantity
      const qtyLabel = this.add.text(
        slotX + slotW / 2, slotY + slotH / 2 + 12,
        slot.amount > 0 ? `×${slot.amount}` : '',
        { fontSize: '9px', fontFamily: '"Courier New", monospace', color: '#cccccc' }
      ).setOrigin(0.5);
      slotGraphics.push(qtyLabel as unknown as Phaser.GameObjects.Graphics);

      // Price tag
      const priceTag = this.add.text(
        slotX + slotW - 2, slotY + 2,
        slot.price > 0 ? `$${slot.price}` : '',
        { fontSize: '9px', fontFamily: '"Courier New", monospace', color: '#ffd700',
          backgroundColor: '#1a1a00', padding: { x: 2, y: 1 } }
      ).setOrigin(1, 0);
      priceTags.push(priceTag);

      // Hit area
      const hit = this.add.rectangle(slotX + slotW / 2, slotY + slotH / 2, slotW - 2, slotH - 2)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', () => this.onShelfSlotClicked(shelfId, slotIndex));
      hit.on('pointerover', () => {
        slotG.setAlpha(0.8);
        this.showSlotTooltip(slot, slotX + slotW / 2, slotY - 10);
      });
      hit.on('pointerout', () => { slotG.setAlpha(1); this.hideTooltip(); });
      hitAreas.push(hit);
    });

    this.shelfSprites.push({ shelfId, x: sx, y: sy, bg, slotGraphics, slotLabels, priceTags, hitAreas });
  }

  private drawShelfSlot(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, slot: ShelfSlot): void {
    g.clear();
    if (slot.itemId && slot.amount > 0) {
      g.fillStyle(0x2a3a2a, 0.9);
      g.fillRoundedRect(x, y, w, h, 4);
      g.lineStyle(1, 0x3a5a3a, 0.8);
      g.strokeRoundedRect(x, y, w, h, 4);
    } else {
      g.fillStyle(0x1a1a1a, 0.4);
      g.fillRoundedRect(x, y, w, h, 4);
      g.lineStyle(1, 0x333333, 0.5);
      g.strokeRoundedRect(x, y, w, h, 4);
      // Empty slot indicator
      g.lineStyle(1, 0x444444, 0.3);
      g.lineBetween(x + 4, y + h / 2, x + w - 4, y + h / 2);
      g.lineBetween(x + w / 2, y + 4, x + w / 2, y + h - 4);
    }
  }

  private onShelfSlotClicked(shelfId: string, slotIndex: number): void {
    this.shelfPanel.open(shelfId, slotIndex);
  }

  private refreshShelfSprites(): void {
    for (const sprite of this.shelfSprites) {
      const shelf = GameState.shelves.find(s => s.id === sprite.shelfId);
      if (!shelf) continue;

      shelf.slots.forEach((slot, i) => {
        const g = sprite.slotGraphics[i];
        if (g) {
          this.drawShelfSlot(g, sprite.x + 8 + (i % 4) * 50, sprite.y + 20 + Math.floor(i / 4) * 74, 44, 54, slot);
        }

        const label = sprite.slotLabels[i];
        if (label) {
          const itemDef = slot.itemId ? GameState.items.get(slot.itemId) : null;
          label.setText(slot.itemId && slot.amount > 0 ? (itemDef?.icon ?? '?') : '');
        }

        const price = sprite.priceTags[i];
        if (price) price.setText(slot.price > 0 ? `$${slot.price}` : '');
      });
    }
  }

  // ---- CHECKOUT COUNTER ----

  private createCheckoutCounter(w: number, h: number): void {
    const cx = w - 180, cy = h * 0.35 + 20;
    const container = this.add.container(cx, cy);

    const desk = this.add.graphics();
    // Counter body
    desk.fillStyle(0x5a3a1a);
    desk.fillRoundedRect(0, 0, 160, 90, 8);
    desk.lineStyle(2, 0x8B5a2a);
    desk.strokeRoundedRect(0, 0, 160, 90, 8);
    // Counter top
    desk.fillStyle(0x7B5a3a);
    desk.fillRoundedRect(0, 0, 160, 18, 8);
    // Register
    desk.fillStyle(0x1a1a2a);
    desk.fillRoundedRect(50, -30, 70, 35, 6);
    desk.lineStyle(1, 0x4a4a7a);
    desk.strokeRoundedRect(50, -30, 70, 35, 6);
    // Screen
    desk.fillStyle(0x001a00);
    desk.fillRect(54, -26, 62, 22);
    desk.fillStyle(0x00ff44, 0.8);
    desk.fillRect(56, -18, 40, 10);

    const label = this.add.text(80, 60, '💰 CHECKOUT', {
      fontSize: '10px',
      fontFamily: '"Courier New", monospace',
      color: '#ffd700',
      letterSpacing: 1,
    }).setOrigin(0.5);

    const moneyDisplay = this.add.text(80, 96, `$${GameState.totalSales.toFixed(0)} total`, {
      fontSize: '9px',
      color: '#00ff44',
    }).setOrigin(0.5);

    EventBus.on(EVENTS.SALE_MADE, () => {
      moneyDisplay.setText(`$${GameState.totalSales.toFixed(0)} total`);
    });

    container.add([desk, label, moneyDisplay]);
    this.checkoutCounter = container;
  }

  // ---- STORE DOOR ----

  private createStoreDoor(w: number, h: number): void {
    const doorX = w / 2 - 40;
    const doorY = h - 100;
    const container = this.add.container(doorX, doorY);

    const door = this.add.graphics();
    door.fillStyle(0x4a3a20);
    door.fillRect(0, 0, 80, 100);
    door.fillStyle(0x5a4a30);
    door.fillRect(4, 4, 72, 92);
    // Window panels
    door.fillStyle(0x8bcfff, 0.3);
    door.fillRect(10, 10, 26, 38);
    door.fillRect(44, 10, 26, 38);
    door.lineStyle(1, 0x8a7a60);
    door.strokeRect(10, 10, 26, 38);
    door.strokeRect(44, 10, 26, 38);
    // Handle
    door.fillStyle(0xffd700);
    door.fillCircle(58, 55, 4);

    // Open/Closed sign above door
    const statusBg = this.add.graphics();
    const isOpen = GameState.isStoreOpen;
    statusBg.fillStyle(isOpen ? 0x1a4a1a : 0x4a1a1a);
    statusBg.fillRoundedRect(-60, -35, 200, 28, 6);
    statusBg.lineStyle(1, isOpen ? 0x00aa44 : 0xaa2222);
    statusBg.strokeRoundedRect(-60, -35, 200, 28, 6);

    const statusText = this.add.text(40, -21, isOpen ? '🟢 STORE OPEN' : '🔴 STORE CLOSED', {
      fontSize: '11px',
      fontFamily: '"Courier New", monospace',
      color: isOpen ? '#00ff88' : '#ff6666',
    }).setOrigin(0.5);

    // Back to yard btn
    const backBtn = this.add.text(40, 110, '← BACKYARD', {
      fontSize: '12px',
      fontFamily: '"Courier New", monospace',
      color: '#ffd700',
      letterSpacing: 2,
      backgroundColor: '#1a1a00',
      padding: { x: 8, y: 4 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    backBtn.on('pointerover', () => backBtn.setStyle({ color: '#ffffff' }));
    backBtn.on('pointerout', () => backBtn.setStyle({ color: '#ffd700' }));
    backBtn.on('pointerdown', () => this.goToBackyard());

    container.add([door, statusBg, statusText, backBtn]);
    this.storeDoor = container;

    EventBus.on(EVENTS.STORE_OPENED, () => {
      statusBg.clear();
      statusBg.fillStyle(0x1a4a1a);
      statusBg.fillRoundedRect(-60, -35, 200, 28, 6);
      statusBg.lineStyle(1, 0x00aa44);
      statusBg.strokeRoundedRect(-60, -35, 200, 28, 6);
      statusText.setText('🟢 STORE OPEN').setStyle({ color: '#00ff88' });
    });

    EventBus.on(EVENTS.STORE_CLOSED, () => {
      statusBg.clear();
      statusBg.fillStyle(0x4a1a1a);
      statusBg.fillRoundedRect(-60, -35, 200, 28, 6);
      statusBg.lineStyle(1, 0xaa2222);
      statusBg.strokeRoundedRect(-60, -35, 200, 28, 6);
      statusText.setText('🔴 STORE CLOSED').setStyle({ color: '#ff6666' });
    });
  }

  // ---- COMPUTER DESK ----

  private createComputerDesk(w: number, h: number): void {
    const x = w - 80, y = h * 0.35 + 130;
    const container = this.add.container(x, y);

    const desk = this.add.graphics();
    desk.fillStyle(0x5a4520);
    desk.fillRoundedRect(-30, 0, 60, 40, 5);
    desk.fillStyle(0x222233);
    desk.fillRoundedRect(-22, -36, 44, 34, 4);
    desk.lineStyle(1, 0x444466);
    desk.strokeRoundedRect(-22, -36, 44, 34, 4);
    desk.fillStyle(0x001a2a, 0.9);
    desk.fillRect(-18, -32, 36, 26);
    desk.fillStyle(0x333344);
    desk.fillRect(-3, 2, 6, 6);
    desk.fillStyle(0x2a2a3a);
    desk.fillRoundedRect(-22, 10, 44, 14, 3);

    const screenGlow = this.add.graphics();
    screenGlow.fillStyle(0x0044cc, 0.25);
    screenGlow.fillRect(-18, -32, 36, 26);

    const label = this.add.text(0, 42, 'PC\n(click)', {
      fontSize: '9px', fontFamily: '"Courier New", monospace',
      color: '#4488ff', align: 'center',
    }).setOrigin(0.5, 0);

    container.add([desk, screenGlow, label]);
    container.setSize(60, 100);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerdown', () => EventBus.emit(EVENTS.COMPUTER_OPENED));
    container.on('pointerover', () => {
      screenGlow.clear();
      screenGlow.fillStyle(0x0044cc, 0.5);
      screenGlow.fillRect(-18, -32, 36, 26);
      this.tweens.add({ targets: container, scaleX: 1.05, scaleY: 1.05, duration: 100 });
    });
    container.on('pointerout', () => {
      screenGlow.clear();
      screenGlow.fillStyle(0x0044cc, 0.25);
      screenGlow.fillRect(-18, -32, 36, 26);
      this.tweens.add({ targets: container, scaleX: 1, scaleY: 1, duration: 100 });
    });

    this.tweens.add({ targets: screenGlow, alpha: { from: 0.7, to: 1 }, duration: 1800, yoyo: true, repeat: -1 });
    this.computerDeskStore = container;
  }

  // ---- UI ----

  private createUI(w: number, h: number): void {
    this.shelfPanel = new ShelfManagementPanel(this, w, h, this.storeSystem);
  }

  private tooltip: Phaser.GameObjects.Container | null = null;

  private showSlotTooltip(slot: ShelfSlot, x: number, y: number): void {
    this.hideTooltip();
    if (!slot.itemId) return;

    const itemDef = GameState.items.get(slot.itemId);
    if (!itemDef) return;

    const bg = this.add.graphics();
    bg.fillStyle(0x1c1c2e, 0.95);
    bg.fillRoundedRect(-90, -50, 180, 50, 8);
    bg.lineStyle(1, 0x444466);
    bg.strokeRoundedRect(-90, -50, 180, 50, 8);

    const title = this.add.text(0, -40, `${itemDef.icon} ${itemDef.name}`, {
      fontSize: '12px', color: '#e0e0ff',
    }).setOrigin(0.5);

    const details = this.add.text(0, -20, `Price: $${slot.price} | Stock: ${slot.amount}/${slot.maxCapacity}`, {
      fontSize: '10px', color: '#8888aa',
    }).setOrigin(0.5);

    const desc = this.add.text(0, -6, itemDef.description, {
      fontSize: '9px', color: '#666688',
    }).setOrigin(0.5);

    const container = this.add.container(x, y, [bg, title, details, desc]);
    container.setDepth(300);
    this.tooltip = container;
  }

  private hideTooltip(): void {
    if (this.tooltip) { this.tooltip.destroy(); this.tooltip = null; }
  }

  // ---- CUSTOMER SPRITES ----

  private updateCustomerSprites(): void {
    const activeIds = new Set(this.npcSystem.customers.map(c => c.id));

    // Remove gone customers
    for (const [id, sprite] of this.customerSprites) {
      if (!activeIds.has(id)) {
        sprite.body.destroy();
        sprite.shadow.destroy();
        sprite.emoji.destroy();
        if (sprite.speechBubble) sprite.speechBubble.destroy();
        this.customerSprites.delete(id);
      }
    }

    // Update/create customers
    for (const customer of this.npcSystem.customers) {
      if (!this.customerSprites.has(customer.id)) {
        this.spawnCustomerSprite(customer);
      }

      const sprite = this.customerSprites.get(customer.id)!;
      const cx = customer.x;
      const cy = customer.y;

      // Shadow
      sprite.shadow.clear();
      sprite.shadow.fillStyle(0x000000, 0.2);
      sprite.shadow.fillEllipse(cx, cy + 10, 24, 8);

      // Body
      sprite.body.clear();
      const color = parseInt(customer.typeDef.color.replace('#', ''), 16);
      sprite.body.fillStyle(color);
      sprite.body.fillCircle(cx, cy, 14);
      // Hat
      sprite.body.fillStyle(0x1a1a1a);
      sprite.body.fillEllipse(cx, cy - 12, 18, 6);
      sprite.body.fillRect(cx - 7, cy - 22, 14, 14);
      // Face
      sprite.body.fillStyle(0x000000);
      sprite.body.fillCircle(cx - 4, cy - 2, 2);
      sprite.body.fillCircle(cx + 4, cy - 2, 2);
      if (customer.state === 'checkout' || customer.purchasedItems.length > 0) {
        sprite.body.fillStyle(0x000000);
        sprite.body.fillRect(cx - 4, cy + 4, 8, 2);
      }

      sprite.emoji.setPosition(cx, cy - 26);
    }
  }

  private spawnCustomerSprite(customer: typeof this.npcSystem.customers[0]): void {
    const shadow = this.add.graphics().setDepth(10);
    const body = this.add.graphics().setDepth(11);
    const emoji = this.add.text(customer.x, customer.y, customer.typeDef.avatarEmoji, {
      fontSize: '8px',
    }).setOrigin(0.5).setDepth(12);

    this.customerSprites.set(customer.id, { id: customer.id, body, shadow, emoji, speechBubble: null });
  }

  // ---- EVENTS ----

  private onSaleMade(itemId: string, price: number): void {
    const itemDef = GameState.items.get(itemId);
    const { width, height } = this.scale;

    // Money popup
    const t = this.add.text(
      randInt(width - 280, width - 100),
      randInt(height * 0.35 + 60, height * 0.35 + 120),
      `+$${price.toFixed(2)} ${itemDef?.icon ?? ''}`,
      {
        fontSize: '14px',
        fontFamily: '"Courier New", monospace',
        color: '#00ff88',
        stroke: '#000000',
        strokeThickness: 2,
      }
    ).setDepth(200);

    this.tweens.add({
      targets: t,
      y: t.y - 50,
      alpha: { from: 1, to: 0 },
      duration: 1500,
      ease: 'Power2',
      onComplete: () => t.destroy(),
    });
  }

  private onStoreOpened(): void {
    this.showOpenIndicator();
  }

  private onStoreClosed(): void {
    this.showDaySummary();
  }

  private showOpenIndicator(): void {
    const { width, height } = this.scale;
    const banner = this.add.text(width / 2, height * 0.35 + 40, '🏪 STORE IS OPEN — Customers are coming!', {
      fontSize: '14px',
      fontFamily: '"Courier New", monospace',
      color: '#00ff88',
      backgroundColor: '#0a2a0a',
      padding: { x: 16, y: 8 },
    }).setOrigin(0.5).setDepth(200);

    this.tweens.add({
      targets: banner,
      alpha: { from: 0, to: 1 },
      duration: 400,
    });
    this.time.delayedCall(3000, () => {
      this.tweens.add({ targets: banner, alpha: 0, duration: 400, onComplete: () => banner.destroy() });
    });
  }

  private showDaySummary(): void {
    const { width, height } = this.scale;
    const cx = width / 2, cy = height / 2;

    const overlay = this.add.graphics().setDepth(250);
    overlay.fillStyle(0x000000, 0.7);
    overlay.fillRect(0, 0, width, height);

    const panel = this.add.graphics().setDepth(251);
    panel.fillStyle(0x1c1c2e, 0.97);
    panel.fillRoundedRect(cx - 200, cy - 160, 400, 320, 16);
    panel.lineStyle(1, 0x444488);
    panel.strokeRoundedRect(cx - 200, cy - 160, 400, 320, 16);

    this.add.text(cx, cy - 130, `📊 Day ${GameState.day} Summary`, {
      fontSize: '20px', fontFamily: 'Georgia, serif', color: '#e0e0ff',
    }).setOrigin(0.5).setDepth(252);

    const stats = [
      [`Revenue`, `$${GameState.todaySales.toFixed(2)}`],
      [`Customers`, `${GameState.todayCustomers}`],
      [`Items Sold`, `${GameState.todayUnits}`],
      [`Reputation`, `${GameState.reputation.toFixed(0)}/100`],
    ];

    stats.forEach(([label, value], i) => {
      this.add.text(cx - 160, cy - 80 + i * 44, label, {
        fontSize: '14px', color: '#8888aa',
      }).setDepth(252);
      this.add.text(cx + 160, cy - 80 + i * 44, value, {
        fontSize: '16px', fontFamily: '"Courier New", monospace', color: '#e0e0ff',
      }).setOrigin(1, 0).setDepth(252);
    });

    const closeBtn = this.add.text(cx, cy + 120, 'CONTINUE →', {
      fontSize: '16px',
      fontFamily: '"Courier New", monospace',
      color: '#ffd700',
      backgroundColor: '#2a2a00',
      padding: { x: 20, y: 10 },
      letterSpacing: 3,
    }).setOrigin(0.5).setDepth(252).setInteractive({ useHandCursor: true });

    closeBtn.on('pointerdown', () => {
      overlay.destroy(); panel.destroy();
      this.children.list.filter(c => (c as any).depth >= 252).forEach(c => (c as Phaser.GameObjects.GameObject).destroy());
    });
  }

  private goToBackyard(): void {
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.time.delayedCall(400, () => this.scene.start('Backyard'));
  }
}

// ---- SHELF MANAGEMENT PANEL ----

class ShelfManagementPanel {
  private scene: StoreScene;
  private storeSystem: StoreSystem;
  private container: Phaser.GameObjects.Container | null = null;
  private width: number;
  private height: number;

  constructor(scene: StoreScene, w: number, h: number, storeSystem: StoreSystem) {
    this.scene = scene;
    this.width = w;
    this.height = h;
    this.storeSystem = storeSystem;
  }

  open(shelfId: string, slotIndex: number): void {
    if (this.container) this.close();

    const shelf = GameState.shelves.find(s => s.id === shelfId);
    if (!shelf) return;

    const slot = shelf.slots[slotIndex];
    const cx = this.width / 2, cy = this.height / 2;
    const PW = 380, PH = 500;

    const container = this.scene.add.container(cx, cy).setDepth(200);
    const overlay = this.scene.add.graphics();
    overlay.fillStyle(0x000000, 0.6);
    overlay.fillRect(-cx, -cy, this.width, this.height);
    overlay.setInteractive();

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x1c1c2e, 0.97);
    bg.fillRoundedRect(-PW / 2, -PH / 2, PW, PH, 14);
    bg.lineStyle(1, 0x333366);
    bg.strokeRoundedRect(-PW / 2, -PH / 2, PW, PH, 14);

    const title = this.scene.add.text(0, -PH / 2 + 24, `🗄️ SHELF ${shelf.shelfIndex + 1} — Slot ${slotIndex + 1}`, {
      fontSize: '16px', fontFamily: 'Georgia, serif', color: '#e0e0ff',
    }).setOrigin(0.5);

    container.add([overlay, bg, title]);

    // Current slot info
    const slotInfo = this.scene.add.text(0, -PH / 2 + 55, slot.itemId && slot.amount > 0
      ? `Current: ${GameState.items.get(slot.itemId)?.icon ?? ''} ${GameState.items.get(slot.itemId)?.name ?? ''} ×${slot.amount}`
      : 'Slot is empty',
      { fontSize: '12px', color: slot.amount > 0 ? '#88cc88' : '#666688' }
    ).setOrigin(0.5);
    container.add(slotInfo);

    // Price adjustment if stocked
    if (slot.itemId && slot.amount > 0) {
      const priceLabel = this.scene.add.text(-PW / 2 + 20, -PH / 2 + 80, 'PRICE:', {
        fontSize: '12px', color: '#8888aa',
      });
      const priceDisplay = this.scene.add.text(0, -PH / 2 + 80, `$${slot.price}`, {
        fontSize: '18px', fontFamily: '"Courier New", monospace', color: '#ffd700',
      }).setOrigin(0.5);

      const makePriceBtn = (label: string, delta: number, ox: number) => {
        const btn = this.scene.add.text(ox, -PH / 2 + 105, label, {
          fontSize: '14px', color: '#ffffff',
          backgroundColor: '#2a2a4a', padding: { x: 12, y: 6 },
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        btn.on('pointerdown', () => {
          slot.price = Math.max(1, slot.price + delta);
          priceDisplay.setText(`$${slot.price}`);
          EventBus.emit(EVENTS.PRICE_CHANGED, { shelfId, slotIndex, price: slot.price });
        });
        return btn;
      };

      container.add([priceLabel, priceDisplay,
        makePriceBtn('-5', -5, -100),
        makePriceBtn('-1', -1, -60),
        makePriceBtn('+1', 1, 60),
        makePriceBtn('+5', 5, 100),
      ]);
    }

    // Available items to stock
    const availLabel = this.scene.add.text(-PW / 2 + 20, -PH / 2 + 140, 'STOCK FROM STORAGE / INVENTORY:', {
      fontSize: '11px', fontFamily: '"Courier New", monospace', color: '#8888aa', letterSpacing: 1,
    });
    container.add(availLabel);

    const allItems = [
      ...GameState.storage.map(s => ({ ...s, source: 'storage' as const })),
      ...GameState.inventory.filter(s => {
        const item = GameState.items.get(s.itemId);
        return item && item.category !== 'seed' && item.category !== 'material';
      }).map(s => ({ ...s, source: 'inventory' as const })),
    ];

    let yOffset = -PH / 2 + 165;
    allItems.slice(0, 7).forEach(stockSlot => {
      const itemDef = GameState.items.get(stockSlot.itemId);
      if (!itemDef) return;

      const row = this.scene.add.container(0, yOffset);

      const rowBg = this.scene.add.graphics();
      rowBg.fillStyle(0x252538, 0.8);
      rowBg.fillRoundedRect(-PW / 2 + 16, -16, PW - 32, 32, 6);

      const nameText = this.scene.add.text(-PW / 2 + 32, 0, `${itemDef.icon} ${itemDef.name}`, {
        fontSize: '12px', color: '#c5c5e0',
      }).setOrigin(0, 0.5);

      const qtyText = this.scene.add.text(PW / 2 - 120, 0, `×${stockSlot.amount} in ${stockSlot.source}`, {
        fontSize: '11px', color: '#8888aa',
      }).setOrigin(1, 0.5);

      const stockBtn = this.scene.add.text(PW / 2 - 24, 0, 'STOCK', {
        fontSize: '10px', color: '#00ff88',
        backgroundColor: '#0a2a0a', padding: { x: 8, y: 4 },
      }).setOrigin(1, 0.5).setInteractive({ useHandCursor: true });

      stockBtn.on('pointerdown', () => {
        const amtToStock = Math.min(stockSlot.amount, slot.maxCapacity - slot.amount);
        if (amtToStock > 0) {
          this.storeSystem.stockShelf(shelfId, slotIndex, stockSlot.itemId, amtToStock);
          this.close();
          EventBus.emit(EVENTS.NOTIFICATION, {
            title: 'Stocked!', message: `${amtToStock}× ${itemDef.name} → Shelf ${shelf.shelfIndex + 1}`,
            icon: '📦', duration: 2000,
          });
        }
      });

      row.add([rowBg, nameText, qtyText, stockBtn]);
      container.add(row);
      yOffset += 38;
    });

    // Close button
    const closeBtn = this.scene.add.text(0, PH / 2 - 24, '✕ CLOSE', {
      fontSize: '13px', fontFamily: '"Courier New", monospace', color: '#888',
      letterSpacing: 2,
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    closeBtn.on('pointerdown', () => this.close());
    container.add(closeBtn);

    this.container = container;

    this.scene.tweens.add({
      targets: container,
      scaleX: { from: 0.9, to: 1 }, scaleY: { from: 0.9, to: 1 },
      alpha: { from: 0, to: 1 },
      duration: 200, ease: 'Power2',
    });
  }

  close(): void {
    if (this.container) {
      this.scene.tweens.add({
        targets: this.container,
        alpha: 0, scaleX: 0.9, scaleY: 0.9,
        duration: 150,
        onComplete: () => { this.container?.destroy(); this.container = null; }
      });
    }
  }
}
