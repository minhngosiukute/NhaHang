import { useEffect, useState } from 'react';
import {
  ActivityLog,
  HospitalityState,
  Invoice,
  MenuItem,
  OrderItem,
  PaymentMethod,
  Room,
  RoomReservation,
  RoomStay,
} from '../types';
import { createSeedData } from '../data/seedData';
import { generateId, generateInvoiceCode } from '../utils/format';

const STORAGE_KEY = 'an_nhien_hms_state_v1';

function loadInitialState(): HospitalityState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HospitalityState;
      if (
        parsed &&
        Array.isArray(parsed.rooms) &&
        Array.isArray(parsed.tables) &&
        Array.isArray(parsed.menu) &&
        Array.isArray(parsed.invoices)
      ) {
        return {
          ...parsed,
          activities: Array.isArray(parsed.activities) ? parsed.activities : [],
        };
      }
    }
  } catch {
    // Fallback to seed data if localStorage is corrupted
  }
  return createSeedData();
}

export function useHospitalityStore() {
  const [state, setState] = useState<HospitalityState>(loadInitialState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  const resetSeedData = () => {
    const fresh = createSeedData();
    setState(fresh);
  };

  // --- ROOM ACTIONS ---
  const checkInRoom = (
    roomId: string,
    payload: {
      guestName: string;
      phone: string;
      cccd: string;
      guestCount: number;
      nights: number;
    }
  ) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const target = prev.rooms.find((r) => r.id === roomId);
      if (!target) return prev;

      const stay: RoomStay = {
        guestName: payload.guestName.trim(),
        phone: payload.phone.trim(),
        cccd: payload.cccd.trim(),
        guestCount: Math.max(1, payload.guestCount),
        nights: Math.max(1, payload.nights),
        checkInAt: nowIso,
        charges: [],
      };

      const rooms = prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              status: 'occupied' as const,
              stay,
              reservation: undefined,
            }
          : r
      );

      const newActivity: ActivityLog = {
        id: generateId('act'),
        type: 'checkin',
        title: `Check-in Phòng ${target.number} · ${stay.guestName}`,
        subtitle: `Phòng ${target.type} · Dự kiến ${stay.nights} đêm (${stay.guestCount} khách)`,
        createdAt: nowIso,
      };

      return {
        ...prev,
        rooms,
        activities: [newActivity, ...prev.activities].slice(0, 30),
      };
    });
  };

  const reserveRoom = (roomId: string, reservation: RoomReservation) => {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              status: 'reserved' as const,
              reservation,
            }
          : r
      ),
    }));
  };

  const cancelReservation = (roomId: string) => {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              status: 'available' as const,
              reservation: undefined,
            }
          : r
      ),
    }));
  };

  const checkOutRoom = (roomId: string, paymentMethod: PaymentMethod): Invoice | null => {
    const room = state.rooms.find((r) => r.id === roomId);
    if (!room || room.status !== 'occupied' || !room.stay) return null;

    const nowIso = new Date().toISOString();
    const stay = room.stay;
    const roomAmount = stay.nights * room.pricePerNight;
    const restaurantAmount = stay.charges.reduce((sum, c) => sum + c.totalAmount, 0);
    const totalAmount = roomAmount + restaurantAmount;
    const source = restaurantAmount > 0 ? 'combo' : 'room';

    const invoice: Invoice = {
      id: generateId('inv'),
      code: generateInvoiceCode(state.invoices.length),
      source,
      customerOrTable: stay.guestName,
      roomNumber: room.number,
      paidAt: nowIso,
      paymentMethod,
      roomAmount,
      restaurantAmount,
      totalAmount,
      details: {
        nights: stay.nights,
        pricePerNight: room.pricePerNight,
        chargedTables: stay.charges,
      },
    };

    const newActivity: ActivityLog = {
      id: generateId('act'),
      type: 'checkout',
      title: `Check-out Phòng ${room.number} · ${stay.guestName}`,
      subtitle: `${paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'} · ${invoice.code}`,
      amount: totalAmount,
      createdAt: nowIso,
    };

    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              status: 'cleaning' as const,
              stay: undefined,
            }
          : r
      ),
      invoices: [invoice, ...prev.invoices],
      activities: [newActivity, ...prev.activities].slice(0, 30),
    }));

    return invoice;
  };

  const completeCleaning = (roomId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const room = prev.rooms.find((r) => r.id === roomId);
      if (!room) return prev;
      const newActivity: ActivityLog = {
        id: generateId('act'),
        type: 'cleaning_done',
        title: `Hoàn tất dọn Phòng ${room.number}`,
        subtitle: `Phòng ${room.type} đã sẵn sàng đón khách`,
        createdAt: nowIso,
      };
      return {
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId ? { ...r, status: 'available' as const } : r
        ),
        activities: [newActivity, ...prev.activities].slice(0, 30),
      };
    });
  };

  // --- TABLE & POS ACTIONS ---
  const addItemToTable = (tableId: string, menuItem: MenuItem) => {
    if (menuItem.status !== 'available') return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => {
        if (t.id !== tableId) return t;
        const existingIdx = t.items.findIndex((i) => i.menuItemId === menuItem.id);
        let nextItems: OrderItem[];
        if (existingIdx >= 0) {
          nextItems = t.items.map((item, idx) =>
            idx === existingIdx ? { ...item, quantity: item.quantity + 1 } : item
          );
        } else {
          nextItems = [
            ...t.items,
            {
              menuItemId: menuItem.id,
              name: menuItem.name,
              price: menuItem.price,
              quantity: 1,
            },
          ];
        }
        return {
          ...t,
          status: 'serving' as const,
          startedAt: t.startedAt || nowIso,
          items: nextItems,
        };
      }),
    }));
  };

  const updateTableItemQuantity = (tableId: string, menuItemId: string, delta: number) => {
    setState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => {
        if (t.id !== tableId) return t;
        const nextItems = t.items
          .map((item) =>
            item.menuItemId === menuItemId
              ? { ...item, quantity: item.quantity + delta }
              : item
          )
          .filter((item) => item.quantity > 0);
        return {
          ...t,
          status: nextItems.length > 0 ? ('serving' as const) : ('empty' as const),
          startedAt: nextItems.length > 0 ? t.startedAt : undefined,
          items: nextItems,
        };
      }),
    }));
  };

  const removeTableItem = (tableId: string, menuItemId: string) => {
    setState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => {
        if (t.id !== tableId) return t;
        const nextItems = t.items.filter((i) => i.menuItemId !== menuItemId);
        return {
          ...t,
          status: nextItems.length > 0 ? ('serving' as const) : ('empty' as const),
          startedAt: nextItems.length > 0 ? t.startedAt : undefined,
          items: nextItems,
        };
      }),
    }));
  };

  const clearTableOrder = (tableId: string) => {
    setState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) =>
        t.id === tableId ? { ...t, status: 'empty' as const, items: [], startedAt: undefined } : t
      ),
    }));
  };

  const payTableAtDesk = (tableId: string, paymentMethod: PaymentMethod): Invoice | null => {
    const table = state.tables.find((t) => t.id === tableId);
    if (!table || table.items.length === 0) return null;

    const nowIso = new Date().toISOString();
    const totalAmount = table.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const invoice: Invoice = {
      id: generateId('inv'),
      code: generateInvoiceCode(state.invoices.length),
      source: 'restaurant',
      customerOrTable: table.name,
      paidAt: nowIso,
      paymentMethod,
      roomAmount: 0,
      restaurantAmount: totalAmount,
      totalAmount,
      details: {
        restaurantItems: table.items,
      },
    };

    const newActivity: ActivityLog = {
      id: generateId('act'),
      type: 'table_pay',
      title: `Thanh toán tại bàn · ${table.name}`,
      subtitle: `${paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'} · ${invoice.code}`,
      amount: totalAmount,
      createdAt: nowIso,
    };

    setState((prev) => ({
      ...prev,
      tables: prev.tables.map((t) =>
        t.id === tableId ? { ...t, status: 'empty' as const, items: [], startedAt: undefined } : t
      ),
      invoices: [invoice, ...prev.invoices],
      activities: [newActivity, ...prev.activities].slice(0, 30),
    }));

    return invoice;
  };

  const chargeTableToRoom = (tableId: string, roomId: string) => {
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const table = prev.tables.find((t) => t.id === tableId);
      const room = prev.rooms.find((r) => r.id === roomId);
      if (!table || table.items.length === 0 || !room || room.status !== 'occupied' || !room.stay) {
        return prev;
      }

      const totalAmount = table.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
      const charge = {
        id: generateId('chg'),
        tableName: table.name,
        items: [...table.items],
        totalAmount,
        chargedAt: nowIso,
      };

      const rooms = prev.rooms.map((r) =>
        r.id === roomId && r.stay
          ? {
              ...r,
              stay: {
                ...r.stay,
                charges: [...r.stay.charges, charge],
              },
            }
          : r
      );

      const tables = prev.tables.map((t) =>
        t.id === tableId ? { ...t, status: 'empty' as const, items: [], startedAt: undefined } : t
      );

      const newActivity: ActivityLog = {
        id: generateId('act'),
        type: 'charge_to_room',
        title: `Ghi nợ về Phòng ${room.number} · ${table.name}`,
        subtitle: `Khách ${room.stay.guestName} · ${table.items.reduce((s, i) => s + i.quantity, 0)} phần món`,
        amount: totalAmount,
        createdAt: nowIso,
      };

      return {
        ...prev,
        rooms,
        tables,
        activities: [newActivity, ...prev.activities].slice(0, 30),
      };
    });
  };

  // --- CATALOG CRUD: ROOMS ---
  const addRoom = (payload: Omit<Room, 'id' | 'status'>) => {
    const newRoom: Room = {
      id: generateId('r'),
      ...payload,
      status: 'available',
    };
    setState((prev) => ({
      ...prev,
      rooms: [...prev.rooms, newRoom].sort((a, b) => a.number.localeCompare(b.number, 'vi')),
    }));
  };

  const updateRoom = (roomId: string, payload: Pick<Room, 'number' | 'floor' | 'type' | 'pricePerNight'>) => {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms
        .map((r) => (r.id === roomId ? { ...r, ...payload } : r))
        .sort((a, b) => a.number.localeCompare(b.number, 'vi')),
    }));
  };

  const deleteRoom = (roomId: string) => {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.filter((r) => r.id !== roomId),
    }));
  };

  // --- CATALOG CRUD: MENU ---
  const addMenuItem = (payload: Omit<MenuItem, 'id'>) => {
    const item: MenuItem = {
      id: generateId('m'),
      ...payload,
    };
    setState((prev) => ({
      ...prev,
      menu: [item, ...prev.menu],
    }));
  };

  const updateMenuItem = (itemId: string, payload: Omit<MenuItem, 'id'>) => {
    setState((prev) => ({
      ...prev,
      menu: prev.menu.map((m) => (m.id === itemId ? { ...m, ...payload } : m)),
    }));
  };

  const toggleMenuItemStatus = (itemId: string) => {
    setState((prev) => ({
      ...prev,
      menu: prev.menu.map((m) =>
        m.id === itemId
          ? { ...m, status: m.status === 'available' ? 'out_of_stock' : 'available' }
          : m
      ),
    }));
  };

  const deleteMenuItem = (itemId: string) => {
    setState((prev) => ({
      ...prev,
      menu: prev.menu.filter((m) => m.id !== itemId),
    }));
  };

  return {
    state,
    resetSeedData,
    checkInRoom,
    reserveRoom,
    cancelReservation,
    checkOutRoom,
    completeCleaning,
    addItemToTable,
    updateTableItemQuantity,
    removeTableItem,
    clearTableOrder,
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
