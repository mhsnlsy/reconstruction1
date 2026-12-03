# Topkapı Tile Scanner — Cloudflare setup (no terminal required)

## Already created

- Worker: `topkapi-tile-api`
- R2 bucket: `topkapi-heritage-library` (private)
- D1 database: `topkapi-tile-catalog`
- D1 ID: `023153ad-7328-45cf-b1a6-eeecc611a7aa`
- D1 schema and the first tile record are installed.
- First private reference photo and manifest are uploaded to R2.
- Worker bindings: `DB`, `PRIVATE_LIBRARY`, `AI`.

## 1. Create the Vectorize index without installing Node.js

Cloudflare's Create Vectorize Index API accepts a REST request authenticated with an API token that has `Vectorize Write` permission. This project includes a browser-only setup form that sends the request through your own Worker over HTTPS. You do not need Terminal, Node.js, Wrangler, or a token pasted into chat.

1. Open Cloudflare Dashboard.
2. Click your account/profile icon (top-right) → **My Profile**.
3. Open **API Tokens** → **Create Token** → **Create Custom Token**.
4. Give it a name such as `Topkapi Vectorize one-time setup`.
5. Add exactly one permission:
   - Scope: **Account**
   - Resource: **Vectorize**
   - Permission: **Write**
6. Under Account Resources, include only the account used by this Topkapı project.
7. Create the token and copy it. Cloudflare only shows the complete token at creation time.

Do not send this token to ChatGPT and do not commit it to GitHub.

8. Open the curator page:
   `https://mhsnlsy.github.io/reconstruction1/topkapi/tiles/curator.html`
9. In **Create the visual search index**, keep the Account ID pre-filled from your Cloudflare account screen.
10. Paste the temporary API token into the password field and click **Create Vectorize index**.

The browser sends the token to the Topkapı Worker over HTTPS only for this request. The Worker forwards it to the Cloudflare Vectorize API and does not store it. The index is created with these immutable settings:

- Name: `topkapi-tile-visual-index`
- Dimensions: `768`
- Metric: `cosine`

11. After success, return to Cloudflare → **My Profile → API Tokens** and delete/revoke the one-time setup token. The Vectorize index remains available; it does not need that token for normal Worker binding access.

## 2. Bind the new index to the Worker

1. Cloudflare Dashboard → **Workers & Pages** → `topkapi-tile-api`.
2. Open **Settings** → **Bindings** → **Add binding**.
3. Choose **Vectorize** / **Vectorize index**.
4. Variable name: `VECTORIZE`.
5. Select `topkapi-tile-visual-index`.
6. Add binding, then deploy the updated Worker.

Keep the existing `DB`, `PRIVATE_LIBRARY`, and `AI` bindings.

## 3. Index the first private reference image

The curator page also has a reference-indexing form. This uses the existing `ADMIN_TOKEN` curator secret. The user-facing step will be shown after the Vectorize binding is confirmed.

The Worker reads the source image from private R2, generates a multimodal embedding, adds the vector to Vectorize and stores the vector ID in D1. The image remains private.

## 4. Health check

Open:

`https://topkapi-tile-api.muhsin-ulusoy.workers.dev/api/health`

Expected after the Vectorize binding and reference indexing are ready:

- `databaseConnected: true`
- `privateLibraryBindingPresent: true`
- `aiBindingPresent: true`
- `vectorIndexBindingPresent: true`
- `referenceVectorsIndexed: 1`
- `candidateSearchReady: true`
- `automaticRecognitionReady: false`

Automatic recognition remains false until enough reference photographs are indexed and match thresholds have been calibrated.

## Privacy and release safeguards

- Keep R2 Public Access disabled.
- The temporary API token is used only for creating the Vectorize index; revoke it after successful creation.
- Never paste Cloudflare API tokens into ChatGPT or commit them to the repository.
- Visitor scan photos are embedded in memory and are not retained in R2 or D1.
- Results must be shown as visual-similarity candidates until calibration tests establish reliable thresholds.
- Before a public launch, configure rate limiting / abuse protection on `POST /api/scan`.