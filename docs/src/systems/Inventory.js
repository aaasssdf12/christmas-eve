import { ITEMS, getItem } from '../data/items.js';

export function stackSignature(id, meta = null) {
  if (!meta) return id;
  try {
    return `${id}|${JSON.stringify(meta)}`;
  } catch (error) {
    return id;
  }
}

export function stackDisplayName(stack) {
  if (!stack) return '';
  return stack.name || getItem(stack.id)?.name || stack.id;
}

export const HOTBAR_SIZE = 8;
export const INVENTORY_SIZE = 24;
export const TOTAL_SLOTS = HOTBAR_SIZE + INVENTORY_SIZE;

export class Inventory {
  constructor(onChange = null) {
    this.slots = new Array(TOTAL_SLOTS).fill(null);
    this.selectedIndex = 0;
    this.onChange = onChange;
  }

  static fromData(data) {
    const inventory = new Inventory();
    if (Array.isArray(data?.slots)) {
      for (let i = 0; i < Math.min(TOTAL_SLOTS, data.slots.length); i += 1) {
        const slot = data.slots[i];
        if (!slot?.id || !ITEMS[slot.id]) continue;
        const count = Math.max(1, Math.floor(slot.count || 1));
        inventory.slots[i] = {
          id: slot.id,
          count,
          ...(slot.meta ? { meta: slot.meta } : {}),
          ...(slot.name ? { name: slot.name } : {}),
          ...(slot.description ? { description: slot.description } : {}),
        };
      }
    }
    inventory.selectedIndex = Math.min(HOTBAR_SIZE - 1, Math.max(0, data?.selectedIndex || 0));
    return inventory;
  }

  serialize() {
    return {
      slots: this.slots.map((slot) => (slot ? {
        id: slot.id,
        count: slot.count,
        ...(slot.meta ? { meta: slot.meta } : {}),
        ...(slot.name ? { name: slot.name } : {}),
        ...(slot.description ? { description: slot.description } : {}),
      } : null)),
      selectedIndex: this.selectedIndex,
    };
  }

  touch() {
    this.onChange?.(this);
  }

  get selected() {
    return this.slots[this.selectedIndex] || null;
  }

  getSelectedItem() {
    return this.selected ? getItem(this.selected.id) : null;
  }

  getSelectedId() {
    return this.selected?.id || null;
  }

  select(index) {
    if (index < 0 || index >= HOTBAR_SIZE) return;
    this.selectedIndex = index;
    this.touch();
  }

  cycle(direction = 1) {
    this.selectedIndex = (this.selectedIndex + direction + HOTBAR_SIZE) % HOTBAR_SIZE;
    this.touch();
  }

  count(id) {
    return this.slots.reduce((sum, slot) => sum + (slot?.id === id ? slot.count : 0), 0);
  }

  hasSpaceFor(id, count = 1, meta = null) {
    const def = getItem(id);
    if (!def) return false;
    const signature = stackSignature(id, meta);
    let space = 0;
    for (let i = 0; i < TOTAL_SLOTS; i += 1) {
      const slot = this.slots[i];
      if (!slot) space += def.stack || 1;
      else if (stackSignature(slot.id, slot.meta) === signature) space += Math.max(0, (def.stack || 1) - slot.count);
      if (space >= count) return true;
    }
    return false;
  }

  add(id, count = 1, options = {}) {
    const def = getItem(id);
    if (!def) return 0;
    let remaining = count;
    const maxStack = options.meta ? 1 : (def.stack || 1);
    const signature = stackSignature(id, options.meta);
    const stackName = options.name || undefined;
    const orderedSlots = [];
    if (options.preferHotbar === false) {
      for (let i = TOTAL_SLOTS - 1; i >= 0; i -= 1) orderedSlots.push(i);
    } else {
      for (let i = 0; i < TOTAL_SLOTS; i += 1) orderedSlots.push(i);
    }
    for (const i of orderedSlots) {
      if (remaining <= 0) break;
      const slot = this.slots[i];
      if (slot && stackSignature(slot.id, slot.meta) === signature && slot.count < maxStack) {
        const add = Math.min(maxStack - slot.count, remaining);
        slot.count += add;
        remaining -= add;
      }
    }
    for (const i of orderedSlots) {
      if (remaining <= 0) break;
      if (!this.slots[i]) {
        const add = Math.min(maxStack, remaining);
        this.slots[i] = {
          id,
          count: add,
          ...(options.meta ? { meta: options.meta } : {}),
          ...(stackName ? { name: stackName } : {}),
          ...(options.description ? { description: options.description } : {}),
        };
        remaining -= add;
      }
    }
    if (remaining !== count) this.touch();
    return count - remaining;
  }

  addStack(stack, options = {}) {
    if (!stack?.id) return 0;
    return this.add(stack.id, Math.max(1, stack.count || 1), {
      ...options,
      meta: stack.meta || null,
      name: stack.name || undefined,
      description: stack.description || undefined,
    });
  }

  removeAt(index, count = 1) {
    const slot = this.slots[index];
    if (!slot) return 0;
    const removed = Math.min(slot.count, count);
    slot.count -= removed;
    if (slot.count <= 0) this.slots[index] = null;
    this.touch();
    return removed;
  }

  consumeSelected(count = 1) {
    return this.removeAt(this.selectedIndex, count);
  }

  takeSelected() {
    const slot = this.slots[this.selectedIndex];
    if (!slot) return null;
    const copy = { ...slot };
    this.slots[this.selectedIndex] = null;
    this.touch();
    return copy;
  }

  getSelectedStack() {
    return this.slots[this.selectedIndex] || null;
  }

  findIndex(id) {
    return this.slots.findIndex((slot) => slot?.id === id);
  }

  dropOne(index) {
    const slot = this.slots[index];
    if (!slot) return null;
    const dropped = { ...slot, count: 1 };
    slot.count -= 1;
    if (slot.count <= 0) this.slots[index] = null;
    this.touch();
    return dropped;
  }

  swap(a, b) {
    if (a === b || a < 0 || b < 0 || a >= TOTAL_SLOTS || b >= TOTAL_SLOTS) return;
    const temp = this.slots[a];
    this.slots[a] = this.slots[b];
    this.slots[b] = temp;
    this.touch();
  }

  moveOrMerge(from, to) {
    if (from === to) return;
    const source = this.slots[from];
    const target = this.slots[to];
    if (!source) return;
    if (!target) {
      this.slots[to] = source;
      this.slots[from] = null;
      this.touch();
      return;
    }
    if (stackSignature(target.id, target.meta) === stackSignature(source.id, source.meta)) {
      const def = getItem(source.id);
      const maxStack = source.meta ? 1 : (def?.stack || 1);
      const add = Math.min(maxStack - target.count, source.count);
      if (add > 0) {
        target.count += add;
        source.count -= add;
        if (source.count <= 0) this.slots[from] = null;
        this.touch();
        return;
      }
    }
    this.swap(from, to);
  }

  clear() {
    this.slots.fill(null);
    this.selectedIndex = 0;
    this.touch();
  }
}
