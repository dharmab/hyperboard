(function () {
  // Confirm dialog for convert-to-alias form
  const convertForm = document.querySelector("#convert-to-alias-form");
  if (convertForm) {
    convertForm.addEventListener("submit", function (e) {
      if (!confirm(this.dataset.confirmMessage)) {
        e.preventDefault();
      }
    });
  }

  // HTMX config for tag suggestion autocomplete
  const convertInput = document.querySelector("#convert-target-input");
  if (convertInput) {
    convertInput.addEventListener("htmx:config:request", function (e) {
      e.detail.ctx.request.body.set("q", this.value);
    });
  }
})();
