import { describe, expect, it } from 'vitest';
import { CODE_LENGTH, generateCode } from '../../src/links/code-generator.js';

describe('generateCode', () => {
  it('produces 7-character base62 codes', () => {
    expect(CODE_LENGTH).toBe(7);
    for (let i = 0; i < 1000; i++) {
      expect(generateCode()).toMatch(/^[0-9A-Za-z]{7}$/);
    }
  });

  it('uses the whole base62 alphabet', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) for (const ch of generateCode()) seen.add(ch);

    expect(seen.size).toBe(62);
  });

  it('does not repeat in a small sample', () => {
    const codes = new Set(Array.from({ length: 1000 }, () => generateCode()));

    expect(codes.size).toBe(1000);
  });
});
