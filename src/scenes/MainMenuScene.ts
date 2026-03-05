import { GameState } from '@systems/GameState';
import { SaveSystem } from '@systems/SaveSystem';

export class MainMenuScene extends Phaser.Scene {
  private stars: Phaser.GameObjects.Graphics[] = [];
  private cloudLayer!: Phaser.GameObjects.Graphics;
  private menuContainer!: Phaser.GameObjects.Container;

  constructor() { super({ key: 'MainMenu' }); }

  create(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;

    this.createBackground(width, height);
    this.createStoreScene(width, height);
    this.createMenu(cx, cy);
    this.startAmbientAnimations();
  }

  private createBackground(w: number, h: number): void {
    // Sky gradient
    const sky = this.add.graphics();
    for (let i = 0; i < h; i++) {
      const t = i / h;
      const r = Math.round(13 + (30 - 13) * t);
      const g = Math.round(13 + (45 - 13) * t);
      const b = Math.round(30 + (80 - 30) * t);
      sky.fillStyle((r << 16) | (g << 8) | b);
      sky.fillRect(0, i, w, 1);
    }

    // Stars
    for (let i = 0; i < 80; i++) {
      const star = this.add.graphics();
      const x = Math.random() * w;
      const y = Math.random() * h * 0.7;
      const size = Math.random() * 2 + 0.5;
      star.fillStyle(0xffffff, 0.5 + Math.random() * 0.5);
      star.fillCircle(0, 0, size);
      star.setPosition(x, y);
      this.stars.push(star);

      this.tweens.add({
        targets: star,
        alpha: { from: 0.2, to: 0.9 },
        duration: 1500 + Math.random() * 2000,
        yoyo: true,
        repeat: -1,
        delay: Math.random() * 2000,
      });
    }
  }

  private createStoreScene(w: number, h: number): void {
    const ground = h * 0.65;

    // Ground
    const gr = this.add.graphics();
    gr.fillStyle(0x2a4a2a);
    gr.fillRect(0, ground, w, h - ground);
    gr.fillStyle(0x3a5a3a);
    for (let x = 0; x < w; x += 40) {
      gr.fillRect(x, ground, 20, 8);
    }

    // The Shack building silhouette
    const buildX = w * 0.5 - 180;
    const buildY = ground - 200;
    const buildW = 360;
    const buildH = 200;

    // Building body
    const building = this.add.graphics();
    building.fillStyle(0x5a4a30);
    building.fillRect(buildX, buildY, buildW, buildH);

    // Roof
    building.fillStyle(0x4a3a20);
    building.fillTriangle(
      buildX - 20, buildY,
      buildX + buildW / 2, buildY - 80,
      buildX + buildW + 20, buildY
    );

    // Windows
    building.fillStyle(0xfff8c0, 0.8);
    building.fillRect(buildX + 30, buildY + 40, 60, 50);
    building.fillRect(buildX + buildW - 90, buildY + 40, 60, 50);

    // Window glow
    const glow = this.add.graphics();
    glow.fillStyle(0xfff0a0, 0.15);
    glow.fillRect(buildX + 20, buildY + 30, 90, 80);
    glow.fillRect(buildX + buildW - 110, buildY + 30, 90, 80);

    // Door
    building.fillStyle(0x3a2a10);
    building.fillRect(buildX + buildW / 2 - 25, buildY + buildH - 70, 50, 70);
    building.fillStyle(0xffd700, 0.8);
    building.fillCircle(buildX + buildW / 2 + 15, buildY + buildH - 35, 4);

    // Sign
    const signX = buildX + buildW / 2 - 80;
    const signY = buildY - 30;
    building.fillStyle(0x8B4513);
    building.fillRoundedRect(signX, signY, 160, 40, 6);
    building.lineStyle(2, 0xffd700);
    building.strokeRoundedRect(signX, signY, 160, 40, 6);

    this.add.text(buildX + buildW / 2, signY + 20, 'THE SHACK', {
      fontSize: '18px',
      fontFamily: 'Georgia, serif',
      color: '#ffd700',
      stroke: '#4a2a00',
      strokeThickness: 2,
    }).setOrigin(0.5);

    // Trees
    const drawTree = (x: number, y: number, size: number) => {
      const tree = this.add.graphics();
      tree.fillStyle(0x3a6a2a);
      tree.fillTriangle(x, y - size, x - size * 0.7, y, x + size * 0.7, y);
      tree.fillTriangle(x, y - size * 1.3, x - size * 0.5, y - size * 0.3, x + size * 0.5, y - size * 0.3);
      tree.fillStyle(0x5a3a1a);
      tree.fillRect(x - 8, y, 16, 30);
    };

    drawTree(buildX - 60, ground, 45);
    drawTree(buildX - 120, ground, 38);
    drawTree(buildX + buildW + 60, ground, 50);
    drawTree(buildX + buildW + 130, ground, 35);
  }

  private createMenu(cx: number, cy: number): void {
    const { height } = this.scale;

    // Main menu panel
    const panelW = 340;
    const panelH = 380;
    const panelX = cx - panelW / 2;
    const panelY = height - panelH - 40;

    const panel = this.add.graphics();
    panel.fillStyle(0x0d0d1a, 0.9);
    panel.fillRoundedRect(panelX, panelY, panelW, panelH, 16);
    panel.lineStyle(1, 0x333366, 0.8);
    panel.strokeRoundedRect(panelX, panelY, panelW, panelH, 16);

    // Title
    this.add.text(cx, panelY + 30, 'THE SHACK', {
      fontSize: '32px',
      fontFamily: 'Georgia, serif',
      color: '#e8d5a0',
      stroke: '#0d0d1a',
      strokeThickness: 4,
    }).setOrigin(0.5);

    this.add.text(cx, panelY + 65, 'FARM · CRAFT · SELL', {
      fontSize: '11px',
      fontFamily: '"Courier New", monospace',
      color: '#6a6a8a',
      letterSpacing: 4,
    }).setOrigin(0.5);

    // Buttons
    const btnY = panelY + 110;
    const btnSpacing = 62;

    this.createMenuButton(cx, btnY, 'NEW GAME', 0x2a5a2a, 0x50cc50, () => this.newGame());
    this.createMenuButton(cx, btnY + btnSpacing, 'CONTINUE', 0x2a3a6a, 0x5080cc, () => this.continueGame());
    this.createMenuButton(cx, btnY + btnSpacing * 2, 'LOAD GAME', 0x3a3a4a, 0x888888, () => this.loadGame());
    this.createMenuButton(cx, btnY + btnSpacing * 3, 'SETTINGS', 0x3a3a4a, 0x888888, () => this.openSettings());

    // Version text
    this.add.text(cx, panelY + panelH - 20, 'v0.1.0 — Early Access', {
      fontSize: '10px',
      color: '#333355',
    }).setOrigin(0.5);

    // Animate panel in
    panel.setAlpha(0);
    this.tweens.add({ targets: panel, alpha: 1, duration: 600, delay: 200 });
  }

  private createMenuButton(
    x: number, y: number,
    label: string,
    bgColor: number,
    borderColor: number,
    onClick: () => void
  ): Phaser.GameObjects.Container {
    const bw = 280, bh = 48;
    const container = this.add.container(x, y);

    const bg = this.add.graphics();
    bg.fillStyle(bgColor);
    bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);
    bg.lineStyle(2, borderColor, 0.8);
    bg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);

    const text = this.add.text(0, 0, label, {
      fontSize: '16px',
      fontFamily: '"Courier New", monospace',
      color: '#ffffff',
      letterSpacing: 3,
    }).setOrigin(0.5);

    container.add([bg, text]);
    container.setSize(bw, bh);
    container.setInteractive({ useHandCursor: true });

    container.on('pointerover', () => {
      bg.clear();
      bg.fillStyle(Phaser.Display.Color.GetColor32(
        ((bgColor >> 16) & 0xff) + 30,
        ((bgColor >> 8) & 0xff) + 30,
        (bgColor & 0xff) + 30,
        255
      ) >>> 0);
      bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);
      bg.lineStyle(2, borderColor);
      bg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);
      this.tweens.add({ targets: container, scaleX: 1.02, scaleY: 1.02, duration: 100 });
    });

    container.on('pointerout', () => {
      bg.clear();
      bg.fillStyle(bgColor);
      bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);
      bg.lineStyle(2, borderColor, 0.8);
      bg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 8);
      this.tweens.add({ targets: container, scaleX: 1, scaleY: 1, duration: 100 });
    });

    container.on('pointerdown', () => {
      this.tweens.add({ targets: container, scaleX: 0.97, scaleY: 0.97, duration: 80, yoyo: true, onComplete: onClick });
    });

    return container;
  }

  private startAmbientAnimations(): void {
    // Floating dust particles
    this.time.addEvent({
      delay: 800,
      repeat: -1,
      callback: () => {
        const { width, height } = this.scale;
        const particle = this.add.graphics();
        const x = Math.random() * width;
        const y = height * 0.4 + Math.random() * height * 0.4;
        particle.fillStyle(0xfff8c0, 0.3);
        particle.fillCircle(0, 0, Math.random() * 2 + 1);
        particle.setPosition(x, y);
        this.tweens.add({
          targets: particle,
          y: y - 60 - Math.random() * 60,
          x: x + (Math.random() - 0.5) * 40,
          alpha: { from: 0.3, to: 0 },
          duration: 3000 + Math.random() * 2000,
          onComplete: () => particle.destroy(),
        });
      },
    });
  }

  private newGame(): void {
    GameState.reset();
    this.scene.stop('UI');
    this.scene.start('Backyard');
    this.scene.launch('UI');
  }

  private async continueGame(): Promise<void> {
    const loaded = await SaveSystem.load(1);
    if (loaded) {
      this.scene.stop('UI');
      this.scene.start('Backyard');
      this.scene.launch('UI');
    } else {
      this.newGame();
    }
  }

  private loadGame(): void {
    // Could open load slot selector - for now same as continue
    this.continueGame();
  }

  private openSettings(): void {
    // TODO: settings panel
  }
}
