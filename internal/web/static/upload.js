(function () {
  const STORAGE_KEY = "upload-queue";
  const form = document.querySelector("#upload-form");
  const fileInput = document.querySelector("#file-input");
  const previewZone = document.querySelector("#preview-zone");
  const pasteZone = document.querySelector("#paste-zone");

  const fileMap = new Map();
  const pendingPreparations = new Set();
  let uploading = false;

  function hashFile(file) {
    return file
      .arrayBuffer()
      .then(function (buf) {
        return crypto.subtle.digest("SHA-256", buf);
      })
      .then(function (hash) {
        const arr = new Uint8Array(hash);
        let hex = "";
        for (let i = 0; i < arr.length; i++) {
          hex += arr[i].toString(16).padStart(2, "0");
        }
        return hex;
      });
  }

  function fileToDataURL(file) {
    return new Promise(function (resolve) {
      const reader = new FileReader();
      reader.addEventListener("load", function () {
        resolve(reader.result);
      });
      reader.readAsDataURL(file);
    });
  }

  function dataURLToFile(dataURL, name, type) {
    const parts = dataURL.split(",");
    const binary = atob(parts[1]);
    const arr = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      arr[i] = binary.codePointAt(i);
    }
    return new File([arr], name, { type: type });
  }

  function saveQueue() {
    const items = [];
    fileMap.forEach(function (entry, key) {
      items.push({
        key: key,
        name: entry.file.name,
        type: entry.file.type,
        dataURL: entry.dataURL,
      });
    });
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // sessionStorage full or unavailable — silently ignore
    }
  }

  function clearQueue() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // sessionStorage may be unavailable; clearing the queue is best-effort.
    }
  }

  function addFile(file) {
    if (uploading) return;

    const preparation = Promise.all([hashFile(file), fileToDataURL(file)])
      .then(function (results) {
        const key = results[0];
        const dataURL = results[1];
        if (fileMap.has(key)) return;
        renderPreview(file, key, dataURL);
        saveQueue();
      })
      .catch(function () {
        showError(
          "Failed to prepare " + (file.name || "pasted image") + " for upload",
        );
      })
      .finally(function () {
        pendingPreparations.delete(preparation);
      });
    pendingPreparations.add(preparation);
  }

  function renderPreview(file, key, dataURL) {
    const wrapper = document.createElement("div");
    wrapper.className = "file-preview";

    const thumbDiv = document.createElement("div");
    thumbDiv.className = "file-preview-thumb";
    if (file.type.startsWith("image/")) {
      const img = document.createElement("img");
      img.src = URL.createObjectURL(file);
      thumbDiv.append(img);
    } else {
      const nameEl = document.createElement("div");
      nameEl.className = "file-name";
      nameEl.textContent = file.name;
      thumbDiv.append(nameEl);
    }
    wrapper.append(thumbDiv);

    const infoDiv = document.createElement("div");
    infoDiv.className = "file-preview-info";
    const fnameEl = document.createElement("div");
    fnameEl.textContent = file.name || "pasted-image.png";
    infoDiv.append(fnameEl);
    wrapper.append(infoDiv);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "remove-btn";
    btn.textContent = "\u00D7";
    btn.addEventListener("click", function () {
      fileMap.delete(key);
      wrapper.remove();
      saveQueue();
    });
    wrapper.append(btn);

    previewZone.append(wrapper);
    fileMap.set(key, { file: file, element: wrapper, dataURL: dataURL });
  }

  // Restore queued files from sessionStorage
  (function restoreQueue() {
    let raw;
    try {
      raw = sessionStorage.getItem(STORAGE_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    let items;
    try {
      items = JSON.parse(raw);
    } catch {
      return;
    }
    items.forEach(function (item) {
      if (fileMap.has(item.key)) return;
      const file = dataURLToFile(item.dataURL, item.name, item.type);
      renderPreview(file, item.key, item.dataURL);
    });
  })();

  fileInput.addEventListener("change", function () {
    for (let i = 0; i < fileInput.files.length; i++) {
      addFile(fileInput.files[i]);
    }
    fileInput.value = "";
  });

  const pasteZonePlaceholder = pasteZone.innerHTML;

  function handlePaste(e) {
    if (uploading) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    let handled = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        e.preventDefault();
        const file = items[i].getAsFile();
        if (file) addFile(file);
        handled = true;
      }
    }
    if (handled) {
      // Clear contenteditable div to prevent pasted image from rendering inline, then restore placeholder
      setTimeout(function () {
        pasteZone.innerHTML = pasteZonePlaceholder;
      }, 0);
    }
  }

  pasteZone.addEventListener("paste", handlePaste);
  document.addEventListener("paste", handlePaste);

  function renderSimilarPosts(infoDiv, statusEl, postID, similar) {
    statusEl.textContent = "Similar posts found:";

    const similarDiv = document.createElement("div");
    similarDiv.className = "similar-posts";

    const grid = document.createElement("div");
    grid.className = "similar-posts-grid";
    similar.forEach(function (post) {
      const a = document.createElement("a");
      a.href = "/posts/" + post.id;
      a.target = "_blank";
      const thumb = document.createElement("img");
      thumb.className = "similar-thumb";
      thumb.src = "/posts/" + encodeURIComponent(post.id) + "/thumbnail";
      thumb.alt = "Similar post";
      a.append(thumb);
      grid.append(a);
    });
    similarDiv.append(grid);

    const actions = document.createElement("div");
    actions.className = "similar-actions";
    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger";
    deleteBtn.textContent = "Delete this upload";
    deleteBtn.addEventListener("click", function () {
      deleteBtn.disabled = true;
      fetch("/posts/" + postID, { method: "DELETE" })
        .then(function (res) {
          if (res.ok) {
            statusEl.textContent = "Deleted";
            similarDiv.remove();
          } else {
            deleteBtn.disabled = false;
          }
        })
        .catch(function () {
          deleteBtn.disabled = false;
        });
    });
    actions.append(deleteBtn);

    similarDiv.append(actions);
    infoDiv.append(similarDiv);
  }

  function uploadFile(entry) {
    const wrapper = entry.element;
    const infoDiv = wrapper.querySelector(".file-preview-info");

    // Remove previous status/similar content on re-upload
    const oldProgress = wrapper.querySelector(".progress-bar");
    if (oldProgress) oldProgress.remove();
    wrapper.querySelectorAll(".upload-status").forEach(function (el) {
      el.remove();
    });
    const oldSimilar = wrapper.querySelector(".similar-posts");
    if (oldSimilar) oldSimilar.remove();
    wrapper.classList.remove(
      "upload-success",
      "upload-error",
      "upload-similar",
    );

    // Remove the remove button during upload
    const removeBtn = wrapper.querySelector(".remove-btn");
    if (removeBtn) removeBtn.remove();

    // Add progress bar
    const progressBar = document.createElement("div");
    progressBar.className = "progress-bar";
    const progressFill = document.createElement("div");
    progressFill.className = "progress-fill";
    progressBar.append(progressFill);
    infoDiv.append(progressBar);

    // Add status text
    const statusEl = document.createElement("div");
    statusEl.className = "upload-status";
    statusEl.textContent = "Uploading\u2026";
    infoDiv.append(statusEl);

    return new Promise(function (resolve) {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append(
        "files",
        entry.file,
        entry.file.name || "pasted-image.png",
      );

      xhr.upload.addEventListener("progress", function (e) {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          progressFill.style.width = pct + "%";
        }
      });

      xhr.addEventListener("load", function () {
        progressFill.style.width = "100%";
        let resp;
        try {
          resp = JSON.parse(xhr.responseText);
        } catch {
          resp = {};
        }

        if (
          xhr.status === 201 ||
          (xhr.status >= 200 && xhr.status < 300 && resp.id)
        ) {
          wrapper.classList.add("upload-success");
          const link = document.createElement("a");
          link.href = "/posts/" + resp.id;
          link.textContent = "View post";
          statusEl.textContent = "";
          statusEl.append(link);

          if (resp.similar && resp.similar.length > 0) {
            wrapper.classList.add("upload-similar");
            const similarStatus = document.createElement("div");
            similarStatus.className = "upload-status";
            infoDiv.append(similarStatus);
            renderSimilarPosts(infoDiv, similarStatus, resp.id, resp.similar);
          }
        } else {
          wrapper.classList.add("upload-error");
          const message = resp.error || resp.message || "Upload failed";
          const duplicate =
            xhr.status === 409 &&
            message.match(/^Duplicate of existing post ([0-9a-f-]{36})$/iu);
          if (duplicate) {
            statusEl.textContent = "Duplicate of existing post ";
            const duplicateLink = document.createElement("a");
            duplicateLink.href = "/posts/" + encodeURIComponent(duplicate[1]);
            duplicateLink.textContent = duplicate[1];
            statusEl.append(duplicateLink);
          } else {
            statusEl.textContent = message;
          }
        }
        // Always resolve — success, failure, and similar-post notices never
        // block the rest of the batch.
        resolve();
      });

      xhr.addEventListener("error", function () {
        progressFill.style.width = "100%";
        wrapper.classList.add("upload-error");
        statusEl.textContent = "Upload failed";
        resolve();
      });

      xhr.open("POST", "/upload");
      xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
      xhr.send(formData);
    });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (uploading || (fileMap.size === 0 && pendingPreparations.size === 0))
      return;

    uploading = true;
    fileInput.disabled = true;
    form.querySelector('button[type="submit"]').disabled = true;
    pasteZone.contentEditable = "false";
    pasteZone.classList.add("disabled");

    Promise.all(Array.from(pendingPreparations))
      .then(function () {
        const entries = [];
        fileMap.forEach(function (entry) {
          entries.push(entry);
        });

        // Upload files serially
        let chain = Promise.resolve();
        entries.forEach(function (entry) {
          chain = chain.then(function () {
            return uploadFile(entry);
          });
        });
        return chain;
      })
      .then(function () {
        fileMap.clear();
        clearQueue();
      });
  });
})();
