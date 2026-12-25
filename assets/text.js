/* Dawwar — text processing: normalisation, tokenisation, stop words, stemming.
   A faithful JavaScript port of the notebook's cell 3 (tokens_with_stems / preprocess):
   Arabic normalisation + Light10, and the English Snowball (Porter2) stemmer exactly as NLTK
   implements it. */
(function (root) {
  "use strict";

  var WORD_RE = /[\p{L}]+/gu;
  var AR_DIACRITICS = /[\u0617-\u061A\u064B-\u0652]/g;
  var ARABIC_RE = /[\u0600-\u06FF]/;

  function normalizeAr(text) {
    var t = text.replace(AR_DIACRITICS, "");
    t = t.replace(/[\u0625\u0623\u0622]/g, "\u0627");   // إ أ آ -> ا
    t = t.replace(/\u0640/g, "");                        // tatweel
    return t.replace(/\u0649/g, "\u064A")                // ى -> ي
            .replace(/\u0629/g, "\u0647")                // ة -> ه
            .replace(/\u0624/g, "\u0648")                // ؤ -> و
            .replace(/\u0626/g, "\u064A");               // ئ -> ي
  }

  function isArabic(t) { return ARABIC_RE.test(t); }

  var AR_PREFIXES = ["\u0648\u0627\u0644", "\u0628\u0627\u0644", "\u0643\u0627\u0644",
                     "\u0641\u0627\u0644", "\u0644\u0644", "\u0627\u0644"];
  var AR_SUFFIXES = ["\u0647\u0627", "\u0627\u0646", "\u0627\u062A", "\u0648\u0646",
                     "\u064A\u0646", "\u064A\u0647", "\u064A\u0629", "\u0647",
                     "\u064A", "\u0627"];

  function stemAr(word) {
    var i, p, s;
    for (i = 0; i < AR_PREFIXES.length; i++) {
      p = AR_PREFIXES[i];
      if (word.lastIndexOf(p, 0) === 0 && word.length - p.length >= 3) { word = word.slice(p.length); break; }
    }
    for (i = 0; i < AR_SUFFIXES.length; i++) {
      s = AR_SUFFIXES[i];
      if (word.length >= s.length && word.slice(-s.length) === s && word.length - s.length >= 3) {
        word = word.slice(0, word.length - s.length); break;
      }
    }
    return word;
  }

  /* ---------------- Snowball English stemmer (Porter2), NLTK semantics ---------------- */
  var VOWELS = "aeiouy";
  var DOUBLE_CONS = ["bb", "dd", "ff", "gg", "mm", "nn", "pp", "rr", "tt"];
  var LI_ENDING = "cdeghkmnrt";
  var STEP0 = ["'s'", "'s", "'"];
  var STEP1A = ["sses", "ied", "ies", "us", "ss", "s"];
  var STEP1B = ["eedly", "ingly", "edly", "eed", "ing", "ed"];
  var STEP2 = ["ization", "ational", "fulness", "ousness", "iveness", "tional", "biliti",
               "lessli", "entli", "ation", "alism", "aliti", "ousli", "iviti", "fulli",
               "enci", "anci", "abli", "izer", "ator", "alli", "bli", "ogi", "li"];
  var STEP3 = ["ational", "tional", "alize", "icate", "iciti", "ative", "ical", "ness", "ful"];
  var STEP4 = ["ement", "ance", "ence", "able", "ible", "ment", "ant", "ent", "ism", "ate",
               "iti", "ous", "ive", "ize", "ion", "al", "er", "ic"];
  var SPECIAL = {
    skis: "ski", skies: "sky", dying: "die", lying: "lie", tying: "tie", idly: "idl",
    gently: "gentl", ugly: "ugli", early: "earli", only: "onli", singly: "singl",
    sky: "sky", news: "news", howe: "howe", atlas: "atlas", cosmos: "cosmos", bias: "bias",
    andes: "andes", inning: "inning", innings: "inning", outing: "outing", outings: "outing",
    canning: "canning", cannings: "canning", herring: "herring", herrings: "herring",
    earring: "earring", earrings: "earring", proceed: "proceed", proceeds: "proceed",
    proceeded: "proceed", proceeding: "proceed", exceed: "exceed", exceeds: "exceed",
    exceeded: "exceed", exceeding: "exceed", succeed: "succeed", succeeds: "succeed",
    succeeded: "succeed", succeeding: "succeed"
  };

  function isVowel(c) { return c !== undefined && VOWELS.indexOf(c) >= 0; }
  function ends(s, suf) { return s.length >= suf.length && s.slice(s.length - suf.length) === suf; }
  function endsAny(s, list) { for (var i = 0; i < list.length; i++) if (ends(s, list[i])) return list[i]; return null; }
  function drop(s, n) { return s.length >= n ? s.slice(0, s.length - n) : ""; }
  function suffixReplace(original, oldSuf, nw) { return drop(original, oldSuf.length) + nw; }
  function at(s, i) { var k = i < 0 ? s.length + i : i; return k >= 0 && k < s.length ? s[k] : undefined; }

  function r1r2Standard(word) {
    var r1 = "", r2 = "", i;
    for (i = 1; i < word.length; i++) {
      if (!isVowel(word[i]) && isVowel(word[i - 1])) { r1 = word.slice(i + 1); break; }
    }
    for (i = 1; i < r1.length; i++) {
      if (!isVowel(r1[i]) && isVowel(r1[i - 1])) { r2 = r1.slice(i + 1); break; }
    }
    return [r1, r2];
  }

  function stemEn(input) {
    var word = String(input).toLowerCase();
    if (word.length <= 2) return word;
    if (Object.prototype.hasOwnProperty.call(SPECIAL, word)) return SPECIAL[word];

    word = word.replace(/[\u2019\u2018\u201b]/g, "'");
    if (word.charAt(0) === "'") word = word.slice(1);
    if (word.charAt(0) === "y") word = "Y" + word.slice(1);
    var chars = word.split("");
    for (var ci = 1; ci < chars.length; ci++) {
      if (isVowel(chars[ci - 1]) && chars[ci] === "y") chars[ci] = "Y";
    }
    word = chars.join("");

    var r1 = "", r2 = "", i, suf, r, found;
    if (word.indexOf("gener") === 0 || word.indexOf("commun") === 0 || word.indexOf("arsen") === 0) {
      r1 = (word.indexOf("commun") === 0) ? word.slice(6) : word.slice(5);
      for (i = 1; i < r1.length; i++) {
        if (!isVowel(r1[i]) && isVowel(r1[i - 1])) { r2 = r1.slice(i + 1); break; }
      }
    } else {
      r = r1r2Standard(word); r1 = r[0]; r2 = r[1];
    }

    /* STEP 0 */
    for (i = 0; i < STEP0.length; i++) {
      suf = STEP0[i];
      if (ends(word, suf)) { word = drop(word, suf.length); r1 = drop(r1, suf.length); r2 = drop(r2, suf.length); break; }
    }

    /* STEP 1a */
    for (i = 0; i < STEP1A.length; i++) {
      suf = STEP1A[i];
      if (ends(word, suf)) {
        if (suf === "sses") { word = drop(word, 2); r1 = drop(r1, 2); r2 = drop(r2, 2); }
        else if (suf === "ied" || suf === "ies") {
          if (word.length - suf.length > 1) { word = drop(word, 2); r1 = drop(r1, 2); r2 = drop(r2, 2); }
          else { word = drop(word, 1); r1 = drop(r1, 1); r2 = drop(r2, 1); }
        } else if (suf === "s") {
          found = false;
          var head = drop(word, 2);
          for (var h = 0; h < head.length; h++) if (isVowel(head[h])) { found = true; break; }
          if (found) { word = drop(word, 1); r1 = drop(r1, 1); r2 = drop(r2, 1); }
        }
        break;
      }
    }

    /* STEP 1b */
    for (i = 0; i < STEP1B.length; i++) {
      suf = STEP1B[i];
      if (ends(word, suf)) {
        if (suf === "eed" || suf === "eedly") {
          if (ends(r1, suf)) {
            word = suffixReplace(word, suf, "ee");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ee") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ee") : "";
          }
        } else {
          found = false;
          var body = drop(word, suf.length);
          for (var b = 0; b < body.length; b++) if (isVowel(body[b])) { found = true; break; }
          if (found) {
            word = drop(word, suf.length); r1 = drop(r1, suf.length); r2 = drop(r2, suf.length);
            if (ends(word, "at") || ends(word, "bl") || ends(word, "iz")) {
              word = word + "e"; r1 = r1 + "e";
              if (word.length > 5 || r1.length >= 3) r2 = r2 + "e";
            } else if (endsAny(word, DOUBLE_CONS)) {
              word = drop(word, 1); r1 = drop(r1, 1); r2 = drop(r2, 1);
            } else if ((r1 === "" && word.length >= 3 && !isVowel(at(word, -1)) &&
                        "wxY".indexOf(at(word, -1)) < 0 && isVowel(at(word, -2)) && !isVowel(at(word, -3))) ||
                       (r1 === "" && word.length === 2 && isVowel(at(word, 0)) && !isVowel(at(word, 1)))) {
              word = word + "e";
              if (r1.length > 0) r1 = r1 + "e";
              if (r2.length > 0) r2 = r2 + "e";
            }
          }
        }
        break;
      }
    }

    /* STEP 1c */
    if (word.length > 2 && (at(word, -1) === "y" || at(word, -1) === "Y") && !isVowel(at(word, -2))) {
      word = drop(word, 1) + "i";
      r1 = r1.length >= 1 ? drop(r1, 1) + "i" : "";
      r2 = r2.length >= 1 ? drop(r2, 1) + "i" : "";
    }

    /* STEP 2 */
    for (i = 0; i < STEP2.length; i++) {
      suf = STEP2[i];
      if (ends(word, suf)) {
        if (ends(r1, suf)) {
          if (suf === "tional") { word = drop(word, 2); r1 = drop(r1, 2); r2 = drop(r2, 2); }
          else if (suf === "enci" || suf === "anci" || suf === "abli") {
            word = drop(word, 1) + "e";
            r1 = r1.length >= 1 ? drop(r1, 1) + "e" : "";
            r2 = r2.length >= 1 ? drop(r2, 1) + "e" : "";
          } else if (suf === "entli") { word = drop(word, 2); r1 = drop(r1, 2); r2 = drop(r2, 2); }
          else if (suf === "izer" || suf === "ization") {
            word = suffixReplace(word, suf, "ize");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ize") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ize") : "";
          } else if (suf === "ational" || suf === "ation" || suf === "ator") {
            word = suffixReplace(word, suf, "ate");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ate") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ate") : "e";
          } else if (suf === "alism" || suf === "aliti" || suf === "alli") {
            word = suffixReplace(word, suf, "al");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "al") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "al") : "";
          } else if (suf === "fulness") { word = drop(word, 4); r1 = drop(r1, 4); r2 = drop(r2, 4); }
          else if (suf === "ousli" || suf === "ousness") {
            word = suffixReplace(word, suf, "ous");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ous") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ous") : "";
          } else if (suf === "iveness" || suf === "iviti") {
            word = suffixReplace(word, suf, "ive");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ive") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ive") : "e";
          } else if (suf === "biliti" || suf === "bli") {
            word = suffixReplace(word, suf, "ble");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ble") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ble") : "";
          } else if (suf === "ogi" && at(word, -4) === "l") {
            word = drop(word, 1); r1 = drop(r1, 1); r2 = drop(r2, 1);
          } else if (suf === "fulli" || suf === "lessli") {
            word = drop(word, 2); r1 = drop(r1, 2); r2 = drop(r2, 2);
          } else if (suf === "li" && LI_ENDING.indexOf(at(word, -3)) >= 0) {
            word = drop(word, 2); r1 = drop(r1, 2); r2 = drop(r2, 2);
          }
        }
        break;
      }
    }

    /* STEP 3 */
    for (i = 0; i < STEP3.length; i++) {
      suf = STEP3[i];
      if (ends(word, suf)) {
        if (ends(r1, suf)) {
          if (suf === "tional") { word = drop(word, 2); r1 = drop(r1, 2); r2 = drop(r2, 2); }
          else if (suf === "ational") {
            word = suffixReplace(word, suf, "ate");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ate") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ate") : "";
          } else if (suf === "alize") { word = drop(word, 3); r1 = drop(r1, 3); r2 = drop(r2, 3); }
          else if (suf === "icate" || suf === "iciti" || suf === "ical") {
            word = suffixReplace(word, suf, "ic");
            r1 = r1.length >= suf.length ? suffixReplace(r1, suf, "ic") : "";
            r2 = r2.length >= suf.length ? suffixReplace(r2, suf, "ic") : "";
          } else if (suf === "ful" || suf === "ness") {
            word = drop(word, suf.length); r1 = drop(r1, suf.length); r2 = drop(r2, suf.length);
          } else if (suf === "ative" && ends(r2, suf)) {
            word = drop(word, 5); r1 = drop(r1, 5); r2 = drop(r2, 5);
          }
        }
        break;
      }
    }

    /* STEP 4 */
    for (i = 0; i < STEP4.length; i++) {
      suf = STEP4[i];
      if (ends(word, suf)) {
        if (ends(r2, suf)) {
          if (suf === "ion") {
            if (at(word, -4) === "s" || at(word, -4) === "t") {
              word = drop(word, 3); r1 = drop(r1, 3); r2 = drop(r2, 3);
            }
          } else {
            word = drop(word, suf.length); r1 = drop(r1, suf.length); r2 = drop(r2, suf.length);
          }
        }
        break;
      }
    }

    /* STEP 5 */
    if (ends(r2, "l") && at(word, -2) === "l") word = drop(word, 1);
    else if (ends(r2, "e")) word = drop(word, 1);
    else if (ends(r1, "e")) {
      if (word.length >= 4 && (isVowel(at(word, -2)) || "wxY".indexOf(at(word, -2)) >= 0 ||
          !isVowel(at(word, -3)) || isVowel(at(word, -4)))) word = drop(word, 1);
    }
    return word.split("Y").join("y");
  }

  function makeProcessor(stopAr, stopEn) {
    var STOP = new Set(), i;
    for (i = 0; i < stopAr.length; i++) STOP.add(stopAr[i]);
    for (i = 0; i < stopEn.length; i++) STOP.add(stopEn[i]);
    STOP.add("\u0627\u0644");

    function stemOf(token) { return isArabic(token) ? stemAr(token) : stemEn(token); }

    function tokensWithStems(text) {
      var out = [], raw, norm, m;
      var matches = String(text).toLowerCase().match(WORD_RE) || [];
      for (var k = 0; k < matches.length; k++) {
        raw = matches[k];
        norm = normalizeAr(raw);
        if (norm.length < 2 || STOP.has(norm)) continue;
        out.push([raw, stemOf(norm)]);
      }
      return out;
    }

    function preprocess(text) {
      return tokensWithStems(text).map(function (p) { return p[1]; });
    }

    return { tokensWithStems: tokensWithStems, preprocess: preprocess, stemOf: stemOf, STOP: STOP };
  }

  root.DawwarText = {
    WORD_RE: WORD_RE, normalizeAr: normalizeAr, isArabic: isArabic, stemAr: stemAr,
    stemEn: stemEn, makeProcessor: makeProcessor
  };
})(typeof window !== "undefined" ? window : globalThis);

if (typeof module !== "undefined" && module.exports) module.exports = globalThis.DawwarText;
