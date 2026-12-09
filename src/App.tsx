import React, { useCallback, useEffect, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  BedDouble,
  BookOpen,
  Building2,
  Database,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  ReceiptText,
  RotateCcw,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { CatalogView } from './components/catalog/CatalogView';
import { DashboardView } from './components/dashboard/DashboardView';
import { InvoicesView } from './components/invoices/InvoicesView';
import { PosView } from './components/pos/PosView';
import { RoomsView } from './components/rooms/RoomsView';
import { ConfirmModal } from './components/ui/ConfirmModal';
import { InvoiceDetailModal } from './components/ui/InvoiceDetailModal';
import { ToastContainer } from './components/ui/ToastContainer';
import { auth, googleProvider } from './firebase';
import { useHospitalityStore } from './hooks/useHospitalityStore';
import { Invoice, NavSection, ToastMessage } from './types';
import { generateId } from './utils/format';

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Tổng quan', Icon: LayoutDashboard },
  { id: 'rooms', label: 'Quản lý Phòng', Icon: BedDouble },
  { id: 'pos', label: 'Bàn & Gọi món', Icon: UtensilsCrossed },
  { id: 'catalog', label: 'Danh mục & Thực đơn', Icon: BookOpen },
  { id: 'invoices', label: 'Lịch sử Hóa đơn', Icon: ReceiptText },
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
  invoices: {
    title: 'Lịch sử Hóa đơn',
    subtitle: 'Tra cứu và kiểm tra chi tiết toàn bộ hóa đơn đã thanh toán',
  },
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const store = useHospitalityStore(user, authReady);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev, { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Không thể đăng nhập bằng Google. Vui lòng thử lại.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setViewingInvoice(null);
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
        'Đã khôi phục dữ liệu mẫu trên Cloud',
        'Toàn bộ phòng, bàn ăn, thực đơn và hóa đơn mẫu đã được lưu vào Firebase Firestore.'
      );
    } finally {
      setResetting(false);
    }
  };

  const todayFormatted = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());

  const headerInfo = SECTION_TITLES[activeSection];

  const handleSelectNav = (id: NavSection) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
  };

  // Auth loading gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
          <p className="text-sm font-medium">Đang kết nối hệ thống cơ sở dữ liệu...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated sign-in gate
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">An Nhiên HMS</h1>
              <p className="text-xs text-slate-500">Quản lý Khách sạn &amp; Nhà hàng</p>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-5">
            <h2 className="text-base font-semibold text-slate-900">
              Đăng nhập để đồng bộ dữ liệu đám mây
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Dữ liệu phòng nghỉ, bàn ăn, thực đơn và lịch sử hóa đơn được lưu trực tiếp trên{' '}
              <span className="font-medium text-slate-800">Firebase Firestore</span>, giúp bạn truy
              cập từ mọi thiết bị và không bị mất khi xóa bộ nhớ trình duyệt.
            </p>
          </div>

          {authError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-60 transition-colors"
          >
            {signingIn ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            <span>{signingIn ? 'Đang đăng nhập...' : 'Đăng nhập bằng Google'}</span>
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-400 pt-1">
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>Dữ liệu khởi tạo mẫu sẵn sàng ngay sau khi đăng nhập lần đầu.</span>
          </div>
        </div>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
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
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Điều hướng chính">
          {NAV_ITEMS.map((item) => {
            const Icon = item.Icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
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

        {/* Bottom User Info + Reset Seed Data */}
        <div className="p-3 border-t border-slate-200 space-y-2.5">
          <div className="px-2 py-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 truncate">
                {user.displayName || 'Người dùng'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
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

          <button
            type="button"
            disabled={resetting}
            onClick={() => setResetConfirmOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className={`w-3.5 h-3.5 shrink-0 ${resetting ? 'animate-spin' : ''}`} />
            <span>{resetting ? 'Đang khôi phục...' : 'Khôi phục dữ liệu mẫu'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {headerInfo.title}
              </h1>
              <p className="text-xs text-slate-500 truncate hidden sm:block mt-0.5">
                {headerInfo.subtitle}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 hidden md:block">
            <div className="text-xs font-medium text-slate-700 capitalize">{todayFormatted}</div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {store.state.rooms.filter((r) => r.status === 'occupied').length} phòng đang ở ·{' '}
              {store.state.tables.filter((t) => t.status === 'serving').length} bàn đang phục vụ
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {store.loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
              <p className="text-sm font-medium text-slate-600">
                Đang đồng bộ dữ liệu từ Firebase Firestore...
              </p>
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView state={store.state} onNavigate={setActiveSection} />
              )}

              {activeSection === 'rooms' && (
                <RoomsView
                  rooms={store.state.rooms}
                  onCheckIn={store.checkInRoom}
                  onReserve={store.reserveRoom}
                  onCancelReservation={store.cancelReservation}
                  onCheckOut={store.checkOutRoom}
                  onCompleteCleaning={store.completeCleaning}
                  onShowToast={showToast}
                  onOpenInvoice={setViewingInvoice}
                />
              )}

              {activeSection === 'pos' && (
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

              {activeSection === 'catalog' && (
                <CatalogView
                  rooms={store.state.rooms}
                  menu={store.state.menu}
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

              {activeSection === 'invoices' && (
                <InvoicesView
                  invoices={store.state.invoices}
                  onOpenInvoice={setViewingInvoice}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Confirm Reset Modal */}
      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={handleConfirmReset}
        title="Khôi phục dữ liệu mẫu"
        message="Thao tác này sẽ xóa toàn bộ thay đổi hiện tại trên cơ sở dữ liệu và khôi phục lại danh sách phòng, bàn ăn, thực đơn và lịch sử hóa đơn mẫu ban đầu. Bạn có muốn tiếp tục?"
        confirmLabel="Khôi phục ngay"
        variant="danger"
      />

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
