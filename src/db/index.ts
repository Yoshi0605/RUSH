import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_IDLE_CODES = new Set(['ECONNRESET', 'EPIPE', 'ETIMEDOUT', '57P01', '57P02', '57P03']);

function isTransientIdleError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { message?: string; code?: string };
  if (record.code && TRANSIENT_IDLE_CODES.has(record.code)) return true;
  const msg = typeof record.message === 'string' ? record.message : '';
  return (
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Client has encountered a connection error') ||
    msg.includes('terminating connection due to administrator command')
  );
}

export const hasDatabaseConfig = Boolean(
  (process.env['SUPABASE_DB_URL'] || process.env['DATABASE_URL'] || '').trim() ||
    process.env['SQL_HOST']?.trim()
);

export const createPool = (): Pool | null => {
  if (!hasDatabaseConfig) {
    return null;
  }
  if (!global._postgresPool) {
    const databaseUrl = (
      process.env['SUPABASE_DB_URL'] ||
      process.env['DATABASE_URL'] ||
      ''
    ).trim();

    const sharedPoolOptions = {
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
      connectionTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    };

    if (databaseUrl) {
      const isLocal =
        databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
      global._postgresPool = new Pool({
        ...sharedPoolOptions,
        connectionString: databaseUrl,
        ssl: isLocal ? false : { rejectUnauthorized: false },
        max: 5,
      });
    } else {
      global._postgresPool = new Pool({
        ...sharedPoolOptions,
        host: process.env['SQL_HOST'],
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        max: 10,
      });
    }

    global._postgresPool.on('error', (err) => {
      // Managed Postgres (Cloud SQL scale-to-zero / Supabase PgBouncer) closes idle sockets;
      // pg automatically evicts the dead idle client and opens a fresh one on the next query.
      if (isTransientIdleError(err)) {
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function createMockDb(): NodePgDatabase<typeof schema> {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: unknown }) => d?.data ?? {},
    update: async (d: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };
  return new Proxy({} as NodePgDatabase<typeof schema>, {
    get: (_target, prop) =>
      prop === 'query'
        ? new Proxy({}, { get: () => noOp })
        : async () => [],
  });
}

let dbInstance: NodePgDatabase<typeof schema>;
try {
  const pool = createPool();
  if (pool) {
    dbInstance = drizzle(pool, { schema });
  } else {
    console.warn('[AI Studio] Database not configured — using in-memory RUSH store');
    dbInstance = createMockDb();
  }
} catch {
  console.warn('[AI Studio] Database not connected — using mock');
  dbInstance = createMockDb();
}

export const db = dbInstance;
