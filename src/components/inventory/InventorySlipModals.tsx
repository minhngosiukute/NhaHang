import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import {
  Ingredient,
  IngredientCategory,
  InventoryTransaction,
  InventoryTransactionItem,
  Supplier,
  UserProfile,
} from '../../types';
import {
  formatDateTimeVN,
  formatQuantity,
  formatVND,
  generateId,
  generateIngredientCode,
} from '../../utils/format';
import { IngredientCombobox } from '../catalog/IngredientCombobox';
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

export function getTransactionItems(tx: InventoryTransaction): InventoryTransactionItem[] {
  if (Array.isArray(tx.items) && tx.items.length > 0) {
    return tx.items;
  }
  return [
    {
      ingredientId: tx.ingredientId,
      ingredientCode: tx.ingredientCode,
      ingredientName: tx.ingredientName,
      unit: tx.unit,
      quantity: tx.quantity,
      ...(typeof tx.unitPrice === 'number' ? { unitPrice: tx.unitPrice } : {}),
      ...(typeof tx.totalAmount === 'number' ? { subtotal: tx.totalAmount } : {}),
      stockBefore: tx.stockBefore,
      stockAfter: tx.stockAfter,
    },
  ];
}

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

function roundQty(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function hasDualUnit(ing?: Ingredient | null): boolean {
  return Boolean(
    ing &&
      ing.purchaseUnit?.trim() &&
      typeof ing.conversionRate === 'number' &&
      Number.isFinite(ing.conversionRate) &&
      ing.conversionRate > 1
  );
}

export function formatDualStock(ing: Ingredient): string | null {
  if (!hasDualUnit(ing)) return null;
  const rate = ing.conversionRate!;
  const purchaseUnit = ing.purchaseUnit!.trim();
  const stock = ing.currentStock;
  if (stock === 0) return null;

  const isNeg = stock < 0;
  const abs = Math.abs(stock);
  const packs = Math.floor(abs / rate);
  const rem = roundQty(abs - packs * rate);
  const sign = isNeg ? '-' : '';

  if (packs > 0 && rem > 0) {
    return `= ${sign}${formatQuantity(packs)} ${purchaseUnit} + ${formatQuantity(rem)} ${ing.unit}`;
  }
  if (packs > 0) {
    return `= ${sign}${formatQuantity(packs)} ${purchaseUnit}`;
  }
  return `= ${sign}0 ${purchaseUnit} + ${formatQuantity(rem)} ${ing.unit}`;
}

// ============================================================================
// 1. MULTI-ITEM IMPORT SLIP MODAL
// ============================================================================
interface ImportRowDraft {
  key: string;
  ingredientId: string;
  quantity: string;
  unitPrice: string;
  unitMode: 'base' | 'purchase';
  conversionRate: string;
}

function buildImportRowDraft(ing: Ingredient): ImportRowDraft {
  const dual = hasDualUnit(ing);
  const rate = dual ? ing.conversionRate! : 1;
  const defaultPrice =
    ing.lastImportPrice > 0
      ? String(dual ? Math.round(ing.lastImportPrice * rate) : ing.lastImportPrice)
      : '0';

  return {
    key: generateId('imp_row'),
    ingredientId: ing.id,
    quantity: '1',
    unitPrice: defaultPrice,
    unitMode: dual ? 'purchase' : 'base',
    conversionRate: dual ? String(rate) : '',
  };
}

export interface CreateImportSlipPayload {
  supplierId?: string;
  items: Array<{
    ingredientId: string;
    quantity: number;
    unitPrice: number;
    subtotal?: number;
  }>;
  occurredAt: string;
  note?: string;
}

interface ImportSlipModalProps {
  open: boolean;
  onClose: () => void;
  ingredients: Ingredient[];
  suppliers: Supplier[];
  currentUserProfile: UserProfile | null;
  initialIngredientId?: string;
  initialSupplierId?: string;
  onQuickCreateIngredient: (payload: {
    code: string;
    name: string;
    category: IngredientCategory;
    unit: string;
    purchaseUnit?: string;
    conversionRate?: number;
    currentStock: number;
    minStock: number;
    lastImportPrice: number;
    defaultSupplierId?: string;
  }) => Promise<Ingredient | null>;
  onSubmitImport: (payload: CreateImportSlipPayload) => Promise<InventoryTransaction | null>;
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
  onQuickCreateIngredient,
  onSubmitImport,
  onShowToast,
}) => {
  const [rows, setRows] = useState<ImportRowDraft[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [occurredAtLocal, setOccurredAtLocal] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Quick-create ingredient inline panel state
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<IngredientCategory>('Thực phẩm tươi sống');
  const [newUnit, setNewUnit] = useState('kg');
  const [newPurchaseUnit, setNewPurchaseUnit] = useState('');
  const [newConversionRate, setNewConversionRate] = useState('');
  const [newMinStock, setNewMinStock] = useState('2');
  const [newImportPrice, setNewImportPrice] = useState('0');
  const [creatingIng, setCreatingIng] = useState(false);
  const [quickError, setQuickError] = useState('');

  useEffect(() => {
    if (!open) return;
    const preIng = initialIngredientId
      ? ingredients.find((i) => i.id === initialIngredientId)
      : ingredients[0];

    setRows(preIng ? [buildImportRowDraft(preIng)] : []);

    const resolvedSupplier = initialSupplierId || preIng?.defaultSupplierId || '';
    setSupplierId(resolvedSupplier);
    setOccurredAtLocal(toLocalDateTimeInputValue(new Date()));
    setNote('');
    setError('');

    setQuickCreateOpen(ingredients.length === 0);
    setNewCode(generateIngredientCode(ingredients.length));
    setNewName('');
    setNewCategory('Thực phẩm tươi sống');
    setNewUnit('kg');
    setNewPurchaseUnit('');
    setNewConversionRate('');
    setNewMinStock('2');
    setNewImportPrice('0');
    setQuickError('');
  }, [open, initialIngredientId, initialSupplierId, ingredients]);

  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    for (const ing of ingredients) map.set(ing.id, ing);
    return map;
  }, [ingredients]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === supplierId),
    [suppliers, supplierId]
  );

  const supplierCommonIngredients = useMemo(() => {
    if (!selectedSupplier || selectedSupplier.commonIngredientIds.length === 0) return [];
    return selectedSupplier.commonIngredientIds
      .map((id) => ingredientMap.get(id))
      .filter((item): item is Ingredient => Boolean(item));
  }, [selectedSupplier, ingredientMap]);

  const handleAddRow = () => {
    const usedIds = new Set(rows.map((r) => r.ingredientId).filter(Boolean));
    const nextIng = ingredients.find((ing) => !usedIds.has(ing.id));
    if (!nextIng) return;
    setRows((prev) => [...prev, buildImportRowDraft(nextIng)]);
    setError('');
  };

  const handleRemoveRow = (key: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
    setError('');
  };

  const handleSelectRowIngredient = (key: string, nextIngId: string) => {
    const ing = ingredientMap.get(nextIngId);
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        if (!ing) {
          return {
            ...row,
            ingredientId: nextIngId,
            unitPrice: '0',
            unitMode: 'base',
            conversionRate: '',
          };
        }
        const nextDraft = buildImportRowDraft(ing);
        return { ...nextDraft, key: row.key, quantity: row.quantity || '1' };
      })
    );
    if (!supplierId && ing?.defaultSupplierId) {
      setSupplierId(ing.defaultSupplierId);
    }
    setError('');
  };

  const handleUpdateRow = (
    key: string,
    patch: Partial<Pick<ImportRowDraft, 'quantity' | 'unitPrice' | 'conversionRate'>>
  ) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setError('');
  };

  const handleSwitchRowUnitMode = (key: string, nextMode: 'base' | 'purchase') => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key || row.unitMode === nextMode) return row;
        const ing = ingredientMap.get(row.ingredientId);
        const rate = Math.max(
          1,
          Number(row.conversionRate) || (ing?.conversionRate && ing.conversionRate > 1 ? ing.conversionRate : 1)
        );
        const curPrice = Math.max(0, Number(row.unitPrice) || 0);
        const convertedPrice =
          curPrice > 0
            ? nextMode === 'purchase'
              ? Math.round(curPrice * rate)
              : Math.round(curPrice / rate)
            : ing && ing.lastImportPrice > 0
              ? nextMode === 'purchase'
                ? Math.round(ing.lastImportPrice * rate)
                : Math.round(ing.lastImportPrice)
              : 0;
        return {
          ...row,
          unitMode: nextMode,
          conversionRate:
            nextMode === 'purchase' && (!row.conversionRate || Number(row.conversionRate) <= 1)
              ? String(ing?.conversionRate || rate)
              : row.conversionRate,
          unitPrice: String(convertedPrice),
        };
      })
    );
    setError('');
  };

  const handleQuickAddCommonIngredient = (ing: Ingredient) => {
    setError('');
    setRows((prev) => {
      const existingIdx = prev.findIndex((r) => r.ingredientId === ing.id);
      if (existingIdx >= 0) {
        return prev.map((r, idx) =>
          idx === existingIdx
            ? { ...r, quantity: String(roundQty((Number(r.quantity) || 0) + 1)) }
            : r
        );
      }

      const emptyIdx = prev.findIndex((r) => !r.ingredientId);
      const draft = buildImportRowDraft(ing);
      if (emptyIdx >= 0) {
        return prev.map((r, idx) => (idx === emptyIdx ? { ...draft, key: r.key } : r));
      }

      return [...prev, draft];
    });
  };

  const handleQuickCreateSubmit = async () => {
    setQuickError('');
    const trimmedName = newName.trim();
    const trimmedUnit = newUnit.trim();
    const trimmedPurchaseUnit = newPurchaseUnit.trim();
    const hasRateInput = newConversionRate.trim() !== '';
    const parsedRate = Number(newConversionRate);
    const minStockNum = Math.max(0, Number(newMinStock) || 0);
    const priceNum = Math.max(0, Number(newImportPrice) || 0);

    if (!trimmedName) {
      setQuickError('Vui lòng nhập tên nguyên liệu mới.');
      return;
    }
    if (!trimmedUnit) {
      setQuickError('Vui lòng nhập đơn vị tính cơ bản.');
      return;
    }
    if (trimmedPurchaseUnit && (!hasRateInput || !Number.isFinite(parsedRate) || parsedRate <= 1)) {
      setQuickError('Hệ số quy đổi phải lớn hơn 1 khi đã nhập đơn vị quy đổi.');
      return;
    }
    if (!trimmedPurchaseUnit && hasRateInput && parsedRate > 0) {
      setQuickError('Vui lòng nhập tên đơn vị quy đổi (VD: thùng, lốc) hoặc xóa hệ số.');
      return;
    }
    if (trimmedPurchaseUnit && parsedRate > 100000) {
      setQuickError('Hệ số quy đổi tối đa là 100.000.');
      return;
    }

    const hasDual = Boolean(trimmedPurchaseUnit && parsedRate > 1);

    setCreatingIng(true);
    try {
      const created = await onQuickCreateIngredient({
        code: newCode.trim() || generateIngredientCode(ingredients.length),
        name: trimmedName,
        category: newCategory,
        unit: trimmedUnit,
        ...(hasDual ? { purchaseUnit: trimmedPurchaseUnit, conversionRate: roundQty(parsedRate) } : {}),
        currentStock: 0,
        minStock: minStockNum,
        lastImportPrice: priceNum,
        ...(supplierId ? { defaultSupplierId: supplierId } : {}),
      });

      if (created) {
        setRows((prev) => {
          const emptyIdx = prev.findIndex((r) => !r.ingredientId);
          const newRow = buildImportRowDraft(created);
          if (emptyIdx >= 0) {
            return prev.map((r, idx) => (idx === emptyIdx ? { ...newRow, key: r.key } : r));
          }
          return [...prev, newRow];
        });
        setQuickCreateOpen(false);
        setNewCode(generateIngredientCode(ingredients.length + 1));
        setNewName('');
        setNewPurchaseUnit('');
        setNewConversionRate('');
        setNewImportPrice('0');
        onShowToast(
          'success',
          `Đã tạo và thêm "${created.name}" vào phiếu`,
          hasDual
            ? `Mã: ${created.code} · 1 ${created.purchaseUnit} = ${formatQuantity(created.conversionRate!)} ${created.unit}`
            : `Mã: ${created.code} · ĐVT: ${created.unit}`
        );
      }
    } finally {
      setCreatingIng(false);
    }
  };

  const summary = useMemo(() => {
    let validCount = 0;
    let totalQty = 0;
    let totalValue = 0;
    const units = new Set<string>();

    for (const row of rows) {
      const ing = ingredientMap.get(row.ingredientId);
      const qty = Number(row.quantity) || 0;
      const price = Number(row.unitPrice) || 0;
      const isPurchase = Boolean(ing && hasDualUnit(ing) && row.unitMode === 'purchase');
      const rate = isPurchase ? Math.max(0, Number(row.conversionRate) || 0) : 1;
      const baseQty = isPurchase ? roundQty(qty * rate) : roundQty(qty);

      if (ing) {
        validCount += 1;
        units.add(ing.unit);
      }
      if (qty > 0) {
        if (baseQty > 0) {
          totalQty = roundQty(totalQty + baseQty);
        }
        totalValue += Math.max(0, Math.round(qty * Math.max(0, price)));
      }
    }

    return {
      validCount,
      totalQty,
      totalValue,
      uniformUnit: units.size === 1 ? Array.from(units)[0] : '',
    };
  }, [rows, ingredientMap]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (rows.length === 0) {
      setError('Vui lòng thêm ít nhất 1 nguyên liệu vào phiếu nhập.');
      return;
    }

    const seen = new Set<string>();
    const itemsPayload: CreateImportSlipPayload['items'] = [];
    const conversionNotes: string[] = [];

    for (const row of rows) {
      const ing = ingredientMap.get(row.ingredientId);
      if (!ing) {
        setError('Vui lòng chọn đầy đủ nguyên liệu cho tất cả các dòng.');
        return;
      }
      if (seen.has(ing.id)) {
        setError(`Nguyên liệu "${ing.name}" đang bị trùng dòng trong phiếu.`);
        return;
      }
      seen.add(ing.id);

      const qtyNum = Number(row.quantity);
      const priceNum = Number(row.unitPrice);
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        setError(`Số lượng nhập cho "${ing.name}" phải lớn hơn 0.`);
        return;
      }
      if (!Number.isFinite(priceNum) || priceNum < 0) {
        setError(`Đơn giá nhập cho "${ing.name}" không hợp lệ.`);
        return;
      }

      const isPurchase = Boolean(hasDualUnit(ing) && row.unitMode === 'purchase');
      let rateNum = 1;
      if (isPurchase) {
        rateNum = Number(row.conversionRate);
        if (!Number.isFinite(rateNum) || rateNum <= 1 || rateNum > 100000) {
          setError(`Hệ số quy đổi cho "${ing.name}" phải lớn hơn 1.`);
          return;
        }
        rateNum = roundQty(rateNum);
      }

      const baseQty = isPurchase ? roundQty(qtyNum * rateNum) : roundQty(qtyNum);
      const subtotal = Math.round(qtyNum * priceNum);
      const baseUnitPrice = baseQty > 0 ? Math.round(subtotal / baseQty) : Math.round(priceNum);

      itemsPayload.push({
        ingredientId: ing.id,
        quantity: baseQty,
        unitPrice: baseUnitPrice,
        subtotal,
      });

      if (isPurchase && ing.purchaseUnit) {
        conversionNotes.push(
          `${ing.name}: ${formatQuantity(qtyNum)} ${ing.purchaseUnit} × ${formatQuantity(rateNum)} = ${formatQuantity(baseQty)} ${ing.unit}`
        );
      }
    }

    const parsedDate = occurredAtLocal ? new Date(occurredAtLocal) : new Date();
    const occurredIso = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const userNote = note.trim();
    const convSummary =
      conversionNotes.length > 0 ? `Quy đổi nhập: ${conversionNotes.join('; ')}` : '';
    const finalNote = [userNote, convSummary].filter(Boolean).join(' · ').slice(0, 300);

    setSubmitting(true);
    try {
      const tx = await onSubmitImport({
        ...(supplierId ? { supplierId } : {}),
        items: itemsPayload,
        occurredAt: occurredIso,
        note: finalNote,
      });

      if (tx) {
        const slipItems = getTransactionItems(tx);
        onShowToast(
          'success',
          `Đã lập phiếu nhập ${tx.code}`,
          slipItems.length === 1
            ? `${slipItems[0].ingredientName}: +${formatQuantity(slipItems[0].quantity)} ${
                slipItems[0].unit
              } · Tồn mới: ${formatQuantity(slipItems[0].stockAfter)} ${slipItems[0].unit}`
            : `${slipItems.length} nguyên liệu · Tổng giá trị: ${formatVND(tx.totalAmount || 0)}`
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
      subtitle="Hỗ trợ nhập nhiều mặt hàng cùng lúc; tồn kho và giá nhập gần nhất tự động cập nhật"
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        {/* Supplier Selection & Common Items */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Nguồn cung cấp / Nhà cung cấp
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
            >
              <option value="">-- Không chọn / Nhập lẻ trực tiếp --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.phone ? ` (${s.phone})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Ngày giờ nhập
            </label>
            <input
              type="datetime-local"
              value={occurredAtLocal}
              onChange={(e) => setOccurredAtLocal(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
        </div>

        {supplierCommonIngredients.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-500 mb-1.5">
              Mặt hàng thường nhập (bấm để thêm nhanh hoặc cộng +1 số lượng):
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {supplierCommonIngredients.map((ing) => {
                const matchedRow = rows.find((r) => r.ingredientId === ing.id);
                const qtyInSlip = matchedRow ? Number(matchedRow.quantity) || 0 : 0;

                return (
                  <button
                    key={ing.id}
                    type="button"
                    onClick={() => handleQuickAddCommonIngredient(ing)}
                    className={`min-h-[32px] px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                      matchedRow
                        ? 'bg-teal-700 text-white border-teal-700 font-medium'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {matchedRow ? `+ ${ing.name} (${formatQuantity(qtyInSlip)})` : `+ ${ing.name}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick Create Ingredient Panel */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-800">
              Danh sách nguyên liệu nhập ({rows.length}) *
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuickCreateOpen((prev) => !prev);
                  setQuickError('');
                }}
                className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-teal-700 bg-white border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                {quickCreateOpen ? 'Đóng tạo nhanh' : 'Tạo nhanh nguyên liệu mới'}
              </button>

              <button
                type="button"
                disabled={ingredients.length === 0 || rows.length >= ingredients.length}
                onClick={handleAddRow}
                className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Thêm nguyên liệu vào phiếu
              </button>
            </div>
          </div>

          {quickCreateOpen && (
            <div className="bg-teal-50/50 border border-teal-200 rounded-lg p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-teal-900">
                  Tạo nhanh nguyên liệu mới &amp; đưa vào phiếu
                </div>
                {ingredients.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickCreateOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Thu gọn
                  </button>
                )}
              </div>

              {quickError && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-md px-3 py-2">
                  {quickError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Mã nguyên liệu
                  </label>
                  <input
                    type="text"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="NL027"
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
                    placeholder="VD: Bơ lạt Anchor khối 5kg"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Danh mục
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as IngredientCategory)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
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
                    Đơn vị cơ bản *
                  </label>
                  <input
                    type="text"
                    list="common-units-list"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="lon, chai, kg..."
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                  <datalist id="common-units-list">
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Định mức tối thiểu
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newMinStock}
                    onChange={(e) => setNewMinStock(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Giá nhập lẻ (VNĐ)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={newImportPrice}
                    onChange={(e) => setNewImportPrice(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Đơn vị nhập quy đổi (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={newPurchaseUnit}
                    onChange={(e) => setNewPurchaseUnit(e.target.value)}
                    placeholder="VD: thùng, lốc, hộp..."
                    className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Hệ số quy đổi (1 {newPurchaseUnit.trim() || 'đv lớn'} = ?{' '}
                    {newUnit.trim() || 'đv cơ bản'})
                  </label>
                  <input
                    type="number"
                    min="1.0001"
                    step="any"
                    value={newConversionRate}
                    onChange={(e) => setNewConversionRate(e.target.value)}
                    placeholder="VD: 24"
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={creatingIng}
                  onClick={handleQuickCreateSubmit}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {creatingIng ? 'Đang tạo...' : 'Tạo & thêm vào phiếu'}
                </button>
              </div>
            </div>
          )}

          {/* Rows List */}
          {rows.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-200 rounded-lg p-4 text-center text-xs text-slate-500">
              Chưa có nguyên liệu nào trong phiếu. Hãy tạo nhanh nguyên liệu mới hoặc bấm{' '}
              <span className="font-semibold text-slate-700">+ Thêm nguyên liệu vào phiếu</span>.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
              {rows.map((row, idx) => {
                const selectedIng = ingredientMap.get(row.ingredientId);
                const otherUsedIds = new Set(
                  rows
                    .filter((r) => r.key !== row.key && r.ingredientId)
                    .map((r) => r.ingredientId)
                );
                const dual = hasDualUnit(selectedIng);
                const isPurchase = Boolean(dual && row.unitMode === 'purchase');
                const rateNum = isPurchase ? Math.max(0, Number(row.conversionRate) || 0) : 1;
                const activeUnit =
                  isPurchase && selectedIng?.purchaseUnit
                    ? selectedIng.purchaseUnit
                    : selectedIng?.unit || 'đv';

                const qtyNum = Math.max(0, Number(row.quantity) || 0);
                const priceNum = Math.max(0, Number(row.unitPrice) || 0);
                const baseQty = isPurchase ? roundQty(qtyNum * rateNum) : roundQty(qtyNum);
                const lineSubtotal = Math.round(qtyNum * priceNum);
                const baseUnitPrice =
                  baseQty > 0 ? Math.round(lineSubtotal / baseQty) : Math.round(priceNum);
                const stockBefore = selectedIng?.currentStock ?? 0;
                const stockAfter = roundQty(stockBefore + baseQty);

                return (
                  <div
                    key={row.key}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-5 min-w-0">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Mặt hàng #{idx + 1}
                        </label>
                        <IngredientCombobox
                          ingredients={ingredients}
                          value={row.ingredientId}
                          usedIngredientIds={otherUsedIds}
                          onChange={(nextId) => handleSelectRowIngredient(row.key, nextId)}
                          ariaLabel={`Chọn nguyên liệu dòng ${idx + 1}`}
                          showStock
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Số lượng nhập
                        </label>
                        <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
                          <input
                            type="number"
                            min="0.0001"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              handleUpdateRow(row.key, { quantity: e.target.value })
                            }
                            aria-label="Số lượng nhập"
                            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none"
                          />
                          <span className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border-l border-slate-200 whitespace-nowrap">
                            {activeUnit}
                          </span>
                        </div>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Đơn giá (VNĐ/{activeUnit})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1000"
                          value={row.unitPrice}
                          onChange={(e) =>
                            handleUpdateRow(row.key, { unitPrice: e.target.value })
                          }
                          aria-label="Đơn giá nhập"
                          className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md bg-white focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={rows.length <= 1}
                          onClick={() => handleRemoveRow(row.key)}
                          title="Xóa dòng nguyên liệu"
                          aria-label="Xóa dòng nguyên liệu"
                          className="w-full sm:w-auto min-w-[38px] min-h-[38px] flex items-center justify-center gap-1 px-2 text-red-600 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="sm:hidden text-xs font-medium">Xóa dòng</span>
                        </button>
                      </div>
                    </div>

                    {selectedIng && dual && (
                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/70">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                            Đơn vị nhập:
                          </span>
                          <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-md">
                            <button
                              type="button"
                              onClick={() => handleSwitchRowUnitMode(row.key, 'purchase')}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                                row.unitMode === 'purchase'
                                  ? 'bg-white text-teal-800 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {selectedIng.purchaseUnit}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSwitchRowUnitMode(row.key, 'base')}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                                row.unitMode === 'base'
                                  ? 'bg-white text-teal-800 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {selectedIng.unit}
                            </button>
                          </div>
                        </div>

                        {isPurchase && (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-700">
                            <span className="whitespace-nowrap">
                              1 {selectedIng.purchaseUnit} =
                            </span>
                            <input
                              type="number"
                              min="1.0001"
                              step="any"
                              value={row.conversionRate}
                              onChange={(e) =>
                                handleUpdateRow(row.key, { conversionRate: e.target.value })
                              }
                              aria-label={`Hệ số quy đổi ${selectedIng.name}`}
                              className="w-20 min-h-[28px] px-2 py-0.5 text-xs font-mono font-semibold tabular-nums border border-slate-300 rounded bg-white text-right focus:outline-none focus:border-teal-700"
                            />
                            <span className="whitespace-nowrap">{selectedIng.unit}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedIng && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1.5 border-t border-slate-200/70">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-mono font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                            Tồn: {formatQuantity(stockBefore)} → {formatQuantity(stockAfter)}{' '}
                            {selectedIng.unit}
                          </span>
                          {isPurchase && rateNum > 1 && (
                            <span className="font-mono text-teal-800 tabular-nums whitespace-nowrap">
                              Quy đổi: +{formatQuantity(baseQty)} {selectedIng.unit} (≈{' '}
                              {formatVND(baseUnitPrice)}/{selectedIng.unit})
                            </span>
                          )}
                        </div>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          Thành tiền: {formatVND(lineSubtotal)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Summary Strip */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-slate-500">Tổng số mặt hàng</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap mt-0.5">
              {summary.validCount} nguyên liệu
            </div>
          </div>
          <div>
            <div className="text-slate-500">Tổng số lượng</div>
            <div className="font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap mt-0.5">
              +{formatQuantity(summary.totalQty)}
              {summary.uniformUnit ? ` ${summary.uniformUnit}` : ''}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Tổng giá trị phiếu</div>
            <div className="font-mono font-bold text-teal-800 tabular-nums whitespace-nowrap mt-0.5">
              {formatVND(summary.totalValue)}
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
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Ghi chú chung</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Nhập hàng tổng hợp theo hóa đơn NCC sáng nay..."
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
            disabled={submitting || rows.length === 0}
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
// 2. MULTI-ITEM EXPORT SLIP MODAL
// ============================================================================
interface ExportRowDraft {
  key: string;
  ingredientId: string;
  quantity: string;
  unitMode: 'base' | 'purchase';
  conversionRate: string;
}

function buildExportRowDraft(ing: Ingredient): ExportRowDraft {
  const dual = hasDualUnit(ing);
  return {
    key: generateId('exp_row'),
    ingredientId: ing.id,
    quantity: '1',
    unitMode: 'base',
    conversionRate: dual ? String(ing.conversionRate!) : '',
  };
}

export interface CreateExportSlipPayload {
  items: Array<{
    ingredientId: string;
    quantity: number;
  }>;
  reason: string;
  occurredAt: string;
  note?: string;
}

interface ExportSlipModalProps {
  open: boolean;
  onClose: () => void;
  ingredients: Ingredient[];
  currentUserProfile: UserProfile | null;
  initialIngredientId?: string;
  onSubmitExport: (payload: CreateExportSlipPayload) => Promise<InventoryTransaction | null>;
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
  const [rows, setRows] = useState<ExportRowDraft[]>([]);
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

    setRows(preIng ? [buildExportRowDraft(preIng)] : []);
    setReasonSelect(EXPORT_REASONS[0]);
    setCustomReason('');
    setOccurredAtLocal(toLocalDateTimeInputValue(new Date()));
    setNote('');
    setConfirmOverstock(false);
    setError('');
  }, [open, initialIngredientId, ingredients]);

  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    for (const ing of ingredients) map.set(ing.id, ing);
    return map;
  }, [ingredients]);

  const handleAddRow = () => {
    const usedIds = new Set(rows.map((r) => r.ingredientId).filter(Boolean));
    const nextIng = ingredients.find((ing) => !usedIds.has(ing.id));
    if (!nextIng) return;
    setRows((prev) => [...prev, buildExportRowDraft(nextIng)]);
    setConfirmOverstock(false);
    setError('');
  };

  const handleRemoveRow = (key: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
    setConfirmOverstock(false);
    setError('');
  };

  const handleSelectRowIngredient = (key: string, nextIngId: string) => {
    const ing = ingredientMap.get(nextIngId);
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        if (!ing) {
          return { ...row, ingredientId: nextIngId, unitMode: 'base', conversionRate: '' };
        }
        const draft = buildExportRowDraft(ing);
        return { ...draft, key: row.key, quantity: row.quantity || '1' };
      })
    );
    setConfirmOverstock(false);
    setError('');
  };

  const handleUpdateRow = (
    key: string,
    patch: Partial<Pick<ExportRowDraft, 'quantity' | 'unitMode' | 'conversionRate'>>
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const nextRow = { ...row, ...patch };
        if (patch.unitMode === 'purchase' && (!nextRow.conversionRate || Number(nextRow.conversionRate) <= 1)) {
          const ing = ingredientMap.get(row.ingredientId);
          if (ing?.conversionRate && ing.conversionRate > 1) {
            nextRow.conversionRate = String(ing.conversionRate);
          }
        }
        return nextRow;
      })
    );
    setConfirmOverstock(false);
    setError('');
  };

  const overstockItems = useMemo(() => {
    const warnings: Array<{
      name: string;
      unit: string;
      qty: number;
      stockBefore: number;
      stockAfter: number;
    }> = [];

    for (const row of rows) {
      const ing = ingredientMap.get(row.ingredientId);
      const qty = Number(row.quantity) || 0;
      const isPurchase = Boolean(ing && hasDualUnit(ing) && row.unitMode === 'purchase');
      const rate = isPurchase ? Math.max(0, Number(row.conversionRate) || 0) : 1;
      const baseQty = isPurchase ? roundQty(qty * rate) : roundQty(qty);
      if (ing && baseQty > ing.currentStock) {
        warnings.push({
          name: ing.name,
          unit: ing.unit,
          qty: baseQty,
          stockBefore: ing.currentStock,
          stockAfter: roundQty(ing.currentStock - baseQty),
        });
      }
    }
    return warnings;
  }, [rows, ingredientMap]);

  const summary = useMemo(() => {
    let validCount = 0;
    let totalQty = 0;
    const units = new Set<string>();

    for (const row of rows) {
      const ing = ingredientMap.get(row.ingredientId);
      const qty = Number(row.quantity) || 0;
      const isPurchase = Boolean(ing && hasDualUnit(ing) && row.unitMode === 'purchase');
      const rate = isPurchase ? Math.max(0, Number(row.conversionRate) || 0) : 1;
      const baseQty = isPurchase ? roundQty(qty * rate) : roundQty(qty);

      if (ing) {
        validCount += 1;
        units.add(ing.unit);
      }
      if (baseQty > 0) {
        totalQty = roundQty(totalQty + baseQty);
      }
    }

    return {
      validCount,
      totalQty,
      uniformUnit: units.size === 1 ? Array.from(units)[0] : '',
    };
  }, [rows, ingredientMap]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (rows.length === 0) {
      setError('Vui lòng thêm ít nhất 1 nguyên liệu vào phiếu xuất.');
      return;
    }

    const seen = new Set<string>();
    const itemsPayload: CreateExportSlipPayload['items'] = [];
    const conversionNotes: string[] = [];

    for (const row of rows) {
      const ing = ingredientMap.get(row.ingredientId);
      if (!ing) {
        setError('Vui lòng chọn đầy đủ nguyên liệu cho tất cả các dòng.');
        return;
      }
      if (seen.has(ing.id)) {
        setError(`Nguyên liệu "${ing.name}" đang bị trùng dòng trong phiếu.`);
        return;
      }
      seen.add(ing.id);

      const qtyNum = Number(row.quantity);
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        setError(`Số lượng xuất cho "${ing.name}" phải lớn hơn 0.`);
        return;
      }

      const isPurchase = Boolean(hasDualUnit(ing) && row.unitMode === 'purchase');
      let rateNum = 1;
      if (isPurchase) {
        rateNum = Number(row.conversionRate);
        if (!Number.isFinite(rateNum) || rateNum <= 1 || rateNum > 100000) {
          setError(`Hệ số quy đổi cho "${ing.name}" phải lớn hơn 1.`);
          return;
        }
        rateNum = roundQty(rateNum);
      }

      const baseQty = isPurchase ? roundQty(qtyNum * rateNum) : roundQty(qtyNum);

      itemsPayload.push({
        ingredientId: ing.id,
        quantity: baseQty,
      });

      if (isPurchase && ing.purchaseUnit) {
        conversionNotes.push(
          `${ing.name}: ${formatQuantity(qtyNum)} ${ing.purchaseUnit} × ${formatQuantity(rateNum)} = ${formatQuantity(baseQty)} ${ing.unit}`
        );
      }
    }

    if (overstockItems.length > 0 && !confirmOverstock) {
      setError(
        'Có mặt hàng xuất vượt quá tồn kho hiện tại. Vui lòng tích xác nhận bên dưới hoặc điều chỉnh lại số lượng.'
      );
      return;
    }

    const finalReason =
      reasonSelect === 'Khác' ? customReason.trim() || 'Xuất khác' : reasonSelect;
    const parsedDate = occurredAtLocal ? new Date(occurredAtLocal) : new Date();
    const occurredIso = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const userNote = note.trim();
    const convSummary =
      conversionNotes.length > 0 ? `Quy đổi xuất: ${conversionNotes.join('; ')}` : '';
    const finalNote = [userNote, convSummary].filter(Boolean).join(' · ').slice(0, 300);

    setSubmitting(true);
    try {
      const tx = await onSubmitExport({
        items: itemsPayload,
        reason: finalReason,
        occurredAt: occurredIso,
        note: finalNote,
      });

      if (tx) {
        const slipItems = getTransactionItems(tx);
        onShowToast(
          'success',
          `Đã lập phiếu xuất ${tx.code}`,
          slipItems.length === 1
            ? `${slipItems[0].ingredientName}: -${formatQuantity(slipItems[0].quantity)} ${
                slipItems[0].unit
              } · Tồn còn: ${formatQuantity(slipItems[0].stockAfter)} ${slipItems[0].unit}`
            : `Đã xuất ${slipItems.length} nguyên liệu (${finalReason})`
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
      subtitle="Hỗ trợ xuất nhiều nguyên liệu cùng lúc; tồn kho sẽ trừ ngay khi lưu phiếu"
      maxWidthClass="max-w-3xl"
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

          {/* Reason & Timestamp */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Lý do xuất *
              </label>
              <select
                value={reasonSelect}
                onChange={(e) => setReasonSelect(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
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
                  className="mt-2 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ngày giờ xuất
              </label>
              <input
                type="datetime-local"
                value={occurredAtLocal}
                onChange={(e) => setOccurredAtLocal(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          {/* Dynamic Multi-Item Rows */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                Danh sách nguyên liệu xuất ({rows.length}) *
              </label>
              <button
                type="button"
                disabled={rows.length >= ingredients.length}
                onClick={handleAddRow}
                className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Thêm nguyên liệu vào phiếu
              </button>
            </div>

            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
              {rows.map((row, idx) => {
                const selectedIng = ingredientMap.get(row.ingredientId);
                const otherUsedIds = new Set(
                  rows
                    .filter((r) => r.key !== row.key && r.ingredientId)
                    .map((r) => r.ingredientId)
                );
                const dual = hasDualUnit(selectedIng);
                const isPurchase = Boolean(dual && row.unitMode === 'purchase');
                const rateNum = isPurchase ? Math.max(0, Number(row.conversionRate) || 0) : 1;
                const activeUnit =
                  isPurchase && selectedIng?.purchaseUnit
                    ? selectedIng.purchaseUnit
                    : selectedIng?.unit || 'đv';

                const qtyNum = Math.max(0, Number(row.quantity) || 0);
                const baseQty = isPurchase ? roundQty(qtyNum * rateNum) : roundQty(qtyNum);
                const stockBefore = selectedIng?.currentStock ?? 0;
                const stockAfter = roundQty(stockBefore - baseQty);
                const exceeds = Boolean(selectedIng && baseQty > stockBefore);

                return (
                  <div
                    key={row.key}
                    className={`border rounded-lg p-3 space-y-2.5 ${
                      exceeds
                        ? 'bg-amber-50/40 border-amber-300'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-7 min-w-0">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Mặt hàng #{idx + 1}
                        </label>
                        <IngredientCombobox
                          ingredients={ingredients}
                          value={row.ingredientId}
                          usedIngredientIds={otherUsedIds}
                          onChange={(nextId) => handleSelectRowIngredient(row.key, nextId)}
                          ariaLabel={`Chọn nguyên liệu xuất dòng ${idx + 1}`}
                          showStock
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Số lượng xuất
                        </label>
                        <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
                          <input
                            type="number"
                            min="0.0001"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              handleUpdateRow(row.key, { quantity: e.target.value })
                            }
                            aria-label="Số lượng xuất"
                            className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none"
                          />
                          <span className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border-l border-slate-200 whitespace-nowrap">
                            {activeUnit}
                          </span>
                        </div>
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={rows.length <= 1}
                          onClick={() => handleRemoveRow(row.key)}
                          title="Xóa dòng nguyên liệu"
                          aria-label="Xóa dòng nguyên liệu"
                          className="w-full sm:w-auto min-w-[38px] min-h-[38px] flex items-center justify-center gap-1 px-2 text-red-600 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="sm:hidden text-xs font-medium">Xóa dòng</span>
                        </button>
                      </div>
                    </div>

                    {selectedIng && dual && (
                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/70">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                            Đơn vị xuất:
                          </span>
                          <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-md">
                            <button
                              type="button"
                              onClick={() => handleUpdateRow(row.key, { unitMode: 'base' })}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                                row.unitMode === 'base'
                                  ? 'bg-white text-amber-800 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {selectedIng.unit}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateRow(row.key, { unitMode: 'purchase' })}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                                row.unitMode === 'purchase'
                                  ? 'bg-white text-amber-800 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {selectedIng.purchaseUnit}
                            </button>
                          </div>
                        </div>

                        {isPurchase && (
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-700">
                            <span className="whitespace-nowrap">
                              1 {selectedIng.purchaseUnit} =
                            </span>
                            <input
                              type="number"
                              min="1.0001"
                              step="any"
                              value={row.conversionRate}
                              onChange={(e) =>
                                handleUpdateRow(row.key, { conversionRate: e.target.value })
                              }
                              aria-label={`Hệ số quy đổi ${selectedIng.name}`}
                              className="w-20 min-h-[28px] px-2 py-0.5 text-xs font-mono font-semibold tabular-nums border border-slate-300 rounded bg-white text-right focus:outline-none focus:border-teal-700"
                            />
                            <span className="whitespace-nowrap">{selectedIng.unit}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedIng && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1.5 border-t border-slate-200/70">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span
                            className={`font-mono font-medium tabular-nums whitespace-nowrap ${
                              stockAfter < 0 ? 'text-red-700 font-semibold' : 'text-slate-700'
                            }`}
                          >
                            Tồn: {formatQuantity(stockBefore)} → {formatQuantity(stockAfter)}{' '}
                            {selectedIng.unit}
                          </span>
                          {isPurchase && rateNum > 1 && (
                            <span className="font-mono text-amber-800 tabular-nums whitespace-nowrap">
                              Quy đổi: -{formatQuantity(baseQty)} {selectedIng.unit}
                            </span>
                          )}
                        </div>
                        {exceeds && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-semibold whitespace-nowrap">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Vượt tồn kho!
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Overstock Warning Box */}
          {overstockItems.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    Cảnh báo xuất vượt tồn kho ({overstockItems.length} mặt hàng):
                  </div>
                  <ul className="space-y-0.5 text-[11px] text-amber-900">
                    {overstockItems.map((item, idx) => (
                      <li key={idx}>
                        • <span className="font-medium">{item.name}</span>: xuất{' '}
                        <span className="font-mono font-bold">
                          {formatQuantity(item.qty)} {item.unit}
                        </span>{' '}
                        / tồn{' '}
                        <span className="font-mono font-bold">
                          {formatQuantity(item.stockBefore)} {item.unit}
                        </span>{' '}
                        (tồn sau:{' '}
                        <span className="font-mono font-bold text-red-700">
                          {formatQuantity(item.stockAfter)} {item.unit}
                        </span>
                        )
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-amber-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmOverstock}
                  onChange={(e) => setConfirmOverstock(e.target.checked)}
                  className="rounded border-amber-400 text-teal-700 focus:ring-teal-700"
                />
                <span>Tôi xác nhận xuất vượt tồn kho hiện có cho các mặt hàng cảnh báo</span>
              </label>
            </div>
          )}

          {/* Summary Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-slate-500">Tổng số mặt hàng</div>
              <div className="font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap mt-0.5">
                {summary.validCount} nguyên liệu
              </div>
            </div>
            <div>
              <div className="text-slate-500">Tổng số lượng xuất</div>
              <div className="font-mono font-bold text-amber-700 tabular-nums whitespace-nowrap mt-0.5">
                -{formatQuantity(summary.totalQty)}
                {summary.uniformUnit ? ` ${summary.uniformUnit}` : ''}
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
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Ghi chú chung</label>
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
              disabled={submitting || rows.length === 0}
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
// 3. SLIP DETAIL MODAL (SUPPORTS MULTI-ITEM & SINGLE-ITEM SLIPS)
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
  const items = getTransactionItems(transaction);
  const showPricing = isImport && transaction.source !== 'pos_auto';

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title={`Chi tiết ${isImport ? 'Phiếu Nhập kho' : 'Phiếu Xuất kho'} ${transaction.code}`}
      subtitle={formatDateTimeVN(transaction.occurredAt)}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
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
            {transaction.source === 'pos_auto' && (
              <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap">
                {isImport ? 'Hoàn kho HĐ' : 'Tự động POS'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-xs font-medium rounded bg-white border border-slate-200 text-slate-700 whitespace-nowrap">
              {items.length} nguyên liệu
            </span>
            <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
              {transaction.code}
            </span>
          </div>
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 border border-slate-200 rounded-lg p-4 text-sm">
          <div>
            <div className="text-xs text-slate-500">Thời gian lập phiếu</div>
            <div className="font-mono text-xs text-slate-800 tabular-nums mt-1">
              {formatDateTimeVN(transaction.occurredAt)}
            </div>
          </div>

          {showPricing ? (
            <div>
              <div className="text-xs text-slate-500">Nguồn cung cấp</div>
              <div className="font-medium text-slate-900 mt-0.5">
                {transaction.supplierName || 'Không chọn / Nhập lẻ'}
              </div>
            </div>
          ) : (
            <div>
              <div className="text-xs text-slate-500">
                {isImport ? 'Lý do hoàn kho (Tự động)' : 'Lý do xuất kho'}
              </div>
              <div className="font-medium text-slate-900 mt-0.5">
                {transaction.reason || (isImport ? 'Hoàn kho khi xóa hóa đơn' : 'Xuất bếp / Pha chế')}
              </div>
            </div>
          )}

          <div>
            <div className="text-xs text-slate-500">Người lập phiếu</div>
            {transaction.createdByName ? (
              <div className="mt-0.5 text-xs">
                <span className="font-semibold text-slate-900">{transaction.createdByName}</span>
                {transaction.createdByRole && (
                  <span className="ml-1.5 text-teal-700 font-medium">
                    ({transaction.createdByRole === 'admin' ? 'Quản lý' : 'Nhân viên'})
                  </span>
                )}
                {transaction.createdByEmail && (
                  <div className="text-slate-500 break-all">{transaction.createdByEmail}</div>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-400 italic mt-0.5">Hệ thống / Không rõ</div>
            )}
          </div>

          {showPricing && (
            <div>
              <div className="text-xs text-slate-500">Tổng giá trị phiếu</div>
              <div className="font-mono font-bold text-teal-700 tabular-nums whitespace-nowrap mt-0.5">
                {formatVND(transaction.totalAmount || 0)}
              </div>
            </div>
          )}

          {transaction.note && (
            <div className="sm:col-span-2 pt-2 border-t border-slate-100">
              <div className="text-xs text-slate-500">Ghi chú</div>
              <div className="text-xs text-slate-700 mt-0.5">{transaction.note}</div>
            </div>
          )}
        </div>

        {/* Item Breakdown */}
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs font-semibold text-slate-700">
            Chi tiết danh sách nguyên liệu ({items.length})
          </div>

          {/* Mobile Item Cards */}
          <div className="sm:hidden divide-y divide-slate-100">
            {items.map((item, idx) => (
              <div key={`${item.ingredientId}_${idx}`} className="p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-slate-500 mr-1.5">
                      {item.ingredientCode}
                    </span>
                    <span className="font-medium text-sm text-slate-900">{item.ingredientName}</span>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums whitespace-nowrap shrink-0 ${
                      isImport ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {isImport ? '+' : '-'}
                    {formatQuantity(item.quantity)} {item.unit}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    Tồn: {formatQuantity(item.stockBefore)} → {formatQuantity(item.stockAfter)}{' '}
                    {item.unit}
                  </span>
                  {showPricing && (
                    <span className="font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {formatVND(item.subtotal ?? Math.round((item.unitPrice || 0) * item.quantity))}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Item Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="text-left font-semibold px-4 py-2.5 whitespace-nowrap">
                    Nguyên liệu
                  </th>
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">
                    Số lượng
                  </th>
                  <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">
                    Biến động tồn
                  </th>
                  {showPricing && (
                    <>
                      <th className="text-right font-semibold px-3 py-2.5 whitespace-nowrap">
                        Đơn giá
                      </th>
                      <th className="text-right font-semibold px-4 py-2.5 whitespace-nowrap">
                        Thành tiền
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => {
                  const rowSubtotal =
                    item.subtotal ?? Math.round((item.unitPrice || 0) * item.quantity);
                  return (
                    <tr key={`${item.ingredientId}_${idx}`}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{item.ingredientName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {item.ingredientCode}
                        </div>
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          isImport ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {isImport ? '+' : '-'}
                        {formatQuantity(item.quantity)} {item.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatQuantity(item.stockBefore)} → {formatQuantity(item.stockAfter)}{' '}
                        {item.unit}
                      </td>
                      {showPricing && (
                        <>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                            {formatVND(item.unitPrice || 0)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatVND(rowSubtotal)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
