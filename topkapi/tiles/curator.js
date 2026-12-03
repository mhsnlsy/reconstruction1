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