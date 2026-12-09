import React, { useMemo, useState } from 'react';
import {
  BedDouble,
  CalendarCheck2,
  CheckCircle2,
  CreditCard,
  Sparkles,
  UserCheck,
  Utensils,
  Wallet,
} from 'lucide-react';
import {
  Invoice,
  PaymentMethod,
  Room,
  RoomStatus,
} from '../../types';
import {
  formatDateTimeVN,
  formatDateVN,
  formatVND,
  getExpectedCheckOutDate,
} from '../../utils/format';
import { BankTransferQR } from '../ui/BankTransferQR';
import { Modal } from '../ui/Modal';

interface RoomsViewProps {
  rooms: Room[];
  onCheckIn: (
    roomId: string,
    payload: {
      guestName: string;
      phone: string;
      cccd: string;
      guestCount: number;
      nights: number;
    }
  ) => void;
  onReserve: (
    roomId: string,
    payload: {
      guestName: string;
      phone: string;
      cccd?: string;
      guestCount: number;
      nights: number;
      note?: string;
    }
  ) => void;
  onCancelReservation: (roomId: string) => void;
  onCheckOut: (roomId: string, method: PaymentMethod) => Promise<Invoice | null>;
  onCompleteCleaning: (roomId: string) => void;
  onShowToast: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
  onOpenInvoice: (invoice: Invoice) => void;
}

const STATUS_META: Record<
  RoomStatus,
  {
    label: string;
    cardClass: string;
    labelClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  available: {
    label: 'Trống',
    cardClass: 'bg-white border-emerald-200 hover:border-emerald-400',
    labelClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  occupied: {
    label: 'Đang ở',
    cardClass: 'bg-white border-orange-200 hover:border-orange-400',
    labelClass: 'text-orange-700 bg-orange-50 border-orange-200',
    Icon: UserCheck,
  },
  reserved: {
    label: 'Đã đặt trước',
    cardClass: 'bg-white border-amber-200 hover:border-amber-400',
    labelClass: 'text-amber-700 bg-amber-50 border-amber-200',
    Icon: CalendarCheck2,
  },
  cleaning: {
    label: 'Đang dọn dẹp',
    cardClass: 'bg-white border-blue-200 hover:border-blue-400',
    labelClass: 'text-blue-700 bg-blue-50 border-blue-200',
    Icon: Sparkles,
  },
};

export const RoomsView: React.FC<RoomsViewProps> = ({
  rooms,
  onCheckIn,
  onReserve,
  onCancelReservation,
  onCheckOut,
  onCompleteCleaning,
  onShowToast,
  onOpenInvoice,
}) => {
  const [floorFilter, setFloorFilter] = useState<'all' | number>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RoomStatus>('all');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

  // Check-in / Reserve modal state
  const [modalMode, setModalMode] = useState<'checkin' | 'reserve'>('checkin');
  const [guestName, setGuestName] = useState('');
  const [phone, setPhone] = useState('');
  const [cccd, setCccd] = useState('');
  const [guestCount, setGuestCount] = useState(2);
  const [nights, setNights] = useState(1);
  const [reserveNote, setReserveNote] = useState('');
  const [formError, setFormError] = useState('');

  // Check-out payment method
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');

  const floors = useMemo(() => {
    const unique = Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b);
    return unique;
  }, [rooms]);

  const statusCounts = useMemo(() => {
    const byFloor =
      floorFilter === 'all' ? rooms : rooms.filter((r) => r.floor === floorFilter);
    return {
      all: byFloor.length,
      available: byFloor.filter((r) => r.status === 'available').length,
      occupied: byFloor.filter((r) => r.status === 'occupied').length,
      reserved: byFloor.filter((r) => r.status === 'reserved').length,
      cleaning: byFloor.filter((r) => r.status === 'cleaning').length,
    };
  }, [rooms, floorFilter]);

  const filteredRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (floorFilter !== 'all' && r.floor !== floorFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return true;
    });
  }, [rooms, floorFilter, statusFilter]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  const openRoomModal = (room: Room) => {
    setSelectedRoomId(room.id);
    setFormError('');
    setPaymentMethod('cash');

    if (room.status === 'available') {
      setModalMode('checkin');
      setGuestName('');
      setPhone('');
      setCccd('');
      setGuestCount(2);
      setNights(1);
      setReserveNote('');
    } else if (room.status === 'reserved' && room.reservation) {
      setModalMode('checkin');
      setGuestName(room.reservation.guestName);
      setPhone(room.reservation.phone);
      setCccd(room.reservation.cccd || '');
      setGuestCount(room.reservation.guestCount);
      setNights(room.reservation.nights);
      setReserveNote(room.reservation.note || '');
    }
  };

  const closeModal = () => {
    setSelectedRoomId(null);
    setFormError('');
  };

  const handleCheckInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) return;

    if (!guestName.trim()) {
      setFormError('Vui lòng nhập họ và tên khách hàng.');
      return;
    }
    if (!phone.trim()) {
      setFormError('Vui lòng nhập số điện thoại liên hệ.');
      return;
    }
    if (modalMode === 'checkin' && !cccd.trim()) {
      setFormError('Vui lòng nhập số CCCD / Hộ chiếu khi nhận phòng.');
      return;
    }

    if (modalMode === 'checkin') {
      onCheckIn(selectedRoom.id, {
        guestName,
        phone,
        cccd,
        guestCount,
        nights,
      });
      onShowToast(
        'success',
        `Đã check-in Phòng ${selectedRoom.number}`,
        `Khách ${guestName.trim()} · ${nights} đêm lưu trú`
      );
    } else {
      onReserve(selectedRoom.id, {
        guestName: guestName.trim(),
        phone: phone.trim(),
        cccd: cccd.trim() || undefined,
        guestCount,
        nights,
        note: reserveNote.trim() || undefined,
      });
      onShowToast(
        'info',
        `Đã giữ đặt trước Phòng ${selectedRoom.number}`,
        `Khách ${guestName.trim()}`
      );
    }
    closeModal();
  };

  const handleCancelReservation = () => {
    if (!selectedRoom) return;
    onCancelReservation(selectedRoom.id);
    onShowToast('info', `Đã hủy đặt trước Phòng ${selectedRoom.number}`, 'Phòng đã chuyển về trạng thái Trống.');
    closeModal();
  };

  const handleCheckOutSubmit = async () => {
    if (!selectedRoom) return;
    const roomNumber = selectedRoom.number;
    const invoice = await onCheckOut(selectedRoom.id, paymentMethod);
    closeModal();
    if (invoice) {
      onShowToast(
        'success',
        `Thanh toán & Check-out Phòng ${roomNumber} thành công`,
        `Hóa đơn ${invoice.code} · ${formatVND(invoice.totalAmount)} · Phòng chuyển sang Đang dọn dẹp.`
      );
      onOpenInvoice(invoice);
    }
  };

  const handleCleaningDone = () => {
    if (!selectedRoom) return;
    onCompleteCleaning(selectedRoom.id);
    onShowToast(
      'success',
      `Hoàn tất dọn Phòng ${selectedRoom.number}`,
      'Phòng đã chuyển sang trạng thái Trống và sẵn sàng đón khách.'
    );
    closeModal();
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        {/* Floor filter */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setFloorFilter('all')}
            className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              floorFilter === 'all'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả tầng
          </button>
          {floors.map((floor) => (
            <button
              key={floor}
              type="button"
              onClick={() => setFloorFilter(floor)}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                floorFilter === floor
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tầng {floor}
            </button>
          ))}
        </div>

        {/* Status filter */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { key: 'all', label: 'Tất cả' },
              { key: 'available', label: 'Trống' },
              { key: 'occupied', label: 'Đang ở' },
              { key: 'reserved', label: 'Đã đặt trước' },
              { key: 'cleaning', label: 'Đang dọn dẹp' },
            ] as const
          ).map((item) => {
            const count = statusCounts[item.key];
            const active = statusFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key)}
                className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {item.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Room Cards Grid */}
      {filteredRooms.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <BedDouble className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700">
            Không có phòng nào khớp với bộ lọc hiện tại.
          </p>
          <button
            type="button"
            onClick={() => {
              setFloorFilter('all');
              setStatusFilter('all');
            }}
            className="mt-3 px-4 py-2 text-xs font-medium text-teal-700 bg-teal-50 rounded-lg hover:bg-teal-100 transition-colors"
          >
            Xem tất cả phòng
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredRooms.map((room) => {
            const meta = STATUS_META[room.status];
            const StatusIcon = meta.Icon;
            const restaurantDebt =
              room.stay?.charges.reduce((sum, c) => sum + c.totalAmount, 0) || 0;

            return (
              <button
                key={room.id}
                type="button"
                onClick={() => openRoomModal(room)}
                className={`text-left border rounded-xl p-5 flex flex-col justify-between transition-all duration-150 focus-visible:outline-2 focus-visible:outline-teal-700 ${meta.cardClass}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                        Phòng {room.number}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Tầng {room.floor} · {room.type}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 ${meta.labelClass}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" />
                      {meta.label}
                    </span>
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-slate-100 text-sm">
                    {room.status === 'occupied' && room.stay && (
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-900 truncate">
                          {room.stay.guestName}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {room.stay.nights} đêm · Trả phòng:{' '}
                          {formatDateVN(
                            getExpectedCheckOutDate(
                              room.stay.checkInAt,
                              room.stay.nights
                            ).toISOString()
                          )}
                        </div>
                        {restaurantDebt > 0 && (
                          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 pt-1 tabular-nums">
                            <Utensils className="w-3.5 h-3.5" />
                            Ghi nợ nhà hàng: {formatVND(restaurantDebt)}
                          </div>
                        )}
                      </div>
                    )}

                    {room.status === 'reserved' && room.reservation && (
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-900 truncate">
                          {room.reservation.guestName}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {room.reservation.phone} · {room.reservation.nights} đêm
                        </div>
                      </div>
                    )}

                    {room.status === 'available' && (
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                          {formatVND(room.pricePerNight)}
                          <span className="text-xs font-sans font-normal text-slate-500">
                            {' '}
                            / đêm
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">Sẵn sàng nhận khách</div>
                      </div>
                    )}

                    {room.status === 'cleaning' && (
                      <div className="space-y-1">
                        <div className="font-medium text-slate-700">Đang vệ sinh buồng phòng</div>
                        <div className="text-xs text-slate-500">
                          Bấm để xác nhận hoàn tất dọn dẹp
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-medium text-teal-700">
                  <span>
                    {room.status === 'occupied'
                      ? 'Xem chi tiết & Check-out'
                      : room.status === 'cleaning'
                        ? 'Xác nhận hoàn tất dọn'
                        : 'Check-in nhận phòng'}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {formatVND(room.pricePerNight)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Modal 1: Check-in / Reserve (when room is available or reserved) */}
      <Modal
        open={
          Boolean(selectedRoom) &&
          (selectedRoom?.status === 'available' || selectedRoom?.status === 'reserved')
        }
        onClose={closeModal}
        title={
          selectedRoom
            ? `Phòng ${selectedRoom.number} — ${
                modalMode === 'checkin' ? 'Check-in nhận phòng' : 'Đặt phòng trước'
              }`
            : ''
        }
        subtitle={
          selectedRoom
            ? `Tầng ${selectedRoom.floor} · Hạng ${selectedRoom.type} · ${formatVND(
                selectedRoom.pricePerNight
              )}/đêm`
            : undefined
        }
      >
        {selectedRoom && (
          <form onSubmit={handleCheckInSubmit} className="space-y-4">
            {selectedRoom.status === 'available' && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setModalMode('checkin');
                    setFormError('');
                  }}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                    modalMode === 'checkin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Check-in nhận phòng ngay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalMode('reserve');
                    setFormError('');
                  }}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                    modalMode === 'reserve'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Đặt trước (Giữ phòng)
                </button>
              </div>
            )}

            {selectedRoom.status === 'reserved' && selectedRoom.reservation && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-xs text-amber-900">
                <div className="font-semibold">Thông tin đặt trước hiện tại</div>
                <p className="mt-1">
                  Khách: {selectedRoom.reservation.guestName} · SĐT:{' '}
                  {selectedRoom.reservation.phone}
                  {selectedRoom.reservation.note
                    ? ` · Ghi chú: ${selectedRoom.reservation.note}`
                    : ''}
                </p>
              </div>
            )}

            {formError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
                {formError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Họ và tên khách hàng *
              </label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="VD: Nguyễn Minh Tuấn"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Số điện thoại *
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="VD: 0909 123 456"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Số CCCD / Hộ chiếu {modalMode === 'checkin' ? '*' : '(không bắt buộc)'}
                </label>
                <input
                  type="text"
                  value={cccd}
                  onChange={(e) => setCccd(e.target.value)}
                  placeholder="VD: 079095001234"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Số lượng khách
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={guestCount}
                  onChange={(e) => setGuestCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Số đêm lưu trú dự kiến
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={nights}
                  onChange={(e) => setNights(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            {modalMode === 'reserve' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Ghi chú đặt phòng
                </label>
                <input
                  type="text"
                  value={reserveNote}
                  onChange={(e) => setReserveNote(e.target.value)}
                  placeholder="VD: Khách đến muộn sau 18h"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-slate-600">Tiền phòng tạm tính ({nights} đêm)</span>
              <span className="font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                {formatVND(selectedRoom.pricePerNight * nights)}
              </span>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-3 border-t border-slate-100">
              {selectedRoom.status === 'reserved' ? (
                <button
                  type="button"
                  onClick={handleCancelReservation}
                  className="w-full sm:w-auto min-h-[40px] px-3.5 py-2 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
                >
                  Hủy đặt trước
                </button>
              ) : (
                <div className="hidden sm:block" />
              )}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
                >
                  {modalMode === 'checkin' ? 'Xác nhận Check-in' : 'Lưu đặt phòng'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal 2: Occupied Room Detail & Check-out */}
      <Modal
        open={Boolean(selectedRoom) && selectedRoom?.status === 'occupied'}
        onClose={closeModal}
        title={selectedRoom ? `Chi tiết Phòng ${selectedRoom.number}` : ''}
        subtitle={
          selectedRoom
            ? `Tầng ${selectedRoom.floor} · Hạng ${selectedRoom.type} · Đang có khách ở`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedRoom && selectedRoom.stay && (() => {
          const stay = selectedRoom.stay;
          const roomTotal = stay.nights * selectedRoom.pricePerNight;
          const restaurantTotal = stay.charges.reduce((sum, c) => sum + c.totalAmount, 0);
          const grandTotal = roomTotal + restaurantTotal;

          return (
            <div className="space-y-5">
              {/* Guest Information */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Khách lưu trú</div>
                  <div className="font-semibold text-slate-900 mt-0.5 break-words">{stay.guestName}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Số điện thoại</div>
                  <div className="font-medium text-slate-800 mt-0.5 tabular-nums">
                    {stay.phone}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Số CCCD</div>
                  <div className="font-mono text-xs text-slate-800 mt-1 tabular-nums">
                    {stay.cccd}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Nhận phòng</div>
                  <div className="text-xs font-medium text-slate-800 mt-1 tabular-nums">
                    {formatDateTimeVN(stay.checkInAt)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Số đêm / Khách</div>
                  <div className="text-xs font-medium text-slate-800 mt-1 tabular-nums">
                    {stay.nights} đêm · {stay.guestCount} khách
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Dự kiến check-out</div>
                  <div className="text-xs font-medium text-slate-800 mt-1 tabular-nums">
                    {formatDateVN(
                      getExpectedCheckOutDate(stay.checkInAt, stay.nights).toISOString()
                    )}
                  </div>
                </div>
              </div>

              {/* Room Fee */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">Tiền phòng tạm tính</h4>
                <div className="flex items-center justify-between px-4 py-3 border border-slate-200 rounded-lg text-sm">
                  <span className="text-slate-700">
                    {stay.nights} đêm ×{' '}
                    <span className="font-mono tabular-nums">
                      {formatVND(selectedRoom.pricePerNight)}
                    </span>
                  </span>
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {formatVND(roomTotal)}
                  </span>
                </div>
              </div>

              {/* Restaurant Charges */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-slate-500">
                    Hóa đơn ăn uống ghi nợ vào phòng ({stay.charges.length})
                  </h4>
                  {restaurantTotal > 0 && (
                    <span className="text-xs font-semibold text-amber-700 font-mono tabular-nums">
                      {formatVND(restaurantTotal)}
                    </span>
                  )}
                </div>

                {stay.charges.length === 0 ? (
                  <div className="border border-dashed border-slate-200 rounded-lg p-4 text-center text-xs text-slate-500">
                    Chưa có hóa đơn ăn uống nào từ nhà hàng ghi nợ vào phòng này.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                    {stay.charges.map((charge) => (
                      <div
                        key={charge.id}
                        className="border border-slate-200 rounded-lg overflow-hidden"
                      >
                        <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs">
                          <span className="font-semibold text-slate-800">
                            {charge.tableName} · {formatDateTimeVN(charge.chargedAt)}
                          </span>
                          <span className="font-semibold text-slate-900 font-mono tabular-nums">
                            {formatVND(charge.totalAmount)}
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {charge.items.map((item) => (
                            <div
                              key={item.menuItemId}
                              className="flex items-center justify-between px-3.5 py-2 text-xs text-slate-700"
                            >
                              <span>
                                {item.name} × {item.quantity}
                              </span>
                              <span className="font-mono tabular-nums">
                                {formatVND(item.price * item.quantity)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment Method & Total */}
              <div className="border-t border-slate-200 pt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-2">
                    Hình thức thanh toán
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cash')}
                      className={`min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap ${
                        paymentMethod === 'cash'
                          ? 'bg-teal-50 border-teal-700 text-teal-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Wallet className="w-4 h-4 shrink-0" />
                      Tiền mặt
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('transfer')}
                      className={`min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap ${
                        paymentMethod === 'transfer'
                          ? 'bg-teal-50 border-teal-700 text-teal-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <CreditCard className="w-4 h-4 shrink-0" />
                      Chuyển khoản (QR)
                    </button>
                  </div>
                </div>

                {paymentMethod === 'transfer' && (
                  <BankTransferQR
                    amount={grandTotal}
                    transferNote={`TT PHONG ${selectedRoom.number} ${stay.guestName}`}
                  />
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-900 text-white rounded-xl px-4 py-3.5 sm:px-5 sm:py-4">
                  <div>
                    <div className="text-xs text-slate-300">Tổng tiền thanh toán</div>
                    <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                      Phòng <span className="whitespace-nowrap">{formatVND(roomTotal)}</span> + Nhà hàng{' '}
                      <span className="whitespace-nowrap">{formatVND(restaurantTotal)}</span>
                    </div>
                  </div>
                  <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-teal-300 whitespace-nowrap">
                    {formatVND(grandTotal)}
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="w-full sm:w-auto min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckOutSubmit}
                    className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
                  >
                    Check-out &amp; Thanh toán
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Modal 3: Cleaning Confirmation */}
      <Modal
        open={Boolean(selectedRoom) && selectedRoom?.status === 'cleaning'}
        onClose={closeModal}
        title={selectedRoom ? `Phòng ${selectedRoom.number} — Đang dọn dẹp` : ''}
        subtitle={
          selectedRoom ? `Tầng ${selectedRoom.floor} · Hạng ${selectedRoom.type}` : undefined
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            Xác nhận bộ phận buồng phòng đã vệ sinh, thay ga gối và kiểm tra đầy đủ trang thiết
            bị cho <span className="font-semibold text-slate-900">Phòng {selectedRoom?.number}</span>?
          </p>
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={closeModal}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Để sau
            </button>
            <button
              type="button"
              onClick={handleCleaningDone}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              Hoàn tất dọn phòng
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
