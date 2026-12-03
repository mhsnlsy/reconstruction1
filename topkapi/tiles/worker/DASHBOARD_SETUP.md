# Topkapı Tile Scanner — Cloudflare setup

## Already created

- Worker: `topkapi-tile-api`
- R2: `topkapi-heritage-library` (private)
- D1: `topkapi-tile-catalog`
- D1 ID: `023153ad-7328-45cf-b1a6-eeecc611a7aa`
- D1 records: one first catalogue panel and its source citations
- R2 objects: the private Photo 66 reference image and JSON manifest

## 1. Create the Vectorize index

The scanner uses Google EmbeddingGemma 2, a multimodal model that embeds images and text into the same 768-dimensional vector space. The Vectorize index must therefore be created at **768 dimensions** with the **cosine** metric. These settings cannot be changed after index creation.

Cloudflare's current Vectorize create-index guide documents the Wrangler CLI flow. On your Mac:

1. Open **Terminal**.
2. Run:

```bash
npx wrangler@latest login
```

3. A browser window opens. Sign in to Cloudflare and approve Wrangler access.
4. Back in Terminal, run:

```bash
npx wrangler@latest vectorize create topkapi-tile-visual-index --dimensions=768 --metric=cosine
```

Expected index name: `topkapi-tile-visual-index`.

No API token needs to be created or pasted into the repository. Wrangler's browser login authorizes the CLI.

## 2. Add Workers AI binding

In Cloudflare Dashboard:

1. Open **Workers & Pages** → `topkapi-tile-api`.
2. Open **Settings** → **Bindings**.
3. Choose **Add binding** → **Workers AI**.
4. Variable name: `AI`.
5. Add the binding.

The Worker calls `@cf/google/embeddinggemma-2`.

## 3. Add Vectorize binding

On the same **Bindings** page:

1. Choose **Add binding** → **Vectorize**.
2. Variable name: `VECTORIZE`.
3. Select index: `topkapi-tile-visual-index`.
4. Add the binding.

The already configured `DB` and `PRIVATE_LIBRARY` bindings must remain in place.

## 4. Add the curator secret

The reference-index route is protected by a Worker secret.

1. Open **Settings** → **Variables and Secrets**.
2. Add a **Secret** (not a plain text variable).
3. Name it `ADMIN_TOKEN`.
4. Generate a long, unique value in your password manager. Do not reuse your Cloudflare password.
5. Save.

Do not send the token in chat or commit it to GitHub. The curator page will ask for it when indexing a reference.

## 5. Deploy the updated Worker code

Open the latest Worker code from:

`topkapi/tiles/worker/src/index.js`

Replace the Worker editor contents with that complete file and deploy. Confirm the latest version is the one being edited. Keep all four bindings and the `ADMIN_TOKEN` secret on the Production environment.

## 6. Index the first private reference image

After the Worker has deployed with all bindings:

1. Open `https://mhsnlsy.github.io/reconstruction1/topkapi/tiles/curator.html`.
2. Keep the default asset ID `ASSET-TPH-KAM-066-REF-01`.
3. Enter the `ADMIN_TOKEN` value into the password field.
4. Click **Create private visual index**.

The Worker reads the private R2 object, generates the embedding, inserts the vector into Vectorize and writes its vector ID into D1. The visitor image is not stored.

## 7. Health check

Open:

`https://topkapi-tile-api.muhsin-ulusoy.workers.dev/api/health`

Expected after indexing:

- `databaseConnected: true`
- `privateLibraryBindingPresent: true`
- `aiBindingPresent: true`
- `vectorIndexBindingPresent: true`
- `referenceVectorsIndexed: 1`
- `candidateSearchReady: true`
- `automaticRecognitionReady: false`

Automatic recognition remains false until the reference library has enough varied photographs and match thresholds have been tested.

## 8. Scan test

Open the scanner page, allow camera access or choose a tile photograph, then choose **Find candidates**. The API returns the nearest image candidates and similarity scores. A score is not a confidence percentage. One reference image is only a plumbing test, not an accuracy test.

## Privacy and release safeguards

- Keep the R2 bucket private.
- Only private R2 reference assets can be indexed through the curator route.
- Visitor scan photos are embedded in memory and are not retained in R2 or D1.
- The public `/api/catalogue` endpoint exposes only records marked `approved`.
- The scanner must display similarity results as candidates until calibration tests establish reliable thresholds.
- Before a public launch, configure rate limiting / abuse protection on `POST /api/scan`.
