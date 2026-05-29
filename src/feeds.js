import { readFileSync } from 'fs';
import { parse } from 'yaml';

export function loadFeeds(path) {
  const content = readFileSync(path, 'utf8');
  const { feeds } = parse(content);
  if (!Array.isArray(feeds)) throw new Error('feeds.yaml must have a "feeds:" list');
  return feeds.map(resolveFeed);
}

export function resolveFeed(input) {
  let url = input.trim();

  // bare domain like "pub.substack.com"
  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }

  const parsed = new URL(url);

  // already ends with /feed or /feed/
  if (/\/feed\/?$/.test(parsed.pathname)) return parsed.toString();

  // strip trailing slash, append /feed
  parsed.pathname = parsed.pathname.replace(/\/$/, '') + '/feed';
  return parsed.toString();
}
