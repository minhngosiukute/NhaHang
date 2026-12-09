import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { Ingredient } from '../../types';
import { formatQuantity, formatVND } from '../../utils/format';

interface IngredientComboboxProps {
  ingredients: Ingredient[];
  value: string;
  usedIngredientIds: Set<string>;
  onChange: (ingredientId: string) => void;
  ariaLabel?: string;
  showStock?: boolean;
}

function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export const IngredientCombobox: React.FC<IngredientComboboxProps> = ({
  ingredients,
  value,
  usedIngredientIds,
  onChange,
  ariaLabel = 'Chọn nguyên liệu',
  showStock = false,
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedIngredient = useMemo(
    () => ingredients.find((ing) => ing.id === value) || null,
    [ingredients, value]
  );

  const filteredIngredients = useMemo(() => {
    const normalizedQuery = normalizeVietnamese(searchQuery);
    if (!normalizedQuery) return ingredients;
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    return ingredients.filter((ing) => {
      const searchable = normalizeVietnamese(`${ing.code} ${ing.name} ${ing.category}`);
      return tokens.every((token) => searchable.includes(token));
    });
  }, [ingredients, searchQuery]);

  const updatePopoverPosition = () => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const margin = 12;

    const desiredWidth = Math.max(rect.width, Math.min(360, viewportWidth - margin * 2));
    const width = Math.min(desiredWidth, viewportWidth - margin * 2);
    const left = Math.max(margin, Math.min(rect.left, viewportWidth - width - margin));

    const spaceBelow = viewportHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const estimatedHeight = 300;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;

    if (openUpward) {
      const maxHeight = Math.max(180, Math.min(estimatedHeight, spaceAbove));
      setPopoverStyle({
        position: 'fixed',
        left,
        width,
        bottom: viewportHeight - rect.top + 4,
        maxHeight,
        zIndex: 70,
      });
    } else {
      const maxHeight = Math.max(180, Math.min(estimatedHeight, spaceBelow));
      setPopoverStyle({
        position: 'fixed',
        left,
        width,
        top: rect.bottom + 4,
        maxHeight,
        zIndex: 70,
      });
    }
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const rafId = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleReposition = () => {
      updatePopoverPosition();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const handleToggle = () => {
    if (open) {
      setOpen(false);
    } else {
      setSearchQuery('');
      setOpen(true);
    }
  };

  const handleSelect = (ing: Ingredient) => {
    const isUsedElsewhere = ing.id !== value && usedIngredientIds.has(ing.id);
    if (isUsedElsewhere) return;
    onChange(ing.id);
    setOpen(false);
    setSearchQuery('');
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const firstAvailable = filteredIngredients.find(
        (ing) => ing.id === value || !usedIngredientIds.has(ing.id)
      );
      if (firstAvailable) {
        handleSelect(firstAvailable);
      }
    }
  };

  return (
    <div className="relative flex-1 min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`w-full min-h-[38px] px-2.5 py-1.5 text-xs border rounded-md bg-white flex items-center justify-between gap-2 text-left transition-colors focus:outline-none ${
          open ? 'border-teal-700 ring-1 ring-teal-700/20' : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <span className="min-w-0 truncate text-slate-800">
          {selectedIngredient ? (
            <>
              <span className="font-mono font-semibold text-teal-800">
                [{selectedIngredient.code}]
              </span>{' '}
              <span>{selectedIngredient.name}</span>{' '}
              <span className="text-slate-500">
                {showStock
                  ? `(Tồn: ${formatQuantity(selectedIngredient.currentStock)} ${selectedIngredient.unit})`
                  : `(${selectedIngredient.unit})`}
              </span>
            </>
          ) : value ? (
            <span className="text-amber-700">Nguyên liệu không còn trong kho ({value})</span>
          ) : (
            <span className="text-slate-400">Chọn nguyên liệu...</span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180 text-teal-700' : ''
          }`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle}
            role="listbox"
            className="flex flex-col bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden"
          >
            {/* Top Search Input */}
            <div className="p-2 border-b border-slate-100 bg-slate-50/70 shrink-0">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Tìm mã NL, tên hoặc danh mục..."
                  className="w-full min-h-[34px] pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-teal-700"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-1.5 w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Filtered Options List */}
            <div className="flex-1 min-h-0 max-h-60 overflow-y-auto divide-y divide-slate-100">
              {filteredIngredients.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-slate-400">
                  Không tìm thấy nguyên liệu phù hợp
                </div>
              ) : (
                filteredIngredients.map((ing) => {
                  const isSelected = ing.id === value;
                  const isUsedElsewhere = !isSelected && usedIngredientIds.has(ing.id);

                  return (
                    <button
                      key={ing.id}
                      type="button"
                      disabled={isUsedElsewhere}
                      onClick={() => handleSelect(ing)}
                      role="option"
                      aria-selected={isSelected}
                      className={`w-full px-3 py-2 text-left flex items-start justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-teal-50/80 text-teal-950'
                          : isUsedElsewhere
                            ? 'bg-slate-50/60 opacity-55 cursor-not-allowed'
                            : 'hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-900 leading-snug">
                          <span className="font-mono font-semibold text-teal-800 mr-1">
                            [{ing.code}]
                          </span>
                          <span>{ing.name}</span>
                          {isUsedElsewhere && (
                            <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-semibold whitespace-nowrap">
                              Đã chọn
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          {showStock && (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded font-mono font-medium whitespace-nowrap ${
                                ing.currentStock <= 0
                                  ? 'bg-red-50 text-red-700'
                                  : ing.currentStock <= ing.minStock
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              Tồn: {formatQuantity(ing.currentStock)} {ing.unit}
                            </span>
                          )}
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium whitespace-nowrap">
                            ĐVT: {ing.unit}
                          </span>
                          <span className="font-mono tabular-nums whitespace-nowrap">
                            Giá nhập: {formatVND(ing.lastImportPrice)}/{ing.unit}
                          </span>
                        </div>
                      </div>

                      {isSelected && (
                        <Check className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
