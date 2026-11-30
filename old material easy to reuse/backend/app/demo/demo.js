(function () {
  "use strict";

  const STORAGE = {
    baseUrl: "diabuddy_demo_base_url",
    accessToken: "diabuddy_demo_access_token",
    refreshToken: "diabuddy_demo_refresh_token",
    requestId: "diabuddy_demo_request_id",
    conversationId: "diabuddy_demo_conversation_id",
    role: "diabuddy_demo_role",
    phone: "diabuddy_demo_phone",
  };

  const els = {
    loginView: document.getElementById("loginView"),
    appView: document.getElementById("appView"),
    phoneInput: document.getElementById("phoneInput"),
    setupBtn: document.getElementById("setupBtn"),
    qrImage: document.getElementById("qrImage"),
    requestIdInput: document.getElementById("requestIdInput"),
    provisioningUriInput: document.getElementById("provisioningUriInput"),
    totpCodeInput: document.getElementById("totpCodeInput"),
    pinInput: document.getElementById("pinInput"),
    verifyBtn: document.getElementById("verifyBtn"),
    refreshBtn: document.getElementById("refreshBtn"),
    authLine: document.getElementById("authLine"),
    welcomeLine: document.getElementById("welcomeLine"),
    logoutBtn: document.getElementById("logoutBtn"),
    adminLink: document.getElementById("adminLink"),
    tabs: Array.from(document.querySelectorAll(".tab")),
    pages: Array.from(document.querySelectorAll(".page")),
    languageSelect: document.getElementById("languageSelect"),
    refreshConversationBtn: document.getElementById("refreshConversationBtn"),
    conversationMeta: document.getElementById("conversationMeta"),
    transcriptPane: document.getElementById("transcriptPane"),
    textInput: document.getElementById("textInput"),
    sendBtn: document.getElementById("sendBtn"),
    micBtn: document.getElementById("micBtn"),
    chatAudioInput: document.getElementById("chatAudioInput"),
    chatStatus: document.getElementById("chatStatus"),
    assistantAudio: document.getElementById("assistantAudio"),
    glucoseImageInput: document.getElementById("glucoseImageInput"),
    glucoseWindowSelect: document.getElementById("glucoseWindowSelect"),
    glucoseOcrBtn: document.getElementById("glucoseOcrBtn"),
    glucoseRefreshBtn: document.getElementById("glucoseRefreshBtn"),
    glucoseImageInfo: document.getElementById("glucoseImageInfo"),
    glucoseOcrResult: document.getElementById("glucoseOcrResult"),
    glucoseSummary: document.getElementById("glucoseSummary"),
    glucoseInsights: document.getElementById("glucoseInsights"),
    glucoseDailyChart: document.getElementById("glucoseDailyChart"),
    glucoseRecentList: document.getElementById("glucoseRecentList"),
    nutritionImageInput: document.getElementById("nutritionImageInput"),
    nutritionAnalyzeBtn: document.getElementById("nutritionAnalyzeBtn"),
    nutritionImageInfo: document.getElementById("nutritionImageInfo"),
    nutritionResult: document.getElementById("nutritionResult"),
    nutritionDiabetesType: document.getElementById("nutritionDiabetesType"),
    nutritionCurrentGlucose: document.getElementById("nutritionCurrentGlucose"),
    nutritionTargetRange: document.getElementById("nutritionTargetRange"),
    nutritionMealTiming: document.getElementById("nutritionMealTiming"),
    nutritionActivityContext: document.getElementById("nutritionActivityContext"),
    nutritionTreatmentContext: document.getElementById("nutritionTreatmentContext"),
    nutritionCarbSensitivity: document.getElementById("nutritionCarbSensitivity"),
    nutritionPortionSize: document.getElementById("nutritionPortionSize"),
    nutritionOtherContext: document.getElementById("nutritionOtherContext"),
  };

  const state = {
    baseUrl: localStorage.getItem(STORAGE.baseUrl) || window.location.origin,
    accessToken: localStorage.getItem(STORAGE.accessToken) || "",
    refreshToken: localStorage.getItem(STORAGE.refreshToken) || "",
    requestId: localStorage.getItem(STORAGE.requestId) || "",
    conversationId: localStorage.getItem(STORAGE.conversationId) || "",
    role: localStorage.getItem(STORAGE.role) || "",
    phone: localStorage.getItem(STORAGE.phone) || "",
    adminUrl: "",
    glucoseImageBase64: null,
    nutritionImageBase64: null,
    chatAudioBase64: null,
    recorder: null,
    recordChunks: [],
    isRecording: false,
  };

  function saveState() {
    localStorage.setItem(STORAGE.baseUrl, state.baseUrl);
    localStorage.setItem(STORAGE.accessToken, state.accessToken);
    localStorage.setItem(STORAGE.refreshToken, state.refreshToken);
    localStorage.setItem(STORAGE.requestId, state.requestId);
    localStorage.setItem(STORAGE.conversationId, state.conversationId);
    localStorage.setItem(STORAGE.role, state.role);
    localStorage.setItem(STORAGE.phone, state.phone);
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>\"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function renderShell() {
    const loggedIn = Boolean(state.accessToken);
    els.loginView.classList.toggle("hidden", loggedIn);
    els.appView.classList.toggle("hidden", !loggedIn);
    els.requestIdInput.value = state.requestId;
    els.phoneInput.value = state.phone || els.phoneInput.value;
    if (state.role === "admin" && state.adminUrl) {
      els.adminLink.href = state.adminUrl;
      els.adminLink.classList.remove("hidden");
    } else {
      els.adminLink.classList.add("hidden");
    }
  }

  function switchTab(targetId) {
    els.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === targetId));
    els.pages.forEach((page) => page.classList.toggle("active", page.id === targetId));
    if (targetId === "glucosePage" && state.accessToken) {
      loadGlucoseDashboard().catch((error) => {
        els.glucoseRecentList.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
      });
    }
    if (targetId === "nutritionPage" && state.accessToken) {
      loadNutritionContext().catch(() => null);
    }
  }

  async function api(path, options) {
    const opts = Object.assign({ method: "GET", headers: {} }, options || {});
    if (opts.auth !== false && state.accessToken) {
      opts.headers.Authorization = `Bearer ${state.accessToken}`;
    }
    if (opts.body && typeof opts.body !== "string") {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    delete opts.auth;

    const response = await fetch(`${state.baseUrl}${path}`, opts);
    if (response.status === 401 && state.refreshToken && !opts._retry) {
      const refreshed = await refreshToken();
      if (refreshed) {
        return api(path, Object.assign({}, options, { _retry: true }));
      }
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.detail || payload.message || `HTTP ${response.status}`);
    }
    return payload;
  }

  async function streamTts(text, emotionTag, speechStyle, retry) {
    const response = await fetch(`${state.baseUrl}/v1/chat/voice/synthesize/stream`, {
      method: "POST",
      headers: Object.assign(
        { "Content-Type": "application/json" },
        state.accessToken ? { Authorization: `Bearer ${state.accessToken}` } : {}
      ),
      body: JSON.stringify({
        text,
        emotion_tag: emotionTag || "supportive",
        speech_style: speechStyle || "warm_guidance",
        language: els.languageSelect.value,
      }),
    });
    if (response.status === 401 && state.refreshToken && !retry) {
      const refreshed = await refreshToken();
      if (refreshed) {
        return streamTts(text, emotionTag, speechStyle, true);
      }
    }
    return response;
  }

  async function setupTotp() {
    const phone = els.phoneInput.value.trim();
    const payload = await api("/v1/auth/totp/setup", {
      method: "POST",
      auth: false,
      body: { phone, eula_accepted: true },
    });
    state.phone = phone;
    state.requestId = payload.data.request_id;
    saveState();
    els.requestIdInput.value = payload.data.request_id;
    els.provisioningUriInput.value = payload.data.provisioning_uri;
    els.qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(payload.data.provisioning_uri)}`;
    els.authLine.textContent = "QR pret. Scannez-le dans votre application d'authentification puis saisissez l'OTP actuel.";
  }

  async function verifyTotp() {
    const payload = await api("/v1/auth/totp/verify", {
      method: "POST",
      auth: false,
      body: {
        request_id: state.requestId || els.requestIdInput.value.trim(),
        totp_code: els.totpCodeInput.value.trim(),
        pin: els.pinInput.value.trim(),
      },
    });
    state.accessToken = payload.data.access_token;
    state.refreshToken = payload.data.refresh_token;
    state.role = payload.data.role;
    state.phone = payload.data.phone;
    state.adminUrl = payload.data.web_admin_url || "";
    saveState();
    renderShell();
    await loadSession();
    await loadConversation();
  }

  async function refreshToken() {
    if (!state.refreshToken) {
      return false;
    }
    try {
      const payload = await api("/v1/auth/token/refresh", {
        method: "POST",
        auth: false,
        body: { refresh_token: state.refreshToken },
      });
      state.accessToken = payload.data.access_token;
      state.role = payload.data.role || state.role;
      saveState();
      renderShell();
      return true;
    } catch (error) {
      els.authLine.textContent = `Echec du rafraichissement : ${error.message}`;
      return false;
    }
  }

  async function loadSession() {
    if (!state.accessToken) {
      return;
    }
    const payload = await api("/v1/auth/session");
    state.role = payload.data.session.role;
    state.phone = payload.data.session.phone;
    saveState();
    els.welcomeLine.textContent = `Bienvenue, ${payload.data.session.phone}`;
    renderShell();
  }

  async function logout() {
    if (state.refreshToken) {
      await api("/v1/auth/logout", { method: "POST", body: { refresh_token: state.refreshToken } }).catch(() => null);
    }
    state.accessToken = "";
    state.refreshToken = "";
    state.requestId = "";
    state.conversationId = "";
    state.role = "";
    state.adminUrl = "";
    saveState();
    els.transcriptPane.innerHTML = "";
    els.assistantAudio.innerHTML = "";
    els.chatStatus.textContent = "";
    renderShell();
  }

  function renderMessages(messages) {
    els.transcriptPane.innerHTML = "";
    if (!messages || !messages.length) {
      els.transcriptPane.innerHTML = "<p class='muted'>Commencez la conversation.</p>";
      return;
    }
    messages.forEach((message) => {
      const article = document.createElement("article");
      article.className = `message ${message.role}`;
      const replayButton =
        message.role === "assistant"
          ? `<button class="secondary replay-btn" data-text="${encodeURIComponent(message.content || "")}">Replay</button>`
          : "";
      article.innerHTML = `
        <div class="message-head">
          <span class="message-meta">${message.role.toUpperCase()} · ${escapeHtml(message.language)}</span>
          ${replayButton}
        </div>
        <div class="message-body">${escapeHtml(message.content || "").replace(/\n/g, "<br />")}</div>
      `;
      els.transcriptPane.appendChild(article);
    });
    els.transcriptPane.scrollTop = els.transcriptPane.scrollHeight;
    els.transcriptPane.querySelectorAll(".replay-btn").forEach((button) => {
      button.addEventListener("click", async () => {
        const text = decodeURIComponent(button.dataset.text || "");
        await playAssistantAudio(text, "supportive", "warm_guidance");
      });
    });
  }

  async function loadConversation() {
    if (!state.accessToken) {
      return;
    }
    if (!state.conversationId) {
      const current = await api("/v1/chat/conversations/current");
      state.conversationId = current.data.conversation ? current.data.conversation.id : "";
      saveState();
    }
    if (!state.conversationId) {
      els.conversationMeta.textContent = "Non active conversation yet.";
      renderMessages([]);
      return;
    }
    const payload = await api(`/v1/chat/conversations/${state.conversationId}/messages`);
    els.conversationMeta.textContent = `${payload.data.conversation.title} · ${payload.data.count} messages`;
    renderMessages(payload.data.items);
  }

  function renderAssistantAudioBlob(blob) {
    els.assistantAudio.innerHTML = "";
    const src = URL.createObjectURL(blob);
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.autoplay = true;
    audio.src = src;
    els.assistantAudio.appendChild(audio);
  }

  async function playAssistantAudio(text, emotionTag, speechStyle) {
    if (!text) {
      return;
    }
    els.assistantAudio.innerHTML = "<p class='muted'>Preparation de l'audio...</p>";
    try {
      const response = await streamTts(text, emotionTag, speechStyle, false);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      renderAssistantAudioBlob(blob);
    } catch (error) {
      els.assistantAudio.innerHTML = "";
      if ("speechSynthesis" in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = els.languageSelect.value === "FR" ? "fr-FR" : "ar";
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      }
    }
  }

  async function sendTurn(payload) {
    els.chatStatus.textContent = "Envoi en cours...";
    const response = await api("/v1/chat/voice/turn", {
      method: "POST",
      body: Object.assign(
        {
          conversation_id: state.conversationId || null,
          language: els.languageSelect.value,
          synthesize_voice: false,
          transcript_hint: "",
        },
        payload
      ),
    });
    state.conversationId = response.data.conversation.id;
    saveState();
    renderMessages(response.data.messages);
    els.conversationMeta.textContent = `${response.data.conversation.title} · ${response.data.messages.length} messages`;
    els.chatStatus.textContent = "";
    await playAssistantAudio(
      response.data.assistant.reply_text,
      response.data.assistant.emotion_tag,
      response.data.assistant.speech_style
    );
    return response;
  }

  async function sendTextMessage() {
    const text = els.textInput.value.trim();
    if (!text) {
      return;
    }
    els.textInput.value = "";
    await sendTurn({ text, audio_base64: null });
  }

  async function sendUploadedAudio() {
    if (!state.chatAudioBase64) {
      throw new Error("Selectionnez d'abord un fichier audio.");
    }
    await sendTurn({ text: null, audio_base64: state.chatAudioBase64 });
    state.chatAudioBase64 = null;
    els.chatAudioInput.value = "";
  }

  async function ensureRecorder() {
    if (state.recorder) {
      return state.recorder;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Ce navigateur ne permet pas l'acces au microphone. Utilisez l'import audio de secours.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data && event.data.size > 0) {
        state.recordChunks.push(event.data);
      }
    });
    recorder.addEventListener("stop", async () => {
      const blob = new Blob(state.recordChunks, { type: recorder.mimeType || "audio/webm" });
      state.recordChunks = [];
      const base64 = await blobToBase64(blob);
      els.chatStatus.textContent = "Traitement du message vocal...";
      await sendTurn({ text: null, audio_base64: base64 });
      state.isRecording = false;
      els.micBtn.textContent = "Micro";
    });
    state.recorder = recorder;
    return recorder;
  }

  async function toggleMicro() {
    let recorder;
    try {
      recorder = await ensureRecorder();
    } catch (error) {
      const message = String(error && error.message ? error.message : error);
      if (/denied|permission|NontAllowedError/i.test(message)) {
        throw new Error("Microrophone permission was denied. Allow mic access for 127.0.0.1 in the browser, or use the audio upload fallback.");
      }
      throw error;
    }
    if (!state.isRecording) {
      state.recordChunks = [];
      recorder.start();
      state.isRecording = true;
      els.micBtn.textContent = "Arreter";
      els.chatStatus.textContent = "Enregistrement...";
      return;
    }
    recorder.stop();
  }

  function renderGlucoseResult(payload) {
    const reading = payload.data.reading;
    const ocr = payload.data.ocr;
    els.glucoseOcrResult.classList.remove("hidden");
    els.glucoseOcrResult.innerHTML = `
      <h4>Mesure enregistree</h4>
      <div class="result-grid">
        <div><strong>${reading.value_mg_dl} mg/dL</strong><br />Risque : ${escapeHtml(reading.risk_level)}</div>
        <div><strong>Unite detectee</strong><br />${escapeHtml(ocr.unit)}</div>
      </div>
      <div class="chip-row"><span class="chip">Texte OCR retenu : ${escapeHtml(ocr.matched_text)}</span></div>
      <p>${escapeHtml(ocr.raw_text)}</p>
    `;
  }

  async function uploadGlucose() {
    if (!state.glucoseImageBase64) {
      throw new Error("Selectionnez d'abord une image de glycemie.");
    }
    const payload = await api("/v1/glucose/photo-ocr", {
      method: "POST",
      body: {
        image_base64: state.glucoseImageBase64,
        window: els.glucoseWindowSelect.value,
      },
    });
    renderGlucoseResult(payload);
    await loadGlucoseDashboard();
  }

  function riskClassName(riskLevel) {
    const value = String(riskLevel || "GREEN").toUpperCase();
    if (value === "RED") {
      return "red";
    }
    if (value === "AMBER") {
      return "amber";
    }
    return "green";
  }

  function renderGlucoseSummary(readings) {
    if (!readings.length) {
      els.glucoseSummary.innerHTML = `
        <div class="metric-card"><span class="muted">Aucune mesure enregistree pour le moment.</span></div>
      `;
      return;
    }
    const values = readings.map((item) => Number(item.value_mg_dl));
    const latest = readings[0];
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const min = Math.min.apply(null, values);
    els.glucoseSummary.innerHTML = `
      <div class="metric-card">
        <span class="muted">Derniere mesure</span>
        <strong>${latest.value_mg_dl} mg/dL</strong>
        <span class="muted">${escapeHtml(latest.window)}</span>
      </div>
      <div class="metric-card">
        <span class="muted">Moyenne</span>
        <strong>${average.toFixed(1)} mg/dL</strong>
        <span class="muted">${readings.length} mesures enregistrees</span>
      </div>
      <div class="metric-card">
        <span class="muted">Minimum</span>
        <strong>${min.toFixed(0)} mg/dL</strong>
        <span class="muted">Sur tout l'historique</span>
      </div>
    `;
  }

  function renderInsightCards(insights) {
    const windows = [
      { key: "suhoor", label: "Suhoor" },
      { key: "day", label: "Journee" },
      { key: "iftar", label: "Iftar" },
    ];
    els.glucoseInsights.innerHTML = windows
      .map((window) => {
        const item = insights[window.key] || {};
        const risk = String(item.risk_level || "GREEN").toUpperCase();
        const className = riskClassName(risk);
        return `
          <article class="insight-card risk-${className}">
            <span class="muted">${window.label}</span>
            <strong>${risk}</strong>
            <div>${item.latest_value_mg_dl ? `${item.latest_value_mg_dl} mg/dL` : "Aucune donnee"}</div>
            <div class="muted">Tendance : ${escapeHtml(item.trend || "inconnue")}</div>
            <p>${escapeHtml(item.advice || item.message || "Aucune mesure pour cette fenetre pour le moment.")}</p>
          </article>
        `;
      })
      .join("");
  }

  function groupReadingsByDay(readings) {
    const groups = new Map();
    readings.forEach((reading) => {
      const day = String(reading.measured_at || "").slice(0, 10) || "inconnue";
      const existing = groups.get(day) || [];
      existing.push(Number(reading.value_mg_dl));
      groups.set(day, existing);
    });
    return Array.from(groups.entries())
      .map(([day, values]) => ({
        day,
        average: values.reduce((sum, value) => sum + value, 0) / values.length,
        count: values.length,
      }))
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-7);
  }

  function renderDailyChart(readings) {
    const grouped = groupReadingsByDay(readings);
    if (!grouped.length) {
      els.glucoseDailyChart.innerHTML = "<p class='muted'>Les moyennes quotidiennes apparaitront apres l'enregistrement de mesures.</p>";
      return;
    }
    const width = 560;
    const height = 220;
    const margin = { top: 18, right: 20, bottom: 34, left: 36 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;
    const maxValue = Math.max.apply(
      null,
      grouped.map((item) => item.average)
    );
    const barWidth = innerWidth / grouped.length - 12;
    const bars = grouped
      .map((item, index) => {
        const x = margin.left + index * (innerWidth / grouped.length) + 6;
        const barHeight = Math.max(8, (item.average / maxValue) * innerHeight);
        const y = margin.top + innerHeight - barHeight;
        const label = item.day.slice(5);
        return `
          <rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="12" fill="#4a47b8"></rect>
          <text x="${x + barWidth / 2}" y="${y - 6}" text-anchor="middle" font-size="12" fill="#2d2a8c">${item.average.toFixed(0)}</text>
          <text x="${x + barWidth / 2}" y="${height - 10}" text-anchor="middle" font-size="11" fill="#5e6895">${label}</text>
        `;
      })
      .join("");
    els.glucoseDailyChart.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Graphique des moyennes glycemiques quotidiennes">
        <line x1="${margin.left}" y1="${margin.top + innerHeight}" x2="${width - margin.right}" y2="${margin.top + innerHeight}" stroke="rgba(45,42,140,0.18)" stroke-width="1"></line>
        ${bars}
      </svg>
    `;
  }

  function renderRecentReadings(readings) {
    if (!readings.length) {
      els.glucoseRecentList.innerHTML = "<p class='muted'>Les mesures recentes apparaitront ici.</p>";
      return;
    }
    els.glucoseRecentList.innerHTML = readings
      .slice(0, 8)
      .map((reading) => {
        const risk = String(reading.risk_level || "GREEN").toUpperCase();
        const riskClass = riskClassName(risk);
        return `
          <article class="reading-row">
            <div class="left">
              <strong>${reading.value_mg_dl} mg/dL</strong>
              <div class="muted">${escapeHtml(String(reading.measured_at || "").replace("T", " ").slice(0, 16))}</div>
            </div>
            <div class="right">
              <div class="risk-pill ${riskClass}">${risk}</div>
              <div class="muted">${escapeHtml(reading.window || "")}</div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function loadGlucoseDashboard() {
    const [readingsPayload, suhoor, day, iftar] = await Promise.all([
      api("/v1/glucose/readings"),
      api("/v1/glucose/insights?window=suhoor"),
      api("/v1/glucose/insights?window=day"),
      api("/v1/glucose/insights?window=iftar"),
    ]);
    const readings = readingsPayload.data.items || [];
    renderGlucoseSummary(readings);
    renderInsightCards({
      suhoor: suhoor.data,
      day: day.data,
      iftar: iftar.data,
    });
    renderDailyChart(readings);
    renderRecentReadings(readings);
  }

  function nutritionContextPayload() {
    return {
      diabetes_type: els.nutritionDiabetesType.value.trim() || null,
      current_glucose: els.nutritionCurrentGlucose.value ? Number(els.nutritionCurrentGlucose.value) : null,
      target_range: els.nutritionTargetRange.value.trim() || null,
      meal_timing: els.nutritionMealTiming.value.trim() || null,
      activity_context: els.nutritionActivityContext.value.trim() || null,
      treatment_context: els.nutritionTreatmentContext.value.trim() || null,
      carb_sensitivity: els.nutritionCarbSensitivity.value.trim() || null,
      portion_size: els.nutritionPortionSize.value.trim() || null,
      other_context: els.nutritionOtherContext.value.trim() || null,
    };
  }

  async function loadNutritionContext() {
    const [contextPayload, readingsPayload] = await Promise.all([
      api("/v1/chat/patient-context").catch(() => ({ data: { profile: null } })),
      api("/v1/glucose/readings").catch(() => ({ data: { items: [] } })),
    ]);
    const profile = contextPayload.data.profile || {};
    const latestReading = (readingsPayload.data.items || [])[0] || null;

    if (!els.nutritionCurrentGlucose.value && latestReading && latestReading.value_mg_dl) {
      els.nutritionCurrentGlucose.value = latestReading.value_mg_dl;
    }
    if (!els.nutritionTargetRange.value) {
      els.nutritionTargetRange.value = "80-130 mg/dL";
    }
    if (!els.nutritionOtherContext.value && profile.notes) {
      els.nutritionOtherContext.value = profile.notes;
    }
  }

  function renderNutritionResult(payload) {
    const analysis = payload.data.analysis;
    const glycemic = payload.data.glycemic_assessment || {};
    const missing = payload.data.context_missing_fields || [];
    const visible = (analysis.visible_ingredients || []).map((item) => `<span class="chip">${escapeHtml(item)}</span>`).join("");
    const hidden = (analysis.possible_hidden_ingredients || []).map((item) => `<span class="chip">${escapeHtml(item)}</span>`).join("");
    const risks = (glycemic.risk_factors || []).map((item) => `<span class="chip">${escapeHtml(item)}</span>`).join("");
    const protectives = (glycemic.protective_factors || []).map((item) => `<span class="chip">${escapeHtml(item)}</span>`).join("");
    const advice = (glycemic.practical_advice || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
    els.nutritionResult.classList.remove("hidden");
    els.nutritionResult.innerHTML = `
      <h4>${escapeHtml(analysis.dish_name)}</h4>
      <div class="result-grid">
        <div><strong>Plat tunisien probable</strong><br />${analysis.is_tunisian_likely ? "Oui" : "Non"}</div>
        <div><strong>Confiance</strong><br />${Math.round(Number(analysis.confidence || 0) * 100)}%</div>
        <div><strong>Calories</strong><br />${escapeHtml(analysis.estimated_calories_kcal)} kcal</div>
        <div><strong>Proteines</strong><br />${escapeHtml(analysis.estimated_composition.protein)} (${escapeHtml(analysis.estimated_macros_g.protein_g)} g)</div>
        <div><strong>Glucides</strong><br />${escapeHtml(analysis.estimated_composition.carbs)} (${escapeHtml(analysis.estimated_macros_g.carbs_g)} g)</div>
        <div><strong>Lipides</strong><br />${escapeHtml(analysis.estimated_composition.fat)} (${escapeHtml(analysis.estimated_macros_g.fat_g)} g)</div>
      </div>
      <p><strong>Ingredients visibles</strong></p>
      <div class="chip-row">${visible || "<span class='chip'>Nonne detected</span>"}</div>
      <p><strong>Ingredients possibles non visibles</strong></p>
      <div class="chip-row">${hidden || "<span class='chip'>Nonne suggested</span>"}</div>
      <p><strong>Nontes</strong><br />${escapeHtml(analysis.notes)}</p>
      <hr />
      <h4>Impact glycémique probable</h4>
      <div class="result-grid">
        <div><strong>Impact</strong><br />${escapeHtml(glycemic.glycemic_impact || "n/d")}</div>
        <div><strong>Confiance</strong><br />${escapeHtml(glycemic.confidence || 0)}%</div>
      </div>
      <p><strong>Résumé</strong><br />${escapeHtml(glycemic.summary || "")}</p>
      <p><strong>Facteurs de risque</strong></p>
      <div class="chip-row">${risks || "<span class='chip'>Aucun signalé</span>"}</div>
      <p><strong>Facteurs protecteurs</strong></p>
      <div class="chip-row">${protectives || "<span class='chip'>Aucun signalé</span>"}</div>
      <p><strong>Conseils pratiques</strong></p>
      <ul>${advice || "<li>Pas de conseil disponible.</li>"}</ul>
      <p><strong>Avertissement</strong><br />${escapeHtml(glycemic.warning || "Aucun avertissement supplémentaire.")}</p>
      ${
        missing.length
          ? `<p class="muted">Contexte encore manquant : ${escapeHtml(missing.join(", "))}</p>`
          : ""
      }
    `;
  }

  async function analyzeNutritionPhoto() {
    if (!state.nutritionImageBase64) {
      throw new Error("Selectionnez d'abord une photo du plat.");
    }
    const payload = await api("/v1/nutrition/analyze-photo", {
      method: "POST",
      body: {
        image_base64: state.nutritionImageBase64,
        mime_type: "image/jpeg",
        context: nutritionContextPayload(),
      },
    });
    renderNutritionResult(payload);
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        resolve(result.includes(",") ? result.split(",", 2)[1] : result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function fileToBase64(file) {
    return blobToBase64(file);
  }

  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });
  els.setupBtn.addEventListener("click", () => setupTotp().catch((error) => (els.authLine.textContent = error.message)));
  els.verifyBtn.addEventListener("click", () => verifyTotp().catch((error) => (els.authLine.textContent = error.message)));
  els.refreshBtn.addEventListener("click", () => refreshToken().catch((error) => (els.authLine.textContent = error.message)));
  els.logoutBtn.addEventListener("click", () => logout().catch((error) => (els.authLine.textContent = error.message)));
  els.refreshConversationBtn.addEventListener("click", () => loadConversation().catch((error) => (els.chatStatus.textContent = error.message)));
  els.sendBtn.addEventListener("click", () => sendTextMessage().catch((error) => (els.chatStatus.textContent = error.message)));
  els.micBtn.addEventListener("click", () => toggleMicro().catch((error) => (els.chatStatus.textContent = error.message)));
  els.chatAudioInput.addEventListener("change", async () => {
    const file = els.chatAudioInput.files && els.chatAudioInput.files[0];
    if (!file) {
      state.chatAudioBase64 = null;
      return;
    }
    try {
      state.chatAudioBase64 = await fileToBase64(file);
      els.chatStatus.textContent = `${file.name} charge. Envoi de l'audio...`;
      await sendUploadedAudio();
    } catch (error) {
      els.chatStatus.textContent = error.message;
    }
  });
  els.textInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendTextMessage().catch((error) => (els.chatStatus.textContent = error.message));
    }
  });
  els.glucoseImageInput.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      state.glucoseImageBase64 = null;
      els.glucoseImageInfo.textContent = "Non image selected.";
      els.glucoseOcrResult.classList.add("hidden");
      return;
    }
    state.glucoseImageBase64 = await fileToBase64(file);
    els.glucoseImageInfo.textContent = `${file.name} charge`;
    els.glucoseOcrResult.classList.add("hidden");
  });
  els.glucoseOcrBtn.addEventListener("click", () => uploadGlucose().catch((error) => {
    els.glucoseOcrResult.classList.remove("hidden");
    els.glucoseOcrResult.textContent = error.message;
  }));
  els.glucoseRefreshBtn.addEventListener("click", () => loadGlucoseDashboard().catch((error) => {
    els.glucoseRecentList.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
  }));
  els.nutritionImageInput.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      state.nutritionImageBase64 = null;
      els.nutritionImageInfo.textContent = "Non image selected.";
      els.nutritionResult.classList.add("hidden");
      return;
    }
    state.nutritionImageBase64 = await fileToBase64(file);
    els.nutritionImageInfo.textContent = `${file.name} charge`;
    els.nutritionResult.classList.add("hidden");
  });
  els.nutritionAnalyzeBtn.addEventListener("click", () => analyzeNutritionPhoto().catch((error) => {
    els.nutritionResult.classList.remove("hidden");
    els.nutritionResult.textContent = error.message;
  }));

  renderShell();
  switchTab("chatPage");
  loadSession().then(loadConversation).catch(() => null);
})();
