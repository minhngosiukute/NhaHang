import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Building2, Eye, EyeOff, Loader2, Lock, Mail, User as UserIcon } from 'lucide-react';
import { auth, googleProvider } from '../../firebase';
import { CustomAuthSession } from '../../types';
import {
  isFirebaseAuthUserMissingOrInvalidError,
  isOperationNotAllowedError,
  registerCustomAuthUser,
  signInCustomAuthUser,
} from '../../utils/customAuth';
import { getFirebaseAuthErrorMessageVN } from '../../utils/permissions';

interface LoginViewProps {
  onCustomAuthSuccess: (session: CustomAuthSession) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onCustomAuthSuccess }) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (mode === 'signup' && !displayName.trim()) {
      setErrorMsg('Vui lòng nhập họ và tên.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        try {
          await signInWithEmailAndPassword(auth, trimmedEmail, password);
        } catch (fbErr) {
          if (
            isOperationNotAllowedError(fbErr) ||
            isFirebaseAuthUserMissingOrInvalidError(fbErr)
          ) {
            try {
              const session = await signInCustomAuthUser({
                email: trimmedEmail,
                password,
              });
              onCustomAuthSuccess(session);
              return;
            } catch (customErr) {
              setErrorMsg(
                customErr instanceof Error
                  ? customErr.message
                  : 'Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.'
              );
              return;
            }
          }
          const msg = getFirebaseAuthErrorMessageVN(fbErr);
          if (msg) setErrorMsg(msg);
        }
      } else {
        try {
          const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
          await updateProfile(cred.user, { displayName: displayName.trim() });
        } catch (fbErr) {
          if (isOperationNotAllowedError(fbErr)) {
            try {
              const session = await registerCustomAuthUser({
                email: trimmedEmail,
                password,
                displayName: displayName.trim(),
              });
              onCustomAuthSuccess(session);
              return;
            } catch (customErr) {
              setErrorMsg(
                customErr instanceof Error
                  ? customErr.message
                  : 'Không thể tạo tài khoản mới. Vui lòng thử lại.'
              );
              return;
            }
          }
          const msg = getFirebaseAuthErrorMessageVN(fbErr);
          if (msg) setErrorMsg(msg);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setGoogleSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = getFirebaseAuthErrorMessageVN(err);
      if (msg) setErrorMsg(msg);
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">An Nhiên HMS</h1>
            <p className="text-xs text-slate-500">Hệ thống Quản lý Khách sạn &amp; Nhà hàng</p>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMsg('');
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'signin'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setErrorMsg('');
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'signup'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đăng ký tài khoản mới
          </button>
        </div>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5 leading-relaxed">
            {errorMsg}
          </div>
        )}

        {/* Email & Password Form */}
        <form onSubmit={handleEmailSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Họ và tên
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="VD: Nguyễn Văn An"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nhanvien@annhien.vn"
                autoComplete="email"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Mật khẩu</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="p-1.5 text-slate-400 hover:text-slate-600 absolute right-2 top-1/2 -translate-y-1/2"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || googleSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-60 transition-colors"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {mode === 'signin' ? 'Đăng nhập với Email' : 'Tạo tài khoản mới'}
            </span>
          </button>
        </form>

        {/* Divider */}
        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-slate-200" />
          <span className="px-3 text-xs text-slate-400">hoặc</span>
          <div className="flex-1 border-t border-slate-200" />
        </div>

        {/* Google Sign-In */}
        <button
          type="button"
          disabled={submitting || googleSubmitting}
          onClick={handleGoogleSignIn}
          className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-60 transition-colors"
        >
          {googleSubmitting ? (
            <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
          ) : (
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
          )}
          <span>Đăng nhập bằng Google</span>
        </button>

        <p className="text-[11px] text-slate-400 text-center leading-relaxed">
          Tài khoản đăng nhập đầu tiên được cấp quyền Quản lý hệ thống; các tài khoản đăng ký sau mặc
          định là Nhân viên.
        </p>
      </div>
    </div>
  );
};
