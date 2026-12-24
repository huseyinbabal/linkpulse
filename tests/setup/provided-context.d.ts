// Values that tests/setup/postgres.ts provides to integration tests via inject().
declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export {};
