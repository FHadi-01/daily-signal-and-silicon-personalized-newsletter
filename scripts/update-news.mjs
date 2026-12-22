import { readFile, writeFile } from 'node:fs/promises';

const USER_AGENT = 'daily-signal-and-silicon/1.0 (source-backed newsletter refresh)';
const now = new Date();
const cutoff = now.getTime() - 1000 * 60 * 60 * 24 * 21;

const rssSources = [
  ['TechCrunch', 'https://techcrunch.com/feed/'],
  ['The Verge', 'https://www.theverge.com/rss/index.xml'],
  ['Ars Technica', 'https://feeds.arstechnica.com/arstechnica/technology-lab'],
  ['Windows Central', 'https://www.windowscentral.com/feed'],
  ['The Register', 'https://www.theregister.com/headlines.atom'],
  ['MIT Technology Review', 'https://www.technologyreview.com/feed/'],
  ['Tom’s Hardware', 'https://www.tomshardware.com/feeds/all'],
];

const githubRepos = [
  'ggml-org/llama.cpp',
  'ollama/ollama',
  'microsoft/winget-cli',
  'microsoft/onnxruntime',
  'walidboulanouar/freefall',
  'colonelpanic8/freefall',
];

const topicRules = [
  { topic: 'GitHub watch', category: 'github', terms: [] },
  { topic: 'AI models', category: 'models', terms: ['model', 'llm', 'mistral', 'llama', 'deepseek', 'open weight', 'open-weight', 'gemma', 'qwen', 'gpt'] },
  { topic: 'Local AI', category: 'local', terms: ['local ai', 'ollama', 'llama.cpp', 'lm studio', 'quantiz', 'inference', 'on-device', 'on device', 'open source ai'] },
  { topic: 'Laptop & GPU', category: 'laptop', terms: ['nvidia', 'geforce', 'rtx', 'cuda', 'gpu', 'amd', 'radeon', 'driver', 'laptop', 'ryzen'] },
  { topic: 'Windows & tools', category: 'windows', terms: ['windows', 'microsoft', 'winget', 'wsl', 'visual studio', 'directx', 'powershell', 'nvidia app'] },
];

function decode(value = '') {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/\s+/g, ' ').trim();
}

function tag(block, name) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return match ? decode(match[1]) : '';
}

function linkFrom(block) {
  const atom = block.match(/<link[^>]+href=["']([^"']+)["']/i);
  if (atom) return atom[1];
  return tag(block, 'link') || tag(block, 'guid');
}

function dateFrom(block) {
  const raw = tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated') || tag(block, 'dc:date');
  const parsed = raw ? new Date(raw) : null;
  return parsed && !Number.isNaN(parsed.valueOf()) ? parsed : null;
}

function dateLabel(date) {
  if (!date) return 'recent';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Toronto' }).format(date);
}

function categoriesFor(text) {
  const haystack = text.toLowerCase();
  return topicRules.filter((rule) => rule.terms.some((term) => haystack.includes(term))).map((rule) => rule.category);
}

function relevanceFor(categories, title) {
  if (categories.includes('github')) return 'Check the owner, operating-system support, model/API requirements, and release notes before running it.';
  if (categories.includes('laptop')) return 'Relevant to your RTX 5070 Laptop and Windows setup; verify driver and VRAM requirements before changing anything.';
  if (categories.includes('local')) return 'Worth checking for local-model work, but confirm quantization, VRAM, RAM, and runtime support for your laptop.';
  if (categories.includes('windows')) return 'Relevant to Windows tools and workflows; use the official release or support page before installing.';
  if (title.toLowerCase().includes('model')) return 'Compare the model size and runtime requirements with your 8 GB laptop GPU before downloading.';
  return 'Relevant technology coverage for a local-AI and Windows/NVIDIA workflow.';
}

async function fetchText(url, headers = {}) {
  const response = await fetch(url, { headers: { 'user-agent': USER_AGENT, ...headers } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

function parseFeed(source, xml) {
  const blocks = [...xml.matchAll(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi)].map((match) => match[0]);
  return blocks.map((block) => {
    const title = tag(block, 'title');
    const url = linkFrom(block);
    const summary = tag(block, 'description') || tag(block, 'summary') || tag(block, 'content:encoded') || title;
    const date = dateFrom(block);
    return { title, url, summary, date, source, sourceType: 'outlet' };
  }).filter((item) => item.title && /^https?:\/\//i.test(item.url));
}

async function loadOutletStories() {
  const results = [];
  for (const [source, url] of rssSources) {
    try {
      const xml = await fetchText(url);
      results.push(...parseFeed(source, xml));
    } catch (error) {
      console.warn(`Skipping ${source}: ${error.message}`);
    }
  }
  return results;
}

async function loadGithubStories() {
  const results = [];
  for (const repo of githubRepos) {
    try {
      const releases = JSON.parse(await fetchText(`https://api.github.com/repos/${repo}/releases?per_page=3`, { accept: 'application/vnd.github+json' }));
      const release = Array.isArray(releases) ? releases.find((item) => !item.draft && !item.prerelease) : null;
      if (release) {
        results.push({
          title: `${repo} released ${release.name || release.tag_name}`,
          url: release.html_url,
          summary: decode(release.body || `GitHub release ${release.tag_name} for ${repo}.`),
          date: new Date(release.published_at || release.created_at),
          source: 'GitHub Releases',
          sourceType: 'github',
          githubRepo: repo,
        });
      } else {
        const project = JSON.parse(await fetchText(`https://api.github.com/repos/${repo}`, { accept: 'application/vnd.github+json' }));
        results.push({
          title: `${repo} is being watched for new releases and major updates`,
          url: project.html_url,
          summary: decode(project.description || `GitHub repository ${repo}.`),
          date: new Date(project.pushed_at || project.updated_at),
          source: 'GitHub',
          sourceType: 'github',
          githubRepo: repo,
        });
      }
    } catch (error) {
      console.warn(`Skipping GitHub/${repo}: ${error.message}`);
    }
  }
  return results;
}

function normalizeStory(item) {
  const title = item.title.replace(/\s+/g, ' ').trim();
  const rawSummary = item.summary.replace(/\s+/g, ' ').trim();
  const summary = rawSummary.length > 360 ? `${rawSummary.slice(0, 357).replace(/\s+\S*$/, '')}…` : rawSummary;
  const text = `${title} ${summary} ${item.githubRepo || ''}`;
  const excludedTerms = ['bluetooth speaker', 'desktop accessory', 'biologist', 'shark genes', 'autoimmune diseases'];
  if (excludedTerms.some((term) => text.toLowerCase().includes(term))) return null;
  const categories = item.sourceType === 'github' ? ['github', ...categoriesFor(text).filter((category) => category !== 'github')].slice(0, 3) : categoriesFor(text).slice(0, 3);
  if (!categories.length) return null;
  const date = item.date instanceof Date ? item.date : new Date(item.date);
  return {
    topic: topicRules.find((rule) => categories.includes(rule.category))?.topic || 'Technology',
    source: item.source,
    date: dateLabel(date),
    title,
    summary,
    relevance: relevanceFor(categories, title),
    url: item.url,
    categories,
    sourceType: item.sourceType,
    publishedAt: Number.isNaN(date.valueOf()) ? null : date.toISOString(),
    timestamp: Number.isNaN(date.valueOf()) ? 0 : date.valueOf(),
  };
}

async function readSeed() {
  try {
    return JSON.parse(await readFile('news.json', 'utf8'));
  } catch {
    return { generatedAt: now.toISOString(), stories: [] };
  }
}

const [outletStories, githubStories] = await Promise.all([loadOutletStories(), loadGithubStories()]);
const candidates = [...outletStories, ...githubStories]
  .filter((item) => !item.date || item.date.valueOf() >= cutoff)
  .map(normalizeStory)
  .filter(Boolean)
  .sort((a, b) => b.timestamp - a.timestamp);

const unique = [];
const seen = new Set();
for (const item of candidates) {
  const key = item.url.split('#')[0];
  if (seen.has(key)) continue;
  seen.add(key);
  unique.push(item);
}

const seed = await readSeed();
const stories = unique.length >= 4 ? unique.slice(0, 24) : seed.stories;
const payload = {
  generatedAt: now.toISOString(),
  stories: stories.map(({ timestamp, ...story }) => story),
};
await writeFile('news.json', `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(`Wrote ${payload.stories.length} source-backed stories at ${payload.generatedAt}.`);

