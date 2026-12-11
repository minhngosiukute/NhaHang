import React, { useMemo, useState } from 'react';
import { BedDouble, Edit3, Package, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react';
import {
  Ingredient,
  MenuCategory,
  MenuItem,
  MenuRecipeItem,
  MenuStatus,
  Room,
  RoomType,
} from '../../types';
import { formatVND, generateId } from '../../utils/format';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';
import { IngredientCombobox } from './IngredientCombobox';

interface CatalogViewProps {
  rooms: Room[];
  menu: MenuItem[];
  ingredients: Ingredient[];
  onAddRoom: (payload: Omit<Room, 'id' | 'status'>) => void;
  onUpdateRoom: (
    roomId: string,
    payload: Pick<Room, 'number' | 'floor' | 'type' | 'pricePerNight'>
  ) => void;
  onDeleteRoom: (roomId: string) => void;
  onAddMenuItem: (payload: Omit<MenuItem, 'id'>) => void;
  onUpdateMenuItem: (itemId: string, payload: Omit<MenuItem, 'id'>) => void;
  onToggleMenuStatus: (itemId: string) => void;
  onDeleteMenuItem: (itemId: string) => void;
  onShowToast: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

interface RecipeRowDraft {
  key: string;
  ingredientId: string;
  quantity: string;
}

const ROOM_TYPES: RoomType[] = ['Standard', 'Deluxe', 'VIP'];
const MENU_CATEGORIES: MenuCategory[] = ['Món chính', 'Khai vị', 'Tráng miệng', 'Đồ uống'];
const MENU_CATEGORY_ORDER: Record<MenuCategory, number> = {
  'Món chính': 0,
  'Khai vị': 1,
  'Tráng miệng': 2,
  'Đồ uống': 3,
};

const ROOM_STATUS_LABELS: Record<Room['status'], string> = {
  available: 'Trống',
  occupied: 'Đang ở',
  reserved: 'Đã đặt trước',
  cleaning: 'Đang dọn dẹp',
};

export const CatalogView: React.FC<CatalogViewProps> = ({
  rooms,
  menu,
  ingredients,
  onAddRoom,
  onUpdateRoom,
  onDeleteRoom,
  onAddMenuItem,
  onUpdateMenuItem,
  onToggleMenuStatus,
  onDeleteMenuItem,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<'rooms' | 'menu'>('rooms');

  // Room modal state
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [roomNumber, setRoomNumber] = useState('');
  const [roomFloor, setRoomFloor] = useState(1);
  const [roomType, setRoomType] = useState<RoomType>('Standard');
  const [roomPrice, setRoomPrice] = useState(650000);
  const [roomError, setRoomError] = useState('');

  // Menu search/filter & modal state
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCategoryFilter, setMenuCategoryFilter] = useState<'Tất cả' | MenuCategory>('Tất cả');
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingMenuItem, setEditingMenuItem] = useState<MenuItem | null>(null);
  const [dishName, setDishName] = useState('');
  const [dishCategory, setDishCategory] = useState<MenuCategory>('Món chính');
  const [dishPrice, setDishPrice] = useState(100000);
  const [dishStatus, setDishStatus] = useState<MenuStatus>('available');
  const [dishRecipeRows, setDishRecipeRows] = useState<RecipeRowDraft[]>([]);
  const [dishError, setDishError] = useState('');

  // Confirm delete state
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'room' | 'menu';
    id: string;
    label: string;
  } | null>(null);

  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    for (const ing of ingredients) {
      map.set(ing.id, ing);
    }
    return map;
  }, [ingredients]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menu
      .filter((m) => {
        if (menuCategoryFilter !== 'Tất cả' && m.category !== menuCategoryFilter) return false;
        if (q && !m.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const orderA = MENU_CATEGORY_ORDER[a.category] ?? 99;
        const orderB = MENU_CATEGORY_ORDER[b.category] ?? 99;
        if (orderA !== orderB) return orderA - orderB;
        if (a.category !== b.category) return a.category.localeCompare(b.category, 'vi');
        return a.name.localeCompare(b.name, 'vi');
      });
  }, [menu, menuSearch, menuCategoryFilter]);

  // --- Room handlers ---
  const openAddRoom = () => {
    setEditingRoom(null);
    setRoomNumber('');
    setRoomFloor(1);
    setRoomType('Standard');
    setRoomPrice(650000);
    setRoomError('');
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: Room) => {
    setEditingRoom(room);
    setRoomNumber(room.number);
    setRoomFloor(room.floor);
    setRoomType(room.type);
    setRoomPrice(room.pricePerNight);
    setRoomError('');
    setRoomModalOpen(true);
  };

  const handleSaveRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = roomNumber.trim();
    if (!trimmed) {
      setRoomError('Vui lòng nhập số phòng.');
      return;
    }
    const duplicate = rooms.some(
      (r) => r.number.toLowerCase() === trimmed.toLowerCase() && r.id !== editingRoom?.id
    );
    if (duplicate) {
      setRoomError(`Số phòng "${trimmed}" đã tồn tại.`);
      return;
    }
    if (roomPrice <= 0) {
      setRoomError('Giá phòng phải lớn hơn 0.');
      return;
    }

    if (editingRoom) {
      onUpdateRoom(editingRoom.id, {
        number: trimmed,
        floor: roomFloor,
        type: roomType,
        pricePerNight: roomPrice,
      });
      onShowToast('success', `Đã cập nhật Phòng ${trimmed}`);
    } else {
      onAddRoom({
        number: trimmed,
        floor: roomFloor,
        type: roomType,
        pricePerNight: roomPrice,
      });
      onShowToast('success', `Đã thêm Phòng ${trimmed}`, `Tầng ${roomFloor} · ${roomType}`);
    }
    setRoomModalOpen(false);
  };

  const requestDeleteRoom = (room: Room) => {
    if (room.status === 'occupied') {
      onShowToast(
        'warning',
        `Không thể xóa Phòng ${room.number}`,
        'Phòng đang có khách lưu trú. Vui lòng check-out trước khi xóa.'
      );
      return;
    }
    setConfirmDelete({
      kind: 'room',
      id: room.id,
      label: `Phòng ${room.number}`,
    });
  };

  // --- Menu handlers ---
  const openAddMenu = () => {
    setEditingMenuItem(null);
    setDishName('');
    setDishCategory('Món chính');
    setDishPrice(100000);
    setDishStatus('available');
    setDishRecipeRows([]);
    setDishError('');
    setMenuModalOpen(true);
  };

  const openEditMenu = (item: MenuItem) => {
    setEditingMenuItem(item);
    setDishName(item.name);
    setDishCategory(item.category);
    setDishPrice(item.price);
    setDishStatus(item.status);
    setDishRecipeRows(
      (item.recipe || []).map((r) => ({
        key: generateId('rec'),
        ingredientId: r.ingredientId,
        quantity: String(r.quantity),
      }))
    );
    setDishError('');
    setMenuModalOpen(true);
  };

  const handleAddRecipeRow = () => {
    const usedIds = new Set(dishRecipeRows.map((r) => r.ingredientId));
    const nextAvailable = ingredients.find((ing) => !usedIds.has(ing.id));
    if (!nextAvailable) return;
    setDishRecipeRows((prev) => [
      ...prev,
      {
        key: generateId('rec'),
        ingredientId: nextAvailable.id,
        quantity: '1',
      },
    ]);
  };

  const handleUpdateRecipeRow = (
    key: string,
    patch: Partial<Pick<RecipeRowDraft, 'ingredientId' | 'quantity'>>
  ) => {
    setDishRecipeRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  };

  const handleRemoveRecipeRow = (key: string) => {
    setDishRecipeRows((prev) => prev.filter((row) => row.key !== key));
  };

  const draftEstimatedCost = useMemo(() => {
    return dishRecipeRows.reduce((sum, row) => {
      const ing = ingredientMap.get(row.ingredientId);
      const qty = Number(row.quantity);
      if (!ing || !Number.isFinite(qty) || qty <= 0) return sum;
      return sum + qty * ing.lastImportPrice;
    }, 0);
  }, [dishRecipeRows, ingredientMap]);

  const draftEstimatedProfit = dishPrice - draftEstimatedCost;

  const handleSaveMenu = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = dishName.trim();
    if (!trimmed) {
      setDishError('Vui lòng nhập tên món ăn hoặc đồ uống.');
      return;
    }
    if (dishPrice <= 0) {
      setDishError('Đơn giá phải lớn hơn 0.');
      return;
    }

    const recipeMap = new Map<string, number>();
    for (const row of dishRecipeRows) {
      if (!row.ingredientId) {
        setDishError('Vui lòng chọn nguyên liệu cho tất cả dòng định lượng.');
        return;
      }
      const qty = Number(row.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        const ingName = ingredientMap.get(row.ingredientId)?.name || 'đã chọn';
        setDishError(`Số lượng tiêu hao cho "${ingName}" phải lớn hơn 0.`);
        return;
      }
      const rounded = Math.round(qty * 10000) / 10000;
      recipeMap.set(
        row.ingredientId,
        Math.round(((recipeMap.get(row.ingredientId) || 0) + rounded) * 10000) / 10000
      );
    }

    const cleanRecipe: MenuRecipeItem[] = Array.from(recipeMap.entries()).map(
      ([ingredientId, quantity]) => ({
        ingredientId,
        quantity,
      })
    );

    if (editingMenuItem) {
      onUpdateMenuItem(editingMenuItem.id, {
        name: trimmed,
        category: dishCategory,
        price: dishPrice,
        status: dishStatus,
        ...(cleanRecipe.length > 0 ? { recipe: cleanRecipe } : {}),
      });
      onShowToast('success', `Đã cập nhật món "${trimmed}"`);
    } else {
      onAddMenuItem({
        name: trimmed,
        category: dishCategory,
        price: dishPrice,
        status: dishStatus,
        ...(cleanRecipe.length > 0 ? { recipe: cleanRecipe } : {}),
      });
      onShowToast('success', `Đã thêm món "${trimmed}"`, formatVND(dishPrice));
    }
    setMenuModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'room') {
      onDeleteRoom(confirmDelete.id);
      onShowToast('info', `Đã xóa ${confirmDelete.label}`);
    } else {
      onDeleteMenuItem(confirmDelete.id);
      onShowToast('info', `Đã xóa món "${confirmDelete.label}"`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
        <div className="w-full sm:w-auto overflow-x-auto no-scrollbar">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg min-w-full sm:min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('rooms')}
              className={`min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'rooms'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BedDouble className="w-4 h-4 shrink-0" />
              Danh sách Phòng ({rooms.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`min-h-[40px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'menu'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4 shrink-0" />
              Danh sách Thực đơn ({menu.length})
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={activeTab === 'rooms' ? openAddRoom : openAddMenu}
          className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          {activeTab === 'rooms' ? 'Thêm phòng mới' : 'Thêm món mới'}
        </button>
      </div>

      {/* TAB 1: ROOMS LIST */}
      {activeTab === 'rooms' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Mobile Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {rooms.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-400">
                Chưa có phòng nào trong danh mục.
              </div>
            ) : (
              rooms.map((room) => (
                <div key={room.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        Phòng {room.number}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Tầng {room.floor} · {room.type}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md whitespace-nowrap shrink-0">
                      {ROOM_STATUS_LABELS[room.status]}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="font-mono text-sm font-bold text-teal-700 tabular-nums whitespace-nowrap">
                      {formatVND(room.pricePerNight)}
                      <span className="text-xs font-sans font-normal text-slate-500"> / đêm</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditRoom(room)}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDeleteRoom(room)}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-600 bg-white border border-slate-200 rounded-lg hover:bg-red-50 hover:border-red-200 transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-semibold px-5 py-3.5 whitespace-nowrap">Số phòng</th>
                  <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Tầng</th>
                  <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Loại phòng</th>
                  <th className="text-right font-semibold px-4 py-3.5 whitespace-nowrap">Giá theo đêm</th>
                  <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Trạng thái hiện tại</th>
                  <th className="text-right font-semibold px-5 py-3.5 whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rooms.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                      Chưa có phòng nào trong danh mục.
                    </td>
                  </tr>
                ) : (
                  rooms.map((room) => (
                    <tr key={room.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        Phòng {room.number}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                        Tầng {room.floor}
                      </td>
                      <td className="px-4 py-3.5 text-slate-800 font-medium whitespace-nowrap">
                        {room.type}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatVND(room.pricePerNight)}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                        {ROOM_STATUS_LABELS[room.status]}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 flex-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditRoom(room)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteRoom(room)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 transition-colors whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: MENU LIST */}
      {activeTab === 'menu' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {(['Tất cả', ...MENU_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMenuCategoryFilter(cat)}
                  className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    menuCategoryFilter === cat
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64 shrink-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Tìm tên món..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          {/* Mobile Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {filteredMenu.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-slate-400">
                Không tìm thấy món ăn nào phù hợp.
              </div>
            ) : (
              filteredMenu.map((item) => {
                const isAvailable = item.status === 'available';
                const recipeItems = item.recipe || [];
                const estimatedCost = recipeItems.reduce((sum, r) => {
                  const ing = ingredientMap.get(r.ingredientId);
                  return sum + r.quantity * (ing?.lastImportPrice || 0);
                }, 0);

                return (
                  <div key={item.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{item.category}</div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {recipeItems.length > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium whitespace-nowrap">
                              <Package className="w-3 h-3 shrink-0" />
                              {recipeItems.length} nguyên liệu · Vốn: {formatVND(estimatedCost)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-medium whitespace-nowrap">
                              Chưa định lượng
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleMenuStatus(item.id);
                          onShowToast(
                            'info',
                            `Đã đổi trạng thái "${item.name}"`,
                            isAvailable ? 'Chuyển sang Hết món' : 'Chuyển sang Còn món'
                          );
                        }}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                          isAvailable
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : 'text-red-700 bg-red-50 border-red-200'
                        }`}
                      >
                        {isAvailable ? 'Còn món' : 'Hết món'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="font-mono text-sm font-bold text-teal-700 tabular-nums whitespace-nowrap">
                        {formatVND(item.price)}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditMenu(item)}
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'menu',
                              id: item.id,
                              label: item.name,
                            })
                          }
                          className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-600 bg-white border border-slate-200 rounded-lg hover:bg-red-50 hover:border-red-200 transition-colors whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Xóa
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-semibold px-5 py-3.5 whitespace-nowrap">Tên món</th>
                  <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Danh mục</th>
                  <th className="text-right font-semibold px-4 py-3.5 whitespace-nowrap">Đơn giá</th>
                  <th className="text-left font-semibold px-4 py-3.5 whitespace-nowrap">Trạng thái</th>
                  <th className="text-right font-semibold px-5 py-3.5 whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMenu.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                      Không tìm thấy món ăn nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  filteredMenu.map((item) => {
                    const isAvailable = item.status === 'available';
                    const recipeItems = item.recipe || [];
                    const estimatedCost = recipeItems.reduce((sum, r) => {
                      const ing = ingredientMap.get(r.ingredientId);
                      return sum + r.quantity * (ing?.lastImportPrice || 0);
                    }, 0);

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {recipeItems.length > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-medium whitespace-nowrap">
                                <Package className="w-3 h-3 shrink-0" />
                                {recipeItems.length} nguyên liệu · Vốn: {formatVND(estimatedCost)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-medium whitespace-nowrap">
                                Chưa định lượng
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{item.category}</td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatVND(item.price)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              onToggleMenuStatus(item.id);
                              onShowToast(
                                'info',
                                `Đã đổi trạng thái "${item.name}"`,
                                isAvailable ? 'Chuyển sang Hết món' : 'Chuyển sang Còn món'
                              );
                            }}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              isAvailable
                                ? 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                                : 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
                            }`}
                          >
                            {isAvailable ? 'Còn món' : 'Hết món'}
                          </button>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 flex-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditMenu(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  kind: 'menu',
                                  id: item.id,
                                  label: item.name,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Xóa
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
      )}

      {/* Room Add / Edit Modal */}
      <Modal
        open={roomModalOpen}
        onClose={() => setRoomModalOpen(false)}
        title={editingRoom ? `Chỉnh sửa Phòng ${editingRoom.number}` : 'Thêm phòng mới'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          {roomError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {roomError}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Số phòng *
            </label>
            <input
              type="text"
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              placeholder="VD: 105, 305..."
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Tầng</label>
              <select
                value={roomFloor}
                onChange={(e) => setRoomFloor(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                {[1, 2, 3, 4, 5].map((f) => (
                  <option key={f} value={f}>
                    Tầng {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Loại phòng
              </label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomType)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                {ROOM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Giá theo đêm (VNĐ) *
            </label>
            <input
              type="number"
              min={50000}
              step={100}
              value={roomPrice}
              onChange={(e) => setRoomPrice(Number(e.target.value) || 0)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setRoomModalOpen(false)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              {editingRoom ? 'Lưu thay đổi' : 'Thêm phòng'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Menu Add / Edit Modal */}
      <Modal
        open={menuModalOpen}
        onClose={() => setMenuModalOpen(false)}
        title={editingMenuItem ? 'Chỉnh sửa món ăn' : 'Thêm món mới vào thực đơn'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveMenu} className="space-y-4">
          {dishError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {dishError}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Tên món ăn / đồ uống *
            </label>
            <input
              type="text"
              value={dishName}
              onChange={(e) => setDishName(e.target.value)}
              placeholder="VD: Bún bò Huế đặc biệt"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Danh mục
              </label>
              <select
                value={dishCategory}
                onChange={(e) => setDishCategory(e.target.value as MenuCategory)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                {MENU_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Trạng thái
              </label>
              <select
                value={dishStatus}
                onChange={(e) => setDishStatus(e.target.value as MenuStatus)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="available">Còn món</option>
                <option value="out_of_stock">Hết món</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Đơn giá bán (VNĐ) *
            </label>
            <input
              type="number"
              min={5000}
              step={100}
              value={dishPrice}
              onChange={(e) => setDishPrice(Number(e.target.value) || 0)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          {/* Recipe / BOM Section */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Định lượng nguyên liệu (Tùy chọn)
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tự động trừ tồn kho tương ứng cho 1 phần món khi thanh toán POS
                </p>
              </div>
              <button
                type="button"
                disabled={
                  ingredients.length === 0 ||
                  dishRecipeRows.length >= ingredients.length
                }
                onClick={handleAddRecipeRow}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Thêm nguyên liệu
              </button>
            </div>

            {ingredients.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-200 rounded-lg p-3 text-xs text-slate-500">
                Chưa có nguyên liệu nào trong kho. Vui lòng tạo danh mục nguyên liệu ở mục{' '}
                <span className="font-semibold text-slate-700">Kho &amp; Nguyên liệu</span> để gắn
                định lượng.
              </div>
            ) : dishRecipeRows.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-200 rounded-lg p-3 text-xs text-slate-500">
                Chưa gắn định lượng nguyên liệu cho món này. Bấm{' '}
                <span className="font-semibold text-slate-700">+ Thêm nguyên liệu</span> nếu muốn
                tự động trừ kho khi bán.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {dishRecipeRows.map((row) => {
                  const selectedIng = ingredientMap.get(row.ingredientId);
                  const otherUsedIds = new Set(
                    dishRecipeRows
                      .filter((r) => r.key !== row.key)
                      .map((r) => r.ingredientId)
                  );
                  const rowQty = Number(row.quantity) || 0;
                  const rowCost =
                    selectedIng && rowQty > 0 ? rowQty * selectedIng.lastImportPrice : 0;

                  return (
                    <div
                      key={row.key}
                      className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <IngredientCombobox
                          ingredients={ingredients}
                          value={row.ingredientId}
                          usedIngredientIds={otherUsedIds}
                          onChange={(nextId) =>
                            handleUpdateRecipeRow(row.key, { ingredientId: nextId })
                          }
                          ariaLabel="Chọn nguyên liệu"
                        />

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
                            <input
                              type="number"
                              step="any"
                              min="0.0001"
                              value={row.quantity}
                              onChange={(e) =>
                                handleUpdateRecipeRow(row.key, { quantity: e.target.value })
                              }
                              aria-label="Số lượng tiêu hao cho 1 phần món"
                              placeholder="0.25"
                              className="w-24 min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none"
                            />
                            <span className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border-l border-slate-200 whitespace-nowrap">
                              {selectedIng?.unit || 'đv'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveRecipeRow(row.key)}
                            aria-label="Xóa dòng nguyên liệu"
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center text-red-600 bg-white border border-slate-200 rounded-md hover:bg-red-50 hover:border-red-200 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {selectedIng && (
                        <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5">
                          <span className="whitespace-nowrap">
                            Đơn giá nhập gần nhất:{' '}
                            <span className="font-mono tabular-nums">
                              {formatVND(selectedIng.lastImportPrice)}/{selectedIng.unit}
                            </span>
                          </span>
                          <span className="font-mono font-medium text-slate-700 tabular-nums whitespace-nowrap">
                            Thành vốn: {formatVND(rowCost)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Estimated Cost & Expected Profit Strip */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <div className="text-slate-500">Giá vốn ước tính (1 phần)</div>
                <div className="font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap mt-0.5">
                  {formatVND(draftEstimatedCost)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Lợi nhuận dự kiến</div>
                <div
                  className={`font-mono font-bold tabular-nums whitespace-nowrap mt-0.5 ${
                    draftEstimatedProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatVND(draftEstimatedProfit)}
                  {dishPrice > 0 && (
                    <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                      ({Math.round((draftEstimatedProfit / dishPrice) * 100)}%)
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setMenuModalOpen(false)}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              {editingMenuItem ? 'Lưu thay đổi' : 'Thêm món'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa dữ liệu"
        message={
          confirmDelete?.kind === 'room'
            ? `Bạn có chắc chắn muốn xóa ${confirmDelete.label} khỏi danh mục phòng? Hành động này không thể hoàn tác.`
            : `Bạn có chắc chắn muốn xóa món "${confirmDelete?.label || ''}" khỏi thực đơn?`
        }
        confirmLabel="Xóa ngay"
        variant="danger"
      />
    </div>
  );
};
