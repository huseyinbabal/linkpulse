import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { DOCKER_REQUIRED_MESSAGE, POSTGRES_IMAGE, startTestDatabase } from '../setup/postgres.js';

describe('test infrastructure', () => {
  it('uses the same Postgres image as docker-compose.yml', () => {
    const compose = parse(
      readFileSync(new URL('../../docker-compose.yml', import.meta.url), 'utf8'),
    ) as { services: { postgres: { image: string } } };

    expect(POSTGRES_IMAGE).toBe(compose.services.postgres.image);
  });
});

describe('Postgres global setup without Docker', () => {
  it('fails fast with an actionable message when the container cannot start', async () => {
    const noDocker = async () => {
      throw new Error('Could not find a working container runtime strategy');
    };

    const error = await startTestDatabase(noDocker).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(DOCKER_REQUIRED_MESSAGE);
    expect((error as Error).message).toContain('npm run test:unit');
    expect(((error as Error).cause as Error).message).toMatch(/container runtime/);
  });
});
