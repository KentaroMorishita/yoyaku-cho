document.addEventListener("keydown", function (event) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
  var tag = event.target && event.target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (event.target && event.target.isContentEditable)) return;
  if (location.pathname !== "/") return;
  if (event.key === "/") {
    var field = document.getElementById("q");
    if (!field) return;
    event.preventDefault();
    field.focus();
    field.select();
  } else if (event.key === "n" || event.key === "N") {
    location.href = "/reservations/new";
  }
});
