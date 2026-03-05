export class PreloadScene extends Phaser.Scene {
  private progressBar!: Phaser.GameObjects.Graphics;
  private progressBg!: Phaser.GameObjects.Graphics;

  constructor() { super({ key: 'Preload' }); }

  create(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;

    // Dark background
    this.add.rectangle(cx, cy, width, height, 0x0d0d1a);

    // Logo text
    const logo = this.add.text(cx, cy - 80, 'THE SHACK', {
      fontSize: '52px',
      fontFamily: 'Georgia, serif',
      color: '#e8d5a0',
      stroke: '#0d0d1a',
      strokeThickness: 4,
    }).setOrigin(0.5);

    const sub = this.add.text(cx, cy - 30, 'FARM · CRAFT · SELL', {
      fontSize: '14px',
      fontFamily: '"Courier New", monospace',
      color: '#6a6a8a',
      letterSpacing: 6,
    }).setOrigin(0.5);

    // Animated dots
    this.add.text(cx, cy + 10, '...', {
      fontSize: '16px',
      color: '#4a4a7a',
    }).setOrigin(0.5);

    // Progress bar background
    this.progressBg = this.add.graphics();
    this.progressBg.fillStyle(0x1a1a3a);
    this.progressBg.fillRoundedRect(cx - 180, cy + 60, 360, 10, 5);

    this.progressBar = this.add.graphics();

    // Tween logo in
    this.tweens.add({
      targets: logo,
      y: cy - 90,
      alpha: { from: 0, to: 1 },
      duration: 800,
      ease: 'Power2',
    });
    this.tweens.add({
      targets: sub,
      alpha: { from: 0, to: 1 },
      duration: 800,
      delay: 400,
      ease: 'Power2',
    });

    // Simulate progress (everything is generated, no real loading needed)
    let progress = 0;
    const timer = this.time.addEvent({
      delay: 20,
      repeat: 50,
      callback: () => {
        progress += 0.02;
        this.updateProgress(progress, cx, cy);
        if (progress >= 1) {
          timer.remove();
          this.time.delayedCall(200, () => this.scene.start('MainMenu'));
        }
      },
    });
  }

  private updateProgress(progress: number, cx: number, cy: number): void {
    const barW = 360 * progress;
    this.progressBar.clear();
    this.progressBar.fillStyle(0x7c6aff);
    this.progressBar.fillRoundedRect(cx - 180, cy + 60, barW, 10, 5);
  }
}
