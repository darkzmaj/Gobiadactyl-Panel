import { describe, expect, it } from 'vitest';
import { ancestors } from './paths';

describe('ancestors', () => {
    it('lists every folder a link has to expand, top down', () => {
        expect(ancestors('/plugins/Nexo/pack/assets')).toEqual([
            '/plugins',
            '/plugins/Nexo',
            '/plugins/Nexo/pack',
            '/plugins/Nexo/pack/assets',
        ]);
    });

    it('has nothing to expand for the root', () => {
        expect(ancestors('/')).toEqual([]);
    });
});
