import { describe, expect, it } from 'vitest';
import { capacity } from './OverviewPanel';

describe('capacity', () => {
    it('keeps the reserve out of what can be allocated only when it is enforced', () => {
        expect(capacity(1000, 300, 10, true)).toEqual({ total: 1000, allocated: 300, reserved: 100, available: 600 });
        expect(capacity(1000, 300, 10, false)).toEqual({ total: 1000, allocated: 300, reserved: 0, available: 700 });
    });

    it('never reports a negative amount when a node is overcommitted', () => {
        expect(capacity(1000, 1200, 10, true).available).toBe(0);
    });
});
