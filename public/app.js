// Background animasi GezyBG: jaringan partikel di seluruh halaman.
// Titik melayang terhubung garis saat berdekatan; kursor menarik garis ke
// titik terdekat. Hemat: jumlah titik dibatasi, berhenti saat tab
// tersembunyi, dan diam (satu gambar statis) untuk hemat gerak.
(function () {
  var canvas = document.getElementById("bg-particles");
  if (!canvas) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var ctx = canvas.getContext("2d");
  var particles = [];
  var raf = null;
  var width = 0;
  var height = 0;
  var mouse = { x: -9999, y: -9999 };
  var LINK = 130;
  var MOUSE_LINK = 170;
  var COLORS = ["196,181,253", "147,197,253", "110,231,183", "253,186,116"];

  function resize() {
    width = canvas.width = Math.max(1, window.innerWidth);
    height = canvas.height = Math.max(1, window.innerHeight);
    var count = Math.min(80, Math.max(26, Math.floor((width * height) / 22000)));
    particles = [];
    for (var i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.8 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        alpha: 0.3 + Math.random() * 0.55,
        color: COLORS[i % COLORS.length],
      });
    }
    if (reduced) draw();
  }

  function line(x1, y1, x2, y2, dist, max, color) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = "rgba(" + color + "," + (0.32 * (1 - dist / max)).toFixed(3) + ")";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      for (var j = i + 1; j < particles.length; j++) {
        var q = particles[j];
        var dx = p.x - q.x, dy = p.y - q.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < LINK) line(p.x, p.y, q.x, q.y, dist, LINK, p.color);
      }
      var mdx = p.x - mouse.x, mdy = p.y - mouse.y;
      var mdist = Math.sqrt(mdx * mdx + mdy * mdy);
      if (mdist < MOUSE_LINK) line(p.x, p.y, mouse.x, mouse.y, mdist, MOUSE_LINK, p.color);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + p.color + "," + p.alpha + ")";
      ctx.fill();
    }
  }

  function frame() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < -8) p.x = width + 8;
      if (p.x > width + 8) p.x = -8;
      if (p.y < -8) p.y = height + 8;
      if (p.y > height + 8) p.y = -8;
    }
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (!reduced && raf === null && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
  }

  window.addEventListener("pointermove", function (e) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  }, { passive: true });
  document.addEventListener("pointerleave", function () {
    mouse.x = -9999;
    mouse.y = -9999;
  });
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
