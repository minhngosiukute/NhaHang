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
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { createCleanCatalogData, createSeedData } from '../data/seedData';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActivityLog,
  DiningTable,
  HospitalityState,
  Invoice,
  MenuItem,
  OrderItem,
  PaymentMethod,
  Room,
  RoomReservation,
  RoomRestaurantCharge,
  RoomStay,
  UserProfile,
} from '../types';
import { generateId, generateInvoiceCode } from '../utils/format';
import { hasUserPermission } from '../utils/permissions';

const EMPTY_STATE: HospitalityState = {
  rooms: [],
  tables: [],
  menu: [],
  invoices: [],
  activities: [],
};

function sanitizeOrderItems(items: OrderItem[]): OrderItem[] {
  return items.slice(0, 50).map((item) => ({
    menuItemId: String(item.menuItemId).slice(0, 128),
    name: String(item.name).trim().slice(0, 120),
    price: Math.max(0, Number(item.price) || 0),
    quantity: Math.max(1, Math.min(500, Math.round(Number(item.quantity) || 1))),
  }));
}

function sanitizeCharges(charges: RoomRestaurantCharge[]): RoomRestaurantCharge[] {
  return charges.slice(0, 30).map((charge) => ({
    id: String(charge.id).slice(0, 128),
    tableName: String(charge.tableName).trim().slice(0, 40),
    items: sanitizeOrderItems(charge.items),
    totalAmount: Math.max(0, Number(charge.totalAmount) || 0),
    chargedAt: String(charge.chargedAt).slice(0, 40),
  }));
}

function sanitizeStay(stay: RoomStay): RoomStay {
  return {
    guestName: stay.guestName.trim().slice(0, 120),
    phone: stay.phone.trim().slice(0, 30),
    cccd: stay.cccd.trim().slice(0, 30),
    guestCount: Math.max(1, Math.min(20, Math.round(Number(stay.guestCount) || 1))),
    nights: Math.max(1, Math.min(365, Math.round(Number(stay.nights) || 1))),
    checkInAt: String(stay.checkInAt).slice(0, 40),
    charges: sanitizeCharges(stay.charges || []),
  };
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
    ops.push((batch) =>
      batch.set(doc(db, 'menu', item.id), {
        ownerId: uid,
        name: item.name.slice(0, 120),
        category: item.category,
        price: Math.max(1, Number(item.price)),
        status: item.status,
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
    if (inv.details.restaurantItems) {
      details.restaurantItems = sanitizeOrderItems(inv.details.restaurantItems);
    }
    if (inv.details.chargedTables) {
      details.chargedTables = sanitizeCharges(inv.details.chargedTables);
    }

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

  return ops;
}

async function runClearTransactionDataOps(): Promise<void> {
  const ops: ((batch: WriteBatch) => void)[] = [];

  const [invoicesSnap, activitiesSnap, roomsSnap, tablesSnap] = await Promise.all([
    getDocs(query(collection(db, 'invoices'), limit(500))),
    getDocs(query(collection(db, 'activities'), limit(500))),
    getDocs(query(collection(db, 'rooms'), limit(200))),
    getDocs(query(collection(db, 'tables'), limit(200))),
  ]);

  invoicesSnap.docs.forEach((d) => {
    ops.push((batch) => batch.delete(d.ref));
  });

  activitiesSnap.docs.forEach((d) => {
    ops.push((batch) => batch.delete(d.ref));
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

      // Auto-seed is disabled. Perform one-time baseline cleanup/initialization so the workspace starts clean (all 12 rooms & 12 tables available, 0 transactions).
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
      };

      const checkAllReady = () => {
        if (
          readyFlags.rooms &&
          readyFlags.tables &&
          readyFlags.menu &&
          readyFlags.invoices &&
          readyFlags.activities
        ) {
          setLoading(false);
        }
      };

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
                  return {
                    id: d.id,
                    name: String(data.name),
                    category: data.category,
                    price: Number(data.price),
                    status: data.status,
                  } as MenuItem;
                })
                .sort((a, b) => {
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
            query(collection(db, 'invoices'), limit(200)),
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
                    paidAt: String(data.paidAt),
                    paymentMethod: data.paymentMethod,
                    roomAmount: Number(data.roomAmount),
                    restaurantAmount: Number(data.restaurantAmount),
                    totalAmount: Number(data.totalAmount),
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
                .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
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
            query(collection(db, 'activities'), limit(30)),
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
                    createdAt: String(data.occurredAt || new Date().toISOString()),
                  } as ActivityLog;
                })
                .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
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
  ]);

  // --- RESET SEED DATA (EXPLICIT ADMIN TEST ACTION ONLY) ---
  const resetSeedData = async () => {
    if (!uid) return;
    const collectionsToClear = ['rooms', 'tables', 'menu', 'invoices', 'activities'] as const;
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

  const checkOutRoom = async (
    roomId: string,
    paymentMethod: PaymentMethod
  ): Promise<Invoice | null> => {
    if (!uid) return null;
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room || room.status !== 'occupied' || !room.stay) return null;

    const nowIso = new Date().toISOString();
    const stay = room.stay;
    const roomAmount = stay.nights * room.pricePerNight;
    const restaurantAmount = stay.charges.reduce((sum, c) => sum + c.totalAmount, 0);
    const totalAmount = roomAmount + restaurantAmount;
    const source = restaurantAmount > 0 ? 'combo' : 'room';

    const invId = generateId('inv');
    const code = generateInvoiceCode(state.invoices.length);

    const detailsObj: Invoice['details'] = {
      nights: Math.max(1, Math.round(stay.nights)),
      pricePerNight: Math.max(0, Number(room.pricePerNight)),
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

  const payTableAtDesk = async (
    tableId: string,
    paymentMethod: PaymentMethod
  ): Promise<Invoice | null> => {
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

    try {
      await batch.commit();
      return invoice;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'invoices');
    }
  };

  const chargeTableToRoom = async (tableId: string, roomId: string) => {
    if (!uid) return;
    const table = state.tables.find((t) => t.id === tableId);
    const room = state.rooms.find((r) => r.id === roomId);
    if (!table || table.items.length === 0 || !room || room.status !== 'occupied' || !room.stay) {
      return;
    }

    const nowIso = new Date().toISOString();
    const cleanItems = sanitizeOrderItems(table.items);
    const totalAmount = cleanItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

    const newCharge: RoomRestaurantCharge = {
      id: generateId('chg'),
      tableName: table.name.slice(0, 40),
      items: cleanItems,
      totalAmount,
      chargedAt: nowIso,
    };

    const nextStay = sanitizeStay({
      ...room.stay,
      charges: [...room.stay.charges, newCharge],
    });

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

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}`);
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

  const deleteInvoice = async (invoiceId: string) => {
    if (!uid) return;
    try {
      await deleteDoc(doc(db, 'invoices', invoiceId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `invoices/${invoiceId}`);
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
    try {
      await setDoc(doc(db, 'menu', menuId), {
        ownerId: uid,
        name: payload.name.trim().slice(0, 120),
        category: payload.category,
        price: Math.max(1, Number(payload.price) || 0),
        status: payload.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `menu/${menuId}`);
    }
  };

  const updateMenuItem = async (itemId: string, payload: Omit<MenuItem, 'id'>) => {
    if (!uid) return;
    try {
      await updateDoc(doc(db, 'menu', itemId), {
        name: payload.name.trim().slice(0, 120),
        category: payload.category,
        price: Math.max(1, Number(payload.price) || 0),
        status: payload.status,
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

  return {
    state,
    loading,
    resetSeedData,
    clearTransactionData,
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
  };
}
