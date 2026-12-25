/* Dawwar — the search engine itself.
   Port of the notebook's cells 4-6: inverted index, TF-IDF vectors, cosine ranking,
   phrase matching, relevance cutoff, snippet, and a link to the exact second. */
(function (root) {
  "use strict";

  function pyRound(x, d) {
    if (!isFinite(x)) return x;
    var f = Math.pow(10, d === undefined ? 0 : d);
    var scaled = x * f;
    var r = Math.round(scaled);
    /* Python rounds halves to even; guard the exact-half case. */
    if (Math.abs(scaled - Math.trunc(scaled) - 0.5) < 1e-9) {
      var fl = Math.floor(scaled);
      r = (fl % 2 === 0) ? fl : fl + 1;
    }
    return r / f;
  }

  function htmlEscape(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
                    .replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
  }

  function fmtTime(sec) {
    sec = Math.trunc(sec);
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }

  function cmpStr(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

  function Engine(corpus) {
    var T = root.DawwarText, self = this;
    this.corpus = corpus;
    this.P = corpus.params;
    this.proc = T.makeProcessor(corpus.stop_ar, corpus.stop_en);
    this.ALL_COURSES = corpus.all_courses;
    this.ALL_PRESENTERS = corpus.all_presenters;

    /* ---------- one row per 30-second segment ---------- */
    var segs = corpus.segments, i;
    this.N = segs.length;
    this.segText = segs.map(function (s) { return s.t; });
    this.segVideo = segs.map(function (s) { return s.v; });
    this.segStart = segs.map(function (s) { return s.s; });
    this.segEnd = segs.map(function (s) { return s.e; });
    this.segCues = segs.map(function (s) { return s.c; });
    this.videoById = {};
    corpus.videos.forEach(function (v) { self.videoById[v.id] = v; });
    this.segTitle = this.segVideo.map(function (v) { return self.videoById[v].title; });
    this.segCourse = this.segVideo.map(function (v) { return self.videoById[v].course; });
    this.segPresenter = this.segVideo.map(function (v) { return self.videoById[v].presenter; });
    this.segUrl = this.segVideo.map(function (v) { return self.videoById[v].url; });

    /* ---------- inverted index: term -> {segment: [positions]} ---------- */
    var inverted = new Map(), segStems = [];
    var preprocess = this.proc.preprocess;
    for (i = 0; i < this.N; i++) {
      var stems = preprocess(this.segText[i]);
      segStems.push(stems);
      for (var pos = 0; pos < stems.length; pos++) {
        var term = stems[pos];
        if (!inverted.has(term)) inverted.set(term, new Map());
        var post = inverted.get(term);
        if (!post.has(i)) post.set(i, []);
        post.get(i).push(pos);
      }
    }
    this.inverted = inverted;
    this.segStems = segStems;

    this.idf = function (term) {
      var post = inverted.get(term);
      var df = post ? post.size : 0;
      return Math.log((self.N + 1) / (df + 1)) + 1;
    };

    /* ---------- TF-IDF vector per segment ---------- */
    this.docVectors = segStems.map(function (s) { return self.weigh(s); });

    /* last indexed second of every video, for the timeline marker */
    this.videoEnd = {};
    for (i = 0; i < this.N; i++) {
      var vid = this.segVideo[i];
      this.videoEnd[vid] = Math.max(this.videoEnd[vid] || 0, this.segStart[i]);
    }
    Object.keys(this.videoEnd).forEach(function (v) { self.videoEnd[v] += 30; });

    this.buildTopics();
  }

  Engine.prototype.weigh = function (terms) {
    var self = this, counts = new Map(), i;
    for (i = 0; i < terms.length; i++) counts.set(terms[i], (counts.get(terms[i]) || 0) + 1);
    var vec = new Map(), ss = 0;
    counts.forEach(function (c, t) {
      var w = (1 + Math.log(c)) * self.idf(t);
      vec.set(t, w); ss += w * w;
    });
    var norm = Math.sqrt(ss);
    if (!norm) return new Map();
    vec.forEach(function (w, t) { vec.set(t, w / norm); });
    return vec;
  };

  Engine.prototype.cosine = function (a, b) {
    var s = 0;
    a.forEach(function (w, t) { s += w * (b.get(t) || 0); });
    return s;
  };

  Engine.prototype.hasPhrase = function (docIdx, qStems) {
    var stems = this.segStems[docIdx], n = qStems.length;
    for (var j = 0; j <= stems.length - n; j++) {
      var ok = true;
      for (var k = 0; k < n; k++) if (stems[j + k] !== qStems[k]) { ok = false; break; }
      if (ok) return true;
    }
    return false;
  };

  Engine.prototype.exactSecond = function (docIdx, qStems) {
    var qset = new Set(qStems), cues = this.segCues[docIdx], start = this.segStart[docIdx];
    for (var c = 0; c < cues.length; c++) {
      var toks = this.proc.preprocess(cues[c][1]);
      for (var i = 0; i < toks.length; i++) if (qset.has(toks[i])) return start + cues[c][0];
    }
    return start;
  };

  Engine.prototype.makeSnippet = function (text, qStems, width) {
    width = width || 14;
    var words = String(text).split(/\s+/).filter(function (w) { return w.length > 0; });
    if (!words.length) return "";
    var qset = new Set(qStems), self = this;
    var key = function (w) {
      var cleaned = w.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "");
      return self.proc.stemOf(root.DawwarText.normalizeAr(cleaned));
    };
    var hit = 0, i;
    for (i = 0; i < words.length; i++) if (qset.has(key(words[i]))) { hit = i; break; }
    var lo = Math.max(0, hit - Math.floor(width / 2));
    var hi = Math.min(words.length, Math.max(0, hit - Math.floor(width / 2)) + width);
    var parts = [];
    if (lo > 0) parts.push("\u2026");
    for (i = lo; i < hi; i++) {
      var w = words[i];
      parts.push(qset.has(key(w)) ? '<mark class="dw-hit">' + htmlEscape(w) + "</mark>" : htmlEscape(w));
    }
    if (hi < words.length) parts.push("\u2026");
    return parts.join(" ");
  };

  Engine.prototype.jumpLink = function (url, second) { return url + "&t=" + Math.trunc(second) + "s"; };

  Engine.prototype.search = function (query, opts) {
    opts = opts || {};
    var course = opts.course, presenter = opts.presenter, videoId = opts.videoId;
    var k = opts.k || 10, mode = opts.mode || "auto", perVideo = opts.perVideo || 1;
    var self = this;

    var qStems = this.proc.preprocess(query);
    if (!qStems.length) return [];

    /* 1) filters first */
    var cand = [], i;
    for (i = 0; i < this.N; i++) {
      if (course && course !== this.ALL_COURSES && this.segCourse[i] !== course) continue;
      if (presenter && presenter !== this.ALL_PRESENTERS && this.segPresenter[i] !== presenter) continue;
      if (videoId && this.segVideo[i] !== videoId) continue;
      cand.push(i);
    }
    if (videoId) perVideo = Math.max(perVideo, k);
    if (!cand.length) return [];

    /* 2) query vector, 3) cosine against every segment */
    var qVec = this.weigh(qStems);
    var results = [];
    for (var ci = 0; ci < cand.length; ci++) {
      var idx = cand[ci];
      var score = this.cosine(qVec, this.docVectors[idx]);
      var phrase = this.hasPhrase(idx, qStems);
      if (mode === "phrase" && !phrase) continue;
      if (score === 0 && !phrase) continue;
      if (phrase && qStems.length > 1) score += this.P.phrase_bonus;
      var second = this.exactSecond(idx, qStems);
      results.push({
        video_id: this.segVideo[idx], title: this.segTitle[idx], course: this.segCourse[idx],
        presenter: this.segPresenter[idx], start: this.segStart[idx], second: second,
        score: pyRound(score, 3), phrase: phrase,
        snippet: this.makeSnippet(this.segText[idx], qStems),
        link: this.jumpLink(this.segUrl[idx], second)
      });
    }

    /* 4) rank */
    results.sort(function (a, b) { return b.score - a.score; });

    /* 5) relevance cutoff: drop anything under 40% of the top score */
    if (results.length) {
      var minShare = this.P.min_share * results[0].score;
      results = results.filter(function (r) { return r.score >= minShare; });
    }

    /* 6) one segment per video, so the page shows different videos */
    var picked = [], seen = new Map();
    for (i = 0; i < results.length; i++) {
      var r = results[i], cnt = seen.get(r.video_id) || 0;
      if (cnt >= perVideo) continue;
      seen.set(r.video_id, cnt + 1);
      r.lang = /[\u0600-\u06FF]/.test(r.title + r.snippet) ? "ar" : "en";
      picked.push(r);
      if (picked.length === k) break;
    }
    return picked;
  };

  /* display order only: alternate Arabic and English so both show on page one */
  Engine.prototype.present = function (results) {
    var ar = results.filter(function (r) { return r.lang === "ar"; });
    var en = results.filter(function (r) { return r.lang === "en"; });
    var shown = [];
    for (var i = 0; i < Math.max(ar.length, en.length); i++) {
      if (i < ar.length) shown.push(ar[i]);
      if (i < en.length) shown.push(en[i]);
    }
    return shown;
  };

  /* ---------- suggestions, each written from its own video's speech ---------- */
  Engine.prototype.countInVideo = function (videoId, qStems) {
    if (!qStems.length) return 0;
    var n = 0;
    for (var i = 0; i < this.N; i++) {
      if (this.segVideo[i] !== videoId) continue;
      var s = this.segStems[i];
      for (var j = 0; j <= s.length - qStems.length; j++) {
        var ok = true;
        for (var k = 0; k < qStems.length; k++) if (s[j + k] !== qStems[k]) { ok = false; break; }
        if (ok) n++;
      }
    }
    return n;
  };

  Engine.prototype.buildTopics = function () {
    var self = this, out = {}, seen = [];
    for (var i = 0; i < this.N; i++) if (seen.indexOf(this.segVideo[i]) < 0) seen.push(this.segVideo[i]);
    seen.forEach(function (vid) {
      var defs = (self.corpus.topic_defs || {})[vid] || [];
      var kept = [];
      defs.forEach(function (pair, rank) {
        var n = self.countInVideo(vid, self.proc.preprocess(pair[1]));
        if (n) kept.push([pair[0], pair[1], n, rank]);
      });
      out[vid] = kept.slice(0, self.P.video_topic_limit);
    });
    this.videoTopics = out;
  };

  Engine.prototype.presentersIn = function (course) {
    var seen = new Set(), out = [];
    for (var i = 0; i < this.N; i++) {
      if (course && course !== this.ALL_COURSES && this.segCourse[i] !== course) continue;
      if (!seen.has(this.segPresenter[i])) { seen.add(this.segPresenter[i]); out.push(this.segPresenter[i]); }
    }
    out.sort(cmpStr);
    return out;
  };

  Engine.prototype.videosIn = function (course, presenter) {
    var out = [], seen = new Set();
    for (var i = 0; i < this.N; i++) {
      if (course && course !== this.ALL_COURSES && this.segCourse[i] !== course) continue;
      if (presenter && presenter !== this.ALL_PRESENTERS && this.segPresenter[i] !== presenter) continue;
      var vid = this.segVideo[i];
      if (seen.has(vid)) continue;
      seen.add(vid);
      out.push({ id: vid, title: this.segTitle[i], presenter: this.segPresenter[i],
                 course: this.segCourse[i], url: this.segUrl[i] });
    }
    out.sort(function (a, b) { return cmpStr(a.presenter, b.presenter) || cmpStr(a.title, b.title); });
    return out;
  };

  Engine.prototype.scopeTopics = function (course, presenter, videoId, k) {
    k = k || this.P.chip_limit;
    var self = this;
    var vids = videoId ? [videoId] : this.videosIn(course, presenter).map(function (v) { return v.id; });
    var agg = new Map();
    vids.forEach(function (v) {
      (self.videoTopics[v] || []).forEach(function (t) {
        var key = String(t[1]).toLowerCase();
        if (!agg.has(key)) agg.set(key, { label: t[0], query: t[1], n: 0, videos: 0, rank: t[3] });
        var a = agg.get(key);
        a.n += t[2]; a.videos += 1; a.rank = Math.min(a.rank, t[3]);
      });
    });
    var items = Array.from(agg.values());
    items.sort(function (a, b) {
      return (a.rank - b.rank) || (b.videos - a.videos) || (b.n - a.n) ||
             cmpStr(String(a.label).toLowerCase(), String(b.label).toLowerCase());
    });
    var ar = items.filter(function (a) { return root.DawwarText.isArabic(a.label); });
    var en = items.filter(function (a) { return !root.DawwarText.isArabic(a.label); });
    var mixed = [];
    for (var i = 0; i < Math.max(ar.length, en.length); i++) {
      if (i < en.length) mixed.push(en[i]);
      if (i < ar.length) mixed.push(ar[i]);
    }
    return mixed.slice(0, k);
  };

  root.DawwarEngine = Engine;
  root.DawwarUtil = { pyRound: pyRound, htmlEscape: htmlEscape, fmtTime: fmtTime };
})(typeof window !== "undefined" ? window : globalThis);

if (typeof module !== "undefined" && module.exports) module.exports = globalThis.DawwarEngine;
