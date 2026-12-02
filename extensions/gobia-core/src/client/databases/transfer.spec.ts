import { describe, expect, it } from 'vitest';
import { confirmationText, errorTextMessage, fileNameFromDisposition, isDumpFileName, percent } from './transfer';

describe('database transfer helpers', () => {
    it('takes the file name from Content-Disposition', () => {
        expect(fileNameFromDisposition('attachment; filename=world-s1_db-20261114-120000.sql.gz', 'x.sql.gz')).toBe(
            'world-s1_db-20261114-120000.sql.gz'
        );
        expect(fileNameFromDisposition('attachment; filename="a b.sql.gz"', 'x')).toBe('a b.sql.gz');
        expect(fileNameFromDisposition("attachment; filename*=UTF-8''%C5%BEaba.sql.gz", 'x')).toBe('žaba.sql.gz');
        expect(fileNameFromDisposition(null, 'fallback.sql.gz')).toBe('fallback.sql.gz');
    });

    it('accepts .sql and .sql.gz only', () => {
        expect(isDumpFileName('dump.sql')).toBe(true);
        expect(isDumpFileName('dump.SQL.GZ')).toBe(true);
        expect(isDumpFileName('dump.gz')).toBe(false);
        expect(isDumpFileName('dump.sql.zip')).toBe(false);
    });

    it('asks before replacing data', () => {
        expect(confirmationText('s1_world')).toBe('This replaces data in s1_world. Continue?');
    });

    it('reads API errors from a text body', () => {
        expect(errorTextMessage('{"errors":[{"detail":"The database export failed: x"}]}', 'f')).toBe(
            'The database export failed: x'
        );
        expect(errorTextMessage('{"message":"Too Many Attempts."}', 'f')).toBe('Too Many Attempts.');
        expect(errorTextMessage('<html>', 'fallback')).toBe('fallback');
    });

    it('reports upload progress when the size is known', () => {
        expect(percent(50, 200)).toBe(25);
        expect(percent(300, 200)).toBe(100);
        expect(percent(5, undefined)).toBeNull();
    });
});
