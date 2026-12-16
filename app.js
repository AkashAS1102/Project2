(() => {
  "use strict";

  const STORAGE_KEY = "homekeep_household_inventory_v1";

  const ROOMS = [
    "Kitchen",
    "Living Room",
    "Bedroom",
    "Bathroom",
    "Office",
    "Utility / Hallway",
    "Garage",
    "Storage",
    "Outdoor"
  ];

  const CATEGORIES = [
    "Appliances",
    "Electronics",
    "Furniture",
    "Pantry & Consumables",
    "Cleaning Supplies",
    "Tools & Hardware",
    "Health & First Aid",
    "Documents & Keys",
    "Other"
  ];

  const state = {
    items: [],
    view: "inventory", // inventory | rooms | restock | maintenance
    layout: "grid", // grid | table
    search: "",
    filterRoom: "all",
    filterCategory: "all",
    filterStatus: "all",
    sortBy: "updated-desc",
    editingId: null
  };

  // DOM References
  const el = {
    sidebar: document.getElementById("sidebar"),
    sidebarBackdrop: document.getElementById("sidebarBackdrop"),
    openSidebarBtn: document.getElementById("openSidebarBtn"),
    closeSidebarBtn: document.getElementById("closeSidebarBtn"),
    navItems: document.querySelectorAll(".nav-item[data-view]"),
    sidebarRoomsList: document.getElementById("sidebarRoomsList"),

    searchInput: document.getElementById("searchInput"),
    addItemBtn: document.getElementById("addItemBtn"),
    exportBtn: document.getElementById("exportBtn"),
    importInput: document.getElementById("importInput"),
    restoreSampleBtn: document.getElementById("restoreSampleBtn"),
    clearAllBtn: document.getElementById("clearAllBtn"),

    badgeAll: document.getElementById("badgeAll"),
    badgeRooms: document.getElementById("badgeRooms"),
    badgeRestock: document.getElementById("badgeRestock"),
    badgeCare: document.getElementById("badgeCare"),

    statTotalItems: document.getElementById("statTotalItems"),
    statTotalUnits: document.getElementById("statTotalUnits"),
    statTotalValue: document.getElementById("statTotalValue"),
    statRoomsActive: document.getElementById("statRoomsActive"),
    statRestockCount: document.getElementById("statRestockCount"),
    statCareCount: document.getElementById("statCareCount"),
    statRestockCard: document.getElementById("statRestockCard"),
    statCareCard: document.getElementById("statCareCard"),

    viewTitle: document.getElementById("viewTitle"),
    viewSubtitle: document.getElementById("viewSubtitle"),
    inventoryControls: document.getElementById("inventoryControls"),
    filterRoom: document.getElementById("filterRoom"),
    filterCategory: document.getElementById("filterCategory"),
    filterStatus: document.getElementById("filterStatus"),
    sortBy: document.getElementById("sortBy"),
    gridViewBtn: document.getElementById("gridViewBtn"),
    tableViewBtn: document.getElementById("tableViewBtn"),
    activeFilters: document.getElementById("activeFilters"),
    viewContainer: document.getElementById("viewContainer"),

    itemModal: document.getElementById("itemModal"),
    modalTitle: document.getElementById("modalTitle"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    cancelModalBtn: document.getElementById("cancelModalBtn"),
    itemForm: document.getElementById("itemForm"),

    itemId: document.getElementById("itemId"),
    itemName: document.getElementById("itemName"),
    itemRoom: document.getElementById("itemRoom"),
    itemCategory: document.getElementById("itemCategory"),
    itemLocation: document.getElementById("itemLocation"),
    itemQuantity: document.getElementById("itemQuantity"),
    itemUnit: document.getElementById("itemUnit"),
    itemMinQty: document.getElementById("itemMinQty"),
    itemValue: document.getElementById("itemValue"),
    itemPurchaseDate: document.getElementById("itemPurchaseDate"),
    itemWarrantyDate: document.getElementById("itemWarrantyDate"),
    itemMaintenanceDays: document.getElementById("itemMaintenanceDays"),
    itemLastServiced: document.getElementById("itemLastServiced"),
    itemSerial: document.getElementById("itemSerial"),
    itemNotes: document.getElementById("itemNotes"),

    toastContainer: document.getElementById("toastContainer")
  };

  // --- Utilities ---
  function todayISO(offsetDays = 0) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  function parseISODate(str) {
    if (!str) return null;
    const parts = str.split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function daysFromToday(dateStr) {
    const target = parseISODate(dateStr);
    if (!target) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((target - now) / 86400000);
  }

  function addDaysToISO(dateStr, days) {
    const d = parseISODate(dateStr);
    if (!d) return null;
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatDate(dateStr) {
    const d = parseISODate(dateStr);
    if (!d) return "—";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function formatCurrency(val) {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: val % 1 === 0 ? 0 : 2
    }).format(val || 0);
  }

  function escapeHtml(text) {
    const str = String(text ?? "");
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function generateId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return `item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // --- Item Status Evaluators ---
  function isLowStock(item) {
    return Number(item.minQuantity) > 0 && Number(item.quantity) <= Number(item.minQuantity);
  }

  function getCareInfo(item) {
    const interval = Number(item.maintenanceDays) || 0;
    if (interval <= 0) return null;
    const baseDate = item.lastServiced || item.purchaseDate || todayISO();
    const nextDue = addDaysToISO(baseDate, interval);
    const daysLeft = daysFromToday(nextDue);
    let status = "ok";
    if (daysLeft !== null) {
      if (daysLeft < 0) status = "overdue";
      else if (daysLeft <= 14) status = "due-soon";
    }
    return { interval, lastServiced: baseDate, nextDue, daysLeft, status };
  }

  function getWarrantyInfo(item) {
    if (!item.warrantyDate) return null;
    const daysLeft = daysFromToday(item.warrantyDate);
    if (daysLeft === null) return null;
    let status = "active";
    if (daysLeft < 0) status = "expired";
    else if (daysLeft <= 60) status = "expiring-soon";
    return { date: item.warrantyDate, daysLeft, status };
  }

  function needsCareAttention(item) {
    const care = getCareInfo(item);
    const warranty = getWarrantyInfo(item);
    const careAlert = care && (care.status === "overdue" || care.status === "due-soon");
    const warrantyAlert = warranty && warranty.status === "expiring-soon";
    return Boolean(careAlert || warrantyAlert);
  }

  // --- Sample Seed Data ---
  function createSampleItems() {
    const now = Date.now();
    return [
      {
        id: generateId(),
        name: "Breville Espresso Machine",
        room: "Kitchen",
        category: "Appliances",
        location: "Countertop, left of sink",
        quantity: 1,
        unit: "unit",
        minQuantity: 0,
        value: 699,
        purchaseDate: todayISO(-320),
        warrantyDate: todayISO(45),
        maintenanceDays: 60,
        lastServiced: todayISO(-65),
        serial: "BES870XL-4419",
        notes: "Run descaling tablet cycle every 2 months; uses charcoal water filter.",
        updatedAt: now - 1000 * 60 * 30
      },
      {
        id: generateId(),
        name: "Dishwasher Detergent Pods",
        room: "Kitchen",
        category: "Cleaning Supplies",
        location: "Under-sink pullout caddy",
        quantity: 6,
        unit: "pods",
        minQuantity: 10,
        value: 0.35,
        purchaseDate: todayISO(-40),
        warrantyDate: "",
        maintenanceDays: 0,
        lastServiced: "",
        serial: "",
        notes: "Fragrance-free plant-based pods.",
        updatedAt: now - 1000 * 60 * 120
      },
      {
        id: generateId(),
        name: "HVAC Pleated Air Filters (16x25x1)",
        room: "Utility / Hallway",
        category: "Tools & Hardware",
        location: "Hallway linen closet top shelf",
        quantity: 1,
        unit: "filters",
        minQuantity: 2,
        value: 18,
        purchaseDate: todayISO(-90),
        warrantyDate: "",
        maintenanceDays: 90,
        lastServiced: todayISO(-84),
        serial: "MERV-11",
        notes: "Arrow points toward blower unit when installing.",
        updatedAt: now - 1000 * 60 * 240
      },
      {
        id: generateId(),
        name: "Smoke & CO Detector Batteries (9V)",
        room: "Utility / Hallway",
        category: "Health & First Aid",
        location: "Utility drawer #2",
        quantity: 2,
        unit: "pcs",
        minQuantity: 4,
        value: 4.5,
        purchaseDate: todayISO(-200),
        warrantyDate: "",
        maintenanceDays: 180,
        lastServiced: todayISO(-190),
        serial: "",
        notes: "Test hallway, bedroom, and kitchen alarms on battery swap.",
        updatedAt: now - 1000 * 60 * 360
      },
      {
        id: generateId(),
        name: "LG OLED 55\" TV",
        room: "Living Room",
        category: "Electronics",
        location: "Media console wall mount",
        quantity: 1,
        unit: "unit",
        minQuantity: 0,
        value: 1299,
        purchaseDate: todayISO(-180),
        warrantyDate: todayISO(550),
        maintenanceDays: 0,
        lastServiced: "",
        serial: "LG-C3-98210A",
        notes: "Receipt archived in Home Folder.",
        updatedAt: now - 1000 * 60 * 500
      },
      {
        id: generateId(),
        name: "First Aid & Burn Kit",
        room: "Bathroom",
        category: "Health & First Aid",
        location: "Mirror cabinet middle shelf",
        quantity: 1,
        unit: "kit",
        minQuantity: 1,
        value: 34,
        purchaseDate: todayISO(-380),
        warrantyDate: "",
        maintenanceDays: 180,
        lastServiced: todayISO(-120),
        serial: "",
        notes: "Check antiseptic wipes and bandage stock twice a year.",
        updatedAt: now - 1000 * 60 * 640
      },
      {
        id: generateId(),
        name: "Ergonomic Desk Chair",
        room: "Office",
        category: "Furniture",
        location: "Workstation desk",
        quantity: 1,
        unit: "unit",
        minQuantity: 0,
        value: 420,
        purchaseDate: todayISO(-700),
        warrantyDate: todayISO(35),
        maintenanceDays: 0,
        lastServiced: "",
        serial: "HM-SAYL-204",
        notes: "12-year frame warranty, 3-year fabric coverage.",
        updatedAt: now - 1000 * 60 * 800
      },
      {
        id: generateId(),
        name: "Cordless Drill + Bit Set",
        room: "Garage",
        category: "Tools & Hardware",
        location: "Workbench pegboard",
        quantity: 1,
        unit: "set",
        minQuantity: 0,
        value: 145,
        purchaseDate: todayISO(-260),
        warrantyDate: todayISO(470),
        maintenanceDays: 0,
        lastServiced: "",
        serial: "DW-DCD771",
        notes: "Includes two 20V batteries and charger on shelf B.",
        updatedAt: now - 1000 * 60 * 900
      },
      {
        id: generateId(),
        name: "Emergency Drinking Water Jugs (1 Gal)",
        room: "Storage",
        category: "Pantry & Consumables",
        location: "Basement rack bottom row",
        quantity: 4,
        unit: "gallons",
        minQuantity: 6,
        value: 2,
        purchaseDate: todayISO(-150),
        warrantyDate: "",
        maintenanceDays: 180,
        lastServiced: todayISO(-150),
        serial: "",
        notes: "Rotate stock every 6 months.",
        updatedAt: now - 1000 * 60 * 1100
      },
      {
        id: generateId(),
        name: "House Deeds & Insurance Binder",
        room: "Office",
        category: "Documents & Keys",
        location: "Fireproof safe, bottom drawer",
        quantity: 1,
        unit: "binder",
        minQuantity: 0,
        value: 0,
        purchaseDate: todayISO(-400),
        warrantyDate: "",
        maintenanceDays: 365,
        lastServiced: todayISO(-200),
        serial: "",
        notes: "Review home insurance coverage annually.",
        updatedAt: now - 1000 * 60 * 1400
      }
    ];
  }

  // --- Persistence ---
  function loadItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = createSampleItems();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveItems() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
    } catch (err) {
      showToast("Unable to save changes to browser storage.");
    }
  }

  // --- Populate Select Options ---
  function populateSelects() {
    const roomOptions = ROOMS.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
    const catOptions = CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");

    el.filterRoom.innerHTML = `<option value="all">All Rooms</option>${roomOptions}`;
    el.filterCategory.innerHTML = `<option value="all">All Categories</option>${catOptions}`;
    el.itemRoom.innerHTML = roomOptions;
    el.itemCategory.innerHTML = catOptions;
  }

  // --- Filtering & Sorting ---
  function getFilteredItems() {
    const q = state.search.trim().toLowerCase();

    const list = state.items.filter((item) => {
      if (state.filterRoom !== "all" && item.room !== state.filterRoom) return false;
      if (state.filterCategory !== "all" && item.category !== state.filterCategory) return false;

      if (state.filterStatus === "low-stock" && !isLowStock(item)) return false;
      if (state.filterStatus === "care-due") {
        const care = getCareInfo(item);
        if (!care || care.status === "ok") return false;
      }
      if (state.filterStatus === "warranty-soon") {
        const w = getWarrantyInfo(item);
        if (!w || w.status !== "expiring-soon") return false;
      }

      if (q) {
        const haystack = [
          item.name,
          item.room,
          item.category,
          item.location,
          item.serial,
          item.notes
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      switch (state.sortBy) {
        case "name-asc":
          return a.name.localeCompare(b.name);
        case "qty-asc":
          return Number(a.quantity) - Number(b.quantity);
        case "value-desc":
          return Number(b.value || 0) * Number(b.quantity || 0) - Number(a.value || 0) * Number(a.quantity || 0);
        case "room-asc":
          return a.room.localeCompare(b.room) || a.name.localeCompare(b.name);
        case "updated-desc":
        default:
          return (b.updatedAt || 0) - (a.updatedAt || 0);
      }
    });

    return list;
  }

  // --- Summary & Sidebar Rendering ---
  function renderSummaryAndNav() {
    const totalItems = state.items.length;
    const totalUnits = state.items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
    const totalValue = state.items.reduce((sum, i) => sum + (Number(i.value) || 0) * (Number(i.quantity) || 0), 0);

    const roomCounts = new Map();
    for (const item of state.items) {
      roomCounts.set(item.room, (roomCounts.get(item.room) || 0) + 1);
    }

    const restockCount = state.items.filter(isLowStock).length;
    const careCount = state.items.filter(needsCareAttention).length;

    el.statTotalItems.textContent = String(totalItems);
    el.statTotalUnits.textContent = `${totalUnits} total ${totalUnits === 1 ? "unit" : "units"}`;
    el.statTotalValue.textContent = formatCurrency(totalValue);
    el.statRoomsActive.textContent = `Across ${roomCounts.size} ${roomCounts.size === 1 ? "room" : "rooms"}`;
    el.statRestockCount.textContent = String(restockCount);
    el.statCareCount.textContent = String(careCount);

    el.badgeAll.textContent = String(totalItems);
    el.badgeRooms.textContent = String(roomCounts.size);
    el.badgeRestock.textContent = restockCount > 0 ? String(restockCount) : "";
    el.badgeCare.textContent = careCount > 0 ? String(careCount) : "";

    // Nav active state
    el.navItems.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === state.view);
    });

    // Quick room filter pills
    const pills = [
      `<button class="room-pill ${state.view === "inventory" && state.filterRoom === "all" ? "active" : ""}" data-room-jump="all">
        <span>All Rooms</span>
        <span class="room-pill-count">${totalItems}</span>
      </button>`
    ];

    ROOMS.forEach((room) => {
      const count = roomCounts.get(room) || 0;
      if (count === 0) return;
      const isActive = state.view === "inventory" && state.filterRoom === room;
      pills.push(`
        <button class="room-pill ${isActive ? "active" : ""}" data-room-jump="${escapeHtml(room)}">
          <span>${escapeHtml(room)}</span>
          <span class="room-pill-count">${count}</span>
        </button>
      `);
    });
    el.sidebarRoomsList.innerHTML = pills.join("");
  }

  function renderActiveFilterChips() {
    const chips = [];
    if (state.view === "inventory") {
      if (state.filterRoom !== "all") {
        chips.push({ key: "room", label: `Room: ${state.filterRoom}` });
      }
      if (state.filterCategory !== "all") {
        chips.push({ key: "category", label: `Category: ${state.filterCategory}` });
      }
      if (state.filterStatus !== "all") {
        const map = {
          "low-stock": "Low Stock",
          "care-due": "Maintenance Due",
          "warranty-soon": "Warranty Expiring (60d)"
        };
        chips.push({ key: "status", label: `Status: ${map[state.filterStatus] || state.filterStatus}` });
      }
      if (state.search.trim()) {
        chips.push({ key: "search", label: `Search: "${state.search.trim()}"` });
      }
    }

    if (chips.length === 0) {
      el.activeFilters.hidden = true;
      el.activeFilters.innerHTML = "";
      return;
    }

    el.activeFilters.hidden = false;
    el.activeFilters.innerHTML =
      chips
        .map(
          (c) => `<button class="filter-chip" data-clear-filter="${c.key}" title="Clear filter">
            ${escapeHtml(c.label)} <span aria-hidden="true">&times;</span>
          </button>`
        )
        .join("") +
      `<button class="text-link" data-clear-filter="all">Clear all filters</button>`;
  }

  // --- View Renderers ---
  function renderItemTags(item) {
    const tags = [
      `<span class="tag room">${escapeHtml(item.room)}</span>`,
      `<span class="tag">${escapeHtml(item.category)}</span>`
    ];

    if (isLowStock(item)) {
      tags.push(`<span class="tag alert">Low Stock</span>`);
    }

    const care = getCareInfo(item);
    if (care) {
      if (care.status === "overdue") {
        tags.push(`<span class="tag alert">Care Overdue</span>`);
      } else if (care.status === "due-soon") {
        tags.push(`<span class="tag warn">Care Due in ${care.daysLeft}d</span>`);
      }
    }

    const warranty = getWarrantyInfo(item);
    if (warranty && warranty.status === "expiring-soon") {
      tags.push(`<span class="tag warn">Warranty ${warranty.daysLeft}d</span>`);
    }

    return tags.join("");
  }

  function renderInventoryView() {
    el.viewTitle.textContent =
      state.filterRoom !== "all" ? `${state.filterRoom} Items` : "All Household Items";
    el.viewSubtitle.textContent = "Track quantities, exact spots, warranties, and routine care.";
    el.inventoryControls.hidden = false;

    const items = getFilteredItems();

    if (items.length === 0) {
      const hasAny = state.items.length > 0;
      el.viewContainer.innerHTML = `
        <div class="empty-state">
          <h3>${hasAny ? "No matching items found" : "Your home inventory is empty"}</h3>
          <p>${
            hasAny
              ? "Try adjusting your search query or clearing active filters."
              : "Add your first appliance, pantry staple, tool, or document to get started."
          }</p>
          ${
            hasAny
              ? `<button class="btn btn-ghost" id="emptyResetFiltersBtn">Clear filters</button>`
              : `<button class="btn btn-primary" id="emptyAddItemBtn">+ Add First Item</button>`
          }
        </div>
      `;
      return;
    }

    if (state.layout === "table") {
      el.viewContainer.innerHTML = `
        <div class="table-wrap">
          <table class="items-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Room &amp; Spot</th>
                <th>Category</th>
                <th>Quantity</th>
                <th>Total Value</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map((item) => {
                  const totalVal = (Number(item.value) || 0) * (Number(item.quantity) || 0);
                  return `
                    <tr data-item-id="${escapeHtml(item.id)}">
                      <td>
                        <strong>${escapeHtml(item.name)}</strong>
                        ${item.serial ? `<div style="font-size:11.5px;color:var(--ink-muted)">#${escapeHtml(item.serial)}</div>` : ""}
                      </td>
                      <td>
                        <div>${escapeHtml(item.room)}</div>
                        ${item.location ? `<div style="font-size:12px;color:var(--ink-muted)">${escapeHtml(item.location)}</div>` : ""}
                      </td>
                      <td>${escapeHtml(item.category)}</td>
                      <td>
                        <div class="qty-stepper">
                          <button class="qty-btn" data-action="dec" data-id="${escapeHtml(item.id)}" ${item.quantity <= 0 ? "disabled" : ""} aria-label="Decrease quantity">&minus;</button>
                          <span class="qty-readout">${item.quantity} ${escapeHtml(item.unit || "pcs")}</span>
                          <button class="qty-btn" data-action="inc" data-id="${escapeHtml(item.id)}" aria-label="Increase quantity">+</button>
                        </div>
                      </td>
                      <td class="item-value">${totalVal > 0 ? formatCurrency(totalVal) : "—"}</td>
                      <td><div class="item-meta-line" style="margin-top:0">${renderStatusOnlyTags(item)}</div></td>
                      <td>
                        <div class="item-actions">
                          <button class="icon-btn" data-action="edit" data-id="${escapeHtml(item.id)}" title="Edit item" aria-label="Edit ${escapeHtml(item.name)}">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                          </button>
                          <button class="icon-btn" data-action="delete" data-id="${escapeHtml(item.id)}" title="Delete item" aria-label="Delete ${escapeHtml(item.name)}">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    // Grid View
    el.viewContainer.innerHTML = `
      <div class="items-grid">
        ${items
          .map((item) => {
            const totalVal = (Number(item.value) || 0) * (Number(item.quantity) || 0);
            return `
              <article class="item-card" data-item-id="${escapeHtml(item.id)}">
                <div class="item-card-top">
                  <div>
                    <h3 class="item-title">${escapeHtml(item.name)}</h3>
                    <div class="item-meta-line">${renderItemTags(item)}</div>
                  </div>
                  <div class="item-actions">
                    <button class="icon-btn" data-action="edit" data-id="${escapeHtml(item.id)}" title="Edit item" aria-label="Edit ${escapeHtml(item.name)}">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                    </button>
                    <button class="icon-btn" data-action="duplicate" data-id="${escapeHtml(item.id)}" title="Duplicate item" aria-label="Duplicate ${escapeHtml(item.name)}">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    </button>
                    <button class="icon-btn" data-action="delete" data-id="${escapeHtml(item.id)}" title="Delete item" aria-label="Delete ${escapeHtml(item.name)}">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                    </button>
                  </div>
                </div>

                ${
                  item.location
                    ? `<div class="item-location">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                        <span>${escapeHtml(item.location)}</span>
                      </div>`
                    : ""
                }

                ${item.notes ? `<p class="item-notes">${escapeHtml(item.notes)}</p>` : ""}

                <div class="item-card-footer">
                  <div class="qty-stepper">
                    <button class="qty-btn" data-action="dec" data-id="${escapeHtml(item.id)}" ${item.quantity <= 0 ? "disabled" : ""} aria-label="Decrease quantity">&minus;</button>
                    <span class="qty-readout">${item.quantity} ${escapeHtml(item.unit || "pcs")}</span>
                    <button class="qty-btn" data-action="inc" data-id="${escapeHtml(item.id)}" aria-label="Increase quantity">+</button>
                  </div>
                  <span class="item-value">${totalVal > 0 ? formatCurrency(totalVal) : ""}</span>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderStatusOnlyTags(item) {
    const tags = [];
    if (isLowStock(item)) tags.push(`<span class="tag alert">Low Stock</span>`);
    const care = getCareInfo(item);
    if (care) {
      if (care.status === "overdue") tags.push(`<span class="tag alert">Care Overdue</span>`);
      else if (care.status === "due-soon") tags.push(`<span class="tag warn">Care in ${care.daysLeft}d</span>`);
    }
    const w = getWarrantyInfo(item);
    if (w && w.status === "expiring-soon") {
      tags.push(`<span class="tag warn">Warranty ${w.daysLeft}d</span>`);
    }
    return tags.length ? tags.join("") : `<span class="tag ok">Good</span>`;
  }

  function renderRoomsView() {
    el.viewTitle.textContent = "Rooms Overview";
    el.viewSubtitle.textContent = "Browse items and total value grouped by room.";
    el.inventoryControls.hidden = true;

    const q = state.search.trim().toLowerCase();
    const roomStats = ROOMS.map((room) => {
      const roomItems = state.items.filter((i) => {
        if (i.room !== room) return false;
        if (!q) return true;
        return i.name.toLowerCase().includes(q) || (i.location || "").toLowerCase().includes(q);
      });
      const units = roomItems.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
      const val = roomItems.reduce((s, i) => s + (Number(i.value) || 0) * (Number(i.quantity) || 0), 0);
      const alerts = roomItems.filter((i) => isLowStock(i) || needsCareAttention(i)).length;
      return { room, count: roomItems.length, units, val, alerts };
    }).filter((r) => r.count > 0);

    if (roomStats.length === 0) {
      el.viewContainer.innerHTML = `
        <div class="empty-state">
          <h3>No rooms populated yet</h3>
          <p>Add household items and assign them to rooms to see room summaries here.</p>
          <button class="btn btn-primary" id="emptyAddItemBtn">+ Add Item</button>
        </div>
      `;
      return;
    }

    el.viewContainer.innerHTML = `
      <div class="rooms-grid">
        ${roomStats
          .map(
            (r) => `
            <article class="room-card" data-room-jump="${escapeHtml(r.room)}" tabindex="0" role="button">
              <div class="room-card-header">
                <h3 class="room-card-title">${escapeHtml(r.room)}</h3>
                ${r.alerts > 0 ? `<span class="tag warn">${r.alerts} attention</span>` : `<span class="tag ok">All set</span>`}
              </div>
              <div class="room-card-stats">
                <span><strong>${r.count}</strong> ${r.count === 1 ? "item" : "items"} (${r.units} units)</span>
                <span class="item-value">${formatCurrency(r.val)}</span>
              </div>
            </article>
          `
          )
          .join("")}
      </div>
    `;
  }

  function renderRestockView() {
    el.viewTitle.textContent = "Restock & Shopping List";
    el.viewSubtitle.textContent = "Items at or below their minimum stock threshold.";
    el.inventoryControls.hidden = true;

    const q = state.search.trim().toLowerCase();
    const lowItems = state.items
      .filter((item) => {
        if (!isLowStock(item)) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.room.toLowerCase().includes(q) ||
          (item.location || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(a.quantity) - Number(b.quantity));

    if (lowItems.length === 0) {
      el.viewContainer.innerHTML = `
        <div class="empty-state">
          <h3>Everything is stocked up</h3>
          <p>No items are currently at or below their low-stock alert threshold.</p>
        </div>
      `;
      return;
    }

    el.viewContainer.innerHTML = `
      <div class="list-panel">
        ${lowItems
          .map((item) => {
            const needed = Math.max(1, Number(item.minQuantity) - Number(item.quantity) + 1);
            return `
              <div class="list-row">
                <div class="list-row-info">
                  <div class="list-row-title">
                    <span>${escapeHtml(item.name)}</span>
                    <span class="tag room">${escapeHtml(item.room)}</span>
                    <span class="tag ${item.quantity === 0 ? "alert" : "warn"}">
                      ${item.quantity} / min ${item.minQuantity} ${escapeHtml(item.unit || "pcs")}
                    </span>
                  </div>
                  <div class="list-row-sub">
                    ${item.location ? `Stored in: ${escapeHtml(item.location)}` : escapeHtml(item.category)}
                    ${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}
                  </div>
                </div>
                <div class="list-row-actions">
                  <button class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(item.id)}">Edit</button>
                  <button class="btn btn-primary btn-sm" data-action="restock-one" data-id="${escapeHtml(item.id)}">+1 Restock</button>
                  <button class="btn btn-ghost btn-sm" data-action="restock-target" data-amount="${needed}" data-id="${escapeHtml(item.id)}" title="Add ${needed} to rise above minimum">
                    +${needed} Replenish
                  </button>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderMaintenanceView() {
    el.viewTitle.textContent = "Care Schedule & Warranties";
    el.viewSubtitle.textContent = "Keep appliances serviced and track active warranties.";
    el.inventoryControls.hidden = true;

    const q = state.search.trim().toLowerCase();
    const careItems = [];
    const warrantyItems = [];

    for (const item of state.items) {
      if (q && !item.name.toLowerCase().includes(q) && !item.room.toLowerCase().includes(q)) continue;
      const care = getCareInfo(item);
      if (care) careItems.push({ item, care });
      const warranty = getWarrantyInfo(item);
      if (warranty) warrantyItems.push({ item, warranty });
    }

    careItems.sort((a, b) => (a.care.daysLeft ?? 9999) - (b.care.daysLeft ?? 9999));
    warrantyItems.sort((a, b) => (a.warranty.daysLeft ?? 9999) - (b.warranty.daysLeft ?? 9999));

    if (careItems.length === 0 && warrantyItems.length === 0) {
      el.viewContainer.innerHTML = `
        <div class="empty-state">
          <h3>No care intervals or warranties tracked</h3>
          <p>Edit an item and set a Care Interval or Warranty Expiry date to track it here.</p>
        </div>
      `;
      return;
    }

    const careSection =
      careItems.length > 0
        ? `
        <h3 style="margin:0 0 10px;font-size:15px;color:var(--ink-secondary);">Routine Care &amp; Maintenance (${careItems.length})</h3>
        <div class="list-panel" style="margin-bottom:24px;">
          ${careItems
            .map(({ item, care }) => {
              let badgeClass = "ok";
              let badgeText = `Due in ${care.daysLeft}d`;
              if (care.status === "overdue") {
                badgeClass = "alert";
                badgeText = `Overdue by ${Math.abs(care.daysLeft)}d`;
              } else if (care.status === "due-soon") {
                badgeClass = "warn";
                badgeText = care.daysLeft === 0 ? "Due today" : `Due in ${care.daysLeft}d`;
              }
              return `
                <div class="list-row">
                  <div class="list-row-info">
                    <div class="list-row-title">
                      <span>${escapeHtml(item.name)}</span>
                      <span class="tag room">${escapeHtml(item.room)}</span>
                      <span class="tag ${badgeClass}">${badgeText}</span>
                    </div>
                    <div class="list-row-sub">
                      Every ${care.interval} days · Next: ${formatDate(care.nextDue)} · Last serviced: ${formatDate(care.lastServiced)}
                      ${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}
                    </div>
                  </div>
                  <div class="list-row-actions">
                    <button class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(item.id)}">Edit</button>
                    <button class="btn btn-primary btn-sm" data-action="mark-serviced" data-id="${escapeHtml(item.id)}">Mark Serviced Today</button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>`
        : "";

    const warrantySection =
      warrantyItems.length > 0
        ? `
        <h3 style="margin:0 0 10px;font-size:15px;color:var(--ink-secondary);">Warranties (${warrantyItems.length})</h3>
        <div class="list-panel">
          ${warrantyItems
            .map(({ item, warranty }) => {
              let badgeClass = "ok";
              let badgeText = `${warranty.daysLeft}d remaining`;
              if (warranty.status === "expired") {
                badgeClass = "";
                badgeText = `Expired ${Math.abs(warranty.daysLeft)}d ago`;
              } else if (warranty.status === "expiring-soon") {
                badgeClass = "warn";
                badgeText = warranty.daysLeft === 0 ? "Expires today" : `Expires in ${warranty.daysLeft}d`;
              }
              return `
                <div class="list-row">
                  <div class="list-row-info">
                    <div class="list-row-title">
                      <span>${escapeHtml(item.name)}</span>
                      <span class="tag room">${escapeHtml(item.room)}</span>
                      <span class="tag ${badgeClass}">${badgeText}</span>
                    </div>
                    <div class="list-row-sub">
                      Expires: ${formatDate(warranty.date)}
                      ${item.purchaseDate ? ` · Purchased: ${formatDate(item.purchaseDate)}` : ""}
                      ${item.serial ? ` · Model/SN: ${escapeHtml(item.serial)}` : ""}
                    </div>
                  </div>
                  <div class="list-row-actions">
                    <button class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(item.id)}">Edit</button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>`
        : "";

    el.viewContainer.innerHTML = careSection + warrantySection;
  }

  function render() {
    renderSummaryAndNav();
    renderActiveFilterChips();

    if (state.view === "inventory") renderInventoryView();
    else if (state.view === "rooms") renderRoomsView();
    else if (state.view === "restock") renderRestockView();
    else if (state.view === "maintenance") renderMaintenanceView();
  }

  // --- Modal Logic ---
  function openModal(item = null) {
    el.itemForm.reset();
    if (item) {
      state.editingId = item.id;
      el.modalTitle.textContent = "Edit Household Item";
      el.itemId.value = item.id;
      el.itemName.value = item.name || "";
      el.itemRoom.value = ROOMS.includes(item.room) ? item.room : ROOMS[0];
      el.itemCategory.value = CATEGORIES.includes(item.category) ? item.category : CATEGORIES[0];
      el.itemLocation.value = item.location || "";
      el.itemQuantity.value = item.quantity ?? 1;
      el.itemUnit.value = item.unit || "pcs";
      el.itemMinQty.value = item.minQuantity ?? 0;
      el.itemValue.value = item.value ? String(item.value) : "";
      el.itemPurchaseDate.value = item.purchaseDate || "";
      el.itemWarrantyDate.value = item.warrantyDate || "";
      el.itemMaintenanceDays.value = item.maintenanceDays ? String(item.maintenanceDays) : "";
      el.itemLastServiced.value = item.lastServiced || "";
      el.itemSerial.value = item.serial || "";
      el.itemNotes.value = item.notes || "";
    } else {
      state.editingId = null;
      el.modalTitle.textContent = "Add Household Item";
      el.itemId.value = "";
      el.itemRoom.value = state.filterRoom !== "all" ? state.filterRoom : ROOMS[0];
      el.itemCategory.value = state.filterCategory !== "all" ? state.filterCategory : CATEGORIES[0];
      el.itemQuantity.value = 1;
      el.itemUnit.value = "pcs";
      el.itemMinQty.value = 0;
    }

    el.itemModal.hidden = false;
    setTimeout(() => el.itemName.focus(), 20);
  }

  function closeModal() {
    el.itemModal.hidden = true;
    state.editingId = null;
  }

  // --- Item Mutations ---
  function adjustQuantity(id, delta) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    const next = Math.max(0, (Number(item.quantity) || 0) + delta);
    if (next === item.quantity) return;
    item.quantity = next;
    item.updatedAt = Date.now();
    saveItems();
    render();
  }

  function deleteItem(id) {
    const index = state.items.findIndex((i) => i.id === id);
    if (index === -1) return;
    const [removed] = state.items.splice(index, 1);
    saveItems();
    render();

    showToast(`Deleted "${removed.name}"`, {
      actionLabel: "Undo",
      onAction: () => {
        state.items.splice(index, 0, removed);
        saveItems();
        render();
      }
    });
  }

  function duplicateItem(id) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    const copy = {
      ...item,
      id: generateId(),
      name: `${item.name} (Copy)`,
      updatedAt: Date.now()
    };
    state.items.unshift(copy);
    saveItems();
    render();
    showToast(`Duplicated "${item.name}"`);
  }

  function markServicedToday(id) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    item.lastServiced = todayISO();
    item.updatedAt = Date.now();
    saveItems();
    render();
    showToast(`Marked "${item.name}" serviced today.`);
  }

  // --- Toast Notifications ---
  function showToast(message, options = {}) {
    const toast = document.createElement("div");
    toast.className = "toast";
    const span = document.createElement("span");
    span.textContent = message;
    toast.appendChild(span);

    if (options.actionLabel && typeof options.onAction === "function") {
      const btn = document.createElement("button");
      btn.className = "toast-action";
      btn.textContent = options.actionLabel;
      btn.addEventListener("click", () => {
        options.onAction();
        toast.remove();
      });
      toast.appendChild(btn);
    }

    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 4500);
  }

  // --- Import / Export ---
  function exportInventory() {
    const payload = {
      app: "HomeKeep",
      version: 1,
      exportedAt: new Date().toISOString(),
      items: state.items
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `homekeep-inventory-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Inventory exported as JSON.");
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const imported = Array.isArray(parsed) ? parsed : parsed.items;
        if (!Array.isArray(imported)) {
          showToast("Invalid JSON format: expected an items array.");
          return;
        }
        const normalized = imported
          .filter((x) => x && typeof x.name === "string" && x.name.trim())
          .map((x) => ({
            id: x.id || generateId(),
            name: x.name.trim(),
            room: ROOMS.includes(x.room) ? x.room : ROOMS[0],
            category: CATEGORIES.includes(x.category) ? x.category : "Other",
            location: String(x.location || ""),
            quantity: Math.max(0, Number(x.quantity) || 0),
            unit: String(x.unit || "pcs"),
            minQuantity: Math.max(0, Number(x.minQuantity) || 0),
            value: Math.max(0, Number(x.value) || 0),
            purchaseDate: String(x.purchaseDate || ""),
            warrantyDate: String(x.warrantyDate || ""),
            maintenanceDays: Math.max(0, Number(x.maintenanceDays) || 0),
            lastServiced: String(x.lastServiced || ""),
            serial: String(x.serial || ""),
            notes: String(x.notes || ""),
            updatedAt: Number(x.updatedAt) || Date.now()
          }));

        state.items = normalized;
        saveItems();
        render();
        showToast(`Imported ${normalized.length} household items.`);
      } catch {
        showToast("Could not parse JSON file.");
      }
    };
    reader.readAsText(file);
  }

  // --- Mobile Sidebar Drawer ---
  function setSidebarOpen(open) {
    el.sidebar.classList.toggle("open", open);
    el.sidebarBackdrop.classList.toggle("open", open);
  }

  // --- Event Binding ---
  function bindEvents() {
    el.openSidebarBtn.addEventListener("click", () => setSidebarOpen(true));
    el.closeSidebarBtn.addEventListener("click", () => setSidebarOpen(false));
    el.sidebarBackdrop.addEventListener("click", () => setSidebarOpen(false));

    // View Switching
    el.navItems.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.view = btn.dataset.view;
        setSidebarOpen(false);
        render();
      });
    });

    // Stat Card Shortcuts
    const openRestock = () => {
      state.view = "restock";
      render();
    };
    const openCare = () => {
      state.view = "maintenance";
      render();
    };
    el.statRestockCard.addEventListener("click", openRestock);
    el.statRestockCard.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openRestock();
      }
    });
    el.statCareCard.addEventListener("click", openCare);
    el.statCareCard.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openCare();
      }
    });

    // Search
    el.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      render();
    });

    // Filters & Sort
    el.filterRoom.addEventListener("change", (e) => {
      state.filterRoom = e.target.value;
      render();
    });
    el.filterCategory.addEventListener("change", (e) => {
      state.filterCategory = e.target.value;
      render();
    });
    el.filterStatus.addEventListener("change", (e) => {
      state.filterStatus = e.target.value;
      render();
    });
    el.sortBy.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      render();
    });

    // Layout Toggle
    el.gridViewBtn.addEventListener("click", () => {
      state.layout = "grid";
      el.gridViewBtn.classList.add("active");
      el.gridViewBtn.setAttribute("aria-pressed", "true");
      el.tableViewBtn.classList.remove("active");
      el.tableViewBtn.setAttribute("aria-pressed", "false");
      render();
    });
    el.tableViewBtn.addEventListener("click", () => {
      state.layout = "table";
      el.tableViewBtn.classList.add("active");
      el.tableViewBtn.setAttribute("aria-pressed", "true");
      el.gridViewBtn.classList.remove("active");
      el.gridViewBtn.setAttribute("aria-pressed", "false");
      render();
    });

    // Sidebar Quick Room Jump
    el.sidebarRoomsList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-room-jump]");
      if (!btn) return;
      state.view = "inventory";
      state.filterRoom = btn.dataset.roomJump;
      el.filterRoom.value = state.filterRoom;
      setSidebarOpen(false);
      render();
    });

    // Active Filter Chip Clear
    el.activeFilters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-clear-filter]");
      if (!btn) return;
      const key = btn.dataset.clearFilter;
      if (key === "room" || key === "all") {
        state.filterRoom = "all";
        el.filterRoom.value = "all";
      }
      if (key === "category" || key === "all") {
        state.filterCategory = "all";
        el.filterCategory.value = "all";
      }
      if (key === "status" || key === "all") {
        state.filterStatus = "all";
        el.filterStatus.value = "all";
      }
      if (key === "search" || key === "all") {
        state.search = "";
        el.searchInput.value = "";
      }
      render();
    });

    // Dynamic View Container Delegation
    el.viewContainer.addEventListener("click", (e) => {
      if (e.target.closest("#emptyAddItemBtn")) {
        openModal();
        return;
      }
      if (e.target.closest("#emptyResetFiltersBtn")) {
        state.filterRoom = "all";
        state.filterCategory = "all";
        state.filterStatus = "all";
        state.search = "";
        el.filterRoom.value = "all";
        el.filterCategory.value = "all";
        el.filterStatus.value = "all";
        el.searchInput.value = "";
        render();
        return;
      }

      const roomCard = e.target.closest(".room-card[data-room-jump]");
      if (roomCard) {
        state.view = "inventory";
        state.filterRoom = roomCard.dataset.roomJump;
        el.filterRoom.value = state.filterRoom;
        render();
        return;
      }

      const actionBtn = e.target.closest("[data-action]");
      if (!actionBtn) return;
      const action = actionBtn.dataset.action;
      const id = actionBtn.dataset.id;

      if (action === "inc") adjustQuantity(id, 1);
      else if (action === "dec") adjustQuantity(id, -1);
      else if (action === "restock-one") {
        adjustQuantity(id, 1);
        showToast("Added 1 to stock.");
      } else if (action === "restock-target") {
        const amount = Number(actionBtn.dataset.amount) || 1;
        adjustQuantity(id, amount);
        showToast(`Replenished +${amount} units.`);
      } else if (action === "mark-serviced") markServicedToday(id);
      else if (action === "edit") {
        const item = state.items.find((i) => i.id === id);
        if (item) openModal(item);
      } else if (action === "duplicate") duplicateItem(id);
      else if (action === "delete") deleteItem(id);
    });

    el.viewContainer.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const roomCard = e.target.closest(".room-card[data-room-jump]");
        if (roomCard) {
          e.preventDefault();
          state.view = "inventory";
          state.filterRoom = roomCard.dataset.roomJump;
          el.filterRoom.value = state.filterRoom;
          render();
        }
      }
    });

    // Modal Open / Close / Submit
    el.addItemBtn.addEventListener("click", () => openModal());
    el.closeModalBtn.addEventListener("click", closeModal);
    el.cancelModalBtn.addEventListener("click", closeModal);
    el.itemModal.addEventListener("click", (e) => {
      if (e.target === el.itemModal) closeModal();
    });

    el.itemForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = el.itemName.value.trim();
      if (!name) return;

      const payload = {
        id: state.editingId || generateId(),
        name,
        room: el.itemRoom.value,
        category: el.itemCategory.value,
        location: el.itemLocation.value.trim(),
        quantity: Math.max(0, Number(el.itemQuantity.value) || 0),
        unit: el.itemUnit.value.trim() || "pcs",
        minQuantity: Math.max(0, Number(el.itemMinQty.value) || 0),
        value: Math.max(0, Number(el.itemValue.value) || 0),
        purchaseDate: el.itemPurchaseDate.value,
        warrantyDate: el.itemWarrantyDate.value,
        maintenanceDays: Math.max(0, Number(el.itemMaintenanceDays.value) || 0),
        lastServiced: el.itemLastServiced.value,
        serial: el.itemSerial.value.trim(),
        notes: el.itemNotes.value.trim(),
        updatedAt: Date.now()
      };

      if (state.editingId) {
        const idx = state.items.findIndex((i) => i.id === state.editingId);
        if (idx !== -1) state.items[idx] = payload;
        showToast(`Updated "${payload.name}"`);
      } else {
        state.items.unshift(payload);
        showToast(`Added "${payload.name}"`);
      }

      saveItems();
      closeModal();
      render();
    });

    // Export / Import / Reset
    el.exportBtn.addEventListener("click", exportInventory);
    el.importInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      handleImportFile(file);
      e.target.value = "";
    });

    el.restoreSampleBtn.addEventListener("click", () => {
      if (state.items.length > 0 && !confirm("Replace current items with sample household data?")) {
        return;
      }
      state.items = createSampleItems();
      saveItems();
      render();
      showToast("Sample household data loaded.");
    });

    el.clearAllBtn.addEventListener("click", () => {
      if (state.items.length === 0) return;
      if (!confirm("Delete all items from your household inventory? This cannot be undone.")) {
        return;
      }
      state.items = [];
      saveItems();
      render();
      showToast("All items cleared.");
    });

    // Global Keyboard Shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!el.itemModal.hidden) closeModal();
        else setSidebarOpen(false);
        return;
      }

      const tag = document.activeElement?.tagName;
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "/" && !isTyping && el.itemModal.hidden) {
        e.preventDefault();
        el.searchInput.focus();
      }
    });
  }

  // --- Boot ---
  function init() {
    populateSelects();
    state.items = loadItems();
    bindEvents();
    render();
  }

  init();
})();
