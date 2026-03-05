import { GameState, CustomerTypeDef } from './GameState';
import { StoreSystem } from './StoreSystem';
import { EventBus, EVENTS } from '@utils/EventBus';
import { randInt, randFloat, weightedRandom, pickRandom } from '@utils/helpers';

export interface CustomerState {
  id: string;
  typeId: string;
  typeDef: CustomerTypeDef;
  state: 'entering' | 'browsing' | 'checkout' | 'leaving' | 'gone';
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  budget: number;
  shoppingList: string[];
  purchasedItems: string[];
  satisfaction: number;
  totalSpent: number;
  browseTimer: number;
  checkoutTimer: number;
  waitTimer: number;
  currentShelfIndex: number;
}

// Waypoints in store scene (set externally)
let storeWaypoints = {
  entrance: { x: 640, y: 600 },
  checkout: { x: 900, y: 300 },
  exit: { x: 640, y: 650 },
  shelves: [] as Array<{ x: number; y: number }>,
};

export function setStoreWaypoints(wp: typeof storeWaypoints): void {
  storeWaypoints = wp;
}

export class NPCSystem {
  private scene: Phaser.Scene;
  private storeSystem: StoreSystem;
  customers: CustomerState[] = [];

  private spawnTimer: number = 0;
  private baseSpawnInterval: number = 15; // seconds between spawns when open
  private maxCustomers: number = 8;

  constructor(scene: Phaser.Scene, storeSystem: StoreSystem) {
    this.scene = scene;
    this.storeSystem = storeSystem;
  }

  update(deltaMs: number): void {
    if (!GameState.isStoreOpen) {
      // Clear customers when store closes
      if (this.customers.length > 0 && this.customers.every(c => c.state !== 'gone')) {
        for (const c of this.customers) {
          if (c.state !== 'leaving' && c.state !== 'gone') {
            c.state = 'leaving';
            c.targetX = storeWaypoints.exit.x;
            c.targetY = storeWaypoints.exit.y;
          }
        }
      }
    }

    const deltaSeconds = deltaMs / 1000;

    // Spawn new customers
    if (GameState.isStoreOpen && this.customers.length < this.maxCustomers) {
      this.spawnTimer -= deltaSeconds;
      if (this.spawnTimer <= 0) {
        this.spawnCustomer();
        const signBonus = 1 - Math.min(GameState.signCount * 0.05, 0.3);
        this.spawnTimer = this.baseSpawnInterval * signBonus * (0.7 + Math.random() * 0.6);
      }
    }

    // Update each customer
    for (const customer of this.customers) {
      this.updateCustomer(customer, deltaSeconds);
    }

    // Remove gone customers
    this.customers = this.customers.filter(c => c.state !== 'gone');
  }

  private updateCustomer(c: CustomerState, dt: number): void {
    // Move toward target
    const dx = c.targetX - c.x;
    const dy = c.targetY - c.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const speed = c.typeDef.walkSpeed;

    if (dist > 4) {
      c.x += (dx / dist) * speed * dt;
      c.y += (dy / dist) * speed * dt;
      return; // Still moving
    }

    // Reached target — execute state behavior
    switch (c.state) {
      case 'entering':
        this.startBrowsing(c);
        break;

      case 'browsing':
        c.browseTimer -= dt;
        if (c.browseTimer <= 0) {
          this.processBrowse(c);
        }
        break;

      case 'checkout':
        c.checkoutTimer -= dt;
        if (c.checkoutTimer <= 0) {
          this.finishCheckout(c);
        }
        break;

      case 'leaving':
        c.state = 'gone';
        GameState.todayCustomers++;
        EventBus.emit(EVENTS.CUSTOMER_LEFT, {
          customerId: c.id,
          satisfaction: c.satisfaction,
          totalSpent: c.totalSpent,
          itemsBought: c.purchasedItems.length,
        });
        // Update reputation
        const repChange = (c.satisfaction - 50) * 0.1;
        GameState.reputation = Math.max(0, Math.min(100, GameState.reputation + repChange));
        break;
    }
  }

  private startBrowsing(c: CustomerState): void {
    c.state = 'browsing';

    // Pick a shelf to go to
    const shelves = storeWaypoints.shelves;
    if (shelves.length === 0) {
      this.goToCheckout(c);
      return;
    }

    c.currentShelfIndex = c.currentShelfIndex < shelves.length - 1
      ? c.currentShelfIndex + 1
      : -1;

    if (c.currentShelfIndex === -1 || c.shoppingList.length === 0) {
      this.goToCheckout(c);
      return;
    }

    const targetShelf = shelves[c.currentShelfIndex % shelves.length];
    c.targetX = targetShelf.x + randInt(-20, 20);
    c.targetY = targetShelf.y + randInt(-10, 10);
    c.browseTimer = c.typeDef.browseTimeSeconds + randFloat(-0.5, 1.0);
  }

  private processBrowse(c: CustomerState): void {
    const available = this.storeSystem.getAvailableItems();

    // Try to buy items from shopping list
    const toBuy = [...c.shoppingList];
    for (const itemId of toBuy) {
      if (c.totalSpent >= c.budget) break;
      if (!available.includes(itemId)) {
        // Try substitute
        const itemDef = GameState.items.get(itemId);
        const categories = itemDef ? [itemDef.category] : [];
        const sub = this.storeSystem.findSubstitute(itemId, categories);
        if (sub) {
          const result = this.storeSystem.customerBuy(sub, c.budget - c.totalSpent, c.typeDef.priceToleranceMultiplier);
          if (result.success) {
            c.purchasedItems.push(sub);
            c.totalSpent += result.price;
            c.satisfaction += 5; // substitution satisfaction
          } else {
            c.satisfaction -= 10;
          }
        } else {
          c.satisfaction -= 10;
        }
        c.shoppingList = c.shoppingList.filter(i => i !== itemId);
        continue;
      }

      const result = this.storeSystem.customerBuy(itemId, c.budget - c.totalSpent, c.typeDef.priceToleranceMultiplier);
      if (result.success) {
        c.purchasedItems.push(itemId);
        c.totalSpent += result.price;
        c.satisfaction += 15;
        c.shoppingList = c.shoppingList.filter(i => i !== itemId);

        EventBus.emit(EVENTS.CUSTOMER_BOUGHT, {
          customerId: c.id,
          itemId: itemId,
          price: result.price,
        });
      } else if (result.reason === 'Too expensive' || result.reason === 'Over budget') {
        c.satisfaction -= 12;
        c.shoppingList = c.shoppingList.filter(i => i !== itemId);
      }
    }

    // Impulse buy check
    if (Math.random() < c.typeDef.impulseBuyChance && c.totalSpent < c.budget) {
      const impulseItem = pickRandom(available);
      if (impulseItem) {
        const result = this.storeSystem.customerBuy(impulseItem, c.budget - c.totalSpent, c.typeDef.priceToleranceMultiplier);
        if (result.success) {
          c.purchasedItems.push(impulseItem);
          c.totalSpent += result.price;
          c.satisfaction += 8;
        }
      }
    }

    // Continue browsing or go checkout
    if (c.shoppingList.length > 0 && c.currentShelfIndex < storeWaypoints.shelves.length - 1) {
      this.startBrowsing(c);
    } else {
      this.goToCheckout(c);
    }
  }

  private goToCheckout(c: CustomerState): void {
    c.state = 'checkout';
    c.targetX = storeWaypoints.checkout.x + randInt(-30, 30);
    c.targetY = storeWaypoints.checkout.y + randInt(-10, 10);
    c.checkoutTimer = 2 + Math.random() * 2;
  }

  private finishCheckout(c: CustomerState): void {
    if (c.purchasedItems.length === 0) {
      c.satisfaction -= 5;
    } else {
      c.satisfaction += 8;
    }

    c.state = 'leaving';
    c.targetX = storeWaypoints.exit.x + randInt(-20, 20);
    c.targetY = storeWaypoints.exit.y;
  }

  private spawnCustomer(): void {
    const types = Array.from(GameState.customerTypes.values())
      .filter(t => !t.unlockLevel || t.unlockLevel <= GameState.level);

    if (types.length === 0) return;

    const weights = types.map(t => t.spawnWeight);
    const typeDef = weightedRandom(types, weights);

    // Build shopping list
    const available = this.storeSystem.getAvailableItems();
    const shoppingList: string[] = [];

    const listSize = randInt(1, Math.min(4, available.length + 1));
    for (let i = 0; i < listSize; i++) {
      // Prefer preferred categories
      const preferred = available.filter(id => {
        const itemDef = GameState.items.get(id);
        return itemDef && typeDef.preferredCategories.includes(itemDef.category);
      });

      const pool = preferred.length > 0 && Math.random() > 0.3 ? preferred : available;
      if (pool.length > 0) {
        const item = pickRandom(pool);
        if (!shoppingList.includes(item)) shoppingList.push(item);
      }
    }

    // If store is empty, still spawn but with tiny list
    if (shoppingList.length === 0) {
      // Pick any item from ALL items as desired (even if not in stock)
      const allItems = Array.from(GameState.items.values())
        .filter(i => i.category !== 'seed' && i.category !== 'material' && i.category !== 'currency');
      if (allItems.length > 0) shoppingList.push(pickRandom(allItems).id);
    }

    const customer: CustomerState = {
      id: `customer_${Date.now()}_${Math.random()}`,
      typeId: typeDef.id,
      typeDef,
      state: 'entering',
      x: storeWaypoints.entrance.x + randInt(-20, 20),
      y: storeWaypoints.entrance.y,
      targetX: storeWaypoints.entrance.x + randInt(-30, 30),
      targetY: storeWaypoints.entrance.y - 80,
      budget: randInt(typeDef.budgetMin, typeDef.budgetMax),
      shoppingList,
      purchasedItems: [],
      satisfaction: 50,
      totalSpent: 0,
      browseTimer: 0,
      checkoutTimer: 0,
      waitTimer: 0,
      currentShelfIndex: -1,
    };

    this.customers.push(customer);
    EventBus.emit(EVENTS.CUSTOMER_ENTERED, { customerId: customer.id, typeId: customer.typeId });
  }

  getCustomerCount(): number { return this.customers.length; }
  getActiveCustomers(): CustomerState[] { return this.customers; }

  clearAll(): void { this.customers = []; }
}
