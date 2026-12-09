import React, { useEffect, useMemo, useState } from 'react';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  createSecondaryAuthContext,
  db,
  handleFirestoreError,
  OperationType,
} from '../../firebase';
import { UserInvite, UserPermissions, UserProfile, UserRole } from '../../types';
import {
  createCustomAuthUserByAdmin,
  deleteCustomAuthArtifacts,
  isOperationNotAllowedError,
} from '../../utils/customAuth';
import {
  getDefaultPermissionsForRole,
  getFirebaseAuthErrorMessageVN,
  PERMISSION_DEFINITIONS,
} from '../../utils/permissions';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';

interface UsersManagementViewProps {
  currentUserProfile: UserProfile;
  onShowToast: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

export const UsersManagementView: React.FC<UsersManagementViewProps> = ({
  currentUserProfile,
  onShowToast,
}) => {
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [invitesList, setInvitesList] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Add / Invite Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [createMode, setCreateMode] = useState<'invite' | 'direct'>('invite');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('staff');
  const [newPermissions, setNewPermissions] = useState<UserPermissions>(
    getDefaultPermissionsForRole('staff')
  );
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Confirm delete state
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'user' | 'invite';
    id: string;
    label: string;
  } | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    let cancelled = false;
    const captureErr = (err: unknown, path: string) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (!cancelled) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    };

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(100)),
      (snap) => {
        const list: UserProfile[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              uid: String(data.uid || d.id),
              email: String(data.email || ''),
              displayName: String(data.displayName || 'Thành viên'),
              ...(data.photoURL ? { photoURL: String(data.photoURL) } : {}),
              role: data.role === 'admin' ? 'admin' : 'staff',
              isActive: data.isActive !== false,
              permissions: {
                viewDashboard: Boolean(data.permissions?.viewDashboard),
                manageRooms: Boolean(data.permissions?.manageRooms),
                managePos: Boolean(data.permissions?.managePos),
                manageCatalog: Boolean(data.permissions?.manageCatalog),
                manageInventory: Boolean(data.permissions?.manageInventory),
                viewInvoices: Boolean(data.permissions?.viewInvoices),
                manageInvoices: Boolean(data.permissions?.manageInvoices),
                resetData: Boolean(data.permissions?.resetData),
              },
              authType: data.authType === 'custom' ? 'custom' : 'firebase',
              ...(data.passwordHash ? { passwordHash: String(data.passwordHash) } : {}),
            } as UserProfile;
          })
          .sort((a, b) => {
            if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
            return a.displayName.localeCompare(b.displayName, 'vi');
          });
        setUsersList(list);
        setLoading(false);
      },
      (err) => captureErr(err, 'users')
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'invites'), limit(100)),
      (snap) => {
        const list: UserInvite[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            email: String(data.email || d.id),
            displayName: String(data.displayName || ''),
            role: data.role === 'admin' ? 'admin' : 'staff',
            isActive: data.isActive !== false,
            permissions: {
              viewDashboard: Boolean(data.permissions?.viewDashboard),
              manageRooms: Boolean(data.permissions?.manageRooms),
              managePos: Boolean(data.permissions?.managePos),
              manageCatalog: Boolean(data.permissions?.manageCatalog),
              manageInventory: Boolean(data.permissions?.manageInventory),
              viewInvoices: Boolean(data.permissions?.viewInvoices),
              manageInvoices: Boolean(data.permissions?.manageInvoices),
              resetData: Boolean(data.permissions?.resetData),
            },
          };
        });
        setInvitesList(list);
      },
      (err) => captureErr(err, 'invites')
    );

    return () => {
      cancelled = true;
      unsubUsers();
      unsubInvites();
    };
  }, []);

  const stats = useMemo(() => {
    const admins = usersList.filter((u) => u.role === 'admin').length;
    const staff = usersList.filter((u) => u.role === 'staff').length;
    const locked = usersList.filter((u) => !u.isActive).length;
    return { total: usersList.length, admins, staff, locked };
  }, [usersList]);

  const handleRoleChange = async (target: UserProfile, nextRole: UserRole) => {
    if (target.uid === currentUserProfile.uid && nextRole !== 'admin') {
      onShowToast(
        'warning',
        'Không thể hạ quyền chính mình',
        'Bạn không thể tự chuyển tài khoản Quản lý đang đăng nhập sang Nhân viên.'
      );
      return;
    }

    const nextPerms = getDefaultPermissionsForRole(nextRole);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        permissions: nextPerms,
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        'success',
        `Đã đổi vai trò của ${target.displayName}`,
        nextRole === 'admin' ? 'Vai trò mới: Quản lý' : 'Vai trò mới: Nhân viên'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleToggleActive = async (target: UserProfile) => {
    if (target.uid === currentUserProfile.uid) {
      onShowToast(
        'warning',
        'Không thể tự khóa tài khoản',
        'Bạn không thể khóa tài khoản đang đăng nhập.'
      );
      return;
    }

    const nextActive = !target.isActive;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        isActive: nextActive,
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        nextActive ? 'success' : 'warning',
        nextActive
          ? `Đã mở khóa tài khoản ${target.displayName}`
          : `Đã khóa tài khoản ${target.displayName}`,
        nextActive ? 'Nhân viên có thể đăng nhập lại bình thường.' : 'Nhân viên sẽ bị chặn truy cập ngay lập tức.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleTogglePermission = async (
    target: UserProfile,
    permKey: keyof UserPermissions
  ) => {
    if (target.role === 'admin') {
      onShowToast(
        'info',
        'Quản lý luôn có toàn quyền',
        'Để giới hạn quyền chi tiết, hãy chuyển vai trò sang Nhân viên trước.'
      );
      return;
    }

    const nextPermissions: UserPermissions = {
      ...target.permissions,
      [permKey]: !target.permissions[permKey],
    };

    try {
      await updateDoc(doc(db, 'users', target.uid), {
        permissions: nextPermissions,
        updatedAt: serverTimestamp(),
      });
      onShowToast(
        'success',
        `Đã cập nhật quyền cho ${target.displayName}`,
        'Giao diện và menu của tài khoản đã tự động đồng bộ.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const openAddModal = () => {
    setCreateMode('invite');
    setNewName('');
    setNewEmail('');
    setNewPassword('');
    setNewRole('staff');
    setNewPermissions(getDefaultPermissionsForRole('staff'));
    setFormError('');
    setAddModalOpen(true);
  };

  const handleCreateOrInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const normalizedEmail = newEmail.trim().toLowerCase();
    const trimmedName = newName.trim();

    if (!trimmedName) {
      setFormError('Vui lòng nhập họ và tên.');
      return;
    }
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setFormError('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (usersList.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      setFormError('Email này đã có tài khoản trong hệ thống.');
      return;
    }
    if (createMode === 'direct' && newPassword.length < 6) {
      setFormError('Mật khẩu phải có tối thiểu 6 ký tự.');
      return;
    }

    setSubmitting(true);
    try {
      if (createMode === 'invite') {
        await setDoc(doc(db, 'invites', normalizedEmail), {
          email: normalizedEmail,
          displayName: trimmedName.slice(0, 120),
          role: newRole,
          isActive: true,
          permissions: newPermissions,
          createdBy: currentUserProfile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onShowToast(
          'success',
          `Đã gửi lời mời cho ${trimmedName}`,
          `Khi ${normalizedEmail} đăng nhập bằng Google, hệ thống sẽ gán đúng vai trò và quyền đã chọn.`
        );
        setAddModalOpen(false);
      } else {
        const ctx = createSecondaryAuthContext();
        try {
          const cred = await createUserWithEmailAndPassword(
            ctx.secondaryAuth,
            normalizedEmail,
            newPassword
          );
          await updateProfile(cred.user, { displayName: trimmedName.slice(0, 120) });

          await setDoc(doc(db, 'users', cred.user.uid), {
            uid: cred.user.uid,
            email: normalizedEmail.slice(0, 200),
            displayName: trimmedName.slice(0, 120),
            role: newRole,
            isActive: true,
            permissions: newPermissions,
            authType: 'firebase',
            createdBy: currentUserProfile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          onShowToast(
            'success',
            `Đã tạo tài khoản cho ${trimmedName}`,
            `${normalizedEmail} có thể đăng nhập ngay bằng Email & Mật khẩu.`
          );
          setAddModalOpen(false);
        } catch (authErr) {
          if (isOperationNotAllowedError(authErr)) {
            try {
              await createCustomAuthUserByAdmin({
                email: normalizedEmail,
                password: newPassword,
                displayName: trimmedName,
                role: newRole,
                permissions: newPermissions,
                createdByUid: currentUserProfile.uid,
              });
              onShowToast(
                'success',
                `Đã tạo tài khoản cho ${trimmedName}`,
                `${normalizedEmail} đã sẵn sàng đăng nhập ngay bằng Email & Mật khẩu.`
              );
              setAddModalOpen(false);
            } catch (customErr) {
              setFormError(
                customErr instanceof Error
                  ? customErr.message
                  : 'Không thể tạo tài khoản mới. Vui lòng thử lại.'
              );
            }
          } else {
            setFormError(getFirebaseAuthErrorMessageVN(authErr));
          }
        } finally {
          await ctx.cleanup();
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'users');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.kind === 'user') {
        const targetUser = usersList.find((u) => u.uid === confirmDelete.id);
        await deleteDoc(doc(db, 'users', confirmDelete.id));
        if (targetUser?.authType === 'custom') {
          await deleteCustomAuthArtifacts(targetUser.email, targetUser.passwordHash);
        }
        onShowToast('info', `Đã xóa hồ sơ tài khoản ${confirmDelete.label}`);
      } else {
        await deleteDoc(doc(db, 'invites', confirmDelete.id));
        onShowToast('info', `Đã thu hồi lời mời ${confirmDelete.label}`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, confirmDelete.kind);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Stats & Add Button */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-4 sm:gap-6 text-sm">
          <div>
            <div className="text-xs text-slate-500">Tổng tài khoản</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">
              {stats.total}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 hidden sm:block" />
          <div>
            <div className="text-xs text-slate-500">Quản lý</div>
            <div className="text-xl font-bold text-teal-700 font-mono tabular-nums">
              {stats.admins}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Nhân viên</div>
            <div className="text-xl font-bold text-slate-800 font-mono tabular-nums">
              {stats.staff}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Đang khóa</div>
            <div className="text-xl font-bold text-red-600 font-mono tabular-nums">
              {stats.locked}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="w-full lg:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4 shrink-0" />
          Thêm / Mời tài khoản nhân viên
        </button>
      </div>

      {/* Users List */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            Đang tải danh sách tài khoản...
          </div>
        ) : usersList.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">Chưa có tài khoản nào.</p>
          </div>
        ) : (
          usersList.map((u) => {
            const isSelf = u.uid === currentUserProfile.uid;
            const isExpanded = expandedUserId === u.uid;
            const enabledCount =
              u.role === 'admin'
                ? PERMISSION_DEFINITIONS.length
                : PERMISSION_DEFINITIONS.filter((p) => u.permissions[p.key]).length;

            return (
              <div
                key={u.uid}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* User Identity */}
                  <div className="flex items-center gap-3.5 min-w-0">
                    {u.photoURL ? (
                      <img
                        src={u.photoURL}
                        alt={u.displayName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-teal-50 border border-teal-200 text-teal-800 font-bold text-sm flex items-center justify-center shrink-0">
                        {u.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {u.displayName}
                        </span>
                        {isSelf && (
                          <span className="text-[11px] font-medium text-teal-700">
                            · Đang đăng nhập
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{u.email}</div>
                    </div>
                  </div>

                  {/* Controls: Role, Active Status, Permissions Drawer, Delete */}
                  <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
                    <select
                      value={u.role}
                      disabled={isSelf}
                      onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                      aria-label={`Vai trò của ${u.displayName}`}
                      className="min-h-[40px] px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800 disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:border-teal-700"
                    >
                      <option value="admin">Quản lý</option>
                      <option value="staff">Nhân viên</option>
                    </select>

                    <button
                      type="button"
                      disabled={isSelf}
                      onClick={() => handleToggleActive(u)}
                      className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-50 ${
                        u.isActive
                          ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                          : 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
                      }`}
                    >
                      {u.isActive ? (
                        <>
                          <Unlock className="w-3.5 h-3.5 shrink-0" />
                          Đang hoạt động
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          Đã khóa
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpandedUserId(isExpanded ? null : u.uid)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap tabular-nums"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                      Phân quyền ({enabledCount}/{PERMISSION_DEFINITIONS.length})
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>

                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({
                            kind: 'user',
                            id: u.uid,
                            label: u.displayName,
                          })
                        }
                        title="Xóa tài khoản"
                        aria-label={`Xóa tài khoản ${u.displayName}`}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Granular Permission Checkboxes */}
                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-4 bg-slate-50 border-t border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Quyền chi tiết cho {u.displayName}
                      </span>
                      {u.role === 'admin' && (
                        <span className="text-xs text-teal-700 font-medium">
                          Vai trò Quản lý mặc định có toàn quyền truy cập
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {PERMISSION_DEFINITIONS.map((perm) => {
                        const checked =
                          u.role === 'admin' ? true : Boolean(u.permissions[perm.key]);
                        return (
                          <button
                            key={perm.key}
                            type="button"
                            disabled={u.role === 'admin'}
                            onClick={() => handleTogglePermission(u, perm.key)}
                            className={`text-left p-3 rounded-lg border flex items-start gap-3 transition-colors ${
                              checked
                                ? 'bg-white border-teal-300'
                                : 'bg-white/70 border-slate-200 opacity-75 hover:opacity-100'
                            } disabled:cursor-default`}
                          >
                            <div
                              className={`w-4.5 h-4.5 rounded flex items-center justify-center shrink-0 mt-0.5 border ${
                                checked
                                  ? 'bg-teal-700 border-teal-700 text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900">
                                {perm.label}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                {perm.description}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Pending Invites */}
      {invitesList.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Mail className="w-4 h-4 text-teal-700 shrink-0" />
              <span>Lời mời đang chờ kích hoạt ({invitesList.length})</span>
            </div>
            <span className="text-[11px] text-slate-500">
              Tự động áp dụng khi người dùng đăng nhập bằng Google lần đầu
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {invitesList.map((inv) => (
              <div
                key={inv.id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">
                    {inv.displayName} · <span className="text-slate-500">{inv.email}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Vai trò dự kiến: {inv.role === 'admin' ? 'Quản lý' : 'Nhân viên'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({
                      kind: 'invite',
                      id: inv.id,
                      label: inv.email,
                    })
                  }
                  className="w-full sm:w-auto min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
                >
                  Thu hồi
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Create / Invite Employee */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Thêm / Mời tài khoản nhân viên"
        subtitle="Thiết lập vai trò và quyền chi tiết trước khi nhân viên sử dụng hệ thống"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateOrInvite} className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setCreateMode('invite');
                setFormError('');
              }}
              className={`min-h-[40px] px-2 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate ${
                createMode === 'invite'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mời theo Email (Google)
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateMode('direct');
                setFormError('');
              }}
              className={`min-h-[40px] px-2 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate ${
                createMode === 'direct'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tạo ngay Email &amp; Mật khẩu
            </button>
          </div>

          {formError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5 leading-relaxed">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Họ và tên *
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="VD: Trần Thị Mai"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Vai trò mặc định
              </label>
              <select
                value={newRole}
                onChange={(e) => {
                  const role = e.target.value as UserRole;
                  setNewRole(role);
                  setNewPermissions(getDefaultPermissionsForRole(role));
                }}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="staff">Nhân viên</option>
                <option value="admin">Quản lý</option>
              </select>
            </div>
          </div>

          <div className={createMode === 'direct' ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : ''}>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Email *
              </label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="nhanvien@annhien.vn"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            {createMode === 'direct' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Mật khẩu đăng nhập *
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            )}
          </div>

          {/* Permissions Matrix */}
          <div className="space-y-2 pt-1">
            <label className="block text-xs font-semibold text-slate-700">
              Quyền truy cập chi tiết
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
              {PERMISSION_DEFINITIONS.map((perm) => {
                const checked = newRole === 'admin' ? true : newPermissions[perm.key];
                return (
                  <button
                    key={perm.key}
                    type="button"
                    disabled={newRole === 'admin'}
                    onClick={() =>
                      setNewPermissions((prev) => ({
                        ...prev,
                        [perm.key]: !prev[perm.key],
                      }))
                    }
                    className={`text-left px-3 py-2.5 rounded-lg border flex items-center gap-2.5 text-xs transition-colors ${
                      checked
                        ? 'bg-teal-50/50 border-teal-300 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </div>
                    <span className="font-medium leading-tight">{perm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {submitting
                ? 'Đang xử lý...'
                : createMode === 'invite'
                  ? 'Lưu lời mời'
                  : 'Tạo tài khoản'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete */}
      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa"
        message={
          confirmDelete?.kind === 'user'
            ? `Bạn có chắc chắn muốn xóa hồ sơ quyền của "${confirmDelete.label}" khỏi hệ thống?`
            : `Bạn có chắc chắn muốn thu hồi lời mời đối với "${confirmDelete?.label || ''}"?`
        }
        confirmLabel="Xác nhận xóa"
        variant="danger"
      />
    </div>
  );
};
