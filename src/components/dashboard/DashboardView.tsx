import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BedDouble,
  CalendarClock,
  CircleDollarSign,
  UtensilsCrossed,
} from 'lucide-react';
import { HospitalityState, NavSection } from '../../types';
import {
  addDays,
  formatShortVND,
  formatTimeVN,
  formatVND,
  getDateKey,
  getExpectedCheckOutDate,
  isSameDay,
} from '../../utils/format';

interface DashboardViewProps {
  state: HospitalityState;
  onNavigate: (section: NavSection) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ state, onNavigate }) => {
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);

  const today = useMemo(() => new Date(), []);

  const stats = useMemo(() => {
    const todayInvoices = state.invoices.filter((inv) => isSameDay(inv.paidAt, today));
    const todayRevenue = todayInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
    const todayHotelRevenue = todayInvoices.reduce((sum, inv) => sum + inv.roomAmount, 0);
    const todayRestaurantRevenue = todayInvoices.reduce(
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
      const expected = getExpectedCheckOutDate(r.stay.checkInAt, r.stay.nights);
      return getDateKey(expected) <= getDateKey(today);
    });

    return {
      todayRevenue,
      todayHotelRevenue,
      todayRestaurantRevenue,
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
  }, [state.invoices, state.rooms, state.tables, today]);

  // 7-day comparison data (Hotel vs Restaurant)
  const chartDays = useMemo(() => {
    const days: {
      dateKey: string;
      label: string;
      fullDate: string;
      hotel: number;
      restaurant: number;
    }[] = [];

    for (let i = 6; i >= 0; i--) {
      const d = addDays(today, -i);
      const key = getDateKey(d);
      const dayLabel =
        i === 0
          ? 'Hôm nay'
          : new Intl.DateTimeFormat('vi-VN', { weekday: 'short' }).format(d);
      const fullDate = new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
      }).format(d);

      const dayInvoices = state.invoices.filter(
        (inv) => getDateKey(new Date(inv.paidAt)) === key
      );

      const hotel = dayInvoices.reduce((s, inv) => s + inv.roomAmount, 0);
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
  }, [state.invoices, today]);

  const maxChartValue = useMemo(() => {
    const maxVal = Math.max(
      ...chartDays.map((d) => Math.max(d.hotel, d.restaurant)),
      1_000_000
    );
    // Round up nicely to nearest million
    return Math.ceil(maxVal / 1_000_000) * 1_000_000;
  }, [chartDays]);

  const recentActivities = useMemo(() => state.activities.slice(0, 5), [state.activities]);

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Doanh thu hôm nay</span>
            <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center">
              <CircleDollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
              {formatVND(stats.todayRevenue)}
            </div>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Phòng: {formatShortVND(stats.todayHotelRevenue)} · Nhà hàng:{' '}
              {formatShortVND(stats.todayRestaurantRevenue)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('rooms')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-slate-300 transition-colors group"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-sm font-medium text-slate-500">Tỷ lệ lấp đầy phòng</span>
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center group-hover:bg-teal-50 group-hover:text-teal-700 transition-colors">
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
          <div className="flex items-center justify-between w-full">
            <span className="text-sm font-medium text-slate-500">Bàn đang phục vụ</span>
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center group-hover:bg-teal-50 group-hover:text-teal-700 transition-colors">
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
              Đang tạm tính: {formatVND(stats.servingSubtotal)}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('rooms')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-slate-300 transition-colors group"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-sm font-medium text-slate-500">Check-out dự kiến hôm nay</span>
            <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-100 text-amber-700 flex items-center justify-center">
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
                : 'Không có phòng cần trả hôm nay'}
            </p>
          </div>
        </button>
      </div>

      {/* Main Content Split: 7-Day Chart + 5 Recent Activities */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* 7-day Bar Chart */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                So sánh doanh thu Khách sạn &amp; Nhà hàng (7 ngày gần nhất)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Thống kê dựa trên các hóa đơn đã thanh toán theo từng ngày
              </p>
            </div>
            <div className="flex items-center gap-5 text-xs font-medium text-slate-600 shrink-0">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm bg-teal-700 inline-block" />
                <span>Khách sạn (Phòng)</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm bg-amber-500 inline-block" />
                <span>Nhà hàng (Ăn uống)</span>
              </div>
            </div>
          </div>

          <div className="mt-6 flex-1 flex flex-col justify-end">
            <div className="relative h-64 flex items-end gap-3 sm:gap-5 pt-6 pb-2 pl-12 pr-2">
              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const val = maxChartValue * ratio;
                return (
                  <div
                    key={ratio}
                    className="absolute left-0 right-0 flex items-center pointer-events-none"
                    style={{ bottom: `calc(${ratio * 100}% * 0.88 + 24px)` }}
                  >
                    <span className="w-11 text-right pr-2 text-[11px] font-mono text-slate-400 tabular-nums">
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

                return (
                  <div
                    key={day.dateKey}
                    className="relative flex-1 h-full flex flex-col justify-end items-center group"
                    onMouseEnter={() => setHoveredDayIndex(idx)}
                    onMouseLeave={() => setHoveredDayIndex(null)}
                  >
                    {/* Tooltip */}
                    {isHovered && (
                      <div className="absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-20 w-48 bg-slate-900 text-white rounded-lg p-3 shadow-lg text-xs pointer-events-none">
                        <div className="font-semibold text-slate-100 mb-1.5 pb-1 border-b border-slate-700">
                          {day.label} ({day.fullDate})
                        </div>
                        <div className="flex items-center justify-between py-0.5">
                          <span className="text-slate-300">Khách sạn:</span>
                          <span className="font-mono tabular-nums font-medium">
                            {formatVND(day.hotel)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-0.5">
                          <span className="text-slate-300">Nhà hàng:</span>
                          <span className="font-mono tabular-nums font-medium">
                            {formatVND(day.restaurant)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1 mt-1 border-t border-slate-700 font-semibold">
                          <span>Tổng:</span>
                          <span className="font-mono tabular-nums text-teal-300">
                            {formatVND(day.hotel + day.restaurant)}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Pair of bars */}
                    <div className="w-full h-[88%] flex items-end justify-center gap-1 sm:gap-1.5 px-1 rounded-t-lg group-hover:bg-slate-50/80 transition-colors">
                      <div
                        className="w-3 sm:w-4 md:w-5 bg-teal-700 rounded-t transition-all duration-300"
                        style={{
                          height: day.hotel > 0 ? `${Math.max(hotelPct, 3)}%` : '2px',
                          opacity: day.hotel > 0 ? 1 : 0.25,
                        }}
                      />
                      <div
                        className="w-3 sm:w-4 md:w-5 bg-amber-500 rounded-t transition-all duration-300"
                        style={{
                          height: day.restaurant > 0 ? `${Math.max(restPct, 3)}%` : '2px',
                          opacity: day.restaurant > 0 ? 1 : 0.25,
                        }}
                      />
                    </div>

                    {/* X-axis label */}
                    <div className="h-6 flex flex-col items-center justify-center mt-1">
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap ${
                          idx === 6 ? 'text-teal-700 font-semibold' : 'text-slate-500'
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

        {/* 5 Recent Transactions / Activities */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Hoạt động gần nhất
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">5 giao dịch và thao tác mới nhất</p>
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

          {recentActivities.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-10 text-sm text-slate-400">
              Chưa có hoạt động nào được ghi nhận.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 mt-2">
              {recentActivities.map((act) => (
                <div key={act.id} className="py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{act.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{act.subtitle}</p>
                  </div>
                  <div className="text-right shrink-0">
                    {typeof act.amount === 'number' && (
                      <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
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
