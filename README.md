# Daily Signal & Silicon

Personalized, source-backed technology newsletter for local AI, open models, Windows, NVIDIA hardware, and GitHub projects.

## How it stays current

- The site is deployed on Vercel.
- GitHub Actions runs [`scripts/update-news.mjs`](scripts/update-news.mjs) every hour and can also be run manually.
- The refresh reads recognized technology RSS/Atom feeds and GitHub repository/release APIs, keeps direct source links, and writes `news.json`.
- When `news.json` changes, the workflow commits it. Vercel's Git integration then redeploys the production site automatically.
- The page sorts coverage from newest to oldest, numbers it in that order, and shows personalized recommendations based on links opened on the current device.
- Reading history stays in browser `localStorage`; the “Clear history” control removes it.

The page keeps the last verified edition if a source is temporarily unavailable. It does not install software, change laptop settings, or recommend untrusted mirrors.

## License

MIT. See [LICENSE](LICENSE). This covers the code. The headlines and summaries in `news.json` belong to the publications they link to.
