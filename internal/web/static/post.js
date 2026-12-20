// Note editor (only present when post has no note yet)
(function () {
  const addNoteBtn = document.querySelector("#btn-add-note");
  if (!addNoteBtn) return;

  addNoteBtn.addEventListener("click", function () {
    const container = document.querySelector("#post-note");
    const tpl = document.querySelector("#note-editor-tpl");
    container.innerHTML = tpl.innerHTML;
    htmx.process(container);
    container.querySelector("textarea").focus();
  });
})();

// Replace the thumbnail with the video frame that is currently displayed
(function () {
  const button = document.querySelector("#btn-thumbnail-from-frame");
  if (!button) return;
  const label = button.textContent;

  // Calls onDecoded once the browser has decoded the frame at the video's
  // current position, or onError if the video fails to load.
  function waitForDecodedFrame(video, onDecoded, onError) {
    function frameIsDecoded() {
      // HAVE_CURRENT_DATA means the browser has decoded the displayed frame.
      const hasCurrentData =
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
      const hasDimensions = video.videoWidth > 0;
      return hasCurrentData && hasDimensions && !video.seeking;
    }

    if (frameIsDecoded()) {
      onDecoded();
      return;
    }

    const progressEvents = ["loadeddata", "seeked", "canplay"];
    function removeListeners() {
      progressEvents.forEach(function (name) {
        video.removeEventListener(name, checkFrame);
      });
      video.removeEventListener("error", fail);
    }
    function checkFrame() {
      if (!frameIsDecoded()) return;
      removeListeners();
      onDecoded();
    }
    function fail() {
      removeListeners();
      onError();
    }
    progressEvents.forEach(function (name) {
      video.addEventListener(name, checkFrame);
    });
    video.addEventListener("error", fail);
    // With the default preload value, a browser may load only metadata until
    // playback starts, so no frame would ever be decoded.
    // https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video#preload
    video.preload = "auto";
  }

  function uploadFrame(video, postId) {
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);

    button.textContent = label;
    // PNG is lossless, so the server's WebP encoding is the only lossy step.
    canvas.toBlob(function (blob) {
      fetch("/posts/" + postId + "/thumbnail", {
        method: "PUT",
        headers: { "Content-Type": "image/png" },
        body: blob,
      })
        .then(function (resp) {
          if (resp.ok) {
            button.textContent = "Thumbnail Updated";
            setTimeout(function () {
              button.textContent = label;
            }, 2000);
            return;
          }
          return resp.text().then(function (text) {
            alert(text);
          });
        })
        .catch(function (err) {
          alert("Failed to replace thumbnail: " + err);
        })
        .finally(function () {
          button.disabled = false;
        });
    }, "image/png");
  }

  button.addEventListener("click", function () {
    const video = document.querySelector("#post-media video");
    const postId = document.querySelector("[data-post-id]").dataset.postId;
    button.disabled = true;
    button.textContent = "Loading Frame…";
    waitForDecodedFrame(
      video,
      function () {
        uploadFrame(video, postId);
      },
      function () {
        alert("Failed to load the video frame.");
        button.textContent = label;
        button.disabled = false;
      },
    );
  });
})();

// Tag autocomplete selection: click the Add button
document.addEventListener("ac-select", function (e) {
  const tagInput = document.querySelector("#tag-input");
  if (e.target === tagInput) {
    tagInput.closest(".post-tags-add").querySelector("button").click();
  }
});

// Clear the morph-preserved input after a successful tag submission
document.addEventListener("postTagsUpdated", function () {
  const tagInput = document.querySelector("#tag-input");
  if (tagInput) tagInput.value = "";
});

// Submit tag on Enter when no autocomplete item is active
document.addEventListener("keydown", function (e) {
  if (e.key !== "Enter") return;
  const tagInput = document.querySelector("#tag-input");
  if (!tagInput || e.target !== tagInput) return;
  if (document.querySelector(".ac-active")) return;
  if (!tagInput.value.trim()) return;
  e.preventDefault();
  tagInput.closest(".post-tags-add").querySelector("button").click();
});

// Keyboard shortcuts
(function () {
  function isInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    return (
      tag === "input" ||
      tag === "textarea" ||
      tag === "select" ||
      el.isContentEditable
    );
  }

  function getPostId() {
    const el = document.querySelector("[data-post-id]");
    return el ? el.dataset.postId : null;
  }

  document.addEventListener("keydown", function (e) {
    if (isInputFocused()) return;

    const postId = getPostId();
    if (!postId) return;

    // Arrow key navigation
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const el = document.querySelector("[data-created-at]");
      if (!el) return;
      const createdAt = el.dataset.createdAt;
      let search;
      if (e.key === "ArrowLeft") {
        search = "sort:created,order:asc,created_after:" + createdAt;
      } else {
        search = "sort:created,created_before:" + createdAt;
      }
      fetch("/search.json?limit=1&search=" + encodeURIComponent(search))
        .then(function (resp) {
          if (!resp.ok) return;
          return resp.json();
        })
        .then(function (data) {
          if (data && data.items && data.items.length > 0) {
            window.location.href = "/posts/" + data.items[0].id;
          }
        });
      return;
    }

    // Quick tag toggle with 'f'
    if (e.key === "f") {
      const tagsEl = document.querySelector(".post-tags");
      if (!tagsEl) return;
      const quickTag = tagsEl.dataset.quickTag;
      if (!quickTag) return;

      e.preventDefault();

      // Check if quick tag is among explicit (non-cascade) badges
      const badges = tagsEl.querySelectorAll(
        ".badge:not(.badge-cascade) .badge-link",
      );
      let hasTag = false;
      for (let i = 0; i < badges.length; i++) {
        if (badges[i].textContent.trim() === quickTag) {
          hasTag = true;
          break;
        }
      }

      if (hasTag) {
        htmx.ajax(
          "DELETE",
          "/posts/" + postId + "/tags/" + encodeURIComponent(quickTag),
          {
            target: ".post-tags",
            swap: "outerMorph",
          },
        );
      } else {
        htmx.ajax("POST", "/posts/" + postId + "/tags", {
          target: ".post-tags",
          swap: "outerMorph",
          values: { q: quickTag },
        });
      }
    }
  });
})();
