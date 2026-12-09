import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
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
  where,
  writeBatch,
} from 'firebase/firestore';
import { createSeedData } from '../data/seedData';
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
} from '../types';
import { generateId, generateInvoiceCode } from '../utils/format';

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

function buildSeedBatchOps(
  uid: string,
  userEmail: string | null,
  workspaceAlreadyExists: boolean
) {
  const seed = createSeedData();
  const batch = writeBatch(db);

  const workspaceRef = doc(db, 'workspaces', uid);
  if (workspaceAlreadyExists) {
    batch.update(workspaceRef, {
      seeded: true,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(workspaceRef, {
      ownerId: uid,
      ...(userEmail ? { ownerEmail: userEmail.slice(0, 200) } : {}),
      seeded: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const room of seed.rooms) {
    const roomDocId = `${uid}_${room.id}`;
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
    batch.set(doc(db, 'rooms', roomDocId), payload);
  }

  for (const table of seed.tables) {
    const tableDocId = `${uid}_${table.id}`;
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
    batch.set(doc(db, 'tables', tableDocId), payload);
  }

  for (const item of seed.menu) {
    const menuDocId = `${uid}_${item.id}`;
    batch.set(doc(db, 'menu', menuDocId), {
      ownerId: uid,
      name: item.name.slice(0, 120),
      category: item.category,
      price: Math.max(1, Number(item.price)),
      status: item.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const inv of seed.invoices) {
    const invDocId = `${uid}_${inv.id}`;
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

    const payload: Record<string, unknown> = {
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
    };
    batch.set(doc(db, 'invoices', invDocId), payload);
  }

  for (const act of seed.activities) {
    const actDocId = `${uid}_${act.id}`;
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
    batch.set(doc(db, 'activities', actDocId), payload);
  }

  return batch;
}

export function useHospitalityStore(user: User | null, authReady: boolean) {
  const [state, setState] = useState<HospitalityState>(EMPTY_STATE);
  const [loading, setLoading] = useState<boolean>(true);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const uid = user?.uid || null;

  useEffect(() => {
    if (!authReady) {
      setLoading(true);
      return;
    }

    if (!uid || !user) {
      setState(EMPTY_STATE);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const unsubs: (() => void)[] = [];

    const captureSnapshotError = (err: unknown, path: string) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (!cancelled) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    };

    const bootstrapAndListen = async () => {
      setLoading(true);
      try {
        const wsRef = doc(db, 'workspaces', uid);
        const wsSnap = await getDoc(wsRef);
        if (!wsSnap.exists()) {
          const seedBatch = buildSeedBatchOps(uid, user.email, false);
          await seedBatch.commit();
        }
      } catch (err) {
        captureSnapshotError(err, 'workspaces');
        return;
      }

      if (cancelled) return;

      const readyFlags = {
        rooms: false,
        tables: false,
        menu: false,
        invoices: false,
        activities: false,
      };

      const markLoadedIfAllReady = () => {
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

      unsubs.push(
        onSnapshot(
          query(collection(db, 'rooms'), where('ownerId', '==', uid), limit(100)),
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
            markLoadedIfAllReady();
          },
          (err) => captureSnapshotError(err, 'rooms')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'tables'), where('ownerId', '==', uid), limit(50)),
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
            markLoadedIfAllReady();
          },
          (err) => captureSnapshotError(err, 'tables')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'menu'), where('ownerId', '==', uid), limit(150)),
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
            markLoadedIfAllReady();
          },
          (err) => captureSnapshotError(err, 'menu')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'invoices'), where('ownerId', '==', uid), limit(200)),
          (snap) => {
            const invoices: Invoice[] = snap.docs
              .map((d) => {
                const data = d.data();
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
                } as Invoice;
              })
              .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
            setState((prev) => ({ ...prev, invoices }));
            readyFlags.invoices = true;
            markLoadedIfAllReady();
          },
          (err) => captureSnapshotError(err, 'invoices')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'activities'), where('ownerId', '==', uid), limit(30)),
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
            markLoadedIfAllReady();
          },
          (err) => captureSnapshotError(err, 'activities')
        )
      );
    };

    void bootstrapAndListen();

    return () => {
      cancelled = true;
      unsubs.forEach((unsub) => unsub());
    };
  }, [authReady, uid, user]);

  // --- RESET SEED DATA ---
  const resetSeedData = async () => {
    if (!uid || !user) return;
    const collectionsToClear = ['rooms', 'tables', 'menu', 'invoices', 'activities'] as const;
    try {
      const deleteBatch = writeBatch(db);
      for (const colName of collectionsToClear) {
        const snap = await getDocs(
          query(collection(db, colName), where('ownerId', '==', uid), limit(250))
        );
        snap.docs.forEach((d) => deleteBatch.delete(d.ref));
      }
      await deleteBatch.commit();

      const wsSnap = await getDoc(doc(db, 'workspaces', uid));
      const seedBatch = buildSeedBatchOps(uid, user.email, wsSnap.exists());
      await seedBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'workspaces');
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

    const actId = `${uid}_${generateId('act')}`;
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

    const invId = `${uid}_${generateId('inv')}`;
    const code = generateInvoiceCode(state.invoices.length);

    const detailsObj: Invoice['details'] = {
      nights: Math.max(1, Math.round(stay.nights)),
      pricePerNight: Math.max(0, Number(room.pricePerNight)),
      ...(stay.charges.length > 0 ? { chargedTables: sanitizeCharges(stay.charges) } : {}),
    };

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
    };

    const actId = `${uid}_${generateId('act')}`;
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
    const actId = `${uid}_${generateId('act')}`;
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

    const invId = `${uid}_${generateId('inv')}`;
    const code = generateInvoiceCode(state.invoices.length);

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
    };

    const actId = `${uid}_${generateId('act')}`;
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

    const actId = `${uid}_${generateId('act')}`;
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

  // --- CATALOG CRUD: ROOMS ---
  const addRoom = async (payload: Omit<Room, 'id' | 'status'>) => {
    if (!uid) return;
    const roomId = `${uid}_${generateId('r')}`;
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
    const menuId = `${uid}_${generateId('m')}`;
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
    addRoom,
    updateRoom,
    deleteRoom,
    addMenuItem,
    updateMenuItem,
    toggleMenuItemStatus,
    deleteMenuItem,
  };
}
