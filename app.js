const buttons = document.querySelectorAll('.topic-button');
const feed = document.querySelector('.news-feed');
const count = document.getElementById('story-count');
const updated = document.getElementById('feed-updated');
const recommendationList = document.getElementById('recommendation-list');
const recommendationNote = document.getElementById('recommendation-note');
const clearHistoryButton = document.getElementById('clear-history');
const historyKey = 'daily-signal-silicon-reading-history-v1';
const maxHistory = 40;
let activeFilter = 'all';
let allStories = [];
let lastGeneratedAt = '';
let feedRequestInFlight = false;

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '#';
  } catch {
    return '#';
  }
}

function storyTime(story) {
  const value = story.publishedAt || story.date;
  const time = Date.parse(value || '');
  return Number.isNaN(time) ? 0 : time;
}

function getHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(historyKey) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(historyKey, JSON.stringify(history.slice(-maxHistory)));
  } catch {
    // Personalization is optional; the news feed still works if storage is blocked.
  }
}

function renderStories(stories) {
  feed.innerHTML = stories.map((story, index) => {
    const url = safeUrl(story.url);
    const categories = Array.isArray(story.categories) ? story.categories.join(' ') : 'all';
    const sourceLinkLabel = story.sourceType === 'github' ? 'Repository ↗' : 'Source ↗';
    return `
      <article class="news-item" data-category="${escapeHtml(categories)}">
        <div class="news-number">${String(index + 1).padStart(2, '0')}</div>
        <div class="news-body">
          <div class="news-meta"><span class="topic-label">${escapeHtml(story.topic || 'Technology')}</span><span>${escapeHtml(story.source || 'Source')} · ${escapeHtml(story.date || '')}</span></div>
          <h2><a data-story-url="${escapeHtml(url)}" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(story.title || 'Untitled story')}</a></h2>
          <p>${escapeHtml(story.summary || '')}</p>
          <div class="relevance"><strong>For your setup</strong><span>${escapeHtml(story.relevance || 'Relevant to your saved technology profile.')}</span></div>
        </div>
        <a class="source-link" data-story-url="${escapeHtml(url)}" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${sourceLinkLabel}</a>
      </article>`;
  }).join('');
}

function applyFilter(filter) {
  let visible = 0;
  activeFilter = filter;
  const stories = document.querySelectorAll('.news-item');
  stories.forEach((story) => {
    const categories = story.dataset.category.split(' ');
    const show = filter === 'all' || categories.includes(filter);
    story.classList.toggle('is-hidden', !show);
    if (show) visible += 1;
  });

  buttons.forEach((button) => button.classList.toggle('active', button.dataset.filter === filter));
  count.textContent = `${visible} ${visible === 1 ? 'story' : 'stories'}`;
}

function recordClick(story) {
  if (!story?.url) return;
  const history = getHistory().filter((entry) => entry.url !== story.url);
  history.push({
    url: story.url,
    categories: story.categories || [],
    source: story.source || '',
    title: story.title || '',
    clickedAt: new Date().toISOString(),
  });
  saveHistory(history);
  renderRecommendations();
}

function renderRecommendations() {
  if (!allStories.length) return;

  const history = getHistory();
  const clickedUrls = new Set(history.map((entry) => entry.url));
  const categoryScores = {};
  const sourceScores = {};
  history.forEach((entry) => {
    const ageHours = Math.max(0, (Date.now() - Date.parse(entry.clickedAt || '')) / 3600000);
    const weight = 1 + 5 * Math.exp(-ageHours / (24 * 21));
    (entry.categories || []).forEach((category) => {
      categoryScores[category] = (categoryScores[category] || 0) + weight;
    });
    if (entry.source) sourceScores[entry.source] = (sourceScores[entry.source] || 0) + weight;
  });

  const scored = allStories.map((story) => {
    const categoryScore = (story.categories || []).reduce((sum, category) => sum + (categoryScores[category] || 0), 0);
    const sourceScore = sourceScores[story.source] || 0;
    const freshnessScore = storyTime(story) / 864000000;
    return { story, score: categoryScore * 7 + sourceScore * 3 + freshnessScore };
  });

  let picks = scored
    .filter(({ story }) => !clickedUrls.has(story.url))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ story }) => story);

  if (picks.length === 0) picks = allStories.slice(0, 4);

  const topCategory = Object.entries(categoryScores).sort((a, b) => b[1] - a[1])[0]?.[0];
  const categoryLabels = { models: 'AI models', local: 'Local AI', laptop: 'Laptop & GPU', windows: 'Windows & tools', github: 'GitHub projects' };
  if (history.length && topCategory) {
    recommendationNote.textContent = `Prioritized from your ${categoryLabels[topCategory] || topCategory} reading history on this device.`;
  } else if (history.length) {
    recommendationNote.textContent = 'Prioritized from the stories you have opened on this device.';
  } else {
    recommendationNote.textContent = 'Open a story to train your private reading profile.';
  }

  recommendationList.innerHTML = picks.map((story, index) => {
    const url = safeUrl(story.url);
    return `
      <article class="recommendation-item">
        <div class="recommendation-number">${String(index + 1).padStart(2, '0')}</div>
        <div>
          <div class="recommendation-meta">${escapeHtml(story.topic || 'Technology')} · ${escapeHtml(story.source || 'Source')} · ${escapeHtml(story.date || '')}</div>
          <h3><a data-story-url="${escapeHtml(url)}" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(story.title || 'Untitled story')}</a></h3>
        </div>
      </article>`;
  }).join('');
}

buttons.forEach((button) => button.addEventListener('click', () => applyFilter(button.dataset.filter)));

document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[data-story-url]');
  if (!link) return;
  const story = allStories.find((item) => safeUrl(item.url) === link.dataset.storyUrl);
  if (story) recordClick(story);
});

clearHistoryButton.addEventListener('click', () => {
  try {
    localStorage.removeItem(historyKey);
  } catch {
    // Ignore storage errors and keep the feed usable.
  }
  renderRecommendations();
});

async function loadLatestFeed() {
  if (feedRequestInFlight) return;
  feedRequestInFlight = true;
  try {
    const response = await fetch(`news.json?cacheBust=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`news.json returned ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.stories) || payload.stories.length === 0) throw new Error('No stories in news.json');
    if (payload.generatedAt && payload.generatedAt === lastGeneratedAt) return;
    lastGeneratedAt = payload.generatedAt || '';
    allStories = payload.stories.slice().sort((a, b) => storyTime(b) - storyTime(a));
    renderStories(allStories);
    applyFilter(activeFilter);
    renderRecommendations();
    const timestamp = payload.generatedAt ? new Date(payload.generatedAt) : null;
    const label = timestamp && !Number.isNaN(timestamp.valueOf())
      ? `Updated automatically ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)} ET · checks every 5 minutes while open.`
      : 'Updated automatically from source-backed feeds.';
    updated.textContent = label;
  } catch (error) {
    updated.textContent = 'Showing the last verified edition; the next hourly refresh will retry.';
    recommendationList.innerHTML = '<p class="recommendation-empty">Recommendations will appear when the latest feed is available.</p>';
    console.warn('Could not load the latest feed; keeping the embedded verified edition.', error);
  } finally {
    feedRequestInFlight = false;
  }
}

const today = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Toronto',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
}).format(new Date());
document.getElementById('edition-date').textContent = today;
loadLatestFeed();
window.setInterval(() => {
  if (!document.hidden) loadLatestFeed();
}, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) loadLatestFeed();
});

