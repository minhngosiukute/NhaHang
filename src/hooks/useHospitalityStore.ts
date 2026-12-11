import { useEffect, useState } from 'react';
import {
  WriteBatch,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  createCleanCatalogData,
  createMenuMatchedInventoryData,
  createSeedData,
} from '../data/seedData';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActivityLog,
  DiningTable,
  HospitalityState,
  HotelRules,
  Ingredient,
  IngredientCategory,
  InventoryTransaction,
  InventoryTransactionItem,
  Invoice,
  InvoiceDeleteResult,
  MenuCategory,
  MenuItem,
  MenuRecipeItem,
  OrderItem,
  PaymentMethod,
  Room,
  RoomReservation,
  RoomRestaurantCharge,
  RoomStay,
  StockDeductionWarning,
  Supplier,
  UserProfile,
} from '../types';
import type {
  CreateExportSlipPayload,
  CreateImportSlipPayload,
} from '../components/inventory/InventorySlipModals';
import {
  generateId,
  generateIngredientCode,
  generateInventorySlipCode,
  generateInvoiceCode,
  parseDateSafe,
} from '../utils/format';
import { DEFAULT_HOTEL_RULES, sanitizeHotelRules } from '../utils/hotelRules';
import { hasUserPermission } from '../utils/permissions';

const EMPTY_STATE: HospitalityState = {
  rooms: [],
  tables: [],
  menu: [],
  invoices: [],
  activities: [],
  ingredients: [],
  suppliers: [],
  inventoryTransactions: [],
  hotelRules: DEFAULT_HOTEL_RULES,
};

function roundQty(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function normalizeIsoTimestamp(value: unknown, fallback?: unknown): string {
  const parsed = parseDateSafe(value) ?? parseDateSafe(fallback);
  return parsed ? parsed.toISOString() : new Date().toISOString();
}

function sanitizeRecipe(recipe?: MenuRecipeItem[]): MenuRecipeItem[] {
  if (!Array.isArray(recipe) || recipe.length === 0) return [];
  const map = new Map<string, number>();
  for (const item of recipe.slice(0, 50)) {
    const ingId = String(item?.ingredientId || '').trim().slice(0, 128);
    if (!ingId || !/^[a-zA-Z0-9_-]+$/.test(ingId)) continue;
    const qty = roundQty(Number(item?.quantity) || 0);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const nextQty = Math.min(100000, roundQty((map.get(ingId) || 0) + qty));
    map.set(ingId, nextQty);
  }
  return Array.from(map.entries()).map(([ingredientId, quantity]) => ({
    ingredientId,
    quantity,
  }));
}

function sanitizeOrderItems(items: OrderItem[]): OrderItem[] {
  return items.slice(0, 50).map((item) => ({
    menuItemId: String(item.menuItemId || '').slice(0, 128),
    name: (String(item.name || '').trim() || 'Món ăn').slice(0, 120),
    price: Math.max(0, Number(item.price) || 0),
    quantity: Math.max(1, Math.min(500, Math.round(Number(item.quantity) || 1))),
  }));
}

function sanitizeCharges(charges: RoomRestaurantCharge[]): RoomRestaurantCharge[] {
  return charges.slice(-50).map((charge) => ({
    id: String(charge.id || generateId('chg')).slice(0, 128),
    tableName: (String(charge.tableName || '').trim() || 'Bàn').slice(0, 40),
    items: sanitizeOrderItems(charge.items || []),
    totalAmount: Math.max(0, Number(charge.totalAmount) || 0),
    chargedAt: String(charge.chargedAt || new Date().toISOString()).slice(0, 40),
  }));
}

function sanitizeStay(stay: RoomStay): RoomStay {
  const clean: RoomStay = {
    guestName: (String(stay.guestName || '').trim() || 'Khách lưu trú').slice(0, 120),
    phone: String(stay.phone || '').trim().slice(0, 30),
    cccd: String(stay.cccd || '').trim().slice(0, 30),
    guestCount: Math.max(1, Math.min(20, Math.round(Number(stay.guestCount) || 1))),
    nights: Math.max(1, Math.min(365, Math.round(Number(stay.nights) || 1))),
    checkInAt: String(stay.checkInAt || new Date().toISOString()).slice(0, 40),
    charges: sanitizeCharges(stay.charges || []),
  };
  if (stay.halfDayExtended === true) {
    clean.halfDayExtended = true;
  }
  if (
    typeof stay.surchargeAmount === 'number' &&
    Number.isFinite(stay.surchargeAmount) &&
    stay.surchargeAmount > 0
  ) {
    clean.surchargeAmount = Math.min(100_000_000, Math.round(stay.surchargeAmount));
  }
  if (stay.surchargeNote && stay.surchargeNote.trim()) {
    clean.surchargeNote = stay.surchargeNote.trim().slice(0, 200);
  }
  return clean;
}

function sanitizeReservation(res: RoomReservation): RoomReservation {
  const clean: RoomReservation = {
    guestName: res.guestName.trim().slice(0, 120),
    phone: res.phone.trim().slice(0, 30),
    guestCount: Math.max(1, Math.min(20, Math.round(Number(res.guestCount) || 1))),
    nights: Math.max(1, Math.min(365, Math.round(Number(res.nights) || 1))),
  };
  if (res.cccd && res.cccd.trim()) {
    clean.cccd = res.cccd.trim().slice(0, 30);
  }
  if (res.note && res.note.trim()) {
    clean.note = res.note.trim().slice(0, 200);
  }
  return clean;
}

function resolveActorInfo(
  profile: UserProfile | null,
  fallbackUid: string
): {
  uid: string;
  name: string;
  email: string;
  role: 'admin' | 'staff';
} {
  const actorUid = (profile?.uid || fallbackUid).trim().slice(0, 128);
  const email = (profile?.email || '').trim().slice(0, 200);
  const rawDisplayName = (profile?.displayName || '').trim();
  const emailPrefix = email.includes('@') ? email.split('@')[0].trim() : email;
  const name = (rawDisplayName || emailPrefix || 'Nhân sự').slice(0, 120);
  const role: 'admin' | 'staff' = profile?.role === 'admin' ? 'admin' : 'staff';
  return { uid: actorUid, name, email, role };
}

async function commitBatchOps(ops: ((batch: WriteBatch) => void)[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of chunk) {
      apply(batch);
    }
    await batch.commit();
  }
}

function buildDatasetOps(
  uid: string,
  dataset: HospitalityState,
  workspaceDocId: string,
  workspaceAlreadyExists: boolean,
  seededFlag: boolean
): ((batch: WriteBatch) => void)[] {
  const ops: ((batch: WriteBatch) => void)[] = [];
  const workspaceRef = doc(db, 'workspaces', workspaceDocId);

  if (workspaceAlreadyExists) {
    ops.push((batch) =>
      batch.update(workspaceRef, {
        seeded: seededFlag,
        updatedAt: serverTimestamp(),
      })
    );
  } else {
    ops.push((batch) =>
      batch.set(workspaceRef, {
        ownerId: uid,
        seeded: seededFlag,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const room of dataset.rooms) {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      number: room.number.slice(0, 20),
      floor: Math.max(1, Math.min(50, Math.round(room.floor))),
      type: room.type,
      pricePerNight: Math.max(1, Number(room.pricePerNight)),
      status: room.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (room.stay) payload.stay = sanitizeStay(room.stay);
    if (room.reservation) payload.reservation = sanitizeReservation(room.reservation);
    ops.push((batch) => batch.set(doc(db, 'rooms', room.id), payload));
  }

  for (const table of dataset.tables) {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      name: table.name.slice(0, 40),
      zone: table.zone,
      capacity: Math.max(1, Math.min(50, Math.round(table.capacity))),
      status: table.status,
      items: sanitizeOrderItems(table.items),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (table.startedAt) payload.startedAt = table.startedAt.slice(0, 40);
    ops.push((batch) => batch.set(doc(db, 'tables', table.id), payload));
  }

  for (const item of dataset.menu) {
    const cleanRecipe = sanitizeRecipe(item.recipe);
    ops.push((batch) =>
      batch.set(doc(db, 'menu', item.id), {
        ownerId: uid,
        name: item.name.slice(0, 120),
        category: item.category,
        price: Math.max(1, Number(item.price)),
        status: item.status,
        ...(cleanRecipe.length > 0 ? { recipe: cleanRecipe } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const inv of dataset.invoices) {
    const details: Record<string, unknown> = {};
    if (typeof inv.details.nights === 'number') {
      details.nights = Math.max(1, Math.round(inv.details.nights));
    }
    if (typeof inv.details.pricePerNight === 'number') {
      details.pricePerNight = Math.max(0, Number(inv.details.pricePerNight));
    }
    if (typeof inv.details.halfDayExtended === 'boolean') {
      details.halfDayExtended = inv.details.halfDayExtended;
    }
    if (inv.details.restaurantItems) {
      details.restaurantItems = sanitizeOrderItems(inv.details.restaurantItems);
    }
    if (inv.details.chargedTables) {
      details.chargedTables = sanitizeCharges(inv.details.chargedTables);
    }

    const cleanSurcharge =
      typeof inv.surchargeAmount === 'number' && inv.surchargeAmount > 0
        ? Math.min(100_000_000, Math.round(inv.surchargeAmount))
        : 0;
    const cleanSurchargeNote = inv.surchargeNote?.trim().slice(0, 200) || '';

    ops.push((batch) =>
      batch.set(doc(db, 'invoices', inv.id), {
        ownerId: uid,
        code: inv.code.slice(0, 32),
        source: inv.source,
        customerOrTable: inv.customerOrTable.slice(0, 120),
        ...(inv.roomNumber ? { roomNumber: inv.roomNumber.slice(0, 20) } : {}),
        paidAt: inv.paidAt.slice(0, 40),
        paymentMethod: inv.paymentMethod,
        roomAmount: Math.max(0, Number(inv.roomAmount)),
        restaurantAmount: Math.max(0, Number(inv.restaurantAmount)),
        ...(cleanSurcharge > 0 ? { surchargeAmount: cleanSurcharge } : {}),
        ...(cleanSurchargeNote ? { surchargeNote: cleanSurchargeNote } : {}),
        totalAmount: Math.max(0, Number(inv.totalAmount)),
        details,
        createdAt: serverTimestamp(),
      })
    );
  }

  for (const act of dataset.activities) {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      type: act.type,
      title: act.title.slice(0, 160),
      subtitle: act.subtitle.slice(0, 200),
      occurredAt: act.createdAt.slice(0, 40),
      createdAt: serverTimestamp(),
    };
    if (typeof act.amount === 'number') {
      payload.amount = Math.max(0, Number(act.amount));
    }
    ops.push((batch) => batch.set(doc(db, 'activities', act.id), payload));
  }

  for (const sup of dataset.suppliers) {
    ops.push((batch) =>
      batch.set(doc(db, 'suppliers', sup.id), {
        ownerId: uid,
        name: sup.name.slice(0, 120),
        ...(sup.phone ? { phone: sup.phone.slice(0, 30) } : {}),
        ...(sup.note ? { note: sup.note.slice(0, 300) } : {}),
        commonIngredientIds: (sup.commonIngredientIds || []).slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const ing of dataset.ingredients) {
    const cleanPurchaseUnit = ing.purchaseUnit?.trim().slice(0, 30) || '';
    const cleanRate =
      typeof ing.conversionRate === 'number' && Number.isFinite(ing.conversionRate)
        ? roundQty(ing.conversionRate)
        : 0;
    const hasDual = Boolean(cleanPurchaseUnit && cleanRate > 1 && cleanRate <= 100000);
    ops.push((batch) =>
      batch.set(doc(db, 'ingredients', ing.id), {
        ownerId: uid,
        code: ing.code.slice(0, 32),
        name: ing.name.slice(0, 120),
        category: ing.category,
        unit: ing.unit.slice(0, 30),
        ...(hasDual ? { purchaseUnit: cleanPurchaseUnit, conversionRate: cleanRate } : {}),
        currentStock: roundQty(Number(ing.currentStock) || 0),
        minStock: Math.max(0, roundQty(Number(ing.minStock) || 0)),
        lastImportPrice: Math.max(0, Number(ing.lastImportPrice) || 0),
        ...(ing.defaultSupplierId ? { defaultSupplierId: ing.defaultSupplierId.slice(0, 128) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const tx of dataset.inventoryTransactions) {
    ops.push((batch) =>
      batch.set(doc(db, 'inventoryTransactions', tx.id), {
        ownerId: uid,
        code: tx.code.slice(0, 32),
        type: tx.type,
        ...(tx.source ? { source: tx.source } : {}),
        ...(tx.invoiceId ? { invoiceId: tx.invoiceId.slice(0, 128) } : {}),
        ...(tx.chargeId ? { chargeId: tx.chargeId.slice(0, 128) } : {}),
        ingredientId: tx.ingredientId.slice(0, 128),
        ingredientCode: tx.ingredientCode.slice(0, 32),
        ingredientName: tx.ingredientName.slice(0, 120),
        unit: tx.unit.slice(0, 30),
        quantity: Math.max(0.0001, roundQty(Number(tx.quantity) || 1)),
        ...(typeof tx.unitPrice === 'number' ? { unitPrice: Math.max(0, Number(tx.unitPrice)) } : {}),
        ...(typeof tx.totalAmount === 'number'
          ? { totalAmount: Math.max(0, Number(tx.totalAmount)) }
          : {}),
        stockBefore: roundQty(Number(tx.stockBefore) || 0),
        stockAfter: roundQty(Number(tx.stockAfter) || 0),
        ...(tx.supplierId ? { supplierId: tx.supplierId.slice(0, 128) } : {}),
        ...(tx.supplierName ? { supplierName: tx.supplierName.slice(0, 120) } : {}),
        ...(tx.reason ? { reason: tx.reason.slice(0, 120) } : {}),
        occurredAt: tx.occurredAt.slice(0, 40),
        ...(tx.note ? { note: tx.note.slice(0, 300) } : {}),
        ...(tx.createdByName ? { createdByName: tx.createdByName.slice(0, 120) } : {}),
        createdAt: serverTimestamp(),
      })
    );
  }

  return ops;
}

function buildInventoryDatasetOps(
  uid: string,
  invData: Pick<HospitalityState, 'suppliers' | 'ingredients' | 'inventoryTransactions'>,
  markerDocId?: string,
  markerAlreadyExists = false
): ((batch: WriteBatch) => void)[] {
  const ops: ((batch: WriteBatch) => void)[] = [];

  if (markerDocId) {
    const markerRef = doc(db, 'workspaces', markerDocId);
    if (markerAlreadyExists) {
      ops.push((batch) =>
        batch.update(markerRef, {
          seeded: true,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      ops.push((batch) =>
        batch.set(markerRef, {
          ownerId: uid,
          seeded: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  }

  for (const sup of invData.suppliers) {
    ops.push((batch) =>
      batch.set(doc(db, 'suppliers', sup.id), {
        ownerId: uid,
        name: sup.name.slice(0, 120),
        ...(sup.phone ? { phone: sup.phone.slice(0, 30) } : {}),
        ...(sup.note ? { note: sup.note.slice(0, 300) } : {}),
        commonIngredientIds: (sup.commonIngredientIds || []).slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const ing of invData.ingredients) {
    const cleanPurchaseUnit = ing.purchaseUnit?.trim().slice(0, 30) || '';
    const cleanRate =
      typeof ing.conversionRate === 'number' && Number.isFinite(ing.conversionRate)
        ? roundQty(ing.conversionRate)
        : 0;
    const hasDual = Boolean(cleanPurchaseUnit && cleanRate > 1 && cleanRate <= 100000);
    ops.push((batch) =>
      batch.set(doc(db, 'ingredients', ing.id), {
        ownerId: uid,
        code: ing.code.slice(0, 32),
        name: ing.name.slice(0, 120),
        category: ing.category,
        unit: ing.unit.slice(0, 30),
        ...(hasDual ? { purchaseUnit: cleanPurchaseUnit, conversionRate: cleanRate } : {}),
        currentStock: roundQty(Number(ing.currentStock) || 0),
        minStock: Math.max(0, roundQty(Number(ing.minStock) || 0)),
        lastImportPrice: Math.max(0, Number(ing.lastImportPrice) || 0),
        ...(ing.defaultSupplierId ? { defaultSupplierId: ing.defaultSupplierId.slice(0, 128) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const tx of invData.inventoryTransactions) {
    ops.push((batch) =>
      batch.set(doc(db, 'inventoryTransactions', tx.id), {
        ownerId: uid,
        code: tx.code.slice(0, 32),
        type: tx.type,
        ingredientId: tx.ingredientId.slice(0, 128),
        ingredientCode: tx.ingredientCode.slice(0, 32),
        ingredientName: tx.ingredientName.slice(0, 120),
        unit: tx.unit.slice(0, 30),
        quantity: Math.max(0.001, roundQty(Number(tx.quantity) || 1)),
        ...(typeof tx.unitPrice === 'number' ? { unitPrice: Math.max(0, Number(tx.unitPrice)) } : {}),
        ...(typeof tx.totalAmount === 'number'
          ? { totalAmount: Math.max(0, Number(tx.totalAmount)) }
          : {}),
        stockBefore: roundQty(Number(tx.stockBefore) || 0),
        stockAfter: roundQty(Number(tx.stockAfter) || 0),
        ...(tx.supplierId ? { supplierId: tx.supplierId.slice(0, 128) } : {}),
        ...(tx.supplierName ? { supplierName: tx.supplierName.slice(0, 120) } : {}),
        ...(tx.reason ? { reason: tx.reason.slice(0, 120) } : {}),
        occurredAt: tx.occurredAt.slice(0, 40),
        ...(tx.note ? { note: tx.note.slice(0, 300) } : {}),
        ...(tx.createdByUid ? { createdByUid: tx.createdByUid.slice(0, 128) } : {}),
        ...(tx.createdByName ? { createdByName: tx.createdByName.slice(0, 120) } : {}),
        ...(tx.createdByEmail ? { createdByEmail: tx.createdByEmail.slice(0, 200) } : {}),
        ...(tx.createdByRole ? { createdByRole: tx.createdByRole } : {}),
        createdAt: serverTimestamp(),
      })
    );
  }

  return ops;
}

async function runClearTransactionDataOps(): Promise<void> {
  const ops: ((batch: WriteBatch) => void)[] = [];

  const [
    invoicesSnap,
    activitiesSnap,
    roomsSnap,
    tablesSnap,
    invTxSnap,
    ingredientsSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'invoices'), limit(500))),
    getDocs(query(collection(db, 'activities'), limit(500))),
    getDocs(query(collection(db, 'rooms'), limit(200))),
    getDocs(query(collection(db, 'tables'), limit(200))),
    getDocs(query(collection(db, 'inventoryTransactions'), limit(500))),
    getDocs(query(collection(db, 'ingredients'), limit(300))),
  ]);

  invoicesSnap.docs.forEach((d) => {
    ops.push((batch) => batch.delete(d.ref));
  });

  activitiesSnap.docs.forEach((d) => {
    ops.push((batch) => batch.delete(d.ref));
  });

  invTxSnap.docs.forEach((d) => {
    ops.push((batch) => batch.delete(d.ref));
  });

  ingredientsSnap.docs.forEach((d) => {
    const data = d.data();
    if (Number(data.currentStock) !== 0) {
      ops.push((batch) =>
        batch.update(d.ref, {
          currentStock: 0,
          updatedAt: serverTimestamp(),
        })
      );
    }
  });

  roomsSnap.docs.forEach((d) => {
    const data = d.data();
    const needsReset =
      data.status !== 'available' || 'stay' in data || 'reservation' in data;
    if (needsReset) {
      ops.push((batch) =>
        batch.update(d.ref, {
          status: 'available',
          ...('stay' in data ? { stay: deleteField() } : {}),
          ...('reservation' in data ? { reservation: deleteField() } : {}),
          updatedAt: serverTimestamp(),
        })
      );
    }
  });

  tablesSnap.docs.forEach((d) => {
    const data = d.data();
    const hasItems = Array.isArray(data.items) && data.items.length > 0;
    const needsReset =
      data.status !== 'empty' || hasItems || 'startedAt' in data;
    if (needsReset) {
      ops.push((batch) =>
        batch.update(d.ref, {
          status: 'empty',
          items: [],
          ...('startedAt' in data ? { startedAt: deleteField() } : {}),
          updatedAt: serverTimestamp(),
        })
      );
    }
  });

  await commitBatchOps(ops);
}

export function useHospitalityStore(
  uid: string | null,
  profile: UserProfile | null,
  authReady: boolean
) {
  const [state, setState] = useState<HospitalityState>(EMPTY_STATE);
  const [loading, setLoading] = useState<boolean>(true);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const isActive = Boolean(profile?.isActive);

  const canReadRooms =
    hasUserPermission(profile, 'manageRooms') ||
    hasUserPermission(profile, 'managePos') ||
    hasUserPermission(profile, 'manageCatalog') ||
    hasUserPermission(profile, 'viewDashboard') ||
    hasUserPermission(profile, 'resetData');

  const canReadTables =
    hasUserPermission(profile, 'managePos') ||
    hasUserPermission(profile, 'viewDashboard') ||
    hasUserPermission(profile, 'resetData');

  const canReadMenu =
    hasUserPermission(profile, 'managePos') ||
    hasUserPermission(profile, 'manageCatalog') ||
    hasUserPermission(profile, 'resetData');

  const canReadInvoices =
    hasUserPermission(profile, 'viewInvoices') ||
    hasUserPermission(profile, 'viewDashboard') ||
    hasUserPermission(profile, 'manageInvoices') ||
    hasUserPermission(profile, 'resetData');

  const canReadActivities =
    hasUserPermission(profile, 'viewDashboard') ||
    hasUserPermission(profile, 'resetData');

  const canReadIngredients =
    hasUserPermission(profile, 'manageInventory') ||
    hasUserPermission(profile, 'manageCatalog') ||
    hasUserPermission(profile, 'managePos') ||
    hasUserPermission(profile, 'manageInvoices') ||
    hasUserPermission(profile, 'resetData');

  const canReadSuppliers =
    hasUserPermission(profile, 'manageInventory') ||
    hasUserPermission(profile, 'resetData');

  const canReadInventoryTransactions =
    hasUserPermission(profile, 'manageInventory') ||
    hasUserPermission(profile, 'managePos') ||
    hasUserPermission(profile, 'manageInvoices') ||
    hasUserPermission(profile, 'resetData');

  const isAdmin = profile?.role === 'admin' && isActive;

  useEffect(() => {
    if (!authReady) {
      setLoading(true);
      return;
    }

    if (!uid || !profile || !isActive) {
      setState(EMPTY_STATE);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const unsubs: (() => void)[] = [];

    const captureSnapshotError = (
      err: unknown,
      path: string,
      op: OperationType = OperationType.LIST
    ) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        if (!cancelled) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    };

    const bootstrapAndListen = async () => {
      setLoading(true);

      // Auto-seed is disabled. Perform one-time baseline cleanup/initialization so the workspace starts clean (all 12 rooms & 12 tables available, 0 transactions, no sample stock/slips/recipes).
      if (isAdmin) {
        try {
          const cleanRef = doc(db, 'workspaces', 'clean_v2');
          const cleanSnap = await getDoc(cleanRef);
          if (!cleanSnap.exists()) {
            const existingRoomsSnap = await getDocs(query(collection(db, 'rooms'), limit(1)));
            if (existingRoomsSnap.empty) {
              const cleanCatalog = createCleanCatalogData();
              const ops = buildDatasetOps(uid, cleanCatalog, 'clean_v2', false, false);
              await commitBatchOps(ops);
            } else {
              await runClearTransactionDataOps();
              await setDoc(cleanRef, {
                ownerId: uid,
                seeded: false,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }
        } catch (err) {
          captureSnapshotError(err, 'workspaces/clean_v2', OperationType.WRITE);
          return;
        }
      }

      if (cancelled) return;

      const readyFlags = {
        rooms: !canReadRooms,
        tables: !canReadTables,
        menu: !canReadMenu,
        invoices: !canReadInvoices,
        activities: !canReadActivities,
        ingredients: !canReadIngredients,
        suppliers: !canReadSuppliers,
        inventoryTransactions: !canReadInventoryTransactions,
        hotelRules: false,
      };

      const checkAllReady = () => {
        if (
          readyFlags.rooms &&
          readyFlags.tables &&
          readyFlags.menu &&
          readyFlags.invoices &&
          readyFlags.activities &&
          readyFlags.ingredients &&
          readyFlags.suppliers &&
          readyFlags.inventoryTransactions &&
          readyFlags.hotelRules
        ) {
          setLoading(false);
        }
      };

      unsubs.push(
        onSnapshot(
          doc(db, 'settings', 'hotelRules'),
          (snap) => {
            const hotelRules = snap.exists()
              ? sanitizeHotelRules(snap.data() as Partial<HotelRules>)
              : DEFAULT_HOTEL_RULES;
            setState((prev) => ({ ...prev, hotelRules }));
            readyFlags.hotelRules = true;
            checkAllReady();
          },
          (err) => captureSnapshotError(err, 'settings/hotelRules', OperationType.GET)
        )
      );

      if (canReadRooms) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'rooms'), limit(100)),
            (snap) => {
              const rooms: Room[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  return {
                    id: d.id,
                    number: String(data.number),
                    floor: Number(data.floor),
                    type: data.type,
                    pricePerNight: Number(data.pricePerNight),
                    status: data.status,
                    ...(data.stay ? { stay: data.stay as RoomStay } : {}),
                    ...(data.reservation ? { reservation: data.reservation as RoomReservation } : {}),
                  } as Room;
                })
                .sort((a, b) => a.number.localeCompare(b.number, 'vi'));
              setState((prev) => ({ ...prev, rooms }));
              readyFlags.rooms = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'rooms')
          )
        );
      } else {
        setState((prev) => ({ ...prev, rooms: [] }));
      }

      if (canReadTables) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'tables'), limit(50)),
            (snap) => {
              const tables: DiningTable[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  return {
                    id: d.id,
                    name: String(data.name),
                    zone: data.zone,
                    capacity: Number(data.capacity),
                    status: data.status,
                    items: Array.isArray(data.items) ? data.items : [],
                    ...(data.startedAt ? { startedAt: String(data.startedAt) } : {}),
                  } as DiningTable;
                })
                .sort((a, b) => {
                  if (a.zone !== b.zone) return a.zone.localeCompare(b.zone, 'vi');
                  return a.name.localeCompare(b.name, 'vi');
                });
              setState((prev) => ({ ...prev, tables }));
              readyFlags.tables = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'tables')
          )
        );
      } else {
        setState((prev) => ({ ...prev, tables: [] }));
      }

      if (canReadMenu) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'menu'), limit(150)),
            (snap) => {
              const menu: MenuItem[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  const cleanRecipe = sanitizeRecipe(data.recipe as MenuRecipeItem[] | undefined);
                  return {
                    id: d.id,
                    name: String(data.name),
                    category: data.category,
                    price: Number(data.price),
                    status: data.status,
                    ...(cleanRecipe.length > 0 ? { recipe: cleanRecipe } : {}),
                  } as MenuItem;
                })
                .sort((a, b) => {
                  const categoryOrder: Record<MenuCategory, number> = {
                    'Món chính': 0,
                    'Khai vị': 1,
                    'Tráng miệng': 2,
                    'Đồ uống': 3,
                  };
                  const orderA = categoryOrder[a.category] ?? 99;
                  const orderB = categoryOrder[b.category] ?? 99;
                  if (orderA !== orderB) return orderA - orderB;
                  if (a.category !== b.category) return a.category.localeCompare(b.category, 'vi');
                  return a.name.localeCompare(b.name, 'vi');
                });
              setState((prev) => ({ ...prev, menu }));
              readyFlags.menu = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'menu')
          )
        );
      } else {
        setState((prev) => ({ ...prev, menu: [] }));
      }

      if (canReadInvoices) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'invoices'), orderBy('paidAt', 'desc'), limit(200)),
            (snap) => {
              const invoices: Invoice[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  const rawUpdatedAt = data.updatedAt;
                  const updatedAtStr =
                    rawUpdatedAt && typeof rawUpdatedAt.toDate === 'function'
                      ? rawUpdatedAt.toDate().toISOString()
                      : typeof rawUpdatedAt === 'string'
                        ? rawUpdatedAt
                        : undefined;
                  return {
                    id: d.id,
                    code: String(data.code),
                    source: data.source,
                    customerOrTable: String(data.customerOrTable),
                    ...(data.roomNumber ? { roomNumber: String(data.roomNumber) } : {}),
                    paidAt: normalizeIsoTimestamp(data.paidAt, data.createdAt),
                    paymentMethod: data.paymentMethod,
                    roomAmount: Number(data.roomAmount) || 0,
                    restaurantAmount: Number(data.restaurantAmount) || 0,
                    ...(typeof data.surchargeAmount === 'number'
                      ? { surchargeAmount: Number(data.surchargeAmount) }
                      : {}),
                    ...(data.surchargeNote ? { surchargeNote: String(data.surchargeNote) } : {}),
                    totalAmount: Number(data.totalAmount) || 0,
                    details: data.details || {},
                    ...(data.createdByUid ? { createdByUid: String(data.createdByUid) } : {}),
                    ...(data.createdByName ? { createdByName: String(data.createdByName) } : {}),
                    ...(data.createdByEmail ? { createdByEmail: String(data.createdByEmail) } : {}),
                    ...(data.createdByRole === 'admin' || data.createdByRole === 'staff'
                      ? { createdByRole: data.createdByRole }
                      : {}),
                    ...(data.updatedByName ? { updatedByName: String(data.updatedByName) } : {}),
                    ...(updatedAtStr ? { updatedAt: updatedAtStr } : {}),
                  } as Invoice;
                })
                .sort(
                  (a, b) =>
                    (parseDateSafe(b.paidAt)?.getTime() ?? 0) -
                    (parseDateSafe(a.paidAt)?.getTime() ?? 0)
                );
              setState((prev) => ({ ...prev, invoices }));
              readyFlags.invoices = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'invoices')
          )
        );
      } else {
        setState((prev) => ({ ...prev, invoices: [] }));
      }

      if (canReadActivities) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'activities'), orderBy('occurredAt', 'desc'), limit(200)),
            (snap) => {
              const activities: ActivityLog[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  return {
                    id: d.id,
                    type: data.type,
                    title: String(data.title),
                    subtitle: String(data.subtitle),
                    ...(typeof data.amount === 'number' ? { amount: data.amount } : {}),
                    createdAt: normalizeIsoTimestamp(data.occurredAt, data.createdAt),
                  } as ActivityLog;
                })
                .sort(
                  (a, b) =>
                    (parseDateSafe(b.createdAt)?.getTime() ?? 0) -
                    (parseDateSafe(a.createdAt)?.getTime() ?? 0)
                );
              setState((prev) => ({ ...prev, activities }));
              readyFlags.activities = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'activities')
          )
        );
      } else {
        setState((prev) => ({ ...prev, activities: [] }));
      }

      if (canReadIngredients) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'ingredients'), limit(300)),
            (snap) => {
              const ingredients: Ingredient[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  const purchaseUnit =
                    typeof data.purchaseUnit === 'string' && data.purchaseUnit.trim()
                      ? data.purchaseUnit.trim()
                      : '';
                  const conversionRate =
                    typeof data.conversionRate === 'number' && data.conversionRate > 1
                      ? data.conversionRate
                      : 0;
                  return {
                    id: d.id,
                    code: String(data.code),
                    name: String(data.name),
                    category: data.category as IngredientCategory,
                    unit: String(data.unit),
                    ...(purchaseUnit && conversionRate > 1
                      ? { purchaseUnit, conversionRate }
                      : {}),
                    currentStock: Number(data.currentStock) || 0,
                    minStock: Number(data.minStock) || 0,
                    lastImportPrice: Number(data.lastImportPrice) || 0,
                    ...(data.defaultSupplierId
                      ? { defaultSupplierId: String(data.defaultSupplierId) }
                      : {}),
                  } as Ingredient;
                })
                .sort((a, b) => a.code.localeCompare(b.code, 'vi'));
              setState((prev) => ({ ...prev, ingredients }));
              readyFlags.ingredients = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'ingredients')
          )
        );
      } else {
        setState((prev) => ({ ...prev, ingredients: [] }));
      }

      if (canReadSuppliers) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'suppliers'), limit(150)),
            (snap) => {
              const suppliers: Supplier[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  return {
                    id: d.id,
                    name: String(data.name),
                    ...(data.phone ? { phone: String(data.phone) } : {}),
                    ...(data.note ? { note: String(data.note) } : {}),
                    commonIngredientIds: Array.isArray(data.commonIngredientIds)
                      ? data.commonIngredientIds.map(String)
                      : [],
                  } as Supplier;
                })
                .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
              setState((prev) => ({ ...prev, suppliers }));
              readyFlags.suppliers = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'suppliers')
          )
        );
      } else {
        setState((prev) => ({ ...prev, suppliers: [] }));
      }

      if (canReadInventoryTransactions) {
        unsubs.push(
          onSnapshot(
            query(collection(db, 'inventoryTransactions'), limit(300)),
            (snap) => {
              const inventoryTransactions: InventoryTransaction[] = snap.docs
                .map((d) => {
                  const data = d.data();
                  const parsedItems: InventoryTransactionItem[] | undefined =
                    Array.isArray(data.items) && data.items.length > 0
                      ? data.items.map((raw: Record<string, unknown>) => ({
                          ingredientId: String(raw.ingredientId || ''),
                          ingredientCode: String(raw.ingredientCode || ''),
                          ingredientName: String(raw.ingredientName || ''),
                          unit: String(raw.unit || ''),
                          quantity: Number(raw.quantity) || 0,
                          ...(typeof raw.unitPrice === 'number'
                            ? { unitPrice: raw.unitPrice }
                            : {}),
                          ...(typeof raw.subtotal === 'number'
                            ? { subtotal: raw.subtotal }
                            : {}),
                          stockBefore: Number(raw.stockBefore) || 0,
                          stockAfter: Number(raw.stockAfter) || 0,
                        }))
                      : undefined;
                  return {
                    id: d.id,
                    code: String(data.code),
                    type: data.type === 'export' ? 'export' : 'import',
                    ...(data.source === 'pos_auto' || data.source === 'manual'
                      ? { source: data.source }
                      : {}),
                    ...(data.invoiceId ? { invoiceId: String(data.invoiceId) } : {}),
                    ...(data.chargeId ? { chargeId: String(data.chargeId) } : {}),
                    ingredientId: String(data.ingredientId),
                    ingredientCode: String(data.ingredientCode),
                    ingredientName: String(data.ingredientName),
                    unit: String(data.unit),
                    quantity: Number(data.quantity) || 0,
                    ...(typeof data.unitPrice === 'number' ? { unitPrice: data.unitPrice } : {}),
                    ...(typeof data.totalAmount === 'number'
                      ? { totalAmount: data.totalAmount }
                      : {}),
                    stockBefore: Number(data.stockBefore) || 0,
                    stockAfter: Number(data.stockAfter) || 0,
                    ...(parsedItems ? { items: parsedItems } : {}),
                    ...(data.supplierId ? { supplierId: String(data.supplierId) } : {}),
                    ...(data.supplierName ? { supplierName: String(data.supplierName) } : {}),
                    ...(data.reason ? { reason: String(data.reason) } : {}),
                    occurredAt: String(data.occurredAt),
                    ...(data.note ? { note: String(data.note) } : {}),
                    ...(data.createdByUid ? { createdByUid: String(data.createdByUid) } : {}),
                    ...(data.createdByName ? { createdByName: String(data.createdByName) } : {}),
                    ...(data.createdByEmail ? { createdByEmail: String(data.createdByEmail) } : {}),
                    ...(data.createdByRole === 'admin' || data.createdByRole === 'staff'
                      ? { createdByRole: data.createdByRole }
                      : {}),
                  } as InventoryTransaction;
                })
                .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
              setState((prev) => ({ ...prev, inventoryTransactions }));
              readyFlags.inventoryTransactions = true;
              checkAllReady();
            },
            (err) => captureSnapshotError(err, 'inventoryTransactions')
          )
        );
      } else {
        setState((prev) => ({ ...prev, inventoryTransactions: [] }));
      }

      checkAllReady();
    };

    void bootstrapAndListen();

    return () => {
      cancelled = true;
      unsubs.forEach((unsub) => unsub());
    };
  }, [
    authReady,
    uid,
    isActive,
    isAdmin,
    canReadRooms,
    canReadTables,
    canReadMenu,
    canReadInvoices,
    canReadActivities,
    canReadIngredients,
    canReadSuppliers,
    canReadInventoryTransactions,
  ]);

  // --- RESET SEED DATA (EXPLICIT ADMIN TEST ACTION ONLY) ---
  const resetSeedData = async () => {
    if (!uid) return;
    const collectionsToClear = [
      'rooms',
      'tables',
      'menu',
      'invoices',
      'activities',
      'ingredients',
      'suppliers',
      'inventoryTransactions',
    ] as const;
    try {
      const deleteOps: ((batch: WriteBatch) => void)[] = [];
      for (const colName of collectionsToClear) {
        const snap = await getDocs(query(collection(db, colName), limit(500)));
        snap.docs.forEach((d) => {
          deleteOps.push((batch) => batch.delete(d.ref));
        });
      }
      await commitBatchOps(deleteOps);

      const wsSnap = await getDoc(doc(db, 'workspaces', 'default'));
      const seedOps = buildDatasetOps(uid, createSeedData(), 'default', wsSnap.exists(), true);
      await commitBatchOps(seedOps);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'workspaces/default');
    }
  };

  // --- CLEAR ALL TRANSACTION DATA (KEEP ROOMS, TABLES, MENU, USERS) ---
  const clearTransactionData = async () => {
    if (!uid) return;
    try {
      await runClearTransactionDataOps();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'invoices');
    }
  };

  // --- SEED INVENTORY MATCHING CURRENT MENU (PRESERVES ROOMS, TABLES, MENU, INVOICES) ---
  const seedInventoryFromMenu = async () => {
    if (!uid) return;
    const collectionsToClear = ['ingredients', 'suppliers', 'inventoryTransactions'] as const;
    try {
      const deleteOps: ((batch: WriteBatch) => void)[] = [];
      for (const colName of collectionsToClear) {
        const snap = await getDocs(query(collection(db, colName), limit(500)));
        snap.docs.forEach((d) => {
          deleteOps.push((batch) => batch.delete(d.ref));
        });
      }
      await commitBatchOps(deleteOps);

      const actor = resolveActorInfo(profile, uid);
      const invData = createMenuMatchedInventoryData(state.menu, actor.name);
      const markerRef = doc(db, 'workspaces', 'inventory_menu_seed_v1');
      const markerSnap = await getDoc(markerRef);
      const ops = buildInventoryDatasetOps(
        uid,
        invData,
        markerSnap.exists() ? undefined : 'inventory_menu_seed_v1',
        false
      );
      await commitBatchOps(ops);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'ingredients');
    }
  };

  // --- ROOM ACTIONS ---
  const checkInRoom = async (
    roomId: string,
    payload: {
      guestName: string;
      phone: string;
      cccd: string;
      guestCount: number;
      nights: number;
    }
  ) => {
    if (!uid) return;
    const target = state.rooms.find((r) => r.id === roomId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    const stay = sanitizeStay({
      guestName: payload.guestName,
      phone: payload.phone,
      cccd: payload.cccd,
      guestCount: payload.guestCount,
      nights: payload.nights,
      checkInAt: nowIso,
      charges: [],
    });

    const actId = generateId('act');
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', roomId), {
      status: 'occupied',
      stay,
      ...(target.reservation ? { reservation: deleteField() } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'activities', actId), {
      ownerId: uid,
      type: 'checkin',
      title: `Check-in Phòng ${target.number} · ${stay.guestName}`.slice(0, 160),
      subtitle: `Phòng ${target.type} · Dự kiến ${stay.nights} đêm (${stay.guestCount} khách)`.slice(
        0,
        200
      ),
      occurredAt: nowIso,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const reserveRoom = async (roomId: string, reservation: RoomReservation) => {
    if (!uid) return;
    const cleanRes = sanitizeReservation(reservation);
    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        status: 'reserved',
        reservation: cleanRes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const cancelReservation = async (roomId: string) => {
    if (!uid) return;
    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        status: 'available',
        reservation: deleteField(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const updateHotelRules = async (rules: HotelRules) => {
    if (!uid) return;
    const clean = sanitizeHotelRules(rules);
    const actor = resolveActorInfo(profile, uid);
    const validActorUid = /^[a-zA-Z0-9_-]+$/.test(actor.uid) ? actor.uid : undefined;
    const ref = doc(db, 'settings', 'hotelRules');
    try {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          ...clean,
          ...(validActorUid ? { updatedByUid: validActorUid } : {}),
          updatedByName: actor.name,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          ...clean,
          ...(validActorUid ? { updatedByUid: validActorUid } : {}),
          updatedByName: actor.name,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/hotelRules');
    }
  };

  const updateOccupiedRoomStay = async (
    roomId: string,
    updates: {
      nights?: number;
      halfDayExtended?: boolean;
      surchargeAmount?: number;
      surchargeNote?: string;
    }
  ) => {
    if (!uid) return;
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room || room.status !== 'occupied' || !room.stay) return;

    const nextStay = sanitizeStay({
      ...room.stay,
      ...(updates.nights !== undefined ? { nights: updates.nights } : {}),
      ...(updates.halfDayExtended !== undefined
        ? { halfDayExtended: updates.halfDayExtended }
        : {}),
      ...(updates.surchargeAmount !== undefined
        ? { surchargeAmount: updates.surchargeAmount }
        : {}),
      ...(updates.surchargeNote !== undefined ? { surchargeNote: updates.surchargeNote } : {}),
    });

    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        stay: nextStay,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const checkOutRoom = async (
    roomId: string,
    paymentMethod: PaymentMethod,
    surchargeOverride?: { surchargeAmount?: number; surchargeNote?: string }
  ): Promise<Invoice | null> => {
    if (!uid) return null;
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room || room.status !== 'occupied' || !room.stay) return null;

    const nowIso = new Date().toISOString();
    const stay = room.stay;
    const roomAmount = stay.nights * room.pricePerNight;
    const restaurantAmount = stay.charges.reduce((sum, c) => sum + c.totalAmount, 0);
    const rawSurcharge =
      surchargeOverride?.surchargeAmount !== undefined
        ? surchargeOverride.surchargeAmount
        : (stay.surchargeAmount ?? 0);
    const surchargeAmount = Math.max(0, Math.min(100_000_000, Math.round(Number(rawSurcharge) || 0)));
    const rawNote =
      surchargeOverride?.surchargeNote !== undefined
        ? surchargeOverride.surchargeNote
        : stay.surchargeNote;
    const surchargeNote = (rawNote || '').trim().slice(0, 200);
    const totalAmount = roomAmount + restaurantAmount + surchargeAmount;
    const source = restaurantAmount > 0 ? 'combo' : 'room';

    const invId = generateId('inv');
    const code = generateInvoiceCode(state.invoices.length);

    const detailsObj: Invoice['details'] = {
      nights: Math.max(1, Math.round(stay.nights)),
      pricePerNight: Math.max(0, Number(room.pricePerNight)),
      ...(stay.halfDayExtended ? { halfDayExtended: true } : {}),
      ...(stay.charges.length > 0 ? { chargedTables: sanitizeCharges(stay.charges) } : {}),
    };

    const actor = resolveActorInfo(profile, uid);
    const validActorUid = /^[a-zA-Z0-9_-]+$/.test(actor.uid) ? actor.uid : undefined;

    const invoice: Invoice = {
      id: invId,
      code,
      source,
      customerOrTable: stay.guestName.slice(0, 120),
      roomNumber: room.number.slice(0, 20),
      paidAt: nowIso,
      paymentMethod,
      roomAmount,
      restaurantAmount,
      ...(surchargeAmount > 0 ? { surchargeAmount } : {}),
      ...(surchargeNote && surchargeAmount > 0 ? { surchargeNote } : {}),
      totalAmount,
      details: detailsObj,
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
    };

    const actId = generateId('act');
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', roomId), {
      status: 'cleaning',
      stay: deleteField(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'invoices', invId), {
      ownerId: uid,
      code: invoice.code,
      source: invoice.source,
      customerOrTable: invoice.customerOrTable,
      roomNumber: invoice.roomNumber,
      paidAt: invoice.paidAt,
      paymentMethod: invoice.paymentMethod,
      roomAmount: invoice.roomAmount,
      restaurantAmount: invoice.restaurantAmount,
      ...(surchargeAmount > 0 ? { surchargeAmount } : {}),
      ...(surchargeNote && surchargeAmount > 0 ? { surchargeNote } : {}),
      totalAmount: invoice.totalAmount,
      details: detailsObj,
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'activities', actId), {
      ownerId: uid,
      type: 'checkout',
      title: `Check-out Phòng ${room.number} · ${stay.guestName}`.slice(0, 160),
      subtitle: `${paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'} · ${invoice.code}`.slice(
        0,
        200
      ),
      amount: totalAmount,
      occurredAt: nowIso,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return invoice;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'invoices');
      return null;
    }
  };

  const completeCleaning = async (roomId: string) => {
    if (!uid) return;
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room) return;

    const nowIso = new Date().toISOString();
    const actId = generateId('act');
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', roomId), {
      status: 'available',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'activities', actId), {
      ownerId: uid,
      type: 'cleaning_done',
      title: `Hoàn tất dọn Phòng ${room.number}`.slice(0, 160),
      subtitle: `Phòng ${room.type} đã sẵn sàng đón khách`.slice(0, 200),
      occurredAt: nowIso,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  // --- TABLE & POS ACTIONS ---
  const addItemToTable = async (tableId: string, menuItem: MenuItem) => {
    if (!uid || menuItem.status !== 'available') return;
    const table = state.tables.find((t) => t.id === tableId);
    if (!table) return;

    const nowIso = new Date().toISOString();
    const existingIdx = table.items.findIndex((i) => i.menuItemId === menuItem.id);
    let nextItems: OrderItem[];
    if (existingIdx >= 0) {
      nextItems = table.items.map((item, idx) =>
        idx === existingIdx ? { ...item, quantity: item.quantity + 1 } : item
      );
    } else {
      nextItems = [
        ...table.items,
        {
          menuItemId: menuItem.id,
          name: menuItem.name,
          price: menuItem.price,
          quantity: 1,
        },
      ];
    }

    try {
      await updateDoc(doc(db, 'tables', tableId), {
        status: 'serving',
        items: sanitizeOrderItems(nextItems),
        ...(table.startedAt ? {} : { startedAt: nowIso }),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tables/${tableId}`);
    }
  };

  const updateTableItemQuantity = async (
    tableId: string,
    menuItemId: string,
    delta: number
  ) => {
    if (!uid) return;
    const table = state.tables.find((t) => t.id === tableId);
    if (!table) return;

    const nextItems = table.items
      .map((item) =>
        item.menuItemId === menuItemId ? { ...item, quantity: item.quantity + delta } : item
      )
      .filter((item) => item.quantity > 0);

    try {
      await updateDoc(doc(db, 'tables', tableId), {
        status: nextItems.length > 0 ? 'serving' : 'empty',
        items: sanitizeOrderItems(nextItems),
        ...(nextItems.length === 0 && table.startedAt ? { startedAt: deleteField() } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tables/${tableId}`);
    }
  };

  const removeTableItem = async (tableId: string, menuItemId: string) => {
    if (!uid) return;
    const table = state.tables.find((t) => t.id === tableId);
    if (!table) return;

    const nextItems = table.items.filter((i) => i.menuItemId !== menuItemId);

    try {
      await updateDoc(doc(db, 'tables', tableId), {
        status: nextItems.length > 0 ? 'serving' : 'empty',
        items: sanitizeOrderItems(nextItems),
        ...(nextItems.length === 0 && table.startedAt ? { startedAt: deleteField() } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tables/${tableId}`);
    }
  };

  const applyAutoPosStockDeduction = (
    batch: WriteBatch,
    orderItems: OrderItem[],
    params: {
      ownerUid: string;
      actor: ReturnType<typeof resolveActorInfo>;
      occurredIso: string;
      reason: string;
      note?: string;
      invoiceId?: string;
      chargeId?: string;
    }
  ): StockDeductionWarning[] => {
    const neededByIngredient = new Map<string, number>();

    for (const orderItem of orderItems) {
      const menuItem = state.menu.find((m) => m.id === orderItem.menuItemId);
      if (!menuItem?.recipe || menuItem.recipe.length === 0) continue;
      for (const rec of menuItem.recipe) {
        const consumed = roundQty(rec.quantity * orderItem.quantity);
        if (consumed <= 0) continue;
        neededByIngredient.set(
          rec.ingredientId,
          roundQty((neededByIngredient.get(rec.ingredientId) || 0) + consumed)
        );
      }
    }

    if (neededByIngredient.size === 0) return [];

    const warnings: StockDeductionWarning[] = [];
    const validActorUid = /^[a-zA-Z0-9_-]+$/.test(params.actor.uid)
      ? params.actor.uid
      : undefined;
    const occurredDate = new Date(params.occurredIso);
    let slipOffset = 0;

    for (const [ingredientId, qty] of neededByIngredient.entries()) {
      const ing = state.ingredients.find((i) => i.id === ingredientId);
      if (!ing) continue;

      const stockBefore = roundQty(ing.currentStock);
      const stockAfter = roundQty(stockBefore - qty);
      const txId = `${generateId('invtx')}_${slipOffset}`;
      const slipCode = generateInventorySlipCode(
        'export',
        state.inventoryTransactions.length + slipOffset,
        occurredDate
      ).slice(0, 32);
      slipOffset += 1;

      batch.update(doc(db, 'ingredients', ing.id), {
        currentStock: stockAfter,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'inventoryTransactions', txId), {
        ownerId: params.ownerUid,
        code: slipCode,
        type: 'export',
        source: 'pos_auto',
        ...(params.invoiceId ? { invoiceId: params.invoiceId.slice(0, 128) } : {}),
        ...(params.chargeId ? { chargeId: params.chargeId.slice(0, 128) } : {}),
        ingredientId: ing.id,
        ingredientCode: ing.code.slice(0, 32),
        ingredientName: ing.name.slice(0, 120),
        unit: ing.unit.slice(0, 30),
        quantity: Math.max(0.0001, qty),
        stockBefore,
        stockAfter,
        reason: params.reason.slice(0, 120),
        occurredAt: params.occurredIso.slice(0, 40),
        ...(params.note ? { note: params.note.slice(0, 300) } : {}),
        ...(validActorUid ? { createdByUid: validActorUid } : {}),
        createdByName: (params.actor.name || 'Nhân sự').slice(0, 120),
        ...(params.actor.email ? { createdByEmail: params.actor.email } : {}),
        createdByRole: params.actor.role,
        createdAt: serverTimestamp(),
      });

      if (stockAfter < 0) {
        warnings.push({
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          stockAfter,
          minStock: ing.minStock,
          status: 'negative',
        });
      } else if (stockAfter === 0) {
        warnings.push({
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          stockAfter,
          minStock: ing.minStock,
          status: 'empty',
        });
      } else if (stockAfter <= ing.minStock) {
        warnings.push({
          ingredientId: ing.id,
          ingredientName: ing.name,
          unit: ing.unit,
          stockAfter,
          minStock: ing.minStock,
          status: 'low',
        });
      }
    }

    return warnings;
  };

  const payTableAtDesk = async (
    tableId: string,
    paymentMethod: PaymentMethod
  ): Promise<{ invoice: Invoice; stockWarnings: StockDeductionWarning[] } | null> => {
    if (!uid) return null;
    const table = state.tables.find((t) => t.id === tableId);
    if (!table || table.items.length === 0) return null;

    const nowIso = new Date().toISOString();
    const cleanItems = sanitizeOrderItems(table.items);
    const totalAmount = cleanItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

    const invId = generateId('inv');
    const code = generateInvoiceCode(state.invoices.length);

    const actor = resolveActorInfo(profile, uid);
    const validActorUid = /^[a-zA-Z0-9_-]+$/.test(actor.uid) ? actor.uid : undefined;

    const invoice: Invoice = {
      id: invId,
      code,
      source: 'restaurant',
      customerOrTable: table.name.slice(0, 120),
      paidAt: nowIso,
      paymentMethod,
      roomAmount: 0,
      restaurantAmount: totalAmount,
      totalAmount,
      details: {
        restaurantItems: cleanItems,
      },
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
    };

    const actId = generateId('act');
    const batch = writeBatch(db);
    batch.update(doc(db, 'tables', tableId), {
      status: 'empty',
      items: [],
      ...(table.startedAt ? { startedAt: deleteField() } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'invoices', invId), {
      ownerId: uid,
      code: invoice.code,
      source: invoice.source,
      customerOrTable: invoice.customerOrTable,
      paidAt: invoice.paidAt,
      paymentMethod: invoice.paymentMethod,
      roomAmount: 0,
      restaurantAmount: totalAmount,
      totalAmount,
      details: { restaurantItems: cleanItems },
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'activities', actId), {
      ownerId: uid,
      type: 'table_pay',
      title: `Thanh toán tại bàn · ${table.name}`.slice(0, 160),
      subtitle: `${paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'} · ${invoice.code}`.slice(
        0,
        200
      ),
      amount: totalAmount,
      occurredAt: nowIso,
      createdAt: serverTimestamp(),
    });

    const dishNamesSummary = cleanItems
      .map((i) => `${i.name} x${i.quantity}`)
      .join(', ')
      .slice(0, 260);
    const stockWarnings = applyAutoPosStockDeduction(batch, cleanItems, {
      ownerUid: uid,
      actor,
      occurredIso: nowIso,
      reason: `Xuất tự động theo hóa đơn ${invoice.code} / ${table.name}`,
      note: dishNamesSummary ? `Bán tại bàn: ${dishNamesSummary}` : undefined,
      invoiceId: invId,
    });

    try {
      await batch.commit();
      return { invoice, stockWarnings };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'invoices');
      return null;
    }
  };

  const chargeTableToRoom = async (
    tableId: string,
    roomId: string
  ): Promise<{ stockWarnings: StockDeductionWarning[] } | null> => {
    if (!uid) return null;
    const table = state.tables.find((t) => t.id === tableId);
    const room = state.rooms.find((r) => r.id === roomId);
    if (!table || table.items.length === 0 || !room || room.status !== 'occupied' || !room.stay) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const cleanItems = sanitizeOrderItems(table.items);
    const totalAmount = cleanItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

    const newCharge: RoomRestaurantCharge = {
      id: generateId('chg'),
      tableName: (table.name.trim() || 'Bàn').slice(0, 40),
      items: cleanItems,
      totalAmount,
      chargedAt: nowIso,
    };

    const nextStay = sanitizeStay({
      ...room.stay,
      charges: [...(room.stay.charges || []), newCharge],
    });

    const actor = resolveActorInfo(profile, uid);
    const actId = generateId('act');
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', roomId), {
      stay: nextStay,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tables', tableId), {
      status: 'empty',
      items: [],
      ...(table.startedAt ? { startedAt: deleteField() } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'activities', actId), {
      ownerId: uid,
      type: 'charge_to_room',
      title: `Ghi nợ về Phòng ${room.number} · ${table.name}`.slice(0, 160),
      subtitle: `Khách ${room.stay.guestName} · ${cleanItems.reduce(
        (s, i) => s + i.quantity,
        0
      )} phần món`.slice(0, 200),
      amount: totalAmount,
      occurredAt: nowIso,
      createdAt: serverTimestamp(),
    });

    const dishNamesSummary = cleanItems
      .map((i) => `${i.name} x${i.quantity}`)
      .join(', ')
      .slice(0, 260);
    const stockWarnings = applyAutoPosStockDeduction(batch, cleanItems, {
      ownerUid: uid,
      actor,
      occurredIso: nowIso,
      reason: `Xuất tự động theo hóa đơn Phòng ${room.number} / ${table.name}`,
      note: dishNamesSummary ? `Ghi nợ phòng ${room.number}: ${dishNamesSummary}` : undefined,
      chargeId: newCharge.id,
    });

    try {
      await batch.commit();
      return { stockWarnings };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}`);
      return null;
    }
  };

  // --- INVOICE MANAGEMENT (ADMIN / AUTHORIZED STAFF) ---
  const updateInvoice = async (
    invoiceId: string,
    payload: { customerOrTable: string; paymentMethod: PaymentMethod }
  ) => {
    if (!uid) return;
    const actor = resolveActorInfo(profile, uid);
    try {
      await updateDoc(doc(db, 'invoices', invoiceId), {
        customerOrTable: payload.customerOrTable.trim().slice(0, 120),
        paymentMethod: payload.paymentMethod,
        updatedByName: actor.name,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoiceId}`);
    }
  };

  const deleteInvoice = async (invoiceId: string): Promise<InvoiceDeleteResult> => {
    if (!uid) return { refundedItems: [] };

    const targetInvoice = state.invoices.find((inv) => inv.id === invoiceId);
    const actor = resolveActorInfo(profile, uid);
    const validActorUid = /^[a-zA-Z0-9_-]+$/.test(actor.uid) ? actor.uid : undefined;

    try {
      // Find all auto-deducted inventory slips linked to this invoice (or its room restaurant charges)
      const txDocsMap = new Map<string, Record<string, unknown>>();
      const directSnap = await getDocs(
        query(collection(db, 'inventoryTransactions'), where('invoiceId', '==', invoiceId), limit(200))
      );
      directSnap.docs.forEach((d) => txDocsMap.set(d.id, d.data()));

      const chargeIds =
        targetInvoice?.details?.chargedTables?.map((c) => c.id).filter(Boolean) || [];
      if (chargeIds.length > 0) {
        const chargeSnap = await getDocs(
          query(
            collection(db, 'inventoryTransactions'),
            where('chargeId', 'in', chargeIds.slice(0, 30)),
            limit(200)
          )
        );
        chargeSnap.docs.forEach((d) => txDocsMap.set(d.id, d.data()));
      }

      const alreadyRefundedIngredientIds = new Set<string>();
      const refundByIngredient = new Map<string, number>();

      for (const txData of txDocsMap.values()) {
        if (txData.source !== 'pos_auto') continue;
        const ingId = String(txData.ingredientId || '');
        if (!ingId) continue;
        if (txData.type === 'import' && txData.invoiceId === invoiceId) {
          alreadyRefundedIngredientIds.add(ingId);
        } else if (txData.type === 'export') {
          const qty = roundQty(Number(txData.quantity) || 0);
          if (qty > 0) {
            refundByIngredient.set(ingId, roundQty((refundByIngredient.get(ingId) || 0) + qty));
          }
        }
      }

      const batch = writeBatch(db);
      batch.delete(doc(db, 'invoices', invoiceId));

      const refundedItems: InvoiceDeleteResult['refundedItems'] = [];
      const nowIso = new Date().toISOString();
      const nowDate = new Date(nowIso);
      let slipOffset = 0;

      const ingEntries = Array.from(refundByIngredient.entries()).filter(
        ([ingId]) => !alreadyRefundedIngredientIds.has(ingId)
      );

      if (ingEntries.length > 0) {
        const ingSnaps = await Promise.all(
          ingEntries.map(([ingId]) => getDoc(doc(db, 'ingredients', ingId)))
        );

        ingEntries.forEach(([ingId, refundQty], idx) => {
          const ingSnap = ingSnaps[idx];
          if (!ingSnap.exists()) return;
          const ingData = ingSnap.data();
          const stockBefore = roundQty(Number(ingData.currentStock) || 0);
          const stockAfter = roundQty(stockBefore + refundQty);
          const ingCode = String(ingData.code || 'NL');
          const ingName = String(ingData.name || 'Nguyên liệu');
          const ingUnit = String(ingData.unit || 'đơn vị');

          const txId = generateId('invtx');
          const slipCode = generateInventorySlipCode(
            'import',
            state.inventoryTransactions.length + slipOffset,
            nowDate
          );
          slipOffset += 1;

          batch.update(doc(db, 'ingredients', ingId), {
            currentStock: stockAfter,
            updatedAt: serverTimestamp(),
          });

          batch.set(doc(db, 'inventoryTransactions', txId), {
            ownerId: uid,
            code: slipCode,
            type: 'import',
            source: 'pos_auto',
            invoiceId: invoiceId.slice(0, 128),
            ingredientId: ingId.slice(0, 128),
            ingredientCode: ingCode.slice(0, 32),
            ingredientName: ingName.slice(0, 120),
            unit: ingUnit.slice(0, 30),
            quantity: Math.max(0.0001, refundQty),
            stockBefore,
            stockAfter,
            reason: `Hoàn kho khi xóa hóa đơn ${targetInvoice?.code || invoiceId}`.slice(0, 120),
            occurredAt: nowIso.slice(0, 40),
            note: `Tự động hoàn trả nguyên liệu do xóa hóa đơn ${
              targetInvoice?.code || invoiceId
            }${targetInvoice?.customerOrTable ? ` (${targetInvoice.customerOrTable})` : ''}`.slice(
              0,
              300
            ),
            ...(validActorUid ? { createdByUid: validActorUid } : {}),
            createdByName: actor.name,
            ...(actor.email ? { createdByEmail: actor.email } : {}),
            createdByRole: actor.role,
            createdAt: serverTimestamp(),
          });

          refundedItems.push({
            ingredientName: ingName,
            quantity: refundQty,
            unit: ingUnit,
          });
        });
      }

      await batch.commit();
      return { refundedItems };
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `invoices/${invoiceId}`);
      return { refundedItems: [] };
    }
  };

  // --- CATALOG CRUD: ROOMS ---
  const addRoom = async (payload: Omit<Room, 'id' | 'status'>) => {
    if (!uid) return;
    const roomId = generateId('r');
    try {
      await setDoc(doc(db, 'rooms', roomId), {
        ownerId: uid,
        number: payload.number.trim().slice(0, 20),
        floor: Math.max(1, Math.min(50, Math.round(Number(payload.floor) || 1))),
        type: payload.type,
        pricePerNight: Math.max(1, Number(payload.pricePerNight) || 0),
        status: 'available',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}`);
    }
  };

  const updateRoom = async (
    roomId: string,
    payload: Pick<Room, 'number' | 'floor' | 'type' | 'pricePerNight'>
  ) => {
    if (!uid) return;
    try {
      await updateDoc(doc(db, 'rooms', roomId), {
        number: payload.number.trim().slice(0, 20),
        floor: Math.max(1, Math.min(50, Math.round(Number(payload.floor) || 1))),
        type: payload.type,
        pricePerNight: Math.max(1, Number(payload.pricePerNight) || 0),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
    }
  };

  const deleteRoom = async (roomId: string) => {
    if (!uid) return;
    try {
      await deleteDoc(doc(db, 'rooms', roomId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `rooms/${roomId}`);
    }
  };

  // --- CATALOG CRUD: MENU ---
  const addMenuItem = async (payload: Omit<MenuItem, 'id'>) => {
    if (!uid) return;
    const menuId = generateId('m');
    const cleanRecipe = sanitizeRecipe(payload.recipe);
    try {
      await setDoc(doc(db, 'menu', menuId), {
        ownerId: uid,
        name: payload.name.trim().slice(0, 120),
        category: payload.category,
        price: Math.max(1, Number(payload.price) || 0),
        status: payload.status,
        ...(cleanRecipe.length > 0 ? { recipe: cleanRecipe } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `menu/${menuId}`);
    }
  };

  const updateMenuItem = async (itemId: string, payload: Omit<MenuItem, 'id'>) => {
    if (!uid) return;
    const existing = state.menu.find((m) => m.id === itemId);
    const cleanRecipe = sanitizeRecipe(payload.recipe);
    try {
      await updateDoc(doc(db, 'menu', itemId), {
        name: payload.name.trim().slice(0, 120),
        category: payload.category,
        price: Math.max(1, Number(payload.price) || 0),
        status: payload.status,
        ...(cleanRecipe.length > 0
          ? { recipe: cleanRecipe }
          : existing?.recipe
            ? { recipe: deleteField() }
            : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `menu/${itemId}`);
    }
  };

  const toggleMenuItemStatus = async (itemId: string) => {
    if (!uid) return;
    const item = state.menu.find((m) => m.id === itemId);
    if (!item) return;
    try {
      await updateDoc(doc(db, 'menu', itemId), {
        status: item.status === 'available' ? 'out_of_stock' : 'available',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `menu/${itemId}`);
    }
  };

  const deleteMenuItem = async (itemId: string) => {
    if (!uid) return;
    try {
      await deleteDoc(doc(db, 'menu', itemId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `menu/${itemId}`);
    }
  };

  // --- INVENTORY & SUPPLIERS ACTIONS ---
  const addIngredient = async (payload: {
    code: string;
    name: string;
    category: IngredientCategory;
    unit: string;
    purchaseUnit?: string;
    conversionRate?: number;
    currentStock: number;
    minStock: number;
    lastImportPrice: number;
    defaultSupplierId?: string;
  }): Promise<Ingredient | null> => {
    if (!uid) return null;
    const ingredientId = generateId('ing');
    const code = (payload.code.trim() || generateIngredientCode(state.ingredients.length)).slice(
      0,
      32
    );
    const name = payload.name.trim().slice(0, 120);
    const unit = payload.unit.trim().slice(0, 30);
    if (!name || !unit) return null;

    const cleanPurchaseUnit = payload.purchaseUnit?.trim().slice(0, 30) || '';
    const cleanConversionRate =
      typeof payload.conversionRate === 'number' && Number.isFinite(payload.conversionRate)
        ? roundQty(payload.conversionRate)
        : 0;
    const hasDual = Boolean(
      cleanPurchaseUnit &&
        cleanPurchaseUnit.toLowerCase() !== unit.toLowerCase() &&
        cleanConversionRate > 1 &&
        cleanConversionRate <= 100000
    );

    const currentStock = Math.max(-1000000, Math.min(10000000, roundQty(Number(payload.currentStock) || 0)));
    const minStock = Math.max(0, roundQty(Number(payload.minStock) || 0));
    const lastImportPrice = Math.max(0, Math.round(Number(payload.lastImportPrice) || 0));
    const defaultSupplierId = payload.defaultSupplierId?.trim().slice(0, 128) || '';

    const newIngredient: Ingredient = {
      id: ingredientId,
      code,
      name,
      category: payload.category,
      unit,
      ...(hasDual ? { purchaseUnit: cleanPurchaseUnit, conversionRate: cleanConversionRate } : {}),
      currentStock,
      minStock,
      lastImportPrice,
      ...(defaultSupplierId ? { defaultSupplierId } : {}),
    };

    try {
      await setDoc(doc(db, 'ingredients', ingredientId), {
        ownerId: uid,
        code,
        name,
        category: payload.category,
        unit,
        ...(hasDual ? { purchaseUnit: cleanPurchaseUnit, conversionRate: cleanConversionRate } : {}),
        currentStock,
        minStock,
        lastImportPrice,
        ...(defaultSupplierId ? { defaultSupplierId } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return newIngredient;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `ingredients/${ingredientId}`);
      return null;
    }
  };

  const updateIngredient = async (
    ingredientId: string,
    payload: {
      code: string;
      name: string;
      category: IngredientCategory;
      unit: string;
      purchaseUnit?: string;
      conversionRate?: number;
      currentStock?: number;
      minStock: number;
      lastImportPrice: number;
      defaultSupplierId?: string;
    }
  ) => {
    if (!uid) return;
    const target = state.ingredients.find((i) => i.id === ingredientId);
    if (!target) return;
    const cleanUnit = payload.unit.trim().slice(0, 30);
    if (!cleanUnit) return;
    const trimmedSupplier = payload.defaultSupplierId?.trim() || '';
    const cleanPurchaseUnit = payload.purchaseUnit?.trim().slice(0, 30) || '';
    const cleanConversionRate =
      typeof payload.conversionRate === 'number' && Number.isFinite(payload.conversionRate)
        ? roundQty(payload.conversionRate)
        : 0;
    const hasDual = Boolean(
      cleanPurchaseUnit &&
        cleanPurchaseUnit.toLowerCase() !== cleanUnit.toLowerCase() &&
        cleanConversionRate > 1 &&
        cleanConversionRate <= 100000
    );
    const hasStockUpdate =
      typeof payload.currentStock === 'number' && Number.isFinite(payload.currentStock);
    const cleanCurrentStock = hasStockUpdate
      ? Math.max(-1000000, Math.min(10000000, roundQty(payload.currentStock!)))
      : target.currentStock;

    try {
      await updateDoc(doc(db, 'ingredients', ingredientId), {
        code: payload.code.trim().slice(0, 32),
        name: payload.name.trim().slice(0, 120),
        category: payload.category,
        unit: cleanUnit,
        ...(hasDual
          ? { purchaseUnit: cleanPurchaseUnit, conversionRate: cleanConversionRate }
          : {
              ...(target.purchaseUnit !== undefined ? { purchaseUnit: deleteField() } : {}),
              ...(target.conversionRate !== undefined ? { conversionRate: deleteField() } : {}),
            }),
        ...(hasStockUpdate ? { currentStock: cleanCurrentStock } : {}),
        minStock: Math.max(0, roundQty(Number(payload.minStock) || 0)),
        lastImportPrice: Math.max(0, Number(payload.lastImportPrice) || 0),
        ...(trimmedSupplier
          ? { defaultSupplierId: trimmedSupplier.slice(0, 128) }
          : target.defaultSupplierId
            ? { defaultSupplierId: deleteField() }
            : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `ingredients/${ingredientId}`);
    }
  };

  const deleteIngredient = async (ingredientId: string) => {
    if (!uid) return;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'ingredients', ingredientId));

    for (const sup of state.suppliers) {
      if (sup.commonIngredientIds.includes(ingredientId)) {
        batch.update(doc(db, 'suppliers', sup.id), {
          commonIngredientIds: sup.commonIngredientIds.filter((id) => id !== ingredientId),
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `ingredients/${ingredientId}`);
    }
  };

  const addSupplier = async (payload: Omit<Supplier, 'id'>) => {
    if (!uid) return;
    const supplierId = generateId('sup');
    try {
      await setDoc(doc(db, 'suppliers', supplierId), {
        ownerId: uid,
        name: payload.name.trim().slice(0, 120),
        ...(payload.phone?.trim() ? { phone: payload.phone.trim().slice(0, 30) } : {}),
        ...(payload.note?.trim() ? { note: payload.note.trim().slice(0, 300) } : {}),
        commonIngredientIds: (payload.commonIngredientIds || []).slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `suppliers/${supplierId}`);
    }
  };

  const updateSupplier = async (supplierId: string, payload: Omit<Supplier, 'id'>) => {
    if (!uid) return;
    const target = state.suppliers.find((s) => s.id === supplierId);
    if (!target) return;
    const cleanPhone = payload.phone?.trim() || '';
    const cleanNote = payload.note?.trim() || '';
    try {
      await updateDoc(doc(db, 'suppliers', supplierId), {
        name: payload.name.trim().slice(0, 120),
        ...(cleanPhone
          ? { phone: cleanPhone.slice(0, 30) }
          : target.phone
            ? { phone: deleteField() }
            : {}),
        ...(cleanNote
          ? { note: cleanNote.slice(0, 300) }
          : target.note
            ? { note: deleteField() }
            : {}),
        commonIngredientIds: (payload.commonIngredientIds || []).slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `suppliers/${supplierId}`);
    }
  };

  const deleteSupplier = async (supplierId: string) => {
    if (!uid) return;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'suppliers', supplierId));

    for (const ing of state.ingredients) {
      if (ing.defaultSupplierId === supplierId) {
        batch.update(doc(db, 'ingredients', ing.id), {
          defaultSupplierId: deleteField(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `suppliers/${supplierId}`);
    }
  };

  const createInventoryImport = async (
    payload: CreateImportSlipPayload
  ): Promise<InventoryTransaction | null> => {
    if (!uid || !Array.isArray(payload.items) || payload.items.length === 0) return null;

    // Merge duplicate ingredient rows safely so each Firestore ingredient doc is updated once
    const mergedMap = new Map<
      string,
      { ingredient: Ingredient; totalQty: number; totalSubtotal: number; lastUnitPrice: number }
    >();

    for (const rawItem of payload.items.slice(0, 50)) {
      const existing = state.ingredients.find((i) => i.id === rawItem.ingredientId);
      if (!existing) continue;
      const qty = roundQty(Number(rawItem.quantity) || 0);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const unitPrice = Math.max(0, Math.round(Number(rawItem.unitPrice) || 0));
      const subtotal =
        typeof rawItem.subtotal === 'number' &&
        Number.isFinite(rawItem.subtotal) &&
        rawItem.subtotal >= 0
          ? Math.min(10_000_000_000, Math.round(rawItem.subtotal))
          : Math.round(qty * unitPrice);

      const prev = mergedMap.get(existing.id);
      if (prev) {
        mergedMap.set(existing.id, {
          ingredient: existing,
          totalQty: roundQty(prev.totalQty + qty),
          totalSubtotal: prev.totalSubtotal + subtotal,
          lastUnitPrice: unitPrice,
        });
      } else {
        mergedMap.set(existing.id, {
          ingredient: existing,
          totalQty: qty,
          totalSubtotal: subtotal,
          lastUnitPrice: unitPrice,
        });
      }
    }

    if (mergedMap.size === 0) return null;

    const supplier = payload.supplierId
      ? state.suppliers.find((s) => s.id === payload.supplierId)
      : undefined;

    const actor = resolveActorInfo(profile, uid);
    const validActorUid = /^[a-zA-Z0-9_-]+$/.test(actor.uid) ? actor.uid : undefined;
    const occurredIso = (payload.occurredAt || new Date().toISOString()).slice(0, 40);
    const txId = generateId('invtx');
    const slipCode = generateInventorySlipCode(
      'import',
      state.inventoryTransactions.length,
      new Date(occurredIso)
    ).slice(0, 32);

    const batch = writeBatch(db);
    const builtItems: InventoryTransactionItem[] = [];

    for (const entry of mergedMap.values()) {
      const { ingredient: ing, totalQty, totalSubtotal, lastUnitPrice } = entry;
      const stockBefore = ing.currentStock;
      const stockAfter = roundQty(stockBefore + totalQty);
      const effectiveUnitPrice =
        totalQty > 0 ? Math.max(0, Math.round(totalSubtotal / totalQty)) : lastUnitPrice;

      builtItems.push({
        ingredientId: ing.id,
        ingredientCode: ing.code.slice(0, 32),
        ingredientName: ing.name.slice(0, 120),
        unit: ing.unit.slice(0, 30),
        quantity: totalQty,
        unitPrice: effectiveUnitPrice,
        subtotal: totalSubtotal,
        stockBefore,
        stockAfter,
      });

      batch.update(doc(db, 'ingredients', ing.id), {
        currentStock: stockAfter,
        lastImportPrice: effectiveUnitPrice,
        ...(!ing.defaultSupplierId && supplier ? { defaultSupplierId: supplier.id } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    const isSingle = builtItems.length === 1;
    const first = builtItems[0];
    const totalAmount = builtItems.reduce((sum, item) => sum + (item.subtotal || 0), 0);
    const totalQuantity = roundQty(builtItems.reduce((sum, item) => sum + item.quantity, 0));
    const summaryCode = (isSingle ? first.ingredientCode : `${builtItems.length} mặt hàng`).slice(
      0,
      32
    );
    const summaryName = (
      isSingle ? first.ingredientName : `${first.ingredientName} (+${builtItems.length - 1} khác)`
    ).slice(0, 120);
    const summaryUnit = (isSingle ? first.unit : 'mặt hàng').slice(0, 30);
    const cleanNote = payload.note?.trim().slice(0, 300) || '';

    const txObj: InventoryTransaction = {
      id: txId,
      code: slipCode,
      type: 'import',
      source: 'manual',
      ingredientId: first.ingredientId,
      ingredientCode: summaryCode,
      ingredientName: summaryName,
      unit: summaryUnit,
      quantity: isSingle ? first.quantity : totalQuantity,
      ...(isSingle && typeof first.unitPrice === 'number' ? { unitPrice: first.unitPrice } : {}),
      totalAmount,
      stockBefore: first.stockBefore,
      stockAfter: first.stockAfter,
      items: builtItems,
      ...(supplier
        ? { supplierId: supplier.id, supplierName: supplier.name.slice(0, 120) }
        : {}),
      occurredAt: occurredIso,
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
    };

    batch.set(doc(db, 'inventoryTransactions', txId), {
      ownerId: uid,
      code: txObj.code,
      type: 'import',
      source: 'manual',
      ingredientId: txObj.ingredientId,
      ingredientCode: txObj.ingredientCode,
      ingredientName: txObj.ingredientName,
      unit: txObj.unit,
      quantity: txObj.quantity,
      ...(typeof txObj.unitPrice === 'number' ? { unitPrice: txObj.unitPrice } : {}),
      totalAmount,
      stockBefore: txObj.stockBefore,
      stockAfter: txObj.stockAfter,
      items: builtItems,
      ...(supplier
        ? { supplierId: supplier.id, supplierName: supplier.name.slice(0, 120) }
        : {}),
      occurredAt: txObj.occurredAt,
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return txObj;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventoryTransactions');
      return null;
    }
  };

  const createInventoryExport = async (
    payload: CreateExportSlipPayload
  ): Promise<InventoryTransaction | null> => {
    if (!uid || !Array.isArray(payload.items) || payload.items.length === 0) return null;

    const mergedMap = new Map<string, { ingredient: Ingredient; totalQty: number }>();
    for (const rawItem of payload.items.slice(0, 50)) {
      const existing = state.ingredients.find((i) => i.id === rawItem.ingredientId);
      if (!existing) continue;
      const qty = roundQty(Number(rawItem.quantity) || 0);
      if (!Number.isFinite(qty) || qty <= 0) continue;

      const prev = mergedMap.get(existing.id);
      if (prev) {
        mergedMap.set(existing.id, {
          ingredient: existing,
          totalQty: roundQty(prev.totalQty + qty),
        });
      } else {
        mergedMap.set(existing.id, {
          ingredient: existing,
          totalQty: qty,
        });
      }
    }

    if (mergedMap.size === 0) return null;

    const occurredIso = (payload.occurredAt || new Date().toISOString()).slice(0, 40);
    const txId = generateId('invtx');
    const slipCode = generateInventorySlipCode(
      'export',
      state.inventoryTransactions.length,
      new Date(occurredIso)
    ).slice(0, 32);

    const actor = resolveActorInfo(profile, uid);
    const validActorUid = /^[a-zA-Z0-9_-]+$/.test(actor.uid) ? actor.uid : undefined;
    const cleanReason = payload.reason.trim().slice(0, 120) || 'Xuất bếp / Pha chế';
    const cleanNote = payload.note?.trim().slice(0, 300) || '';

    const batch = writeBatch(db);
    const builtItems: InventoryTransactionItem[] = [];

    for (const entry of mergedMap.values()) {
      const { ingredient: ing, totalQty } = entry;
      const stockBefore = ing.currentStock;
      const stockAfter = roundQty(stockBefore - totalQty);

      builtItems.push({
        ingredientId: ing.id,
        ingredientCode: ing.code.slice(0, 32),
        ingredientName: ing.name.slice(0, 120),
        unit: ing.unit.slice(0, 30),
        quantity: totalQty,
        stockBefore,
        stockAfter,
      });

      batch.update(doc(db, 'ingredients', ing.id), {
        currentStock: stockAfter,
        updatedAt: serverTimestamp(),
      });
    }

    const isSingle = builtItems.length === 1;
    const first = builtItems[0];
    const totalQuantity = roundQty(builtItems.reduce((sum, item) => sum + item.quantity, 0));
    const summaryCode = (isSingle ? first.ingredientCode : `${builtItems.length} mặt hàng`).slice(
      0,
      32
    );
    const summaryName = (
      isSingle ? first.ingredientName : `${first.ingredientName} (+${builtItems.length - 1} khác)`
    ).slice(0, 120);
    const summaryUnit = (isSingle ? first.unit : 'mặt hàng').slice(0, 30);

    const txObj: InventoryTransaction = {
      id: txId,
      code: slipCode,
      type: 'export',
      source: 'manual',
      ingredientId: first.ingredientId,
      ingredientCode: summaryCode,
      ingredientName: summaryName,
      unit: summaryUnit,
      quantity: isSingle ? first.quantity : totalQuantity,
      stockBefore: first.stockBefore,
      stockAfter: first.stockAfter,
      items: builtItems,
      reason: cleanReason,
      occurredAt: occurredIso,
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
    };

    batch.set(doc(db, 'inventoryTransactions', txId), {
      ownerId: uid,
      code: txObj.code,
      type: 'export',
      source: 'manual',
      ingredientId: txObj.ingredientId,
      ingredientCode: txObj.ingredientCode,
      ingredientName: txObj.ingredientName,
      unit: txObj.unit,
      quantity: txObj.quantity,
      stockBefore: txObj.stockBefore,
      stockAfter: txObj.stockAfter,
      items: builtItems,
      reason: cleanReason,
      occurredAt: txObj.occurredAt,
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(validActorUid ? { createdByUid: validActorUid } : {}),
      createdByName: actor.name,
      ...(actor.email ? { createdByEmail: actor.email } : {}),
      createdByRole: actor.role,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return txObj;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventoryTransactions');
      return null;
    }
  };

  return {
    state,
    loading,
    resetSeedData,
    clearTransactionData,
    updateHotelRules,
    updateOccupiedRoomStay,
    checkInRoom,
    reserveRoom,
    cancelReservation,
    checkOutRoom,
    completeCleaning,
    addItemToTable,
    updateTableItemQuantity,
    removeTableItem,
    payTableAtDesk,
    chargeTableToRoom,
    updateInvoice,
    deleteInvoice,
    addRoom,
    updateRoom,
    deleteRoom,
    addMenuItem,
    updateMenuItem,
    toggleMenuItemStatus,
    deleteMenuItem,
    addIngredient,
    updateIngredient,
    deleteIngredient,
    addSupplier,
    updateSupplier,
    deleteSupplier,
    createInventoryImport,
    createInventoryExport,
    seedInventoryFromMenu,
  };
}
