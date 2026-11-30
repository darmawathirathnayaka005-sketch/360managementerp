# Security Specification — 360management ERP & Accounting

## 1. Data Invariants
1. **Verified Identity Gate**: Every read and write operation requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Ownership & Admin Isolation**: Financial and HR records (`brands`, `clients`, `vendors`, `tasks`, `sales`, `expenses`, `journals`, `ledgers`, `reconciliations`, `recurring_bills`, `employees`, `attendance`, `payroll_runs`, `settings`, `audit_history`) are strictly owned by `ownerId == request.auth.uid` or managed by the verified bootstrap administrators (`yasasdananjaya73@gmail.com`, `yasasdananjaya77@gmail.com`).
3. **PII Isolation**: User profiles (`/users/{userId}`) and employee profiles (`/employees/{employeeId}`) contain sensitive personal data; `get` and `list` are strictly restricted to `isOwner` or `isBootstrapAdmin()`. Users cannot self-escalate `role`, `brandAccess`, or `permissions`.
4. **Strict Double-Entry & Schema Enforcement**: Journal entries forbid `drLedger == crLedger`; financial amounts must be positive numbers (`> 0`); all string fields enforce explicit `.size()` ceilings; bounded arrays (`stages`, `progressNotes`, `lines`) enforce `.size()` limits and element type checks; all document IDs match `^[a-zA-Z0-9_\-]+$`.
5. **Immutable Audit & Reconciliation Trail**: `audit_history` and `reconciliations` documents cannot be modified by non-admin users once created.
6. **Terminal Task State Lock**: Once a `task` reaches `status == 'Completed'`, non-admin users cannot mutate it.
7. **Temporal Integrity**: `createdAt == request.time` on create; `createdAt == existing().createdAt` and `updatedAt == request.time` on update.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Shadow Field Injection on Sale**: `{ ...validSale, isVerified: true }` -> Blocked by `keys().hasOnly(...)`.
2. **Unverified Admin Email Spoof**: Request with `email: "yasasdananjaya73@gmail.com"` and `email_verified: false` -> Blocked by `isVerified()`.
3. **Cross-Tenant PII Read**: Authenticated User B attempting `get /users/userA` or `get /employees/empA` -> Blocked by `isOwner(userId) || isBootstrapAdmin()`.
4. **Role Self-Escalation**: Non-admin updating `/users/{uid}` with `{ role: "admin" }` -> Blocked by `affectedKeys().hasOnly(['name', 'updatedAt'])`.
5. **Identity Spoofing on Task Create**: User A creating a task with `ownerId: "userB"` -> Blocked by `incoming().ownerId == request.auth.uid`.
6. **Self-Balancing Fake Journal**: Journal entry where `drLedger == crLedger` -> Blocked by `data.drLedger != data.crLedger`.
7. **Negative / Zero Financial Amount**: Sale or Expense with `amount: -5000` -> Blocked by `data.amount > 0`.
8. **ID Poisoning**: Creating `/sales/<200-char-invalid-id!@#>` -> Blocked by `isValidId(saleId)`.
9. **Denial-of-Wallet String Bloat**: Task with `title` of 5,000 characters -> Blocked by `data.title.size() <= 180`.
10. **Terminal State Violation**: Non-admin modifying a task whose `existing().status == 'Completed'` -> Blocked by terminal state lock.
11. **Backdated Server Timestamp**: Creating a record with client-forged `createdAt` != `request.time` -> Blocked by temporal integrity gate.
12. **Audit Log Tampering**: Updating or deleting an existing `/audit_history/{auditId}` document -> Blocked by `allow update, delete: if false`.
