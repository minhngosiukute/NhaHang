import React, { useMemo, useState } from 'react';
import { Edit3, Eye, FileText, Search, Trash2 } from 'lucide-react';
import { Invoice, InvoiceDeleteResult, InvoiceSource, PaymentMethod } from '../../types';
import { formatDateTimeVN, formatQuantity, formatVND } from '../../utils/format';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';

interface InvoicesViewProps {
  invoices: Invoice[];
  onOpenInvoice: (invoice: Invoice) => void;
  canManage?: boolean;
  onUpdateInvoice?: (
    invoiceId: string,
    payload: { customerOrTable: string; paymentMethod: PaymentMethod }
  ) => Promise<void>;
  onDeleteInvoice?: (invoiceId: string) => Promise<InvoiceDeleteResult | void>;
  onShowToast?: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

const SOURCE_OPTIONS: { key: 'all' | InvoiceSource; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'room', label: 'Tiền phòng' },
  { key: 'restaurant', label: 'Nhà hàng' },
  { key: 'combo', label: 'Combo Phòng + Ăn uống' },
];

const SOURCE_LABEL_MAP: Record<InvoiceSource, string> = {
  room: 'Tiền phòng',
  restaurant: 'Nhà hàng',
  combo: 'Combo Phòng + Ăn uống',
};

const SOURCE_STYLE_MAP: Record<InvoiceSource, string> = {
  room: 'text-teal-700 bg-teal-50 border-teal-200',
  restaurant: 'text-amber-700 bg-amber-50 border-amber-200',
  combo: 'text-indigo-700 bg-indigo-50 border-indigo-200',
};

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  invoices,
  onOpenInvoice,
  canManage = false,
  onUpdateInvoice,
  onDeleteInvoice,
  onShowToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | InvoiceSource>('all');
  const [creatorFilter, setCreatorFilter] = useState<string>('all');

  // Edit modal state
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [editCustomerOrTable, setEditCustomerOrTable] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<PaymentMethod>('cash');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation state
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);

  const creatorOptions = useMemo(() => {
    const map = new Map<string, string>();
    let hasUnknown = false;

    for (const inv of invoices) {
      if (inv.createdByName) {
        const key = inv.createdByEmail || inv.createdByUid || inv.createdByName;
        if (!map.has(key)) {
          const label = inv.createdByEmail
            ? `${inv.createdByName} (${inv.createdByEmail})`
            : inv.createdByName;
          map.set(key, label);
        }
      } else {
        hasUnknown = true;
      }
    }

    const list = Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));

    if (hasUnknown) {
      list.push({ key: '__unknown__', label: 'Hệ thống / Không rõ' });
    }
    return list;
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        if (sourceFilter !== 'all' && inv.source !== sourceFilter) return false;

        if (creatorFilter !== 'all') {
          if (creatorFilter === '__unknown__') {
            if (inv.createdByName) return false;
          } else {
            const key = inv.createdByEmail || inv.createdByUid || inv.createdByName || '';
            if (key !== creatorFilter) return false;
          }
        }

        if (q) {
          const matchCode = inv.code.toLowerCase().includes(q);
          const matchName = inv.customerOrTable.toLowerCase().includes(q);
          const matchRoom = inv.roomNumber?.toLowerCase().includes(q);
          const matchCreatorName = inv.createdByName?.toLowerCase().includes(q);
          const matchCreatorEmail = inv.createdByEmail?.toLowerCase().includes(q);
          const roleText =
            inv.createdByRole === 'admin'
              ? 'quản lý'
              : inv.createdByRole === 'staff'
                ? 'nhân viên'
                : '';
          const matchCreatorRole = roleText ? roleText.includes(q) : false;
          const matchUpdater = inv.updatedByName?.toLowerCase().includes(q);

          if (
            !matchCode &&
            !matchName &&
            !matchRoom &&
            !matchCreatorName &&
            !matchCreatorEmail &&
            !matchCreatorRole &&
            !matchUpdater
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
  }, [invoices, searchQuery, sourceFilter, creatorFilter]);

  const totalFilteredAmount = useMemo(
    () => filteredInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0),
    [filteredInvoices]
  );

  const openEditModal = (inv: Invoice) => {
    setEditingInvoice(inv);
    setEditCustomerOrTable(inv.customerOrTable);
    setEditPaymentMethod(inv.paymentMethod);
    setEditError('');
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoice || !onUpdateInvoice) return;

    const trimmed = editCustomerOrTable.trim();
    if (!trimmed) {
      setEditError('Vui lòng nhập tên khách hàng hoặc tên bàn.');
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateInvoice(editingInvoice.id, {
        customerOrTable: trimmed,
        paymentMethod: editPaymentMethod,
      });
      onShowToast?.(
        'success',
        `Đã cập nhật hóa đơn ${editingInvoice.code}`,
        `Khách/Bàn: ${trimmed} · ${editPaymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}`
      );
      setEditingInvoice(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingInvoice || !onDeleteInvoice) return;
    const targetCode = deletingInvoice.code;
    const res = await onDeleteInvoice(deletingInvoice.id);
    const refunded = res && 'refundedItems' in res ? res.refundedItems : [];
    const refundSummary =
      refunded.length > 0
        ? `Đã hoàn kho: ${refunded
            .map((r) => `${r.ingredientName} (+${formatQuantity(r.quantity)} ${r.unit})`)
            .join(', ')}`
        : undefined;
    onShowToast?.('info', `Đã xóa hóa đơn ${targetCode}`, refundSummary);
    setDeletingInvoice(null);
  };

  return (
    <div className="space-y-5">
      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {SOURCE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setSourceFilter(opt.key)}
              className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                sourceFilter === opt.key
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 flex-wrap">
          {creatorOptions.length > 0 && (
            <select
              value={creatorFilter}
              onChange={(e) => setCreatorFilter(e.target.value)}
              aria-label="Lọc theo người lập hóa đơn"
              className="w-full sm:w-auto min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-700"
            >
              <option value="all">Tất cả người lập</option>
              {creatorOptions.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã, khách, bàn, người lập..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
          <div className="text-xs text-slate-600 whitespace-nowrap shrink-0 tabular-nums px-1">
            {filteredInvoices.length} hóa đơn · Tổng:{' '}
            <span className="font-bold text-slate-900 font-mono whitespace-nowrap">
              {formatVND(totalFilteredAmount)}
            </span>
          </div>
        </div>
      </div>

      {/* Invoices List (Mobile Cards + Desktop Table) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Mobile Cards (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredInvoices.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <FileText className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-600">
                Không tìm thấy hóa đơn nào khớp với tiêu chí lọc.
              </p>
            </div>
          ) : (
            filteredInvoices.map((inv) => (
              <div
                key={inv.id}
                onClick={() => onOpenInvoice(inv)}
                className="p-4 space-y-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {inv.code}
                      </span>
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded-md border whitespace-nowrap ${
                          SOURCE_STYLE_MAP[inv.source]
                        }`}
                      >
                        {SOURCE_LABEL_MAP[inv.source]}
                      </span>
                    </div>
                    <div className="font-semibold text-sm text-slate-900 mt-1">
                      {inv.customerOrTable}
                      {inv.roomNumber ? (
                        <span className="text-xs font-normal text-slate-500 ml-1.5 whitespace-nowrap">
                          (Phòng {inv.roomNumber})
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-teal-700 tabular-nums whitespace-nowrap shrink-0">
                    {formatVND(inv.totalAmount)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="font-mono tabular-nums whitespace-nowrap">
                    {formatDateTimeVN(inv.paidAt)}
                  </span>
                  <span className="whitespace-nowrap">
                    {inv.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}
                  </span>
                </div>

                <div className="text-xs text-slate-500">
                  Người lập:{' '}
                  {inv.createdByName ? (
                    <span className="font-medium text-slate-800">
                      {inv.createdByName}
                      {inv.createdByRole
                        ? ` (${inv.createdByRole === 'admin' ? 'Quản lý' : 'Nhân viên'})`
                        : ''}
                    </span>
                  ) : (
                    <span className="italic text-slate-400">Hệ thống / Không rõ</span>
                  )}
                  {inv.updatedByName ? (
                    <span className="text-amber-700 ml-2">· Sửa bởi: {inv.updatedByName}</span>
                  ) : null}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenInvoice(inv);
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Xem
                  </button>

                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(inv);
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeletingInvoice(inv);
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[840px] text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-left font-semibold px-5 py-3.5 whitespace-nowrap">Mã hóa đơn</th>
                <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Nguồn</th>
                <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Tên khách / Bàn</th>
                  {/*<th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Người lập</th> */}
                 {/*<th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Thời gian thanh toán</th>
                <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Phương thức</th> */}
                <th className="text-right font-semibold px-4 py-3.5 whitespace-nowrap">Tổng tiền</th>
                <th className="text-right font-semibold px-5 py-3.5 whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center">
                    <FileText className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                    <p className="text-sm font-medium text-slate-600">
                      Không tìm thấy hóa đơn nào khớp với tiêu chí lọc.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => (
                  <tr
                    key={inv.id}
                    onClick={() => onOpenInvoice(inv)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {inv.code}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${
                          SOURCE_STYLE_MAP[inv.source]
                        }`}
                      >
                        {SOURCE_LABEL_MAP[inv.source]}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      {inv.customerOrTable}
                      {inv.roomNumber ? (
                        <span className="text-xs text-slate-500 ml-1.5 whitespace-nowrap">
                          (Phòng {inv.roomNumber})
                        </span>
                      ) : null}
                    </td>
                     {/*<td className="px-4 py-3.5">
                      {inv.createdByName ? (
                        <div>
                          <div className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                            {inv.createdByName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[190px]">
                            {inv.createdByRole === 'admin'
                              ? 'Quản lý'
                              : inv.createdByRole === 'staff'
                                ? 'Nhân viên'
                                : ''}
                            {inv.createdByRole && inv.createdByEmail ? ' · ' : ''}
                            {inv.createdByEmail || ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 italic whitespace-nowrap">
                          Hệ thống / Không rõ
                        </span>
                      )}
                      {inv.updatedByName ? (
                        <div className="text-[11px] text-amber-700 mt-0.5 whitespace-nowrap">
                          Sửa bởi: {inv.updatedByName}
                        </div>
                      ) : null}
                    </td> */}
                    {/* <td className="px-4 py-3.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateTimeVN(inv.paidAt)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                      {inv.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}
                    </td> */}
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatVND(inv.totalAmount)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenInvoice(inv);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem
                        </button>

                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditModal(inv);
                              }}
                              title="Chỉnh sửa hóa đơn"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeletingInvoice(inv);
                              }}
                              title="Xóa hóa đơn"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Xóa
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Invoice Modal */}
      <Modal
        open={Boolean(editingInvoice)}
        onClose={() => setEditingInvoice(null)}
        title={`Chỉnh sửa hóa đơn ${editingInvoice?.code || ''}`}
        subtitle="Cập nhật tên khách/bàn hoặc phương thức thanh toán"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitEdit} className="space-y-4">
          {editError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {editError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Tên khách hàng / Bàn *
            </label>
            <input
              type="text"
              value={editCustomerOrTable}
              onChange={(e) => setEditCustomerOrTable(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Phương thức thanh toán
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setEditPaymentMethod('cash')}
                className={`min-h-[42px] px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  editPaymentMethod === 'cash'
                    ? 'bg-teal-50 border-teal-700 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Tiền mặt
              </button>
              <button
                type="button"
                onClick={() => setEditPaymentMethod('transfer')}
                className={`min-h-[42px] px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  editPaymentMethod === 'transfer'
                    ? 'bg-teal-50 border-teal-700 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Chuyển khoản
              </button>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setEditingInvoice(null)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Invoice Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deletingInvoice)}
        onClose={() => setDeletingInvoice(null)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa hóa đơn"
        message={`Bạn có chắc chắn muốn xóa hóa đơn ${deletingInvoice?.code || ''} (${
          deletingInvoice?.customerOrTable || ''
        }) khỏi lịch sử? Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa hóa đơn"
        variant="danger"
      />
    </div>
  );
};
