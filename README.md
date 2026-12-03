<!-- README.md -->
# Tidewire

Tidewire is a news reader with one official Newsroom. It shows live news from public outlets, and the Newsroom publishes reports by IzTiger321 and friends with a Malaysia date, media links and a source line.

## Structure

- `index.html`: the whole web app (HTML, CSS and JavaScript in one file).
- `api/feeds.js`: fetches allow-listed news feeds and returns normalised items.
- `api/article.js`: extracts readable paragraphs from allow-listed publisher pages.
- `api/img.js`: proxies remote images without storing them.

## Deploy

The repository is connected to the Vercel project `tidewire`. Pushing to `main` deploys to production. The API functions run on Vercel as serverless functions; there are no dependencies to install.

## Security

- Never commit secrets: service-role keys, database passwords, OAuth client secrets, Vercel or GitHub tokens, or Android signing keys.
- The Supabase anon key in `index.html` is public by design. Row-level security protects the data.
- Newsroom posting is limited by the database, not by the app. Author accounts are stored in the database only.
- OAuth client secrets for Google and Discord are configured in the Supabase dashboard.

## Android (APK)

The APK release will wrap the same web build with Capacitor in a separate `android/` folder. Signing keys are read from a local `keystore.properties` file or CI secrets and are never committed.
