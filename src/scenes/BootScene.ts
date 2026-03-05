export class BootScene extends Phaser.Scene {
  constructor() { super({ key: 'Boot' }); }

  preload(): void {
    // Create all needed textures programmatically
    this.createTextures();
  }

  private createTextures(): void {
    // We build all "sprites" from graphics so no external assets are required

    // Crop stage textures
    this.makeTexture('crop_seed', 8, 8, g => {
      g.fillStyle(0x8B4513); g.fillRect(2, 5, 4, 3);
      g.fillStyle(0x6B8E23); g.fillEllipse(4, 4, 5, 6);
    });

    this.makeTexture('crop_sprout', 12, 16, g => {
      g.fillStyle(0x4a7c2a); g.fillRect(5, 8, 2, 8);
      g.fillStyle(0x5a9c3a); g.fillEllipse(4, 5, 8, 8);
    });

    this.makeTexture('crop_growing', 16, 20, g => {
      g.fillStyle(0x4a7c2a); g.fillRect(6, 10, 3, 10);
      g.fillStyle(0x5a9c3a); g.fillEllipse(8, 6, 12, 12);
      g.fillStyle(0x7ac23a); g.fillEllipse(5, 8, 6, 6); g.fillEllipse(11, 8, 6, 6);
    });

    this.makeTexture('crop_mature_tomato', 20, 22, g => {
      g.fillStyle(0x3a6c1a); g.fillRect(8, 10, 4, 12);
      g.fillStyle(0x4a8c2a); g.fillEllipse(10, 7, 16, 14);
      g.fillStyle(0xff4444); g.fillCircle(6, 14, 4); g.fillCircle(14, 14, 4); g.fillCircle(10, 17, 4);
      g.fillStyle(0xff6666); g.fillCircle(6, 12, 2); g.fillCircle(14, 12, 2);
    });

    this.makeTexture('crop_mature_potato', 20, 22, g => {
      g.fillStyle(0x3a6c1a); g.fillRect(8, 8, 4, 8);
      g.fillStyle(0x5a8c2a); g.fillEllipse(10, 6, 14, 10);
      g.fillStyle(0xc8a060); g.fillEllipse(8, 16, 8, 6); g.fillEllipse(13, 15, 7, 5);
    });

    this.makeTexture('crop_mature_corn', 20, 28, g => {
      g.fillStyle(0x4a8c2a); g.fillRect(8, 0, 4, 28);
      g.fillStyle(0x6aac3a); g.fillEllipse(6, 10, 8, 20); g.fillEllipse(14, 10, 8, 20);
      g.fillStyle(0xffd700); g.fillRect(7, 8, 6, 14);
      g.fillStyle(0xffaa00); for (let i = 0; i < 6; i++) g.fillRect(7, 9 + i * 2, 6, 1);
    });

    this.makeTexture('crop_mature_strawberry', 18, 20, g => {
      g.fillStyle(0x3a8c1a); g.fillRect(8, 0, 3, 8);
      g.fillStyle(0x5aac2a); g.fillEllipse(5, 6, 10, 8); g.fillEllipse(13, 6, 10, 8);
      g.fillStyle(0xff2244); g.fillTriangle(9, 7, 0, 20, 18, 20);
      g.fillStyle(0xff4466); g.fillCircle(9, 14, 3);
      g.fillStyle(0xffff00); for (let i = 0; i < 5; i++) g.fillCircle(5 + i*3, 12 + Math.abs(i-2)*2, 1);
    });

    // UI button texture
    this.makeTexture('btn_green', 180, 48, g => {
      g.fillStyle(0x2a7a2a); g.fillRoundedRect(2, 2, 176, 44, 8);
      g.fillStyle(0x3aaa3a); g.fillRoundedRect(2, 2, 176, 22, 8);
      g.lineStyle(2, 0x50cc50); g.strokeRoundedRect(2, 2, 176, 44, 8);
    });

    this.makeTexture('btn_dark', 180, 48, g => {
      g.fillStyle(0x1a1a3a); g.fillRoundedRect(2, 2, 176, 44, 8);
      g.lineStyle(1, 0x333366); g.strokeRoundedRect(2, 2, 176, 44, 8);
    });

    // Panel background
    this.makeTexture('panel_bg', 400, 500, g => {
      g.fillStyle(0x1c1c2e, 0.97); g.fillRoundedRect(0, 0, 400, 500, 16);
      g.lineStyle(1, 0x333366); g.strokeRoundedRect(0, 0, 400, 500, 16);
    });

    // Notification background
    this.makeTexture('notif_bg', 280, 70, g => {
      g.fillStyle(0x252538, 0.95); g.fillRoundedRect(0, 0, 280, 70, 10);
      g.lineStyle(1, 0x444466); g.strokeRoundedRect(0, 0, 280, 70, 10);
    });
  }

  private makeTexture(key: string, w: number, h: number, drawFn: (g: Phaser.GameObjects.Graphics) => void): void {
    if (this.textures.exists(key)) return;
    const g = this.add.graphics();
    drawFn(g);
    g.generateTexture(key, w, h);
    g.destroy();
  }

  create(): void {
    this.scene.start('Preload');
  }
}
