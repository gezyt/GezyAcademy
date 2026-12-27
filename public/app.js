// Partikel lavender ringan di hero, gaya GezyLogin.
// Hemat: berhenti saat tab tersembunyi dan saat pengguna memilih hemat gerak.
(function () {
  var canvas = document.getElementById("particles");
  if (!canvas) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;

  var ctx = canvas.getContext("2d");
  var particles = [];
  var raf = null;
  var width = 0;
  var height = 0;

  function resize() {
    var rect = canvas.parentElement.getBoundingClientRect();
    width = canvas.width = Math.max(1, Math.floor(rect.width));
    height = canvas.height = Math.max(1, Math.floor(rect.height));
    var count = Math.min(90, Math.max(28, Math.floor(width / 16)));
    particles = [];
    for (var i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.8 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 0.25,
        vy: -0.12 - Math.random() * 0.3,
        alpha: 0.25 + Math.random() * 0.55,
        hue: 255 + Math.random() * 40,
      });
    }
  }

  function frame() {
    ctx.clearRect(0, 0, width, height);
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -6) { p.y = height + 6; p.x = Math.random() * width; }
      if (p.x < -6) p.x = width + 6;
      if (p.x > width + 6) p.x = -6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = "hsla(" + p.hue + ", 90%, 82%, " + p.alpha + ")";
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (raf === null && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop(); else start();
  });
  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 200);
  });

  resize();
  start();
})();

// Tombol cetak sertifikat.
(function () {
  var btn = document.getElementById("print-certificate");
  if (btn) btn.addEventListener("click", function () { window.print(); });
})();

// Salin tautan/teks promosi referral + Web Share API di HP.
(function () {
  function status(text) {
    var el = document.querySelector("[data-copy-status]");
    if (el) el.textContent = text;
  }
  document.querySelectorAll("[data-copy-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var target = document.getElementById(btn.getAttribute("data-copy-target"));
      if (!target) return;
      var text = target.value || target.textContent || "";
      function done() { status("Berhasil disalin."); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {
          target.select(); document.execCommand("copy"); done();
        });
      } else {
        target.select(); document.execCommand("copy"); done();
      }
    });
  });
  document.querySelectorAll("[data-share]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var data = {
        title: btn.getAttribute("data-share-title") || document.title,
        text: btn.getAttribute("data-share-text") || "",
        url: btn.getAttribute("data-share-url") || location.href,
      };
      if (navigator.share) {
        navigator.share(data).catch(function () {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(data.text).then(function () { status("Teks promosi disalin."); });
      }
    });
  });
})();

// Tombol mata: lihat/sembunyikan kata sandi di semua kolom kata sandi.
(function () {
  document.querySelectorAll("[data-password-toggle]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var wrap = btn.closest(".password-wrap");
      var input = wrap ? wrap.querySelector("input") : null;
      if (!input) return;
      var show = input.type === "password";
      var start = input.selectionStart, end = input.selectionEnd;
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", show ? "true" : "false");
      btn.setAttribute("aria-label", show ? "Sembunyikan kata sandi" : "Lihat kata sandi");
      btn.title = show ? "Sembunyikan kata sandi" : "Lihat kata sandi";
      btn.classList.toggle("is-showing", show);
      input.focus();
      try { input.setSelectionRange(start, end); } catch (e) {}
    });
  });
})();
