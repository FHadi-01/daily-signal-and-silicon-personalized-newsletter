const buttons = document.querySelectorAll('.topic-button');
const feed = document.querySelector('.news-feed');
const count = document.getElementById('story-count');
const updated = document.getElementById('feed-updated');
let activeFilter = 'all';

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
          <h2><a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(story.title || 'Untitled story')}</a></h2>
          <p>${escapeHtml(story.summary || '')}</p>
          <div class="relevance"><strong>For your setup</strong><span>${escapeHtml(story.relevance || 'Relevant to your saved technology profile.')}</span></div>
        </div>
        <a class="source-link" href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${sourceLinkLabel}</a>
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

buttons.forEach((button) => button.addEventListener('click', () => applyFilter(button.dataset.filter)));

async function loadLatestFeed() {
  try {
    const response = await fetch(`news.json?cacheBust=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`news.json returned ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.stories) || payload.stories.length === 0) throw new Error('No stories in news.json');
    renderStories(payload.stories);
    applyFilter(activeFilter);
    const timestamp = payload.generatedAt ? new Date(payload.generatedAt) : null;
    const label = timestamp && !Number.isNaN(timestamp.valueOf())
      ? `Updated automatically ${new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)} ET.`
      : 'Updated automatically from source-backed feeds.';
    updated.textContent = label;
  } catch (error) {
    updated.textContent = 'Showing the last verified edition; the next hourly refresh will retry.';
    console.warn('Could not load the latest feed; keeping the embedded verified edition.', error);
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

