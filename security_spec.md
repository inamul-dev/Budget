# Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated, verified owner (`request.auth.uid == userId`).
2. `AAConsent` records never store AA credentials, bearer tokens, private keys, or raw bank account numbers.
3. `userId`, `consentId`/`txId`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. String fields enforce bounded `.size()` limits and regex patterns (`isValidId`) to block oversized or malformed payloads.
5. `list` queries are denied unless explicitly constrained by `resource.data.userId == request.auth.uid`.

## 2. Adversarial Payloads Blocked
1. Unauthenticated read/write to `/users/{uid}`.
2. Unverified email account (`email_verified == false`) attempting writes.
3. Cross-user read/list/write where `auth.uid != userId`.
4. Shadow field injection (`isAdmin: true`, `aaToken: "leak"`) on create/update.
5. Immutable field tampering (`userId` or `createdAt` altered on update).
6. Oversized document IDs (>128 chars) or invalid characters in `{consentId}` / `{txId}`.
7. Negative or zero `originalAmount` on `TransactionRecord`.
8. Unbounded `fiTypes` list (`> 5` entries) or non-string list items.
9. Invalid status transition or non-enum `status` / `provider` / `source` / `type`.
10. Client-forged `createdAt` / `updatedAt` timestamps not matching `request.time`.
11. Re-activating a terminal `REVOKED` or `EXPIRED` consent record via client update.
12. Accessing arbitrary root collections (`/consents`, `/secrets`, `/users` collection-wide list).
