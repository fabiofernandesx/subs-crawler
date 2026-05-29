import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import pLimit from 'p-limit';
import { loadFeeds } from './feeds.js';
import { parseFeed } from './parser.js';
import { upsertPosts, getPostsByIds, updateSummary, closePool } from './db.js';
import { summarizePosts } from './summarizer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FEEDS_PATH = process.env.FEEDS_PATH ?? join(__dirname, '../feeds.yaml');
const CONCURRENCY = 5;

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL is not set');
    process.exit(1);
  }

  const feeds = loadFeeds(FEEDS_PATH);
  console.log(`Loaded ${feeds.length} feed(s)`);

  const limit = pLimit(CONCURRENCY);
  let totalInserted = 0;
  let totalFailed = 0;
  const allNewIds = [];

  await Promise.all(
    feeds.map((url) =>
      limit(async () => {
        try {
          const rows = await parseFeed(url);
          const { count, ids } = await upsertPosts(rows);
          console.log(`[OK] ${url} — ${rows.length} items fetched, ${count} inserted`);
          totalInserted += count;
          allNewIds.push(...ids);
        } catch (err) {
          console.error(`[FAIL] ${url} — ${err.message}`);
          totalFailed += 1;
        }
      })
    )
  );

  console.log(`Crawl done. Inserted: ${totalInserted}, failed feeds: ${totalFailed}`);

  if (allNewIds.length > 0 && process.env.OPENROUTER_API_KEY) {
    console.log(`\nGenerating summaries for ${allNewIds.length} new post(s)...`);
    const posts = await getPostsByIds(allNewIds);
    const { done, failed } = await summarizePosts(posts, { updateFn: updateSummary });
    console.log(`Summaries done: ${done}, failed: ${failed}`);
  } else if (allNewIds.length > 0) {
    console.log('OPENROUTER_API_KEY not set — skipping summaries');
  }

  await closePool();

  if (totalFailed > 0 && totalFailed === feeds.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
