// Tema gelap/terang pola keluarga Gezy (0.9.0): tombol ikon di header,
// pilihan tersimpan localStorage; script anti-kedip di head sudah
// memasang data-theme sebelum CSS dirender, di sini tinggal sinkron
// label tombol + ganti saat diklik. Bawaan gelap.
(function () {
  var KEY = "gezyacademy-theme";
  function current() {
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  }
  function sync() {
    var light = current() === "light";
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", light ? "true" : "false");
      btn.setAttribute("aria-label", light ? "Ganti ke tema gelap" : "Ganti ke tema terang");
    });
  }
  document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = current() === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem(KEY, next); } catch (e) {}
      sync();
    });
  });
  sync();
})();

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
  var COLORS_LIGHT = ["124,58,237", "37,99,235", "5,150,105", "234,88,12"];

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
        ci: i % COLORS.length,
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
    var light = document.documentElement.dataset.theme === "light";
    var palette = light ? COLORS_LIGHT : COLORS;
    ctx.clearRect(0, 0, width, height);
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      for (var j = i + 1; j < particles.length; j++) {
        var q = particles[j];
        var dx = p.x - q.x, dy = p.y - q.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < LINK) line(p.x, p.y, q.x, q.y, dist, LINK, palette[p.ci]);
      }
      var mdx = p.x - mouse.x, mdy = p.y - mouse.y;
      var mdist = Math.sqrt(mdx * mdx + mdy * mdy);
      if (mdist < MOUSE_LINK) line(p.x, p.y, mouse.x, mouse.y, mdist, MOUSE_LINK, palette[p.ci]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(" + palette[p.ci] + "," + (light ? p.alpha * 0.7 : p.alpha) + ")";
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

// Lonceng notifikasi (0.9.0): ambil daftar dari /api/notifikasi; hanya
// tampil bila sesi admin/peserta dikenali. Klik item menandai dibaca
// lalu menuju halaman terkait; ada Tandai semua dibaca.
(function () {
  var wraps = document.querySelectorAll("[data-bell]");
  if (!wraps.length) return;
  var state = { csrf: "", unread: 0, items: [] };
  function fmtTime(iso) {
    try {
      return new Date(iso).toLocaleString("id-ID", {
        day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
      });
    } catch (e) { return ""; }
  }
  function render() {
    document.querySelectorAll("[data-bell-badge]").forEach(function (badge) {
      badge.hidden = state.unread <= 0;
      badge.textContent = state.unread > 99 ? "99+" : String(state.unread);
    });
    wraps.forEach(function (wrap) {
      var list = wrap.querySelector("[data-bell-list]");
      list.textContent = "";
      if (!state.items.length) {
        var empty = document.createElement("span");
        empty.className = "bell-empty";
        empty.textContent = "Belum ada notifikasi.";
        list.appendChild(empty);
        return;
      }
      state.items.forEach(function (item) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bell-item" + (item.read ? "" : " is-unread");
        var title = document.createElement("span");
        title.className = "bell-item-title";
        title.textContent = item.title;
        var body = document.createElement("span");
        body.className = "bell-item-body";
        body.textContent = item.body;
        var time = document.createElement("span");
        time.className = "bell-item-time";
        time.textContent = fmtTime(item.createdAt);
        btn.appendChild(title); btn.appendChild(body); btn.appendChild(time);
        btn.addEventListener("click", function () {
          var go = function () { window.location.href = item.href || "/"; };
          if (item.read) { go(); return; }
          fetch("/api/notifikasi/" + item.id + "/baca", {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ csrf: state.csrf }).toString(),
          }).then(go, go);
        });
        list.appendChild(btn);
      });
    });
  }
  function load() {
    return fetch("/api/notifikasi", { headers: { accept: "application/json" } })
      .then(function (res) { if (!res.ok) throw new Error("unauthorized"); return res.json(); })
      .then(function (data) {
        state = data;
        wraps.forEach(function (w) { w.hidden = false; });
        render();
      })
      .catch(function () { /* belum masuk: lonceng tetap tersembunyi */ });
  }
  wraps.forEach(function (wrap) {
    var btn = wrap.querySelector("[data-bell-btn]");
    var panel = wrap.querySelector("[data-bell-panel]");
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = panel.hidden;
      document.querySelectorAll("[data-bell-panel]").forEach(function (p) { p.hidden = true; });
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) load();
    });
    panel.addEventListener("click", function (e) { e.stopPropagation(); });
    wrap.querySelector("[data-bell-read-all]").addEventListener("click", function () {
      fetch("/api/notifikasi/baca-semua", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf: state.csrf }).toString(),
      }).then(load, load);
    });
  });
  document.querySelectorAll("[data-bell-open]").forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var bell = document.querySelector("[data-bell-btn]");
      if (bell) bell.click();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
  document.addEventListener("click", function () {
    document.querySelectorAll("[data-bell-panel]").forEach(function (p) { p.hidden = true; });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      document.querySelectorAll("[data-bell-panel]").forEach(function (p) { p.hidden = true; });
    }
  });
  load();
})();

// Foto profil (0.9.0): potong persegi dari tengah + perkecil maks 480px
// di browser sebelum terkirim, supaya berkas kecil dan avatar rapi.
(function () {
  document.querySelectorAll("[data-photo-input]").forEach(function (input) {
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (!file || !window.DataTransfer) return;
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var side = Math.min(img.naturalWidth, img.naturalHeight);
        var size = Math.min(480, side);
        var canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(
          img,
          (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side,
          0, 0, size, size,
        );
        canvas.toBlob(function (blob) {
          if (!blob) return;
          var dt = new DataTransfer();
          dt.items.add(new File([blob], "foto-profil.webp", { type: "image/webp" }));
          input.files = dt.files;
        }, "image/webp", 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(url); };
      img.src = url;
    });
  });
})();

// Kartu penawaran admin (0.9.5 tombol +, 0.9.6 tombol hapus): tombol +
// meng-clone template kartu kosong tanpa reload, nomor field diganti
// berurutan. Tombol merah Hapus kartu di kanan atas tiap kartu membuka
// panel konfirmasi; klik kedua "Ya, hapus kartu ini" menandai kartu
// hapus (flag delete/delete_confirm) dan berlaku saat Simpan Draft ->
// Terbitkan Draft, bisa diurungkan sebelum disimpan. Kartu baru yang
// belum disimpan langsung dibuang dari halaman. Delegasi klik di wadah
// kartu supaya kartu hasil clone ikut tertangani.
(function () {
  var addBtn = document.getElementById("add-program-card");
  var wrap = document.getElementById("program-cards");
  var tpl = document.getElementById("program-card-template");
  if (!wrap) return;
  var counter = 0;
  if (addBtn && tpl) {
    addBtn.addEventListener("click", function () {
      counter += 1;
      var html = tpl.innerHTML.split("__N__").join(String(counter));
      var holder = document.createElement("div");
      holder.innerHTML = html;
      var card = holder.firstElementChild;
      if (!card) return;
      wrap.appendChild(card);
      card.scrollIntoView({ behavior: "smooth", block: "start" });
      var name = card.querySelector('input[name$="_name"]');
      if (name) name.focus({ preventScroll: true });
    });
  }
  wrap.addEventListener("click", function (event) {
    var btn = event.target.closest(
      "[data-cancel-program-card],[data-delete-program-card],[data-delete-yes],[data-delete-no],[data-delete-undo]"
    );
    if (!btn) return;
    var card = btn.closest("[data-program-card]");
    if (!card) return;
    if (btn.hasAttribute("data-cancel-program-card")) {
      card.remove();
      return;
    }
    var panel = card.querySelector("[data-delete-confirm-panel]");
    var marked = card.querySelector("[data-delete-marked]");
    var deleteBtn = card.querySelector("[data-delete-program-card]");
    var flag = card.querySelector("[data-delete-flag]");
    var confirmFlag = card.querySelector("[data-delete-confirm-flag]");
    if (btn.hasAttribute("data-delete-program-card")) {
      if (panel) panel.hidden = false;
      btn.disabled = true;
      var yes = card.querySelector("[data-delete-yes]");
      if (yes) yes.focus();
    } else if (btn.hasAttribute("data-delete-no")) {
      if (panel) panel.hidden = true;
      if (deleteBtn) { deleteBtn.disabled = false; deleteBtn.focus(); }
    } else if (btn.hasAttribute("data-delete-yes")) {
      if (flag) flag.value = "1";
      if (confirmFlag) confirmFlag.value = "1";
      if (panel) panel.hidden = true;
      if (marked) marked.hidden = false;
      if (deleteBtn) deleteBtn.hidden = true;
      card.classList.add("is-marked-delete");
      var undo = card.querySelector("[data-delete-undo]");
      if (undo) undo.focus();
    } else if (btn.hasAttribute("data-delete-undo")) {
      if (flag) flag.value = "";
      if (confirmFlag) confirmFlag.value = "";
      if (marked) marked.hidden = true;
      if (deleteBtn) { deleteBtn.hidden = false; deleteBtn.disabled = false; deleteBtn.focus(); }
      card.classList.remove("is-marked-delete");
    }
  });
})();
