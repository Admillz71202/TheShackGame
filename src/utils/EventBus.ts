type EventHandler = (...args: unknown[]) => void;

class EventBusClass {
  private listeners: Map<string, Set<EventHandler>> = new Map();

  on(event: string, handler: EventHandler): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(handler);
    return () => this.off(event, handler);
  }

  once(event: string, handler: EventHandler): void {
    const wrapper: EventHandler = (...args) => {
      handler(...args);
      this.off(event, wrapper);
    };
    this.on(event, wrapper);
  }

  off(event: string, handler: EventHandler): void {
    this.listeners.get(event)?.delete(handler);
  }

  emit(event: string, ...args: unknown[]): void {
    this.listeners.get(event)?.forEach(h => {
      try { h(...args); } catch (e) { console.error(`EventBus error on '${event}':`, e); }
    });
  }

  clear(event?: string): void {
    if (event) this.listeners.delete(event);
    else this.listeners.clear();
  }
}

export const EventBus = new EventBusClass();

// Typed event constants
export const EVENTS = {
  // Time
  DAY_STARTED: 'day:started',
  DAY_ENDED: 'day:ended',
  TIME_CHANGED: 'time:changed',
  STORE_OPENED: 'store:opened',
  STORE_CLOSED: 'store:closed',

  // Economy
  MONEY_CHANGED: 'economy:money_changed',
  SALE_MADE: 'economy:sale_made',
  PURCHASE_MADE: 'economy:purchase_made',

  // Inventory
  INVENTORY_CHANGED: 'inventory:changed',
  STORAGE_CHANGED: 'storage:changed',

  // Crops
  CROP_PLANTED: 'crop:planted',
  CROP_GREW: 'crop:grew',
  CROP_HARVESTED: 'crop:harvested',
  CROP_READY: 'crop:ready',

  // Crafting
  CRAFT_STARTED: 'craft:started',
  CRAFT_COMPLETED: 'craft:completed',
  CRAFT_FAILED: 'craft:failed',

  // NPC
  CUSTOMER_ENTERED: 'npc:customer_entered',
  CUSTOMER_BOUGHT: 'npc:customer_bought',
  CUSTOMER_LEFT: 'npc:customer_left',

  // Store
  SHELF_STOCKED: 'store:shelf_stocked',
  SHELF_DEPLETED: 'store:shelf_depleted',
  PRICE_CHANGED: 'store:price_changed',

  // Progression
  XP_GAINED: 'progression:xp_gained',
  LEVEL_UP: 'progression:level_up',
  UNLOCK_ACHIEVED: 'progression:unlock',
  UPGRADE_PURCHASED: 'progression:upgrade_purchased',

  // UI
  SCENE_TRANSITION: 'ui:scene_transition',
  NOTIFICATION: 'ui:notification',
  COMPUTER_OPENED: 'ui:computer_opened',
  COMPUTER_CLOSED: 'ui:computer_closed',
  PANEL_OPENED: 'ui:panel_opened',
  PANEL_CLOSED: 'ui:panel_closed',

  // Save
  GAME_SAVED: 'save:saved',
  GAME_LOADED: 'save:loaded',
};
