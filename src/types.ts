export type NavSection = 'dashboard' | 'rooms' | 'pos' | 'catalog' | 'invoices' | 'users';

export type UserRole = 'admin' | 'staff';

export interface UserPermissions {
  viewDashboard: boolean;
  manageRooms: boolean;
  managePos: boolean;
  manageCatalog: boolean;
  viewInvoices: boolean;
  manageInvoices: boolean;
  resetData: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  isActive: boolean;
  permissions: UserPermissions;
  authType?: 'firebase' | 'custom';
  passwordHash?: string;
}

export interface CustomAuthSession {
  uid: string;
  email: string;
  credKey: string;
}

export interface UserInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  permissions: UserPermissions;
}

export type RoomType = 'Standard' | 'Deluxe' | 'VIP';

export type RoomStatus = 'available' | 'occupied' | 'reserved' | 'cleaning';

export type MenuCategory = 'Khai vị' | 'Món chính' | 'Đồ uống' | 'Tráng miệng';

export type MenuStatus = 'available' | 'out_of_stock';

export type TableZone = 'Sảnh chính' | 'Sân vườn';

export type TableStatus = 'empty' | 'serving';

export type PaymentMethod = 'cash' | 'transfer';

export type InvoiceSource = 'room' | 'restaurant' | 'combo';

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
}

export interface RoomRestaurantCharge {
  id: string;
  tableName: string;
  items: OrderItem[];
  totalAmount: number;
  chargedAt: string;
}

export interface RoomStay {
  guestName: string;
  phone: string;
  cccd: string;
  guestCount: number;
  nights: number;
  checkInAt: string;
  charges: RoomRestaurantCharge[];
}

export interface RoomReservation {
  guestName: string;
  phone: string;
  cccd?: string;
  guestCount: number;
  nights: number;
  note?: string;
}

export interface Room {
  id: string;
  number: string;
  floor: number;
  type: RoomType;
  pricePerNight: number;
  status: RoomStatus;
  stay?: RoomStay;
  reservation?: RoomReservation;
}

export interface DiningTable {
  id: string;
  name: string;
  zone: TableZone;
  capacity: number;
  status: TableStatus;
  items: OrderItem[];
  startedAt?: string;
}

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  price: number;
  status: MenuStatus;
}

export interface Invoice {
  id: string;
  code: string;
  source: InvoiceSource;
  customerOrTable: string;
  roomNumber?: string;
  paidAt: string;
  paymentMethod: PaymentMethod;
  roomAmount: number;
  restaurantAmount: number;
  totalAmount: number;
  details: {
    nights?: number;
    pricePerNight?: number;
    restaurantItems?: OrderItem[];
    chargedTables?: RoomRestaurantCharge[];
  };
  createdByUid?: string;
  createdByName?: string;
  createdByEmail?: string;
  createdByRole?: UserRole;
  updatedByName?: string;
  updatedAt?: string;
}

export interface ActivityLog {
  id: string;
  type: 'checkin' | 'checkout' | 'table_pay' | 'charge_to_room' | 'cleaning_done';
  title: string;
  subtitle: string;
  amount?: number;
  createdAt: string;
}

export interface HospitalityState {
  rooms: Room[];
  tables: DiningTable[];
  menu: MenuItem[];
  invoices: Invoice[];
  activities: ActivityLog[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}
