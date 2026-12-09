import React, { useCallback, useState } from 'react';
import {
  BedDouble,
  BookOpen,
  Building2,
  LayoutDashboard,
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
  const store = useHospitalityStore();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      type: ToastMessage['type'],
      title: string,
      description?: string
    ) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev, { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  const handleConfirmReset = () => {
    store.resetSeedData();
    showToast(
      'success',
      'Đã khôi phục dữ liệu mẫu',
      'Toàn bộ phòng, bàn ăn, thực đơn và hóa đơn đã trở về trạng thái mặc định.'
    );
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

        {/* Bottom Reset Seed Data Button */}
        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setResetConfirmOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Khôi phục dữ liệu mẫu</span>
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
            <div className="text-xs font-medium text-slate-700 capitalize">
              {todayFormatted}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {store.state.rooms.filter((r) => r.status === 'occupied').length} phòng đang ở ·{' '}
              {store.state.tables.filter((t) => t.status === 'serving').length} bàn đang phục vụ
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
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
        </main>
      </div>

      {/* Confirm Reset Modal */}
      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={handleConfirmReset}
        title="Khôi phục dữ liệu mẫu"
        message="Thao tác này sẽ xóa toàn bộ thay đổi hiện tại và khôi phục lại danh sách phòng, bàn ăn, thực đơn và lịch sử hóa đơn mẫu ban đầu. Bạn có muốn tiếp tục?"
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
