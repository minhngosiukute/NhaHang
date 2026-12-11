export type NavSection = 'dashboard' | 'rooms' | 'pos' | 'catalog' | 'inventory' | 'invoices' | 'users';

export type UserRole = 'admin' | 'staff';

export interface UserPermissions {
  viewDashboard: boolean;
  manageRooms: boolean;
  managePos: boolean;
  manageCatalog: boolean;
  manageInventory: boolean;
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

export interface HotelRules {
  checkInTime: string;
  checkOutTime: string;
  halfDayCutoffTime: string;
  halfDaySurchargePercent: number;
  lateTier1EndTime: string;
  lateTier1Percent: number;
  lateTier2EndTime: string;
  lateTier2Percent: number;
  lateTier3Percent: number;
}

export interface RoomStay {
  guestName: string;
  phone: string;
  cccd: string;
  guestCount: number;
  nights: number;
  checkInAt: string;
  charges: RoomRestaurantCharge[];
  halfDayExtended?: boolean;
  surchargeAmount?: number;
  surchargeNote?: string;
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

export interface MenuRecipeItem {
  ingredientId: string;
  quantity: number;
}

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  price: number;
  status: MenuStatus;
  recipe?: MenuRecipeItem[];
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
  surchargeAmount?: number;
  surchargeNote?: string;
  totalAmount: number;
  details: {
    nights?: number;
    pricePerNight?: number;
    halfDayExtended?: boolean;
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

export type IngredientCategory =
  | 'Thực phẩm tươi sống'
  | 'Đồ khô / Gia vị'
  | 'Đồ uống / Pha chế'
  | 'Vật tư tiêu hao'
  | 'Khác';

export interface Ingredient {
  id: string;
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
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  note?: string;
  commonIngredientIds: string[];
}

export type InventoryTransactionType = 'import' | 'export';

export type InventoryTransactionSource = 'manual' | 'pos_auto';

export interface InventoryTransactionItem {
  ingredientId: string;
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  quantity: number;
  unitPrice?: number;
  subtotal?: number;
  stockBefore: number;
  stockAfter: number;
}

export interface InventoryTransaction {
  id: string;
  code: string;
  type: InventoryTransactionType;
  source?: InventoryTransactionSource;
  invoiceId?: string;
  chargeId?: string;
  ingredientId: string;
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  quantity: number;
  unitPrice?: number;
  totalAmount?: number;
  stockBefore: number;
  stockAfter: number;
  items?: InventoryTransactionItem[];
  supplierId?: string;
  supplierName?: string;
  reason?: string;
  occurredAt: string;
  note?: string;
  createdByUid?: string;
  createdByName?: string;
  createdByEmail?: string;
  createdByRole?: UserRole;
}

export interface StockDeductionWarning {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  stockAfter: number;
  minStock: number;
  status: 'negative' | 'empty' | 'low';
}

export interface InvoiceDeleteResult {
  refundedItems: Array<{
    ingredientName: string;
    quantity: number;
    unit: string;
  }>;
}

export interface HospitalityState {
  rooms: Room[];
  tables: DiningTable[];
  menu: MenuItem[];
  invoices: Invoice[];
  activities: ActivityLog[];
  ingredients: Ingredient[];
  suppliers: Supplier[];
  inventoryTransactions: InventoryTransaction[];
  hotelRules: HotelRules;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}
