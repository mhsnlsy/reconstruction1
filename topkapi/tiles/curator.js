
const createIndexButton = document.querySelector("#create-vector-index");
const createIndexResult = document.querySelector("#vector-index-result");

createIndexButton.addEventListener("click", async () => {
  const tokenField = document.querySelector("#vectorize-api-token");
  const accountId = document.querySelector("#account-id").value.trim();
  const token = tokenField.value.trim();
  if (!accountId || !/^[a-f0-9]{32}$/i.test(accountId) || !token) {
    createIndexResult.hidden = false;
    createIndexResult.textContent = "Enter a valid 32-character Cloudflare Account ID and the temporary Vectorize Write API token.";
    return;
  }

  createIndexButton.disabled = true;
  createIndexButton.textContent = "Creating index…";
  createIndexResult.hidden = false;
  createIndexResult.textContent = "Sending the one-time creation request to your Topkapı Worker.";
  try {
    const response = await fetch(API_BASE + "/api/admin/create-index", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
        "X-Cloudflare-Account-ID": accountId
      },
      body: JSON.stringify({})
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      const detail = payload.messages?.join("\\n") || payload.detail || payload.message || payload.error || ("HTTP " + response.status);
      throw new Error(detail);
    }
    createIndexResult.textContent = [
      "Vectorize index created successfully.",
      "Name: " + payload.indexName,
      "Dimensions: " + payload.dimensions,
      "Metric: " + payload.metric,
      "Next: return to Worker Settings → Bindings and add a Vectorize binding named VECTORIZE."
    ].join("\\n");
  } catch (error) {
    createIndexResult.textContent = "Index creation failed: " + error.message;
  } finally {
    tokenField.value = "";
    createIndexButton.disabled = false;
    createIndexButton.textContent = "Create Vectorize index";
  }
});

const API_BASE = "https://topkapi-tile-api.muhsin-ulusoy.workers.dev";
const button = document.querySelector("#index-reference");
const result = document.querySelector("#result");

button.addEventListener("click", async () => {
  const token = document.querySelector("#admin-token").value.trim();
  const assetId = document.querySelector("#asset-id").value.trim();
  if (!token || !assetId) {
    result.hidden = false;
    result.textContent = "Enter both the curator token and a reference asset ID.";
    return;
  }
  button.disabled = true;
  button.textContent = "Indexing reference…";
  result.hidden = false;
  result.textContent = "Reading the private R2 object and generating its visual embedding.";
  try {
    const response = await fetch(API_BASE + "/api/admin/index-reference", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify({ assetId })
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.detail || payload.message || payload.error || ("HTTP " + response.status));
    result.textContent = [
      "Reference indexed successfully.",
      "Asset: " + payload.assetId,
      "Catalogue record: " + payload.recordId,
      "Vector ID: " + payload.vectorId,
      "Dimensions: " + payload.dimensions,
      "Model: " + payload.model,
      payload.mutationId ? "Vectorize mutation: " + payload.mutationId : ""
    ].filter(Boolean).join("\n");
    document.querySelector("#admin-token").value = "";
  } catch (error) {
    result.textContent = "Indexing failed: " + error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Create private visual index";
  }
});