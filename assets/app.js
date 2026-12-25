/* Dawwar — interface: the same layout, steps and voice as the notebook,
   with every number produced live by the engine in the browser. */
(function () {
  "use strict";

  var corpus = window.DAWWAR_CORPUS;
  var engine = new window.DawwarEngine(corpus);
  var U = window.DawwarUtil;
  var esc = U.htmlEscape;
  var fmt = U.fmtTime;
  var ALL_COURSES = corpus.all_courses;
  var ALL_PRESENTERS = corpus.all_presenters;

  var CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/></svg>';
  var PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6L19 12z"/></svg>';
  var IDLE_HINT = "اختر المادة والقناة، اكتب ما تبحث عنه، ثم اضغط «بحث».";
  var ENGLISH = /^[A-Za-z0-9][A-Za-z0-9 .+#/&-]*$/;

  var state = { course: ALL_COURSES, presenter: ALL_PRESENTERS, video: null };
  var $ = function (id) { return document.getElementById(id); };

  function meta(course) { return corpus.courses[course] || corpus.default_meta; }

  /* ---------------- hero wave ---------------- */
  (function wave() {
    var html = "", k;
    for (k = 0; k < 56; k++) {
      html += '<i style="animation-delay:-' + ((k * 37 % 160) / 100).toFixed(2) + 's;animation-duration:' +
              (1.2 + k % 5 * 0.18).toFixed(2) + 's"></i>';
    }
    $("wave").innerHTML = html;
  })();

  /* ---------------- scope line ---------------- */
  function tagHtml(course) {
    if (!course || course === ALL_COURSES) return '<span class="dw-tag">كل المواد</span>';
    return '<span class="dw-tag" style="--ac:' + meta(course)[3] + '">' + esc(course) + "</span>";
  }

  function scopeHtml(videoTitle) {
    var parts = [tagHtml(state.course)];
    if (state.presenter && state.presenter !== ALL_PRESENTERS) parts.push("<b>" + esc(state.presenter) + "</b>");
    if (videoTitle) parts.push('<span dir="auto">' + esc(videoTitle) + "</span>");
    return '<div class="dw-scope"><span>نطاق البحث:</span>' + parts.join('<span class="dw-sep">›</span>') + "</div>";
  }

  /* ---------------- result cards ---------------- */
  function cardHtml(r, n) {
    var ac = meta(r.course)[3];
    var ar = /[\u0600-\u06FF]/;
    var tdir = ar.test(r.title) ? "rtl" : "ltr";
    var sdir = ar.test(r.snippet) ? "rtl" : "ltr";
    var label = (sdir === "rtl" ? "فتح على يوتيوب عند " : "Open on YouTube at ") + fmt(r.second);
    var pct = Math.trunc(Math.min(1.0, r.score) * 100);
    var end = engine.videoEnd[r.video_id] || (r.second + 1);
    var pos = Math.max(2.0, Math.min(100.0, 100 * r.second / end));
    var img = "https://i.ytimg.com/vi/" + esc(r.video_id) + "/mqdefault.jpg";
    return '<div class="dw-card" dir="rtl" style="--ac:' + ac + ";animation-delay:" + (n * 0.09).toFixed(2) + 's">' +
      '<a class="dw-thumb" href="' + r.link + '" target="_blank" rel="noopener" title="' + esc(label) + '">' +
        '<span class="dw-img" style="background-image:url(\'' + img + '\')"></span>' +
        '<span class="dw-btn">' + PLAY + '</span><span class="dw-rank">' + n + "</span>" +
        '<span class="dw-time">' + CLOCK + fmt(r.second) + "</span></a>" +
      '<div class="dw-body">' +
        '<div class="dw-title"><span class="dw-tt" dir="' + tdir + '">' + esc(r.title) + "</span>" +
          '<span class="dw-ring" style="--p:' + pct + '" title="درجة التشابه ' + r.score.toFixed(3) + '"><span>' + r.score.toFixed(2) + "</span></span></div>" +
        '<div class="dw-meta">' + tagHtml(r.course) + "<span>" + esc(r.presenter) + "</span>" +
          (r.phrase ? '<span class="dw-tag" style="--ac:' + ac + '">تطابق جملة</span>' : "") + "</div>" +
        '<div class="dw-snip" dir="' + sdir + '">' + r.snippet + "</div>" +
        '<div class="dw-track"><i style="width:' + pos.toFixed(1) + '%"></i></div>' +
        '<a class="dw-link" href="' + r.link + '" target="_blank" rel="noopener">' + PLAY + esc(label) + "</a>" +
      "</div></div>";
  }

  function emptyHtml(msg) { return '<div class="dw-empty"><b>لا توجد نتائج</b>' + msg + "</div>"; }
  function hintHtml(msg) { return '<div class="dw-empty"><b>ابدأ البحث</b>' + msg + "</div>"; }

  function currentVideo() {
    return engine.videosIn(state.course, state.presenter).filter(function (v) { return v.id === state.video; })[0] || null;
  }

  function idle(msg) { $("results").innerHTML = hintHtml(msg || IDLE_HINT); }

  /* ---------------- suggestions shown for the current scope ---------------- */
  function englishTopics(course, presenter, video) {
    var out = [], seen = {};
    engine.scopeTopics(course, presenter, video).forEach(function (t) {
      var label = String(t.label || "").trim();
      if (!ENGLISH.test(label) || seen[label.toLowerCase()]) return;
      out.push(t); seen[label.toLowerCase()] = true;
    });
    out = out.slice(0, 10);
    if (out.length < 10) {
      (corpus.course_vocab[course] || []).forEach(function (term) {
        if (out.length >= 10 || seen[term.toLowerCase()]) return;
        var ok = engine.search(term, { course: course, presenter: presenter, videoId: video, k: 1 }).length > 0;
        if (ok) { out.push({ label: term, query: term, n: 0, videos: 0 }); seen[term.toLowerCase()] = true; }
      });
    }
    return out;
  }

  /* ---------------- render the scope pickers ---------------- */
  function button(cls, text, onClick, title) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = text;
    if (title) b.title = title;
    b.addEventListener("click", onClick);
    return b;
  }

  function renderCourses() {
    var row = $("courses");
    row.innerHTML = "";
    var all = button("dw-course", "كل المواد", function () { pickCourse(ALL_COURSES); }, "بحث في كل الفيديوهات");
    all.style.setProperty("--c", "#FF4D8D");
    if (state.course === ALL_COURSES) all.classList.add("dw-on");
    row.appendChild(all);
    Object.keys(corpus.courses).sort().forEach(function (c) {
      var nVids = engine.videosIn(c).length, nCh = engine.presentersIn(c).length;
      var b = button("dw-course", c, function () { pickCourse(c); }, nVids + " فيديو · " + nCh + " قنوات");
      b.style.setProperty("--c", meta(c)[3]);
      if (state.course === c) b.classList.add("dw-on");
      row.appendChild(b);
    });
  }

  function renderScopePickers() {
    var course = state.course, presenter = state.presenter, video = state.video;
    var chanRow = $("channels"), chanHint = $("chanHint"), chanNote = $("chanNote");
    var vidRow = $("videos"), vidNote = $("vidNote"), chipRow = $("chips"), chipHint = $("chipHint");
    chanRow.innerHTML = ""; vidRow.innerHTML = ""; chipRow.innerHTML = "";
    chanHint.innerHTML = ""; chipHint.innerHTML = "";

    if (course === ALL_COURSES) {
      chanNote.hidden = true;
      chanHint.innerHTML = '<div class="dw-hint">اختر مادة أولًا لتظهر قنواتها وفيديوهاتها واقتراحاتها.</div>';
      vidNote.hidden = true;
      chipHint.innerHTML = '<div class="dw-hint">الاقتراحات تظهر بعد اختيار المادة، وكلها من فيديوهات هذه المادة فقط.</div>';
    } else {
      var chans = engine.presentersIn(course);
      chanNote.hidden = false;
      chanNote.textContent = chans.length + " قنوات في هذه المادة";
      [ALL_PRESENTERS].concat(chans).forEach(function (p) {
        var n = engine.videosIn(course, p).length;
        var b = button("dw-pill", p === ALL_PRESENTERS ? "كل القنوات" : p, function () { pickPresenter(p); }, n + " فيديو");
        if (p === presenter) b.classList.add("dw-on");
        chanRow.appendChild(b);
      });

      var vids = engine.videosIn(course, presenter);
      vidNote.hidden = false;
      vidNote.textContent = vids.length + " فيديو · اضغط فيديو لتحصر البحث فيه";
      vids.forEach(function (v) {
        var t = v.title.length <= 46 ? v.title : v.title.slice(0, 45) + "…";
        var tail = presenter === ALL_PRESENTERS ? "  ·  " + v.presenter.slice(0, 16) : "";
        var b = button("dw-vid", "▶ " + t + tail, function () { pickVideo(v.id); }, v.title + " — " + v.presenter);
        if (v.id === video) b.classList.add("dw-on");
        vidRow.appendChild(b);
      });

      var topics = englishTopics(course, presenter, video);
      if (!topics.length) {
        chipHint.innerHTML = '<div class="dw-hint">لا توجد مصطلحات إنجليزية في فيديوهات هذا النطاق. اكتب ما تبحث عنه مباشرة.</div>';
      }
      topics.forEach(function (t) {
        var desc = t.n ? t.label + "  ·" + t.n : t.label;
        var tip = t.n ? "ورد " + t.n + " مرة في " + t.videos + " فيديو" : t.label;
        chipRow.appendChild(button("dw-chip", desc, function () { useChip(t.query); }, tip));
      });
    }

    var vd = currentVideo();
    $("scope").innerHTML = scopeHtml(vd ? vd.title : null);
  }

  /* ---------------- search ---------------- */
  function runSearch() {
    var q = ($("q").value || "").trim();
    if (!q) { idle("اكتب كلمة أو جملة في مربع البحث، أو اختر أحد الاقتراحات."); return; }
    var hits = engine.search(q, {
      course: state.course, presenter: state.presenter, videoId: state.video, k: 8,
      perVideo: state.presenter !== ALL_PRESENTERS ? 3 : 1
    });
    if (state.presenter === ALL_PRESENTERS && !state.video) hits = engine.present(hits);
    if (!hits.length) {
      $("results").innerHTML = emptyHtml("جرّب كلمة أخرى، أو اختر أحد الاقتراحات، أو وسّع النطاق.");
      return;
    }
    var head = '<div class="dw-res"><b>' + hits.length + " نتيجة</b><span dir=\"auto\">«" + esc(q) + "»</span></div>";
    $("results").innerHTML = head + hits.map(function (r, i) { return cardHtml(r, i + 1); }).join("");
  }

  function pickCourse(c) {
    state.course = c; state.presenter = ALL_PRESENTERS; state.video = null;
    renderCourses(); renderScopePickers();
    idle("تغيّر النطاق. اختر اقتراحًا أو اكتب كلمة ثم اضغط «بحث».");
  }
  function pickPresenter(p) {
    state.presenter = p; state.video = null;
    renderScopePickers();
    idle("تغيّر النطاق. اختر اقتراحًا أو اكتب كلمة ثم اضغط «بحث».");
  }
  function pickVideo(vid) {
    state.video = (state.video === vid) ? null : vid;
    renderScopePickers();
    idle("تغيّر النطاق. اختر اقتراحًا أو اكتب كلمة ثم اضغط «بحث».");
  }
  function useChip(q) { $("q").value = q; runSearch(); }

  $("searchForm").addEventListener("submit", function (e) { e.preventDefault(); runSearch(); });

  /* ---------------- evaluation: computed here, from the same engine ---------------- */
  function renderEval() {
    var gt = corpus.ground_truth, queries = Object.keys(gt);
    var rows = "", pSum = 0, rSum = 0, totalHit = 0;
    queries.forEach(function (q) {
      var relevant = gt[q];
      var got = engine.search(q, { k: 4 }).map(function (r) { return r.video_id; });
      var tp = got.filter(function (v) { return relevant.indexOf(v) >= 0; }).length;
      var p = got.length ? U.pyRound(tp / got.length, 2) : 0;
      var r = relevant.length ? U.pyRound(tp / relevant.length, 2) : 0;
      pSum += p; rSum += r; totalHit += tp;
      rows += '<tr><td dir="auto">' + esc(q) + "</td><td>" + got.length + "</td><td>" + tp +
              "</td><td>" + p.toFixed(2) + "</td><td>" + r.toFixed(2) + "</td></tr>";
    });
    var P = U.pyRound(pSum / queries.length, 3), R = U.pyRound(rSum / queries.length, 3);
    var F = U.pyRound(2 * P * R / (P + R), 2);
    $("evalTable").innerHTML = '<thead><tr><th>الاستعلام</th><th>النتائج</th><th>الصح</th><th>Precision@4</th><th>Recall@4</th></tr></thead><tbody>' +
      rows + "</tbody>";
    $("evalStats").innerHTML =
      '<div class="dw-stat"><strong>' + P.toFixed(2) + "</strong><span>Precision@4</span></div>" +
      '<div class="dw-stat"><strong>' + R.toFixed(2) + "</strong><span>Recall@4</span></div>" +
      '<div class="dw-stat"><strong>' + F.toFixed(2) + "</strong><span>F1</span></div>" +
      '<div class="dw-stat"><strong>' + queries.length + "</strong><span>استعلامًا مُقيَّمًا</span></div>";
  }

  /* ---------------- about ---------------- */
  function renderAbout() {
    var s = corpus.stats;
    $("aboutStats").innerHTML =
      '<div class="dw-stat"><strong>' + s.videos + "</strong><span>فيديو حقيقي</span></div>" +
      '<div class="dw-stat"><strong>' + s.courses + "</strong><span>مواد دراسية</span></div>" +
      '<div class="dw-stat"><strong>' + s.segments + "</strong><span>مقطع ٣٠ ثانية</span></div>" +
      '<div class="dw-stat"><strong>' + engine.inverted.size + "</strong><span>كلمة مفهرسة</span></div>" +
      '<div class="dw-stat"><strong>' + s.presenters + "</strong><span>قناة</span></div>";
    var PIPE = ["Transcript", "Tokenization", "Stop words", "Stemming", "Inverted index", "TF-IDF", "Cosine", "Ranking"];
    $("pipe").innerHTML = PIPE.map(function (p, i) { return '<span class="dw-pipe-step">' + (i + 1) + ". " + p + "</span>"; }).join("");
  }

  /* ---------------- boot: nothing runs until the visitor searches ---------------- */
  renderCourses();
  renderScopePickers();
  renderEval();
  renderAbout();

  /* a link may carry a query (?q=...), which is how a search gets shared;
     otherwise the page opens empty, exactly like the notebook */
  var shared = new URLSearchParams(location.search).get("q");
  if (shared) { $("q").value = shared; runSearch(); } else { idle(); }
})();
