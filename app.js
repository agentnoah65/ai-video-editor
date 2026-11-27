"use strict";

/* ============================================================
   AI Video Editor — static front end
   - Local video preview only (object URL, nothing uploaded)
   - Client-side AI plan generator (keyword based)
   - Edit requests saved in localStorage
   - Live Browser: animated effect sequence on her own video
     with a real-time activity feed driven by the animations
   ============================================================ */

var STORAGE_KEY = "aiVideoEditorRequests";
var STAGES = ["Request bheji gayi", "Edit ho raha hai", "Ready video"];

/* Effects catalogue: id -> display info */
var EFFECTS = [
  { id: "popup",    label: "+1 Popup",    icon: "➕" },
  { id: "scanner",  label: "Scanner",     icon: "🎯" },
  { id: "glitch",   label: "Glitch",      icon: "📺" },
  { id: "redflash", label: "Red Flash",   icon: "🔴" },
  { id: "zoom",     label: "Zoom Punch",  icon: "🔍" },
  { id: "captions", label: "Captions",    icon: "💬" },
  { id: "slowmo",   label: "Slow-Mo",     icon: "🐢" },
  { id: "sfx",      label: "Sound Effect",icon: "🔔" },
  { id: "text",     label: "Text Slide",  icon: "🔤" }
];

function effectLabel(id) {
  for (var i = 0; i < EFFECTS.length; i++) {
    if (EFFECTS[i].id === id) return EFFECTS[i].label;
  }
  return id;
}

/* Keyword map for the plan generator.
   Checked in order, multi-word phrases first inside each group.
   `fly` maps onto the popup effect plus a note (popup flies to the corner counter). */
var KEYWORD_MAP = [
  { id: "scanner",  words: ["scanner", "scan", "track", "tracking", "scanner lagao"] },
  { id: "glitch",   words: ["glitch", "glitch out"] },
  { id: "popup",    words: ["+1 popup", "+1", "popup", "pop up", "pop-up", "counter", "melon"] },
  { id: "redflash", words: ["red flash", "crystals red", "crystal red", "red karo", "flash red", "flash"] },
  { id: "zoom",     words: ["zoom", "punch in", "punch-in", "punch"] },
  { id: "captions", words: ["captions", "caption", "subtitles", "subtitle"] },
  { id: "slowmo",   words: ["slow-mo", "slow mo", "slow motion", "slowmo", "slow"] },
  { id: "sfx",      words: ["sound effect", "sound effects", "sfx", "ding", "awaz", "sound"] },
  { id: "text",     words: ["text slide", "slide up", "text", "title", "likh do", "likho"] },
  { id: "fly",      words: ["fly up", "fly", "counter corner", "corner counter", "top right"] }
];

/* Pure plan builder — takes raw description text, returns a plan object. */
function buildPlan(rawText) {
  var text = " " + String(rawText || "").toLowerCase() + " ";
  var found = [];
  var notes = [];
  var flyToCorner = false;

  for (var i = 0; i < KEYWORD_MAP.length; i++) {
    var group = KEYWORD_MAP[i];
    var hit = false;
    for (var j = 0; j < group.words.length; j++) {
      if (text.indexOf(group.words[j]) !== -1) { hit = true; break; }
    }
    if (!hit) continue;
    if (group.id === "fly") {
      flyToCorner = true;
      if (found.indexOf("popup") === -1) found.push("popup");
    } else if (found.indexOf(group.id) === -1) {
      found.push(group.id);
    }
  }

  var isDefault = found.length === 0;
  if (isDefault) {
    found = ["zoom", "captions"];
  }
  if (flyToCorner && found.indexOf("popup") !== -1) {
    notes.push("Popup fly karke top-right corner counter tak jayega.");
  }

  /* Caption suggestion based on what matched */
  var caption;
  if (found.indexOf("popup") !== -1) {
    caption = "Har action par \"+1\" popup text — counter style";
  } else if (found.indexOf("text") !== -1) {
    caption = "Bara bold text slide-up — description wala text use hoga";
  } else if (found.indexOf("captions") !== -1) {
    caption = "Word-by-word auto captions, neeche center mein";
  } else {
    caption = "Koi caption nahi — sirf effects lagenge";
  }

  /* Trim note */
  var trim;
  if (/trim|cut karo|kaat|start se|end se|chota karo/.test(text)) {
    trim = "Description ke hisab se trim/cut hoga — exact hisa edit ke waqt confirm hoga";
  } else if (isDefault) {
    trim = "Start/end ke khaali hisse trim ho jayenge";
  } else {
    trim = "Poora clip use hoga — koi trim nahi";
  }

  if (isDefault) {
    notes.push("Koi ready effect match nahi hua — aap ki description bilkul wese hi parhi jayegi jese likhi hai. Basic plan (trim + captions + zoom) bana diya hai, effects neeche se khud bhi chun sakte hain.");
  }

  return { effects: found, caption: caption, trim: trim, notes: notes, isDefault: isDefault };
}

/* Pull the slide text out of a description: a quoted chunk first,
   then an XP-style token, else a generic "+XP". */
function extractSlideText(desc) {
  var d = String(desc || "");
  var q = d.match(/["“”'‘’]([^"“”'‘’]{1,28})["“”'‘’]/);
  if (q && q[1].trim()) return q[1].trim();
  var xp = d.match(/\b\d+\s?XP\+?\b/i);
  if (xp) return xp[0].toUpperCase().replace(/\s/g, "");
  if (/xp\+/i.test(d)) return "XP+";
  return "+XP";
}

/* ---------- State ---------- */
var currentFile = null;      // { name, size }
var currentObjectUrl = null;
var selectedEffects = [];    // effect ids currently in the plan

/* ---------- DOM helpers ---------- */
function $(id) { return document.getElementById(id); }

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

function formatTime(sec) {
  if (!isFinite(sec) || sec == null) return "--:--";
  sec = Math.max(0, Math.round(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
}

function showNotice(msg, isError) {
  var n = $("notice");
  n.textContent = msg;
  n.className = "notice" + (isError ? " error" : "");
  n.hidden = false;
}

function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* ---------- Video attach ---------- */
function attachFile(file) {
  if (!file) return;
  /* Accept any video file, including ones with an empty MIME type. */
  var looksVideo = !file.type || file.type.indexOf("video") === 0 ||
    /\.(mp4|mov|webm|mkv|avi|m4v|3gp)$/i.test(file.name || "");
  if (!looksVideo) {
    showNotice("Ye file video nahi lagti — koi video file lagao.", true);
    return;
  }
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  currentObjectUrl = URL.createObjectURL(file);
  currentFile = { name: file.name || "video", size: file.size || 0 };

  var video = $("preview");
  /* Show the preview IMMEDIATELY — never wait for metadata/duration first. */
  video.src = currentObjectUrl;
  video.hidden = false;
  $("stageEmpty").hidden = true;

  /* The Live Browser stage uses the same source. */
  var lv = $("liveVideo");
  lv.src = currentObjectUrl;
  lv.hidden = false;
  $("liveEmpty").hidden = true;

  $("mediaCard").hidden = false;
  $("mediaName").textContent = currentFile.name;
  $("mediaSize").textContent = formatSize(currentFile.size);
  $("propEmpty").hidden = true;
  $("propDetails").hidden = false;
  $("propName").textContent = currentFile.name;
  $("propSize").textContent = formatSize(currentFile.size);
  $("propDur").textContent = "—";
  $("propRes").textContent = "—";
  $("tlClip").textContent = currentFile.name;
  showNotice("Video lag gayi: " + currentFile.name + " — ab apna edit likho aur plan banao.", false);
}

function detachFile() {
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
  currentObjectUrl = null;
  currentFile = null;
  var video = $("preview");
  video.removeAttribute("src");
  video.load();
  video.hidden = true;
  $("stageEmpty").hidden = false;
  var lv = $("liveVideo");
  lv.removeAttribute("src");
  lv.load();
  lv.hidden = true;
  $("liveEmpty").hidden = false;
  $("mediaCard").hidden = true;
  $("propEmpty").hidden = false;
  $("propDetails").hidden = true;
  $("tlClip").textContent = "Video lagao — clip yahan ayega";
  $("tlDuration").textContent = "--:--";
  $("timeLabel").textContent = "00:00 / --:--";
  $("fileInput").value = "";
}

/* ---------- Effects grid + plan rendering ---------- */
function renderEffectsGrid() {
  var grid = $("effectsGrid");
  grid.innerHTML = "";
  EFFECTS.forEach(function (fx) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "effect" + (selectedEffects.indexOf(fx.id) !== -1 ? " on" : "");
    b.setAttribute("data-effect", fx.id);
    var icon = document.createElement("span");
    icon.className = "fx-icon";
    icon.textContent = fx.icon;
    b.appendChild(icon);
    b.appendChild(document.createTextNode(fx.label));
    b.addEventListener("click", function () { toggleEffect(fx.id); });
    grid.appendChild(b);
  });
}

function renderPlanChips() {
  var wrap = $("planChips");
  wrap.innerHTML = "";
  if (selectedEffects.length === 0) {
    var none = document.createElement("span");
    none.className = "chip none";
    none.textContent = "Koi effect nahi chuna";
    wrap.appendChild(none);
    return;
  }
  selectedEffects.forEach(function (id) {
    var c = document.createElement("span");
    c.className = "chip";
    c.textContent = effectLabel(id);
    wrap.appendChild(c);
  });
}

function renderTlFx() {
  var wrap = $("tlFxBlocks");
  wrap.innerHTML = "";
  if (selectedEffects.length === 0) {
    var s = document.createElement("span");
    s.className = "tl-none";
    s.textContent = "Effects yahan ayenge";
    wrap.appendChild(s);
    return;
  }
  selectedEffects.forEach(function (id) {
    var b = document.createElement("span");
    b.className = "tl-fx-block";
    b.textContent = effectLabel(id);
    wrap.appendChild(b);
  });
}

function toggleEffect(id) {
  var i = selectedEffects.indexOf(id);
  if (i === -1) selectedEffects.push(id); else selectedEffects.splice(i, 1);
  renderEffectsGrid();
  renderTlFx();
  if (!$("planCard").hidden) renderPlanChips();
}

function generatePlan() {
  var text = $("promptBox").value;
  var plan = buildPlan(text);
  selectedEffects = plan.effects.slice();
  $("planCaption").textContent = plan.caption;
  $("planTrim").textContent = plan.trim;
  $("planNote").textContent = plan.notes.join(" ");
  $("planCard").hidden = false;
  $("planEmpty").hidden = true;
  renderEffectsGrid();
  renderPlanChips();
  renderTlFx();
  showNotice("Plan tayyar hai — effects check karo, phir \"AI Edit Karo\" dabao.", false);
}

/* ============================================================
   LIVE BROWSER — animated effect sequence + live activity feed
   ============================================================ */
var liveRunId = 0;

function feedTime() {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

function addFeed(msg, cls) {
  var feed = $("liveFeed");
  var idle = feed.querySelector(".feed-item.idle");
  if (idle) idle.remove();
  var li = document.createElement("li");
  li.className = "feed-item" + (cls ? " " + cls : "");
  var t = document.createElement("span");
  t.className = "feed-time";
  t.textContent = feedTime();
  var m = document.createElement("span");
  m.className = "feed-msg";
  m.textContent = msg;
  li.appendChild(t);
  li.appendChild(m);
  feed.appendChild(li);
  feed.scrollTop = feed.scrollHeight;
}

function setProgress(pct) { $("liveProgress").style.width = pct + "%"; }

function setStatus(word, cls) {
  var s = $("liveStatus");
  s.textContent = word;
  s.className = "live-status" + (cls ? " " + cls : "");
}

function resetLiveOverlays() {
  ["fxScan", "fxRed", "fxSlow", "fxSfx", "fxSlide", "fxCaption"].forEach(function (id) {
    $(id).hidden = true;
  });
  $("popupLayer").innerHTML = "";
  $("counterVal").textContent = "0";
  $("liveCounter").hidden = true;
  $("captionText").textContent = "";
  $("liveFrame").classList.remove("glitching", "zooming");
  var lv = $("liveVideo");
  try { lv.playbackRate = 1; } catch (e) { /* no source yet */ }
}

/* --- Individual effect animations (each returns a Promise) --- */
function fxScanner() {
  var el = $("fxScan");
  el.hidden = false;
  var anim = el.animate(
    [{ left: "-90px" }, { left: "100%" }],
    { duration: 1600, easing: "ease-in-out" }
  );
  return anim.finished.catch(function () {}).then(function () { el.hidden = true; });
}

function fxGlitch() {
  var frame = $("liveFrame");
  frame.classList.add("glitching");
  return wait(1500).then(function () { frame.classList.remove("glitching"); });
}

function fxRedFlash() {
  var el = $("fxRed");
  el.hidden = false;
  var anim = el.animate(
    [{ opacity: 0 }, { opacity: 1 }, { opacity: 0.12 }, { opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }, { opacity: 0 }],
    { duration: 1700, easing: "ease-in-out" }
  );
  return anim.finished.catch(function () {}).then(function () { el.hidden = true; });
}

function fxZoom() {
  var frame = $("liveFrame");
  function punch() {
    return new Promise(function (resolve) {
      frame.classList.remove("zooming");
      void frame.offsetWidth; /* restart the CSS animation */
      frame.classList.add("zooming");
      setTimeout(function () { frame.classList.remove("zooming"); resolve(); }, 600);
    });
  }
  return punch().then(function () { return wait(140); }).then(punch);
}

function fxPopup() {
  var stage = $("liveStage");
  var counter = $("liveCounter");
  counter.hidden = false;
  var layer = $("popupLayer");
  var count = 0;
  function one(i) {
    return new Promise(function (resolve) {
      var sr = stage.getBoundingClientRect();
      var cr = counter.getBoundingClientRect();
      var startX = sr.width * (0.42 + i * 0.09);
      var startY = sr.height * 0.62;
      var badge = document.createElement("div");
      badge.className = "popup-badge";
      badge.textContent = "+1";
      badge.style.left = startX + "px";
      badge.style.top = startY + "px";
      layer.appendChild(badge);
      var dx = (cr.left - sr.left + cr.width / 2) - startX;
      var dy = (cr.top - sr.top + cr.height / 2) - startY;
      var anim = badge.animate(
        [
          { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
          { transform: "translate(-50%,-50%) scale(1.25)", opacity: 1, offset: 0.25 },
          { transform: "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px)) scale(.32)", opacity: 0.9 }
        ],
        { duration: 680, easing: "ease-in" }
      );
      anim.finished.catch(function () {}).then(function () {
        badge.remove();
        count++;
        $("counterVal").textContent = String(count);
        resolve();
      });
    });
  }
  return one(0)
    .then(function () { return wait(130); })
    .then(function () { return one(1); })
    .then(function () { return wait(130); })
    .then(function () { return one(2); });
}

function fxCaptions(ctx) {
  var bar = $("fxCaption");
  var span = $("captionText");
  var full = ctx.desc && ctx.desc.trim()
    ? (ctx.desc.trim().length <= 70 ? ctx.desc.trim() : ctx.desc.trim().slice(0, 70) + "…")
    : ctx.caption;
  bar.hidden = false;
  span.textContent = "";
  var step = Math.max(14, Math.min(30, Math.floor(2100 / Math.max(1, full.length))));
  var i = 0;
  return new Promise(function (resolve) {
    var timer = setInterval(function () {
      i++;
      span.textContent = full.slice(0, i);
      if (i >= full.length) {
        clearInterval(timer);
        setTimeout(resolve, 550);
      }
    }, step);
  });
}

function fxSlowmo() {
  var badge = $("fxSlow");
  var lv = $("liveVideo");
  badge.hidden = false;
  if (currentObjectUrl) {
    try { lv.playbackRate = 0.4; } catch (e) { /* ignore */ }
    return wait(2500).then(function () {
      try { lv.playbackRate = 1; } catch (e) { /* ignore */ }
      badge.hidden = true;
    });
  }
  return wait(1300).then(function () { badge.hidden = true; });
}

function fxSfx() {
  var el = $("fxSfx");
  el.hidden = false;
  return wait(1400).then(function () { el.hidden = true; });
}

function fxText(ctx) {
  $("slideText").textContent = extractSlideText(ctx.desc);
  var el = $("fxSlide");
  el.hidden = false;
  return wait(1700).then(function () { el.hidden = true; });
}

var FX_RUNNERS = {
  scanner: fxScanner,
  glitch: fxGlitch,
  redflash: fxRedFlash,
  zoom: fxZoom,
  popup: fxPopup,
  captions: fxCaptions,
  slowmo: fxSlowmo,
  sfx: fxSfx,
  text: fxText
};

async function runLiveSequence(job) {
  var token = ++liveRunId;
  var fx = (job.effects || []).slice();
  var plan = buildPlan(job.description || "");
  var ctx = { desc: job.description || "", caption: plan.caption };

  resetLiveOverlays();
  $("liveDone").hidden = true;
  $("liveBadge").classList.add("running");
  setStatus("Live", "live");
  setProgress(0);
  $("liveFeed").innerHTML = "";

  addFeed("Request mil gayi — " + (job.videoName || "video"), "start");
  var lv = $("liveVideo");
  if (currentObjectUrl) {
    try { var p = lv.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ }
    addFeed("Video live stage par chal rahi hai", "");
  } else {
    addFeed("Video nahi lagi — effects khaali stage par chalenge", "");
  }
  await wait(450);
  if (token !== liveRunId) return;

  if (fx.length === 0) {
    addFeed("Koi effect nahi chuna — request sirf description ke sath gayi hai", "");
    setProgress(100);
  }

  for (var i = 0; i < fx.length; i++) {
    if (token !== liveRunId) return;
    var id = fx[i];
    addFeed(effectLabel(id) + " chal raha hai…", "start");
    try { await FX_RUNNERS[id](ctx); } catch (e) { /* one bad effect never stops the show */ }
    if (token !== liveRunId) return;
    addFeed(effectLabel(id) + " ho gaya ✓", "done");
    setProgress(Math.round(((i + 1) / fx.length) * 100));
    await wait(200);
  }

  if (token !== liveRunId) return;
  addFeed("Live preview mukammal — request line mein lag gayi ✓", "done");
  setStatus("Tayyar", "done");
  $("liveBadge").classList.remove("running");
  $("liveDone").hidden = false;
  try { lv.pause(); } catch (e) { /* ignore */ }
}

/* ---------- Edit requests (localStorage) ---------- */
function loadJobs() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    var arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function saveJobs(jobs) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs)); } catch (e) { /* storage full/blocked — list still renders this session */ }
}

function submitJob() {
  if (!currentFile) {
    showNotice("Pehle video lagao — baghair video ke request nahi bhej sakti.", true);
    document.querySelector(".player-col").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  var description = $("promptBox").value.trim();
  if (selectedEffects.length === 0 && !description) {
    showNotice("Apna edit likho ya kam az kam ek effect chuno — khaali request nahi jayegi.", true);
    return;
  }
  var job = {
    id: "job-" + Date.now(),
    videoName: currentFile.name,
    videoSize: currentFile.size,
    description: description,
    effects: selectedEffects.slice(),
    createdAt: new Date().toISOString(),
    stage: 0
  };
  var jobs = loadJobs();
  jobs.unshift(job);
  saveJobs(jobs);
  renderJobs();
  showNotice("Request bhej di gayi ✅ — Live Browser mein kaam live dekho.", false);
  $("liveSection").scrollIntoView({ behavior: "smooth", block: "start" });
  runLiveSequence(job);
}

function deleteJob(id) {
  var jobs = loadJobs().filter(function (j) { return j.id !== id; });
  saveJobs(jobs);
  renderJobs();
}

function renderJobs() {
  var list = $("jobsList");
  var jobs = loadJobs();
  list.innerHTML = "";
  $("jobsEmpty").hidden = jobs.length > 0;

  jobs.forEach(function (job) {
    var card = document.createElement("div");
    card.className = "job";

    var head = document.createElement("div");
    head.className = "job-head";
    var left = document.createElement("div");
    var name = document.createElement("div");
    name.className = "job-name";
    name.textContent = job.videoName || "video";
    var meta = document.createElement("div");
    meta.className = "job-meta";
    var when = job.createdAt ? new Date(job.createdAt) : null;
    meta.textContent = formatSize(job.videoSize || 0) +
      (when && !isNaN(when.getTime()) ? " • " + when.toLocaleString() : "");
    left.appendChild(name);
    left.appendChild(meta);
    var del = document.createElement("button");
    del.type = "button";
    del.className = "job-del";
    del.textContent = "Delete";
    del.addEventListener("click", function () { deleteJob(job.id); });
    head.appendChild(left);
    head.appendChild(del);
    card.appendChild(head);

    if (job.description) {
      var d = document.createElement("p");
      d.className = "job-desc";
      d.textContent = "“" + job.description + "”";
      card.appendChild(d);
    }

    if (job.effects && job.effects.length) {
      var chips = document.createElement("div");
      chips.className = "chips";
      job.effects.forEach(function (id) {
        var c = document.createElement("span");
        c.className = "chip";
        c.textContent = effectLabel(id);
        chips.appendChild(c);
      });
      card.appendChild(chips);
    }

    /* Stage tracker */
    var stage = typeof job.stage === "number" ? job.stage : 0;
    var tracker = document.createElement("div");
    tracker.className = "tracker";
    STAGES.forEach(function (label, idx) {
      if (idx > 0) {
        var line = document.createElement("div");
        line.className = "tracker-line" + (idx <= stage ? " done" : "");
        tracker.appendChild(line);
      }
      var step = document.createElement("div");
      step.className = "tracker-step" + (idx < stage ? " done" : idx === stage ? " now" : "");
      var dot = document.createElement("div");
      dot.className = "tracker-dot";
      var lab = document.createElement("div");
      lab.className = "tracker-label";
      lab.textContent = label;
      step.appendChild(dot);
      step.appendChild(lab);
      tracker.appendChild(step);
    });
    card.appendChild(tracker);

    var note = document.createElement("p");
    note.className = "job-note";
    note.textContent = stage >= STAGES.length - 1
      ? "Ready video yahan play/download ke liye milegi."
      : "Edited video tayyar hote hi yahan ajayegi — stage peeche edit ke hisab se aage barhta hai.";
    card.appendChild(note);

    list.appendChild(card);
  });
}

/* ---------- Left panel tabs (CapCut style) ---------- */
function switchTab(name) {
  document.querySelectorAll(".tab").forEach(function (t) {
    t.classList.toggle("active", t.getAttribute("data-tab") === name);
  });
  $("tabMedia").hidden = name !== "media";
  $("tabAi").hidden = name !== "ai";
  $("tabEffects").hidden = name !== "effects";
}

function initTabs() {
  document.querySelectorAll(".tab").forEach(function (t) {
    t.addEventListener("click", function () { switchTab(t.getAttribute("data-tab")); });
  });
}

/* ---------- Mobile bottom toolbar ---------- */
function initMobileBar() {
  document.querySelectorAll(".mb-item").forEach(function (item) {
    item.addEventListener("click", function () {
      var target = item.getAttribute("data-target");
      if (target === "live") {
        $("liveSection").scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (target === "edited") {
        $("edited").scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        switchTab(target);
        document.querySelector(".left-panel").scrollIntoView({ behavior: "smooth", block: "start" });
        if (target === "ai") $("promptBox").focus({ preventScroll: true });
      }
    });
  });
}

/* ---------- Player controls ---------- */
var RATIOS = [["16:9", "16/9"], ["9:16", "9/16"], ["1:1", "1/1"], ["4:3", "4/3"]];
var ratioIdx = 0;

function initPlayer() {
  var video = $("preview");
  var playBtn = $("playBtn");

  playBtn.addEventListener("click", function () {
    if (!currentObjectUrl) { $("fileInput").click(); return; }
    if (video.paused) { video.play(); } else { video.pause(); }
  });
  video.addEventListener("play", function () { playBtn.textContent = "⏸"; });
  video.addEventListener("pause", function () { playBtn.textContent = "▶"; });
  video.addEventListener("timeupdate", function () {
    $("timeLabel").textContent = formatTime(video.currentTime) + " / " + formatTime(video.duration);
    var tracks = $("tlTracks");
    if (tracks && isFinite(video.duration) && video.duration > 0) {
      var labelW = 44;
      var w = tracks.clientWidth - labelW;
      $("playhead").style.left = (labelW + (video.currentTime / video.duration) * w) + "px";
    }
  });
  /* Duration/resolution are a bonus only — the preview never waits for them. */
  video.addEventListener("loadedmetadata", function () {
    $("tlDuration").textContent = formatTime(video.duration);
    $("timeLabel").textContent = formatTime(video.currentTime) + " / " + formatTime(video.duration);
    $("propDur").textContent = formatTime(video.duration);
    $("propRes").textContent = video.videoWidth && video.videoHeight
      ? video.videoWidth + " × " + video.videoHeight : "—";
  });

  $("ratioBtn").addEventListener("click", function () {
    ratioIdx = (ratioIdx + 1) % RATIOS.length;
    var label = RATIOS[ratioIdx][0];
    $("ratioBtn").textContent = label;
    var stage = $("dropZone");
    stage.style.aspectRatio = RATIOS[ratioIdx][1];
    if (label === "9:16") {
      stage.style.maxWidth = "330px";
      stage.style.margin = "0 auto";
    } else {
      stage.style.maxWidth = "";
      stage.style.margin = "";
    }
  });

  $("fsBtn").addEventListener("click", function () {
    try {
      if (document.fullscreenElement) { document.exitFullscreen(); }
      else if ($("playerWrap").requestFullscreen) { $("playerWrap").requestFullscreen(); }
    } catch (e) { /* fullscreen unavailable — ignore */ }
  });
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", function () {
  var fileInput = $("fileInput");
  var dropZone = $("dropZone");

  $("pickBtnMedia").addEventListener("click", function () { fileInput.click(); });
  $("pickBtnStage").addEventListener("click", function () { fileInput.click(); });
  $("removeBtn").addEventListener("click", detachFile);
  fileInput.addEventListener("change", function () {
    if (fileInput.files && fileInput.files[0]) attachFile(fileInput.files[0]);
  });

  ["dragenter", "dragover"].forEach(function (ev) {
    dropZone.addEventListener(ev, function (e) {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    dropZone.addEventListener(ev, function (e) {
      e.preventDefault();
      dropZone.classList.remove("dragover");
    });
  });
  dropZone.addEventListener("drop", function (e) {
    var files = e.dataTransfer && e.dataTransfer.files;
    if (files && files[0]) attachFile(files[0]);
  });

  $("planBtn").addEventListener("click", generatePlan);
  $("submitBtn").addEventListener("click", submitJob);
  $("submitBtnTop").addEventListener("click", submitJob);

  renderEffectsGrid();
  renderTlFx();
  renderJobs();
  initTabs();
  initMobileBar();
  initPlayer();
});
