import RSSParser from 'rss-parser';
import * as cheerio from 'cheerio';

const parser = new RSSParser({
  headers: { 'User-Agent': 'HeffenCrawler/1.0 (+fabio.heffen@gmail.com)' },
  customFields: {
    item: [['content:encoded', 'contentEncoded']],
  },
});

function extractText(html) {
  if (!html) return null;
  const $ = cheerio.load(html);
  return $.text().replace(/\s+/g, ' ').trim() || null;
}

function derivePublication(feedUrl) {
  try {
    const { hostname } = new URL(feedUrl);
    return hostname.replace(/\.substack\.com$/, '') || hostname;
  } catch {
    return feedUrl;
  }
}

export async function parseFeed(url) {
  const feed = await parser.parseURL(url);
  const publication = derivePublication(url);

  return feed.items.map((item) => {
    const contentHtml =
      item.contentEncoded || item.content || item.summary || null;

    return {
      publication,
      guid: item.guid || item.link || item.id,
      url: item.link || item.guid,
      title: item.title ?? null,
      author: item.creator || item.author || feed.title || null,
      publishedAt: item.pubDate ? new Date(item.pubDate) : null,
      contentHtml,
      contentText: extractText(contentHtml),
    };
  });
}
