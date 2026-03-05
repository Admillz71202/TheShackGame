import { GameState } from '@systems/GameState';
import { EventBus, EVENTS } from '@utils/EventBus';
import { formatMoney } from '@utils/helpers';

interface NotificationData {
  title: string;
  message: string;
  icon: string;
  duration: number;
  type?: string;
}

export class UIScene extends Phaser.Scene {
  private moneyText!: Phaser.GameObjects.Text;
  private dayText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private storeStatusText!: Phaser.GameObjects.Text;

  private xpBarBg!: Phaser.GameObjects.Graphics;
  private xpBar!: Phaser.GameObjects.Graphics;
  private xpText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;

  private notifContainer!: Phaser.GameObjects.Container;
  private notifications: Phaser.GameObjects.Container[] = [];

  private hudBg!: Phaser.GameObjects.Graphics;

  constructor() { super({ key: 'UI' }); }

  create(): void {
    const { width, height } = this.scale;

    this.createHUD(width, height);
    this.setupEventListeners();
  }

  private createHUD(w: number, h: number): void {
    // Top HUD bar
    this.hudBg = this.add.graphics();
    this.hudBg.fillStyle(0x0d0d1a, 0.9);
    this.hudBg.fillRect(0, 0, w, 30);
    this.hudBg.lineStyle(1, 0x333355);
    this.hudBg.lineBetween(0, 30, w, 30);

    // Money display
    const moneyBg = this.add.graphics();
    moneyBg.fillStyle(0x1a2a0a, 0.8);
    moneyBg.fillRoundedRect(8, 5, 130, 20, 4);
    this.moneyText = this.add.text(72, 15, `$${GameState.money.toFixed(2)}`, {
      fontSize: '13px',
      fontFamily: '"Courier New", monospace',
      color: '#00ff88',
    }).setOrigin(0.5);
    this.add.text(16, 15, '💰', { fontSize: '10px' }).setOrigin(0, 0.5);

    // Day/time
    const timeBg = this.add.graphics();
    timeBg.fillStyle(0x0a1a2a, 0.8);
    timeBg.fillRoundedRect(w / 2 - 90, 5, 180, 20, 4);
    this.dayText = this.add.text(w / 2 - 50, 15, `Day ${GameState.day}`, {
      fontSize: '12px',
      fontFamily: '"Courier New", monospace',
      color: '#aabbff',
    }).setOrigin(0.5);
    this.timeText = this.add.text(w / 2 + 50, 15, '6:40 AM', {
      fontSize: '12px',
      fontFamily: '"Courier New", monospace',
      color: '#ffddaa',
    }).setOrigin(0.5);

    // Store status
    this.storeStatusText = this.add.text(w / 2, 0, '', {
      fontSize: '10px',
      fontFamily: '"Courier New", monospace',
      color: '#00ff88',
    }).setOrigin(0.5, 0).setVisible(false);

    // Level + XP bar
    const xpAreaX = w - 220;
    const levelBg = this.add.graphics();
    levelBg.fillStyle(0x1a0a2a, 0.8);
    levelBg.fillRoundedRect(xpAreaX, 5, 210, 20, 4);

    this.levelText = this.add.text(xpAreaX + 10, 15, `Lv.${GameState.level}`, {
      fontSize: '11px',
      fontFamily: '"Courier New", monospace',
      color: '#ffd700',
    }).setOrigin(0, 0.5);

    this.xpBarBg = this.add.graphics();
    this.xpBarBg.fillStyle(0x1a1a1a, 0.6);
    this.xpBarBg.fillRoundedRect(xpAreaX + 50, 11, 140, 8, 4);

    this.xpBar = this.add.graphics();

    this.xpText = this.add.text(xpAreaX + 200, 15, '', {
      fontSize: '9px',
      color: '#8888aa',
    }).setOrigin(1, 0.5);

    this.updateXPBar();

    // Notification area (top-right)
    this.notifContainer = this.add.container(0, 0);
  }

  update(): void {
    this.moneyText.setText(`$${GameState.money.toFixed(2)}`);
    this.dayText.setText(`Day ${GameState.day}`);
    this.updateXPBar();
  }

  private updateXPBar(): void {
    const progress = GameState.getXPProgress();
    const xpAreaX = this.scale.width - 220;

    this.xpBar.clear();
    this.xpBar.fillStyle(0x7c6aff);
    this.xpBar.fillRoundedRect(xpAreaX + 50, 11, 140 * progress, 8, 4);

    this.levelText.setText(`Lv.${GameState.level}`);
    const needed = GameState.getXPForNextLevel();
    this.xpText.setText(needed ? `${GameState.xp}/${needed}` : 'MAX');
  }

  showXPGain(amount: number): void {
    const { width } = this.scale;
    const t = this.add.text(width - 60, 35, `+${amount} XP`, {
      fontSize: '12px',
      fontFamily: '"Courier New", monospace',
      color: '#b06aff',
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(0.5).setDepth(100);

    this.tweens.add({
      targets: t,
      y: 55,
      alpha: { from: 1, to: 0 },
      duration: 1500,
      onComplete: () => t.destroy(),
    });
  }

  private setupEventListeners(): void {
    EventBus.on(EVENTS.NOTIFICATION, (data: unknown) => {
      this.showNotification(data as NotificationData);
    });

    EventBus.on(EVENTS.TIME_CHANGED, (data: unknown) => {
      const { timeOfDay } = data as { timeOfDay: number };
      const totalMinutes = Math.floor(timeOfDay * 24 * 60);
      const hours = Math.floor(totalMinutes / 60) % 24;
      const minutes = totalMinutes % 60;
      const ampm = hours < 12 ? 'AM' : 'PM';
      const displayHour = hours % 12 === 0 ? 12 : hours % 12;
      this.timeText.setText(`${displayHour}:${String(minutes).padStart(2, '0')} ${ampm}`);
    });

    EventBus.on(EVENTS.DAY_STARTED, (data: unknown) => {
      const { day } = data as { day: number };
      this.dayText.setText(`Day ${day}`);
    });

    EventBus.on(EVENTS.MONEY_CHANGED, () => {
      this.moneyText.setText(`$${GameState.money.toFixed(2)}`);
      // Flash green/red
      const positive = GameState.money > 0;
      this.tweens.add({
        targets: this.moneyText,
        scaleX: { from: 1.2, to: 1 },
        scaleY: { from: 1.2, to: 1 },
        duration: 200,
      });
    });

    EventBus.on(EVENTS.STORE_OPENED, () => {
      this.storeStatusText.setText('🟢 OPEN').setVisible(true).setStyle({ color: '#00ff88' });
    });

    EventBus.on(EVENTS.STORE_CLOSED, () => {
      this.storeStatusText.setText('🔴 CLOSED').setVisible(true).setStyle({ color: '#ff6666' });
    });
  }

  private showNotification(data: NotificationData): void {
    const { width } = this.scale;
    const PW = 280, PH = 72;
    const x = width - PW - 8;
    const yStart = 40;
    const ySlot = this.notifications.length * (PH + 8);

    const container = this.add.container(x + PW, yStart + ySlot).setDepth(500);

    const bg = this.add.graphics();
    bg.fillStyle(0x252538, 0.96);
    bg.fillRoundedRect(0, 0, PW, PH, 10);
    bg.lineStyle(1, 0x444466, 0.8);
    bg.strokeRoundedRect(0, 0, PW, PH, 10);

    // Color accent for type
    if (data.type === 'levelup') {
      bg.lineStyle(2, 0xffd700);
      bg.strokeRoundedRect(0, 0, PW, PH, 10);
    }

    const icon = this.add.text(16, PH / 2, data.icon, { fontSize: '22px' }).setOrigin(0, 0.5);
    const title = this.add.text(50, PH / 2 - 10, data.title, {
      fontSize: '13px', fontFamily: '"Courier New", monospace', color: '#e0e0ff', fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    const msg = this.add.text(50, PH / 2 + 10, data.message, {
      fontSize: '11px', color: '#8888aa', wordWrap: { width: 200 },
    }).setOrigin(0, 0.5);

    container.add([bg, icon, title, msg]);

    // Slide in
    this.tweens.add({
      targets: container,
      x: { from: x + PW + 20, to: x },
      duration: 300,
      ease: 'Power2',
    });

    this.notifications.push(container);

    // Auto-dismiss
    this.time.delayedCall(data.duration ?? 3000, () => {
      this.tweens.add({
        targets: container,
        x: x + PW + 20,
        alpha: 0,
        duration: 300,
        ease: 'Power2',
        onComplete: () => {
          container.destroy();
          this.notifications = this.notifications.filter(n => n !== container);
          // Re-stack remaining notifications
          this.notifications.forEach((n, i) => {
            this.tweens.add({ targets: n, y: yStart + i * (PH + 8), duration: 200, ease: 'Power2' });
          });
        },
      });
    });
  }
}
