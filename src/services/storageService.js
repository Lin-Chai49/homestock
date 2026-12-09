import { getDB } from './db.js';
import { CATEGORIES } from '@/constants/categories.js';
import { DEFAULT_LOCATIONS } from '@/constants/locations.js';
import { DEFAULTS, ITEM_STATUS } from '@/constants/thresholds.js';

const SETTINGS_KEY = 'app';
const BACKUP_KEY_TYPES = {
  items: ['id', 'number'],
  categories: ['key', 'string'],
  locations: ['id', 'string'],
  consumptions: ['id', 'number'],
  shoppingList: ['id', 'number'],
  settings: ['key', 'string'],
};

export function defaultSettings() {
  return {
    key: SETTINGS_KEY,
    nickname: '',
    role: '家庭主管',
    familySize: 3,
    address: '',
    theme: 'warm',
    listStyle: 'grid',
    fontSize: 'md',
    dateFormat: 'YYYY-MM-DD',
    defaultSort: 'expiry_asc',
    expiryThresholdDays: DEFAULTS.EXPIRY_THRESHOLD_DAYS,
    defaultMinStockRatio: DEFAULTS.MIN_STOCK_RATIO,
    notifications: {
      expiring: true,
      expired: true,
      lowStock: true,
      shoppingUpdate: true,
      weeklyReport: false,
      monthlySummary: true,
      dndEnabled: true,
    },
    quietHours: { start: '22:00', end: '07:00' },
    onboardedAt: 0,
  };
}

/** Idempotent seeding of categories, locations, default settings */
export async function seedDefaults() {
  const db = await getDB();

  const txCats = db.transaction('categories', 'readwrite');
  for (const c of CATEGORIES) {
    const exists = await txCats.store.get(c.key);
    if (!exists) await txCats.store.put({ ...c });
  }
  await txCats.done;

  const txLocs = db.transaction('locations', 'readwrite');
  for (const l of DEFAULT_LOCATIONS) {
    const exists = await txLocs.store.get(l.id);
    if (!exists) await txLocs.store.put({ ...l, itemCount: 0 });
  }
  await txLocs.done;

  const settings = await db.get('settings', SETTINGS_KEY);
  if (!settings) {
    await db.put('settings', defaultSettings());
  }
}

// ---------------- Items ----------------

export async function addItem(data) {
  const db = await getDB();
  const now = Date.now();
  const record = {
    name: '',
    category: 'other',
    icon: '',
    brand: '',
    spec: '',
    quantity: 1,
    unit: '件',
    locationId: 'kitchen_room',
    purchaseDate: '',
    expiryDate: '',
    price: 0,
    barcode: '',
    imageUrl: '',
    note: '',
    status: ITEM_STATUS.ACTIVE,
    minStock: 1,
    fullStock: 1,
    ...data,
    createdAt: now,
    updatedAt: now,
  };
  if (!record.fullStock || record.fullStock < record.quantity) {
    record.fullStock = record.quantity;
  }
  return db.add('items', record);
}

export async function getItem(id) {
  const db = await getDB();
  return db.get('items', Number(id));
}

export async function updateItem(id, patch) {
  const db = await getDB();
  const existing = await db.get('items', Number(id));
  if (!existing) return null;
  const updated = { ...existing, ...patch, id: existing.id, updatedAt: Date.now() };
  await db.put('items', updated);
  return updated;
}

export async function deleteItem(id) {
  const db = await getDB();
  await db.delete('items', Number(id));
}

export async function getAllItems() {
  const db = await getDB();
  return db.getAll('items');
}

export async function getItemsByCategory(category) {
  const db = await getDB();
  return db.getAllFromIndex('items', 'byCategory', category);
}

export async function getItemsByLocation(locationId) {
  const db = await getDB();
  return db.getAllFromIndex('items', 'byLocation', locationId);
}

export async function getActiveItems() {
  const db = await getDB();
  return db.getAllFromIndex('items', 'byStatus', ITEM_STATUS.ACTIVE);
}

export async function getExpiredItems() {
  const db = await getDB();
  return db.getAllFromIndex('items', 'byStatus', ITEM_STATUS.EXPIRED);
}

/** Deduct available stock and record the actual consumption in one transaction. */
export async function consumeItem({ id, amount = 1, scene = 'daily', note = '' }) {
  const itemId = Number(id);
  const requested = Number(amount);
  if (!Number.isFinite(itemId) || !Number.isFinite(requested) || requested <= 0) return null;

  const db = await getDB();
  const tx = db.transaction(['items', 'consumptions'], 'readwrite');
  const items = tx.objectStore('items');
  const item = await items.get(itemId);
  const used = Math.min(item?.quantity ?? 0, requested);
  if (!Number.isFinite(used) || used <= 0) {
    await tx.done;
    return null;
  }

  const remaining = item.quantity - used;
  const now = Date.now();
  await Promise.all([
    tx.objectStore('consumptions').add({
      itemId: item.id,
      itemName: item.name,
      amount: -used,
      scene,
      note,
      timestamp: now,
    }),
    items.put({
      ...item,
      quantity: remaining,
      status: remaining === 0 ? ITEM_STATUS.CONSUMED : item.status,
      updatedAt: now,
    }),
    tx.done,
  ]);
  return { remaining, item };
}

// ---------------- Categories ----------------

export async function getAllCategories() {
  const db = await getDB();
  const list = await db.getAll('categories');
  return list.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
}

export async function saveCategory(cat) {
  const db = await getDB();
  await db.put('categories', cat);
  return cat;
}

export async function deleteCategory(key) {
  const db = await getDB();
  await db.delete('categories', key);
}

// ---------------- Locations ----------------

export async function getAllLocations() {
  const db = await getDB();
  const list = await db.getAll('locations');
  return list.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
}

export async function saveLocation(loc) {
  const db = await getDB();
  await db.put('locations', loc);
  return loc;
}

export async function deleteLocation(id) {
  const db = await getDB();
  await db.delete('locations', id);
}

// ---------------- Consumptions ----------------

export async function addConsumption(data) {
  const db = await getDB();
  return db.add('consumptions', {
    itemId: 0,
    itemName: '',
    amount: 0,
    scene: 'daily',
    note: '',
    timestamp: Date.now(),
    ...data,
  });
}

export async function getAllConsumptions() {
  const db = await getDB();
  return db.getAll('consumptions');
}

export async function getConsumptionsByItem(itemId) {
  const db = await getDB();
  return db.getAllFromIndex('consumptions', 'byItemId', Number(itemId));
}

export async function getConsumptionsInRange(startTs, endTs) {
  const db = await getDB();
  const range = IDBKeyRange.bound(startTs, endTs);
  return db.getAllFromIndex('consumptions', 'byTimestamp', range);
}

export async function deleteConsumption(id) {
  const db = await getDB();
  await db.delete('consumptions', Number(id));
}

// ---------------- ShoppingList ----------------

export async function addShoppingItem(data) {
  const db = await getDB();
  return db.add('shoppingList', {
    itemName: '',
    category: 'other',
    quantity: 1,
    estimatedPrice: 0,
    recommendStore: '',
    source: 'manual',
    done: false,
    createdAt: Date.now(),
    ...data,
  });
}

export async function updateShoppingItem(id, patch) {
  const db = await getDB();
  const existing = await db.get('shoppingList', Number(id));
  if (!existing) return null;
  const updated = { ...existing, ...patch, id: existing.id };
  await db.put('shoppingList', updated);
  return updated;
}

export async function deleteShoppingItem(id) {
  const db = await getDB();
  await db.delete('shoppingList', Number(id));
}

export async function getAllShopping() {
  const db = await getDB();
  return db.getAll('shoppingList');
}

export async function markShoppingDone(id, done = true) {
  return updateShoppingItem(id, { done });
}

// ---------------- Settings ----------------

export async function getSettings() {
  const db = await getDB();
  const existing = await db.get('settings', SETTINGS_KEY);
  return existing || defaultSettings();
}

export async function saveSettings(patch) {
  const db = await getDB();
  const existing = (await db.get('settings', SETTINGS_KEY)) || defaultSettings();
  const merged = {
    ...existing,
    ...patch,
    key: SETTINGS_KEY,
    notifications: { ...existing.notifications, ...(patch.notifications || {}) },
    quietHours: { ...existing.quietHours, ...(patch.quietHours || {}) },
  };
  await db.put('settings', merged);
  return merged;
}

// ---------------- Bulk / Backup ----------------

export async function exportAll() {
  const db = await getDB();
  const [items, categories, locations, consumptions, shoppingList, settings] = await Promise.all([
    db.getAll('items'),
    db.getAll('categories'),
    db.getAll('locations'),
    db.getAll('consumptions'),
    db.getAll('shoppingList'),
    db.getAll('settings'),
  ]);
  return {
    schema: 'HomeStockDB',
    version: 1,
    exportedAt: new Date().toISOString(),
    items,
    categories,
    locations,
    consumptions,
    shoppingList,
    settings,
  };
}

export async function importAll(json) {
  if (!json || json.schema !== 'HomeStockDB' || json.version !== 1) {
    throw new Error('备份文件格式不正确');
  }
  for (const [name, [key, type]] of Object.entries(BACKUP_KEY_TYPES)) {
    const records = json[name];
    if (!Array.isArray(records) || records.some((record) => typeof record?.[key] !== type)) {
      throw new Error('备份文件中的数据表缺失或格式不正确');
    }
  }

  const db = await getDB();
  const names = Object.keys(BACKUP_KEY_TYPES);
  const tx = db.transaction(names, 'readwrite');
  const restore = names.map(async (name) => {
    const store = tx.objectStore(name);
    await store.clear();
    for (const record of json[name]) await store.add(record);
  });
  try {
    await Promise.all([...restore, tx.done]);
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // IndexedDB may have already aborted after a failed write.
    }
    await tx.done.catch(() => {});
    throw error;
  }
}

/** Clear all user data; keeps default categories + locations + settings */
export async function clearUserData() {
  const db = await getDB();
  const tx = db.transaction(['items', 'consumptions', 'shoppingList'], 'readwrite');
  await Promise.all([
    tx.objectStore('items').clear(),
    tx.objectStore('consumptions').clear(),
    tx.objectStore('shoppingList').clear(),
  ]);
  await tx.done;
}

export async function bulkAddItems(items) {
  const db = await getDB();
  const tx = db.transaction('items', 'readwrite');
  for (const it of items) {
    const now = it.createdAt || Date.now();
    await tx.store.add({
      status: ITEM_STATUS.ACTIVE,
      unit: '件',
      minStock: 1,
      fullStock: it.quantity || 1,
      createdAt: now,
      updatedAt: now,
      ...it,
    });
  }
  await tx.done;
}

export async function bulkAddConsumptions(records) {
  const db = await getDB();
  const tx = db.transaction('consumptions', 'readwrite');
  for (const r of records) {
    await tx.store.add({ timestamp: Date.now(), scene: 'daily', ...r });
  }
  await tx.done;
}
