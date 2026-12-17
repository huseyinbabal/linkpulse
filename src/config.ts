export interface Config {
  port: number;
  baseUrl: string;
  databaseUrl: string;
  testDatabaseUrl: string;
}

type Env = Record<string, string | undefined>;

const DEFAULT_PORT = 3030;
const DEFAULT_DATABASE_URL = 'postgres://linkpulse:linkpulse@localhost:55433/linkpulse';
const DEFAULT_TEST_DATABASE_URL = 'postgres://linkpulse:linkpulse@localhost:55433/linkpulse_test';

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT ${JSON.stringify(raw)}: expected an integer from 1 to 65535`);
  }
  return port;
}

export function loadConfig(env: Env = process.env): Config {
  const port = parsePort(env.PORT);
  const baseUrl = (env.BASE_URL ?? `http://localhost:${port}`).replace(/\/+$/, '');
  return {
    port,
    baseUrl,
    databaseUrl: env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
    testDatabaseUrl: env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL,
  };
}
