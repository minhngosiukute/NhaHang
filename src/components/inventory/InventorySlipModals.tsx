import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import {
  Ingredient,
  IngredientCategory,
  InventoryTransaction,
  Supplier,
  UserProfile,
} from '../../types';
import {
  formatDateTimeVN,
  formatQuantity,
  formatVND,
  generateIngredientCode,
} from '../../utils/format';
import { Modal } from '../ui/Modal';

export const INGREDIENT_CATEGORIES: IngredientCategory[] = [
  'Thực phẩm tươi sống',
  'Đồ khô / Gia vị',
  'Đồ uống / Pha chế',
  'Vật tư tiêu hao',
  'Khác',
];

export const COMMON_UNITS = ['kg', 'g', 'lít', 'ml', 'thùng', 'hộp', 'chai', 'lon', 'gói', 'quả'];

export const EXPORT_REASONS = [
  'Xuất bếp / Pha chế',
  'Hủy / Hư hỏng',
  'Kiểm kê / Hao hụt',
  'Khác',
] as const;

function toLocalDateTimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${y}-${m}-${d}T${h}:${min}`;
}

function getActorDisplay(profile: UserProfile | null): string {
  if (!profile) return 'Tài khoản hiện tại';
  const name = profile.displayName?.trim() || profile.email.split('@')[0] || 'Nhân sự';
  const roleLabel = profile.role === 'admin' ? 'Quản lý' : 'Nhân viên';
  return `${name} (${roleLabel})`;
}

// ============================================================================
// 1. IMPORT SLIP MODAL
// ============================================================================
interface ImportSlipModalProps {
  open: boolean;
  onClose: () => void;
  ingredients: Ingredient[];
  suppliers: Supplier[];
  currentUserProfile: UserProfile | null;
  initialIngredientId?: string;
  initialSupplierId?: string;
  onSubmitImport: (payload: {
    ingredientId?: string;
    newIngredient?: {
      code: string;
      name: string;
      category: IngredientCategory;
      unit: string;
      minStock: number;
    };
    supplierId?: string;
    quantity: number;
    unitPrice: number;
    occurredAt: string;
    note?: string;
  }) => Promise<InventoryTransaction | null>;
  onShowToast: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

export const ImportSlipModal: React.FC<ImportSlipModalProps> = ({
  open,
  onClose,
  ingredients,
  suppliers,
  currentUserProfile,
  initialIngredientId,
  initialSupplierId,
  onSubmitImport,
  onShowToast,
}) => {
  const [createNewMode, setCreateNewMode] = useState(false);
  const [ingredientId, setIngredientId] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<IngredientCategory>('Thực phẩm tươi sống');
  const [newUnit, setNewUnit] = useState('kg');
  const [newMinStock, setNewMinStock] = useState('2');

  const [supplierId, setSupplierId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('0');
  const [occurredAtLocal, setOccurredAtLocal] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const preIng = initialIngredientId
      ? ingredients.find((i) => i.id === initialIngredientId)
      : ingredients[0];
    const shouldStartNew = ingredients.length === 0;

    setCreateNewMode(shouldStartNew);
    setIngredientId(preIng?.id || '');
    setNewCode(generateIngredientCode(ingredients.length));
    setNewName('');
    setNewCategory('Thực phẩm tươi sống');
    setNewUnit('kg');
    setNewMinStock('2');

    const resolvedSupplier = initialSupplierId || preIng?.defaultSupplierId || '';
    setSupplierId(resolvedSupplier);
    setQuantity('1');
    setUnitPrice(preIng && preIng.lastImportPrice > 0 ? String(preIng.lastImportPrice) : '0');
    setOccurredAtLocal(toLocalDateTimeInputValue(new Date()));
    setNote('');
    setError('');
  }, [open, initialIngredientId, initialSupplierId, ingredients]);

  const selectedIngredient = useMemo(
    () => ingredients.find((i) => i.id === ingredientId),
    [ingredients, ingredientId]
  );

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId),
    [suppliers, supplierId]
  );

  const supplierCommonIngredients = useMemo(() => {
    if (!selectedSupplier || selectedSupplier.commonIngredientIds.length === 0) return [];
    return selectedSupplier.commonIngredientIds
      .map((id) => ingredients.find((i) => i.id === id))
      .filter((item): item is Ingredient => Boolean(item));
  }, [selectedSupplier, ingredients]);

  const handleSelectExistingIngredient = (nextId: string) => {
    setIngredientId(nextId);
    const target = ingredients.find((i) => i.id === nextId);
    if (target) {
      if (target.lastImportPrice > 0) {
        setUnitPrice(String(target.lastImportPrice));
      }
      if (!supplierId && target.defaultSupplierId) {
        setSupplierId(target.defaultSupplierId);
      }
    }
  };

  const qtyNum = Number(quantity) || 0;
  const priceNum = Number(unitPrice) || 0;
  const totalAmount = Math.max(0, Math.round(qtyNum * priceNum));
  const stockBefore = createNewMode ? 0 : selectedIngredient?.currentStock || 0;
  const stockAfter = Math.round((stockBefore + Math.max(0, qtyNum)) * 1000) / 1000;
  const activeUnit = createNewMode ? newUnit.trim() || 'đơn vị' : selectedIngredient?.unit || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (createNewMode) {
      if (!newName.trim()) {
        setError('Vui lòng nhập tên nguyên liệu mới.');
        return;
      }
      if (!newUnit.trim()) {
        setError('Vui lòng nhập đơn vị tính.');
        return;
      }
    } else if (!selectedIngredient) {
      setError('Vui lòng chọn nguyên liệu cần nhập kho.');
      return;
    }

    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Số lượng nhập phải lớn hơn 0.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setError('Đơn giá nhập không hợp lệ.');
      return;
    }

    const parsedDate = occurredAtLocal ? new Date(occurredAtLocal) : new Date();
    const occurredIso = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    setSubmitting(true);
    try {
      const tx = await onSubmitImport({
        ...(createNewMode
          ? {
              newIngredient: {
                code: newCode.trim() || generateIngredientCode(ingredients.length),
                name: newName.trim(),
                category: newCategory,
                unit: newUnit.trim(),
                minStock: Math.max(0, Number(newMinStock) || 0),
              },
            }
          : { ingredientId }),
        ...(supplierId ? { supplierId } : {}),
        quantity: qtyNum,
        unitPrice: priceNum,
        occurredAt: occurredIso,
        note: note.trim(),
      });

      if (tx) {
        onShowToast(
          'success',
          `Đã lập phiếu nhập ${tx.code}`,
          `${tx.ingredientName}: +${formatQuantity(tx.quantity)} ${tx.unit} · Tồn mới: ${formatQuantity(
            tx.stockAfter
          )} ${tx.unit}`
        );
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lập phiếu Nhập kho nguyên liệu"
      subtitle="Số lượng tồn kho và giá nhập gần nhất sẽ tự động cập nhật sau khi lưu"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        {/* Supplier Selection */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Nguồn cung cấp / Nhà cung cấp
          </label>
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
          >
            <option value="">-- Không chọn / Nhập lẻ trực tiếp --</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.phone ? ` (${s.phone})` : ''}
              </option>
            ))}
          </select>

          {!createNewMode && supplierCommonIngredients.length > 0 && (
            <div className="mt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[11px] text-slate-500 mr-1 whitespace-nowrap shrink-0">
                Mặt hàng thường nhập:
              </span>
              {supplierCommonIngredients.map((ing) => (
                <button
                  key={ing.id}
                  type="button"
                  onClick={() => handleSelectExistingIngredient(ing.id)}
                  className={`min-h-[34px] px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    ingredientId === ing.id
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {ing.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Ingredient Selection or Quick Create */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-700">Nguyên liệu nhập kho *</label>
            {ingredients.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCreateNewMode((prev) => !prev);
                  setError('');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                <Plus className="w-3.5 h-3.5" />
                {createNewMode ? 'Chọn nguyên liệu có sẵn' : 'Tạo nhanh nguyên liệu mới'}
              </button>
            )}
          </div>

          {createNewMode ? (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Mã nguyên liệu
                  </label>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="NL001"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tên nguyên liệu *
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="VD: Tôm sú tươi size 30"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Danh mục
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as IngredientCategory)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  >
                    {INGREDIENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Đơn vị tính *
                  </label>
                  <input
                    type="text"
                    list="common-units-list"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="kg, thùng, chai..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                  <datalist id="common-units-list">
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Cảnh báo tối thiểu
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newMinStock}
                    onChange={(e) => setNewMinStock(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div>
              <select
                value={ingredientId}
                onChange={(e) => handleSelectExistingIngredient(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                {ingredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.code} · {ing.name} (Tồn: {formatQuantity(ing.currentStock)} {ing.unit})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Quantity, Unit Price, Timestamp */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Số lượng nhập ({activeUnit || 'ĐVT'}) *
            </label>
            <input
              type="number"
              min="0.001"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Đơn giá nhập (VNĐ)
            </label>
            <input
              type="number"
              min="0"
              step="1000"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Ngày giờ nhập
            </label>
            <input
              type="datetime-local"
              value={occurredAtLocal}
              onChange={(e) => setOccurredAtLocal(e.target.value)}
              className="w-full px-3 py-2.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
        </div>

        {/* Calculation Preview Strip */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-xs">
          <div>
            <div className="text-slate-500">Tồn sau nhập</div>
            <div className="font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap mt-0.5">
              {formatQuantity(stockBefore)} → {formatQuantity(stockAfter)} {activeUnit}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Tổng giá trị phiếu</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap mt-0.5">
              {formatVND(totalAmount)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-slate-500">Người lập phiếu</div>
            <div className="font-medium text-slate-800 truncate mt-0.5">
              {getActorDisplay(currentUserProfile)}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Ghi chú</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Nhập theo hóa đơn NCC sáng nay..."
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {submitting ? 'Đang lưu phiếu...' : 'Lưu phiếu nhập kho'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ============================================================================
// 2. EXPORT SLIP MODAL
// ============================================================================
interface ExportSlipModalProps {
  open: boolean;
  onClose: () => void;
  ingredients: Ingredient[];
  currentUserProfile: UserProfile | null;
  initialIngredientId?: string;
  onSubmitExport: (payload: {
    ingredientId: string;
    quantity: number;
    reason: string;
    occurredAt: string;
    note?: string;
  }) => Promise<InventoryTransaction | null>;
  onShowToast: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

export const ExportSlipModal: React.FC<ExportSlipModalProps> = ({
  open,
  onClose,
  ingredients,
  currentUserProfile,
  initialIngredientId,
  onSubmitExport,
  onShowToast,
}) => {
  const [ingredientId, setIngredientId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reasonSelect, setReasonSelect] = useState<string>(EXPORT_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [occurredAtLocal, setOccurredAtLocal] = useState('');
  const [note, setNote] = useState('');
  const [confirmOverstock, setConfirmOverstock] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const preIng = initialIngredientId
      ? ingredients.find((i) => i.id === initialIngredientId)
      : ingredients[0];
    setIngredientId(preIng?.id || '');
    setQuantity('1');
    setReasonSelect(EXPORT_REASONS[0]);
    setCustomReason('');
    setOccurredAtLocal(toLocalDateTimeInputValue(new Date()));
    setNote('');
    setConfirmOverstock(false);
    setError('');
  }, [open, initialIngredientId, ingredients]);

  const selectedIngredient = useMemo(
    () => ingredients.find((i) => i.id === ingredientId),
    [ingredients, ingredientId]
  );

  const qtyNum = Number(quantity) || 0;
  const stockBefore = selectedIngredient?.currentStock ?? 0;
  const stockAfter = Math.round((stockBefore - Math.max(0, qtyNum)) * 1000) / 1000;
  const exceedsStock = Boolean(selectedIngredient && qtyNum > stockBefore);

  useEffect(() => {
    setConfirmOverstock(false);
  }, [ingredientId, quantity]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!selectedIngredient) {
      setError('Vui lòng chọn nguyên liệu cần xuất kho.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Số lượng xuất phải lớn hơn 0.');
      return;
    }
    if (exceedsStock && !confirmOverstock) {
      setError('Số lượng xuất đang vượt quá tồn kho hiện có. Vui lòng tích xác nhận bên dưới hoặc điều chỉnh lại số lượng.');
      return;
    }

    const finalReason =
      reasonSelect === 'Khác' ? customReason.trim() || 'Xuất khác' : reasonSelect;
    const parsedDate = occurredAtLocal ? new Date(occurredAtLocal) : new Date();
    const occurredIso = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    setSubmitting(true);
    try {
      const tx = await onSubmitExport({
        ingredientId: selectedIngredient.id,
        quantity: qtyNum,
        reason: finalReason,
        occurredAt: occurredIso,
        note: note.trim(),
      });
      if (tx) {
        onShowToast(
          'success',
          `Đã lập phiếu xuất ${tx.code}`,
          `${tx.ingredientName}: -${formatQuantity(tx.quantity)} ${tx.unit} · Tồn còn: ${formatQuantity(
            tx.stockAfter
          )} ${tx.unit}`
        );
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lập phiếu Xuất kho nguyên liệu"
      subtitle="Hệ thống tự động trừ tồn kho hiện tại ngay khi lưu phiếu xuất"
      maxWidthClass="max-w-lg"
    >
      {ingredients.length === 0 ? (
        <div className="py-6 text-center space-y-3">
          <p className="text-sm text-slate-600">
            Chưa có nguyên liệu nào trong kho để xuất. Hãy thêm nguyên liệu hoặc lập phiếu nhập kho trước.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
          >
            Đã hiểu
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Chọn nguyên liệu xuất kho *
            </label>
            <select
              value={ingredientId}
              onChange={(e) => setIngredientId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
            >
              {ingredients.map((ing) => (
                <option key={ing.id} value={ing.id}>
                  {ing.code} · {ing.name} (Tồn hiện có: {formatQuantity(ing.currentStock)} {ing.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Số lượng xuất ({selectedIngredient?.unit || 'ĐVT'}) *
              </label>
              <input
                type="number"
                min="0.001"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ngày giờ xuất
              </label>
              <input
                type="datetime-local"
                value={occurredAtLocal}
                onChange={(e) => setOccurredAtLocal(e.target.value)}
                className="w-full px-3 py-2.5 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          {exceedsStock && selectedIngredient && (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  Số lượng xuất (
                  <span className="font-mono font-bold">
                    {formatQuantity(qtyNum)} {selectedIngredient.unit}
                  </span>
                  ) vượt quá tồn kho hiện có (
                  <span className="font-mono font-bold">
                    {formatQuantity(stockBefore)} {selectedIngredient.unit}
                  </span>
                  ). Tồn kho sau khi xuất sẽ là{' '}
                  <span className="font-mono font-bold text-red-700">
                    {formatQuantity(stockAfter)} {selectedIngredient.unit}
                  </span>
                  .
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-amber-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmOverstock}
                  onChange={(e) => setConfirmOverstock(e.target.checked)}
                  className="rounded border-amber-400 text-teal-700 focus:ring-teal-700"
                />
                <span>Tôi xác nhận xuất vượt tồn kho hiện có</span>
              </label>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Lý do xuất *</label>
            <select
              value={reasonSelect}
              onChange={(e) => setReasonSelect(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
            >
              {EXPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            {reasonSelect === 'Khác' && (
              <input
                type="text"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Nhập lý do xuất cụ thể..."
                className="mt-2 w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            )}
          </div>

          {/* Preview Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-xs">
            <div>
              <div className="text-slate-500">Biến động tồn kho</div>
              <div
                className={`font-mono font-bold tabular-nums whitespace-nowrap mt-0.5 ${
                  stockAfter < 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {formatQuantity(stockBefore)} → {formatQuantity(stockAfter)}{' '}
                {selectedIngredient?.unit}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-slate-500">Người lập phiếu</div>
              <div className="font-medium text-slate-800 truncate mt-0.5">
                {getActorDisplay(currentUserProfile)}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Ghi chú</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Xuất cho ca bếp chiều / tiệc đoàn 20 khách..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {submitting ? 'Đang lưu phiếu...' : 'Lưu phiếu xuất kho'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};

// ============================================================================
// 3. SLIP DETAIL MODAL
// ============================================================================
interface InventorySlipDetailModalProps {
  transaction: InventoryTransaction | null;
  onClose: () => void;
}

export const InventorySlipDetailModal: React.FC<InventorySlipDetailModalProps> = ({
  transaction,
  onClose,
}) => {
  if (!transaction) return null;

  const isImport = transaction.type === 'import';

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title={`Chi tiết ${isImport ? 'Phiếu Nhập kho' : 'Phiếu Xuất kho'} ${transaction.code}`}
      subtitle={formatDateTimeVN(transaction.occurredAt)}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            {isImport ? (
              <>
                <ArrowDownLeft className="w-4 h-4 text-emerald-700" />
                <span className="text-emerald-700">Phiếu Nhập kho</span>
              </>
            ) : (
              <>
                <ArrowUpRight className="w-4 h-4 text-amber-700" />
                <span className="text-amber-700">Phiếu Xuất kho</span>
              </>
            )}
          </div>
          <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
            {transaction.code}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-slate-200 rounded-lg p-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Nguyên liệu</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              <span className="font-mono text-xs text-slate-500 mr-1.5">
                {transaction.ingredientCode}
              </span>
              {transaction.ingredientName}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Số lượng giao dịch</div>
            <div
              className={`font-mono font-bold tabular-nums mt-0.5 ${
                isImport ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {isImport ? '+' : '-'}
              {formatQuantity(transaction.quantity)} {transaction.unit}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Tồn kho trước / sau phiếu</div>
            <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums mt-1">
              {formatQuantity(transaction.stockBefore)} → {formatQuantity(transaction.stockAfter)}{' '}
              {transaction.unit}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Thời gian lập phiếu</div>
            <div className="font-mono text-xs text-slate-800 tabular-nums mt-1">
              {formatDateTimeVN(transaction.occurredAt)}
            </div>
          </div>

          {isImport ? (
            <>
              <div>
                <div className="text-xs text-slate-500">Đơn giá nhập</div>
                <div className="font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap mt-0.5">
                  {formatVND(transaction.unitPrice || 0)} / {transaction.unit}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Tổng thành tiền</div>
                <div className="font-mono font-bold text-teal-700 tabular-nums whitespace-nowrap mt-0.5">
                  {formatVND(transaction.totalAmount || 0)}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs text-slate-500">Nguồn cung cấp</div>
                <div className="font-medium text-slate-900 mt-0.5">
                  {transaction.supplierName || 'Không chọn / Nhập lẻ'}
                </div>
              </div>
            </>
          ) : (
            <div className="sm:col-span-2">
              <div className="text-xs text-slate-500">Lý do xuất kho</div>
              <div className="font-medium text-slate-900 mt-0.5">
                {transaction.reason || 'Xuất bếp / Pha chế'}
              </div>
            </div>
          )}

          <div className="sm:col-span-2 pt-3 border-t border-slate-100">
            <div className="text-xs text-slate-500">Người lập phiếu</div>
            {transaction.createdByName ? (
              <div className="mt-0.5">
                <span className="font-semibold text-slate-900">{transaction.createdByName}</span>
                {transaction.createdByRole && (
                  <span className="ml-1.5 text-xs text-teal-700 font-medium">
                    ({transaction.createdByRole === 'admin' ? 'Quản lý' : 'Nhân viên'})
                  </span>
                )}
                {transaction.createdByEmail && (
                  <div className="text-xs text-slate-500 break-all">{transaction.createdByEmail}</div>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-400 italic mt-0.5">Hệ thống / Không rõ</div>
            )}
          </div>

          {transaction.note && (
            <div className="sm:col-span-2">
              <div className="text-xs text-slate-500">Ghi chú</div>
              <div className="text-slate-700 mt-0.5">{transaction.note}</div>
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2">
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
