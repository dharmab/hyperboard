(function () {
  const tables = document.querySelectorAll("table.data-table");
  tables.forEach(function (table) {
    const headers = table.querySelectorAll("th.sortable");
    headers.forEach(function (th) {
      th.style.cursor = "pointer";
      th.addEventListener("click", function () {
        const col = th.cellIndex;
        const type = th.dataset.type;
        const wasUnsorted =
          !th.classList.contains("sorted-asc") &&
          !th.classList.contains("sorted-desc");
        let asc;
        if (wasUnsorted) {
          asc = type !== "number";
        } else {
          asc = !th.classList.contains("sorted-asc");
        }
        headers.forEach(function (h) {
          h.classList.remove("sorted-asc", "sorted-desc");
        });
        th.classList.add(asc ? "sorted-asc" : "sorted-desc");
        const tbody = table.querySelector("tbody");
        const rows = Array.from(tbody.querySelectorAll("tr"));
        rows.sort(function (a, b) {
          const av = a.cells[col].dataset.value;
          const bv = b.cells[col].dataset.value;
          let cmp;
          if (type === "number") {
            cmp = Number(av) - Number(bv);
          } else {
            cmp = av.localeCompare(bv, undefined, { sensitivity: "base" });
          }
          return asc ? cmp : -cmp;
        });
        rows.forEach(function (r) {
          tbody.append(r);
        });
      });
    });
  });
})();
