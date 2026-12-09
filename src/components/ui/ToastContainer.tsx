import React from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { ToastMessage } from '../../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const styleMap = {
          success: {
            border: 'border-emerald-200',
            iconColor: 'text-emerald-600',
            Icon: CheckCircle2,
          },
          error: {
            border: 'border-red-200',
            iconColor: 'text-red-600',
            Icon: AlertCircle,
          },
          warning: {
            border: 'border-amber-200',
            iconColor: 'text-amber-600',
            Icon: AlertTriangle,
          },
          info: {
            border: 'border-blue-200',
            iconColor: 'text-blue-600',
            Icon: Info,
          },
        }[t.type];

        const IconComponent = styleMap.Icon;

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 bg-white border ${styleMap.border} rounded-xl shadow-lg px-4 py-3.5 transition-all duration-200`}
          >
            <IconComponent className={`w-5 h-5 shrink-0 mt-0.5 ${styleMap.iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900">{t.title}</p>
              {t.description && (
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{t.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Đóng thông báo"
              className="p-1 -mr-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
