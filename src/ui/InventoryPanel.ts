import { GameState } from '@systems/GameState';
import { EventBus, EVENTS } from '@utils/EventBus';

export class InventoryPanel {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container | null = null;
  private width: number;
  private height: number;
  isOpen: boolean = false;

  constructor(scene: Phaser.Scene, w: number, h: number) {
    this.scene = scene;
    this.width = w;
    this.height = h;

    EventBus.on(EVENTS.INVENTORY_CHANGED, () => { if (this.isOpen) this.refresh(); });
    EventBus.on(EVENTS.STORAGE_CHANGED, () => { if (this.isOpen) this.refresh(); });
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    if (this.container) this.close();
    this.isOpen = true;
    this.buildPanel();
  }

  close(): void {
    if (this.container) {
      this.scene.tweens.add({
        targets: this.container,
        x: this.width + 10,
        alpha: 0,
        duration: 200,
        ease: 'Power2',
        onComplete: () => {
          this.container?.destroy();
          this.container = null;
        },
      });
    }
    this.isOpen = false;
  }

  refresh(): void {
    if (!this.isOpen) return;
    const prevX = this.container?.x;
    this.close();
    this.scene.time.delayedCall(10, () => {
      this.isOpen = true;
      this.buildPanel();
    });
  }

  private buildPanel(): void {
    const PW = 340, PH = this.height - 60;
    const panelX = this.width - PW - 8;
    const panelY = 38;

    const container = this.scene.add.container(panelX, panelY).setDepth(150);
    this.container = container;

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x1c1c2e, 0.97);
    bg.fillRoundedRect(0, 0, PW, PH, 14);
    bg.lineStyle(1, 0x333366);
    bg.strokeRoundedRect(0, 0, PW, PH, 14);

    const title = this.scene.add.text(PW / 2, 20, '📦 INVENTORY & STORAGE', {
      fontSize: '14px', fontFamily: 'Georgia, serif', color: '#e0e0ff',
    }).setOrigin(0.5);

    const closeBtn = this.scene.add.text(PW - 12, 12, '✕', {
      fontSize: '16px', color: '#666688',
    }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
    closeBtn.on('pointerdown', () => this.close());

    container.add([bg, title, closeBtn]);

    // Tabs
    let activeTab = 'inventory';

    const tabInv = this.makeTab(container, 60, 44, 'INVENTORY', activeTab === 'inventory', () => {
      activeTab = 'inventory';
      this.refresh();
    });
    const tabStor = this.makeTab(container, 180, 44, 'STORAGE', activeTab === 'storage', () => {
      activeTab = 'storage';
      this.refresh();
    });

    // Content area
    const items = activeTab === 'inventory' ? GameState.inventory : GameState.storage;
    const maxSlots = activeTab === 'inventory' ? GameState.maxInventorySlots : GameState.maxStorageSlots;

    this.scene.add.text(PW - 16, 44, `${items.length}/${maxSlots} slots`, {
      fontSize: '10px', color: '#555577',
    }).setOrigin(1, 0).setDepth(container.depth + 1);

    const COLS = 5;
    const CELL = 56;
    const CELL_PAD = 8;
    const startX = 16;
    const startY = 72;

    const allSlots = [...items];
    // Pad to grid
    while (allSlots.length < maxSlots) allSlots.push(null as any);

    allSlots.forEach((slot, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const cx = startX + col * (CELL + CELL_PAD);
      const cy = startY + row * (CELL + CELL_PAD);

      const cellG = this.scene.add.graphics();

      if (slot) {
        const itemDef = GameState.items.get(slot.itemId);
        cellG.fillStyle(0x252538);
        cellG.fillRoundedRect(cx, cy, CELL, CELL, 6);
        cellG.lineStyle(1, 0x3a3a5a, 0.8);
        cellG.strokeRoundedRect(cx, cy, CELL, CELL, 6);

        const icon = this.scene.add.text(cx + CELL / 2, cy + CELL / 2 - 8, itemDef?.icon ?? '?', {
          fontSize: '18px',
        }).setOrigin(0.5);

        const qty = this.scene.add.text(cx + CELL - 4, cy + CELL - 4, `×${slot.amount}`, {
          fontSize: '9px', fontFamily: '"Courier New", monospace', color: '#ffd700',
        }).setOrigin(1, 1);

        const qualityColors = { normal: '#888', good: '#4fc', great: '#7af', premium: '#fa0' };
        const qDot = this.scene.add.graphics();
        qDot.fillStyle(parseInt(qualityColors[slot.quality]?.replace('#', '') ?? '888', 16));
        qDot.fillCircle(cx + 6, cy + 6, 3);

        container.add([cellG, icon, qty, qDot]);

        // Tooltip on hover
        cellG.setInteractive(new Phaser.Geom.Rectangle(cx, cy, CELL, CELL), Phaser.Geom.Rectangle.Contains);
        cellG.on('pointerover', () => {
          cellG.clear();
          cellG.fillStyle(0x353550);
          cellG.fillRoundedRect(cx, cy, CELL, CELL, 6);
          cellG.lineStyle(1, 0x6a6aaa);
          cellG.strokeRoundedRect(cx, cy, CELL, CELL, 6);
          this.showItemTooltip(slot.itemId, cx + CELL + 4, cy, container.depth + 1);
        });
        cellG.on('pointerout', () => {
          cellG.clear();
          cellG.fillStyle(0x252538);
          cellG.fillRoundedRect(cx, cy, CELL, CELL, 6);
          cellG.lineStyle(1, 0x3a3a5a, 0.8);
          cellG.strokeRoundedRect(cx, cy, CELL, CELL, 6);
          this.hideItemTooltip();
        });
      } else {
        cellG.fillStyle(0x141420, 0.5);
        cellG.fillRoundedRect(cx, cy, CELL, CELL, 6);
        cellG.lineStyle(1, 0x222233, 0.4);
        cellG.strokeRoundedRect(cx, cy, CELL, CELL, 6);
        container.add(cellG);
      }
    });

    // Animate in
    container.setAlpha(0);
    container.x = panelX + 20;
    this.scene.tweens.add({
      targets: container,
      x: panelX,
      alpha: 1,
      duration: 200,
      ease: 'Power2',
    });
  }

  private makeTab(
    container: Phaser.GameObjects.Container,
    x: number, y: number, label: string, active: boolean, onClick: () => void
  ): Phaser.GameObjects.Text {
    const tab = this.scene.add.text(x, y, label, {
      fontSize: '11px',
      fontFamily: '"Courier New", monospace',
      color: active ? '#e0e0ff' : '#666688',
      letterSpacing: 2,
      backgroundColor: active ? '#252538' : 'transparent',
      padding: { x: 10, y: 4 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    tab.on('pointerdown', onClick);
    container.add(tab);
    return tab;
  }

  private tooltipContainer: Phaser.GameObjects.Container | null = null;

  private showItemTooltip(itemId: string, x: number, y: number, depth: number): void {
    this.hideItemTooltip();
    const itemDef = GameState.items.get(itemId);
    if (!itemDef) return;

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x0d0d1a, 0.97);
    bg.fillRoundedRect(0, 0, 180, 80, 8);
    bg.lineStyle(1, 0x444466);
    bg.strokeRoundedRect(0, 0, 180, 80, 8);

    const title = this.scene.add.text(90, 14, `${itemDef.icon} ${itemDef.name}`, {
      fontSize: '12px', color: '#e0e0ff',
    }).setOrigin(0.5);

    const price = this.scene.add.text(90, 34, `Base price: $${itemDef.basePrice}`, {
      fontSize: '10px', color: '#ffd700',
    }).setOrigin(0.5);

    const desc = this.scene.add.text(90, 52, itemDef.description, {
      fontSize: '9px', color: '#8888aa', wordWrap: { width: 160 }, align: 'center',
    }).setOrigin(0.5);

    this.tooltipContainer = this.scene.add.container(x, y, [bg, title, price, desc]);
    this.tooltipContainer.setDepth(depth + 10);

    if (this.container) this.container.add(this.tooltipContainer);
  }

  private hideItemTooltip(): void {
    if (this.tooltipContainer) {
      this.tooltipContainer.destroy();
      this.tooltipContainer = null;
    }
  }
}
