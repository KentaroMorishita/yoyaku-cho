document.addEventListener("keydown", function (event) {
  if (event.altKey || event.isComposing) return;
  if (location.pathname !== "/") return;
  var field = document.getElementById("q");
  var command = (event.metaKey || event.ctrlKey) && (event.key === "k" || event.key === "K");
  if (command) {
    if (!field) return;
    event.preventDefault();
    field.focus();
    field.select();
    return;
  }
  if (event.metaKey || event.ctrlKey) return;
  var tag = event.target && event.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (event.target && event.target.isContentEditable)) return;
  if (event.key === "/") {
    if (!field) return;
    event.preventDefault();
    field.focus();
    field.select();
  } else if (event.key === "n" || event.key === "N") {
    location.href = "/reservations/new";
  }
});
