(() => {
  "use strict";

  const S = window.HomeKeepStore;
  const UI = window.HomeKeepUI;

  const state = {
    items: S.loadItems(),
    search: ""
  };

  const el = {
    searchInput: document.getElementById("searchInput"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    printReportBtn: document.getElementById("printReportBtn"),
    insTotalValue: document.getElementById("insTotalValue"),
    insItemCount: document.getElementById("insItemCount"),
    insTopRoom: document.getElementById("insTopRoom"),
    insTopRoomValue: document.getElementById("insTopRoomValue"),
    insActiveWarranties: document.getElementById("insActiveWarranties"),
    insExpiringWarranties: document.getElementById("insExpiringWarranties"),
    insSerialCount: document.getElementById("insSerialCount"),
    chartsGrid: document.getElementById("chartsGrid"),
    ledgerCount: document.getElementById("ledgerCount"),
    ledgerContainer: document.getElementById("ledgerContainer")
  };

  function aggregateBy(items, keyFn) {
    const map = new Map();
    for (const item of items) {
      const key = keyFn(item);
      const entry = map.get(key) || { label: key, count: 0, value: 0 };
      entry.count += 1;
      entry.value += (Number(item.value) || 0) * (Number(item.quantity) || 0);
      map.set(key, entry);
    }
    return [...map.values()].sort((a, b) => b.value - a.value || b.count - a.count);
  }

  function renderBarList(entries, secondary = false) {
    if (entries.length === 0) {
      return `<p style="margin:0;font-size:13px;color:var(--ink-muted);">No items recorded yet.</p>`;
    }
    const maxVal = Math.max(1, ...entries.map((e) => e.value));
    return `
      <div class="bar-list">
        ${entries
          .map((entry) => {
            const pct = Math.round((entry.value / maxVal) * 100);
            return `
              <div class="bar-item">
                <div class="bar-label-row">
                  <span class="bar-label">${S.escapeHtml(entry.label)}</span>
                  <span class="bar-metric">${entry.count} item${entry.count === 1 ? "" : "s"} · ${S.formatCurrency(entry.value)}</span>
                </div>
                <div class="bar-track">
                  <div class="bar-fill ${secondary ? "secondary" : ""}" style="width:${pct}%"></div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderAnalytics() {
    UI.renderSidebarShell("analytics", state.items);

    const totalValue = state.items.reduce(
      (s, i) => s + (Number(i.value) || 0) * (Number(i.quantity) || 0),
      0
    );
    const byRoom = aggregateBy(state.items, (i) => i.room);
    const byCategory = aggregateBy(state.items, (i) => i.category);

    let activeWarranties = 0;
    let expiringSoon = 0;
    let serialRecorded = 0;
    for (const item of state.items) {
      if (item.serial && item.serial.trim()) serialRecorded += 1;
      const w = S.getWarrantyInfo(item);
      if (w && w.status !== "expired") {
        activeWarranties += 1;
        if (w.status === "expiring-soon") expiringSoon += 1;
      }
    }

    el.insTotalValue.textContent = S.formatCurrency(totalValue);
    el.insItemCount.textContent = `${state.items.length} tracked items`;
    if (byRoom.length > 0) {
      el.insTopRoom.textContent = byRoom[0].label;
      el.insTopRoomValue.textContent = S.formatCurrency(byRoom[0].value);
    } else {
      el.insTopRoom.textContent = "—";
      el.insTopRoomValue.textContent = "$0";
    }
    el.insActiveWarranties.textContent = String(activeWarranties);
    el.insExpiringWarranties.textContent = `${expiringSoon} expiring within 60d`;
    el.insSerialCount.textContent = String(serialRecorded);

    el.chartsGrid.innerHTML = `
      <article class="analytics-card">
        <div class="analytics-card-header">
          <h3>Value by Room</h3>
          <span>Sorted highest to lowest</span>
        </div>
        ${renderBarList(byRoom, false)}
      </article>
      <article class="analytics-card">
        <div class="analytics-card-header">
          <h3>Value by Category</h3>
          <span>Sorted highest to lowest</span>
        </div>
        ${renderBarList(byCategory, true)}
      </article>
    `;

    const q = state.search.trim().toLowerCase();
    const ledgerItems = state.items
      .filter((item) => {
        if (!q) return true;
        return [item.name, item.room, item.category, item.serial, item.location]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort(
        (a, b) =>
          (Number(b.value) || 0) * (Number(b.quantity) || 0) -
          (Number(a.value) || 0) * (Number(a.quantity) || 0)
      );

    el.ledgerCount.textContent = String(ledgerItems.length);

    if (ledgerItems.length === 0) {
      el.ledgerContainer.innerHTML = `
        <div class="empty-state">
          <h3>No items in ledger</h3>
          <p>Add household items with values or serial numbers to generate an insurance register.</p>
        </div>
      `;
      return;
    }

    el.ledgerContainer.innerHTML = `
      <div class="table-wrap">
        <table class="items-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Room</th>
              <th>Category</th>
              <th>Model / Serial #</th>
              <th>Purchased</th>
              <th>Qty</th>
              <th>Total Value</th>
            </tr>
          </thead>
          <tbody>
            ${ledgerItems
              .map((item) => {
                const total = (Number(item.value) || 0) * (Number(item.quantity) || 0);
                return `
                  <tr>
                    <td>
                      <strong>${S.escapeHtml(item.name)}</strong>
                      ${item.location ? `<div style="font-size:12px;color:var(--ink-muted)">${S.escapeHtml(item.location)}</div>` : ""}
                    </td>
                    <td>${S.escapeHtml(item.room)}</td>
                    <td>${S.escapeHtml(item.category)}</td>
                    <td style="font-family:var(--font-mono);font-size:12.5px;">${item.serial ? S.escapeHtml(item.serial) : "—"}</td>
                    <td>${S.formatDate(item.purchaseDate)}</td>
                    <td style="font-family:var(--font-mono);">${item.quantity} ${S.escapeHtml(item.unit || "pcs")}</td>
                    <td class="item-value">${total > 0 ? S.formatCurrency(total) : "—"}</td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function exportCsv() {
    const headers = [
      "Name",
      "Room",
      "Category",
      "Location",
      "Quantity",
      "Unit",
      "Unit Value",
      "Total Value",
      "Purchase Date",
      "Warranty Expires",
      "Model / Serial",
      "Notes"
    ];
    const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = state.items.map((i) => {
      const total = (Number(i.value) || 0) * (Number(i.quantity) || 0);
      return [
        i.name,
        i.room,
        i.category,
        i.location,
        i.quantity,
        i.unit,
        i.value,
        total,
        i.purchaseDate,
        i.warrantyDate,
        i.serial,
        i.notes
      ]
        .map(csvCell)
        .join(",");
    });

    const csv = [headers.map(csvCell).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `homekeep-ledger-${S.todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    UI.showToast("Exported household ledger as CSV.");
  }

  el.searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderAnalytics();
  });
  el.exportCsvBtn.addEventListener("click", exportCsv);
  el.printReportBtn.addEventListener("click", () => window.print());

  UI.initShared({
    activePage: "analytics",
    getItems: () => state.items,
    onItemsChanged: (next) => {
      state.items = next;
      renderAnalytics();
    },
    onItemSaved: (payload, wasEdit) => {
      if (wasEdit) {
        const idx = state.items.findIndex((i) => i.id === payload.id);
        if (idx !== -1) state.items[idx] = payload;
      } else {
        state.items.unshift(payload);
      }
      S.saveItems(state.items);
      renderAnalytics();
    }
  });

  renderAnalytics();
})();
