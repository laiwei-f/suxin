# Firestore Security Specification

## 1. Data Invariants
1. **User Isolation**: Every `UserPreference`, `Annotation`, `Bookmark`, `EntityMark`, `CustomBook`, `CustomChapter`, and `AiHistoryItem` belongs strictly to a single verified user (`ownerId == request.auth.uid` or `userId == request.auth.uid`). No cross-user reads, lists, updates, or deletes are permitted.
2. **Master Gate Integrity**: A `CustomChapter` inside `/customBooks/{bookId}/chapters/{chapterId}` cannot exist or be accessed unless its parent `CustomBook` exists and is owned by the requesting user.
3. **Immutable Ownership & Creation Time**: `ownerId`, `uid`, `bookId`, and `createdAt` can never be mutated after creation.
4. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on updates.
5. **Strict Payload Boundaries**: Every string has an explicit `.size()` upper bound matching `firebase-blueprint.json`, every array is bounded (`<= 8` tags, `<= 30` paragraphs), and shadow/extra keys are rejected by `hasOnly`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read or write on `/annotations/{id}`.
2. Unverified email user (`email_verified: false`) attempting to create an annotation.
3. Identity spoofing: User A creating an annotation with `ownerId: "userB"`.
4. Shadow field injection: Creating an annotation with an extra field `isAdmin: true` or `verified: true`.
5. Oversized ID poisoning: Using a 300-character or special-character document ID.
6. Oversized string DoS: Sending a 50KB `note` field exceeding `maxLength: 4000`.
7. Client-forged timestamp: Sending `createdAt` in the past or future instead of `serverTimestamp()`.
8. Mutating immutable field: Updating `ownerId` or `createdAt` on an existing annotation.
9. Invalid enum color: Setting `color: "neon-pink"` outside `['amber', 'blue', 'emerald', 'rose']`.
10. Unbounded array attack: Sending 50 tags in `tags` array (limit is 8).
11. Orphaned chapter creation: Creating a `CustomChapter` under a non-existent or another user's `bookId`.
12. Blanket query scraping: Calling `list` on `/users` or querying `/annotations` without `where('ownerId', '==', uid)`.
