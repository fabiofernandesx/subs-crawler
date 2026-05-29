import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import pg from 'pg';

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(__dirname, '../migrations');

export async function run() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const files = readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort();
    for (const file of files) {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
      await pool.query(sql);
      console.log(`Applied: ${file}`);
    }
    console.log('All migrations applied.');
  } finally {
    await pool.end();
  }
}
