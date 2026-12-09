# Security Specification & Dirty Dozen Payloads (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `workspaces`, `rooms`, `tables`, `menu`, `invoices`, and `activities` belongs to an authenticated, email-verified user via `ownerId == request.auth.uid`.
2. **PII Isolation**: Guest PII (`stay.guestName`, `stay.phone`, `stay.cccd`) inside `rooms` is strictly restricted on both `get` and `list` to `resource.data.ownerId == request.auth.uid`.
3. **Immutable Ownership & Creation Timestamps**: `ownerId` and `createdAt` can never be changed after document creation (`incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt`).
4. **Server Timestamp Integrity**: `createdAt` on create and `updatedAt` on update must equal `request.time`.
5. **Immutable Invoices**: Paid `invoices` cannot be updated after creation (terminal financial ledger); deletion is allowed only for the owner during explicit seed reset.
6. **Bounded Arrays & Strings**: All string fields enforce `.size()` upper bounds, document IDs enforce `^[a-zA-Z0-9_\-]+$` and `<= 128` chars, and array fields (`items`, `stay.charges`, `details.restaurantItems`, `details.chargedTables`) enforce bounded `.size() <= 50`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `GET /rooms/r_101` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `CREATE /rooms/r_999` with `auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Identity Spoofing**: `CREATE /rooms/r_999` with `ownerId: "other_user_uid"` != `auth.uid` -> `PERMISSION_DENIED`.
4. **Cross-Tenant List Scraping**: `LIST /rooms` without filtering `ownerId == auth.uid` -> `PERMISSION_DENIED`.
5. **Cross-Tenant PII Read**: `GET /rooms/r_101` owned by User A while signed in as User B -> `PERMISSION_DENIED`.
6. **Shadow Field Injection (Create)**: `CREATE /menu/m_99` with extra ghost field `isAdminApproved: true` -> `PERMISSION_DENIED` (blocked by `hasOnly`).
7. **Shadow Field Injection (Update)**: `UPDATE /menu/m_1` adding `discountHack: 99` -> `PERMISSION_DENIED` (blocked by `affectedKeys().hasOnly(...)`).
8. **Document ID Poisoning**: `CREATE /rooms/bad$id..with..chars` -> `PERMISSION_DENIED` (blocked by `isValidId`).
9. **Client Timestamp Forgery**: `CREATE /invoices/inv_99` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Owner Tampering**: `UPDATE /rooms/r_101` attempting to change `ownerId` -> `PERMISSION_DENIED`.
11. **Invoice Ledger Tampering**: `UPDATE /invoices/inv_1` changing `totalAmount: 1` -> `PERMISSION_DENIED` (`allow update: if false`).
12. **Type / Boundary Poisoning**: `UPDATE /rooms/r_101` setting `pricePerNight: -500` or `number: "x".repeat(500)` -> `PERMISSION_DENIED`.
