(function (root, factory) {
  const core = factory();
  if (typeof module === "object" && module.exports) module.exports = core;
  else root.InventoryCore = core;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";

  function validateMovement(movement) {
    if (!movement || !["receive", "issue", "adjustment"].includes(movement.type)) {
      throw new Error("Choose a valid stock movement type.");
    }
    if (!Number.isSafeInteger(movement.quantity) || movement.quantity < 1) {
      throw new Error("Quantity must be a positive whole number.");
    }
    if (!movement.location || typeof movement.location !== "string") {
      throw new Error("Choose a storage location.");
    }
  }

  function getStock(item, location) {
    if (!item || !item.stockByLocation) return 0;
    if (location) return item.stockByLocation[location] || 0;
    return Object.values(item.stockByLocation).reduce((total, quantity) => total + quantity, 0);
  }

  function applyMovement(items, movement, timestamp) {
    validateMovement(movement);
    const itemIndex = items.findIndex((item) => item.id === movement.itemId);
    if (itemIndex < 0) throw new Error("The selected item could not be found.");

    const updatedItems = items.slice();
    const item = { ...items[itemIndex], stockByLocation: { ...items[itemIndex].stockByLocation } };
    const current = item.stockByLocation[movement.location] || 0;
    let delta = movement.quantity;
    if (movement.type === "issue" || (movement.type === "adjustment" && movement.direction === "decrease")) {
      delta = -movement.quantity;
    } else if (movement.type === "adjustment" && movement.direction !== "increase") {
      throw new Error("Choose a valid adjustment direction.");
    }

    const next = current + delta;
    if (!Number.isSafeInteger(next) || next < 0) {
      throw new Error("There is not enough stock at this location for that movement.");
    }
    item.stockByLocation[movement.location] = next;
    updatedItems[itemIndex] = item;

    return {
      items: updatedItems,
      record: {
        id: movement.id,
        itemId: item.id,
        itemName: item.name,
        type: movement.type,
        quantity: delta,
        location: movement.location,
        note: (movement.note || "").trim(),
        date: timestamp || new Date().toISOString()
      }
    };
  }

  function isLowStock(item, location) {
    return getStock(item, location) <= item.reorderLevel;
  }

  return { applyMovement, getStock, isLowStock };
});
