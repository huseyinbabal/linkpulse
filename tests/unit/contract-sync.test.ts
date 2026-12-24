import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { MAX_URL_LENGTH } from '../../src/links/validation.js';

// Zod validates requests; openapi.yaml documents them. These must agree.
const doc = parse(readFileSync(new URL('../../openapi.yaml', import.meta.url), 'utf8')) as {
  components: { schemas: { CreateLinkRequest: { properties: { url: { maxLength: number } } } } };
};
const request = doc.components.schemas.CreateLinkRequest;

describe('Zod limits match openapi.yaml', () => {
  it('url max length', () => {
    expect(MAX_URL_LENGTH).toBe(request.properties.url.maxLength);
  });
});
