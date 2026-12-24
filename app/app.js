(function () {
  "use strict";

  const STORAGE_KEY = "wardwell-inventory-v1";
  const LOCATIONS = ["Main Supply", "Emergency", "ICU", "Operating Room"];
  const seedItems = [
    { id: "item-gloves", sku: "PPE-104", name: "Nitrile examination gloves", category: "PPE", reorderLevel: 240, stockByLocation: { "Main Supply": 620, Emergency: 140, ICU: 185, "Operating Room": 110 } },
    { id: "item-syringes", sku: "CLN-208", name: "5ml sterile syringes", category: "Clinical supplies", reorderLevel: 120, stockByLocation: { "Main Supply": 420, Emergency: 65, ICU: 110, "Operating Room": 96 } },
    { id: "item-masks", sku: "PPE-032", name: "Surgical masks, level 2", category: "PPE", reorderLevel: 100, stockByLocation: { "Main Supply": 360, Emergency: 48, ICU: 122, "Operating Room": 70 } },
    { id: "item-saline", sku: "IV-115", name: "Normal saline 0.9%, 1L", category: "IV supplies", reorderLevel: 80, stockByLocation: { "Main Supply": 250, Emergency: 35, ICU: 74, "Operating Room": 56 } },
    { id: "item-gauze", sku: "WND-071", name: "Sterile gauze pads, 4x4", category: "Wound care", reorderLevel: 90, stockByLocation: { "Main Supply": 195, Emergency: 82, ICU: 104, "Operating Room": 64 } },
    { id: "item-tubing", sku: "IV-221", name: "IV administration sets", category: "IV supplies", reorderLevel: 65, stockByLocation: { "Main Supply": 180, Emergency: 32, ICU: 58, "Operating Room": 45 } },
    { id: "item-sanitizer", sku: "PPE-087", name: "Hand sanitizer, 500ml", category: "PPE", reorderLevel: 40, stockByLocation: { "Main Supply": 135, Emergency: 42, ICU: 38, "Operating Room": 31 } },
    { id: "item-needles", sku: "CLN-196", name: "Safety needles, 22G", category: "Clinical supplies", reorderLevel: 100, stockByLocation: { "Main Supply": 330, Emergency: 106, ICU: 125, "Operating Room": 82 } }
  ];

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const formatNumber = (value) => new Intl.NumberFormat().format(value);
  const initials = (name) => String(name || "?").split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();
  const byNewest = (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime();

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return { items: seedItems, movements: [] };
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed.items) || !Array.isArray(parsed.movements)) throw new Error("Invalid inventory data.");
      return parsed;
    } catch (error) {
      console.error("Could not load saved inventory data.", error);
      return { items: seedItems, movements: [] };
    }
  }

  let state = loadState();
  let currentPage = "overview";
  let showLowOnly = false;
  let toastTimer;
  const pageTitles = { overview: "Overview", inventory: "Inventory", activity: "Activity log" };

  const els = {
    locationFilter: document.querySelector("#location-filter"),
    itemDialog: document.querySelector("#item-dialog"),
    itemForm: document.querySelector("#item-form"),
    itemError: document.querySelector("#item-form-error"),
    movementDialog: document.querySelector("#movement-dialog"),
    movementForm: document.querySelector("#movement-form"),
    movementError: document.querySelector("#movement-form-error"),
    toast: document.querySelector("#toast")
  };

  function saveState(nextState) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      state = nextState;
    } catch (error) {
      console.error("Could not save inventory data.", error);
      showToast("Changes could not be saved on this device.");
      throw error;
    }
  }

  function selectedLocation() {
    return els.locationFilter.value || "all";
  }

  function stockFor(item) {
    return InventoryCore.getStock(item, selectedLocation() === "all" ? null : selectedLocation());
  }

  function isLowForView(item) {
    return InventoryCore.isLowStock(item, selectedLocation() === "all" ? null : selectedLocation());
  }

  function setPage(page) {
    currentPage = page;
    document.querySelectorAll(".page-view").forEach((view) => view.classList.toggle("hidden", view.id !== `${page}-page`));
    document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.page === page));
    document.querySelector("#breadcrumb-current").textContent = pageTitles[page];
    render();
  }

  function movementLabel(type) {
    return type === "receive" ? "Received" : type === "issue" ? "Issued" : "Adjusted";
  }

  function formatDate(date, includeTime) {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return "—";
    return new Intl.DateTimeFormat(undefined, includeTime
      ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric" }).format(parsed);
  }

  function movementRow(movement, includeNote) {
    const sign = movement.quantity > 0 ? "+" : "";
    const quantityClass = movement.quantity > 0 ? "quantity-positive" : "quantity-negative";
    return `<tr>
      <td><div class="item-cell"><span class="item-avatar">${escapeHtml(initials(movement.itemName))}</span><span class="item-primary"><strong>${escapeHtml(movement.itemName)}</strong><small>${escapeHtml(movement.sku || "")}</small></span></div></td>
      <td><span class="movement-tag"><span class="movement-dot ${escapeHtml(movement.type)}"></span>${movementLabel(movement.type)}</span></td>
      <td>${escapeHtml(movement.location)}</td>
      <td class="${quantityClass}">${sign}${formatNumber(movement.quantity)}</td>
      ${includeNote ? `<td>${escapeHtml(movement.note || "—")}</td>` : ""}
      <td>${formatDate(movement.date, true)}</td>
    </tr>`;
  }

  function renderMetrics() {
    const units = state.items.reduce((total, item) => total + stockFor(item), 0);
    const lowCount = state.items.filter(isLowForView).length;
    document.querySelector("#metric-items").textContent = formatNumber(state.items.length);
    document.querySelector("#metric-units").textContent = formatNumber(units);
    document.querySelector("#metric-low").textContent = formatNumber(lowCount);
    document.querySelector("#metric-locations").textContent = formatNumber(LOCATIONS.length);
    document.querySelector("#metric-location-caption").textContent = selectedLocation() === "all"
      ? "Across all locations"
      : `At ${selectedLocation()}`;
    document.querySelector("#nav-item-count").textContent = state.items.length;
  }

  function renderChart() {
    const values = LOCATIONS.map((location) => ({
      location,
      total: state.items.reduce((total, item) => total + InventoryCore.getStock(item, location), 0)
    }));
    const max = Math.max(1, ...values.map((entry) => entry.total));
    document.querySelector("#location-chart").innerHTML = values.map(({ location, total }) => `
      <div class="chart-column" title="${escapeHtml(location)}: ${formatNumber(total)} units">
        <span class="chart-total">${formatNumber(total)}</span>
        <span class="chart-track"><span class="chart-bar" style="height:${Math.max(4, total / max * 100)}%"></span></span>
        <span class="chart-label">${escapeHtml(location)}</span>
      </div>`).join("");
  }

  function renderAttention() {
    const items = state.items.filter(isLowForView).sort((a, b) => stockFor(a) - stockFor(b)).slice(0, 4);
    const list = document.querySelector("#attention-list");
    if (!items.length) {
      list.innerHTML = '<div class="empty-inline">Everything is stocked above its reorder level.</div>';
      return;
    }
    list.innerHTML = items.map((item) => {
      const stock = stockFor(item);
      const critical = stock === 0;
      return `<div class="attention-row">
        <span class="item-avatar">${escapeHtml(initials(item.name))}</span>
        <span class="attention-copy"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(selectedLocation() === "all" ? item.category : selectedLocation())} · Reorder at ${formatNumber(item.reorderLevel)}</small></span>
        <span class="stock-pill ${critical ? "critical" : ""}">${critical ? "Out of stock" : `${formatNumber(stock)} left`}</span>
      </div>`;
    }).join("");
  }

  function itemMovements() {
    const skuById = new Map(state.items.map((item) => [item.id, item.sku]));
    return state.movements.map((movement) => ({ ...movement, sku: skuById.get(movement.itemId) || "" })).sort(byNewest);
  }

  function renderRecent() {
    const body = document.querySelector("#recent-activity-body");
    const movements = itemMovements().slice(0, 5);
    body.innerHTML = movements.length
      ? movements.map((movement) => movementRow(movement, false)).join("")
      : '<tr><td colspan="5"><div class="empty-inline">No stock movements yet. Receive, issue, or adjust an item to see it here.</div></td></tr>';
  }

  function itemRow(item) {
    const stock = stockFor(item);
    const status = stock === 0 ? "out" : stock <= item.reorderLevel ? "low" : "good";
    const statusLabel = status === "out" ? "Out of stock" : status === "low" ? "Low stock" : "In stock";
    const meterWidth = item.reorderLevel === 0 ? (stock > 0 ? 100 : 0) : Math.min(100, stock / (item.reorderLevel * 2) * 100);
    const locationLabel = selectedLocation() === "all" ? `${Object.keys(item.stockByLocation).length} locations` : selectedLocation();
    return `<tr>
      <td><span class="item-name"><span class="item-avatar">${escapeHtml(initials(item.name))}</span><span class="item-primary"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.sku)}</small></span></span></td>
      <td><span class="category-tag">${escapeHtml(item.category)}</span></td>
      <td>${escapeHtml(locationLabel)}</td>
      <td><span class="stock-level">${formatNumber(stock)}<span class="stock-meter"><span class="${status}" style="width:${meterWidth}%"></span></span></span></td>
      <td>${formatNumber(item.reorderLevel)}</td>
      <td><span class="status-badge ${status === "good" ? "" : status}">${statusLabel}</span></td>
      <td><span class="row-actions">
        <button class="row-action-button" type="button" data-move-item="${escapeHtml(item.id)}" data-move-type="receive">Receive</button>
        <button class="row-action-button" type="button" data-move-item="${escapeHtml(item.id)}" data-move-type="issue">Issue</button>
        <button class="row-action-button" type="button" data-move-item="${escapeHtml(item.id)}" data-move-type="adjustment">Adjust</button>
      </span></td>
    </tr>`;
  }

  function renderInventory() {
    const query = document.querySelector("#inventory-search").value.trim().toLowerCase();
    const filter = document.querySelector("#stock-filter").value;
    const filtered = state.items.filter((item) => {
      const matchesQuery = [item.name, item.sku, item.category].some((value) => value.toLowerCase().includes(query));
      return matchesQuery && (filter !== "low" || isLowForView(item));
    }).sort((a, b) => a.name.localeCompare(b.name));
    document.querySelector("#inventory-count").textContent = state.items.length;
    document.querySelector("#inventory-footer-count").textContent = `Showing ${filtered.length} of ${state.items.length} items`;
    document.querySelector("#inventory-body").innerHTML = filtered.length
      ? filtered.map(itemRow).join("")
      : '<tr><td colspan="7"><div class="empty-inline">No items match your search.</div></td></tr>';
  }

  function renderActivity() {
    const query = document.querySelector("#activity-search").value.trim().toLowerCase();
    const movements = itemMovements().filter((movement) => [
      movement.itemName, movement.sku, movement.location, movement.note, movementLabel(movement.type)
    ].some((value) => value.toLowerCase().includes(query)));
    document.querySelector("#activity-count").textContent = state.movements.length;
    document.querySelector("#activity-footer-count").textContent = `Showing ${movements.length} of ${state.movements.length} movements`;
    document.querySelector("#activity-body").innerHTML = movements.length
      ? movements.map((movement) => movementRow(movement, true)).join("")
      : `<tr><td colspan="6"><div class="empty-inline">${query ? "No activity matches your search." : "No stock movements recorded yet."}</div></td></tr>`;
  }

  function render() {
    renderMetrics();
    renderChart();
    renderAttention();
    renderRecent();
    renderInventory();
    renderActivity();
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2800);
  }

  function populateSelects() {
    els.locationFilter.innerHTML = `<option value="all">All locations</option>${LOCATIONS.map((location) => `<option value="${escapeHtml(location)}">${escapeHtml(location)}</option>`).join("")}`;
    document.querySelector('#item-form select[name="location"]').innerHTML = LOCATIONS.map((location) => `<option value="${escapeHtml(location)}">${escapeHtml(location)}</option>`).join("");
    document.querySelector('#movement-form select[name="location"]').innerHTML = LOCATIONS.map((location) => `<option value="${escapeHtml(location)}">${escapeHtml(location)}</option>`).join("");
  }

  function openItemDialog() {
    els.itemForm.reset();
    els.itemError.textContent = "";
    els.itemDialog.showModal();
  }

  function openMovementDialog(itemId, type) {
    const item = state.items.find((entry) => entry.id === itemId);
    if (!item) return;
    els.movementForm.reset();
    els.movementError.textContent = "";
    els.movementForm.elements.itemId.value = item.id;
    els.movementForm.elements.type.value = type;
    const labels = {
      receive: ["Receive stock", "Record new stock arriving at a storage location.", "Confirm receipt"],
      issue: ["Issue stock", "Record stock being used or transferred out.", "Confirm issue"],
      adjustment: ["Adjust stock", "Record a counted stock correction.", "Save adjustment"]
    };
    const [title, description, submit] = labels[type];
    document.querySelector("#movement-title").textContent = title;
    document.querySelector("#movement-description").textContent = `${item.name} · ${description}`;
    document.querySelector("#movement-submit").textContent = submit;
    document.querySelector("#adjustment-direction-wrap").classList.toggle("hidden", type !== "adjustment");
    const chosenLocation = selectedLocation() === "all" ? LOCATIONS[0] : selectedLocation();
    els.movementForm.elements.location.value = chosenLocation;
    els.movementDialog.showModal();
  }

  function handleAddItem(event) {
    event.preventDefault();
    els.itemError.textContent = "";
    const formData = new FormData(els.itemForm);
    const name = String(formData.get("name")).trim();
    const sku = String(formData.get("sku")).trim();
    const category = String(formData.get("category")).trim();
    const location = String(formData.get("location"));
    const quantity = Number(formData.get("quantity"));
    const reorderLevel = Number(formData.get("reorderLevel"));
    if (!name || !sku || !category) {
      els.itemError.textContent = "Enter an item name, item code, and category.";
      return;
    }
    if (!Number.isSafeInteger(quantity) || quantity < 0 || !Number.isSafeInteger(reorderLevel) || reorderLevel < 0) {
      els.itemError.textContent = "Quantity and reorder level must be whole numbers of zero or more.";
      return;
    }
    if (state.items.some((item) => item.sku.toLowerCase() === sku.toLowerCase())) {
      els.itemError.textContent = "That item code is already in use.";
      return;
    }
    const item = {
      id: `item-${crypto.randomUUID()}`,
      sku, name, category, reorderLevel,
      stockByLocation: { [location]: quantity }
    };
    const nextState = { ...state, items: [...state.items, item] };
    if (quantity > 0) {
      nextState.movements = [...state.movements, {
        id: `movement-${crypto.randomUUID()}`, itemId: item.id, itemName: item.name,
        type: "receive", quantity, location, note: "Initial stock", date: new Date().toISOString()
      }];
    }
    try {
      saveState(nextState);
      els.itemDialog.close();
      render();
      showToast(`${item.name} added to inventory.`);
    } catch (_) {
      els.itemError.textContent = "Could not save this item. Check browser storage and try again.";
    }
  }

  function handleMovement(event) {
    event.preventDefault();
    els.movementError.textContent = "";
    const formData = new FormData(els.movementForm);
    const type = String(formData.get("type"));
    const quantity = Number(formData.get("quantity"));
    const direction = String(formData.get("direction"));
    const currentItem = state.items.find((item) => item.id === formData.get("itemId"));
    if (!currentItem) {
      els.movementError.textContent = "This item is no longer available.";
      return;
    }
    try {
      const result = InventoryCore.applyMovement(state.items, {
        id: `movement-${crypto.randomUUID()}`,
        itemId: currentItem.id,
        type,
        quantity,
        direction,
        location: String(formData.get("location")),
        note: String(formData.get("note") || "")
      });
      saveState({ ...state, items: result.items, movements: [...state.movements, result.record] });
      els.movementDialog.close();
      render();
      showToast(`${movementLabel(type)} ${formatNumber(quantity)} ${currentItem.name.toLowerCase()}.`);
    } catch (error) {
      els.movementError.textContent = error.message || "Could not update stock.";
    }
  }

  function exportCsv() {
    const rows = [["SKU", "Item", "Category", "Location", "In stock", "Reorder at"]];
    state.items.forEach((item) => {
      LOCATIONS.forEach((location) => rows.push([
        item.sku, item.name, item.category, location,
        item.stockByLocation[location] || 0, item.reorderLevel
      ]));
    });
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const filename = `wardwell-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    if (window.AndroidInventory) {
      if (window.AndroidInventory.saveCsv(filename, csv)) {
        showToast("Choose a location to save the CSV.");
      } else {
        showToast("Could not open the save dialog.");
      }
      return;
    }
    const iosExport = window.webkit?.messageHandlers?.exportCsv;
    if (iosExport) {
      iosExport.postMessage({ filename, csv });
      showToast("Choose a location to save the CSV.");
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast("Inventory CSV exported.");
  }

  function init() {
    populateSelects();
    document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date());
    document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => setPage(button.dataset.page)));
    document.querySelectorAll("[data-open-add]").forEach((button) => button.addEventListener("click", openItemDialog));
    document.querySelectorAll("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
    document.querySelectorAll("[data-go-page]").forEach((button) => button.addEventListener("click", () => {
      setPage(button.dataset.goPage);
      if (button.hasAttribute("data-show-low")) {
        showLowOnly = true;
        document.querySelector("#stock-filter").value = "low";
        renderInventory();
      }
    }));
    document.querySelector("#inventory-body").addEventListener("click", (event) => {
      const button = event.target.closest("[data-move-item]");
      if (button) openMovementDialog(button.dataset.moveItem, button.dataset.moveType);
    });
    document.querySelector("#location-filter").addEventListener("change", () => {
      showLowOnly = false;
      render();
    });
    document.querySelector("#inventory-search").addEventListener("input", renderInventory);
    document.querySelector("#stock-filter").addEventListener("change", () => {
      showLowOnly = document.querySelector("#stock-filter").value === "low";
      renderInventory();
    });
    document.querySelector("#activity-search").addEventListener("input", renderActivity);
    document.querySelector("#export-button").addEventListener("click", exportCsv);
    document.querySelector("#activity-export-button").addEventListener("click", exportCsv);
    els.itemForm.addEventListener("submit", handleAddItem);
    els.movementForm.addEventListener("submit", handleMovement);
    document.querySelector("#stock-filter").value = showLowOnly ? "low" : "all";
    render();
  }

  init();
})();
