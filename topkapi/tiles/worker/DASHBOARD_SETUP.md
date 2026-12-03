# Dashboard deployment — Topkapı Tile API

This guide is for the Cloudflare Dashboard; no terminal or API token is required.

## Resources already created

- R2 bucket: `topkapi-heritage-library` (private; Public Access disabled).
- D1 database: `topkapi-tile-catalog`.
- D1 database ID: `023153ad-7328-45cf-b1a6-eeecc611a7aa`.
- D1 schema and initial seed are installed.
- First record: `TPH-KAM-066`.
- R2 object key: `reference-images/DUM-2015/TPH-KAM-066/DUM-2015-PDF107-photo66.jpg`.

## 1. Create the Worker

1. Open Cloudflare Dashboard → **Workers & Pages**.
2. Select **Create application** → **Create Worker**.
3. Name it exactly `topkapi-tile-api`.
4. Deploy the starter Worker.
5. Open the new Worker.

## 2. Add the D1 binding

1. Open the Worker’s **Bindings** tab.
2. Select **Add binding** → **D1 database**.
3. Variable name: `DB`.
4. Choose database: `topkapi-tile-catalog`.
5. Save.

## 3. Add the private R2 binding

1. In **Bindings**, select **Add binding** → **R2 bucket**.
2. Variable name: `PRIVATE_LIBRARY`.
3. Choose bucket: `topkapi-heritage-library`.
4. Save. Keep the bucket's Public Access disabled.

## 4. Add the allowed website origin

In the Worker’s **Settings** (or **Variables and Secrets**) add a text variable:

- Name: `ALLOWED_ORIGIN`
- Value: `https://mhsnlsy.github.io`

This is the origin of the GitHub Pages site. Do not add a trailing slash.

## 5. Paste the Worker code

1. Open **Edit Code**.
2. Replace the starter source with the complete contents of `src/index.js` in this folder.
3. Save and **Deploy**.

The code expects the binding names to be exactly `DB` and `PRIVATE_LIBRARY`. If a different variable name is used in Dashboard, the Worker will not find the resource.

## 6. Test

Open the deployed Worker's `workers.dev` URL and append:

`/api/health`

A successful response should report:

- `databaseBindingPresent: true`
- `privateLibraryBindingPresent: true`
- `databaseConnected: true`
- `tileRecordCount: 1`
- `firstReferenceAssetPresent: true`
- `automaticRecognitionReady: false`

The health endpoint checks R2 object presence without returning the private image.

Then test `/api/catalogue`. It may currently return zero published records because the first row remains `publication_status = 'draft'`. This is intentional; the research record must pass curation before publication.

## Security and privacy

- Do not enable public access on the R2 bucket.
- Do not create or share an R2 API token for this Dashboard setup.
- Do not paste account secrets into the repository or browser code.
- Visitor scans are not uploaded or retained by this prototype.
