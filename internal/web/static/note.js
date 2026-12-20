function enterEditMode() {
  document.querySelector("#note-title-view").style.display = "none";
  document.querySelector("#note-title").style.display = "";
  document.querySelector("#note-title").value = document
    .querySelector("#note-title-view")
    .textContent.trim();
  document.querySelector("#note-edit").style.display = "";
  document.querySelector("#note-view").style.display = "none";
  document.querySelector("#note-edit-btn").style.display = "none";
  document.querySelector("#note-save-btn").style.display = "";
}
function exitEditMode() {
  document.querySelector("#note-title-view").textContent =
    document.querySelector("#note-title").value;
  document.querySelector("#note-title-view").style.display = "";
  document.querySelector("#note-title").style.display = "none";
  document.querySelector("#note-edit").style.display = "none";
  document.querySelector("#note-view").style.display = "";
  document.querySelector("#note-edit-btn").style.display = "";
  document.querySelector("#note-save-btn").style.display = "none";
}

document
  .querySelector("#note-edit-btn")
  .addEventListener("click", enterEditMode);
document
  .querySelector("#note-save-btn")
  .addEventListener("click", exitEditMode);
