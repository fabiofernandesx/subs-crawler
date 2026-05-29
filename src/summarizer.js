import OpenAI from 'openai';
import pLimit from 'p-limit';

const client = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1',
  defaultHeaders: {
    'HTTP-Referer': 'https://github.com/heffencrawler',
    'X-Title': 'HeffenCrawler',
  },
});

const MODEL = process.env.OPENROUTER_MODEL ?? 'google/gemini-flash-1.5';
const CONCURRENCY = 2;
const MAX_RETRIES = 4;

async function withRetry(fn) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const is429 = err?.status === 429 || err?.message?.includes('429');
      if (is429 && attempt < MAX_RETRIES) {
        const wait = (2 ** attempt) * 1000 + Math.random() * 500;
        console.log(`[SUMMARY RETRY] rate limited, waiting ${Math.round(wait / 1000)}s...`);
        await new Promise(r => setTimeout(r, wait));
        continue;
      }
      throw err;
    }
  }
}

export async function summarizePost(post) {
  const content = post.content_text || '';
  if (content.length < 100) return null;

  const prompt = `You are a concise newsletter analyst. Summarize the following article in approximately 500 words. Capture the main argument, key insights, and any actionable takeaways. Write in clear, flowing prose — no bullet points.

Title: ${post.title ?? '(untitled)'}
Author: ${post.author ?? 'unknown'}

${content.slice(0, 8000)}`;

  const response = await client.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 800,
  });

  return response.choices[0]?.message?.content?.trim() ?? null;
}

export async function summarizePosts(posts, { updateFn }) {
  const limit = pLimit(CONCURRENCY);
  let done = 0;
  let failed = 0;

  await Promise.all(
    posts.map((post) =>
      limit(async () => {
        try {
          const summary = await withRetry(() => summarizePost(post));
          if (summary) {
            await updateFn(post.id, summary);
            done++;
            console.log(`[SUMMARY] ${post.id} — "${post.title?.slice(0, 60)}"`);
          } else {
            console.log(`[SUMMARY SKIP] ${post.id} — content too short`);
          }
        } catch (err) {
          console.error(`[SUMMARY FAIL] ${post.id} — ${err.message}`);
          failed++;
        }
      })
    )
  );

  return { done, failed };
}
