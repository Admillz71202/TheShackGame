import { GameState } from '@systems/GameState';
import { ProgressionSystem } from '@systems/ProgressionSystem';
import { EventBus, EVENTS } from '@utils/EventBus';
import { formatMoney } from '@utils/helpers';

/**
 * ShackOS — The in-game computer desktop UI.
 * Runs as an HTML overlay on top of the Phaser canvas.
 * Initialized once; shown/hidden via CSS.
 */
export class ComputerUI {
  private overlay: HTMLElement;
  private progressionSystem: ProgressionSystem;
  private windows: Map<string, HTMLElement> = new Map();
  private taskbarApps: HTMLElement;
  private startMenu: HTMLElement;
  private clockEl: HTMLElement;
  private dateEl: HTMLElement;
  private notifContainer: HTMLElement;
  private clockInterval: number = 0;

  constructor(progressionSystem: ProgressionSystem) {
    this.progressionSystem = progressionSystem;
    this.overlay = document.getElementById('computer-overlay')!;
    this.taskbarApps = document.getElementById('taskbar-apps')!;
    this.startMenu = document.getElementById('start-menu')!;
    this.clockEl = document.getElementById('os-time')!;
    this.dateEl = document.getElementById('os-date')!;
    this.notifContainer = document.getElementById('os-notifications')!;

    this.setupGlobalHandlers();
    this.setupEventListeners();
    this.startClock();
  }

  private setupGlobalHandlers(): void {
    // Expose to window so HTML onclick handlers can call these
    (window as any).openApp = (appId: string) => this.openApp(appId);
    (window as any).closeComputer = () => this.hide();
    (window as any).toggleStartMenu = () => this.toggleStartMenu();
  }

  private setupEventListeners(): void {
    EventBus.on(EVENTS.COMPUTER_OPENED, () => this.show());
    EventBus.on(EVENTS.COMPUTER_CLOSED, () => this.hide());

    // Buy items from ShackNet - handle purchase events
    EventBus.on('computer:buy_item', (data: unknown) => {
      const { itemId, amount, cost } = data as { itemId: string; amount: number; cost: number };
      if (GameState.money >= cost) {
        GameState.money -= cost;
        GameState.addToInventory(itemId, amount);
        EventBus.emit(EVENTS.MONEY_CHANGED, { amount: -cost, reason: 'online_purchase' });
        EventBus.emit(EVENTS.INVENTORY_CHANGED);
        this.showOSNotification('Purchase Complete', `${amount}× ${GameState.items.get(itemId)?.name} delivered!`, '📦');
      } else {
        this.showOSNotification('Insufficient Funds', `Need ${formatMoney(cost)}, you have ${formatMoney(GameState.money)}`, '💸');
      }
    });

    EventBus.on('computer:hire_staff', (data: unknown) => {
      const { roleId, name } = data as { roleId: string; name: string };
      const success = this.progressionSystem.hireStaff(roleId, name);
      if (success) {
        this.showOSNotification('Staff Hired!', `${name} joined as ${roleId}`, '👋');
        // Refresh HR app if open
        const hrWin = this.windows.get('hr');
        if (hrWin) { this.closeWindow('hr'); this.openApp('hr'); }
      } else {
        this.showOSNotification('Hire Failed', 'Not enough money or slot not unlocked.', '❌');
      }
    });

    EventBus.on('computer:fire_staff', (data: unknown) => {
      const { staffId } = data as { staffId: string };
      this.progressionSystem.fireStaff(staffId);
      this.showOSNotification('Staff Fired', 'Employee has been let go.', '🚪');
      const hrWin = this.windows.get('hr');
      if (hrWin) { this.closeWindow('hr'); this.openApp('hr'); }
    });

    EventBus.on('computer:buy_upgrade', (data: unknown) => {
      const { upgradeId } = data as { upgradeId: string };
      const success = this.progressionSystem.purchaseUpgrade(upgradeId);
      if (success) {
        const upg = GameState.upgrades.get(upgradeId);
        this.showOSNotification('Upgrade Purchased!', upg?.name ?? upgradeId, '🔧');
      } else {
        this.showOSNotification('Cannot Purchase', 'Check requirements and funds.', '❌');
      }
    });
  }

  show(): void {
    this.overlay.classList.add('visible');
    this.refreshClockDisplay();
  }

  hide(): void {
    this.overlay.classList.remove('visible');
    EventBus.emit(EVENTS.COMPUTER_CLOSED);
  }

  private toggleStartMenu(): void {
    this.startMenu.classList.toggle('visible');
    // Close on outside click
    const onOutside = (e: Event) => {
      if (!(e.target as Element)?.closest('#start-menu, #taskbar-start')) {
        this.startMenu.classList.remove('visible');
        document.removeEventListener('click', onOutside);
      }
    };
    document.addEventListener('click', onOutside);
  }

  private startClock(): void {
    this.refreshClockDisplay();
    this.clockInterval = window.setInterval(() => this.refreshClockDisplay(), 1000);
  }

  private refreshClockDisplay(): void {
    // Show GAME time in OS clock
    const t = GameState.timeOfDay;
    const totalMinutes = Math.floor(t * 24 * 60);
    const hours = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    const ampm = hours < 12 ? 'AM' : 'PM';
    const h = hours % 12 === 0 ? 12 : hours % 12;
    this.clockEl.textContent = `${h}:${String(minutes).padStart(2, '0')} ${ampm}`;
    this.dateEl.textContent = `Day ${GameState.day}`;
  }

  openApp(appId: string): void {
    this.startMenu.classList.remove('visible');

    if (this.windows.has(appId)) {
      // Focus existing window
      const win = this.windows.get(appId)!;
      win.style.zIndex = String(this.getTopZ() + 1);
      win.classList.remove('minimized');
      return;
    }

    const appBuilders: Record<string, () => HTMLElement> = {
      financials: () => this.buildFinancialsApp(),
      inventory: () => this.buildInventoryApp(),
      hr: () => this.buildHRApp(),
      browser: () => this.buildBrowserApp(),
      settings: () => this.buildSettingsApp(),
    };

    const builder = appBuilders[appId];
    if (!builder) return;

    const win = this.createWindow(appId, builder());
    this.windows.set(appId, win);
    this.addTaskbarButton(appId);
  }

  private closeWindow(appId: string): void {
    const win = this.windows.get(appId);
    if (win) {
      win.remove();
      this.windows.delete(appId);
      this.removeTaskbarButton(appId);
    }
  }

  private createWindow(appId: string, contentEl: HTMLElement): HTMLElement {
    const desktop = document.getElementById('desktop')!;
    const win = document.createElement('div');
    win.className = 'os-window';
    win.id = `win-${appId}`;
    win.style.width = '620px';
    win.style.height = '480px';
    win.style.left = `${120 + this.windows.size * 30}px`;
    win.style.top = `${60 + this.windows.size * 24}px`;
    win.style.zIndex = String(this.getTopZ() + 1);

    const appMeta: Record<string, { icon: string; title: string }> = {
      financials: { icon: '📊', title: 'ShackFinance — Sales Dashboard' },
      inventory: { icon: '📦', title: 'Inventory Manager' },
      hr: { icon: '👥', title: 'HR Portal — Staff Management' },
      browser: { icon: '🌐', title: 'ShackNet Browser' },
      settings: { icon: '⚙️', title: 'Settings' },
    };
    const meta = appMeta[appId] ?? { icon: '🖥️', title: appId };

    const titlebar = document.createElement('div');
    titlebar.className = 'window-titlebar';
    titlebar.innerHTML = `
      <span class="win-icon">${meta.icon}</span>
      <span class="win-title">${meta.title}</span>
      <button class="window-btn minimize" onclick="document.getElementById('win-${appId}').classList.toggle('minimized')">−</button>
      <button class="window-btn close" onclick="window.closeOsWindow('${appId}')">×</button>
    `;
    this.makeDraggable(win, titlebar);

    const content = document.createElement('div');
    content.className = 'window-content';
    content.appendChild(contentEl);

    win.appendChild(titlebar);
    win.appendChild(content);
    desktop.appendChild(win);

    // Close handler
    (window as any).closeOsWindow = (id: string) => this.closeWindow(id);

    // Focus on click
    win.addEventListener('mousedown', () => {
      win.style.zIndex = String(this.getTopZ() + 1);
    });

    // Animate in
    win.style.transform = 'scale(0.9)';
    win.style.opacity = '0';
    win.style.transition = 'transform 0.2s ease, opacity 0.2s ease';
    requestAnimationFrame(() => {
      win.style.transform = 'scale(1)';
      win.style.opacity = '1';
    });

    return win;
  }

  private makeDraggable(win: HTMLElement, handle: HTMLElement): void {
    let ox = 0, oy = 0;

    handle.addEventListener('mousedown', (e: MouseEvent) => {
      if ((e.target as HTMLElement).classList.contains('window-btn')) return;
      ox = e.clientX - win.offsetLeft;
      oy = e.clientY - win.offsetTop;
      const onMove = (ev: MouseEvent) => {
        win.style.left = `${ev.clientX - ox}px`;
        win.style.top = `${ev.clientY - oy}px`;
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });
  }

  private getTopZ(): number {
    let max = 100;
    this.windows.forEach(w => {
      const z = parseInt(w.style.zIndex ?? '100');
      if (z > max) max = z;
    });
    return max;
  }

  private addTaskbarButton(appId: string): void {
    const meta: Record<string, { icon: string; label: string }> = {
      financials: { icon: '📊', label: 'Finance' },
      inventory: { icon: '📦', label: 'Inventory' },
      hr: { icon: '👥', label: 'HR' },
      browser: { icon: '🌐', label: 'ShackNet' },
      settings: { icon: '⚙️', label: 'Settings' },
    };
    const m = meta[appId] ?? { icon: '🖥️', label: appId };

    const btn = document.createElement('button');
    btn.className = 'taskbar-app active';
    btn.id = `taskbarbtn-${appId}`;
    btn.innerHTML = `${m.icon} ${m.label}`;
    btn.onclick = () => {
      const win = this.windows.get(appId);
      if (win) {
        win.classList.toggle('minimized');
        btn.classList.toggle('active', !win.classList.contains('minimized'));
      }
    };
    this.taskbarApps.appendChild(btn);
  }

  private removeTaskbarButton(appId: string): void {
    document.getElementById(`taskbarbtn-${appId}`)?.remove();
  }

  // ---- APP BUILDERS ----

  private buildFinancialsApp(): HTMLElement {
    const el = document.createElement('div');
    const sales = GameState.dailySales;
    const todayRev = GameState.todaySales;
    const totalRev = GameState.totalSales;
    const avgRev = sales.length > 0 ? sales.reduce((a, s) => a + s.revenue, 0) / sales.length : 0;

    el.innerHTML = `
      <div class="app-header">📊 ShackFinance</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px">
        <div class="stat-card">
          <div class="stat-label">Today's Revenue</div>
          <div class="stat-value">${formatMoney(todayRev)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Total Revenue</div>
          <div class="stat-value">${formatMoney(totalRev)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Current Money</div>
          <div class="stat-value" style="color:#00c870">${formatMoney(GameState.money)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Reputation</div>
          <div class="stat-value">${GameState.reputation.toFixed(0)}<span style="font-size:14px;color:#888">/100</span></div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Avg Daily Revenue</div>
          <div class="stat-value" style="font-size:16px">${formatMoney(avgRev)}</div>
          ${avgRev > 50 ? '<div class="stat-change up">↑ Growing</div>' : '<div class="stat-change down">↓ Keep stocking!</div>'}
        </div>
        <div class="stat-card">
          <div class="stat-label">Today's Customers</div>
          <div class="stat-value">${GameState.todayCustomers}</div>
        </div>
      </div>

      <div class="stat-label">Revenue — Last ${Math.min(sales.length, 7)} Days</div>
      ${this.buildChart(sales.slice(-7))}

      <div class="stat-label" style="margin-top:16px">Shelf Stock Status</div>
      ${this.buildStockTable()}
    `;
    return el;
  }

  private buildChart(sales: typeof GameState.dailySales): string {
    if (sales.length === 0) return '<div style="color:#444;text-align:center;padding:20px">No sales data yet. Open the store!</div>';

    const maxRev = Math.max(...sales.map(s => s.revenue), 1);
    const bars = sales.map(s => {
      const h = Math.max(4, (s.revenue / maxRev) * 70);
      return `<div>
        <div class="chart-bar" style="height:${h}px" data-value="${formatMoney(s.revenue)}"></div>
        <div class="chart-label">D${s.day}</div>
      </div>`;
    }).join('');

    return `<div class="chart-bar-container">${bars}</div>`;
  }

  private buildStockTable(): string {
    const rows = GameState.shelves.filter(s => !s.locked).flatMap(shelf =>
      shelf.slots.filter(slot => slot.itemId).map(slot => {
        const item = GameState.items.get(slot.itemId!);
        const pct = (slot.amount / slot.maxCapacity) * 100;
        const color = pct < 25 ? '#ff5555' : pct < 60 ? '#ffaa00' : '#00c870';
        return `<div style="display:flex;align-items:center;gap:8px;margin:6px 0">
          <span style="width:20px;text-align:center">${item?.icon ?? '?'}</span>
          <span style="flex:1;color:#c5c5e0;font-size:12px">${item?.name ?? slot.itemId}</span>
          <span style="color:${color};font-size:12px;font-weight:600">${slot.amount}/${slot.maxCapacity}</span>
          <span style="color:#ffd700;font-size:12px">$${slot.price}</span>
        </div>`;
      })
    ).join('') || '<div style="color:#444">No items on shelves. Stock up!</div>';

    return `<div style="max-height:120px;overflow-y:auto">${rows}</div>`;
  }

  private buildInventoryApp(): HTMLElement {
    const el = document.createElement('div');

    const buildSection = (title: string, items: typeof GameState.inventory) => {
      if (items.length === 0) return `<div style="color:#444;margin:8px 0 12px">Empty</div>`;
      const cells = items.map(slot => {
        const item = GameState.items.get(slot.itemId);
        const qColors: Record<string, string> = { normal: '#888', good: '#4fc', great: '#7af', premium: '#fa0' };
        return `<div class="inv-cell">
          <div class="inv-icon">${item?.icon ?? '?'}</div>
          <div class="inv-name">${item?.name ?? slot.itemId}</div>
          <div class="inv-qty">×${slot.amount}</div>
          <div class="inv-quality" style="color:${qColors[slot.quality]}">${slot.quality}</div>
        </div>`;
      }).join('');
      return `<div class="inv-grid">${cells}</div>`;
    };

    el.innerHTML = `
      <div class="app-header">📦 Inventory Manager</div>
      <div style="display:flex;gap:12px;margin-bottom:8px">
        <div class="stat-card" style="flex:1">
          <div class="stat-label">Hand Inventory</div>
          <div class="stat-value" style="font-size:16px">${GameState.inventory.length}/${GameState.maxInventorySlots}</div>
        </div>
        <div class="stat-card" style="flex:1">
          <div class="stat-label">Storage</div>
          <div class="stat-value" style="font-size:16px">${GameState.storage.length}/${GameState.maxStorageSlots}</div>
        </div>
      </div>
      <div style="margin-bottom:8px">
        <div class="stat-label">🎒 Hand Inventory</div>
        ${buildSection('inventory', GameState.inventory)}
      </div>
      <div>
        <div class="stat-label">🗄️ Storage</div>
        ${buildSection('storage', GameState.storage)}
      </div>
    `;
    return el;
  }

  private buildHRApp(): HTMLElement {
    const el = document.createElement('div');

    const staffCards = GameState.hiredStaff.length > 0
      ? GameState.hiredStaff.map(staff => {
          const role = GameState.staffRoles.get(staff.role);
          return `<div class="staff-card">
            <div class="staff-avatar" style="background:linear-gradient(135deg,#2a3a6a,#4a5aaa)">${role?.emoji ?? '👤'}</div>
            <div class="staff-info">
              <div class="staff-name">${staff.name}</div>
              <div class="staff-role">${role?.name ?? staff.role} • Skill ${staff.skill}/10</div>
              <div style="margin-top:4px;width:100px;height:4px;background:#222">
                <div style="width:${staff.skill * 10}%;height:4px;background:#7c6aff;border-radius:2px"></div>
              </div>
            </div>
            <div>
              <div class="staff-wage">$${staff.wage}/day</div>
              <button class="btn-fire" style="margin-top:6px;font-size:11px" onclick="window.dispatchEvent(new CustomEvent('shack-fire',{detail:'${staff.id}'}))">Fire</button>
            </div>
          </div>`;
        }).join('')
      : '<div style="color:#444;padding:12px">No staff hired yet. Hire from the listings below.</div>';

    // Available roles for hire
    const availableRoles = Array.from(GameState.staffRoles.values()).filter(role => {
      const upgradeNeeded: Record<string, string> = { farmer: 'hire_farmer', stocker: 'hire_stocker', cashier: 'hire_cashier' };
      const req = upgradeNeeded[role.id];
      return !req || GameState.hasUpgrade(req);
    });

    const hireCards = availableRoles.map(role => {
      const already = GameState.hiredStaff.filter(s => s.role === role.id).length;
      const maxAllowed = 2;
      const canHire = already < maxAllowed && GameState.money >= role.dailyWage * 3;
      return `<div class="staff-card">
        <div class="staff-avatar" style="background:linear-gradient(135deg,#1a3a2a,#2a5a3a)">${role.emoji}</div>
        <div class="staff-info">
          <div class="staff-name">${role.name}</div>
          <div class="staff-role">${role.description}</div>
          <div class="staff-wage">$${role.dailyWage}/day • Need $${role.dailyWage * 3} upfront</div>
        </div>
        <button class="btn-hire" ${canHire ? '' : 'disabled'} onclick="window.dispatchEvent(new CustomEvent('shack-hire',{detail:'${role.id}'}))">
          ${canHire ? 'Hire' : already >= maxAllowed ? 'Full' : 'No $$'}
        </button>
      </div>`;
    }).join('') || '<div style="color:#444">Unlock staff slots via Upgrades first!</div>';

    el.innerHTML = `
      <div class="app-header">👥 HR Portal</div>
      <div class="stat-label">CURRENT STAFF (${GameState.hiredStaff.length})</div>
      ${staffCards}
      <div class="stat-label" style="margin-top:16px">HIRE LISTINGS</div>
      ${hireCards}
    `;

    // Wire up events
    const names = ['Alex', 'Sam', 'Jordan', 'Riley', 'Morgan', 'Casey', 'Drew', 'Taylor'];
    window.addEventListener('shack-hire', (e: Event) => {
      const roleId = (e as CustomEvent).detail;
      const name = names[Math.floor(Math.random() * names.length)];
      EventBus.emit('computer:hire_staff', { roleId, name });
    });
    window.addEventListener('shack-fire', (e: Event) => {
      const staffId = (e as CustomEvent).detail;
      EventBus.emit('computer:fire_staff', { staffId });
    });

    return el;
  }

  private buildBrowserApp(): HTMLElement {
    const el = document.createElement('div');
    let currentPage = 'home';

    const render = () => {
      el.innerHTML = `
        <div id="browser-bar">
          <button class="browser-nav-btn" onclick="shackBrowserBack()">◀</button>
          <input id="browser-url" type="text" value="${this.getPageUrl(currentPage)}"
            onkeydown="if(event.key==='Enter')shackBrowserNav(this.value)" />
          <button class="browser-nav-btn" onclick="shackBrowserNav(document.getElementById('browser-url').value)">↻</button>
        </div>
        <div id="browser-content">
          ${this.buildWebPage(currentPage)}
        </div>
      `;

      (window as any).shackBrowserBack = () => { currentPage = 'home'; render(); };
      (window as any).shackBrowserNav = (url: string) => {
        const page = this.urlToPage(url);
        currentPage = page;
        render();
      };
      (window as any).shackBrowserGo = (page: string) => { currentPage = page; render(); };
    };

    render();
    return el;
  }

  private getPageUrl(page: string): string {
    const urls: Record<string, string> = {
      home: 'shacknet://home',
      seeds: 'shacknet://seedmart.com',
      equipment: 'shacknet://gearhub.com',
      reviews: 'shacknet://localreviews.com',
      social: 'shacknet://mygram.com',
    };
    return urls[page] ?? 'shacknet://home';
  }

  private urlToPage(url: string): string {
    if (url.includes('seedmart')) return 'seeds';
    if (url.includes('gearhub')) return 'equipment';
    if (url.includes('review')) return 'reviews';
    if (url.includes('mygram') || url.includes('social')) return 'social';
    return 'home';
  }

  private buildWebPage(page: string): string {
    switch (page) {
      case 'home': return this.buildHomePage();
      case 'seeds': return this.buildSeedMart();
      case 'equipment': return this.buildGearHub();
      case 'reviews': return this.buildReviews();
      case 'social': return this.buildSocial();
      default: return this.buildHomePage();
    }
  }

  private buildHomePage(): string {
    return `
      <div class="web-header">
        <div class="web-logo">🌐 ShackNet</div>
        <div class="web-tagline">Your local network</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px">
        <div class="product-card" onclick="shackBrowserGo('seeds')">
          <div class="p-icon">🌱</div>
          <div class="p-name">SeedMart</div>
          <div style="color:#888;font-size:11px">Buy seeds & supplies</div>
        </div>
        <div class="product-card" onclick="shackBrowserGo('equipment')">
          <div class="p-icon">🔧</div>
          <div class="p-name">GearHub</div>
          <div style="color:#888;font-size:11px">Equipment & upgrades</div>
        </div>
        <div class="product-card" onclick="shackBrowserGo('reviews')">
          <div class="p-icon">⭐</div>
          <div class="p-name">LocalReviews</div>
          <div style="color:#888;font-size:11px">See your store reviews</div>
        </div>
        <div class="product-card" onclick="shackBrowserGo('social')">
          <div class="p-icon">📱</div>
          <div class="p-name">MyGram</div>
          <div style="color:#888;font-size:11px">Social buzz</div>
        </div>
      </div>
    `;
  }

  private buildSeedMart(): string {
    const items = [
      { id: 'tomato_seed', icon: '🍅', name: 'Tomato Seeds ×10', price: 20, amount: 10 },
      { id: 'potato_seed', icon: '🥔', name: 'Potato Seeds ×10', price: 25, amount: 10 },
      { id: 'corn_seed', icon: '🌽', name: 'Corn Seeds ×8', price: 32, amount: 8, level: 3 },
      { id: 'strawberry_seed', icon: '🍓', name: 'Strawberry Seeds ×6', price: 40, amount: 6, level: 5 },
      { id: 'log', icon: '🪵', name: 'Logs ×20', price: 60, amount: 20 },
    ];

    const cards = items.map(item => {
      const locked = item.level && GameState.level < item.level;
      const canAfford = GameState.money >= item.price;
      return `<div class="product-card">
        <div class="p-icon">${item.icon}</div>
        <div class="p-name">${item.name}</div>
        <div class="p-price">$${item.price}</div>
        ${locked ? `<div style="color:#555;font-size:10px;margin-top:4px">🔒 Requires Level ${item.level}</div>` : `
          <button class="btn-buy" ${!canAfford || locked ? 'disabled style="opacity:0.4"' : ''}
            onclick="window.dispatchEvent(new CustomEvent('shack-buy',{detail:{itemId:'${item.id}',amount:${item.amount},cost:${item.price}}}))">
            ${canAfford ? 'Buy Now' : 'Need $$'}
          </button>`}
      </div>`;
    }).join('');

    window.addEventListener('shack-buy', (e: Event) => {
      EventBus.emit('computer:buy_item', (e as CustomEvent).detail);
    });

    return `
      <div class="web-header" style="background:linear-gradient(135deg,rgba(0,100,40,0.3),rgba(0,60,20,0.3))">
        <div class="web-logo" style="color:#00c870">🌱 SeedMart.com</div>
        <div class="web-tagline">Premium seeds delivered to your door</div>
      </div>
      <div style="color:#8888aa;font-size:11px;margin:8px 0">💰 Your balance: ${formatMoney(GameState.money)}</div>
      <div class="product-grid">${cards}</div>
    `;
  }

  private buildGearHub(): string {
    const availableUpgrades = Array.from(GameState.upgrades.values())
      .filter(u => u.unlockLevel <= GameState.level && !GameState.hasUpgrade(u.id));

    const cards = availableUpgrades.map(upg => {
      const canBuy = GameState.canPurchaseUpgrade(upg.id);
      const missingReqs = upg.requires.filter(r => !GameState.hasUpgrade(r));
      return `<div class="product-card">
        <div class="p-icon">${upg.category === 'farm' ? '🌿' : upg.category === 'store' ? '🏪' : upg.category === 'staff' ? '👥' : '⚙️'}</div>
        <div class="p-name">${upg.name}</div>
        <div style="color:#8888aa;font-size:10px;margin:4px 0">${upg.description}</div>
        <div class="p-price">$${upg.cost}</div>
        ${missingReqs.length > 0 ? `<div style="color:#885;font-size:10px">Requires: ${missingReqs.join(', ')}</div>` : ''}
        <button class="btn-buy" ${!canBuy ? 'disabled style="opacity:0.4"' : ''}
          onclick="window.dispatchEvent(new CustomEvent('shack-upgrade',{detail:'${upg.id}'}))">
          ${canBuy ? 'Purchase' : GameState.money < upg.cost ? 'Need $$' : 'Locked'}
        </button>
      </div>`;
    }).join('') || '<div style="color:#444;padding:20px;text-align:center">No new upgrades available. Level up!</div>';

    window.addEventListener('shack-upgrade', (e: Event) => {
      const upgradeId = (e as CustomEvent).detail;
      EventBus.emit('computer:buy_upgrade', { upgradeId });
      // Refresh
      const win = this.windows.get('browser');
      if (win) {
        const content = win.querySelector('.window-content');
        if (content) content.innerHTML = '';
        const fresh = this.buildBrowserApp();
        content?.appendChild(fresh);
      }
    });

    return `
      <div class="web-header" style="background:linear-gradient(135deg,rgba(60,60,200,0.2),rgba(40,40,120,0.2))">
        <div class="web-logo" style="color:#7c6aff">🔧 GearHub.com</div>
        <div class="web-tagline">Equipment & upgrades for your business</div>
      </div>
      <div style="color:#8888aa;font-size:11px;margin:8px 0">💰 Balance: ${formatMoney(GameState.money)} • 📈 Level: ${GameState.level}</div>
      <div class="product-grid">${cards}</div>
    `;
  }

  private buildReviews(): string {
    const rep = GameState.reputation;
    const stars = Math.round(rep / 20);
    const starStr = '⭐'.repeat(Math.max(1, stars)) + '☆'.repeat(5 - Math.max(1, stars));

    const reviews = [
      { name: 'FoodLover42', stars: rep > 70 ? 5 : rep > 50 ? 4 : 3, text: rep > 70 ? 'Amazing variety! The tomato sauce is to die for. Will definitely be back!' : rep > 50 ? 'Pretty good selection. Prices are fair. Staff could be more helpful.' : 'Limited stock but prices are ok.' },
      { name: 'BudgetBuyer', stars: rep > 60 ? 4 : 2, text: rep > 60 ? 'Great value! Everything is fresh and reasonably priced.' : 'Prices are a bit high for what you get. Need more variety.' },
      { name: 'FreshFoodFan', stars: rep > 75 ? 5 : rep > 55 ? 3 : 2, text: rep > 75 ? 'Fresh produce every day! The mashed potato is excellent.' : rep > 55 ? 'Decent store. Would love more cooked foods.' : 'Shelves were half empty when I visited...' },
      { name: 'LocalShopperJim', stars: stars, text: `Overall rating: ${rep > 80 ? 'Excellent' : rep > 60 ? 'Good' : rep > 40 ? 'Average' : 'Needs work'}` },
    ];

    const cards = reviews.map(r => `
      <div class="stat-card">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px">
          <strong style="color:#e0e0ff">${r.name}</strong>
          <span>${'⭐'.repeat(r.stars)}${'☆'.repeat(5-r.stars)}</span>
        </div>
        <div style="color:#9999bb;font-size:12px">${r.text}</div>
      </div>
    `).join('');

    return `
      <div class="web-header" style="background:linear-gradient(135deg,rgba(200,120,0,0.2),rgba(120,60,0,0.2))">
        <div class="web-logo" style="color:#ffaa00">⭐ LocalReviews</div>
        <div class="web-tagline">Community reviews for local businesses</div>
      </div>
      <div class="stat-card" style="margin:12px 0;text-align:center">
        <div class="stat-label">${GameState.storeName}</div>
        <div style="font-size:28px">${starStr}</div>
        <div style="color:#8888aa;font-size:12px">${rep.toFixed(0)}/100 reputation • ${GameState.dailySales.length} days open</div>
      </div>
      ${cards}
    `;
  }

  private buildSocial(): string {
    const posts = [
      { user: 'hungrysam', avatar: '😋', time: '2m ago', text: `Just grabbed some fresh produce from ${GameState.storeName}! ${GameState.reputation > 70 ? '❤️ Love this place!' : 'Pretty decent spot.'}`, likes: Math.floor(GameState.reputation / 5) },
      { user: 'budget_shopper', avatar: '🧓', time: '15m ago', text: `Potato chips at ${GameState.storeName} are SO GOOD. Dangerous for my wallet 😅`, likes: 12 },
      { user: 'food_reviews_local', avatar: '🍽️', time: '1h ago', text: `${GameState.storeName} review: Tomato sauce = A++. Atmosphere = cozy. Will return!`, likes: 28 },
      { user: 'pickymom', avatar: '👩', time: '3h ago', text: `Needed potatoes, ${GameState.storeName} had them fresh. Kids are happy. #FarmFresh`, likes: 7 },
    ];

    const cards = posts.map(p => `
      <div class="stat-card" style="margin-bottom:10px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
          <span style="font-size:22px">${p.avatar}</span>
          <div>
            <div style="color:#e0e0ff;font-size:13px;font-weight:600">@${p.user}</div>
            <div style="color:#555577;font-size:10px">${p.time}</div>
          </div>
        </div>
        <div style="color:#b0b0cc;font-size:12px;line-height:1.5">${p.text}</div>
        <div style="color:#555577;font-size:11px;margin-top:8px">❤️ ${p.likes} likes</div>
      </div>
    `).join('');

    return `
      <div class="web-header" style="background:linear-gradient(135deg,rgba(200,0,100,0.2),rgba(100,0,200,0.2))">
        <div class="web-logo" style="color:#ff69b4">📱 MyGram</div>
        <div class="web-tagline">Share your moments</div>
      </div>
      <div style="color:#8888aa;font-size:11px;margin:8px 0">#${GameState.storeName.replace(/\s+/g, '')} mentions</div>
      ${cards}
    `;
  }

  private buildSettingsApp(): HTMLElement {
    const el = document.createElement('div');
    el.innerHTML = `
      <div class="app-header">⚙️ Settings</div>
      <div class="stat-card">
        <div class="stat-label">GAME SPEED</div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn-hire" onclick="window.setGameSpeed(600)">Normal (10 min/day)</button>
          <button class="btn-hire" onclick="window.setGameSpeed(300)">Fast (5 min/day)</button>
          <button class="btn-hire" onclick="window.setGameSpeed(1200)">Slow (20 min/day)</button>
        </div>
      </div>
      <div class="stat-card" style="margin-top:10px">
        <div class="stat-label">SAVE GAME</div>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn-hire" onclick="window.electronAPI?.saveGame(1,null)">Save Slot 1</button>
          <button class="btn-hire" onclick="window.electronAPI?.saveGame(2,null)">Save Slot 2</button>
          <button class="btn-hire" onclick="window.electronAPI?.saveGame(3,null)">Save Slot 3</button>
        </div>
      </div>
      <div class="stat-card" style="margin-top:10px">
        <div class="stat-label">PROGRESSION</div>
        <div style="color:#c5c5e0;font-size:13px;margin-top:8px">
          Level: ${GameState.level} / ${GameState.xpTable.length} •
          XP: ${GameState.xp}/${GameState.getXPForNextLevel() ?? 'MAX'}<br>
          Play time: ${Math.floor(GameState.playTime / 60)} min<br>
          Total revenue: $${GameState.totalSales.toFixed(0)}
        </div>
      </div>
    `;
    return el;
  }

  showOSNotification(title: string, message: string, icon: string): void {
    const notif = document.createElement('div');
    notif.className = 'os-notif';
    notif.innerHTML = `
      <span class="notif-icon">${icon}</span>
      <div>
        <div class="notif-title">${title}</div>
        <div class="notif-msg">${message}</div>
      </div>
    `;
    this.notifContainer.appendChild(notif);
    setTimeout(() => {
      notif.style.transition = 'opacity 0.3s, transform 0.3s';
      notif.style.opacity = '0';
      notif.style.transform = 'translateX(20px)';
      setTimeout(() => notif.remove(), 300);
    }, 4000);
  }
}
