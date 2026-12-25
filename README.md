# Infinitum Systems (`infinitum.systems`)

Public static marketing website for [infinitum.systems](https://infinitum.systems).

## Structure

- `public/index.html`: Landing page markup with interactive hero showcase, pricing comparison table, and FAQ (strict CSP compatible; no inline scripts or inline styles)
- `public/light2.css`: The site's default black-and-white theme, layered on `styles.css` by `/`, `/light2/`, and the legal pages. The checkout pages in the `infinitum-host` repo mirror its tokens in `src/web/views/layout.ts`
- `public/light2/index.html`: Same page as `/` with `variant=light2` attribution on its links, kept so existing `/light2` links keep working
- `public/light/index.html` & `public/light.css`: Parallel light-grayscale A/B marketing variant served at `/light` (coexists with `/`, strict CSP compatible, WCAG AA contrast, large accessible controls)
- `public/privacy.html` & `public/terms.html`: Managed-hosting Privacy Policy and Terms of Service
- `public/styles.css`: Page styles, animated background gradient wave, showcase mockup animations, and responsive rules
- `public/app.js`: Interactive hero showcase controller, WebGL shaders and 3D topology transition, Google Play badge activation, and live availability pill hydration via `https://join.infinitum.systems/api/public-status`
- `public/favicon.svg`: Site icon
- `public/assets/`: Official store badge SVGs (`badge-app-store.svg`, `badge-google-play.svg`) and synthetic AI-generated WebP persona profile pictures (`avatar-*.webp`, created specifically for the marketing showcase mockups with no real-person likeness or third-party stock license)
- `scripts/check.mjs`: Zero-dependency CI validator (HTML/JS syntax, CSP hygiene, anchors, local assets, and outbound links)
- `test/` & `tests/`: Node test runner suites covering copy/status pill, hero showcase animations, `/light` variant (`test/light-variant.test.mjs`), pricing/FAQ, and download badges

## Local Development

```bash
npm run check
npm test
npm run dev
```

Open `http://127.0.0.1:8080`.

## Download Links

- **iOS (App Store):** `https://apps.apple.com/app/id6789777641` (live App Store listing for Groundwire, `bundleId: io.nisfeb.talon`, verified via `https://itunes.apple.com/lookup?id=6789777641`, rendered in the hero with the official App Store badge `public/assets/badge-app-store.svg`).
- **Android APK & Google Play readiness:** Currently links to `https://github.com/nisfeb/talon/releases/latest` labeled as **Android APK**. The staged "Get it on Google Play" vector badge lives at `public/assets/badge-google-play.svg` (matching Google's web RGB palette; if replacing with a Partner Marketing Hub SVG export, convert any `<style>` or `style=` to `fill` attributes so strict CSP validation passes and match edge-to-edge height to the App Store badge). Once Google Play approval completes, set `GOOGLE_PLAY_URL` in `public/app.js` (one-line change) to swap the hero Android button to the official Google Play badge and update the downloads panel link without changing CI. If you later bake the Google Play badge into static `public/index.html` for no-JS visitors, update the Android APK assertions in `scripts/check.mjs` and `tests/downloads.test.mjs` at the same time.
- **Desktop (macOS, Windows, Linux):** `https://github.com/nisfeb/talon/releases/latest` (release assets embed version numbers in filenames such as `.dmg`, `.msi`, `.deb`, and `.AppImage`, so the static site links to the latest GitHub Release page rather than version-pinned asset URLs).
- **Lattice desktop app:** `https://github.com/nisfeb/lattice/releases/latest`.

## Deployment

Merging a pull request into `master` triggers `.github/workflows/deploy.yml`, which runs validation and syncs `public/` to the edge Caddy server via SSH/rsync.

Required repository secrets:
- `DEPLOY_HOST`: Server IP or hostname
- `DEPLOY_USER`: Restricted deploy user (e.g. `infinitum-site-deploy`)
- `DEPLOY_SSH_KEY`: Private SSH key for the deploy user
- `DEPLOY_HOST_KEY`: Pinned `ssh-keyscan` entry for `DEPLOY_HOST`
- `DEPLOY_PATH`: Target static root (default `/var/www/infinitum-site`)
