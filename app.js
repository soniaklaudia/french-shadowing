(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const synth = window.speechSynthesis;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  // ---------- Stan ----------
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem("fs-" + key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) { localStorage.setItem("fs-" + key, JSON.stringify(value)); }
  };

  const state = {
    customTexts: store.get("custom", []),
    progress: store.get("progress", {}),
    settings: Object.assign({
      voice: "", rate: 0.9, mode: "echo", reps: 2, pause: 1.3,
      showFr: true, showPl: false, autoNext: true, autoCheck: false
    }, store.get("settings", {})),
    textId: store.get("lastText", null),
    idx: 0,
    runToken: 0,
    playing: false,
    voices: [],
    utterance: null,
    recorder: null,
    recording: false,
    myAudioUrl: null
  };

  const allTexts = () => [...window.TEXTS, ...state.customTexts];
  const currentText = () => allTexts().find(t => t.id === state.textId) || allTexts()[0];
  const currentSentence = () => currentText().sentences[state.idx];

  // ---------- Głosy ----------
  function loadVoices() {
    const fr = synth.getVoices().filter(v => v.lang.toLowerCase().startsWith("fr"));
    // Najpierw fr-FR, potem głosy wyższej jakości
    const quality = (v) =>
      (v.lang === "fr-FR" ? 4 : 0) +
      (/google|amélie|amelie|thomas|denise|henri|natural|premium|enhanced/i.test(v.name) ? 2 : 0) +
      (v.localService ? 0 : 1);
    fr.sort((a, b) => quality(b) - quality(a));
    state.voices = fr;

    const sel = $("voice");
    sel.innerHTML = "";
    if (!fr.length) {
      sel.innerHTML = "<option>Brak francuskiego głosu – zainstaluj go w systemie</option>";
      return;
    }
    for (const v of fr) {
      const o = document.createElement("option");
      o.value = v.name;
      o.textContent = `${v.name} (${v.lang})`;
      sel.appendChild(o);
    }
    if (fr.some(v => v.name === state.settings.voice)) sel.value = state.settings.voice;
    else state.settings.voice = fr[0].name;
  }

  function speak(text, { highlight = true } = {}) {
    return new Promise((resolve) => {
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const voice = state.voices.find(v => v.name === state.settings.voice);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : "fr-FR";
      u.rate = state.settings.rate;
      state.utterance = u; // referencja chroni przed błędem GC w Chrome
      let start = 0;
      u.onstart = () => { start = performance.now(); };
      if (highlight) u.onboundary = (e) => highlightWord(e.charIndex);
      const finish = () => {
        clearWordHighlight();
        resolve(start ? performance.now() - start : text.length * 70 / state.settings.rate);
      };
      u.onend = finish;
      u.onerror = finish;
      synth.speak(u);
    });
  }

  function stopSpeech() {
    synth.cancel();
    clearWordHighlight();
  }

  // ---------- Renderowanie ----------
  function renderTextList() {
    const ul = $("text-list");
    ul.innerHTML = "";
    for (const t of allTexts()) {
      const done = (state.progress[t.id] || []).length;
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.className = t.id === currentText().id ? "active" : "";
      b.innerHTML = `<span class="t-title"></span>
        <span class="t-meta"><span></span><span>${done}/${t.sentences.length}</span></span>`;
      b.querySelector(".t-title").textContent = t.title;
      b.querySelector(".t-meta span").textContent = t.custom ? "Własny" : t.theme;
      b.onclick = () => selectText(t.id);
      li.appendChild(b);
      if (t.custom) {
        const del = document.createElement("button");
        del.className = "ghost t-del";
        del.textContent = "Usuń";
        del.style.cssText = "width:auto;padding:2px 8px;font-size:.75rem;margin-top:2px";
        del.onclick = () => deleteCustom(t.id);
        li.appendChild(del);
      }
      ul.appendChild(li);
    }
  }

  function renderText() {
    const t = currentText();
    $("text-title").textContent = t.title;
    $("text-theme").textContent = t.custom ? "Własny tekst" : t.theme;
    const ol = $("sentences");
    ol.innerHTML = "";
    const done = new Set(state.progress[t.id] || []);
    t.sentences.forEach((s, i) => {
      const li = document.createElement("li");
      li.dataset.i = i;
      if (done.has(i)) li.classList.add("done");
      const fr = document.createElement("div");
      fr.className = "fr";
      // Słowa jako spany – do podświetlania w trakcie czytania
      let pos = 0;
      for (const part of s.fr.split(/(\s+)/)) {
        if (/^\s+$/.test(part) || part === "") { fr.append(part); pos += part.length; continue; }
        const span = document.createElement("span");
        span.className = "w";
        span.dataset.start = pos;
        span.dataset.end = pos + part.length;
        span.textContent = part;
        fr.appendChild(span);
        pos += part.length;
      }
      li.appendChild(fr);
      if (s.pl) {
        const pl = document.createElement("div");
        pl.className = "pl";
        pl.textContent = s.pl;
        li.appendChild(pl);
      }
      li.onclick = () => {
        if (i === state.idx && !state.settings.showFr) { li.classList.toggle("reveal"); return; }
        stop();
        setIdx(i);
      };
      ol.appendChild(li);
    });
    updateCurrent();
    updateProgress();
  }

  function updateCurrent() {
    document.querySelectorAll("#sentences li").forEach(li => {
      const on = Number(li.dataset.i) === state.idx;
      li.classList.toggle("current", on);
      if (!on) li.classList.remove("reveal");
    });
    const cur = document.querySelector("#sentences li.current");
    if (cur) cur.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function updateProgress() {
    const t = currentText();
    const n = (state.progress[t.id] || []).length;
    $("progress-bar").style.width = (100 * n / t.sentences.length) + "%";
    $("progress-label").textContent = `${n}/${t.sentences.length} opanowanych`;
  }

  function highlightWord(charIndex) {
    clearWordHighlight();
    const li = document.querySelector("#sentences li.current");
    if (!li) return;
    for (const w of li.querySelectorAll(".w")) {
      if (charIndex >= +w.dataset.start && charIndex < +w.dataset.end) { w.classList.add("speaking"); break; }
    }
  }
  function clearWordHighlight() {
    document.querySelectorAll(".w.speaking").forEach(w => w.classList.remove("speaking"));
  }

  function setStatus(msg, speakNow = false) {
    const el = $("status");
    el.textContent = msg;
    el.classList.toggle("speak", speakNow);
  }

  function applyVisibility() {
    document.body.classList.toggle("hide-fr", !state.settings.showFr);
    document.body.classList.toggle("hide-pl", !state.settings.showPl);
  }

  // ---------- Nawigacja ----------
  function selectText(id) {
    stop();
    state.textId = id;
    state.idx = 0;
    store.set("lastText", id);
    resetFeedback();
    renderTextList();
    renderText();
  }

  function setIdx(i) {
    const n = currentText().sentences.length;
    state.idx = Math.max(0, Math.min(n - 1, i));
    resetFeedback();
    updateCurrent();
  }

  function toggleDone() {
    const t = currentText();
    const set = new Set(state.progress[t.id] || []);
    set.has(state.idx) ? set.delete(state.idx) : set.add(state.idx);
    state.progress[t.id] = [...set];
    store.set("progress", state.progress);
    document.querySelector(`#sentences li[data-i="${state.idx}"]`)?.classList.toggle("done", set.has(state.idx));
    updateProgress();
    renderTextList();
  }

  // ---------- Odtwarzanie ----------
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  async function play() {
    if (state.recording) await stopRecording();
    const token = ++state.runToken;
    state.playing = true;
    updatePlayButton();
    const live = () => token === state.runToken;
    const s = state.settings;
    const sentences = currentText().sentences;

    while (live()) {
      const sentence = sentences[state.idx];
      for (let r = 1; r <= s.reps && live(); r++) {
        const tag = s.reps > 1 ? ` (${r}/${s.reps})` : "";
        if (s.mode === "shadow") setStatus(`Mów razem z lektorem${tag}…`, true);
        else setStatus(`Słuchaj lektora${tag}…`);

        const dur = await speak(sentence.fr);
        if (!live()) return;

        if (s.mode === "echo") {
          const pauseMs = dur * s.pause + 400;
          setStatus(`🗣 Twoja kolej – powtórz${tag}`, true);
          if (s.autoCheck && Recognition) {
            const heard = await recognize(pauseMs + 1500);
            if (!live()) return;
            if (heard) showFeedback(heard, sentence.fr);
          } else {
            await sleep(pauseMs);
          }
        } else {
          await sleep(s.mode === "shadow" ? 700 : 400);
        }
      }
      if (!live()) return;
      if (!s.autoNext || state.idx >= sentences.length - 1) break;
      setIdx(state.idx + 1);
      await sleep(300);
    }
    if (live()) {
      state.playing = false;
      updatePlayButton();
      setStatus(state.idx >= sentences.length - 1 && s.autoNext ? "Koniec tekstu. Brawo! 🎉" : "Gotowe.");
    }
  }

  function stop() {
    state.runToken++;
    state.playing = false;
    stopSpeech();
    stopRecognition();
    updatePlayButton();
    setStatus("Zatrzymano.");
  }

  function updatePlayButton() {
    $("btn-play").textContent = state.playing ? "⏸ Pauza" : "▶ Start";
  }

  // ---------- Rozpoznawanie mowy ----------
  let activeRec = null;

  function recognize(maxMs) {
    return new Promise((resolve) => {
      if (!Recognition) return resolve("");
      const rec = new Recognition();
      rec.lang = "fr-FR";
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;
      let finalText = "", interim = "";
      let timer = null;
      rec.onresult = (e) => {
        interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalText += r[0].transcript + " ";
          else interim += r[0].transcript;
        }
        $("heard").textContent = (finalText + interim).trim();
      };
      const done = () => { clearTimeout(timer); activeRec = null; resolve((finalText + interim).trim()); };
      rec.onend = done;
      rec.onerror = () => {};
      try { rec.start(); } catch { return resolve(""); }
      activeRec = rec;
      if (maxMs) timer = setTimeout(() => rec.stop(), maxMs);
    });
  }

  function stopRecognition() {
    if (activeRec) { try { activeRec.stop(); } catch { /* ignore */ } }
  }

  // ---------- Nagrywanie ----------
  let recognitionPromise = null;

  async function startRecording() {
    stop();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setStatus("Brak dostępu do mikrofonu – zezwól na niego w przeglądarce.");
      return;
    }
    const chunks = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      if (state.myAudioUrl) URL.revokeObjectURL(state.myAudioUrl);
      state.myAudioUrl = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }));
      const audio = $("my-audio");
      audio.src = state.myAudioUrl;
      audio.hidden = false;
      $("btn-compare").hidden = false;
    };
    rec.start();
    state.recorder = rec;
    state.recording = true;
    $("btn-rec").classList.add("recording");
    $("btn-rec").textContent = "⏹ Zakończ nagrywanie";
    setStatus("🎙 Nagrywanie… przeczytaj zdanie na głos.", true);
    $("heard").textContent = "";
    recognitionPromise = Recognition ? recognize(0) : null;
  }

  async function stopRecording() {
    if (!state.recording) return;
    state.recording = false;
    state.recorder.stop();
    $("btn-rec").classList.remove("recording");
    $("btn-rec").textContent = "🎙 Nagraj się";
    setStatus("Nagranie gotowe – odsłuchaj albo porównaj z lektorem.");
    if (recognitionPromise) {
      stopRecognition();
      const heard = await recognitionPromise;
      recognitionPromise = null;
      if (heard) showFeedback(heard, currentSentence().fr);
      else setStatus("Nie rozpoznano mowy – spróbuj mówić głośniej lub bliżej mikrofonu.");
    }
  }

  async function compare() {
    stop();
    setStatus("Lektor…");
    await speak(currentSentence().fr);
    setStatus("Ty…");
    const audio = $("my-audio");
    audio.currentTime = 0;
    await audio.play().catch(() => {});
    await new Promise(r => { audio.onended = r; });
    setStatus("Porównanie zakończone.");
  }

  // ---------- Ocena ----------
  function normalize(w) {
    return w.toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/œ/g, "oe").replace(/æ/g, "ae")
      .replace(/[^a-z0-9]/g, "");
  }
  // Dzieli słowo na części (s'est → s, est; centres-villes → centres, villes)
  const subTokens = (w) => w.split(/['’\-]/).map(normalize).filter(Boolean);

  function lcsMatches(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--)
      for (let j = n - 1; j >= 0; j--)
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const matched = new Array(m).fill(false);
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { matched[i] = true; i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
      else j++;
    }
    return matched;
  }

  function showFeedback(heard, target) {
    const words = target.split(/\s+/).filter(Boolean);
    const flat = [], owner = [];
    words.forEach((w, wi) => subTokens(w).forEach(t => { flat.push(t); owner.push(wi); }));
    const heardTokens = heard.split(/\s+/).flatMap(subTokens);
    const matched = lcsMatches(flat, heardTokens);

    const okCount = matched.filter(Boolean).length;
    const score = flat.length ? Math.round(100 * okCount / flat.length) : 0;

    const wordOk = words.map((_, wi) => {
      const idxs = owner.map((o, k) => o === wi ? k : -1).filter(k => k >= 0);
      return idxs.length === 0 || idxs.every(k => matched[k]);
    });

    const diff = $("diff");
    diff.innerHTML = "";
    words.forEach((w, wi) => {
      const span = document.createElement("span");
      span.className = wordOk[wi] ? "ok" : "miss";
      span.textContent = w;
      diff.append(span, " ");
    });
    $("heard").textContent = heard;
    const sv = $("score-val");
    sv.textContent = score + "%";
    sv.style.color = score >= 85 ? "var(--green)" : score >= 60 ? "#d4a017" : "var(--red)";
    $("feedback").hidden = false;
    if (score >= 90 && !(state.progress[currentText().id] || []).includes(state.idx)) {
      setStatus(`Świetnie! ${score}% – możesz oznaczyć zdanie jako opanowane (D).`, true);
    }
  }

  function resetFeedback() {
    $("feedback").hidden = true;
    $("my-audio").hidden = true;
    $("btn-compare").hidden = true;
  }

  // ---------- Własne teksty ----------
  function splitSentences(text) {
    return (text.replace(/\s+/g, " ").match(/[^.!?…]+(?:[.!?…]+[»"”)]?|$)/g) || [])
      .map(s => s.trim())
      .filter(s => s.length > 1);
  }

  function addCustom(title, text) {
    const sentences = splitSentences(text).map(fr => ({ fr }));
    if (!sentences.length) return;
    const t = { id: "custom-" + Date.now(), title, custom: true, sentences };
    state.customTexts.push(t);
    store.set("custom", state.customTexts);
    selectText(t.id);
  }

  function deleteCustom(id) {
    if (!confirm("Usunąć ten tekst?")) return;
    state.customTexts = state.customTexts.filter(t => t.id !== id);
    delete state.progress[id];
    store.set("custom", state.customTexts);
    store.set("progress", state.progress);
    if (state.textId === id) selectText(allTexts()[0].id);
    else renderTextList();
  }

  // ---------- Ustawienia i zdarzenia ----------
  function saveSettings() { store.set("settings", state.settings); }

  function bindSettings() {
    const s = state.settings;
    const bind = (id, key, parse, onChange) => {
      const el = $(id);
      if (el.type === "checkbox") el.checked = s[key]; else el.value = s[key];
      onChange?.();
      el.addEventListener(el.type === "range" ? "input" : "change", () => {
        s[key] = el.type === "checkbox" ? el.checked : parse(el.value);
        onChange?.();
        saveSettings();
      });
    };
    bind("voice", "voice", String);
    bind("rate", "rate", Number, () => $("rate-out").textContent = s.rate.toFixed(2) + "×");
    bind("pause", "pause", Number, () => $("pause-out").textContent = s.pause.toFixed(1) + "×");
    bind("mode", "mode", String);
    bind("reps", "reps", v => Math.max(1, Math.min(10, parseInt(v) || 1)));
    bind("show-fr", "showFr", Boolean, applyVisibility);
    bind("show-pl", "showPl", Boolean, applyVisibility);
    bind("auto-next", "autoNext", Boolean);
    bind("auto-check", "autoCheck", Boolean);
  }

  function bindControls() {
    $("btn-play").onclick = () => state.playing ? (stop(), setStatus("Pauza – Start wznowi od bieżącego zdania.")) : play();
    $("btn-stop").onclick = stop;
    $("btn-prev").onclick = () => { const p = state.playing; stop(); setIdx(state.idx - 1); if (p) play(); };
    $("btn-next").onclick = () => { const p = state.playing; stop(); setIdx(state.idx + 1); if (p) play(); };
    $("btn-once").onclick = async () => { stop(); setStatus("Słuchaj…"); await speak(currentSentence().fr); setStatus(""); };
    $("btn-rec").onclick = () => state.recording ? stopRecording() : startRecording();
    $("btn-compare").onclick = compare;
    $("btn-done").onclick = toggleDone;
    $("btn-help").onclick = () => $("dlg-help").showModal();
    $("btn-custom").onclick = () => $("dlg-custom").showModal();
    $("dlg-custom").addEventListener("close", () => {
      const dlg = $("dlg-custom");
      if (dlg.returnValue === "ok") {
        addCustom($("custom-title").value.trim() || "Własny tekst", $("custom-text").value);
        $("custom-title").value = "";
        $("custom-text").value = "";
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select") || document.querySelector("dialog[open]")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const actions = {
        " ": () => $("btn-play").click(),
        arrowleft: () => $("btn-prev").click(),
        arrowright: () => $("btn-next").click(),
        escape: stop,
        l: () => $("btn-once").click(),
        r: () => $("btn-rec").click(),
        d: toggleDone
      };
      if (actions[k]) { e.preventDefault(); actions[k](); }
    });
  }

  // ---------- Start ----------
  function init() {
    if (!synth) {
      setStatus("Ta przeglądarka nie obsługuje syntezy mowy. Użyj Chrome, Edge lub Safari.");
    } else {
      loadVoices();
      synth.onvoiceschanged = loadVoices;
    }
    if (!Recognition) {
      $("rec-unsupported").hidden = false;
      $("auto-check").disabled = true;
    }
    if (!allTexts().some(t => t.id === state.textId)) state.textId = allTexts()[0].id;
    bindSettings();
    bindControls();
    applyVisibility();
    renderTextList();
    renderText();
    if (!store.get("seenHelp", false)) { $("dlg-help").showModal(); store.set("seenHelp", true); }
  }

  init();
})();
