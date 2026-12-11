import React from 'react';
import { Download, Printer } from 'lucide-react';
import { Invoice } from '../../types';
import { formatDateTimeVN, formatVND } from '../../utils/format';
import { downloadInvoiceFile, printInvoiceReceipt } from '../../utils/invoiceExport';
import { Modal } from './Modal';

interface InvoiceDetailModalProps {
  invoice: Invoice | null;
  onClose: () => void;
  onShowToast?: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

const SOURCE_LABELS: Record<Invoice['source'], string> = {
  room: 'Tiền phòng',
  restaurant: 'Nhà hàng',
  combo: 'Combo Phòng + Ăn uống',
};

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  invoice,
  onClose,
  onShowToast,
}) => {
  if (!invoice) return null;

  const handlePrint = () => {
    const ok = printInvoiceReceipt(invoice);
    if (!ok) {
      downloadInvoiceFile(invoice);
      onShowToast?.(
        'info',
        'Đã xuất file hóa đơn để in',
        `Trình duyệt hạn chế hộp thoại in trực tiếp, file Hoa-don-${invoice.code}.html đã được tải về.`
      );
    }
  };

  const handleDownload = () => {
    downloadInvoiceFile(invoice);
    onShowToast?.(
      'success',
      `Đã tải file hóa đơn ${invoice.code}`,
      `File Hoa-don-${invoice.code}.html đã lưu về máy.`
    );
  };

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={`Chi tiết Hóa đơn ${invoice.code}`}
      subtitle={`${SOURCE_LABELS[invoice.source]} · ${formatDateTimeVN(invoice.paidAt)}`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        {/* Thông tin chung */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Khách hàng / Bàn</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {invoice.customerOrTable}
              {invoice.roomNumber ? ` (Phòng ${invoice.roomNumber})` : ''}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Phương thức thanh toán</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {invoice.paymentMethod === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Loại hóa đơn</div>
            <div className="font-medium text-slate-800 mt-0.5">{SOURCE_LABELS[invoice.source]}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Thời gian lập hóa đơn</div>
            <div className="font-mono text-xs text-slate-800 mt-1 tabular-nums">
              {formatDateTimeVN(invoice.paidAt)}
            </div>
          </div>
          <div className={invoice.updatedByName ? '' : 'sm:col-span-2'}>
            <div className="text-xs text-slate-500">Người lập</div>
            {invoice.createdByName ? (
              <div className="mt-0.5">
                <div className="font-semibold text-slate-900">
                  {invoice.createdByName}
                  {invoice.createdByRole ? (
                    <span className="ml-1.5 text-xs font-medium text-teal-700">
                      ({invoice.createdByRole === 'admin' ? 'Quản lý' : 'Nhân viên'})
                    </span>
                  ) : null}
                </div>
                {invoice.createdByEmail ? (
                  <div className="text-xs text-slate-500">{invoice.createdByEmail}</div>
                ) : null}
              </div>
            ) : (
              <div className="font-medium text-slate-500 italic mt-0.5">Hệ thống / Không rõ</div>
            )}
          </div>
          {invoice.updatedByName ? (
            <div>
              <div className="text-xs text-slate-500">Cập nhật gần nhất</div>
              <div className="font-medium text-amber-800 mt-0.5">{invoice.updatedByName}</div>
              {invoice.updatedAt ? (
                <div className="font-mono text-xs text-slate-500 tabular-nums">
                  {formatDateTimeVN(invoice.updatedAt)}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Chi tiết tiền phòng & phụ thu lưu trú */}
        {(invoice.roomAmount > 0 || (invoice.surchargeAmount ?? 0) > 0) && (
          <div>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">Chi tiết lưu trú</h4>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {invoice.roomAmount > 0 && (
                <div className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <span className="font-medium text-slate-900">
                      Tiền phòng {invoice.roomNumber}
                    </span>
                    <span className="text-slate-500 ml-2">
                      ({invoice.details.nights || 1} đêm ×{' '}
                      <span className="tabular-nums">
                        {formatVND(invoice.details.pricePerNight || invoice.roomAmount)}
                      </span>
                      )
                    </span>
                  </div>
                  <span className="font-semibold text-slate-900 font-mono tabular-nums">
                    {formatVND(invoice.roomAmount)}
                  </span>
                </div>
              )}
              {(invoice.surchargeAmount ?? 0) > 0 && (
                <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm bg-amber-50/40">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">Phụ thu lưu trú</div>
                    {invoice.surchargeNote ? (
                      <div className="text-xs text-slate-500 mt-0.5 break-words">
                        {invoice.surchargeNote}
                      </div>
                    ) : null}
                  </div>
                  <span className="font-semibold text-amber-800 font-mono tabular-nums whitespace-nowrap shrink-0">
                    {formatVND(invoice.surchargeAmount || 0)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Chi tiết ăn uống tại bàn */}
        {invoice.details.restaurantItems && invoice.details.restaurantItems.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">Chi tiết món ăn & đồ uống</h4>
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full min-w-[460px] text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5 whitespace-nowrap">Tên món</th>
                    <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">SL</th>
                    <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">Đơn giá</th>
                    <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.details.restaurantItems.map((item) => (
                    <tr key={item.menuItemId}>
                      <td className="px-4 py-2.5 text-slate-800">{item.name}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 whitespace-nowrap">
                        {item.quantity}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 whitespace-nowrap">
                        {formatVND(item.price)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatVND(item.price * item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Chi tiết các đơn ghi nợ vào phòng */}
        {invoice.details.chargedTables && invoice.details.chargedTables.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">
              Dịch vụ nhà hàng ghi nợ vào phòng
            </h4>
            <div className="space-y-3">
              {invoice.details.chargedTables.map((charge) => (
                <div key={charge.id} className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs">
                    <span className="font-semibold text-slate-800">{charge.tableName}</span>
                    <span className="text-slate-500 tabular-nums">
                      {formatDateTimeVN(charge.chargedAt)}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {charge.items.map((item) => (
                      <div
                        key={item.menuItemId}
                        className="flex items-center justify-between px-4 py-2 text-sm"
                      >
                        <span className="text-slate-700">
                          {item.name}{' '}
                          <span className="text-slate-400">× {item.quantity}</span>
                        </span>
                        <span className="tabular-nums text-slate-800 font-medium">
                          {formatVND(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tổng thanh toán */}
        <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <span className="text-sm font-medium text-slate-600">Tổng cộng đã thanh toán</span>
          <span className="text-lg sm:text-xl font-bold text-teal-700 font-mono tabular-nums whitespace-nowrap">
            {formatVND(invoice.totalAmount)}
          </span>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-2">
          <button
            type="button"
            onClick={handleDownload}
            className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            Tải file hóa đơn
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            In hóa đơn
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
          >
            Đóng
          </button>
        </div>
      </div>
    </Modal>
  );
};
