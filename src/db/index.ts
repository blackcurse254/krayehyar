import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _neonPool: Pool | undefined;
}

export function getPostgresDb() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  if (!global._neonPool) {
    global._neonPool = new Pool({
      connectionString,
      max: 10,
      connectionTimeoutMillis: 15000,
      ssl: ['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname)
        ? false
        : { rejectUnauthorized: true },
    });
    global._neonPool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err.message);
    });
  }

  return {
    pool: global._neonPool,
    db: drizzle(global._neonPool, { schema }),
  };
}
