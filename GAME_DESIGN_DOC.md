# THE SHACK — Game Design Document v0.1

## ENGINE & TECH
- **Framework**: Phaser 3.60 + TypeScript (game world)
- **Shell**: Electron 28 (desktop app, native file I/O)
- **Build**: Webpack 5 + ts-loader
- **Art**: Cozy Lo-Fi Pixel — 32×32 tiles, warm earth/green palette, Phaser Graphics API
- **Computer UI**: HTML/CSS overlay ("ShackOS") — windowed desktop experience

---

## CORE LOOP

```
MORNING → Farm (plant/harvest) → Craft (cook/build) → Stock shelves →
→ Open store → Serve customers (NPC AI) → Close store → Check stats on computer →
→ Buy upgrades/seeds online → Sleep → NEXT DAY (with more unlocks)
```

**Addiction pillars:**
1. **Satisfying production chain** — grow → craft → sell
2. **NPC variety + surprise** — impulse buys, substitutions, satisfaction events
3. **Visible progress** — store visually expands, XP bar fills, level-up flash
4. **Dense short-term rewards** — every minute: harvest, craft complete, sale popup
5. **Computer as power tool** — feels like running a real business

---

## PROGRESSION SYSTEM

### XP Table
| Level | XP needed | Key Unlock |
|-------|-----------|------------|
| 1     | 100       | Starter: tomato, potato, stove recipes |
| 2     | 250       | Extra plot, 2nd shelf, outdoor sign |
| 3     | 450       | Corn, corn soup, better stove |
| 4     | 700       | Big spender NPCs, cooler storage |
| 5     | 1000      | Strawberry, jam, hire farmer/stocker/cashier |
| 6-10  | 1400+     | More stations, bigger store, premium contracts |

### Sources of XP
- Harvest crop: 8-18 XP
- Craft item: 6-22 XP
- Make a sale: (tracked via progression, bonus unlocks)
- Level-up milestones auto-unlock recipes + spawn new NPC types

---

## ECONOMY MODEL

### Pricing
- Base price set in `items.json`
- Suggested sell price = basePrice × 1.4
- Customer tolerance: priceToleranceMultiplier × fairPrice
- Too high → customer leaves, satisfaction -12
- Good price → satisfaction +10

### Costs
- Seeds: $2-6 per seed
- Logs: $3 each
- Staff wages: $60-200/day (paid at store close)
- Upgrades: $150-600 one-time

### Revenue targets (balanced)
- Day 1: ~$20-50 (2 items on shelf, 3-5 customers)
- Day 3: ~$80-150 (2 shelves, more stock)
- Day 7: ~$200-400 (staff, more crops)
- Day 14: ~$500+ (automation beginning)

---

## NPC CUSTOMER AI

### States
```
ENTERING → BROWSING (per shelf) → CHECKOUT → LEAVING → GONE
```

### Decision Logic (per browse cycle)
1. Check shopping list item → if in stock, buy
2. If out of stock → find substitute in same category
3. If substitute found → buy with satisfaction -5 vs primary
4. Impulse buy check (roll against impulseBuyChance, buy random available item)
5. Budget check → if spent ≥ budget, skip remaining items
6. Price check → if price > maxPayablePrice, refuse + satisfaction -12

### Customer Types
| Type          | Budget   | Impulse | Price Tolerance |
|---------------|----------|---------|-----------------|
| Regular       | $15-40   | 25%     | 1.0×            |
| Food Lover    | $30-70   | 45%     | 1.3×            |
| Budget Shopper| $8-20    | 10%     | 0.7×            |
| Big Spender   | $60-150  | 60%     | 1.8× (Lv 4)     |
| Kid           | $5-12    | 70%     | 0.9×            |

### Satisfaction Factors
- Item found: +15
- Substituted: +5
- Not found: -10
- Quick checkout: +8
- Clean store: +10
- Good price: +10

Reputation = weighted average of customer satisfaction (0-100)

---

## STAFF & AUTOMATION

### Roles
| Role     | Wage/day | Automated Task              | Unlock Upgrade |
|----------|----------|-----------------------------|----------------|
| Farmer   | $80      | Plant + harvest crops        | hire_farmer    |
| Cook     | $100     | Process crafting queue       | (always)       |
| Stocker  | $70      | Restock shelves from storage | hire_stocker   |
| Cashier  | $80      | Handle checkout (reduce wait)| hire_cashier   |
| Cleaner  | $60      | Boost store cleanliness      | (always)       |
| Manager  | $200     | +20% all staff efficiency    | (always)       |

### Automation Model
- Staff bought via HR Portal on in-game computer
- Each role runs a simple update loop each day
- Skills increase over time (1-10), improving speed/quality
- Player retains strategic layer: manage schedules, pricing, special orders

---

## EXPANSION MODEL (Store)

| Stage      | Unlock     | Features Added                        |
|------------|------------|---------------------------------------|
| The Shack  | Start      | 1 shelf, stove, workbench, 4 plots    |
| Small Shop | Level 3    | 3 shelves, sign, better stove         |
| Corner Store| Level 6   | 6 shelves, 8 plots, cashier lane      |
| Grocery    | Level 9    | 12 shelves, cooler, outdoor seating   |
| Supermarket| Level 13   | Wholesale section, 20+ shelves        |

---

## DATA SCHEMAS

### Item
```json
{
  "id": "tomato_sauce",
  "name": "Tomato Sauce",
  "category": "cooked",
  "basePrice": 12,
  "icon": "🥫",
  "stackable": true,
  "maxStack": 30,
  "description": "Rich tomato sauce.",
  "unlockLevel": 1
}
```

### Crop
```json
{
  "id": "tomato",
  "seedItemId": "tomato_seed",
  "harvestItemId": "tomato",
  "harvestAmountMin": 2,
  "harvestAmountMax": 4,
  "growthTimeSeconds": 60,
  "stages": ["seed","sprout","growing","mature"],
  "stageThresholds": [0, 0.2, 0.55, 1.0],
  "xpPerHarvest": 8,
  "canReharvestTimes": 0,
  "unlockLevel": 1
}
```

### Recipe
```json
{
  "id": "tomato_sauce",
  "stationId": "stove",
  "craftTimeSeconds": 30,
  "ingredients": [{"itemId": "tomato", "amount": 3}],
  "outputs": [{"itemId": "tomato_sauce", "amount": 1}],
  "xpReward": 12,
  "unlockLevel": 1
}
```

### NPC Profile
```json
{
  "id": "regular",
  "spawnWeight": 40,
  "budgetMin": 15,
  "budgetMax": 40,
  "preferredCategories": ["produce","cooked"],
  "impulseBuyChance": 0.25,
  "priceToleranceMultiplier": 1.0,
  "walkSpeed": 80,
  "browseTimeSeconds": 3
}
```

---

## PRODUCTION ROADMAP

### ✅ VERTICAL SLICE (Implemented)
- Backyard scene: crops (tomato, potato), stove + workbench, storage
- Store scene: shelves with pricing, checkout counter, door
- NPC AI: spawn, browse, buy, substitute, impulse, leave
- Computer (ShackOS): Finance, Inventory, HR, ShackNet browser
- HUD: money, time, day, XP bar
- Day/night cycle, store open/close
- Save/load via Electron IPC (+ localStorage fallback)
- Progression: XP, levels, recipe unlocks

### MILESTONE 2 — Content Expansion
- Corn + strawberry crops (data already exists, needs level unlock)
- More crafting recipes (corn soup, jam)
- Store cleanliness mechanic (cleaner staff)
- Customer satisfaction visual feedback
- Day-end summary screen improvements
- Background music + sound effects

### MILESTONE 3 — Store Expansion
- Store layout upgrade system (shack → shop → grocery)
- Furniture placement tool (drag shelves)
- Customer sprites replaced with proper pixel art
- Outdoor sign mechanic (more spawns)
- Weekly contracts system (big payout goals)

### MILESTONE 4 — Late Game
- Wholesale buyer NPCs (bulk orders)
- Celebrity customer events
- Competitor stores (price pressure)
- Parking lot / billboard upgrades
- Seasonal items (summer, harvest, winter)
- Full staff automation with scheduling

---

## SHACK OS — IN-GAME COMPUTER

The player interacts with a fake desktop OS ("ShackOS v1.0") by clicking the computer in either scene.

### Apps
| App             | Features |
|-----------------|----------|
| ShackFinance    | Revenue chart, daily stats, stock status |
| Inventory Mgr   | All items in hand + storage, quality view |
| HR Portal       | Hire/fire staff, view wages, skill levels |
| ShackNet Browser| SeedMart (buy seeds), GearHub (upgrades), LocalReviews, MyGram (social) |
| Settings        | Game speed, save slots, stats |

### ShackOS UX
- Windowed apps (draggable, minimizable, closeable)
- Taskbar with open app buttons
- Start menu
- Desktop icons (double-click to open)
- OS notifications
- Real-time clock showing game time
