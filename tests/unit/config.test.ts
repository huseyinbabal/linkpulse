import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

describe('loadConfig', () => {
  it('uses the spec defaults when no env vars are set', () => {
    const config = loadConfig({});

    expect(config).toEqual({
      port: 3030,
      baseUrl: 'http://localhost:3030',
      databaseUrl: 'postgres://linkpulse:linkpulse@localhost:55433/linkpulse',
    });
  });

  it('has only app settings (integration tests get their DB from Testcontainers)', () => {
    expect(Object.keys(loadConfig({})).sort()).toEqual(['baseUrl', 'databaseUrl', 'port']);
  });

  it('derives the default BASE_URL from PORT', () => {
    const config = loadConfig({ PORT: '8080' });

    expect(config.port).toBe(8080);
    expect(config.baseUrl).toBe('http://localhost:8080');
  });

  it('honors explicit overrides', () => {
    const config = loadConfig({
      PORT: '4000',
      BASE_URL: 'https://lp.example',
      DATABASE_URL: 'postgres://a@db/app',
    });

    expect(config).toEqual({
      port: 4000,
      baseUrl: 'https://lp.example',
      databaseUrl: 'postgres://a@db/app',
    });
  });

  it('strips a trailing slash from BASE_URL', () => {
    expect(loadConfig({ BASE_URL: 'https://lp.example/' }).baseUrl).toBe('https://lp.example');
  });

  it.each(['abc', '0', '70000', '3.5', ''])('rejects invalid PORT %j', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  });
});
