import itemsData from '@data/items.json';
import cropsData from '@data/crops.json';
import recipesData from '@data/recipes.json';
import npcData from '@data/npc-profiles.json';
import upgradesData from '@data/upgrades.json';
import { deepClone, uid } from '@utils/helpers';

// ============================================================
// TYPE DEFINITIONS
// ============================================================

export interface ItemDef {
  id: string;
  name: string;
  category: string;
  basePrice: number;
  icon: string;
  stackable: boolean;
  maxStack: number;
  description: string;
  unlockLevel?: number;
}

export interface CropDef {
  id: string;
  name: string;
  seedItemId: string;
  harvestItemId: string;
  harvestAmountMin: number;
  harvestAmountMax: number;
  growthTimeSeconds: number;
  stages: string[];
  stageThresholds: number[];
  xpPerHarvest: number;
  soilColor: string;
  canReharvestTimes: number;
  unlockLevel: number;
}

export interface RecipeDef {
  id: string;
  name: string;
  stationId: string;
  craftTimeSeconds: number;
  ingredients: { itemId: string; amount: number }[];
  outputs: { itemId: string; amount: number }[];
  xpReward: number;
  unlockLevel: number;
  description: string;
}

export interface CustomerTypeDef {
  id: string;
  name: string;
  spawnWeight: number;
  budgetMin: number;
  budgetMax: number;
  preferredCategories: string[];
  impulseBuyChance: number;
  priceToleranceMultiplier: number;
  walkSpeed: number;
  browseTimeSeconds: number;
  color: string;
  avatarEmoji: string;
  unlockLevel?: number;
}

export interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  category: string;
  cost: number;
  xpReward: number;
  requires: string[];
  unlockLevel: number;
  effect: Record<string, unknown>;
}

export interface StaffRoleDef {
  id: string;
  name: string;
  emoji: string;
  description: string;
  dailyWage: number;
  skillStats: string[];
}

export interface InventorySlot {
  id: string;
  itemId: string;
  amount: number;
  quality: 'normal' | 'good' | 'great' | 'premium';
}

export interface CropPlotState {
  id: string;
  plotIndex: number;
  cropId: string | null;
  plantedAt: number;       // game time (ms) when planted
  growthProgress: number;  // 0..1
  stage: string;
  reharvestsLeft: number;
  locked: boolean;
}

export interface StationState {
  id: string;
  type: 'stove' | 'workbench';
  activeRecipeId: string | null;
  craftStartedAt: number;
  craftProgress: number;
  craftQueue: string[];
}

export interface ShelfState {
  id: string;
  shelfIndex: number;
  slots: ShelfSlot[];
  locked: boolean;
  position: { x: number; y: number };
}

export interface ShelfSlot {
  itemId: string | null;
  amount: number;
  price: number;
  maxCapacity: number;
}

export interface StaffMember {
  id: string;
  role: string;
  name: string;
  wage: number;
  skill: number;       // 1..10
  hired: boolean;
  happiness: number;   // 0..100
}

export interface DailySale {
  day: number;
  revenue: number;
  unitsSold: number;
  customersServed: number;
  topItem: string;
}

export interface GameSave {
  version: number;
  meta: {
    saveDate: number;
    playTime: number;
    storeName: string;
    day: number;
    money: number;
  };
  player: {
    money: number;
    xp: number;
    level: number;
    storeName: string;
    playTime: number;
  };
  world: {
    day: number;
    timeOfDay: number;
    isStoreOpen: boolean;
    inventory: InventorySlot[];
    storage: InventorySlot[];
    cropPlots: CropPlotState[];
    stations: StationState[];
  };
  store: {
    shelves: ShelfState[];
    reputation: number;
    totalSales: number;
    dailySales: DailySale[];
    signCount: number;
  };
  progression: {
    purchasedUpgrades: string[];
    hiredStaff: StaffMember[];
    unlockedRecipes: string[];
  };
}

// ============================================================
// GAME STATE SINGLETON
// ============================================================

class GameStateClass {
  // Static data (loaded from JSON)
  readonly items: Map<string, ItemDef> = new Map();
  readonly crops: Map<string, CropDef> = new Map();
  readonly recipes: Map<string, RecipeDef> = new Map();
  readonly customerTypes: Map<string, CustomerTypeDef> = new Map();
  readonly upgrades: Map<string, UpgradeDef> = new Map();
  readonly staffRoles: Map<string, StaffRoleDef> = new Map();

  // Runtime state
  money: number = 150;
  xp: number = 0;
  level: number = 1;
  storeName: string = 'The Shack';
  playTime: number = 0;

  day: number = 1;
  timeOfDay: number = 0.28;  // Start at ~6:40 AM
  isStoreOpen: boolean = false;
  storeOpenTime: number = 0.33;   // 8 AM
  storeCloseTime: number = 0.875; // 9 PM

  inventory: InventorySlot[] = [];
  storage: InventorySlot[] = [];
  maxInventorySlots: number = 20;
  maxStorageSlots: number = 30;

  cropPlots: CropPlotState[] = [];
  stations: StationState[] = [];

  shelves: ShelfState[] = [];
  reputation: number = 50;
  totalSales: number = 0;
  todaySales: number = 0;
  todayUnits: number = 0;
  todayCustomers: number = 0;
  dailySales: DailySale[] = [];
  signCount: number = 0;

  purchasedUpgrades: Set<string> = new Set();
  hiredStaff: StaffMember[] = [];
  unlockedRecipes: Set<string> = new Set();

  // XP table
  readonly xpTable: number[] = [0,100,250,450,700,1000,1400,1900,2500,3200,4000];

  constructor() {
    this.loadStaticData();
    this.initDefaultState();
  }

  private loadStaticData(): void {
    (itemsData.items as ItemDef[]).forEach(i => this.items.set(i.id, i));
    (cropsData.crops as CropDef[]).forEach(c => this.crops.set(c.id, c));
    (recipesData.recipes as RecipeDef[]).forEach(r => this.recipes.set(r.id, r));
    (npcData.customerTypes as CustomerTypeDef[]).forEach(t => this.customerTypes.set(t.id, t));
    (upgradesData.upgrades as UpgradeDef[]).forEach(u => this.upgrades.set(u.id, u));
    (upgradesData.staffRoles as StaffRoleDef[]).forEach(s => this.staffRoles.set(s.id, s));
  }

  private initDefaultState(): void {
    // Default crop plots (6 plots)
    for (let i = 0; i < 6; i++) {
      this.cropPlots.push({
        id: uid(),
        plotIndex: i,
        cropId: null,
        plantedAt: 0,
        growthProgress: 0,
        stage: 'empty',
        reharvestsLeft: 0,
        locked: i >= 4, // Start with 4 unlocked
      });
    }

    // Default stations
    this.stations.push({
      id: 'stove',
      type: 'stove',
      activeRecipeId: null,
      craftStartedAt: 0,
      craftProgress: 0,
      craftQueue: [],
    });
    this.stations.push({
      id: 'workbench',
      type: 'workbench',
      activeRecipeId: null,
      craftStartedAt: 0,
      craftProgress: 0,
      craftQueue: [],
    });

    // Default shelves (1 shelf with 4 slots)
    this.shelves.push({
      id: 'shelf_1',
      shelfIndex: 0,
      locked: false,
      position: { x: 0, y: 0 },
      slots: Array.from({ length: 4 }, () => ({
        itemId: null,
        amount: 0,
        price: 0,
        maxCapacity: 10,
      })),
    });

    // Unlock default recipes
    ['tomato_sauce', 'mashed_potato', 'potato_chips', 'wooden_plank'].forEach(r =>
      this.unlockedRecipes.add(r)
    );

    // Give starting inventory
    this.addToInventory('tomato_seed', 10);
    this.addToInventory('potato_seed', 8);
    this.addToInventory('log', 5);
  }

  // ---- Inventory ----

  addToInventory(itemId: string, amount: number, quality: InventorySlot['quality'] = 'normal'): boolean {
    const itemDef = this.items.get(itemId);
    if (!itemDef) return false;

    if (itemDef.stackable) {
      const existing = this.inventory.find(s => s.itemId === itemId && s.quality === quality && s.amount < itemDef.maxStack);
      if (existing) {
        const space = itemDef.maxStack - existing.amount;
        existing.amount += Math.min(amount, space);
        const remainder = amount - space;
        if (remainder > 0) return this.addToInventory(itemId, remainder, quality);
        return true;
      }
    }

    if (this.inventory.length >= this.maxInventorySlots) return false;
    this.inventory.push({ id: uid(), itemId, amount, quality });
    return true;
  }

  removeFromInventory(itemId: string, amount: number): boolean {
    let needed = amount;
    for (const slot of [...this.inventory]) {
      if (slot.itemId === itemId) {
        const take = Math.min(needed, slot.amount);
        slot.amount -= take;
        needed -= take;
        if (slot.amount <= 0) this.inventory = this.inventory.filter(s => s.id !== slot.id);
        if (needed <= 0) return true;
      }
    }
    return needed <= 0;
  }

  countInventory(itemId: string): number {
    return this.inventory.filter(s => s.itemId === itemId).reduce((a, s) => a + s.amount, 0);
  }

  addToStorage(itemId: string, amount: number, quality: InventorySlot['quality'] = 'normal'): boolean {
    const itemDef = this.items.get(itemId);
    if (!itemDef) return false;

    if (itemDef.stackable) {
      const existing = this.storage.find(s => s.itemId === itemId && s.quality === quality && s.amount < itemDef.maxStack);
      if (existing) {
        const space = itemDef.maxStack - existing.amount;
        existing.amount += Math.min(amount, space);
        const remainder = amount - space;
        if (remainder > 0) return this.addToStorage(itemId, remainder, quality);
        return true;
      }
    }

    if (this.storage.length >= this.maxStorageSlots) return false;
    this.storage.push({ id: uid(), itemId, amount, quality });
    return true;
  }

  removeFromStorage(itemId: string, amount: number): boolean {
    let needed = amount;
    for (const slot of [...this.storage]) {
      if (slot.itemId === itemId) {
        const take = Math.min(needed, slot.amount);
        slot.amount -= take;
        needed -= take;
        if (slot.amount <= 0) this.storage = this.storage.filter(s => s.id !== slot.id);
        if (needed <= 0) return true;
      }
    }
    return needed <= 0;
  }

  countStorage(itemId: string): number {
    return this.storage.filter(s => s.itemId === itemId).reduce((a, s) => a + s.amount, 0);
  }

  countAll(itemId: string): number {
    return this.countInventory(itemId) + this.countStorage(itemId);
  }

  // ---- Progression ----

  addXP(amount: number): boolean {
    this.xp += amount;
    const nextLevelXP = this.getXPForNextLevel();
    if (nextLevelXP !== null && this.xp >= nextLevelXP) {
      this.level++;
      this.xp -= nextLevelXP;
      return true; // leveled up
    }
    return false;
  }

  getXPForNextLevel(): number | null {
    if (this.level >= this.xpTable.length) return null;
    return this.xpTable[this.level];
  }

  getXPProgress(): number {
    const needed = this.getXPForNextLevel();
    if (!needed) return 1;
    return this.xp / needed;
  }

  hasUpgrade(id: string): boolean {
    return this.purchasedUpgrades.has(id);
  }

  canPurchaseUpgrade(id: string): boolean {
    const upg = this.upgrades.get(id);
    if (!upg) return false;
    if (this.hasUpgrade(id)) return false;
    if (this.level < upg.unlockLevel) return false;
    if (this.money < upg.cost) return false;
    return upg.requires.every(r => this.hasUpgrade(r));
  }

  // ---- Serialization ----

  toSave(): GameSave {
    return {
      version: 1,
      meta: {
        saveDate: Date.now(),
        playTime: this.playTime,
        storeName: this.storeName,
        day: this.day,
        money: this.money,
      },
      player: {
        money: this.money,
        xp: this.xp,
        level: this.level,
        storeName: this.storeName,
        playTime: this.playTime,
      },
      world: {
        day: this.day,
        timeOfDay: this.timeOfDay,
        isStoreOpen: this.isStoreOpen,
        inventory: deepClone(this.inventory),
        storage: deepClone(this.storage),
        cropPlots: deepClone(this.cropPlots),
        stations: deepClone(this.stations),
      },
      store: {
        shelves: deepClone(this.shelves),
        reputation: this.reputation,
        totalSales: this.totalSales,
        dailySales: deepClone(this.dailySales),
        signCount: this.signCount,
      },
      progression: {
        purchasedUpgrades: Array.from(this.purchasedUpgrades),
        hiredStaff: deepClone(this.hiredStaff),
        unlockedRecipes: Array.from(this.unlockedRecipes),
      },
    };
  }

  fromSave(save: GameSave): void {
    const p = save.player;
    this.money = p.money;
    this.xp = p.xp;
    this.level = p.level;
    this.storeName = p.storeName;
    this.playTime = p.playTime;

    const w = save.world;
    this.day = w.day;
    this.timeOfDay = w.timeOfDay;
    this.isStoreOpen = w.isStoreOpen;
    this.inventory = deepClone(w.inventory);
    this.storage = deepClone(w.storage);
    this.cropPlots = deepClone(w.cropPlots);
    this.stations = deepClone(w.stations);

    const s = save.store;
    this.shelves = deepClone(s.shelves);
    this.reputation = s.reputation;
    this.totalSales = s.totalSales;
    this.dailySales = deepClone(s.dailySales);
    this.signCount = s.signCount;

    const prog = save.progression;
    this.purchasedUpgrades = new Set(prog.purchasedUpgrades);
    this.hiredStaff = deepClone(prog.hiredStaff);
    this.unlockedRecipes = new Set(prog.unlockedRecipes);
  }

  reset(): void {
    this.money = 150;
    this.xp = 0;
    this.level = 1;
    this.storeName = 'The Shack';
    this.playTime = 0;
    this.day = 1;
    this.timeOfDay = 0.28;
    this.isStoreOpen = false;
    this.inventory = [];
    this.storage = [];
    this.cropPlots = [];
    this.stations = [];
    this.shelves = [];
    this.reputation = 50;
    this.totalSales = 0;
    this.todaySales = 0;
    this.todayUnits = 0;
    this.todayCustomers = 0;
    this.dailySales = [];
    this.signCount = 0;
    this.purchasedUpgrades = new Set();
    this.hiredStaff = [];
    this.unlockedRecipes = new Set();
    this.initDefaultState();
  }
}

export const GameState = new GameStateClass();
