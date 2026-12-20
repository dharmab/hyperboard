(function () {
  const input = document.querySelector("#tags-search");
  const tbody = document.querySelector("#tags-table tbody");
  function filterRows() {
    const q = input.value.toLowerCase();
    const rows = tbody.querySelectorAll("tr");
    rows.forEach(function (row) {
      const name = row.cells[0].dataset.value.toLowerCase();
      row.style.display = name.includes(q) ? "" : "none";
    });
  }
  input.addEventListener("input", filterRows);
  input.addEventListener("ac-select", function (e) {
    input.value = e.detail.value;
    filterRows();
  });
})();
