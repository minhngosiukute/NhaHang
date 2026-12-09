import { UserPermissions, UserProfile, UserRole } from '../types';

export const DEFAULT_ADMIN_PERMISSIONS: UserPermissions = {
  viewDashboard: true,
  manageRooms: true,
  managePos: true,
  manageCatalog: true,
  manageInventory: true,
  viewInvoices: true,
  manageInvoices: true,
  resetData: true,
};

export const DEFAULT_STAFF_PERMISSIONS: UserPermissions = {
  viewDashboard: false,
  manageRooms: true,
  managePos: true,
  manageCatalog: false,
  manageInventory: false,
  viewInvoices: true,
  manageInvoices: false,
  resetData: false,
};

export const PERMISSION_DEFINITIONS: {
  key: keyof UserPermissions;
  label: string;
  description: string;
}[] = [
  {
    key: 'viewDashboard',
    label: 'Xem Tổng quan & Doanh thu',
    description: 'Xem thống kê doanh thu ngày, biểu đồ 7 ngày và hoạt động gần nhất',
  },
  {
    key: 'manageRooms',
    label: 'Quản lý Phòng (Check-in / Check-out)',
    description: 'Nhận phòng, đặt trước, check-out thanh toán và xác nhận dọn phòng',
  },
  {
    key: 'managePos',
    label: 'Bàn & Gọi món',
    description: 'Gọi món tại bàn, thanh toán tại bàn và ghi nợ về phòng đang ở',
  },
  {
    key: 'manageCatalog',
    label: 'Thêm/Sửa/Xóa Danh mục & Thực đơn',
    description: 'Quản lý danh sách phòng nghỉ, bảng giá và món ăn nhà hàng',
  },
  {
    key: 'manageInventory',
    label: 'Quản lý Kho & Nguyên liệu',
    description: 'Quản lý nguyên liệu, nguồn cung cấp và lập phiếu nhập xuất kho',
  },
  {
    key: 'viewInvoices',
    label: 'Xem Lịch sử Hóa đơn',
    description: 'Tra cứu, xem chi tiết, tải file và in hóa đơn đã thanh toán',
  },
  {
    key: 'manageInvoices',
    label: 'Xóa/Chỉnh sửa Hóa đơn',
    description: 'Chỉnh sửa thông tin thanh toán hoặc xóa hóa đơn khỏi lịch sử',
  },
  {
    key: 'resetData',
    label: 'Khôi phục dữ liệu mẫu',
    description: 'Đặt lại toàn bộ dữ liệu phòng, bàn và thực đơn về mặc định',
  },
];

export function getDefaultPermissionsForRole(role: UserRole): UserPermissions {
  return role === 'admin'
    ? { ...DEFAULT_ADMIN_PERMISSIONS }
    : { ...DEFAULT_STAFF_PERMISSIONS };
}

export function hasUserPermission(
  profile: UserProfile | null,
  key: keyof UserPermissions
): boolean {
  if (!profile || !profile.isActive) return false;
  if (profile.role === 'admin') return true;
  return Boolean(profile.permissions?.[key]);
}

export function getFirebaseAuthErrorMessageVN(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const message = error instanceof Error ? error.message : String(error);

  if (code.includes('invalid-credential') || code.includes('wrong-password')) {
    return 'Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.';
  }
  if (code.includes('user-not-found')) {
    return 'Không tìm thấy tài khoản với địa chỉ email này.';
  }
  if (code.includes('email-already-in-use')) {
    return 'Email này đã được đăng ký tài khoản trước đó.';
  }
  if (code.includes('weak-password')) {
    return 'Mật khẩu quá yếu. Vui lòng nhập tối thiểu 6 ký tự.';
  }
  if (code.includes('invalid-email')) {
    return 'Địa chỉ email không hợp lệ.';
  }
  if (code.includes('too-many-requests')) {
    return 'Thao tác quá nhiều lần liên tiếp. Vui lòng thử lại sau ít phút.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Đăng nhập bằng Email/Mật khẩu chưa được bật trong Firebase Console (Authentication > Sign-in method). Vui lòng bật hoặc sử dụng Đăng nhập bằng Google.';
  }
  if (code.includes('popup-blocked')) {
    return 'Trình duyệt đang chặn cửa sổ bật lên. Vui lòng cho phép popup để đăng nhập Google.';
  }
  if (code.includes('network-request-failed')) {
    return 'Lỗi kết nối mạng. Vui lòng kiểm tra đường truyền và thử lại.';
  }
  if (message.includes('popup-closed-by-user')) {
    return '';
  }
  return 'Đăng nhập không thành công. Vui lòng thử lại.';
}
