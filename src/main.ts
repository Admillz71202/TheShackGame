import Phaser from 'phaser';
import { BootScene } from '@scenes/BootScene';
import { PreloadScene } from '@scenes/PreloadScene';
import { MainMenuScene } from '@scenes/MainMenuScene';
import { BackyardScene } from '@scenes/BackyardScene';
import { StoreScene } from '@scenes/StoreScene';
import { UIScene } from '@scenes/UIScene';
import { ComputerUI } from '@ui/ComputerUI';
import { ProgressionSystem } from '@systems/ProgressionSystem';
import { SaveSystem } from '@systems/SaveSystem';
import { GameState } from '@systems/GameState';
import { EventBus, EVENTS } from '@utils/EventBus';

// ---- GAME CONFIG ----

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.WEBGL,
  width: 1280,
  height: 720,
  backgroundColor: '#0d0d1a',
  parent: 'game-container',
  antialias: false,         // Crisp pixel style
  pixelArt: true,
  roundPixels: true,
  scene: [
    BootScene,
    PreloadScene,
    MainMenuScene,
    BackyardScene,
    StoreScene,
    UIScene,
  ],
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1280,
    height: 720,
  },
  input: {
    mouse: { target: 'game-container' },
  },
  dom: {
    createContainer: false,
  },
};

// ---- BOOT ----

const game = new Phaser.Game(config);

// ---- COMPUTER UI ----
// Initialize after DOM is ready

let computerUI: ComputerUI | null = null;

function initComputerUI(): void {
  // ProgressionSystem only needs 'this.scene' for event wiring,
  // which we don't use from the computer UI perspective.
  // It operates on the shared GameState singleton.
  const prog = new ProgressionSystem({} as Phaser.Scene);
  computerUI = new ComputerUI(prog);

  // Wire save button in settings app
  (window as any).setGameSpeed = (speed: number) => {
    EventBus.emit('settings:set_day_speed', { speed });
    console.log(`Day speed set to ${speed}s/day`);
  };
}

// Wait for Phaser to boot, then init computer UI
game.events.on('ready', () => {
  initComputerUI();
  console.log('%c🏪 THE SHACK', 'color:#ffd700;font-size:24px;font-weight:bold');
  console.log('%cGame loaded. Happy farming!', 'color:#00ff88;font-size:14px');
});

// ---- GLOBAL ERROR HANDLING ----

window.addEventListener('error', (e) => {
  console.error('Game error:', e.error);
});

window.addEventListener('unhandledrejection', (e) => {
  console.error('Unhandled promise rejection:', e.reason);
});

// ---- KEYBOARD SHORTCUTS ----

window.addEventListener('keydown', (e: KeyboardEvent) => {
  // Esc to close computer
  if (e.key === 'Escape') {
    EventBus.emit(EVENTS.COMPUTER_CLOSED);
    document.getElementById('computer-overlay')?.classList.remove('visible');
  }

  // F5 to save (dev shortcut)
  if (e.key === 'F5') {
    e.preventDefault();
    SaveSystem.save().then(ok => {
      if (ok) console.log('Saved!');
    });
  }
});

export { game };
