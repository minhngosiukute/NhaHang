import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Check,
  Edit3,
  Eye,
  Package,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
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
  getDateKey,
} from '../../utils/format';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import {
  CreateExportSlipPayload,
  CreateImportSlipPayload,
  ExportSlipModal,
  formatDualStock,
  getTransactionItems,
  hasDualUnit,
  ImportSlipModal,
  INGREDIENT_CATEGORIES,
  InventorySlipDetailModal,
} from './InventorySlipModals';

interface InventoryViewProps {
  ingredients: Ingredient[];
  suppliers: Supplier[];
  transactions: InventoryTransaction[];
  currentUserProfile: UserProfile | null;
  onAddIngredient: (payload: {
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
  onUpdateIngredient: (
    ingredientId: string,
    payload: {
      code: string;
      name: string;
      category: IngredientCategory;
      unit: string;
      purchaseUnit?: string;
      conversionRate?: number;
      currentStock?: number;
      minStock: number;
      lastImportPrice: number;
      defaultSupplierId?: string;
    }
  ) => Promise<void>;
  onDeleteIngredient: (ingredientId: string) => Promise<void>;
  onAddSupplier: (payload: Omit<Supplier, 'id'>) => Promise<void>;
  onUpdateSupplier: (supplierId: string, payload: Omit<Supplier, 'id'>) => Promise<void>;
  onDeleteSupplier: (supplierId: string) => Promise<void>;
  onCreateImport: (payload: CreateImportSlipPayload) => Promise<InventoryTransaction | null>;
  onCreateExport: (payload: CreateExportSlipPayload) => Promise<InventoryTransaction | null>;
  onSeedInventoryFromMenu?: () => Promise<void>;
  onShowToast: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

type InventoryTab = 'stock' | 'history' | 'suppliers';

export const InventoryView: React.FC<InventoryViewProps> = ({
  ingredients,
  suppliers,
  transactions,
  currentUserProfile,
  onAddIngredient,
  onUpdateIngredient,
  onDeleteIngredient,
  onAddSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
  onCreateImport,
  onCreateExport,
  onSeedInventoryFromMenu,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<InventoryTab>('stock');
  const [seedingInventory, setSeedingInventory] = useState(false);

  // Stock filters
  const [stockSearch, setStockSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | IngredientCategory>('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'low' | 'ok'>('all');

  // History filters
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'import' | 'export'>('all');
  const [txIngredientFilter, setTxIngredientFilter] = useState<string>('all');
  const [txStartDate, setTxStartDate] = useState('');
  const [txEndDate, setTxEndDate] = useState('');
  const [txSearch, setTxSearch] = useState('');

  // Suppliers search
  const [supplierSearch, setSupplierSearch] = useState('');

  // Slip modals state
  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    ingredientId?: string;
    supplierId?: string;
  }>({ open: false });
  const [exportModalState, setExportModalState] = useState<{
    open: boolean;
    ingredientId?: string;
  }>({ open: false });
  const [viewingSlip, setViewingSlip] = useState<InventoryTransaction | null>(null);

  // Ingredient CRUD modal state
  const [ingModalOpen, setIngModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [ingCode, setIngCode] = useState('');
  const [ingName, setIngName] = useState('');
  const [ingCategory, setIngCategory] = useState<IngredientCategory>('Thực phẩm tươi sống');
  const [ingUnit, setIngUnit] = useState('kg');
  const [ingUnitTouched, setIngUnitTouched] = useState(false);
  const [ingPurchaseUnit, setIngPurchaseUnit] = useState('');
  const [ingConversionRate, setIngConversionRate] = useState('');
  const [ingInitialStock, setIngInitialStock] = useState('0');
  const [ingMinStock, setIngMinStock] = useState('2');
  const [ingPrice, setIngPrice] = useState('0');
  const [ingSupplierId, setIngSupplierId] = useState('');
  const [ingError, setIngError] = useState('');
  const [savingIng, setSavingIng] = useState(false);

  // Supplier CRUD modal state
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supNote, setSupNote] = useState('');
  const [supIngredientIds, setSupIngredientIds] = useState<string[]>([]);
  const [supError, setSupError] = useState('');
  const [savingSup, setSavingSup] = useState(false);

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'ingredient' | 'supplier';
    id: string;
    label: string;
  } | null>(null);

  const supplierMap = useMemo(() => {
    const map = new Map<string, Supplier>();
    for (const s of suppliers) map.set(s.id, s);
    return map;
  }, [suppliers]);

  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    for (const i of ingredients) map.set(i.id, i);
    return map;
  }, [ingredients]);

  const kpis = useMemo(() => {
    const lowStockCount = ingredients.filter((i) => i.currentStock <= i.minStock).length;
    const importCount = transactions.filter((t) => t.type === 'import').length;
    const exportCount = transactions.filter((t) => t.type === 'export').length;
    return {
      totalIngredients: ingredients.length,
      lowStockCount,
      totalSuppliers: suppliers.length,
      importCount,
      exportCount,
      totalTransactions: transactions.length,
    };
  }, [ingredients, suppliers, transactions]);

  const filteredIngredients = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return ingredients.filter((ing) => {
      if (categoryFilter !== 'all' && ing.category !== categoryFilter) return false;
      const isLow = ing.currentStock <= ing.minStock;
      if (stockStatusFilter === 'low' && !isLow) return false;
      if (stockStatusFilter === 'ok' && isLow) return false;
      if (q) {
        const supName = ing.defaultSupplierId
          ? supplierMap.get(ing.defaultSupplierId)?.name.toLowerCase() || ''
          : '';
        if (
          !ing.code.toLowerCase().includes(q) &&
          !ing.name.toLowerCase().includes(q) &&
          !ing.category.toLowerCase().includes(q) &&
          !supName.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [ingredients, stockSearch, categoryFilter, stockStatusFilter, supplierMap]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txTypeFilter !== 'all' && tx.type !== txTypeFilter) return false;
      const items = getTransactionItems(tx);

      if (
        txIngredientFilter !== 'all' &&
        tx.ingredientId !== txIngredientFilter &&
        !items.some((item) => item.ingredientId === txIngredientFilter)
      ) {
        return false;
      }

      if (txStartDate || txEndDate) {
        const txDateKey = getDateKey(new Date(tx.occurredAt));
        if (txStartDate && txDateKey < txStartDate) return false;
        if (txEndDate && txDateKey > txEndDate) return false;
      }

      if (q) {
        const matchCode = tx.code.toLowerCase().includes(q);
        const matchIng =
          tx.ingredientName.toLowerCase().includes(q) ||
          tx.ingredientCode.toLowerCase().includes(q) ||
          items.some(
            (item) =>
              item.ingredientName.toLowerCase().includes(q) ||
              item.ingredientCode.toLowerCase().includes(q)
          );
        const matchSup = tx.supplierName?.toLowerCase().includes(q);
        const matchReason = tx.reason?.toLowerCase().includes(q);
        const matchCreator =
          tx.createdByName?.toLowerCase().includes(q) ||
          tx.createdByEmail?.toLowerCase().includes(q);
        if (!matchCode && !matchIng && !matchSup && !matchReason && !matchCreator) return false;
      }
      return true;
    });
  }, [
    transactions,
    txTypeFilter,
    txIngredientFilter,
    txStartDate,
    txEndDate,
    txSearch,
  ]);

  const totalFilteredImportValue = useMemo(
    () =>
      filteredTransactions
        .filter((t) => t.type === 'import')
        .reduce((sum, t) => sum + (t.totalAmount || 0), 0),
    [filteredTransactions]
  );

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q)) ||
        (s.note && s.note.toLowerCase().includes(q))
    );
  }, [suppliers, supplierSearch]);

  // --- INGREDIENT CRUD HANDLERS ---
  const openAddIngredient = () => {
    setEditingIng(null);
    setIngCode(generateIngredientCode(ingredients.length));
    setIngName('');
    setIngCategory('Thực phẩm tươi sống');
    setIngUnit('kg');
    setIngUnitTouched(false);
    setIngPurchaseUnit('');
    setIngConversionRate('');
    setIngInitialStock('0');
    setIngMinStock('2');
    setIngPrice('0');
    setIngSupplierId('');
    setIngError('');
    setIngModalOpen(true);
  };

  const openEditIngredient = (ing: Ingredient) => {
    setEditingIng(ing);
    setIngCode(ing.code);
    setIngName(ing.name);
    setIngCategory(ing.category);
    setIngUnit(ing.unit);
    setIngUnitTouched(true);
    setIngPurchaseUnit(ing.purchaseUnit || '');
    setIngConversionRate(
      ing.conversionRate && ing.conversionRate > 1 ? String(ing.conversionRate) : ''
    );
    setIngInitialStock(String(ing.currentStock));
    setIngMinStock(String(ing.minStock));
    setIngPrice(String(ing.lastImportPrice));
    setIngSupplierId(ing.defaultSupplierId || '');
    setIngError('');
    setIngModalOpen(true);
  };

  const handleCategoryChange = (nextCategory: IngredientCategory) => {
    setIngCategory(nextCategory);
    if (!editingIng && !ingUnitTouched) {
      setIngUnit(nextCategory === 'Đồ uống / Pha chế' ? 'lon' : 'kg');
    }
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    setIngError('');

    const code = ingCode.trim();
    const name = ingName.trim();
    const unit = ingUnit.trim();
    const purchaseUnit = ingPurchaseUnit.trim().slice(0, 30);
    const hasRateInput = ingConversionRate.trim() !== '';
    const parsedRate = Number(ingConversionRate);
    const parsedStock = Number(ingInitialStock);
    const minStock = Number(ingMinStock) || 0;
    const lastPrice = Number(ingPrice) || 0;

    if (!code) {
      setIngError('Vui lòng nhập mã nguyên liệu.');
      return;
    }
    if (!name) {
      setIngError('Vui lòng nhập tên nguyên liệu.');
      return;
    }
    if (!unit) {
      setIngError('Vui lòng nhập đơn vị tính cơ bản.');
      return;
    }
    if (!Number.isFinite(parsedStock) || parsedStock < -1000000 || parsedStock > 10000000) {
      setIngError('Số lượng tồn kho không hợp lệ.');
      return;
    }
    if (!editingIng && parsedStock < 0) {
      setIngError('Tồn kho ban đầu không được âm.');
      return;
    }
    if (purchaseUnit && purchaseUnit.toLowerCase() === unit.toLowerCase()) {
      setIngError(
        `Đơn vị nhập quy đổi ("${purchaseUnit}") không được trùng với đơn vị cơ bản ("${unit}").`
      );
      return;
    }
    if (purchaseUnit && (!hasRateInput || !Number.isFinite(parsedRate) || parsedRate <= 1)) {
      setIngError('Hệ số quy đổi phải lớn hơn 1 khi đã nhập đơn vị nhập quy đổi.');
      return;
    }
    if (!purchaseUnit && hasRateInput && parsedRate > 0) {
      setIngError('Vui lòng nhập tên đơn vị nhập quy đổi (VD: thùng, lốc) hoặc xóa hệ số quy đổi.');
      return;
    }
    if (purchaseUnit && parsedRate > 100000) {
      setIngError('Hệ số quy đổi tối đa là 100.000.');
      return;
    }
    if (minStock < 0 || lastPrice < 0) {
      setIngError('Định mức tối thiểu và đơn giá không được âm.');
      return;
    }

    const hasDual = Boolean(
      purchaseUnit &&
        purchaseUnit.toLowerCase() !== unit.toLowerCase() &&
        parsedRate > 1
    );
    const roundedRate = hasDual ? Math.round(parsedRate * 10000) / 10000 : undefined;
    const roundedStock = Math.round(parsedStock * 10000) / 10000;

    setSavingIng(true);
    try {
      if (editingIng) {
        await onUpdateIngredient(editingIng.id, {
          code,
          name,
          category: ingCategory,
          unit,
          ...(hasDual ? { purchaseUnit, conversionRate: roundedRate } : {}),
          currentStock: roundedStock,
          minStock,
          lastImportPrice: lastPrice,
          ...(ingSupplierId ? { defaultSupplierId: ingSupplierId } : {}),
        });
        onShowToast('success', `Đã cập nhật nguyên liệu ${name}`);
      } else {
        await onAddIngredient({
          code,
          name,
          category: ingCategory,
          unit,
          ...(hasDual ? { purchaseUnit, conversionRate: roundedRate } : {}),
          currentStock: roundedStock,
          minStock,
          lastImportPrice: lastPrice,
          ...(ingSupplierId ? { defaultSupplierId: ingSupplierId } : {}),
        });
        onShowToast('success', `Đã thêm nguyên liệu ${name}`);
      }
      setIngModalOpen(false);
    } finally {
      setSavingIng(false);
    }
  };

  // --- SUPPLIER CRUD HANDLERS ---
  const openAddSupplier = () => {
    setEditingSup(null);
    setSupName('');
    setSupPhone('');
    setSupNote('');
    setSupIngredientIds([]);
    setSupError('');
    setSupModalOpen(true);
  };

  const openEditSupplier = (sup: Supplier) => {
    setEditingSup(sup);
    setSupName(sup.name);
    setSupPhone(sup.phone || '');
    setSupNote(sup.note || '');
    setSupIngredientIds(sup.commonIngredientIds || []);
    setSupError('');
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupError('');
    if (!supName.trim()) {
      setSupError('Vui lòng nhập tên nguồn cung cấp / nhà cung cấp.');
      return;
    }

    setSavingSup(true);
    try {
      const payload: Omit<Supplier, 'id'> = {
        name: supName.trim(),
        ...(supPhone.trim() ? { phone: supPhone.trim() } : {}),
        ...(supNote.trim() ? { note: supNote.trim() } : {}),
        commonIngredientIds: supIngredientIds,
      };
      if (editingSup) {
        await onUpdateSupplier(editingSup.id, payload);
        onShowToast('success', `Đã cập nhật nguồn cung cấp ${payload.name}`);
      } else {
        await onAddSupplier(payload);
        onShowToast('success', `Đã thêm nguồn cung cấp ${payload.name}`);
      }
      setSupModalOpen(false);
    } finally {
      setSavingSup(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'ingredient') {
      await onDeleteIngredient(confirmDelete.id);
      onShowToast('info', `Đã xóa nguyên liệu ${confirmDelete.label}`);
    } else {
      await onDeleteSupplier(confirmDelete.id);
      onShowToast('info', `Đã xóa nguồn cung cấp ${confirmDelete.label}`);
    }
    setConfirmDelete(null);
  };

  const canSeedInventory = Boolean(
    onSeedInventoryFromMenu &&
      currentUserProfile?.isActive &&
      (currentUserProfile.role === 'admin' || currentUserProfile.permissions?.resetData)
  );

  const handleSeedInventoryFromMenu = async () => {
    if (!onSeedInventoryFromMenu || seedingInventory) return;
    setSeedingInventory(true);
    try {
      await onSeedInventoryFromMenu();
      onShowToast(
        'success',
        'Đã nạp danh mục kho theo thực đơn',
        'Nguyên liệu, nguồn cung cấp và phiếu nhập/xuất mẫu đã được đồng bộ lên Firestore.'
      );
    } finally {
      setSeedingInventory(false);
    }
  };

  const hasHistoryFilter =
    txTypeFilter !== 'all' ||
    txIngredientFilter !== 'all' ||
    Boolean(txStartDate) ||
    Boolean(txEndDate) ||
    Boolean(txSearch.trim());

  return (
    <div className="space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Mặt hàng nguyên liệu</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {kpis.totalIngredients}
            </span>
            <span className="text-xs text-slate-500">Đang theo dõi</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Cảnh báo định mức</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                kpis.lowStockCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {kpis.lowStockCount}
            </span>
            <span
              className={`text-xs font-medium ${
                kpis.lowStockCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {kpis.lowStockCount > 0 ? 'Sắp hết / Hết hàng' : 'Đủ định mức'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Nguồn cung cấp</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {kpis.totalSuppliers}
            </span>
            <span className="text-xs text-slate-500">Nhà cung cấp</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Phiếu nhập / xuất kho</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-teal-700 font-mono tabular-nums whitespace-nowrap">
              {kpis.totalTransactions}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              {kpis.importCount} nhập · {kpis.exportCount} xuất
            </span>
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs & Global Slip Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        <div className="w-full md:w-auto overflow-x-auto no-scrollbar">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('stock')}
              className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'stock'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Boxes className="w-4 h-4 shrink-0" />
              Kho nguyên liệu ({ingredients.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'history'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              Lịch sử Nhập / Xuất ({transactions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('suppliers')}
              className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'suppliers'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="w-4 h-4 shrink-0" />
              Nguồn cung cấp ({suppliers.length})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:items-center gap-2.5 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setImportModalState({ open: true })}
            className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowDownLeft className="w-4 h-4 shrink-0" />
            Lập phiếu Nhập kho
          </button>
          <button
            type="button"
            onClick={() => setExportModalState({ open: true })}
            className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUpRight className="w-4 h-4 shrink-0" />
            Lập phiếu Xuất kho
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: INGREDIENTS STOCK                                          */}
      {/* ================================================================= */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-2">
              <div className="w-full sm:w-auto overflow-x-auto no-scrollbar">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { key: 'all', label: 'Tất cả' },
                      { key: 'low', label: `Sắp hết (${kpis.lowStockCount})` },
                      { key: 'ok', label: 'Còn đủ' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setStockStatusFilter(opt.key)}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        stockStatusFilter === opt.key
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | IngredientCategory)}
                aria-label="Lọc theo danh mục nguyên liệu"
                className="w-full sm:w-auto min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-700"
              >
                <option value="all">Tất cả danh mục</option>
                {INGREDIENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Tìm mã, tên nguyên liệu, NCC..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <button
                type="button"
                onClick={openAddIngredient}
                className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Thêm nguyên liệu
              </button>
            </div>
          </div>

          {/* Ingredients List (Mobile Cards + Desktop Table) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Mobile Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredIngredients.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <Package className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-medium text-slate-700">
                    {ingredients.length === 0
                      ? 'Kho nguyên liệu chưa có mặt hàng nào.'
                      : 'Không có nguyên liệu nào khớp với bộ lọc hiện tại.'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {ingredients.length === 0
                      ? 'Thêm nguyên liệu mới hoặc lập phiếu nhập kho đầu tiên để bắt đầu theo dõi tồn kho.'
                      : 'Hãy thử đổi từ khóa tìm kiếm hoặc chọn trạng thái khác.'}
                  </p>
                  {ingredients.length === 0 && (
                    <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={openAddIngredient}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Thêm nguyên liệu
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportModalState({ open: true })}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        Lập phiếu Nhập kho
                      </button>
                      {canSeedInventory && (
                        <button
                          type="button"
                          disabled={seedingInventory}
                          onClick={handleSeedInventoryFromMenu}
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
                        >
                          <RotateCcw
                            className={`w-3.5 h-3.5 ${seedingInventory ? 'animate-spin' : ''}`}
                          />
                          {seedingInventory ? 'Đang nạp...' : 'Nạp nguyên liệu theo thực đơn'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                filteredIngredients.map((ing) => {
                  const isEmpty = ing.currentStock <= 0;
                  const isLow = ing.currentStock <= ing.minStock;
                  const defaultSup = ing.defaultSupplierId
                    ? supplierMap.get(ing.defaultSupplierId)
                    : undefined;
                  const dualStockText = formatDualStock(ing);

                  return (
                    <div key={ing.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                              {ing.code}
                            </span>
                            <span className="text-[11px] text-slate-500">{ing.category}</span>
                          </div>
                          <div className="font-semibold text-sm text-slate-900 mt-0.5">
                            {ing.name}
                          </div>
                          {hasDualUnit(ing) && (
                            <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                              Quy đổi: 1 {ing.purchaseUnit} = {formatQuantity(ing.conversionRate!)}{' '}
                              {ing.unit}
                            </div>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border whitespace-nowrap shrink-0 ${
                            isEmpty
                              ? 'text-red-700 bg-red-50 border-red-200'
                              : isLow
                                ? 'text-amber-700 bg-amber-50 border-amber-200'
                                : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                          }`}
                        >
                          {(isEmpty || isLow) && <AlertTriangle className="w-3 h-3" />}
                          {isEmpty ? 'Hết hàng' : isLow ? 'Sắp hết' : 'Còn đủ'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs bg-slate-50 border border-slate-100 rounded-lg p-3">
                        <div>
                          <div className="text-[11px] text-slate-500">Tồn kho hiện tại</div>
                          <div
                            className={`font-mono font-bold tabular-nums whitespace-nowrap mt-0.5 ${
                              isEmpty
                                ? 'text-red-700'
                                : isLow
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                            }`}
                          >
                            {formatQuantity(ing.currentStock)} {ing.unit}
                          </div>
                          {dualStockText && (
                            <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                              {dualStockText}
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Định mức cảnh báo</div>
                          <div className="font-mono font-medium text-slate-700 tabular-nums whitespace-nowrap mt-0.5">
                            {formatQuantity(ing.minStock)} {ing.unit}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Giá nhập gần nhất</div>
                          <div className="font-mono font-medium text-slate-800 tabular-nums whitespace-nowrap mt-0.5">
                            {ing.lastImportPrice > 0
                              ? `${formatVND(ing.lastImportPrice)}/${ing.unit}`
                              : '—'}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-500">Nguồn cung cấp</div>
                          <div className="font-medium text-slate-800 truncate mt-0.5">
                            {defaultSup ? defaultSup.name : 'Chưa gắn NCC'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setImportModalState({
                              open: true,
                              ingredientId: ing.id,
                              supplierId: ing.defaultSupplierId,
                            })
                          }
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                          Nhập
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportModalState({ open: true, ingredientId: ing.id })}
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          Xuất
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditIngredient(ing)}
                          aria-label={`Sửa ${ing.name}`}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'ingredient',
                              id: ing.id,
                              label: `${ing.code} · ${ing.name}`,
                            })
                          }
                          aria-label={`Xóa ${ing.name}`}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-semibold px-5 py-3.5 whitespace-nowrap">Mã NL</th>
                    <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">
                      Tên nguyên liệu &amp; Danh mục
                    </th>
                    <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">ĐVT</th>
                    <th className="text-right font-semibold px-4 py-3.5 whitespace-nowrap">
                      Tồn kho hiện tại
                    </th>
                    <th className="text-right font-semibold px-4 py-3.5 whitespace-nowrap">
                      Định mức cảnh báo
                    </th>
                    <th className="text-right font-semibold px-4 py-3.5 whitespace-nowrap">
                      Giá nhập gần nhất
                    </th>
                    <th className="text-center font-semibold px-4 py-3.5 whitespace-nowrap">
                      Nguồn cung cấp
                    </th>
                    <th className="text-center font-semibold px-5 py-3.5 whitespace-nowrap">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIngredients.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-12 text-center">
                        <Package className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                        <p className="text-sm font-medium text-slate-700">
                          {ingredients.length === 0
                            ? 'Kho nguyên liệu chưa có mặt hàng nào.'
                            : 'Không có nguyên liệu nào khớp với bộ lọc hiện tại.'}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          {ingredients.length === 0
                            ? 'Thêm nguyên liệu mới hoặc lập phiếu nhập kho đầu tiên để bắt đầu theo dõi tồn kho.'
                            : 'Hãy thử đổi từ khóa tìm kiếm hoặc chọn trạng thái khác.'}
                        </p>
                        {ingredients.length === 0 && (
                          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                            <button
                              type="button"
                              onClick={openAddIngredient}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Thêm nguyên liệu
                            </button>
                            <button
                              type="button"
                              onClick={() => setImportModalState({ open: true })}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                            >
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              Lập phiếu Nhập kho
                            </button>
                            {canSeedInventory && (
                              <button
                                type="button"
                                disabled={seedingInventory}
                                onClick={handleSeedInventoryFromMenu}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50"
                              >
                                <RotateCcw
                                  className={`w-3.5 h-3.5 ${seedingInventory ? 'animate-spin' : ''}`}
                                />
                                {seedingInventory
                                  ? 'Đang nạp...'
                                  : 'Nạp nguyên liệu theo thực đơn'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredIngredients.map((ing) => {
                      const isEmpty = ing.currentStock <= 0;
                      const isLow = ing.currentStock <= ing.minStock;
                      const defaultSup = ing.defaultSupplierId
                        ? supplierMap.get(ing.defaultSupplierId)
                        : undefined;
                      const dualStockText = formatDualStock(ing);

                      return (
                        <tr key={ing.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {ing.code}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-slate-900">{ing.name}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{ing.category}</div>
                          </td>
                          <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                            <div>{ing.unit}</div>
                            {hasDualUnit(ing) && (
                              <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                                1 {ing.purchaseUnit} = {formatQuantity(ing.conversionRate!)}{' '}
                                {ing.unit}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div
                              className={`font-mono font-bold tabular-nums ${
                                isEmpty
                                  ? 'text-red-700'
                                  : isLow
                                    ? 'text-amber-700'
                                    : 'text-slate-900'
                              }`}
                            >
                              {formatQuantity(ing.currentStock)} {ing.unit}
                            </div>
                            {dualStockText && (
                              <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                                {dualStockText}
                              </div>
                            )}
                            <div
                              className={`text-[11px] font-medium mt-0.5 ${
                                isEmpty
                                  ? 'text-red-600'
                                  : isLow
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {isEmpty ? (
                                <span className="inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  Hết hàng
                                </span>
                              ) : isLow ? (
                                <span className="inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  Sắp hết
                                </span>
                              ) : (
                                'Còn đủ'
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatQuantity(ing.minStock)} {ing.unit}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                            {ing.lastImportPrice > 0
                              ? `${formatVND(ing.lastImportPrice)}/${ing.unit}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600 text-center whitespace-nowrap">
                            {defaultSup ? (
                              <span className="font-medium text-slate-800">{defaultSup.name}</span>
                            ) : (
                              <span className="text-slate-400">Chưa gắn NCC</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1.5 flex-nowrap whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setImportModalState({
                                    open: true,
                                    ingredientId: ing.id,
                                    supplierId: ing.defaultSupplierId,
                                  })
                                }
                                title="Nhập kho nguyên liệu này"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors whitespace-nowrap"
                              >
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                                Nhập
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setExportModalState({ open: true, ingredientId: ing.id })
                                }
                                title="Xuất kho nguyên liệu này"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                                Xuất
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditIngredient(ing)}
                                title="Sửa thông tin nguyên liệu"
                                className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: 'ingredient',
                                    id: ing.id,
                                    label: `${ing.code} · ${ing.name}`,
                                  })
                                }
                                title="Xóa nguyên liệu"
                                className="p-1.5 text-red-600 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: IMPORT / EXPORT TRANSACTION HISTORY                        */}
      {/* ================================================================= */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-2">
                <div className="w-full sm:w-auto overflow-x-auto no-scrollbar">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { key: 'all', label: 'Tất cả phiếu' },
                        { key: 'import', label: 'Nhập kho' },
                        { key: 'export', label: 'Xuất kho' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setTxTypeFilter(opt.key)}
                        className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          txTypeFilter === opt.key
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <select
                  value={txIngredientFilter}
                  onChange={(e) => setTxIngredientFilter(e.target.value)}
                  aria-label="Lọc theo nguyên liệu"
                  className="w-full sm:w-auto min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-teal-700"
                >
                  <option value="all">Tất cả nguyên liệu</option>
                  {ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.code} · {ing.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-600 w-full sm:w-auto">
                  <span className="shrink-0">Từ</span>
                  <input
                    type="date"
                    value={txStartDate}
                    onChange={(e) => setTxStartDate(e.target.value)}
                    aria-label="Từ ngày"
                    className="flex-1 sm:flex-none min-w-0 min-h-[40px] px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                  <span className="shrink-0">đến</span>
                  <input
                    type="date"
                    value={txEndDate}
                    onChange={(e) => setTxEndDate(e.target.value)}
                    aria-label="Đến ngày"
                    className="flex-1 sm:flex-none min-w-0 min-h-[40px] px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                  />
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    placeholder="Tìm mã phiếu, NCC, người lập..."
                    className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                </div>

                {hasHistoryFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setTxTypeFilter('all');
                      setTxIngredientFilter('all');
                      setTxStartDate('');
                      setTxEndDate('');
                      setTxSearch('');
                    }}
                    className="w-full sm:w-auto min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                  >
                    Xóa lọc
                  </button>
                )}
              </div>
            </div>

            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-slate-100 tabular-nums">
              <span className="whitespace-nowrap">
                Đang hiển thị{' '}
                <span className="font-semibold text-slate-900">{filteredTransactions.length}</span>{' '}
                phiếu
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span>
                Tổng giá trị nhập kho theo bộ lọc:{' '}
                <span className="font-mono font-bold text-teal-700 whitespace-nowrap">
                  {formatVND(totalFilteredImportValue)}
                </span>
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Mobile Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredTransactions.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <Boxes className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-medium text-slate-700">
                    {transactions.length === 0
                      ? 'Chưa có phiếu nhập hoặc xuất kho nào được ghi nhận.'
                      : 'Không tìm thấy phiếu nhập/xuất nào khớp với điều kiện lọc.'}
                  </p>
                </div>
              ) : (
                filteredTransactions.map((tx) => {
                  const isImport = tx.type === 'import';
                  const items = getTransactionItems(tx);
                  const isMulti = items.length > 1;
                  return (
                    <div
                      key={tx.id}
                      onClick={() => setViewingSlip(tx)}
                      className="p-4 space-y-2.5 hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              {tx.code}
                            </span>
                            {isImport ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                                Nhập kho
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
                                <ArrowUpRight className="w-3.5 h-3.5" />
                                Xuất kho
                              </span>
                            )}
                            {tx.source === 'pos_auto' && (
                              <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap">
                                {isImport ? 'Hoàn kho HĐ' : 'Tự động POS'}
                              </span>
                            )}
                            {isMulti && (
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                                {items.length} nguyên liệu
                              </span>
                            )}
                          </div>

                          {isMulti ? (
                            <div className="mt-1.5 space-y-1 text-xs">
                              {items.slice(0, 3).map((item) => (
                                <div
                                  key={item.ingredientId}
                                  className="flex items-baseline justify-between gap-2"
                                >
                                  <span className="font-medium text-slate-900 truncate">
                                    {item.ingredientName}{' '}
                                    <span className="font-mono text-[11px] font-normal text-slate-500">
                                      ({item.ingredientCode})
                                    </span>
                                  </span>
                                  <span
                                    className={`font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                                      isImport ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {isImport ? '+' : '-'}
                                    {formatQuantity(item.quantity)} {item.unit}
                                  </span>
                                </div>
                              ))}
                              {items.length > 3 && (
                                <div className="text-[11px] font-medium text-teal-700">
                                  +{items.length - 3} nguyên liệu khác (bấm Xem chi tiết)
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="font-semibold text-sm text-slate-900 mt-1">
                              {items[0].ingredientName}{' '}
                              <span className="font-mono text-xs font-normal text-slate-500 whitespace-nowrap">
                                ({items[0].ingredientCode})
                              </span>
                            </div>
                          )}
                        </div>

                        {!isMulti && (
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
                                isImport ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {isImport ? '+' : '-'}
                              {formatQuantity(items[0].quantity)} {items[0].unit}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 tabular-nums whitespace-nowrap">
                              {formatQuantity(items[0].stockBefore)} →{' '}
                              {formatQuantity(items[0].stockAfter)} {items[0].unit}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                        {isImport ? (
                          tx.source === 'pos_auto' ? (
                            <span>{tx.reason || 'Hoàn kho từ hóa đơn đã xóa'}</span>
                          ) : (
                            <span>
                              {tx.supplierName || 'Nhập lẻ trực tiếp'} ·{' '}
                              <span className="font-mono font-semibold text-slate-800 whitespace-nowrap">
                                {formatVND(tx.totalAmount || 0)}
                              </span>
                            </span>
                          )
                        ) : (
                          <span>{tx.reason || 'Xuất bếp / Pha chế'}</span>
                        )}
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDateTimeVN(tx.occurredAt)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="text-xs text-slate-500 truncate">
                          Người lập:{' '}
                          <span className="font-medium text-slate-800">
                            {tx.createdByName || 'Hệ thống'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingSlip(tx);
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-semibold px-5 py-3.5 whitespace-nowrap">Mã phiếu</th>
                    <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Loại</th>
                    <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Nguyên liệu</th>
                    <th className="text-right font-semibold px-4 py-3.5 whitespace-nowrap">
                      Số lượng &amp; Tồn kho
                    </th>
                    <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">
                      Nguồn / Lý do &amp; Giá trị
                    </th>
                    <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Thời gian</th>
                    <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Người lập</th>
                    <th className="text-right font-semibold px-5 py-3.5 whitespace-nowrap">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-12 text-center">
                        <Boxes className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                        <p className="text-sm font-medium text-slate-700">
                          {transactions.length === 0
                            ? 'Chưa có phiếu nhập hoặc xuất kho nào được ghi nhận.'
                            : 'Không tìm thấy phiếu nhập/xuất nào khớp với điều kiện lọc.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => {
                      const isImport = tx.type === 'import';
                      const items = getTransactionItems(tx);
                      const isMulti = items.length > 1;
                      const totalQty = items.reduce((s, item) => s + item.quantity, 0);
                      return (
                        <tr
                          key={tx.id}
                          onClick={() => setViewingSlip(tx)}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                        >
                          <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap align-top">
                            {tx.code}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap align-top">
                            {isImport ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                                Nhập kho
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
                                <ArrowUpRight className="w-3.5 h-3.5" />
                                Xuất kho
                              </span>
                            )}
                            {tx.source === 'pos_auto' && (
                              <div className="mt-1">
                                <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap">
                                  {isImport ? 'Hoàn kho HĐ' : 'Tự động POS'}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            {isMulti ? (
                              <div className="space-y-1">
                                <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                                  {items.length} nguyên liệu
                                </span>
                                <div className="space-y-0.5 text-xs">
                                  {items.slice(0, 3).map((item) => (
                                    <div
                                      key={item.ingredientId}
                                      className="text-slate-800 truncate max-w-[240px]"
                                    >
                                      <span className="font-mono text-[11px] text-slate-500">
                                        {item.ingredientCode}
                                      </span>{' '}
                                      · {item.ingredientName}{' '}
                                      <span
                                        className={`font-mono font-semibold ${
                                          isImport ? 'text-emerald-700' : 'text-amber-700'
                                        }`}
                                      >
                                        ({isImport ? '+' : '-'}
                                        {formatQuantity(item.quantity)} {item.unit})
                                      </span>
                                    </div>
                                  ))}
                                  {items.length > 3 && (
                                    <div className="text-[11px] font-medium text-teal-700">
                                      +{items.length - 3} nguyên liệu khác
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="font-medium text-slate-900">
                                  {items[0].ingredientName}
                                </div>
                                <div className="text-xs font-mono text-slate-500 whitespace-nowrap">
                                  {items[0].ingredientCode}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap align-top">
                            {isMulti ? (
                              <>
                                <div
                                  className={`font-mono font-bold tabular-nums whitespace-nowrap ${
                                    isImport ? 'text-emerald-700' : 'text-amber-700'
                                  }`}
                                >
                                  {items.length} mặt hàng
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5 whitespace-nowrap">
                                  Tổng SL: {isImport ? '+' : '-'}
                                  {formatQuantity(totalQty)}
                                </div>
                              </>
                            ) : (
                              <>
                                <div
                                  className={`font-mono font-bold tabular-nums whitespace-nowrap ${
                                    isImport ? 'text-emerald-700' : 'text-amber-700'
                                  }`}
                                >
                                  {isImport ? '+' : '-'}
                                  {formatQuantity(items[0].quantity)} {items[0].unit}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5 whitespace-nowrap">
                                  {formatQuantity(items[0].stockBefore)} →{' '}
                                  {formatQuantity(items[0].stockAfter)} {items[0].unit}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs align-top">
                            {isImport ? (
                              tx.source === 'pos_auto' ? (
                                <div>
                                  <div className="font-medium text-slate-800">
                                    {tx.reason || 'Hoàn kho khi xóa hóa đơn'}
                                  </div>
                                  {tx.note && (
                                    <div className="text-slate-500 truncate max-w-[190px] mt-0.5">
                                      {tx.note}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div>
                                  <div className="font-medium text-slate-800">
                                    {tx.supplierName || 'Nhập lẻ trực tiếp'}
                                  </div>
                                  <div className="font-mono text-slate-600 tabular-nums mt-0.5 whitespace-nowrap">
                                    {isMulti ? (
                                      <span className="font-semibold text-slate-800">
                                        Tổng: {formatVND(tx.totalAmount || 0)}
                                      </span>
                                    ) : (
                                      <>
                                        {formatVND(tx.totalAmount || 0)} (
                                        {formatVND(items[0].unitPrice || 0)}/{items[0].unit})
                                      </>
                                    )}
                                  </div>
                                </div>
                              )
                            ) : (
                              <div>
                                <div className="font-medium text-slate-800">
                                  {tx.reason || 'Xuất bếp / Pha chế'}
                                </div>
                                {tx.note && (
                                  <div className="text-slate-500 truncate max-w-[190px] mt-0.5">
                                    {tx.note}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap align-top">
                            {formatDateTimeVN(tx.occurredAt)}
                          </td>
                          <td className="px-4 py-3.5 align-top">
                            {tx.createdByName ? (
                              <div>
                                <div className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                                  {tx.createdByName}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-[170px]">
                                  {tx.createdByRole === 'admin'
                                    ? 'Quản lý'
                                    : tx.createdByRole === 'staff'
                                      ? 'Nhân viên'
                                      : ''}
                                  {tx.createdByRole && tx.createdByEmail ? ' · ' : ''}
                                  {tx.createdByEmail || ''}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 italic whitespace-nowrap">
                                Hệ thống / Không rõ
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap align-top">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewingSlip(tx);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Xem
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: SUPPLIERS DIRECTORY                                        */}
      {/* ================================================================= */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder="Tìm tên nguồn cung cấp, số điện thoại..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
            <button
              type="button"
              onClick={openAddSupplier}
              className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              Thêm nguồn cung cấp
            </button>
          </div>

          {filteredSuppliers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <Truck className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-700">
                {suppliers.length === 0
                  ? 'Chưa có nguồn cung cấp / nhà cung cấp nào được lưu.'
                  : 'Không tìm thấy nguồn cung cấp nào khớp với từ khóa.'}
              </p>
              {suppliers.length === 0 && (
                <button
                  type="button"
                  onClick={openAddSupplier}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm nguồn cung cấp đầu tiên
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSuppliers.map((sup) => {
                const commonNames = sup.commonIngredientIds
                  .map((id) => ingredientMap.get(id)?.name)
                  .filter((n): n is string => Boolean(n));

                return (
                  <div
                    key={sup.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">{sup.name}</h3>
                        {sup.phone ? (
                          <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-mono text-slate-600 tabular-nums">
                            <Phone className="w-3.5 h-3.5 text-slate-400" />
                            {sup.phone}
                          </div>
                        ) : (
                          <div className="mt-1 text-xs text-slate-400">Chưa có số điện thoại</div>
                        )}
                      </div>

                      {sup.note && (
                        <p className="text-xs text-slate-600 leading-relaxed">{sup.note}</p>
                      )}

                      <div className="pt-2 border-t border-slate-100">
                        <div className="text-[11px] font-semibold text-slate-500 mb-1">
                          Nguyên liệu thường nhập
                        </div>
                        {commonNames.length > 0 ? (
                          <div className="text-xs text-slate-800 leading-relaxed">
                            {commonNames.join(' · ')}
                          </div>
                        ) : (
                          <div className="text-xs text-slate-400 italic">Chưa gắn nguyên liệu</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          setImportModalState({
                            open: true,
                            supplierId: sup.id,
                            ingredientId: sup.commonIngredientIds[0],
                          })
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        Nhập hàng
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditSupplier(sup)}
                          title="Chỉnh sửa nhà cung cấp"
                          aria-label={`Sửa ${sup.name}`}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'supplier',
                              id: sup.id,
                              label: sup.name,
                            })
                          }
                          title="Xóa nhà cung cấp"
                          aria-label={`Xóa ${sup.name}`}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS: INGREDIENT CRUD, SUPPLIER CRUD, SLIPS & DELETE            */}
      {/* ================================================================= */}
      <Modal
        open={ingModalOpen}
        onClose={() => setIngModalOpen(false)}
        title={editingIng ? `Cập nhật nguyên liệu ${editingIng.code}` : 'Thêm nguyên liệu mới'}
        subtitle="Thiết lập thông tin đơn vị tính, định mức cảnh báo và nhà cung cấp mặc định"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveIngredient} className="space-y-4">
          {ingError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {ingError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Mã nguyên liệu *
              </label>
              <input
                type="text"
                value={ingCode}
                onChange={(e) => setIngCode(e.target.value)}
                placeholder="NL001"
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tên nguyên liệu *
              </label>
              <input
                type="text"
                value={ingName}
                onChange={(e) => setIngName(e.target.value)}
                placeholder="VD: Thịt bò Úc thăn nội"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Danh mục</label>
              <select
                value={ingCategory}
                onChange={(e) => handleCategoryChange(e.target.value as IngredientCategory)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                {INGREDIENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Đơn vị cơ bản *
              </label>
              <input
                type="text"
                value={ingUnit}
                onChange={(e) => {
                  setIngUnit(e.target.value);
                  setIngUnitTouched(true);
                }}
                placeholder="lon, chai, kg, gói..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {(['lon', 'chai', 'thùng', 'kg', 'lít', 'gói', 'hộp'] as const).map((unitOpt) => {
                  const active = ingUnit.trim().toLowerCase() === unitOpt.toLowerCase();
                  return (
                    <button
                      key={unitOpt}
                      type="button"
                      onClick={() => {
                        setIngUnit(unitOpt);
                        setIngUnitTouched(true);
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {unitOpt}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {(() => {
            const trimmedBase = ingUnit.trim();
            const trimmedPurchase = ingPurchaseUnit.trim();
            const rateNum = Number(ingConversionRate);
            const isDuplicate = Boolean(
              trimmedBase &&
                trimmedPurchase &&
                trimmedBase.toLowerCase() === trimmedPurchase.toLowerCase()
            );
            const isValidDualPreview = Boolean(
              !isDuplicate && trimmedPurchase && Number.isFinite(rateNum) && rateNum > 1
            );

            return (
              <div
                className={`border rounded-lg p-3.5 space-y-3 ${
                  isDuplicate
                    ? 'bg-red-50/60 border-red-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Đơn vị nhập quy đổi (tùy chọn)
                  </span>
                  {isValidDualPreview && (
                    <span className="text-[11px] font-mono font-medium text-teal-800 tabular-nums">
                      1 {trimmedPurchase} = {formatQuantity(rateNum)} {trimmedBase || 'đv'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Đơn vị lớn (khi nhập thùng/lốc)
                    </label>
                    <input
                      type="text"
                      value={ingPurchaseUnit}
                      onChange={(e) => setIngPurchaseUnit(e.target.value)}
                      placeholder="VD: thùng, lốc, hộp..."
                      className={`w-full px-3 py-2 text-sm border rounded-lg bg-white focus:outline-none ${
                        isDuplicate
                          ? 'border-red-400 focus:border-red-600'
                          : 'border-slate-200 focus:border-teal-700'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Hệ số quy đổi (SL {trimmedBase || 'cơ bản'} / 1{' '}
                      {trimmedPurchase || 'đv lớn'})
                    </label>
                    <input
                      type="number"
                      min="1.0001"
                      step="any"
                      value={ingConversionRate}
                      onChange={(e) => setIngConversionRate(e.target.value)}
                      placeholder="VD: 24, 20, 6..."
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                    />
                  </div>
                </div>

                {isDuplicate && (
                  <div className="flex items-center gap-1.5 text-xs font-medium text-red-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Đơn vị nhập quy đổi không được trùng với đơn vị cơ bản (&ldquo;{trimmedBase}
                      &rdquo;).
                    </span>
                  </div>
                )}

                {isValidDualPreview && Number(ingPrice) > 0 && (
                  <div className="text-[11px] font-mono text-slate-600 tabular-nums">
                    Giá tham khảo theo {trimmedPurchase}: ≈{' '}
                    <span className="font-semibold text-slate-800">
                      {formatVND(Math.round(Number(ingPrice) * rateNum))}
                    </span>
                    /{trimmedPurchase}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {editingIng ? 'Tồn kho hiện tại' : 'Tồn kho ban đầu'} ({ingUnit.trim() || 'đv'})
              </label>
              <input
                type="number"
                min={editingIng ? undefined : '0'}
                step="any"
                value={ingInitialStock}
                onChange={(e) => setIngInitialStock(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
              {editingIng && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Chỉ sửa khi kiểm kê hoặc đổi đơn vị
                </p>
              )}
              {(() => {
                const previewUnit = ingUnit.trim();
                const previewPurchase = ingPurchaseUnit.trim();
                const previewRate = Number(ingConversionRate);
                const previewStock = Number(ingInitialStock);
                if (
                  !previewUnit ||
                  !previewPurchase ||
                  previewUnit.toLowerCase() === previewPurchase.toLowerCase() ||
                  !Number.isFinite(previewRate) ||
                  previewRate <= 1 ||
                  !Number.isFinite(previewStock) ||
                  previewStock === 0
                ) {
                  return null;
                }
                const liveDual = formatDualStock({
                  ...(editingIng || {
                    id: '',
                    code: '',
                    name: '',
                    category: ingCategory,
                    minStock: 0,
                    lastImportPrice: 0,
                  }),
                  unit: previewUnit,
                  purchaseUnit: previewPurchase,
                  conversionRate: previewRate,
                  currentStock: previewStock,
                });
                return liveDual ? (
                  <p className="mt-1 text-[11px] font-mono text-teal-800 tabular-nums">{liveDual}</p>
                ) : null;
              })()}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Định mức cảnh báo ({ingUnit.trim() || 'đv'})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={ingMinStock}
                onChange={(e) => setIngMinStock(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Giá nhập/{ingUnit.trim() || 'đv'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={ingPrice}
                onChange={(e) => setIngPrice(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Nguồn cung cấp mặc định
            </label>
            <select
              value={ingSupplierId}
              onChange={(e) => setIngSupplierId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
            >
              <option value="">-- Chưa chọn --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIngModalOpen(false)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={savingIng}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {savingIng ? 'Đang lưu...' : editingIng ? 'Lưu thay đổi' : 'Thêm nguyên liệu'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title={editingSup ? `Cập nhật nguồn: ${editingSup.name}` : 'Thêm nguồn cung cấp mới'}
        subtitle="Lưu thông tin liên hệ và các nguyên liệu thường nhập để chọn nhanh khi lập phiếu"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          {supError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {supError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tên nguồn / Nhà cung cấp *
              </label>
              <input
                type="text"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="VD: Thực phẩm sạch An Phú"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Số điện thoại liên hệ
              </label>
              <input
                type="text"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                placeholder="VD: 0908 112 345"
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Ghi chú</label>
            <input
              type="text"
              value={supNote}
              onChange={(e) => setSupNote(e.target.value)}
              placeholder="VD: Giao hàng sáng 6h30, công nợ cuối tuần..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          {ingredients.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nguyên liệu thường nhập từ nguồn này
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                {ingredients.map((ing) => {
                  const checked = supIngredientIds.includes(ing.id);
                  return (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={() =>
                        setSupIngredientIds((prev) =>
                          prev.includes(ing.id)
                            ? prev.filter((id) => id !== ing.id)
                            : [...prev, ing.id]
                        )
                      }
                      className={`text-left px-3 py-2 rounded-lg border flex items-center gap-2 text-xs transition-colors ${
                        checked
                          ? 'bg-teal-50/60 border-teal-300 text-slate-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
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
                      <span className="truncate font-medium">
                        {ing.code} · {ing.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSupModalOpen(false)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={savingSup}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {savingSup ? 'Đang lưu...' : editingSup ? 'Lưu thay đổi' : 'Thêm nguồn cung cấp'}
            </button>
          </div>
        </form>
      </Modal>

      <ImportSlipModal
        open={importModalState.open}
        onClose={() => setImportModalState({ open: false })}
        ingredients={ingredients}
        suppliers={suppliers}
        currentUserProfile={currentUserProfile}
        initialIngredientId={importModalState.ingredientId}
        initialSupplierId={importModalState.supplierId}
        onQuickCreateIngredient={onAddIngredient}
        onSubmitImport={onCreateImport}
        onShowToast={onShowToast}
      />

      <ExportSlipModal
        open={exportModalState.open}
        onClose={() => setExportModalState({ open: false })}
        ingredients={ingredients}
        currentUserProfile={currentUserProfile}
        initialIngredientId={exportModalState.ingredientId}
        onSubmitExport={onCreateExport}
        onShowToast={onShowToast}
      />

      <InventorySlipDetailModal
        transaction={viewingSlip}
        onClose={() => setViewingSlip(null)}
      />

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
        title={
          confirmDelete?.kind === 'ingredient'
            ? 'Xác nhận xóa nguyên liệu'
            : 'Xác nhận xóa nguồn cung cấp'
        }
        message={`Bạn có chắc chắn muốn xóa "${confirmDelete?.label || ''}"? Thao tác này không thể hoàn tác.`}
        confirmLabel="Xóa ngay"
        variant="danger"
      />
    </div>
  );
};
