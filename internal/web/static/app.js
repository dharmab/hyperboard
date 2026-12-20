// Show error banner with message, auto-dismiss after 8 seconds
function showError(msg) {
  const banner = document.querySelector("#error-banner");
  banner.textContent = msg;
  banner.style.display = "";
  clearTimeout(banner.dismissTimeout);
  banner.dismissTimeout = setTimeout(function () {
    banner.style.display = "none";
  }, 8000);
}

// Handle HTMX HTTP error responses (4xx, 5xx)
document.body.addEventListener("htmx:response:error", function (e) {
  const ctx = e.detail.ctx;
  ctx.swap = "none";
  const msg = ctx.text || "Request failed: HTTP " + ctx.response.status;
  showError(msg.trim());
});

// Handle HTMX request and swap failures
document.body.addEventListener("htmx:error", function (e) {
  const error = e.detail.error;
  const msg = error && (error.message || String(error));
  showError(msg || "An unexpected error occurred");
});
