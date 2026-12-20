(() => {
  const ROOT_ID = "odct-root";
  if (document.getElementById(ROOT_ID)) return;

  const COLORS = ["purple", "blue", "green", "yellow", "red", "orange"];
  const STORAGE_KEY = "odct-outcomes";
  const MAX_OUTCOMES = 2000;
  const names = new Set(COLORS);
  let outcomes = [];
  let saveQueue = Promise.resolve();
  const seenValues = new WeakMap();

  const root = document.createElement("section");
  root.id = ROOT_ID;
  root.setAttribute("aria-label", "Online Dice colour tracker");
  root.innerHTML = `
    <header class="odct-header">
      <strong>Colour tracker</strong>
      <button class="odct-minimize" type="button" aria-label="Minimize tracker">−</button>
    </header>
    <div class="odct-body">
      <p class="odct-note">A history-based guess, not a way to predict random rolls.</p>
      <label class="odct-label">Previous 4 colours (repeats are allowed)</label>
      <div class="odct-context"></div>
      <div class="odct-actions">
        <button class="odct-use-latest" type="button">Use latest 4</button>
        <button class="odct-predict" type="button">Predict</button>
      </div>
      <div class="odct-result" role="status" aria-live="polite">Choose four colours to get a historical estimate.</div>
      <label class="odct-label">Log a colour manually</label>
      <div class="odct-log-colors"></div>
      <div class="odct-history-heading">
        <span>Tracked: <b class="odct-count">0</b></span>
        <span class="odct-detection">Checking page labels…</span>
      </div>
      <div class="odct-history" aria-label="Recent tracked colours"></div>
      <button class="odct-clear" type="button">Clear saved history</button>
    </div>
  `;
  document.documentElement.append(root);

  const contextContainer = root.querySelector(".odct-context");
  const contextSelects = COLORS.slice(0, 4).map((_, index) => {
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Previous colour ${index + 1}`);
    select.innerHTML = `<option value="">${index + 1}</option>${COLORS.map((color) => `<option value="${color}">${capitalize(color)}</option>`).join("")}`;
    contextContainer.append(select);
    return select;
  });

  const logContainer = root.querySelector(".odct-log-colors");
  for (const color of COLORS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `odct-color odct-${color}`;
    button.textContent = capitalize(color);
    button.addEventListener("click", () => addOutcome(color, "manual"));
    logContainer.append(button);
  }

  root.querySelector(".odct-minimize").addEventListener("click", (event) => {
    const body = root.querySelector(".odct-body");
    const minimized = body.hidden;
    body.hidden = !minimized;
    event.currentTarget.textContent = minimized ? "−" : "+";
    event.currentTarget.setAttribute("aria-label", minimized ? "Minimize tracker" : "Expand tracker");
  });

  root.querySelector(".odct-use-latest").addEventListener("click", () => {
    const latest = outcomes.slice(-4);
    if (latest.length !== 4) {
      showMessage("Track at least four colours before using the latest four.");
      return;
    }
    contextSelects.forEach((select, index) => { select.value = latest[index]; });
  });

  root.querySelector(".odct-predict").addEventListener("click", predict);
  root.querySelector(".odct-clear").addEventListener("click", async () => {
    if (!window.confirm("Delete all saved colour history on this browser?")) return;
    outcomes = [];
    try {
      await queueSave();
      renderHistory();
      showMessage("Saved history cleared.");
    } catch (error) {
      showMessage(`Could not clear saved history: ${error.message}`);
    }
  });

  function capitalize(value) {
    return value[0].toUpperCase() + value.slice(1);
  }

  function showMessage(message) {
    root.querySelector(".odct-result").textContent = message;
  }

  async function addOutcome(color, source) {
    if (!names.has(color)) return;
    outcomes.push(color);
    outcomes = outcomes.slice(-MAX_OUTCOMES);
    renderHistory();
    try {
      await queueSave();
    } catch (error) {
      showMessage(`Could not save this colour: ${error.message}`);
    }
    if (source === "auto") {
      root.querySelector(".odct-detection").textContent = "Auto-logging labelled results";
    }
  }

  function queueSave() {
    const snapshot = outcomes.slice();
    saveQueue = saveQueue.catch(() => undefined)
      .then(() => chrome.storage.local.set({ [STORAGE_KEY]: snapshot }));
    return saveQueue;
  }

  function renderHistory() {
    root.querySelector(".odct-count").textContent = String(outcomes.length);
    const history = root.querySelector(".odct-history");
    history.replaceChildren();
    for (const color of outcomes.slice(-24)) {
      const chip = document.createElement("span");
      chip.className = `odct-chip odct-${color}`;
      chip.textContent = capitalize(color);
      history.append(chip);
    }
  }

  function predict() {
    const context = contextSelects.map((select) => select.value);
    if (context.some((color) => !names.has(color))) {
      showMessage("Choose all four previous colours first.");
      return;
    }

    const conditionalCounts = Object.fromEntries(COLORS.map((color) => [color, 0]));
    let matches = 0;
    for (let index = 4; index < outcomes.length; index += 1) {
      if (context.every((color, offset) => outcomes[index - 4 + offset] === color)) {
        conditionalCounts[outcomes[index]] += 1;
        matches += 1;
      }
    }

    const counts = matches
      ? conditionalCounts
      : Object.fromEntries(COLORS.map((color) => [color, outcomes.filter((entry) => entry === color).length]));
    const total = matches || outcomes.length;
    if (!total) {
      const guess = COLORS[crypto.getRandomValues(new Uint32Array(1))[0] % COLORS.length];
      showMessage(`No history yet. Random baseline guess: ${capitalize(guess)} (1 in 6; 16.7%).`);
      return;
    }

    const maxCount = Math.max(...COLORS.map((color) => counts[color]));
    const tied = COLORS.filter((color) => counts[color] === maxCount);
    const guess = tied[crypto.getRandomValues(new Uint32Array(1))[0] % tied.length];
    const estimate = ((counts[guess] + 1) / (total + COLORS.length) * 100).toFixed(1);
    const basis = matches
      ? `From ${matches} matching four-colour sequence${matches === 1 ? "" : "s"}`
      : `No matching sequence; using ${total} saved outcome${total === 1 ? "" : "s"}`;
    showMessage(`Best historical guess: ${capitalize(guess)} — ${estimate}% smoothed estimate. ${basis}. This is not a guarantee.`);
  }

  function extractColor(value) {
    const matches = String(value).toLowerCase().match(/\b(purple|blue|green|yellow|red|orange)\b/g) || [];
    const unique = [...new Set(matches)];
    return unique.length === 1 ? unique[0] : null;
  }

  function inspectChangedLabels(mutations = null) {
    const candidates = new Set();
    const selector = "[data-color], [data-result], [aria-label], [title], img[alt]";
    const addCandidate = (element) => {
      if (!(element instanceof Element) || root.contains(element)) return;
      if (element.matches(selector)) candidates.add(element);
      element.querySelectorAll(selector).forEach((candidate) => candidates.add(candidate));
    };

    if (!mutations) {
      document.querySelectorAll(selector).forEach((element) => candidates.add(element));
    } else {
      for (const mutation of mutations) {
        if (mutation.type === "attributes") addCandidate(mutation.target);
        for (const node of mutation.addedNodes) addCandidate(node);
      }
    }

    for (const element of candidates) {
      if (root.contains(element)) continue;
      const signature = [
        element.getAttribute("data-color"),
        element.getAttribute("data-result"),
        element.getAttribute("aria-label"),
        element.getAttribute("title"),
        element.getAttribute("alt")
      ].filter(Boolean).join("|");
      const previous = seenValues.get(element);
      seenValues.set(element, signature);
      if (previous === signature) continue;
      const color = extractColor(signature);
      if (color) addOutcome(color, "auto");
    }
  }

  async function initialize() {
    try {
      const saved = await chrome.storage.local.get(STORAGE_KEY);
      outcomes = Array.isArray(saved[STORAGE_KEY])
        ? saved[STORAGE_KEY].filter((color) => names.has(color)).slice(-MAX_OUTCOMES)
        : [];
      renderHistory();
    } catch (error) {
      showMessage(`Could not load saved history: ${error.message}`);
    }
    inspectChangedLabels();
    root.querySelector(".odct-detection").textContent =
      "Watching accessible/data labels; manual logging is available";
    new MutationObserver(inspectChangedLabels).observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ["data-color", "data-result", "aria-label", "title", "alt"]
    });
  }

  initialize();
})();
