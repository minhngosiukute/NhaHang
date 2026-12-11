# Quản lý nhà hàng HMS

Ứng dụng quản lý nhà hàng được xây dựng bằng React, TypeScript và Vite. Hệ thống hỗ trợ xử lý bán hàng, danh mục món ăn, quản lý kho, phòng/bàn, hóa đơn và tài khoản người dùng.

## Tính năng

- Đăng nhập và phân quyền người dùng
- Bán hàng tại quầy (POS)
- Quản lý danh mục món ăn
- Quản lý kho nguyên vật liệu
- Quản lý phòng/bàn và trạng thái sử dụng
- Tạo và theo dõi hóa đơn
- Bảng tổng quan doanh thu và hoạt động
- Quản lý tài khoản nhân viên
- Lưu trữ dữ liệu và xác thực bằng Firebase

## Công nghệ

- React 19
- TypeScript
- Vite
- Tailwind CSS
- Firebase Authentication và Firestore
- Lucide React

## Yêu cầu môi trường

- Node.js 20 hoặc mới hơn
- npm
- Một dự án Firebase
- Khóa API Gemini nếu sử dụng các tính năng AI

## Cài đặt

1. Clone repository:

```bash
git clone https://github.com/minhngosiukute/NhaHang.git
cd NhaHang
```

2. Cài đặt dependencies:

```bash
npm install
```

3. Tạo file `.env` từ `.env.example`:

```bash
cp .env.example .env
```

4. Cấu hình biến môi trường:

```env
GEMINI_API_KEY=your_gemini_api_key
FIREBASE_API_KEY=your_firebase_api_key
```

Cấu hình thêm thông tin Firebase trong `src/firebase.ts` theo dự án Firebase của bạn.

## Chạy ứng dụng

Chạy môi trường phát triển:

```bash
npm run dev
```

Ứng dụng mặc định chạy tại `http://localhost:3000`.

Kiểm tra TypeScript:

```bash
npm run lint
```

Build bản production:

```bash
npm run build
```

Xem bản build:

```bash
npm run preview
```

## Cấu trúc thư mục

```text
src/
├── components/  # Giao diện theo từng chức năng
├── data/        # Dữ liệu và hằng số
├── hooks/       # React hooks
├── utils/       # Hàm tiện ích
├── firebase.ts  # Cấu hình Firebase
├── types.ts     # Kiểu dữ liệu TypeScript
└── App.tsx      # Thành phần điều phối chính
```

## Firebase

Repository đã có `firebase.json`, `firestore.rules` và `firestore.indexes.json`. Trước khi triển khai, hãy đăng nhập Firebase CLI và kiểm tra lại quy tắc bảo mật:

```bash
firebase login
firebase deploy
```
