# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Store Ownership (Master Gate)**: Every document under `/stores/{ownerId}` and its subcollections (`products`, `customers`, `invoices`, `expenses`) MUST belong strictly to `ownerId == request.auth.uid`, with `request.auth.token.email_verified == true`.
2. **PII Isolation**: Customer records (`phone`, `email`, `address`) live strictly inside `/stores/{ownerId}/customers/{customerId}` and are unreadable by any user other than `ownerId`.
3. **Immutable Identifiers & Timestamps**: `ownerId` and `createdAt` cannot change after creation. `invoiceNumber` cannot change after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **Terminal Invoice State**: Once an invoice reaches `status == 'cancelled'`, no subsequent update is permitted. Invoices cannot be hard-deleted.
5. **Bounded Arrays & Strict Keys**: Invoice `items` array is strictly bounded (`1 <= items.size() <= 30`) and validated for element type (`items[0] is map`). All writes reject unknown/shadow fields via `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`.
6. **Non-Negative Financials**: Product `price`, `costPrice`, `stock`, `minStock`; Customer `totalSpent`, `invoiceCount`, `balanceDue`; Invoice `subtotal`, `discount`, `taxAmount`, `total`, `totalCost`, `paidAmount`; Expense `amount > 0` are strictly validated.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin/Owner Spoof**: `{ ownerId: "userA" }` with `email_verified: false` -> `PERMISSION_DENIED`.
2. **Cross-Tenant Read**: User B calls `get /stores/userA/customers/cust1` -> `PERMISSION_DENIED`.
3. **Cross-Tenant List**: User B calls `list /stores/userA/invoices` -> `PERMISSION_DENIED`.
4. **Identity Forgery on Create**: User B creates `/stores/userB/products/p1` with `ownerId: "userA"` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Create**: Create product with extra field `{ isAdmin: true }` -> `PERMISSION_DENIED`.
6. **Shadow Update on Edit**: Update product adding `{ extraField: "hack" }` -> `PERMISSION_DENIED`.
7. **Orphaned Subcollection Write**: Create product before `/stores/{ownerId}` exists -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Create product with 200-char ID or invalid chars (`p1$hack!`) -> `PERMISSION_DENIED`.
9. **Client Timestamp Tampering**: Create invoice with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
10. **Cancelled Invoice Resurrection**: Update an invoice whose existing `status == "cancelled"` back to `"paid"` -> `PERMISSION_DENIED`.
11. **Oversized Invoice Array**: Create invoice with 31 items (`items.size() > 30`) -> `PERMISSION_DENIED`.
12. **Negative Stock / Price Poisoning**: Update product with `price: -50` or `stock: -1` -> `PERMISSION_DENIED`.
