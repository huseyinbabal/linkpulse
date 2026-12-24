import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

/** Must stay equal to the image in docker-compose.yml (tests/unit/test-infra.test.ts). */
export const POSTGRES_IMAGE = 'postgres:19';

export const DOCKER_REQUIRED_MESSAGE =
  'Integration tests need Docker (Testcontainers). Start Docker, or run unit tests only: npm run test:unit';

function startContainer(): Promise<StartedPostgreSqlContainer> {
  return new PostgreSqlContainer(POSTGRES_IMAGE)
    .withDatabase('linkpulse_test')
    .withUsername('linkpulse')
    .withPassword('linkpulse')
    .start();
}

/** Starts the test database, turning "no Docker" into one actionable error. */
export async function startTestDatabase(
  start: () => Promise<StartedPostgreSqlContainer> = startContainer,
): Promise<StartedPostgreSqlContainer> {
  try {
    return await start();
  } catch (err) {
    throw new Error(DOCKER_REQUIRED_MESSAGE, { cause: err });
  }
}

/**
 * Vitest globalSetup for the integration project: one throwaway Postgres per test run, on a
 * random host port. Tests get its URL with inject('databaseUrl'); Ryuk removes the container
 * even if the run is killed.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const container = await startTestDatabase();
  project.provide('databaseUrl', container.getConnectionUri());

  return async () => {
    await container.stop();
  };
}
