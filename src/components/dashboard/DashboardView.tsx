import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BedDouble,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  UtensilsCrossed,
} from 'lucide-react';
import { ActivityLog, HospitalityState, Invoice, NavSection } from '../../types';
import {
  addDays,
  formatShortVND,
  formatTimeVN,
  formatVND,
  getDateKey,
  getLocalDateKeyFromValue,
  parseDateSafe,
} from '../../utils/format';
import { getStayCheckOutDeadline } from '../../utils/hotelRules';

interface DashboardViewProps {
  state: HospitalityState;
  onNavigate: (section: NavSection) => void;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function buildInvoiceActivityEntry(inv: Invoice): ActivityLog {
  const methodLabel = inv.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản';
  const title =
    inv.source === 'restaurant'
      ? `Thanh toán tại bàn · ${inv.customerOrTable}`
      : inv.roomNumber
        ? `Check-out Phòng ${inv.roomNumber} · ${inv.customerOrTable}`
        : `Thanh toán hóa đơn · ${inv.customerOrTable}`;

  return {
    id: `inv_act_${inv.id}`,
    type: inv.source === 'restaurant' ? 'table_pay' : 'checkout',
    title,
    subtitle: `${methodLabel} · ${inv.code}`,
    amount: inv.totalAmount,
    createdAt: inv.paidAt,
  };
}

function doesActivityRepresentInvoice(act: ActivityLog, inv: Invoice): boolean {
  const codeLower = inv.code.trim().toLowerCase();
  if (
    codeLower &&
    (act.subtitle.toLowerCase().includes(codeLower) ||
      act.title.toLowerCase().includes(codeLower))
  ) {
    return true;
  }

  const expectedType: ActivityLog['type'] =
    inv.source === 'restaurant' ? 'table_pay' : 'checkout';
  if (act.type !== expectedType) return false;
  if (typeof act.amount !== 'number' || Math.round(act.amount) !== Math.round(inv.totalAmount)) {
    return false;
  }

  const actMs = parseDateSafe(act.createdAt)?.getTime();
  const invMs = parseDateSafe(inv.paidAt)?.getTime();
  if (actMs === undefined || invMs === undefined || Math.abs(actMs - invMs) > 120_000) {
    return false;
  }

  const titleLower = act.title.toLowerCase();
  const customerMatch =
    inv.customerOrTable.trim().length > 0 &&
    titleLower.includes(inv.customerOrTable.trim().toLowerCase());
  const roomMatch =
    Boolean(inv.roomNumber?.trim()) &&
    titleLower.includes(inv.roomNumber!.trim().toLowerCase());

  return customerMatch || roomMatch;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ state, onNavigate }) => {
  const todayKey = getDateKey(new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getDateKey(new Date()));
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);

  const selectedDate = useMemo(() => parseDateKeyLocal(selectedDateKey), [selectedDateKey]);
  const isToday = selectedDateKey === todayKey;

  const selectedDateLabel = useMemo(() => {
    const formatted = new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(selectedDate);
    return isToday ? `Hôm nay · ${formatted}` : formatted;
  }, [selectedDate, isToday]);

  const selectedShortDate = useMemo(
    () =>
      new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(selectedDate),
    [selectedDate]
  );

  const stats = useMemo(() => {
    const selectedInvoices = state.invoices.filter(
      (inv) => getLocalDateKeyFromValue(inv.paidAt) === selectedDateKey
    );
    const dayRevenue = selectedInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
    const dayHotelRevenue = selectedInvoices.reduce(
      (sum, inv) => sum + inv.roomAmount + (inv.surchargeAmount ?? 0),
      0
    );
    const dayRestaurantRevenue = selectedInvoices.reduce(
      (sum, inv) => sum + inv.restaurantAmount,
      0
    );

    const totalRooms = state.rooms.length;
    const occupiedRooms = state.rooms.filter((r) => r.status === 'occupied');
    const availableRooms = state.rooms.filter((r) => r.status === 'available').length;
    const reservedRooms = state.rooms.filter((r) => r.status === 'reserved').length;
    const occupancyRate =
      totalRooms > 0 ? Math.round((occupiedRooms.length / totalRooms) * 100) : 0;

    const totalTables = state.tables.length;
    const servingTables = state.tables.filter((t) => t.status === 'serving');
    const servingSubtotal = servingTables.reduce(
      (sum, t) => sum + t.items.reduce((s, i) => s + i.price * i.quantity, 0),
      0
    );

    const expectedCheckOuts = occupiedRooms.filter((r) => {
      if (!r.stay) return false;
      const expectedKey = getLocalDateKeyFromValue(
        getStayCheckOutDeadline(r.stay, state.hotelRules)
      );
      if (!expectedKey) return false;
      return isToday ? expectedKey <= selectedDateKey : expectedKey === selectedDateKey;
    });

    return {
      invoiceCount: selectedInvoices.length,
      dayRevenue,
      dayHotelRevenue,
      dayRestaurantRevenue,
      totalRooms,
      occupiedCount: occupiedRooms.length,
      availableRooms,
      reservedRooms,
      occupancyRate,
      totalTables,
      servingCount: servingTables.length,
      servingSubtotal,
      expectedCheckOuts,
    };
  }, [state.invoices, state.rooms, state.tables, state.hotelRules, selectedDateKey, isToday]);

  // 7-day comparison data ending on selectedDate
  const chartDays = useMemo(() => {
    const days: {
      dateKey: string;
      label: string;
      fullDate: string;
      hotel: number;
      restaurant: number;
    }[] = [];

    for (let i = 6; i >= 0; i--) {
      const d = addDays(selectedDate, -i);
      const key = getDateKey(d);
      const dayLabel =
        key === todayKey
          ? 'Hôm nay'
          : new Intl.DateTimeFormat('vi-VN', { weekday: 'short' }).format(d);
      const fullDate = new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
      }).format(d);

      const dayInvoices = state.invoices.filter(
        (inv) => getLocalDateKeyFromValue(inv.paidAt) === key
      );

      const hotel = dayInvoices.reduce(
        (s, inv) => s + inv.roomAmount + (inv.surchargeAmount ?? 0),
        0
      );
      const restaurant = dayInvoices.reduce((s, inv) => s + inv.restaurantAmount, 0);

      days.push({
        dateKey: key,
        label: dayLabel,
        fullDate,
        hotel,
        restaurant,
      });
    }
    return days;
  }, [state.invoices, selectedDate, todayKey]);

  const maxChartValue = useMemo(() => {
    const maxVal = Math.max(
      ...chartDays.map((d) => Math.max(d.hotel, d.restaurant)),
      1_000_000
    );
    return Math.ceil(maxVal / 1_000_000) * 1_000_000;
  }, [chartDays]);

  const dayActivities = useMemo(() => {
    const activitiesOnDay = state.activities.filter(
      (act) => getLocalDateKeyFromValue(act.createdAt) === selectedDateKey
    );
    const invoicesOnDay = state.invoices.filter(
      (inv) => getLocalDateKeyFromValue(inv.paidAt) === selectedDateKey
    );

    const matchedActivityIds = new Set<string>();
    const merged: ActivityLog[] = [...activitiesOnDay];

    for (const inv of invoicesOnDay) {
      const matched = activitiesOnDay.find(
        (act) => !matchedActivityIds.has(act.id) && doesActivityRepresentInvoice(act, inv)
      );
      if (matched) {
        matchedActivityIds.add(matched.id);
      } else {
        merged.push(buildInvoiceActivityEntry(inv));
      }
    }

    return merged
      .sort(
        (a, b) =>
          (parseDateSafe(b.createdAt)?.getTime() ?? 0) -
          (parseDateSafe(a.createdAt)?.getTime() ?? 0)
      )
      .slice(0, 5);
  }, [state.activities, state.invoices, selectedDateKey]);

  const shiftDate = (deltaDays: number) => {
    const next = addDays(selectedDate, deltaDays);
    setSelectedDateKey(getDateKey(next));
  };

  return (
    <div className="space-y-6">
      {/* Date Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
            <Calendar className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 capitalize truncate">
              {selectedDateLabel}
            </div>
            <div className="text-xs text-slate-500 truncate">
              Tra cứu doanh thu, check-out dự kiến và hoạt động theo ngày được chọn
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => shiftDate(-1)}
            aria-label="Ngày trước"
            title="Ngày trước"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <input
            type="date"
            value={selectedDateKey}
            onChange={(e) => {
              if (e.target.value) setSelectedDateKey(e.target.value);
            }}
            aria-label="Chọn ngày tra cứu"
            className="flex-1 sm:flex-none min-w-0 min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700 font-mono tabular-nums"
          />

          <button
            type="button"
            onClick={() => shiftDate(1)}
            aria-label="Ngày sau"
            title="Ngày sau"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={isToday}
            onClick={() => setSelectedDateKey(todayKey)}
            className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              isToday
                ? 'bg-teal-50 text-teal-700 border-teal-200 cursor-default'
                : 'bg-teal-700 text-white border-teal-700 hover:bg-teal-800'
            }`}
          >
            Hôm nay
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-500">
              {isToday ? 'Doanh thu hôm nay' : `Doanh thu (${selectedShortDate})`}
            </span>
            <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
              <CircleDollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight whitespace-nowrap">
              {formatVND(stats.dayRevenue)}
            </div>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Phòng: <span className="whitespace-nowrap">{formatShortVND(stats.dayHotelRevenue)}</span> · Nhà hàng:{' '}
              <span className="whitespace-nowrap">{formatShortVND(stats.dayRestaurantRevenue)}</span> · {stats.invoiceCount} hóa đơn
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('rooms')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-slate-300 transition-colors group"
        >
          <div className="flex items-center justify-between w-full gap-2">
            <span className="text-sm font-medium text-slate-500">
              {isToday ? 'Tỷ lệ lấp đầy phòng' : 'Tỷ lệ lấp đầy (hiện tại)'}
            </span>
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center group-hover:bg-teal-50 group-hover:text-teal-700 transition-colors shrink-0">
              <BedDouble className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {stats.occupiedCount}/{stats.totalRooms}
              </span>
              <span className="text-sm font-semibold text-teal-700 tabular-nums">
                ({stats.occupancyRate}%)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {stats.availableRooms} trống · {stats.reservedRooms} đã đặt trước
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-slate-300 transition-colors group"
        >
          <div className="flex items-center justify-between w-full gap-2">
            <span className="text-sm font-medium text-slate-500">
              {isToday ? 'Bàn đang phục vụ' : 'Bàn đang phục vụ (hiện tại)'}
            </span>
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center group-hover:bg-teal-50 group-hover:text-teal-700 transition-colors shrink-0">
              <UtensilsCrossed className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {stats.servingCount}/{stats.totalTables}
              </span>
              <span className="text-sm text-slate-500">bàn</span>
            </div>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Đang tạm tính:{' '}
              <span className="whitespace-nowrap font-medium text-slate-700">
                {formatVND(stats.servingSubtotal)}
              </span>
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('rooms')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-slate-300 transition-colors group"
        >
          <div className="flex items-center justify-between w-full gap-2">
            <span className="text-sm font-medium text-slate-500">
              {isToday
                ? 'Check-out dự kiến hôm nay'
                : `Check-out dự kiến (${selectedShortDate})`}
            </span>
            <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {stats.expectedCheckOuts.length}
              </span>
              <span className="text-sm text-slate-500">lượt phòng</span>
            </div>
            <p className="text-xs text-slate-500 mt-1.5 truncate">
              {stats.expectedCheckOuts.length > 0
                ? `Phòng: ${stats.expectedCheckOuts.map((r) => r.number).join(', ')}`
                : isToday
                  ? 'Không có phòng cần trả hôm nay'
                  : `Không có phòng trả ngày ${selectedShortDate}`}
            </p>
          </div>
        </button>
      </div>

      {/* Main Content Split: 7-Day Chart + Daily Activities */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
        {/* 7-day Bar Chart */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {isToday
                  ? 'So sánh doanh thu Khách sạn & Nhà hàng (7 ngày gần nhất)'
                  : `So sánh doanh thu Khách sạn & Nhà hàng (7 ngày đến ${selectedShortDate})`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Thống kê hóa đơn đã thanh toán · Bấm vào cột ngày để xem chi tiết ngày đó
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 sm:gap-5 text-xs font-medium text-slate-600 shrink-0">
              <div className="flex items-center gap-2 whitespace-nowrap">
                <span className="w-3 h-3 rounded-sm bg-teal-700 inline-block shrink-0" />
                <span>Khách sạn (Phòng)</span>
              </div>
              <div className="flex items-center gap-2 whitespace-nowrap">
                <span className="w-3 h-3 rounded-sm bg-amber-500 inline-block shrink-0" />
                <span>Nhà hàng (Ăn uống)</span>
              </div>
            </div>
          </div>

          <div className="mt-5 sm:mt-6 flex-1 flex flex-col justify-end">
            <div className="relative h-60 sm:h-64 flex items-end gap-1.5 sm:gap-5 pt-6 pb-2 pl-10 sm:pl-12 pr-1 sm:pr-2">
              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const val = maxChartValue * ratio;
                return (
                  <div
                    key={ratio}
                    className="absolute left-0 right-0 flex items-center pointer-events-none"
                    style={{ bottom: `calc(${ratio * 100}% * 0.88 + 24px)` }}
                  >
                    <span className="w-9 sm:w-11 text-right pr-1.5 sm:pr-2 text-[10px] sm:text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {ratio === 0 ? '0' : formatShortVND(val)}
                    </span>
                    <div className="flex-1 border-t border-dashed border-slate-200" />
                  </div>
                );
              })}

              {/* Bars */}
              {chartDays.map((day, idx) => {
                const hotelPct = Math.round((day.hotel / maxChartValue) * 100);
                const restPct = Math.round((day.restaurant / maxChartValue) * 100);
                const isHovered = hoveredDayIndex === idx;
                const isSelectedBar = day.dateKey === selectedDateKey;
                const tooltipPosClass =
                  idx <= 1
                    ? 'left-0'
                    : idx >= 5
                      ? 'right-0'
                      : 'left-1/2 -translate-x-1/2';

                return (
                  <div
                    key={day.dateKey}
                    onClick={() => setSelectedDateKey(day.dateKey)}
                    className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                    onMouseEnter={() => setHoveredDayIndex(idx)}
                    onMouseLeave={() => setHoveredDayIndex(null)}
                  >
                    {/* Tooltip */}
                    {isHovered && (
                      <div
                        className={`absolute -top-2 ${tooltipPosClass} -translate-y-full z-20 w-44 sm:w-48 bg-slate-900 text-white rounded-lg p-3 shadow-lg text-xs pointer-events-none`}
                      >
                        <div className="font-semibold text-slate-100 mb-1.5 pb-1 border-b border-slate-700">
                          {day.label} ({day.fullDate})
                        </div>
                        <div className="flex items-center justify-between gap-2 py-0.5">
                          <span className="text-slate-300">Khách sạn:</span>
                          <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                            {formatVND(day.hotel)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 py-0.5">
                          <span className="text-slate-300">Nhà hàng:</span>
                          <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                            {formatVND(day.restaurant)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1 mt-1 border-t border-slate-700 font-semibold">
                          <span>Tổng:</span>
                          <span className="font-mono tabular-nums text-teal-300 whitespace-nowrap">
                            {formatVND(day.hotel + day.restaurant)}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Pair of bars */}
                    <div
                      className={`w-full h-[88%] flex items-end justify-center gap-0.5 sm:gap-1.5 px-0.5 sm:px-1 rounded-t-lg transition-colors ${
                        isSelectedBar
                          ? 'bg-teal-50/70'
                          : 'group-hover:bg-slate-50/80'
                      }`}
                    >
                      <div
                        className="w-2.5 sm:w-4 md:w-5 bg-teal-700 rounded-t transition-all duration-300"
                        style={{
                          height: day.hotel > 0 ? `${Math.max(hotelPct, 3)}%` : '2px',
                          opacity: day.hotel > 0 ? 1 : 0.25,
                        }}
                      />
                      <div
                        className="w-2.5 sm:w-4 md:w-5 bg-amber-500 rounded-t transition-all duration-300"
                        style={{
                          height: day.restaurant > 0 ? `${Math.max(restPct, 3)}%` : '2px',
                          opacity: day.restaurant > 0 ? 1 : 0.25,
                        }}
                      />
                    </div>

                    {/* X-axis label */}
                    <div className="h-6 flex flex-col items-center justify-center mt-1">
                      <span
                        className={`text-[10px] sm:text-[11px] font-medium whitespace-nowrap ${
                          isSelectedBar ? 'text-teal-700 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        {day.fullDate}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 5 Recent Transactions / Activities for Selected Date */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {isToday ? 'Hoạt động hôm nay' : `Hoạt động ngày ${selectedShortDate}`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                5 giao dịch và thao tác gần nhất trong ngày
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Xem hóa đơn
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {dayActivities.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-10 text-sm text-slate-400 text-center">
              {isToday
                ? 'Chưa có hoạt động nào trong ngày hôm nay.'
                : `Không có hoạt động nào vào ngày ${selectedShortDate}.`}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 mt-2">
              {dayActivities.map((act) => (
                <div key={act.id} className="py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{act.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{act.subtitle}</p>
                  </div>
                  <div className="text-right shrink-0">
                    {typeof act.amount === 'number' && (
                      <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                        {formatVND(act.amount)}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      {formatTimeVN(act.createdAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
