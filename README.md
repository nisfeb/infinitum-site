# Infinitum Systems (`infinitum.systems`)

Public static marketing website for [infinitum.systems](https://infinitum.systems).

## Structure

- `public/index.html` — Landing page markup (strict CSP compatible; no inline scripts or inline styles)
- `public/styles.css` — Page styles
- `public/app.js` — WebGL shaders, interactive 3D topology transition, and live availability pill hydration via `https://join.infinitum.systems/api/public-status`
- `public/favicon.svg` — Site icon
- `scripts/check.mjs` — Zero-dependency CI validator (HTML/JS syntax, CSP hygiene, anchors, local assets, and outbound links)

## Local Development

```bash
npm run check
npm run dev
```

Open `http://127.0.0.1:8080`.

## Deployment

Merging a pull request into `master` triggers `.github/workflows/deploy.yml`, which runs validation and syncs `public/` to the edge Caddy server via SSH/rsync.

Required repository secrets:
- `DEPLOY_HOST` — Server IP or hostname
- `DEPLOY_USER` — Restricted deploy user (e.g. `infinitum-site-deploy`)
- `DEPLOY_SSH_KEY` — Private SSH key for the deploy user
- `DEPLOY_HOST_KEY` — Pinned `ssh-keyscan` entry for `DEPLOY_HOST`
- `DEPLOY_PATH` — Target static root (default `/var/www/infinitum-site`)
