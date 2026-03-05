import { GameState } from './GameState';
import { EventBus, EVENTS } from '@utils/EventBus';

export class TimeSystem {
  private scene: Phaser.Scene;
  private realSecondsPerGameDay: number = 600; // 10 real minutes = 1 game day
  private paused: boolean = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  update(deltaMs: number): void {
    if (this.paused) return;

    const deltaSeconds = deltaMs / 1000;
    const prevTime = GameState.timeOfDay;
    const dayProgress = deltaSeconds / this.realSecondsPerGameDay;

    GameState.timeOfDay = (GameState.timeOfDay + dayProgress) % 1.0;

    // Emit time changed
    EventBus.emit(EVENTS.TIME_CHANGED, {
      timeOfDay: GameState.timeOfDay,
      day: GameState.day,
      formatted: this.getFormattedTime(),
    });

    // Check store open/close
    const openTime = GameState.storeOpenTime;
    const closeTime = GameState.storeCloseTime;

    if (!GameState.isStoreOpen && prevTime < openTime && GameState.timeOfDay >= openTime) {
      GameState.isStoreOpen = true;
      EventBus.emit(EVENTS.STORE_OPENED);
      EventBus.emit(EVENTS.NOTIFICATION, {
        title: 'Store Open!',
        message: 'Customers are coming in.',
        icon: '🏪',
        duration: 3000,
      });
    }

    if (GameState.isStoreOpen && prevTime < closeTime && GameState.timeOfDay >= closeTime) {
      GameState.isStoreOpen = false;
      EventBus.emit(EVENTS.STORE_CLOSED);
      this.endOfDay();
    }

    // Midnight rollover
    if (prevTime > 0.95 && GameState.timeOfDay < 0.05) {
      this.newDay();
    }
  }

  private endOfDay(): void {
    // Record daily stats
    GameState.dailySales.push({
      day: GameState.day,
      revenue: GameState.todaySales,
      unitsSold: GameState.todayUnits,
      customersServed: GameState.todayCustomers,
      topItem: 'tomato_sauce', // TODO: track properly
    });
    if (GameState.dailySales.length > 30) GameState.dailySales.shift();

    // Pay staff wages
    let totalWages = 0;
    GameState.hiredStaff.forEach(staff => {
      if (staff.hired) totalWages += staff.wage;
    });

    if (totalWages > 0) {
      GameState.money -= totalWages;
      EventBus.emit(EVENTS.MONEY_CHANGED, { amount: -totalWages, reason: 'wages' });
      EventBus.emit(EVENTS.NOTIFICATION, {
        title: 'Staff Paid',
        message: `$${totalWages} in daily wages paid.`,
        icon: '💼',
        duration: 3000,
      });
    }

    EventBus.emit(EVENTS.NOTIFICATION, {
      title: 'Store Closed',
      message: `Day ${GameState.day} done. Revenue: $${GameState.todaySales.toFixed(0)}`,
      icon: '🌙',
      duration: 5000,
    });
  }

  private newDay(): void {
    GameState.day++;
    GameState.todaySales = 0;
    GameState.todayUnits = 0;
    GameState.todayCustomers = 0;
    EventBus.emit(EVENTS.DAY_STARTED, { day: GameState.day });
  }

  getFormattedTime(): string {
    const t = GameState.timeOfDay;
    const totalMinutes = Math.floor(t * 24 * 60);
    const hours = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    const ampm = hours < 12 ? 'AM' : 'PM';
    const displayHour = hours % 12 === 0 ? 12 : hours % 12;
    return `${displayHour}:${String(minutes).padStart(2, '0')} ${ampm}`;
  }

  getSkyColor(): number {
    const t = GameState.timeOfDay;
    // Night: 0..0.25, Dawn: 0.25..0.32, Day: 0.32..0.7, Dusk: 0.7..0.8, Night: 0.8..1
    if (t < 0.25) return 0x0d1b2a;
    if (t < 0.32) {
      const p = (t - 0.25) / 0.07;
      return lerpColor(0x0d1b2a, 0xff7043, p);
    }
    if (t < 0.7) {
      const p = (t - 0.32) / 0.38;
      return lerpColor(0xff7043, 0x87ceeb, Math.min(p * 2, 1));
    }
    if (t < 0.8) {
      const p = (t - 0.7) / 0.1;
      return lerpColor(0x87ceeb, 0xff4500, p);
    }
    return lerpColor(0xff4500, 0x0d1b2a, (t - 0.8) / 0.2);
  }

  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; }
  isPaused(): boolean { return this.paused; }

  setSpeed(realSecondsPerDay: number): void {
    this.realSecondsPerGameDay = realSecondsPerDay;
  }
}

function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const blue = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | blue;
}
