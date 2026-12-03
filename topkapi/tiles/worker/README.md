# Tile Scanner API worker

This Worker scaffold is separate from the static GitHub Pages frontend. It does not yet perform image recognition or store visitor photos.

## Create resources

Run these from a local terminal after installing Node.js:

```bash
npm install --global wrangler
wrangler login
wrangler r2 bucket create topkapi-heritage-library
wrangler d1 create topkapi-tile-catalog
```

Cloudflare returns a D1 database ID. Copy `wrangler.toml.example` to `wrangler.toml`, replace `REPLACE_WITH_D1_DATABASE_ID`, and keep the R2 bucket name unchanged.

## Initialise the database and deploy

From this `worker/` directory:

```bash
wrangler d1 execute topkapi-tile-catalog --remote --file=./schema.sql
wrangler d1 execute topkapi-tile-catalog --remote --file=./seed.sql
wrangler deploy
```

After deployment, check:

```
https://<your-worker-subdomain>/api/health
```

Expected health output reports whether D1 and R2 bindings are present. `automaticRecognitionReady` intentionally remains false.

## Endpoints

- `GET /api/health` — binding and service status.
- `GET /api/catalogue` — approved records only.
- `GET /api/records/:id` — an approved record and its citations.
- `POST /api/scan` — returns HTTP 501 until the image index and validated matching model are ready.

The seeded panel remains `draft`, so it is not exposed through the public catalogue endpoint until a curator approves it. Do not change its status merely to make it appear; review image rights, record accuracy and reference-photo linkage first.

## Security

- The R2 bucket is private and is not served directly to the browser.
- No R2 credentials, API tokens or private source URLs belong in the frontend or Git repository.
- The Worker currently accepts the GitHub Pages origin only.
- Visitor images are not uploaded or retained by this prototype.
