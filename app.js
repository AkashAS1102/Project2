(() => {
  "use strict";

  const S = window.HomeKeepStore;
  const UI = window.HomeKeepUI;

  const params = new URLSearchParams(window.location.search);
  const initialRoom = params.get("room");

  const state = {
    items: S.loadItems(),
    layout: "grid", // grid | table
    search: "",
    filterRoom: initialRoom && S.ROOMS.includes(initialRoom) ? initialRoom : "all",
    filterCategory: "all",
    filterStatus: "all",
    sortBy: "updated-desc"
  };

  const el = {
    searchInput: document.getElementById("searchInput"),
    statTotalItems: document.getElementById("statTotalItems"),
    statTotalUnits: document.getElementById("statTotalUnits"),
    statTotalValue: document.getElementById("statTotalValue"),
    statRoomsActive: document.getElementById("statRoomsActive"),
    statRestockCount: document.getElementById("statRestockCount"),
    statCareCount: document.getElementById("statCareCount"),
    viewTitle: document.getElementById("viewTitle"),
    filterRoom: document.getElementById("filterRoom"),
    filterCategory: document.getElementById("filterCategory"),
    filterStatus: document.getElementById("filterStatus"),
    sortBy: document.getElementById("sortBy"),
    gridViewBtn: document.getElementById("gridViewBtn"),
    tableViewBtn: document.getElementById("tableViewBtn"),
    activeFilters: document.getElementById("activeFilters"),
    viewContainer: document.getElementById("viewContainer")
  };

  function populateSelects() {
    el.filterRoom.innerHTML =
      `<option value="all">All Rooms</option>` +
      S.ROOMS.map((r) => `<option value="${S.escapeHtml(r)}">${S.escapeHtml(r)}</option>`).join("");
    el.filterCategory.innerHTML =
      `<option value="all">All Categories</option>` +
      S.CATEGORIES.map((c) => `<option value="${S.escapeHtml(c)}">${S.escapeHtml(c)}</option>`).join("");

    el.filterRoom.value = state.filterRoom;
  }

  function getFilteredItems() {
    const q = state.search.trim().toLowerCase();

    const list = state.items.filter((item) => {
      if (state.filterRoom !== "all" && item.room !== state.filterRoom) return false;
      if (state.filterCategory !== "all" && item.category !== state.filterCategory) return false;

      if (state.filterStatus === "low-stock" && !S.isLowStock(item)) return false;
      if (state.filterStatus === "care-due") {
        const care = S.getCareInfo(item);
        if (!care || care.status === "ok") return false;
      }
      if (state.filterStatus === "warranty-soon") {
        const w = S.getWarrantyInfo(item);
        if (!w || w.status !== "expiring-soon") return false;
      }

      if (q) {
        const haystack = [item.name, item.room, item.category, item.location, item.serial, item.notes]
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

  function renderStats() {
    const c = S.getSummaryCounts(state.items);
    el.statTotalItems.textContent = String(c.totalItems);
    el.statTotalUnits.textContent = `${c.totalUnits} total ${c.totalUnits === 1 ? "unit" : "units"}`;
    el.statTotalValue.textContent = S.formatCurrency(c.totalValue);
    el.statRoomsActive.textContent = `Across ${c.roomCounts.size} ${c.roomCounts.size === 1 ? "room" : "rooms"}`;
    el.statRestockCount.textContent = String(c.restockCount);
    el.statCareCount.textContent = String(c.careCount);
  }

  function renderActiveFilterChips() {
    const chips = [];
    if (state.filterRoom !== "all") chips.push({ key: "room", label: `Room: ${state.filterRoom}` });
    if (state.filterCategory !== "all") chips.push({ key: "category", label: `Category: ${state.filterCategory}` });
    if (state.filterStatus !== "all") {
      const map = {
        "low-stock": "Low Stock",
        "care-due": "Maintenance Due",
        "warranty-soon": "Warranty Expiring (60d)"
      };
      chips.push({ key: "status", label: `Status: ${map[state.filterStatus] || state.filterStatus}` });
    }
    if (state.search.trim()) chips.push({ key: "search", label: `Search: "${state.search.trim()}"` });

    if (chips.length === 0) {
      el.activeFilters.hidden = true;
      el.activeFilters.innerHTML = "";
      return;
    }

    el.activeFilters.hidden = false;
    el.activeFilters.innerHTML =
      chips
        .map(
          (c) =>
            `<button class="filter-chip" data-clear-filter="${c.key}" title="Clear filter">${S.escapeHtml(c.label)} <span aria-hidden="true">&times;</span></button>`
        )
        .join("") + `<button class="text-link" data-clear-filter="all">Clear all filters</button>`;
  }

  function renderItemTags(item) {
    const tags = [
      `<span class="tag room">${S.escapeHtml(item.room)}</span>`,
      `<span class="tag">${S.escapeHtml(item.category)}</span>`
    ];
    if (S.isLowStock(item)) tags.push(`<span class="tag alert">Low Stock</span>`);
    const care = S.getCareInfo(item);
    if (care) {
      if (care.status === "overdue") tags.push(`<span class="tag alert">Care Overdue</span>`);
      else if (care.status === "due-soon") tags.push(`<span class="tag warn">Care Due in ${care.daysLeft}d</span>`);
    }
    const warranty = S.getWarrantyInfo(item);
    if (warranty && warranty.status === "expiring-soon") {
      tags.push(`<span class="tag warn">Warranty ${warranty.daysLeft}d</span>`);
    }
    return tags.join("");
  }

  function renderStatusOnlyTags(item) {
    const tags = [];
    if (S.isLowStock(item)) tags.push(`<span class="tag alert">Low Stock</span>`);
    const care = S.getCareInfo(item);
    if (care) {
      if (care.status === "overdue") tags.push(`<span class="tag alert">Care Overdue</span>`);
      else if (care.status === "due-soon") tags.push(`<span class="tag warn">Care in ${care.daysLeft}d</span>`);
    }
    const w = S.getWarrantyInfo(item);
    if (w && w.status === "expiring-soon") tags.push(`<span class="tag warn">Warranty ${w.daysLeft}d</span>`);
    return tags.length ? tags.join("") : `<span class="tag ok">Good</span>`;
  }

  function renderInventory() {
    el.viewTitle.textContent =
      state.filterRoom !== "all" ? `${state.filterRoom} Items` : "All Household Items";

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
                    <tr>
                      <td>
                        <strong>${S.escapeHtml(item.name)}</strong>
                        ${item.serial ? `<div style="font-size:11.5px;color:var(--ink-muted)">#${S.escapeHtml(item.serial)}</div>` : ""}
                      </td>
                      <td>
                        <div>${S.escapeHtml(item.room)}</div>
                        ${item.location ? `<div style="font-size:12px;color:var(--ink-muted)">${S.escapeHtml(item.location)}</div>` : ""}
                      </td>
                      <td>${S.escapeHtml(item.category)}</td>
                      <td>
                        <div class="qty-stepper">
                          <button class="qty-btn" data-action="dec" data-id="${S.escapeHtml(item.id)}" ${item.quantity <= 0 ? "disabled" : ""} aria-label="Decrease quantity">&minus;</button>
                          <span class="qty-readout">${item.quantity} ${S.escapeHtml(item.unit || "pcs")}</span>
                          <button class="qty-btn" data-action="inc" data-id="${S.escapeHtml(item.id)}" aria-label="Increase quantity">+</button>
                        </div>
                      </td>
                      <td class="item-value">${totalVal > 0 ? S.formatCurrency(totalVal) : "—"}</td>
                      <td><div class="item-meta-line" style="margin-top:0">${renderStatusOnlyTags(item)}</div></td>
                      <td>
                        <div class="item-actions">
                          <button class="icon-btn" data-action="edit" data-id="${S.escapeHtml(item.id)}" title="Edit item">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                          </button>
                          <button class="icon-btn" data-action="delete" data-id="${S.escapeHtml(item.id)}" title="Delete item">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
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

    el.viewContainer.innerHTML = `
      <div class="items-grid">
        ${items
          .map((item) => {
            const totalVal = (Number(item.value) || 0) * (Number(item.quantity) || 0);
            return `
              <article class="item-card">
                <div class="item-card-top">
                  <div>
                    <h3 class="item-title">${S.escapeHtml(item.name)}</h3>
                    <div class="item-meta-line">${renderItemTags(item)}</div>
                  </div>
                  <div class="item-actions">
                    <button class="icon-btn" data-action="edit" data-id="${S.escapeHtml(item.id)}" title="Edit item">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                    </button>
                    <button class="icon-btn" data-action="duplicate" data-id="${S.escapeHtml(item.id)}" title="Duplicate item">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    </button>
                    <button class="icon-btn" data-action="delete" data-id="${S.escapeHtml(item.id)}" title="Delete item">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                    </button>
                  </div>
                </div>
                ${
                  item.location
                    ? `<div class="item-location">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                        <span>${S.escapeHtml(item.location)}</span>
                      </div>`
                    : ""
                }
                ${item.notes ? `<p class="item-notes">${S.escapeHtml(item.notes)}</p>` : ""}
                <div class="item-card-footer">
                  <div class="qty-stepper">
                    <button class="qty-btn" data-action="dec" data-id="${S.escapeHtml(item.id)}" ${item.quantity <= 0 ? "disabled" : ""} aria-label="Decrease quantity">&minus;</button>
                    <span class="qty-readout">${item.quantity} ${S.escapeHtml(item.unit || "pcs")}</span>
                    <button class="qty-btn" data-action="inc" data-id="${S.escapeHtml(item.id)}" aria-label="Increase quantity">+</button>
                  </div>
                  <span class="item-value">${totalVal > 0 ? S.formatCurrency(totalVal) : ""}</span>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderAll() {
    UI.renderSidebarShell("inventory", state.items);
    renderStats();
    renderActiveFilterChips();
    renderInventory();
  }

  function adjustQuantity(id, delta) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    const next = Math.max(0, (Number(item.quantity) || 0) + delta);
    if (next === item.quantity) return;
    item.quantity = next;
    item.updatedAt = Date.now();
    S.saveItems(state.items);
    renderAll();
  }

  function deleteItem(id) {
    const idx = state.items.findIndex((i) => i.id === id);
    if (idx === -1) return;
    const [removed] = state.items.splice(idx, 1);
    S.saveItems(state.items);
    renderAll();

    UI.showToast(`Deleted "${removed.name}"`, {
      actionLabel: "Undo",
      onAction: () => {
        state.items.splice(idx, 0, removed);
        S.saveItems(state.items);
        renderAll();
      }
    });
  }

  function duplicateItem(id) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    state.items.unshift({
      ...item,
      id: S.generateId(),
      name: `${item.name} (Copy)`,
      updatedAt: Date.now()
    });
    S.saveItems(state.items);
    renderAll();
    UI.showToast(`Duplicated "${item.name}"`);
  }

  function bindEvents() {
    el.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderAll();
    });

    el.filterRoom.addEventListener("change", (e) => {
      state.filterRoom = e.target.value;
      renderAll();
    });
    el.filterCategory.addEventListener("change", (e) => {
      state.filterCategory = e.target.value;
      renderAll();
    });
    el.filterStatus.addEventListener("change", (e) => {
      state.filterStatus = e.target.value;
      renderAll();
    });
    el.sortBy.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      renderAll();
    });

    el.gridViewBtn.addEventListener("click", () => {
      state.layout = "grid";
      el.gridViewBtn.classList.add("active");
      el.gridViewBtn.setAttribute("aria-pressed", "true");
      el.tableViewBtn.classList.remove("active");
      el.tableViewBtn.setAttribute("aria-pressed", "false");
      renderInventory();
    });
    el.tableViewBtn.addEventListener("click", () => {
      state.layout = "table";
      el.tableViewBtn.classList.add("active");
      el.tableViewBtn.setAttribute("aria-pressed", "true");
      el.gridViewBtn.classList.remove("active");
      el.gridViewBtn.setAttribute("aria-pressed", "false");
      renderInventory();
    });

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
      renderAll();
    });

    el.viewContainer.addEventListener("click", (e) => {
      if (e.target.closest("#emptyAddItemBtn")) {
        UI.openItemModal(null, {
          room: state.filterRoom !== "all" ? state.filterRoom : undefined,
          category: state.filterCategory !== "all" ? state.filterCategory : undefined
        });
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
        renderAll();
        return;
      }

      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;

      if (action === "inc") adjustQuantity(id, 1);
      else if (action === "dec") adjustQuantity(id, -1);
      else if (action === "edit") {
        const item = state.items.find((i) => i.id === id);
        if (item) UI.openItemModal(item);
      } else if (action === "duplicate") duplicateItem(id);
      else if (action === "delete") deleteItem(id);
    });
  }

  populateSelects();
  UI.initShared({
    activePage: "inventory",
    getItems: () => state.items,
    onItemsChanged: (next) => {
      state.items = next;
      renderAll();
    },
    onItemSaved: (payload, wasEdit) => {
      if (wasEdit) {
        const idx = state.items.findIndex((i) => i.id === payload.id);
        if (idx !== -1) state.items[idx] = payload;
        UI.showToast(`Updated "${payload.name}"`);
      } else {
        state.items.unshift(payload);
        UI.showToast(`Added "${payload.name}"`);
      }
      S.saveItems(state.items);
      renderAll();
    }
  });

  bindEvents();
  renderAll();
})();
