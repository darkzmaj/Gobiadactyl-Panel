import { describe, expect, it } from 'vitest';
import { capacity, pair } from './OverviewPanel';

describe('capacity', () => {
    it('keeps the reserve out of what can be allocated only when it is enforced', () => {
        expect(capacity(1000, 300, 10, true)).toEqual({ total: 1000, allocated: 300, reserved: 100, available: 600 });
        expect(capacity(1000, 300, 10, false)).toEqual({ total: 1000, allocated: 300, reserved: 0, available: 700 });
    });

    it('never reports a negative amount when a node is overcommitted', () => {
        expect(capacity(1000, 1200, 10, true).available).toBe(0);
    });

    it('writes a used / total pair with one unit when both share it', () => {
        expect(pair(24.5 * 1024 ** 3, 49.8 * 1024 ** 3)).toBe('24.5 / 49.8 GiB');
        expect(pair(512 * 1024 ** 2, 6.84 * 1024 ** 3)).toBe('512 MiB / 6.84 GiB');
    });
});
