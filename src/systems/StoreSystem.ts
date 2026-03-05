import { GameState, ShelfState } from './GameState';
import { EventBus, EVENTS } from '@utils/EventBus';

export interface PurchaseResult {
  success: boolean;
  itemId: string;
  amount: number;
  price: number;
  reason?: string;
}

export class StoreSystem {
  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Stock an item from inventory/storage onto a shelf slot. */
  stockShelf(shelfId: string, slotIndex: number, itemId: string, amount: number): boolean {
    const shelf = GameState.shelves.find(s => s.id === shelfId);
    if (!shelf || shelf.locked) return false;

    const slot = shelf.slots[slotIndex];
    if (!slot) return false;

    // Can't mix items in same slot
    if (slot.itemId && slot.itemId !== itemId) return false;

    const available = GameState.countAll(itemId);
    const toAdd = Math.min(amount, available, slot.maxCapacity - slot.amount);
    if (toAdd <= 0) return false;

    // Remove from storage first, then inventory
    let needed = toAdd;
    const fromStorage = Math.min(needed, GameState.countStorage(itemId));
    if (fromStorage > 0) {
      GameState.removeFromStorage(itemId, fromStorage);
      needed -= fromStorage;
    }
    if (needed > 0) {
      GameState.removeFromInventory(itemId, needed);
    }

    slot.itemId = itemId;
    slot.amount += toAdd;

    // Auto-price if not set
    if (slot.price <= 0) {
      const itemDef = GameState.items.get(itemId);
      slot.price = itemDef ? Math.round(itemDef.basePrice * 1.4) : 5;
    }

    EventBus.emit(EVENTS.SHELF_STOCKED, { shelfId, slotIndex, itemId, amount: toAdd });
    EventBus.emit(EVENTS.STORAGE_CHANGED);
    return true;
  }

  /** Remove items from shelf back to storage. */
  unstockShelf(shelfId: string, slotIndex: number, amount: number): boolean {
    const shelf = GameState.shelves.find(s => s.id === shelfId);
    if (!shelf) return false;

    const slot = shelf.slots[slotIndex];
    if (!slot || !slot.itemId || slot.amount <= 0) return false;

    const toRemove = Math.min(amount, slot.amount);
    slot.amount -= toRemove;
    GameState.addToStorage(slot.itemId, toRemove);

    if (slot.amount <= 0) {
      slot.itemId = null;
      slot.amount = 0;
    }

    EventBus.emit(EVENTS.STORAGE_CHANGED);
    return true;
  }

  /** Set price for a shelf slot. */
  setPrice(shelfId: string, slotIndex: number, price: number): void {
    const shelf = GameState.shelves.find(s => s.id === shelfId);
    if (!shelf) return;

    const slot = shelf.slots[slotIndex];
    if (!slot) return;

    slot.price = Math.max(0, price);
    EventBus.emit(EVENTS.PRICE_CHANGED, { shelfId, slotIndex, price });
  }

  /** Customer tries to purchase an item. Returns purchase result. */
  customerBuy(itemId: string, maxBudget: number, priceToleranceMultiplier: number): PurchaseResult {
    if (!GameState.isStoreOpen) {
      return { success: false, itemId, amount: 0, price: 0, reason: 'Store is closed' };
    }

    // Find the item on shelves
    for (const shelf of GameState.shelves) {
      if (shelf.locked) continue;
      for (let i = 0; i < shelf.slots.length; i++) {
        const slot = shelf.slots[i];
        if (!slot.itemId || slot.itemId !== itemId || slot.amount <= 0) continue;

        const itemDef = GameState.items.get(itemId);
        const basePrice = itemDef?.basePrice ?? 5;
        const fairPrice = basePrice * 1.4;
        const maxPayablePrice = fairPrice * priceToleranceMultiplier;

        if (slot.price > maxBudget) {
          return { success: false, itemId, amount: 0, price: slot.price, reason: 'Over budget' };
        }
        if (slot.price > maxPayablePrice) {
          return { success: false, itemId, amount: 0, price: slot.price, reason: 'Too expensive' };
        }

        // Purchase!
        slot.amount--;
        if (slot.amount <= 0) {
          slot.amount = 0;
          // Keep itemId so we know what was there (for restocking indicator)
          EventBus.emit(EVENTS.SHELF_DEPLETED, { shelfId: shelf.id, slotIndex: i, itemId });
        }

        const revenue = slot.price;
        GameState.money += revenue;
        GameState.totalSales += revenue;
        GameState.todaySales += revenue;
        GameState.todayUnits++;

        EventBus.emit(EVENTS.SALE_MADE, { itemId, price: revenue, shelfId: shelf.id });
        EventBus.emit(EVENTS.MONEY_CHANGED, { amount: revenue, reason: 'sale' });

        return { success: true, itemId, amount: 1, price: revenue };
      }
    }

    return { success: false, itemId, amount: 0, price: 0, reason: 'Out of stock' };
  }

  /** Find substitutes for an item if out of stock. */
  findSubstitute(itemId: string, categories: string[]): string | null {
    const targetDef = GameState.items.get(itemId);
    if (!targetDef) return null;

    for (const shelf of GameState.shelves) {
      if (shelf.locked) continue;
      for (const slot of shelf.slots) {
        if (!slot.itemId || slot.amount <= 0 || slot.itemId === itemId) continue;
        const itemDef = GameState.items.get(slot.itemId);
        if (itemDef && categories.includes(itemDef.category)) return slot.itemId;
      }
    }
    return null;
  }

  /** Check what items are available on shelves. */
  getAvailableItems(): string[] {
    const items: string[] = [];
    for (const shelf of GameState.shelves) {
      if (shelf.locked) continue;
      for (const slot of shelf.slots) {
        if (slot.itemId && slot.amount > 0 && !items.includes(slot.itemId)) {
          items.push(slot.itemId);
        }
      }
    }
    return items;
  }

  addShelf(shelfData: ShelfState): void {
    GameState.shelves.push(shelfData);
  }

  unlockShelf(shelfId: string): void {
    const shelf = GameState.shelves.find(s => s.id === shelfId);
    if (shelf) shelf.locked = false;
  }

  getTotalShelfCapacity(): number {
    return GameState.shelves
      .filter(s => !s.locked)
      .reduce((total, shelf) => total + shelf.slots.reduce((a, sl) => a + sl.maxCapacity, 0), 0);
  }

  getTotalItemsOnShelf(): number {
    return GameState.shelves
      .filter(s => !s.locked)
      .reduce((total, shelf) => total + shelf.slots.reduce((a, sl) => a + sl.amount, 0), 0);
  }
}
