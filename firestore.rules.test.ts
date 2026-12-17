/**
 * Security Rule Verification Harness for Dirty Dozen Payloads
 * Matches constraints in security_spec.md and firestore.rules
 */
export interface RuleTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const dirtyDozenTests: RuleTestCase[] = [
  { name: '1. Unauthenticated read on annotations', operation: 'get', path: 'annotations/ann_1', expected: 'PERMISSION_DENIED' },
  { name: '2. Unverified email write', operation: 'create', path: 'annotations/ann_1', payload: { ownerId: 'u1' }, expected: 'PERMISSION_DENIED' },
  { name: '3. Identity spoofing ownerId', operation: 'create', path: 'annotations/ann_2', payload: { ownerId: 'victim_uid' }, expected: 'PERMISSION_DENIED' },
  { name: '4. Shadow field injection', operation: 'create', path: 'annotations/ann_3', payload: { ownerId: 'u1', isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '5. Oversized invalid document ID', operation: 'create', path: 'annotations/' + 'a'.repeat(200), payload: { ownerId: 'u1' }, expected: 'PERMISSION_DENIED' },
  { name: '6. Oversized note payload', operation: 'create', path: 'annotations/ann_4', payload: { ownerId: 'u1', note: 'x'.repeat(5000) }, expected: 'PERMISSION_DENIED' },
  { name: '7. Client-forged timestamp', operation: 'create', path: 'annotations/ann_5', payload: { ownerId: 'u1', createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: '8. Mutating immutable ownerId on update', operation: 'update', path: 'annotations/ann_1', payload: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: '9. Invalid highlight color enum', operation: 'create', path: 'annotations/ann_6', payload: { ownerId: 'u1', color: 'neon' }, expected: 'PERMISSION_DENIED' },
  { name: '10. Unbounded tags array (> 8)', operation: 'create', path: 'annotations/ann_7', payload: { ownerId: 'u1', tags: ['1','2','3','4','5','6','7','8','9'] }, expected: 'PERMISSION_DENIED' },
  { name: '11. Orphaned chapter without parent customBook', operation: 'create', path: 'customBooks/missing_book/chapters/ch_1', payload: { ownerId: 'u1', bookId: 'missing_book' }, expected: 'PERMISSION_DENIED' },
  { name: '12. Blanket users collection list', operation: 'list', path: 'users', expected: 'PERMISSION_DENIED' },
];
