import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  ALIAS_MAX_LENGTH,
  ALIAS_MIN_LENGTH,
  ALIAS_PATTERN,
  MAX_URL_LENGTH,
  RESERVED_WORDS,
} from '../../src/links/validation.js';

// Zod validates requests; openapi.yaml documents them. These must agree.
interface AliasSchema {
  minLength: number;
  maxLength: number;
  pattern: string;
  'x-reserved-words': string[];
}
const doc = parse(readFileSync(new URL('../../openapi.yaml', import.meta.url), 'utf8')) as {
  components: {
    schemas: {
      CreateLinkRequest: { properties: { url: { maxLength: number }; alias: AliasSchema } };
    };
  };
};
const request = doc.components.schemas.CreateLinkRequest;
const alias = request.properties.alias;

describe('Zod limits match openapi.yaml', () => {
  it('url max length', () => {
    expect(MAX_URL_LENGTH).toBe(request.properties.url.maxLength);
  });

  it('alias length limits', () => {
    expect([ALIAS_MIN_LENGTH, ALIAS_MAX_LENGTH]).toEqual([alias.minLength, alias.maxLength]);
  });

  it('alias pattern', () => {
    expect(ALIAS_PATTERN.source).toBe(alias.pattern);
    expect(ALIAS_PATTERN.flags).toBe('');
  });

  it('reserved words', () => {
    expect([...RESERVED_WORDS].sort()).toEqual([...alias['x-reserved-words']].sort());
  });
});
