import React, { useMemo, useState } from 'react';
import { BedDouble, Edit3, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react';
import {
  MenuCategory,
  MenuItem,
  MenuStatus,
  Room,
  RoomType,
} from '../../types';
import { formatVND } from '../../utils/format';
import { ConfirmModal } from '../ui/ConfirmModal';
import { Modal } from '../ui/Modal';

interface CatalogViewProps {
  rooms: Room[];
  menu: MenuItem[];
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

const ROOM_TYPES: RoomType[] = ['Standard', 'Deluxe', 'VIP'];
const MENU_CATEGORIES: MenuCategory[] = ['Khai vị', 'Món chính', 'Đồ uống', 'Tráng miệng'];

const ROOM_STATUS_LABELS: Record<Room['status'], string> = {
  available: 'Trống',
  occupied: 'Đang ở',
  reserved: 'Đã đặt trước',
  cleaning: 'Đang dọn dẹp',
};

export const CatalogView: React.FC<CatalogViewProps> = ({
  rooms,
  menu,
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
  const [dishError, setDishError] = useState('');

  // Confirm delete state
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'room' | 'menu';
    id: string;
    label: string;
  } | null>(null);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menu.filter((m) => {
      if (menuCategoryFilter !== 'Tất cả' && m.category !== menuCategoryFilter) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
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
    setDishError('');
    setMenuModalOpen(true);
  };

  const openEditMenu = (item: MenuItem) => {
    setEditingMenuItem(item);
    setDishName(item.name);
    setDishCategory(item.category);
    setDishPrice(item.price);
    setDishStatus(item.status);
    setDishError('');
    setMenuModalOpen(true);
  };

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

    if (editingMenuItem) {
      onUpdateMenuItem(editingMenuItem.id, {
        name: trimmed,
        category: dishCategory,
        price: dishPrice,
        status: dishStatus,
      });
      onShowToast('success', `Đã cập nhật món "${trimmed}"`);
    } else {
      onAddMenuItem({
        name: trimmed,
        category: dishCategory,
        price: dishPrice,
        status: dishStatus,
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
                return (
                  <div key={item.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{item.category}</div>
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
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 font-medium text-slate-900">{item.name}</td>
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
              step={50000}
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
        maxWidthClass="max-w-md"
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
              Đơn giá (VNĐ) *
            </label>
            <input
              type="number"
              min={5000}
              step={5000}
              value={dishPrice}
              onChange={(e) => setDishPrice(Number(e.target.value) || 0)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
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
