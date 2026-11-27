"use strict";

/* ============================================================
   AI Video Editor — static front end
   - Local video preview only (object URL, nothing uploaded)
   - Client-side AI plan generator (keyword based)
   - Edit requests saved in localStorage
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
  $("fileName").textContent = currentFile.name;
  $("fileSize").textContent = formatSize(currentFile.size);
  $("removeBtn").hidden = false;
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
  $("fileName").textContent = "Koi video nahi lagi";
  $("fileSize").textContent = "";
  $("removeBtn").hidden = true;
  $("tlClip").textContent = "Video lagao — clip yahan ayega";
  $("tlDuration").textContent = "--:--";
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

function toggleEffect(id) {
  var i = selectedEffects.indexOf(id);
  if (i === -1) selectedEffects.push(id); else selectedEffects.splice(i, 1);
  renderEffectsGrid();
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
  renderEffectsGrid();
  renderPlanChips();
  showNotice("Plan tayyar hai — effects check karo, phir \"AI Edit Karo\" dabao.", false);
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
    $("media").scrollIntoView({ behavior: "smooth", block: "start" });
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
  showNotice("Request bhej di gayi ✅ — \"Edited Videos\" mein sab se upar hai. Stage: " + STAGES[0] + ".", false);
  $("edited").scrollIntoView({ behavior: "smooth", block: "start" });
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

/* ---------- Rail navigation ---------- */
function initRail() {
  var items = document.querySelectorAll(".rail-item");
  items.forEach(function (item) {
    item.addEventListener("click", function () {
      items.forEach(function (i) { i.classList.remove("active"); });
      item.classList.add("active");
      var target = item.getAttribute("data-target");
      if (target === "aiedit") {
        $("aiedit").scrollIntoView({ behavior: "smooth", block: "start" });
        $("promptBox").focus({ preventScroll: true });
      } else if (target === "media") {
        $("media").scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (target === "effects") {
        $("effects").scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (target === "kaam") {
        $("kaam").scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (target === "edited") {
        $("edited").scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", function () {
  var fileInput = $("fileInput");
  var dropZone = $("dropZone");

  $("pickBtn").addEventListener("click", function () { fileInput.click(); });
  $("pickBtnEmpty").addEventListener("click", function () { fileInput.click(); });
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

  /* Duration label is a bonus only — the preview never waits for it. */
  $("preview").addEventListener("loadedmetadata", function () {
    $("tlDuration").textContent = formatTime($("preview").duration);
  });

  $("planBtn").addEventListener("click", generatePlan);
  $("submitBtn").addEventListener("click", submitJob);

  renderEffectsGrid();
  renderJobs();
  initRail();
});
