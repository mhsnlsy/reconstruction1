# Tile Scanner API Worker

Cloudflare Worker API for the Topkapı Palace tile scanner.

## Production resources

The checked-in `wrangler.toml` connects the Worker to the existing resources:

- Workers AI binding: `AI`
- Private R2 bucket: `topkapi-heritage-library`
- D1 database: `topkapi-tile-catalog`
- Vectorize index: `topkapi-tile-visual-index`

Do not put API tokens or the curator `ADMIN_TOKEN` in this repository. Existing Worker secrets remain managed in Cloudflare.

## Visitor analysis

`POST /api/analyze` accepts:

```json
{
  "imageDataUrl": "data:image/jpeg;base64,...",
  "candidateRecordIds": ["TPH-KAM-066"]
}
```

The endpoint sends the photograph to the Cloudflare Workers AI vision model `@cf/qwen/qwen3.8-27b`. It can also retrieve matching candidate metadata and relevant private page-text extracts from D1. These are internal context only.

The visitor receives exactly three fields:

- `period`
- `motifs`
- `material`

The endpoint does not write the visitor photograph to R2 or D1. The browser must tell the visitor that the photograph is transmitted to the analysis service. A material/body recipe must never be inferred from colour alone; when the exact body composition is not documented for a convincingly matched object, the response must say that it cannot be determined from the photograph.

## Other endpoints

- `GET /api/health` — bindings and service readiness.
- `GET /api/catalogue` — approved catalogue metadata.
- `GET /api/records/:id` — an approved record and its citations.
- `POST /api/match` — local MobileCLIP embedding comparison against the private visual index.
- `POST /api/analyze` — period, motif and material interpretation.

Private PDFs and page text remain in R2/D1. Public visitor responses must not expose source titles, PDF page numbers, internal excerpts, similarity values or confidence percentages.

## Deployment

GitHub Actions deploys this Worker when files under this directory change. The repository must contain these GitHub Actions secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

The workflow checks JavaScript syntax before calling Wrangler. To deploy manually from this directory, run `npx wrangler deploy`.
