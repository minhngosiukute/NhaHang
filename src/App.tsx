import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  BookOpen,
  Building2,
  Eraser,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { LoginView } from './components/auth/LoginView';
import { CatalogView } from './components/catalog/CatalogView';
import { DashboardView } from './components/dashboard/DashboardView';
import { InventoryView } from './components/inventory/InventoryView';
import { InvoicesView } from './components/invoices/InvoicesView';
import { PosView } from './components/pos/PosView';
import { RoomsView } from './components/rooms/RoomsView';
import { ConfirmModal } from './components/ui/ConfirmModal';
import { InvoiceDetailModal } from './components/ui/InvoiceDetailModal';
import { ToastContainer } from './components/ui/ToastContainer';
import { UsersManagementView } from './components/users/UsersManagementView';
import { useAuthProfile } from './hooks/useAuthProfile';
import { useHospitalityStore } from './hooks/useHospitalityStore';
import { Invoice, NavSection, ToastMessage, UserProfile } from './types';
import { generateId } from './utils/format';
import { hasUserPermission } from './utils/permissions';

interface NavItemConfig {
  id: NavSection;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  isPermitted: (profile: UserProfile | null) => boolean;
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'dashboard',
    label: 'Tổng quan',
    Icon: LayoutDashboard,
    isPermitted: (p) => hasUserPermission(p, 'viewDashboard'),
  },
  {
    id: 'rooms',
    label: 'Quản lý Phòng',
    Icon: BedDouble,
    isPermitted: (p) => hasUserPermission(p, 'manageRooms'),
  },
  {
    id: 'pos',
    label: 'Bàn & Gọi món',
    Icon: UtensilsCrossed,
    isPermitted: (p) => hasUserPermission(p, 'managePos'),
  },
  {
    id: 'catalog',
    label: 'Danh mục & Thực đơn',
    Icon: BookOpen,
    isPermitted: (p) => hasUserPermission(p, 'manageCatalog'),
  },
  {
    id: 'inventory',
    label: 'Kho & Nguyên liệu',
    Icon: Package,
    isPermitted: (p) => hasUserPermission(p, 'manageInventory'),
  },
  {
    id: 'invoices',
    label: 'Lịch sử Hóa đơn',
    Icon: ReceiptText,
    isPermitted: (p) =>
      hasUserPermission(p, 'viewInvoices') || hasUserPermission(p, 'manageInvoices'),
  },
  {
    id: 'users',
    label: 'Tài khoản & Phân quyền',
    Icon: ShieldCheck,
    isPermitted: (p) => Boolean(p && p.isActive && p.role === 'admin'),
  },
];

const SECTION_TITLES: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Tổng quan vận hành',
    subtitle: 'Theo dõi doanh thu, công suất phòng và hoạt động nhà hàng trong ngày',
  },
  rooms: {
    title: 'Quản lý Phòng (Khách sạn)',
    subtitle: 'Sơ đồ phòng theo tầng, check-in nhận phòng, ghi nợ ăn uống và check-out',
  },
  pos: {
    title: 'Quản lý Bàn & Gọi món (Nhà hàng POS)',
    subtitle: 'Chọn bàn, gọi món nhanh, thanh toán tại bàn hoặc chuyển về hóa đơn phòng',
  },
  catalog: {
    title: 'Danh mục Phòng & Thực đơn',
    subtitle: 'Thiết lập danh sách phòng nghỉ, bảng giá và quản lý món ăn nhà hàng',
  },
  inventory: {
    title: 'Kho & Nguyên liệu',
    subtitle: 'Quản lý danh mục nguyên liệu, nguồn cung cấp và lập phiếu nhập xuất kho',
  },
  invoices: {
    title: 'Lịch sử Hóa đơn',
    subtitle: 'Tra cứu và kiểm tra chi tiết toàn bộ hóa đơn đã thanh toán',
  },
  users: {
    title: 'Tài khoản & Phân quyền',
    subtitle: 'Quản lý tài khoản nhân viên, vai trò và quyền truy cập từng phân hệ theo thời gian thực',
  },
};

export default function App() {
  const { uid, authReady, profile, profileReady, activateCustomSession, signOutAll } =
    useAuthProfile();
  const store = useHospitalityStore(uid, profile, authReady);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev, { id, type, title, description }]);
      window.setTimeout(
        () => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        },
        type === 'warning' ? 6500 : 1000
      );
    },
    []
  );

  const permittedNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.isPermitted(profile)),
    [profile]
  );

  useEffect(() => {
    if (permittedNavItems.length === 0) return;
    const stillAllowed = permittedNavItems.some((item) => item.id === activeSection);
    if (!stillAllowed) {
      setActiveSection(permittedNavItems[0].id);
    }
  }, [permittedNavItems, activeSection]);

  const handleNavigate = useCallback(
    (nextSection: NavSection) => {
      const target = permittedNavItems.find((item) => item.id === nextSection);
      if (target) {
        setActiveSection(target.id);
        setMobileMenuOpen(false);
      } else {
        showToast(
          'warning',
          'Không có quyền truy cập',
          'Tài khoản của bạn chưa được cấp quyền mở phân hệ này.'
        );
      }
    },
    [permittedNavItems, showToast]
  );

  const handleSignOut = async () => {
    try {
      await signOutAll();
      setViewingInvoice(null);
      setMobileMenuOpen(false);
      showToast('info', 'Đã đăng xuất khỏi tài khoản');
    } catch {
      showToast('error', 'Không thể đăng xuất, vui lòng thử lại.');
    }
  };

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await store.resetSeedData();
      showToast(
        'success',
        'Đã nạp dữ liệu mẫu kiểm thử',
        'Toàn bộ phòng, bàn ăn, thực đơn và hóa đơn mẫu đã được lưu vào Firebase Firestore.'
      );
    } finally {
      setResetting(false);
    }
  };

  const handleConfirmClearTransactions = async () => {
    setClearing(true);
    try {
      await store.clearTransactionData();
      showToast(
        'success',
        'Đã xóa sạch dữ liệu giao dịch',
        'Toàn bộ phòng/bàn đã về trạng thái Trống, tồn kho về 0 và xóa phiếu nhập/xuất; giữ nguyên danh mục và tài khoản.'
      );
    } finally {
      setClearing(false);
    }
  };

  const todayFormatted = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  // 1. Auth / Profile loading gate
  if (!authReady || (Boolean(uid) && !profileReady)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
          <p className="text-sm font-medium">Đang tải thông tin tài khoản...</p>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated login gate (hide sidebar & main content)
  if (!uid) {
    return (
      <>
        <LoginView onCustomAuthSuccess={activateCustomSession} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // 3. Locked account gate
  if (profile && !profile.isActive) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-lg font-bold text-slate-900">
              Tài khoản đã bị khóa, vui lòng liên hệ Quản lý
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Tài khoản <span className="font-medium text-slate-700">{profile.email}</span> hiện
              đang bị tạm khóa quyền truy cập vào hệ thống An Nhiên HMS.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-800 rounded-xl hover:bg-slate-900 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Đăng xuất
          </button>
        </div>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  const headerInfo = SECTION_TITLES[activeSection];
  const isAdminUser = Boolean(profile && profile.isActive && profile.role === 'admin');
  const canViewRoomsCount =
    hasUserPermission(profile, 'manageRooms') ||
    hasUserPermission(profile, 'managePos') ||
    hasUserPermission(profile, 'manageCatalog') ||
    hasUserPermission(profile, 'viewDashboard');
  const canViewTablesCount =
    hasUserPermission(profile, 'managePos') || hasUserPermission(profile, 'viewDashboard');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex overflow-x-hidden">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Fixed Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold text-slate-900 truncate tracking-tight">
                An Nhiên HMS
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Khách sạn &amp; Nhà hàng
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng menu"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links (Filtered by real-time RBAC permissions) */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Điều hướng chính">
          {permittedNavItems.map((item) => {
            const Icon = item.Icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-50 text-teal-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4.5 h-4.5 shrink-0 ${
                    isActive ? 'text-teal-700' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom User Profile + Sign Out + Reset Seed Data */}
        <div className="p-3 border-t border-slate-200 space-y-2.5">
          {profile && (
            <div className="px-2 py-1.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {profile.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-bold flex items-center justify-center shrink-0">
                    {profile.displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {profile.displayName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{profile.email}</div>
                  <div className="text-[11px] font-medium text-teal-700 mt-0.5">
                    {profile.role === 'admin' ? 'Quản lý' : 'Nhân viên'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}

          {isAdminUser && (
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={clearing || resetting}
                onClick={() => setClearConfirmOpen(true)}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50/70 border border-red-200 rounded-lg hover:bg-red-100/80 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Eraser className={`w-3.5 h-3.5 shrink-0 ${clearing ? 'animate-pulse' : ''}`} />
                <span>{clearing ? 'Đang xóa dữ liệu...' : 'Xóa sạch dữ liệu giao dịch'}</span>
              </button>

              <button
                type="button"
                disabled={resetting || clearing}
                onClick={() => setResetConfirmOpen(true)}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <RotateCcw className={`w-3.5 h-3.5 shrink-0 ${resetting ? 'animate-spin' : ''}`} />
                <span>{resetting ? 'Đang nạp dữ liệu...' : 'Khôi phục dữ liệu mẫu'}</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-3 py-3 sm:px-6 lg:px-8 sm:py-4 flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="min-w-[40px] min-h-[40px] -ml-1 flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded-lg lg:hidden shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-bold text-slate-900 truncate">
                {headerInfo.title}
              </h1>
              <p className="text-xs text-slate-500 truncate hidden sm:block mt-0.5">
                {headerInfo.subtitle}
              </p>
              {(canViewRoomsCount || canViewTablesCount) && (
                <div className="text-[11px] text-slate-500 tabular-nums truncate md:hidden mt-0.5">
                  {canViewRoomsCount && (
                    <span>
                      {store.state.rooms.filter((r) => r.status === 'occupied').length} phòng đang ở
                    </span>
                  )}
                  {canViewRoomsCount && canViewTablesCount && ' · '}
                  {canViewTablesCount && (
                    <span>
                      {store.state.tables.filter((t) => t.status === 'serving').length} bàn phục vụ
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          {/* Hiển thị ngày tháng và số phòng/bàn góc phải */}
          <div className="text-right shrink-0 hidden md:block">
            <div className="text-xs font-medium text-slate-700 capitalize">{todayFormatted}</div>
            {(canViewRoomsCount || canViewTablesCount) && (
              <div className="text-[11px] text-slate-400 tabular-nums mt-0.5 whitespace-nowrap">
                {canViewRoomsCount && (
                  <span>
                    {store.state.rooms.filter((r) => r.status === 'occupied').length} phòng đang ở
                  </span>
                )}
                {canViewRoomsCount && canViewTablesCount && ' · '}
                {canViewTablesCount && (
                  <span>
                    {store.state.tables.filter((t) => t.status === 'serving').length} bàn đang phục vụ
                  </span>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {permittedNavItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
              <ShieldCheck className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                Tài khoản chưa được cấp quyền truy cập phân hệ nào
              </p>
              <p className="text-xs text-slate-500">
                Vui lòng liên hệ Quản lý để được phân quyền sử dụng hệ thống.
              </p>
            </div>
          ) : store.loading && activeSection !== 'users' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
              <p className="text-sm font-medium text-slate-600">
                Đang đồng bộ dữ liệu từ Firebase Firestore...
              </p>
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && hasUserPermission(profile, 'viewDashboard') && (
                <DashboardView state={store.state} onNavigate={handleNavigate} />
              )}

              {activeSection === 'rooms' && hasUserPermission(profile, 'manageRooms') && (
                <RoomsView
                  rooms={store.state.rooms}
                  hotelRules={store.state.hotelRules}
                  canEditRules={isAdminUser}
                  onUpdateHotelRules={store.updateHotelRules}
                  onUpdateRoomStay={store.updateOccupiedRoomStay}
                  onCheckIn={store.checkInRoom}
                  onReserve={store.reserveRoom}
                  onCancelReservation={store.cancelReservation}
                  onCheckOut={store.checkOutRoom}
                  onCompleteCleaning={store.completeCleaning}
                  onShowToast={showToast}
                  onOpenInvoice={setViewingInvoice}
                />
              )}

              {activeSection === 'pos' && hasUserPermission(profile, 'managePos') && (
                <PosView
                  tables={store.state.tables}
                  menu={store.state.menu}
                  rooms={store.state.rooms}
                  onAddItem={store.addItemToTable}
                  onUpdateQty={store.updateTableItemQuantity}
                  onRemoveItem={store.removeTableItem}
                  onPayTable={store.payTableAtDesk}
                  onChargeToRoom={store.chargeTableToRoom}
                  onShowToast={showToast}
                  onOpenInvoice={setViewingInvoice}
                />
              )}

              {activeSection === 'catalog' && hasUserPermission(profile, 'manageCatalog') && (
                <CatalogView
                  rooms={store.state.rooms}
                  menu={store.state.menu}
                  ingredients={store.state.ingredients}
                  onAddRoom={store.addRoom}
                  onUpdateRoom={store.updateRoom}
                  onDeleteRoom={store.deleteRoom}
                  onAddMenuItem={store.addMenuItem}
                  onUpdateMenuItem={store.updateMenuItem}
                  onToggleMenuStatus={store.toggleMenuItemStatus}
                  onDeleteMenuItem={store.deleteMenuItem}
                  onShowToast={showToast}
                />
              )}

              {activeSection === 'inventory' && hasUserPermission(profile, 'manageInventory') && (
                <InventoryView
                  ingredients={store.state.ingredients}
                  suppliers={store.state.suppliers}
                  transactions={store.state.inventoryTransactions}
                  currentUserProfile={profile}
                  onAddIngredient={store.addIngredient}
                  onUpdateIngredient={store.updateIngredient}
                  onDeleteIngredient={store.deleteIngredient}
                  onAddSupplier={store.addSupplier}
                  onUpdateSupplier={store.updateSupplier}
                  onDeleteSupplier={store.deleteSupplier}
                  onCreateImport={store.createInventoryImport}
                  onCreateExport={store.createInventoryExport}
                  onSeedInventoryFromMenu={store.seedInventoryFromMenu}
                  onShowToast={showToast}
                />
              )}

              {activeSection === 'invoices' &&
                (hasUserPermission(profile, 'viewInvoices') ||
                  hasUserPermission(profile, 'manageInvoices')) && (
                  <InvoicesView
                    invoices={store.state.invoices}
                    onOpenInvoice={setViewingInvoice}
                    canManage={hasUserPermission(profile, 'manageInvoices')}
                    onUpdateInvoice={store.updateInvoice}
                    onDeleteInvoice={store.deleteInvoice}
                    onShowToast={showToast}
                  />
                )}

              {activeSection === 'users' && profile?.role === 'admin' && (
                <UsersManagementView currentUserProfile={profile} onShowToast={showToast} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Admin Confirmation Modals: Reset Seed Data & Clear Transaction Data */}
      {isAdminUser && (
        <>
          <ConfirmModal
            open={resetConfirmOpen}
            onClose={() => setResetConfirmOpen(false)}
            onConfirm={handleConfirmReset}
            title="Khôi phục dữ liệu mẫu"
            message="Cảnh báo: Thao tác này sẽ nạp dữ liệu mẫu và có thể làm sai lệch số liệu thực tế. Bạn có chắc chắn muốn tiếp tục?"
            confirmLabel="Nạp dữ liệu mẫu"
            variant="danger"
          />

          <ConfirmModal
            open={clearConfirmOpen}
            onClose={() => setClearConfirmOpen(false)}
            onConfirm={handleConfirmClearTransactions}
            title="Xóa sạch dữ liệu giao dịch"
            message="Thao tác này sẽ xóa toàn bộ hóa đơn, lịch sử hoạt động, đặt phòng, khách đang ở, đơn gọi món tại bàn và lịch sử phiếu nhập/xuất kho; đưa phòng/bàn về Trống và tồn kho nguyên liệu về 0, đồng thời giữ nguyên danh mục Phòng, Bàn, Thực đơn, Nguyên liệu, Nguồn cung cấp và Tài khoản. Bạn có chắc chắn muốn tiếp tục?"
            confirmLabel="Xóa sạch ngay"
            variant="danger"
          />
        </>
      )}

      {/* Invoice Detail Receipt Modal */}
      <InvoiceDetailModal
        invoice={viewingInvoice}
        onClose={() => setViewingInvoice(null)}
        onShowToast={showToast}
      />

      {/* Corner Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
