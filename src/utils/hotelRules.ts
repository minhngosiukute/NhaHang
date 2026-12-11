import { HotelRules, RoomStay } from '../types';
import { parseDateSafe } from './format';

export const DEFAULT_HOTEL_RULES: HotelRules = {
  checkInTime: '14:00',
  checkOutTime: '12:00',
  halfDayCutoffTime: '18:00',
  halfDaySurchargePercent: 50,
  lateTier1EndTime: '15:00',
  lateTier1Percent: 30,
  lateTier2EndTime: '18:00',
  lateTier2Percent: 50,
  lateTier3Percent: 100,
};

export function normalizeTimeString(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(value.trim());
  if (!match) return fallback;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return fallback;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function sanitizePercent(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(500, Math.round(num * 100) / 100));
}

export function sanitizeHotelRules(raw?: Partial<HotelRules> | null): HotelRules {
  return {
    checkInTime: normalizeTimeString(raw?.checkInTime, DEFAULT_HOTEL_RULES.checkInTime),
    checkOutTime: normalizeTimeString(raw?.checkOutTime, DEFAULT_HOTEL_RULES.checkOutTime),
    halfDayCutoffTime: normalizeTimeString(
      raw?.halfDayCutoffTime,
      DEFAULT_HOTEL_RULES.halfDayCutoffTime
    ),
    halfDaySurchargePercent: sanitizePercent(
      raw?.halfDaySurchargePercent,
      DEFAULT_HOTEL_RULES.halfDaySurchargePercent
    ),
    lateTier1EndTime: normalizeTimeString(
      raw?.lateTier1EndTime,
      DEFAULT_HOTEL_RULES.lateTier1EndTime
    ),
    lateTier1Percent: sanitizePercent(
      raw?.lateTier1Percent,
      DEFAULT_HOTEL_RULES.lateTier1Percent
    ),
    lateTier2EndTime: normalizeTimeString(
      raw?.lateTier2EndTime,
      DEFAULT_HOTEL_RULES.lateTier2EndTime
    ),
    lateTier2Percent: sanitizePercent(
      raw?.lateTier2Percent,
      DEFAULT_HOTEL_RULES.lateTier2Percent
    ),
    lateTier3Percent: sanitizePercent(
      raw?.lateTier3Percent,
      DEFAULT_HOTEL_RULES.lateTier3Percent
    ),
  };
}

export function parseTimeHM(
  timeStr: string,
  fallbackHour: number,
  fallbackMinute = 0
): { hour: number; minute: number } {
  const normalized = normalizeTimeString(
    timeStr,
    `${String(fallbackHour).padStart(2, '0')}:${String(fallbackMinute).padStart(2, '0')}`
  );
  const [h, m] = normalized.split(':').map(Number);
  return { hour: h, minute: m };
}

function getDateWithTime(baseDay: Date, timeStr: string, fallbackHour: number): Date {
  const { hour, minute } = parseTimeHM(timeStr, fallbackHour, 0);
  return new Date(
    baseDay.getFullYear(),
    baseDay.getMonth(),
    baseDay.getDate(),
    hour,
    minute,
    0,
    0
  );
}

export function getStayCheckOutDeadline(
  stay: Pick<RoomStay, 'checkInAt' | 'nights' | 'halfDayExtended'>,
  rules: HotelRules
): Date {
  const checkInDate = parseDateSafe(stay.checkInAt) ?? new Date();
  const nights = Math.max(1, Math.round(Number(stay.nights) || 1));
  const checkoutDay = new Date(
    checkInDate.getFullYear(),
    checkInDate.getMonth(),
    checkInDate.getDate() + nights
  );
  const cutoffStr = stay.halfDayExtended ? rules.halfDayCutoffTime : rules.checkOutTime;
  return getDateWithTime(checkoutDay, cutoffStr, stay.halfDayExtended ? 18 : 12);
}

export type StayTimingStatusType = 'normal' | 'approaching' | 'overdue';

export interface StayTimingStatus {
  status: StayTimingStatusType;
  deadline: Date;
  cutoffTimeLabel: string;
  remainingMinutes: number;
  overdueHours: number;
  overdueMinutes: number;
  overdueLabel: string;
}

export function getStayTimingStatus(
  stay: Pick<RoomStay, 'checkInAt' | 'nights' | 'halfDayExtended'>,
  rules: HotelRules,
  nowMs = Date.now()
): StayTimingStatus {
  const deadline = getStayCheckOutDeadline(stay, rules);
  const cutoffTimeLabel = stay.halfDayExtended ? rules.halfDayCutoffTime : rules.checkOutTime;
  const diffMs = deadline.getTime() - nowMs;

  if (diffMs <= 0) {
    const overdueMs = nowMs - deadline.getTime();
    const totalOverdueMins = Math.max(1, Math.floor(overdueMs / 60000));
    const overdueHours = Math.floor(totalOverdueMins / 60);
    const overdueMinutes = totalOverdueMins % 60;
    const overdueLabel = `Quá giờ ${overdueHours}g ${overdueMinutes}p`;
    return {
      status: 'overdue',
      deadline,
      cutoffTimeLabel,
      remainingMinutes: 0,
      overdueHours,
      overdueMinutes,
      overdueLabel,
    };
  }

  const remainingMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  if (diffMs <= 30 * 60 * 1000) {
    return {
      status: 'approaching',
      deadline,
      cutoffTimeLabel,
      remainingMinutes,
      overdueHours: 0,
      overdueMinutes: 0,
      overdueLabel: '',
    };
  }

  return {
    status: 'normal',
    deadline,
    cutoffTimeLabel,
    remainingMinutes,
    overdueHours: 0,
    overdueMinutes: 0,
    overdueLabel: '',
  };
}

export interface SuggestedSurcharge {
  amount: number;
  percent: number;
  note: string;
  reason: 'none' | 'half_day' | 'late_tier_1' | 'late_tier_2' | 'late_tier_3';
}

export function getSuggestedSurcharge(
  stay: Pick<RoomStay, 'checkInAt' | 'nights' | 'halfDayExtended'>,
  pricePerNight: number,
  rules: HotelRules,
  nowMs = Date.now()
): SuggestedSurcharge {
  const safePrice = Math.max(0, Number(pricePerNight) || 0);
  const checkInDate = parseDateSafe(stay.checkInAt) ?? new Date();
  const nights = Math.max(1, Math.round(Number(stay.nights) || 1));
  const checkoutDay = new Date(
    checkInDate.getFullYear(),
    checkInDate.getMonth(),
    checkInDate.getDate() + nights
  );

  if (stay.halfDayExtended) {
    const halfDayDeadline = getDateWithTime(checkoutDay, rules.halfDayCutoffTime, 18);
    if (nowMs > halfDayDeadline.getTime()) {
      const pct = Math.max(rules.halfDaySurchargePercent, rules.lateTier3Percent);
      return {
        amount: Math.round((safePrice * pct) / 100),
        percent: pct,
        note: `Quá giờ gia hạn nửa ngày (sau ${rules.halfDayCutoffTime} · ${pct}%)`,
        reason: 'late_tier_3',
      };
    }
    return {
      amount: Math.round((safePrice * rules.halfDaySurchargePercent) / 100),
      percent: rules.halfDaySurchargePercent,
      note: `Gia hạn nửa ngày đến ${rules.halfDayCutoffTime} (${rules.halfDaySurchargePercent}%)`,
      reason: 'half_day',
    };
  }

  const standardOutMs = getDateWithTime(checkoutDay, rules.checkOutTime, 12).getTime();
  if (nowMs <= standardOutMs) {
    return { amount: 0, percent: 0, note: '', reason: 'none' };
  }

  const tier1EndMs = Math.max(
    standardOutMs,
    getDateWithTime(checkoutDay, rules.lateTier1EndTime, 15).getTime()
  );
  const tier2EndMs = Math.max(
    tier1EndMs,
    getDateWithTime(checkoutDay, rules.lateTier2EndTime, 18).getTime()
  );

  if (nowMs <= tier1EndMs) {
    return {
      amount: Math.round((safePrice * rules.lateTier1Percent) / 100),
      percent: rules.lateTier1Percent,
      note: `Trả phòng muộn (${rules.checkOutTime}–${rules.lateTier1EndTime} · ${rules.lateTier1Percent}%)`,
      reason: 'late_tier_1',
    };
  }

  if (nowMs <= tier2EndMs) {
    return {
      amount: Math.round((safePrice * rules.lateTier2Percent) / 100),
      percent: rules.lateTier2Percent,
      note: `Trả phòng muộn (${rules.lateTier1EndTime}–${rules.lateTier2EndTime} · ${rules.lateTier2Percent}%)`,
      reason: 'late_tier_2',
    };
  }

  return {
    amount: Math.round((safePrice * rules.lateTier3Percent) / 100),
    percent: rules.lateTier3Percent,
    note: `Trả phòng muộn (sau ${rules.lateTier2EndTime} · ${rules.lateTier3Percent}%)`,
    reason: 'late_tier_3',
  };
}
