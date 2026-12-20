function toggleRandom() {
  const input = document.querySelector("#posts-search");
  const terms = input.value
    .split(",")
    .map(function (s) {
      return s.trim();
    })
    .filter(function (s) {
      return s !== "" && !s.startsWith("sort:");
    });
  if (!hasRandomTerm(input.value)) {
    terms.push("sort:random");
  }
  input.value = terms.join(", ");
  htmx.trigger(document.querySelector(".posts-controls"), "submit");
}

function hasRandomTerm(value) {
  return (
    value
      .split(",")
      .map(function (s) {
        return s.trim();
      })
      .indexOf("sort:random") >= 0
  );
}

function updateRandomButton() {
  const input = document.querySelector("#posts-search");
  const btn = document.querySelector("#btn-random");
  if (hasRandomTerm(input.value)) {
    btn.classList.add("btn-primary");
  } else {
    btn.classList.remove("btn-primary");
  }
}
updateRandomButton();

function cycleTagFilter(btn) {
  const tags = JSON.parse(btn.dataset.tags);
  const input = document.querySelector("#posts-search");
  const terms = input.value
    .split(",")
    .map(function (s) {
      return s.trim();
    })
    .filter(function (s) {
      return s !== "";
    });

  let activeIndex = -1;
  for (let i = 0; i < tags.length; i++) {
    const idx = terms.indexOf(tags[i]);
    if (idx >= 0) {
      activeIndex = i;
      terms.splice(idx, 1);
      break;
    }
  }

  if (activeIndex === -1) {
    terms.push(tags[0]);
  } else if (activeIndex < tags.length - 1) {
    terms.push(tags[activeIndex + 1]);
  }

  input.value = terms.join(", ");
  htmx.trigger(document.querySelector(".posts-controls"), "submit");
  updateTagFilterButtons();
}

function updateTagFilterButtons() {
  const input = document.querySelector("#posts-search");
  const terms = input.value.split(",").map(function (s) {
    return s.trim();
  });
  const btns = document.querySelectorAll(".tag-filter-btn");
  for (let i = 0; i < btns.length; i++) {
    const btnTags = JSON.parse(btns[i].dataset.tags);
    let active = false;
    for (let j = 0; j < btnTags.length; j++) {
      if (terms.indexOf(btnTags[j]) >= 0) {
        active = true;
        break;
      }
    }
    if (active) {
      btns[i].classList.add("btn-primary");
    } else {
      btns[i].classList.remove("btn-primary");
    }
  }
}
updateTagFilterButtons();

document.querySelector("#btn-random").addEventListener("click", toggleRandom);

document.querySelectorAll(".tag-filter-btn").forEach(function (btn) {
  btn.addEventListener("click", function () {
    cycleTagFilter(this);
  });
});

// Update random/filter buttons on input
document.querySelector("#posts-search").addEventListener("input", function () {
  updateRandomButton();
  updateTagFilterButtons();
});

// Extract last comma-separated term for autocomplete query
document
  .querySelector("#posts-search")
  .addEventListener("htmx:config:request", function (e) {
    const value = this.value;
    const lastComma = value.lastIndexOf(",");
    const lastTerm = (
      lastComma >= 0 ? value.slice(lastComma + 1) : value
    ).trim();
    e.detail.ctx.request.body.set("q", lastTerm);
  });

// Handle autocomplete selection: replace last term
document.addEventListener("ac-select", function (e) {
  const search = document.querySelector("#posts-search");
  if (e.target !== search) return;
  const v = e.detail.originalValue;
  const lastComma = v.lastIndexOf(",");
  search.value =
    (lastComma >= 0 ? v.slice(0, lastComma + 1) + " " : "") + e.detail.value;
});
