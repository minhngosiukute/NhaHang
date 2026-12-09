import React, { useMemo, useState } from 'react';
import {
  BedDouble,
  CreditCard,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import {
  DiningTable,
  Invoice,
  MenuCategory,
  MenuItem,
  PaymentMethod,
  Room,
  TableZone,
} from '../../types';
import { formatTimeVN, formatVND } from '../../utils/format';
import { BankTransferQR } from '../ui/BankTransferQR';
import { Modal } from '../ui/Modal';

interface PosViewProps {
  tables: DiningTable[];
  menu: MenuItem[];
  rooms: Room[];
  onAddItem: (tableId: string, menuItem: MenuItem) => void;
  onUpdateQty: (tableId: string, menuItemId: string, delta: number) => void;
  onRemoveItem: (tableId: string, menuItemId: string) => void;
  onPayTable: (tableId: string, method: PaymentMethod) => Promise<Invoice | null>;
  onChargeToRoom: (tableId: string, roomId: string) => void;
  onShowToast: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
  onOpenInvoice: (invoice: Invoice) => void;
}

const CATEGORIES: ('Tất cả' | MenuCategory)[] = [
  'Tất cả',
  'Khai vị',
  'Món chính',
  'Đồ uống',
  'Tráng miệng',
];

const ZONES: TableZone[] = ['Sảnh chính', 'Sân vườn'];

export const PosView: React.FC<PosViewProps> = ({
  tables,
  menu,
  rooms,
  onAddItem,
  onUpdateQty,
  onRemoveItem,
  onPayTable,
  onChargeToRoom,
  onShowToast,
  onOpenInvoice,
}) => {
  const [selectedTableId, setSelectedTableId] = useState<string>(tables[0]?.id || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Tất cả' | MenuCategory>('Tất cả');

  // Modals
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [chargeRoomModalOpen, setChargeRoomModalOpen] = useState(false);
  const [targetRoomId, setTargetRoomId] = useState<string>('');

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || tables[0] || null,
    [tables, selectedTableId]
  );

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menu.filter((item) => {
      if (categoryFilter !== 'Tất cả' && item.category !== categoryFilter) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menu, categoryFilter, searchQuery]);

  const occupiedRooms = useMemo(
    () => rooms.filter((r) => r.status === 'occupied' && r.stay),
    [rooms]
  );

  const selectedTableTotal = useMemo(() => {
    if (!selectedTable) return 0;
    return selectedTable.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  }, [selectedTable]);

  const handleConfirmPayAtDesk = async () => {
    if (!selectedTable) return;
    const tableName = selectedTable.name;
    const invoice = await onPayTable(selectedTable.id, paymentMethod);
    setPayModalOpen(false);
    if (invoice) {
      onShowToast(
        'success',
        `Đã thanh toán ${tableName}`,
        `Hóa đơn ${invoice.code} · ${formatVND(invoice.totalAmount)}`
      );
      onOpenInvoice(invoice);
    }
  };

  const handleOpenChargeRoom = () => {
    if (occupiedRooms.length > 0) {
      setTargetRoomId(occupiedRooms[0].id);
    } else {
      setTargetRoomId('');
    }
    setChargeRoomModalOpen(true);
  };

  const handleConfirmChargeRoom = () => {
    if (!selectedTable || !targetRoomId) return;
    const room = occupiedRooms.find((r) => r.id === targetRoomId);
    onChargeToRoom(selectedTable.id, targetRoomId);
    setChargeRoomModalOpen(false);
    onShowToast(
      'success',
      `Đã chuyển hóa đơn ${selectedTable.name} về Phòng ${room?.number || ''}`,
      `${formatVND(selectedTableTotal)} đã được ghi nợ vào hóa đơn phòng.`
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT COLUMN: 12 Tables across 2 Zones */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Sơ đồ bàn nhà hàng</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn bàn để xem hoặc thêm món gọi
            </p>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {tables.filter((t) => t.status === 'serving').length}/{tables.length} đang phục vụ
          </div>
        </div>

        {ZONES.map((zone) => {
          const zoneTables = tables.filter((t) => t.zone === zone);
          return (
            <div key={zone} className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-500">{zone}</h4>
                <span className="text-xs text-slate-400 tabular-nums">
                  {zoneTables.filter((t) => t.status === 'serving').length}/{zoneTables.length} bàn
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                {zoneTables.map((table) => {
                  const isSelected = selectedTable?.id === table.id;
                  const isServing = table.status === 'serving';
                  const subtotal = table.items.reduce(
                    (s, i) => s + i.price * i.quantity,
                    0
                  );

                  return (
                    <button
                      key={table.id}
                      type="button"
                      onClick={() => setSelectedTableId(table.id)}
                      className={`text-left rounded-xl border p-3.5 transition-all duration-150 flex flex-col justify-between min-h-[104px] ${
                        isSelected
                          ? 'ring-2 ring-teal-700 border-teal-700 bg-teal-50/30'
                          : isServing
                            ? 'border-orange-200 bg-orange-50/40 hover:border-orange-300'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-semibold text-sm text-slate-900">
                          {table.name}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${
                            isServing
                              ? 'text-orange-700 bg-orange-50 border-orange-200'
                              : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          }`}
                        >
                          {isServing ? 'Đang phục vụ' : 'Trống'}
                        </span>
                      </div>

                      <div className="mt-3">
                        {isServing ? (
                          <>
                            <div className="text-xs font-bold text-slate-900 font-mono tabular-nums">
                              {formatVND(subtotal)}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              {table.items.reduce((s, i) => s + i.quantity, 0)} phần món
                            </div>
                          </>
                        ) : (
                          <div className="inline-flex items-center gap-1 text-xs text-slate-400 tabular-nums">
                            <Users className="w-3.5 h-3.5" />
                            {table.capacity} chỗ ngồi
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* RIGHT COLUMN: Menu + Active Order Cart */}
      <div className="lg:col-span-7 space-y-5">
        {/* Menu Picker */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Thực đơn gọi món
                {selectedTable ? ` · ${selectedTable.name}` : ''}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Bấm vào món để thêm nhanh vào phiếu gọi món của bàn đang chọn
              </p>
            </div>
            <div className="relative w-full sm:w-60">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm món ăn, đồ uống..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          {/* Category Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Menu Grid */}
          {filteredMenu.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Không tìm thấy món ăn phù hợp với từ khóa.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {filteredMenu.map((item) => {
                const disabled = item.status === 'out_of_stock' || !selectedTable;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => selectedTable && onAddItem(selectedTable.id, item)}
                    className={`text-left border rounded-lg p-3 flex items-center justify-between gap-3 transition-colors ${
                      disabled
                        ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                        : 'bg-white border-slate-200 hover:border-teal-600 hover:bg-teal-50/20'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                        <span>{item.category}</span>
                        {item.status === 'out_of_stock' && (
                          <span className="text-red-600 font-medium">· Hết món</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-teal-700 font-mono tabular-nums">
                        {formatVND(item.price)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Table Order Cart */}
        {selectedTable && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Phiếu gọi món · {selectedTable.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedTable.zone}
                    {selectedTable.startedAt
                      ? ` · Bắt đầu lúc ${formatTimeVN(selectedTable.startedAt)}`
                      : ' · Bàn trống'}
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-medium px-2.5 py-1 rounded-md border ${
                  selectedTable.status === 'serving'
                    ? 'text-orange-700 bg-orange-50 border-orange-200'
                    : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                }`}
              >
                {selectedTable.status === 'serving' ? 'Đang phục vụ' : 'Trống'}
              </span>
            </div>

            {selectedTable.items.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                Chưa có món nào trong phiếu. Hãy chọn món từ thực đơn phía trên.
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                  {selectedTable.items.map((item) => (
                    <div
                      key={item.menuItemId}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {item.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {formatVND(item.price)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(selectedTable.id, item.menuItemId, -1)
                            }
                            aria-label="Giảm số lượng"
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-l-lg transition-colors"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-semibold font-mono tabular-nums text-slate-900">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(selectedTable.id, item.menuItemId, 1)
                            }
                            aria-label="Tăng số lượng"
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-r-lg transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="w-24 text-right text-sm font-semibold text-slate-900 font-mono tabular-nums">
                          {formatVND(item.price * item.quantity)}
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveItem(selectedTable.id, item.menuItemId)}
                          aria-label={`Xóa ${item.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-600">
                      Tổng tiền tạm tính
                    </span>
                    <span className="text-xl font-bold text-teal-700 font-mono tabular-nums">
                      {formatVND(selectedTableTotal)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod('cash');
                        setPayModalOpen(true);
                      }}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
                    >
                      <Receipt className="w-4 h-4" />
                      Thanh toán tại bàn
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenChargeRoom}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap"
                    >
                      <BedDouble className="w-4 h-4 text-amber-700" />
                      Chuyển vào hóa đơn phòng
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Modal 1: Thanh toán tại bàn */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={`Thanh toán tại bàn · ${selectedTable?.name || ''}`}
        subtitle="Xuất hóa đơn nhà hàng và giải phóng bàn về trạng thái Trống"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
            <span className="text-sm text-slate-600">Số tiền cần thanh toán</span>
            <span className="text-xl font-bold text-teal-700 font-mono tabular-nums">
              {formatVND(selectedTableTotal)}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">
              Chọn phương thức thanh toán
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors ${
                  paymentMethod === 'cash'
                    ? 'bg-teal-50 border-teal-700 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Wallet className="w-4 h-4" />
                Tiền mặt
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('transfer')}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors ${
                  paymentMethod === 'transfer'
                    ? 'bg-teal-50 border-teal-700 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                Chuyển khoản (QR)
              </button>
            </div>
          </div>

          {paymentMethod === 'transfer' && (
            <BankTransferQR
              amount={selectedTableTotal}
              transferNote={`TT ${selectedTable?.name || 'BAN'}`}
            />
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setPayModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              onClick={handleConfirmPayAtDesk}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
            >
              Xác nhận thanh toán
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal 2: Chuyển vào hóa đơn phòng (Charge to Room) */}
      <Modal
        open={chargeRoomModalOpen}
        onClose={() => setChargeRoomModalOpen(false)}
        title={`Chuyển hóa đơn ${selectedTable?.name || ''} vào phòng`}
        subtitle="Cộng dồn toàn bộ tiền ăn uống vào phòng đang lưu trú và giải phóng bàn"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-center justify-between text-sm">
            <span className="text-amber-900">Số tiền sẽ ghi nợ vào phòng</span>
            <span className="font-bold text-amber-900 font-mono tabular-nums">
              {formatVND(selectedTableTotal)}
            </span>
          </div>

          {occupiedRooms.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Hiện không có phòng nào đang ở trạng thái <span className="font-semibold">Đang ở</span> để ghi nợ.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Chọn phòng đang có khách lưu trú
              </label>
              {occupiedRooms.map((room) => {
                const isPicked = targetRoomId === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setTargetRoomId(room.id)}
                    className={`w-full text-left border rounded-xl p-3.5 flex items-center justify-between transition-colors ${
                      isPicked
                        ? 'border-teal-700 bg-teal-50/50 ring-1 ring-teal-700'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        Phòng {room.number} · {room.stay?.guestName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Tầng {room.floor} · {room.type} · SĐT: {room.stay?.phone}
                      </div>
                    </div>
                    <div className="text-xs font-medium text-slate-600 tabular-nums">
                      Đã ghi nợ: {room.stay?.charges.length || 0} đơn
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setChargeRoomModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              disabled={!targetRoomId || occupiedRooms.length === 0}
              onClick={handleConfirmChargeRoom}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Xác nhận ghi nợ vào phòng
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
