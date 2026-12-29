// Anti-kedip tema (0.9.0): dimuat sinkron di head sebelum CSS dirender.
// Bawaan gelap; hanya "light" tersimpan yang mengubahnya. Berkas terpisah
// karena CSP script-src 'self' memblokir script inline.
(function () {
  try {
    var t = localStorage.getItem("gezyacademy-theme");
    document.documentElement.dataset.theme = t === "light" ? "light" : "dark";
  } catch (e) {
    document.documentElement.dataset.theme = "dark";
  }
})();
