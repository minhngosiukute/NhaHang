import { HospitalityState, MenuItem, Room, DiningTable, Invoice, ActivityLog } from '../types';

function daysAgoIso(daysAgo: number, hour: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export function createSeedData(): HospitalityState {
  const menu: MenuItem[] = [
    // Khai vị
    { id: 'm_1', name: 'Gỏi ngó sen tôm thịt', category: 'Khai vị', price: 115000, status: 'available' },
    { id: 'm_2', name: 'Chả giò hải sản chiên giòn', category: 'Khai vị', price: 95000, status: 'available' },
    { id: 'm_3', name: 'Súp cua măng tây', category: 'Khai vị', price: 75000, status: 'available' },
    { id: 'm_4', name: 'Salad cá hồi áp chảo', category: 'Khai vị', price: 145000, status: 'available' },

    // Món chính
    { id: 'm_5', name: 'Cơm chiên hải sản Hoàng Kim', category: 'Món chính', price: 135000, status: 'available' },
    { id: 'm_6', name: 'Cá chẽm hấp xì dầu Hồng Kông', category: 'Món chính', price: 280000, status: 'available' },
    { id: 'm_7', name: 'Bò lúc lắc khoai tây chiên', category: 'Món chính', price: 225000, status: 'available' },
    { id: 'm_8', name: 'Lẩu hải sản chua cay (Nồi)', category: 'Món chính', price: 390000, status: 'available' },
    { id: 'm_9', name: 'Sườn non nướng mật ong', category: 'Món chính', price: 210000, status: 'available' },
    { id: 'm_10', name: 'Mì xào giòn thập cẩm', category: 'Món chính', price: 120000, status: 'out_of_stock' },

    // Đồ uống
    { id: 'm_11', name: 'Nước ép dưa hấu tươi', category: 'Đồ uống', price: 45000, status: 'available' },
    { id: 'm_12', name: 'Trà đào cam sả', category: 'Đồ uống', price: 55000, status: 'available' },
    { id: 'm_13', name: 'Cà phê sữa đá Sài Gòn', category: 'Đồ uống', price: 42000, status: 'available' },
    { id: 'm_14', name: 'Bia Tiger Crystal (Lon)', category: 'Đồ uống', price: 38000, status: 'available' },
    { id: 'm_15', name: 'Nước suối khoáng Lavie', category: 'Đồ uống', price: 20000, status: 'available' },

    // Tráng miệng
    { id: 'm_16', name: 'Chè khúc bạch nhãn nhục', category: 'Tráng miệng', price: 50000, status: 'available' },
    { id: 'm_17', name: 'Bánh flan caramel truyền thống', category: 'Tráng miệng', price: 40000, status: 'available' },
    { id: 'm_18', name: 'Đĩa trái cây nhiệt đới theo mùa', category: 'Tráng miệng', price: 85000, status: 'out_of_stock' },
  ];

  const rooms: Room[] = [
    // Tầng 1
    {
      id: 'r_101',
      number: '101',
      floor: 1,
      type: 'Standard',
      pricePerNight: 650000,
      status: 'occupied',
      stay: {
        guestName: 'Nguyễn Văn Minh',
        phone: '0903 412 889',
        cccd: '079092004512',
        guestCount: 2,
        nights: 2,
        checkInAt: daysAgoIso(1, 14, 15),
        charges: [],
      },
    },
    {
      id: 'r_102',
      number: '102',
      floor: 1,
      type: 'Standard',
      pricePerNight: 650000,
      status: 'available',
    },
    {
      id: 'r_103',
      number: '103',
      floor: 1,
      type: 'Deluxe',
      pricePerNight: 950000,
      status: 'reserved',
      reservation: {
        guestName: 'Trần Thị Lan Anh',
        phone: '0918 776 320',
        cccd: '079195008231',
        guestCount: 2,
        nights: 3,
        note: 'Đặt phòng tầng thấp, nhận phòng chiều nay',
      },
    },
    {
      id: 'r_104',
      number: '104',
      floor: 1,
      type: 'Standard',
      pricePerNight: 650000,
      status: 'cleaning',
    },

    // Tầng 2
    {
      id: 'r_201',
      number: '201',
      floor: 2,
      type: 'Deluxe',
      pricePerNight: 950000,
      status: 'occupied',
      stay: {
        guestName: 'Lê Hoàng Nam',
        phone: '0987 654 112',
        cccd: '001089012345',
        guestCount: 2,
        nights: 2,
        checkInAt: daysAgoIso(2, 13, 30), // Dự kiến check-out hôm nay!
        charges: [
          {
            id: 'chg_seed_1',
            tableName: 'Bàn 02',
            chargedAt: daysAgoIso(1, 19, 40),
            items: [
              { menuItemId: 'm_7', name: 'Bò lúc lắc khoai tây chiên', price: 225000, quantity: 1 },
              { menuItemId: 'm_5', name: 'Cơm chiên hải sản Hoàng Kim', price: 135000, quantity: 1 },
              { menuItemId: 'm_12', name: 'Trà đào cam sả', price: 55000, quantity: 2 },
            ],
            totalAmount: 470000,
          },
        ],
      },
    },
    {
      id: 'r_202',
      number: '202',
      floor: 2,
      type: 'Deluxe',
      pricePerNight: 950000,
      status: 'available',
    },
    {
      id: 'r_203',
      number: '203',
      floor: 2,
      type: 'VIP',
      pricePerNight: 1650000,
      status: 'occupied',
      stay: {
        guestName: 'Phạm Thu Hương',
        phone: '0938 221 905',
        cccd: '079188009876',
        guestCount: 3,
        nights: 1,
        checkInAt: daysAgoIso(1, 12, 45), // Dự kiến check-out hôm nay!
        charges: [
          {
            id: 'chg_seed_2',
            tableName: 'Bàn V1',
            chargedAt: daysAgoIso(0, 8, 25),
            items: [
              { menuItemId: 'm_3', name: 'Súp cua măng tây', price: 75000, quantity: 2 },
              { menuItemId: 'm_13', name: 'Cà phê sữa đá Sài Gòn', price: 42000, quantity: 2 },
            ],
            totalAmount: 234000,
          },
        ],
      },
    },
    {
      id: 'r_204',
      number: '204',
      floor: 2,
      type: 'Deluxe',
      pricePerNight: 950000,
      status: 'available',
    },

    // Tầng 3
    {
      id: 'r_301',
      number: '301',
      floor: 3,
      type: 'VIP',
      pricePerNight: 1650000,
      status: 'occupied',
      stay: {
        guestName: 'Hoàng Đức Anh',
        phone: '0912 349 555',
        cccd: '031090005421',
        guestCount: 2,
        nights: 3,
        checkInAt: daysAgoIso(1, 15, 0),
        charges: [],
      },
    },
    {
      id: 'r_302',
      number: '302',
      floor: 3,
      type: 'VIP',
      pricePerNight: 1650000,
      status: 'reserved',
      reservation: {
        guestName: 'Đặng Minh Quân',
        phone: '0979 114 202',
        guestCount: 2,
        nights: 2,
        note: 'Khách VIP công tác',
      },
    },
    {
      id: 'r_303',
      number: '303',
      floor: 3,
      type: 'Deluxe',
      pricePerNight: 950000,
      status: 'cleaning',
    },
    {
      id: 'r_304',
      number: '304',
      floor: 3,
      type: 'VIP',
      pricePerNight: 1850000,
      status: 'available',
    },
  ];

  const tables: DiningTable[] = [
    // Sảnh chính (6 bàn)
    {
      id: 't_01',
      name: 'Bàn 01',
      zone: 'Sảnh chính',
      capacity: 4,
      status: 'serving',
      startedAt: daysAgoIso(0, 11, 20),
      items: [
        { menuItemId: 'm_1', name: 'Gỏi ngó sen tôm thịt', price: 115000, quantity: 1 },
        { menuItemId: 'm_6', name: 'Cá chẽm hấp xì dầu Hồng Kông', price: 280000, quantity: 1 },
        { menuItemId: 'm_12', name: 'Trà đào cam sả', price: 55000, quantity: 2 },
      ],
    },
    { id: 't_02', name: 'Bàn 02', zone: 'Sảnh chính', capacity: 4, status: 'empty', items: [] },
    {
      id: 't_03',
      name: 'Bàn 03',
      zone: 'Sảnh chính',
      capacity: 6,
      status: 'serving',
      startedAt: daysAgoIso(0, 11, 45),
      items: [
        { menuItemId: 'm_8', name: 'Lẩu hải sản chua cay (Nồi)', price: 390000, quantity: 1 },
        { menuItemId: 'm_14', name: 'Bia Tiger Crystal (Lon)', price: 38000, quantity: 4 },
      ],
    },
    { id: 't_04', name: 'Bàn 04', zone: 'Sảnh chính', capacity: 2, status: 'empty', items: [] },
    { id: 't_05', name: 'Bàn 05', zone: 'Sảnh chính', capacity: 4, status: 'empty', items: [] },
    {
      id: 't_06',
      name: 'Bàn 06',
      zone: 'Sảnh chính',
      capacity: 8,
      status: 'serving',
      startedAt: daysAgoIso(0, 12, 5),
      items: [
        { menuItemId: 'm_2', name: 'Chả giò hải sản chiên giòn', price: 95000, quantity: 2 },
        { menuItemId: 'm_9', name: 'Sườn non nướng mật ong', price: 210000, quantity: 2 },
        { menuItemId: 'm_5', name: 'Cơm chiên hải sản Hoàng Kim', price: 135000, quantity: 2 },
        { menuItemId: 'm_11', name: 'Nước ép dưa hấu tươi', price: 45000, quantity: 4 },
      ],
    },

    // Sân vườn (6 bàn)
    { id: 't_v1', name: 'Bàn V1', zone: 'Sân vườn', capacity: 4, status: 'empty', items: [] },
    {
      id: 't_v2',
      name: 'Bàn V2',
      zone: 'Sân vườn',
      capacity: 4,
      status: 'serving',
      startedAt: daysAgoIso(0, 12, 15),
      items: [
        { menuItemId: 'm_4', name: 'Salad cá hồi áp chảo', price: 145000, quantity: 1 },
        { menuItemId: 'm_13', name: 'Cà phê sữa đá Sài Gòn', price: 42000, quantity: 2 },
      ],
    },
    { id: 't_v3', name: 'Bàn V3', zone: 'Sân vườn', capacity: 6, status: 'empty', items: [] },
    { id: 't_v4', name: 'Bàn V4', zone: 'Sân vườn', capacity: 6, status: 'empty', items: [] },
    { id: 't_v5', name: 'Bàn V5', zone: 'Sân vườn', capacity: 2, status: 'empty', items: [] },
    { id: 't_v6', name: 'Bàn V6', zone: 'Sân vườn', capacity: 8, status: 'empty', items: [] },
  ];

  // Hóa đơn lịch sử 7 ngày gần nhất để biểu đồ & bảng hóa đơn sống động ngay từ đầu
  const invoices: Invoice[] = [
    {
      id: 'inv_1',
      code: 'HD261201-0001',
      source: 'room',
      customerOrTable: 'Vũ Thành Đạt',
      roomNumber: '102',
      paidAt: daysAgoIso(6, 11, 30),
      paymentMethod: 'transfer',
      roomAmount: 1300000,
      restaurantAmount: 0,
      totalAmount: 1300000,
      details: { nights: 2, pricePerNight: 650000 },
    },
    {
      id: 'inv_2',
      code: 'HD261201-0002',
      source: 'restaurant',
      customerOrTable: 'Bàn 04',
      paidAt: daysAgoIso(6, 19, 45),
      paymentMethod: 'cash',
      roomAmount: 0,
      restaurantAmount: 840000,
      totalAmount: 840000,
      details: {
        restaurantItems: [
          { menuItemId: 'm_8', name: 'Lẩu hải sản chua cay (Nồi)', price: 390000, quantity: 1 },
          { menuItemId: 'm_9', name: 'Sườn non nướng mật ong', price: 210000, quantity: 1 },
          { menuItemId: 'm_14', name: 'Bia Tiger Crystal (Lon)', price: 38000, quantity: 5 },
          { menuItemId: 'm_16', name: 'Chè khúc bạch nhãn nhục', price: 50000, quantity: 1 },
        ],
      },
    },
    {
      id: 'inv_3',
      code: 'HD261202-0003',
      source: 'combo',
      customerOrTable: 'Ngô Bảo Châu',
      roomNumber: '204',
      paidAt: daysAgoIso(5, 11, 15),
      paymentMethod: 'transfer',
      roomAmount: 1900000,
      restaurantAmount: 615000,
      totalAmount: 2515000,
      details: {
        nights: 2,
        pricePerNight: 950000,
        chargedTables: [
          {
            id: 'chg_hist_1',
            tableName: 'Bàn 01',
            chargedAt: daysAgoIso(6, 20, 10),
            items: [
              { menuItemId: 'm_6', name: 'Cá chẽm hấp xì dầu Hồng Kông', price: 280000, quantity: 1 },
              { menuItemId: 'm_7', name: 'Bò lúc lắc khoai tây chiên', price: 225000, quantity: 1 },
              { menuItemId: 'm_12', name: 'Trà đào cam sả', price: 55000, quantity: 2 },
            ],
            totalAmount: 615000,
          },
        ],
      },
    },
    {
      id: 'inv_4',
      code: 'HD261202-0004',
      source: 'restaurant',
      customerOrTable: 'Bàn V3',
      paidAt: daysAgoIso(5, 20, 20),
      paymentMethod: 'transfer',
      roomAmount: 0,
      restaurantAmount: 1120000,
      totalAmount: 1120000,
      details: {
        restaurantItems: [
          { menuItemId: 'm_6', name: 'Cá chẽm hấp xì dầu Hồng Kông', price: 280000, quantity: 2 },
          { menuItemId: 'm_5', name: 'Cơm chiên hải sản Hoàng Kim', price: 135000, quantity: 2 },
          { menuItemId: 'm_4', name: 'Salad cá hồi áp chảo', price: 145000, quantity: 2 },
        ],
      },
    },
    {
      id: 'inv_5',
      code: 'HD261203-0005',
      source: 'room',
      customerOrTable: 'Bùi Thị Hạnh',
      roomNumber: '304',
      paidAt: daysAgoIso(4, 12, 0),
      paymentMethod: 'transfer',
      roomAmount: 3700000,
      restaurantAmount: 0,
      totalAmount: 3700000,
      details: { nights: 2, pricePerNight: 1850000 },
    },
    {
      id: 'inv_6',
      code: 'HD261203-0006',
      source: 'restaurant',
      customerOrTable: 'Bàn 05',
      paidAt: daysAgoIso(4, 13, 30),
      paymentMethod: 'cash',
      roomAmount: 0,
      restaurantAmount: 760000,
      totalAmount: 760000,
      details: {
        restaurantItems: [
          { menuItemId: 'm_7', name: 'Bò lúc lắc khoai tây chiên', price: 225000, quantity: 2 },
          { menuItemId: 'm_1', name: 'Gỏi ngó sen tôm thịt', price: 115000, quantity: 1 },
          { menuItemId: 'm_11', name: 'Nước ép dưa hấu tươi', price: 45000, quantity: 3 },
          { menuItemId: 'm_15', name: 'Nước suối khoáng Lavie', price: 20000, quantity: 3 },
        ],
      },
    },
    {
      id: 'inv_7',
      code: 'HD261204-0007',
      source: 'combo',
      customerOrTable: 'Trương Quang Khải',
      roomNumber: '202',
      paidAt: daysAgoIso(3, 11, 45),
      paymentMethod: 'cash',
      roomAmount: 1900000,
      restaurantAmount: 510000,
      totalAmount: 2410000,
      details: {
        nights: 2,
        pricePerNight: 950000,
        chargedTables: [
          {
            id: 'chg_hist_2',
            tableName: 'Bàn V2',
            chargedAt: daysAgoIso(4, 19, 15),
            items: [
              { menuItemId: 'm_9', name: 'Sườn non nướng mật ong', price: 210000, quantity: 1 },
              { menuItemId: 'm_5', name: 'Cơm chiên hải sản Hoàng Kim', price: 135000, quantity: 1 },
              { menuItemId: 'm_12', name: 'Trà đào cam sả', price: 55000, quantity: 3 },
            ],
            totalAmount: 510000,
          },
        ],
      },
    },
    {
      id: 'inv_8',
      code: 'HD261204-0008',
      source: 'restaurant',
      customerOrTable: 'Bàn 02',
      paidAt: daysAgoIso(3, 20, 50),
      paymentMethod: 'transfer',
      roomAmount: 0,
      restaurantAmount: 1290000,
      totalAmount: 1290000,
      details: {
        restaurantItems: [
          { menuItemId: 'm_8', name: 'Lẩu hải sản chua cay (Nồi)', price: 390000, quantity: 2 },
          { menuItemId: 'm_2', name: 'Chả giò hải sản chiên giòn', price: 95000, quantity: 2 },
          { menuItemId: 'm_14', name: 'Bia Tiger Crystal (Lon)', price: 38000, quantity: 8 },
          { menuItemId: 'm_15', name: 'Nước suối khoáng Lavie', price: 20000, quantity: 1 },
        ],
      },
    },
    {
      id: 'inv_9',
      code: 'HD261205-0009',
      source: 'room',
      customerOrTable: 'Lý Gia Bảo',
      roomNumber: '303',
      paidAt: daysAgoIso(2, 11, 20),
      paymentMethod: 'transfer',
      roomAmount: 2850000,
      restaurantAmount: 0,
      totalAmount: 2850000,
      details: { nights: 3, pricePerNight: 950000 },
    },
    {
      id: 'inv_10',
      code: 'HD261205-0010',
      source: 'restaurant',
      customerOrTable: 'Bàn V4',
      paidAt: daysAgoIso(2, 19, 10),
      paymentMethod: 'cash',
      roomAmount: 0,
      restaurantAmount: 985000,
      totalAmount: 985000,
      details: {
        restaurantItems: [
          { menuItemId: 'm_6', name: 'Cá chẽm hấp xì dầu Hồng Kông', price: 280000, quantity: 1 },
          { menuItemId: 'm_9', name: 'Sườn non nướng mật ong', price: 210000, quantity: 2 },
          { menuItemId: 'm_4', name: 'Salad cá hồi áp chảo', price: 145000, quantity: 1 },
          { menuItemId: 'm_16', name: 'Chè khúc bạch nhãn nhục', price: 50000, quantity: 2 },
          { menuItemId: 'm_17', name: 'Bánh flan caramel truyền thống', price: 40000, quantity: 1 },
        ],
      },
    },
    {
      id: 'inv_11',
      code: 'HD261206-0011',
      source: 'combo',
      customerOrTable: 'Nguyễn Ngọc Mai',
      roomNumber: '104',
      paidAt: daysAgoIso(1, 10, 45),
      paymentMethod: 'transfer',
      roomAmount: 1300000,
      restaurantAmount: 420000,
      totalAmount: 1720000,
      details: {
        nights: 2,
        pricePerNight: 650000,
        chargedTables: [
          {
            id: 'chg_hist_3',
            tableName: 'Bàn 03',
            chargedAt: daysAgoIso(2, 20, 0),
            items: [
              { menuItemId: 'm_7', name: 'Bò lúc lắc khoai tây chiên', price: 225000, quantity: 1 },
              { menuItemId: 'm_1', name: 'Gỏi ngó sen tôm thịt', price: 115000, quantity: 1 },
              { menuItemId: 'm_17', name: 'Bánh flan caramel truyền thống', price: 40000, quantity: 2 },
            ],
            totalAmount: 420000,
          },
        ],
      },
    },
    {
      id: 'inv_12',
      code: 'HD261206-0012',
      source: 'restaurant',
      customerOrTable: 'Bàn 06',
      paidAt: daysAgoIso(1, 20, 30),
      paymentMethod: 'transfer',
      roomAmount: 0,
      restaurantAmount: 1580000,
      totalAmount: 1580000,
      details: {
        restaurantItems: [
          { menuItemId: 'm_8', name: 'Lẩu hải sản chua cay (Nồi)', price: 390000, quantity: 2 },
          { menuItemId: 'm_6', name: 'Cá chẽm hấp xì dầu Hồng Kông', price: 280000, quantity: 1 },
          { menuItemId: 'm_5', name: 'Cơm chiên hải sản Hoàng Kim', price: 135000, quantity: 2 },
          { menuItemId: 'm_11', name: 'Nước ép dưa hấu tươi', price: 45000, quantity: 4 },
          { menuItemId: 'm_17', name: 'Bánh flan caramel truyền thống', price: 40000, quantity: 1 },
        ],
      },
    },
    {
      id: 'inv_13',
      code: 'HD261207-0013',
      source: 'room',
      customerOrTable: 'Trần Quốc Tuấn',
      roomNumber: '303',
      paidAt: daysAgoIso(0, 9, 40),
      paymentMethod: 'transfer',
      roomAmount: 1900000,
      restaurantAmount: 0,
      totalAmount: 1900000,
      details: { nights: 2, pricePerNight: 950000 },
    },
    {
      id: 'inv_14',
      code: 'HD261207-0014',
      source: 'restaurant',
      customerOrTable: 'Bàn 02',
      paidAt: daysAgoIso(0, 10, 55),
      paymentMethod: 'cash',
      roomAmount: 0,
      restaurantAmount: 485000,
      totalAmount: 485000,
      details: {
        restaurantItems: [
          { menuItemId: 'm_3', name: 'Súp cua măng tây', price: 75000, quantity: 2 },
          { menuItemId: 'm_5', name: 'Cơm chiên hải sản Hoàng Kim', price: 135000, quantity: 1 },
          { menuItemId: 'm_13', name: 'Cà phê sữa đá Sài Gòn', price: 42000, quantity: 2 },
          { menuItemId: 'm_12', name: 'Trà đào cam sả', price: 55000, quantity: 1 },
          { menuItemId: 'm_16', name: 'Chè khúc bạch nhãn nhục', price: 50000, quantity: 1 },
          { menuItemId: 'm_15', name: 'Nước suối khoáng Lavie', price: 20000, quantity: 1 },
        ],
      },
    },
  ];

  const activities: ActivityLog[] = [
    {
      id: 'act_1',
      type: 'table_pay',
      title: 'Thanh toán tại bàn · Bàn 02',
      subtitle: 'Tiền mặt · Hóa đơn HD261207-0014',
      amount: 485000,
      createdAt: daysAgoIso(0, 10, 55),
    },
    {
      id: 'act_2',
      type: 'checkout',
      title: 'Check-out Phòng 303 · Trần Quốc Tuấn',
      subtitle: 'Chuyển khoản · 2 đêm lưu trú',
      amount: 1900000,
      createdAt: daysAgoIso(0, 9, 40),
    },
    {
      id: 'act_3',
      type: 'charge_to_room',
      title: 'Ghi nợ về Phòng 203 · Bàn V1',
      subtitle: 'Khách Phạm Thu Hương · 4 món ăn uống',
      amount: 234000,
      createdAt: daysAgoIso(0, 8, 25),
    },
    {
      id: 'act_4',
      type: 'checkin',
      title: 'Check-in Phòng 301 · Hoàng Đức Anh',
      subtitle: 'Phòng VIP · Dự kiến 3 đêm (2 khách)',
      createdAt: daysAgoIso(1, 15, 0),
    },
    {
      id: 'act_5',
      type: 'checkin',
      title: 'Check-in Phòng 101 · Nguyễn Văn Minh',
      subtitle: 'Phòng Standard · Dự kiến 2 đêm (2 khách)',
      createdAt: daysAgoIso(1, 14, 15),
    },
  ];

  return {
    rooms,
    tables,
    menu,
    invoices,
    activities,
  };
}

export function createCleanCatalogData(): HospitalityState {
  const base = createSeedData();
  return {
    rooms: base.rooms.map(({ id, number, floor, type, pricePerNight }) => ({
      id,
      number,
      floor,
      type,
      pricePerNight,
      status: 'available',
    })),
    tables: base.tables.map(({ id, name, zone, capacity }) => ({
      id,
      name,
      zone,
      capacity,
      status: 'empty',
      items: [],
    })),
    menu: base.menu,
    invoices: [],
    activities: [],
  };
}
