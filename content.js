(() => {
  const ROOT_ID = "odct-root";
  if (document.getElementById(ROOT_ID)) return;

  const COLORS = ["purple", "blue", "green", "yellow", "red", "orange"];
  const STORAGE_KEY = "odct-state";
  const MAX_ROLLS = 2000;
  const names = new Set(COLORS);
  const colorPattern = /\b(purple|blue|green|yellow|red|orange)\b/gi;
  let rolls = [];
  let pageSnapshot = [];
  let saveQueue = Promise.resolve();
  let scanTimer;

  const root = document.createElement("section");
  root.id = ROOT_ID;
  root.setAttribute("aria-label", "Online Dice colour tracker");
  root.innerHTML = `
    <header class="odct-header">
      <strong>Colour tracker</strong>
      <button class="odct-minimize" type="button" aria-label="Minimize tracker">−</button>
    </header>
    <div class="odct-body">
      <p class="odct-note">Enter one four-dice roll. Repeated colours are allowed.</p>
      <label class="odct-label">Four colours from a roll</label>
      <div class="odct-context"></div>
      <div class="odct-actions">
        <button class="odct-use-latest" type="button">Use latest roll</button>
        <button class="odct-predict" type="button">Predict next colour</button>
      </div>
      <button class="odct-add-roll" type="button">Add this roll to history</button>
      <div class="odct-result" role="status" aria-live="polite">Scanning the page for readable four-colour rolls…</div>
      <div class="odct-demo">
        <label class="odct-label">Demo: show a matching pair</label>
        <p class="odct-demo-note">Choose a colour to display two matching demo dice here. This does not affect the website.</p>
        <div class="odct-demo-colors"></div>
        <div class="odct-demo-result" role="status" aria-live="polite">No demo pair selected.</div>
      </div>
      <div class="odct-history-heading">
        <span>History: <b class="odct-count">0</b> rolls</span>
        <span class="odct-detection">Scanning page…</span>
      </div>
      <div class="odct-history" aria-label="Recent four-colour rolls"></div>
      <button class="odct-clear" type="button">Clear saved history</button>
    </div>
  `;
  document.documentElement.append(root);

  const contextContainer = root.querySelector(".odct-context");
  const contextSelects = COLORS.slice(0, 4).map((_, index) => {
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Colour ${index + 1} of the roll`);
    select.innerHTML = `<option value="">${index + 1}</option>${COLORS.map((color) => `<option value="${color}">${capitalize(color)}</option>`).join("")}`;
    contextContainer.append(select);
    return select;
  });

  const demoColors = root.querySelector(".odct-demo-colors");
  for (const color of COLORS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `odct-color odct-${color}`;
    button.textContent = capitalize(color);
    button.setAttribute("aria-label", `Show a double ${color} in the demo`);
    button.addEventListener("click", () => showDemoPair(color));
    demoColors.append(button);
  }

  root.querySelector(".odct-minimize").addEventListener("click", (event) => {
    const body = root.querySelector(".odct-body");
    const minimized = body.hidden;
    body.hidden = !minimized;
    event.currentTarget.textContent = minimized ? "−" : "+";
    event.currentTarget.setAttribute("aria-label", minimized ? "Minimize tracker" : "Expand tracker");
  });

  root.querySelector(".odct-use-latest").addEventListener("click", () => {
    const latest = rolls.at(-1);
    if (!latest) {
      showMessage("No rolls are in history yet.");
      return;
    }
    setContext(latest);
  });
  root.querySelector(".odct-predict").addEventListener("click", predict);
  root.querySelector(".odct-add-roll").addEventListener("click", () => {
    const roll = readContext();
    if (!roll) {
      showMessage("Choose all four colours first.");
      return;
    }
    rolls.push(roll);
    rolls = rolls.slice(-MAX_ROLLS);
    renderHistory();
    queueSave().catch((error) => showMessage(`Could not save this roll: ${error.message}`));
    showMessage("Roll added to history.");
  });
  root.querySelector(".odct-clear").addEventListener("click", async () => {
    if (!window.confirm("Delete all saved roll history on this browser?")) return;
    rolls = [];
    pageSnapshot = [];
    try {
      await queueSave();
      renderHistory();
      showMessage("Saved history cleared.");
      root.querySelector(".odct-detection").textContent = "History cleared";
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

  function showDemoPair(color) {
    const result = root.querySelector(".odct-demo-result");
    const pair = document.createElement("div");
    pair.className = "odct-demo-pair";
    pair.setAttribute("aria-label", `Demo pair: ${color} and ${color}`);
    for (let index = 0; index < 2; index += 1) {
      const die = document.createElement("span");
      die.className = `odct-demo-die odct-${color}`;
      die.textContent = capitalize(color);
      die.setAttribute("aria-hidden", "true");
      pair.append(die);
    }
    result.replaceChildren(pair);
  }

  function readContext() {
    const values = contextSelects.map((select) => select.value);
    return values.length === 4 && values.every((color) => names.has(color)) ? values : null;
  }

  function setContext(roll) {
    contextSelects.forEach((select, index) => { select.value = roll[index]; });
  }

  function sameRoll(left, right) {
    return left.length === 4 && right.length === 4 && left.every((color, index) => color === right[index]);
  }

  function sameRolls(left, right) {
    return left.length === right.length && left.every((roll, index) => sameRoll(roll, right[index]));
  }

  function extractColors(value) {
    return String(value || "").match(colorPattern)?.map((color) => color.toLowerCase()) || [];
  }

  function colorOnElement(element) {
    const classValue = typeof element.className === "string" ? element.className : element.getAttribute("class");
    const values = [
      element.getAttribute("data-color"),
      element.getAttribute("data-result"),
      element.getAttribute("aria-label"),
      element.getAttribute("title"),
      element.getAttribute("alt"),
      classValue
    ].filter(Boolean);
    const colors = [...new Set(values.flatMap(extractColors))];
    return colors.length === 1 ? colors[0] : null;
  }

  function scanPageForRolls() {
    if (!document.body) return [];
    const candidates = new Map();
    const addCandidate = (element, colors) => {
      if (colors.length === 4 && !root.contains(element)) candidates.set(element, colors);
    };

    const textSignals = new Map();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const textNode = walker.currentNode;
      const parent = textNode.parentElement;
      if (!parent || root.contains(parent) || /^(SCRIPT|STYLE|NOSCRIPT)$/i.test(parent.tagName)) continue;
      const colors = extractColors(textNode.nodeValue);
      if (!colors.length) continue;
      textSignals.set(parent, [...(textSignals.get(parent) || []), ...colors]);
      if (colors.length === 4) addCandidate(parent, colors);
    }

    const textElements = [...textSignals.keys()];
    const textLeaves = textElements.filter((element) =>
      !textElements.some((other) => other !== element && element.contains(other))
    );
    for (const leaf of textLeaves) {
      const leafColors = textSignals.get(leaf);
      if (leafColors.length === 4) {
        addCandidate(leaf, leafColors);
        continue;
      }
      if (leafColors.length !== 1) continue;
      let parent = leaf.parentElement;
      while (parent && parent !== document.body) {
        const inside = textLeaves.filter((item) => parent.contains(item));
        if (inside.length === 4) {
          addCandidate(parent, inside.flatMap((item) => textSignals.get(item)));
          break;
        }
        if (inside.length > 4) break;
        parent = parent.parentElement;
      }
    }

    const semanticSelector = "[data-color], [data-result], [aria-label], [title], img[alt], [class]";
    const semanticNodes = [...document.body.querySelectorAll(semanticSelector)]
      .filter((element) => !root.contains(element))
      .map((element) => ({ element, color: colorOnElement(element) }))
      .filter((entry) => entry.color);
    const semanticElements = new Set(semanticNodes.map((entry) => entry.element));
    const semanticLeaves = semanticNodes.filter(({ element }) =>
      ![...element.querySelectorAll(semanticSelector)].some((child) => semanticElements.has(child))
    );
    for (const leaf of semanticLeaves) {
      let parent = leaf.element.parentElement;
      while (parent && parent !== document.body) {
        const inside = semanticLeaves.filter((item) => parent.contains(item.element));
        if (inside.length === 4) {
          addCandidate(parent, inside.map((item) => item.color));
          break;
        }
        if (inside.length > 4) break;
        parent = parent.parentElement;
      }
    }

    const allCandidates = [...candidates.entries()].map(([element, colors]) => ({ element, colors }));
    const leafCandidates = allCandidates.filter(({ element, colors }) =>
      !allCandidates.some((other) =>
        other.element !== element && element.contains(other.element) && sameRoll(colors, other.colors)
      )
    );
    leafCandidates.sort((left, right) => {
      const position = left.element.compareDocumentPosition(right.element);
      return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    return leafCandidates.map(({ colors }) => colors);
  }

  function overlapLength(left, right, leftAtEnd) {
    const limit = Math.min(left.length, right.length);
    for (let size = limit; size > 0; size -= 1) {
      const leftPart = leftAtEnd ? left.slice(-size) : left.slice(0, size);
      const rightPart = leftAtEnd ? right.slice(0, size) : right.slice(-size);
      if (sameRolls(leftPart, rightPart)) return size;
    }
    return 0;
  }

  function mergePageScan(scanned) {
    if (!scanned.length || sameRolls(pageSnapshot, scanned)) return 0;
    if (!pageSnapshot.length) {
      rolls = [...rolls, ...scanned].slice(-MAX_ROLLS);
      pageSnapshot = scanned;
      return scanned.length;
    }

    const appendOverlap = overlapLength(pageSnapshot, scanned, true);
    const prependOverlap = overlapLength(pageSnapshot, scanned, false);
    if (appendOverlap >= prependOverlap && appendOverlap > 0) {
      const added = scanned.slice(appendOverlap);
      rolls = [...rolls, ...added].slice(-MAX_ROLLS);
      pageSnapshot = scanned;
      return added.length;
    }
    if (prependOverlap > 0) {
      const added = scanned.slice(0, scanned.length - prependOverlap);
      rolls = [...added, ...rolls].slice(-MAX_ROLLS);
      pageSnapshot = scanned;
      return added.length;
    }

    const sharedPrefix = scanned.findIndex((roll, index) => !pageSnapshot[index] || !sameRoll(roll, pageSnapshot[index]));
    if (scanned.length === pageSnapshot.length && sharedPrefix === scanned.length - 1) {
      rolls.push(scanned.at(-1));
      rolls = rolls.slice(-MAX_ROLLS);
      pageSnapshot = scanned;
      return 1;
    }
    pageSnapshot = scanned;
    return 0;
  }

  function queueSave() {
    const snapshot = {
      rolls: rolls.map((roll) => [...roll]),
      pageSnapshot: pageSnapshot.map((roll) => [...roll])
    };
    saveQueue = saveQueue.catch(() => undefined)
      .then(() => chrome.storage.local.set({ [STORAGE_KEY]: snapshot }));
    return saveQueue;
  }

  function renderHistory() {
    root.querySelector(".odct-count").textContent = String(rolls.length);
    const history = root.querySelector(".odct-history");
    history.replaceChildren();
    for (const roll of rolls.slice(-10).reverse()) {
      const row = document.createElement("div");
      row.className = "odct-roll-row";
      for (const color of roll) {
        const chip = document.createElement("span");
        chip.className = `odct-chip odct-${color}`;
        chip.textContent = capitalize(color);
        row.append(chip);
      }
      history.append(row);
    }
  }

  function predict() {
    const context = readContext();
    if (!context) {
      showMessage("Choose all four colours first. Repeats are allowed.");
      return;
    }

    const conditionalCounts = Object.fromEntries(COLORS.map((color) => [color, 0]));
    let matchingRolls = 0;
    for (let index = 0; index < rolls.length - 1; index += 1) {
      if (!sameRoll(context, rolls[index])) continue;
      rolls[index + 1].forEach((color) => { conditionalCounts[color] += 1; });
      matchingRolls += 1;
    }

    const counts = matchingRolls
      ? conditionalCounts
      : Object.fromEntries(COLORS.map((color) => [
        color,
        rolls.reduce((total, roll) => total + roll.filter((entry) => entry === color).length, 0)
      ]));
    const observations = matchingRolls ? matchingRolls * 4 : rolls.length * 4;
    if (!observations) {
      const guess = COLORS[crypto.getRandomValues(new Uint32Array(1))[0] % COLORS.length];
      showMessage(`No readable history found. Random baseline guess: ${capitalize(guess)} (1 in 6; 16.7%).`);
      return;
    }

    const maxCount = Math.max(...COLORS.map((color) => counts[color]));
    const tied = COLORS.filter((color) => counts[color] === maxCount);
    const guess = tied[crypto.getRandomValues(new Uint32Array(1))[0] % tied.length];
    const estimate = ((counts[guess] + 1) / (observations + COLORS.length) * 100).toFixed(1);
    const basis = matchingRolls
      ? `${matchingRolls} matching past roll${matchingRolls === 1 ? "" : "s"}`
      : `${rolls.length} saved roll${rolls.length === 1 ? "" : "s"} overall`;
    showMessage(`Best history-based guess: ${capitalize(guess)} — ${estimate}% smoothed estimate from ${basis}. Not a guarantee.`);
  }

  async function initialize() {
    try {
      const saved = await chrome.storage.local.get(STORAGE_KEY);
      const state = saved[STORAGE_KEY];
      if (state && Array.isArray(state.rolls)) {
        rolls = state.rolls.filter((roll) => Array.isArray(roll) && roll.length === 4 && roll.every((color) => names.has(color)))
          .map((roll) => [...roll]).slice(-MAX_ROLLS);
        pageSnapshot = Array.isArray(state.pageSnapshot)
          ? state.pageSnapshot.filter((roll) => Array.isArray(roll) && roll.length === 4 && roll.every((color) => names.has(color)))
            .map((roll) => [...roll])
          : [];
      }
    } catch (error) {
      showMessage(`Could not load saved history: ${error.message}`);
    }

    startPageObserver();
    const scanned = scanPageForRolls();
    const imported = mergePageScan(scanned);
    renderHistory();
    if (rolls.length) setContext(rolls.at(-1));
    if (scanned.length) {
      root.querySelector(".odct-detection").textContent = `${scanned.length} page rolls found`;
      showMessage(imported ? `Read ${imported} four-colour roll${imported === 1 ? "" : "s"} from the page history.` : `Scanned ${scanned.length} page rolls; saved history is up to date.`);
      await queueSave().catch((error) => showMessage(`Could not save scanned history: ${error.message}`));
    } else {
      root.querySelector(".odct-detection").textContent = "No readable page history found";
      showMessage(rolls.length
        ? `No readable rolls on this page. Using ${rolls.length} previously saved roll${rolls.length === 1 ? "" : "s"}.`
        : "No readable page history found. Select four colours and add rolls manually.");
    }

  }

  function startPageObserver() {
    new MutationObserver((mutations) => {
      const pageChanged = mutations.some((mutation) => {
        if (root.contains(mutation.target)) return false;
        if (mutation.type === "attributes" || mutation.type === "characterData") return true;
        return [...mutation.addedNodes, ...mutation.removedNodes].some((node) =>
          !(node instanceof Element && (node === root || root.contains(node) || node.contains(root)))
        );
      });
      if (!pageChanged) return;
      clearTimeout(scanTimer);
      scanTimer = setTimeout(() => {
        const nextScan = scanPageForRolls();
        const added = mergePageScan(nextScan);
        if (!nextScan.length) return;
        root.querySelector(".odct-detection").textContent = `${nextScan.length} page rolls found`;
        if (added) {
          renderHistory();
          setContext(rolls.at(-1));
          showMessage(`Added ${added} new roll${added === 1 ? "" : "s"} found on the page.`);
          queueSave().catch((error) => showMessage(`Could not save scanned history: ${error.message}`));
        }
      }, 400);
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-color", "data-result", "aria-label", "title", "alt", "class"],
      childList: true,
      characterData: true,
      subtree: true
    });
  }

  initialize();
})();
