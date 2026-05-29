import pg from 'pg';

const { Pool } = pg;

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Returns { count, ids } — ids are only the newly inserted rows
export async function upsertPosts(rows) {
  if (rows.length === 0) return { count: 0, ids: [] };

  const ids = [];
  for (const row of rows) {
    const result = await pool.query(
      `INSERT INTO posts (publication, guid, url, title, author, published_at, content_html, content_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (publication, guid) DO NOTHING
       RETURNING id`,
      [
        row.publication,
        row.guid,
        row.url,
        row.title ?? null,
        row.author ?? null,
        row.publishedAt ?? null,
        row.contentHtml ?? null,
        row.contentText ?? null,
      ]
    );
    if (result.rows.length > 0) ids.push(result.rows[0].id);
  }
  return { count: ids.length, ids };
}

export async function getPostsByIds(ids) {
  if (ids.length === 0) return [];
  const result = await pool.query(
    'SELECT id, title, author, content_text FROM posts WHERE id = ANY($1)',
    [ids]
  );
  return result.rows;
}

export async function updateSummary(id, summary) {
  await pool.query('UPDATE posts SET summary = $1 WHERE id = $2', [summary, id]);
}

export async function closePool() {
  await pool.end();
}
