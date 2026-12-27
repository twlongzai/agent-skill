(function () {
  window.Prism = window.Prism || {};
  window.Prism.manual = true;

  let visible = window.matchMedia("(min-width: 1024px)").matches;
  if (visible) {
    try {
      visible = localStorage.getItem("static-site-sidebar") !== "hidden";
    } catch {
      // Keep the desktop default when browser storage is blocked.
    }
  }
  document.documentElement.classList.add(visible ? "sidebar-visible" : "sidebar-hidden");
})();
