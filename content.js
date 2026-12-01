(() => {
  const { videoId, canonicalUrl, readSegments } = YouTubeTools;
  const TRANSCRIPT_PANEL = 'ytd-engagement-panel-section-list-renderer[target-id*="transcript"], ytd-engagement-panel-section-list-renderer[panel-identifier*="transcript"]';
  let activeMenuVideo = null;
  let scheduled = 0;
  let watchUntil = 0;
  let operation = null;
  let readyAt = Date.now() + 1200;

  function currentId() {
    return videoId(location.href);
  }

  function onShorts() {
    return location.pathname.startsWith("/shorts/");
  }

  // The "⋯" on a Short, told apart from Remix and other buttons that may also open a sheet.
  function isMoreButton(button) {
    if (button.closest("#menu-button")) return true;
    const label = button.getAttribute("aria-label") || button.querySelector("[aria-label]")?.getAttribute("aria-label") || "";
    return /ещ[её]|другие действия|more/i.test(label);
  }

  function visible(element) {
    return !element.closest('[hidden], [aria-hidden="true"]') && element.getClientRects().length > 0;
  }

  function menuButton(label, path, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ytt-menu-item";
    button.setAttribute("role", "menuitem");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(icon.namespaceURI, "path");
    shape.setAttribute("d", path);
    icon.append(shape);
    const text = document.createElement("span");
    text.textContent = label;
    button.append(icon, text);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      button.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
      handler();
    });
    return button;
  }

  // Only the menu below the current video or on the current Short, never comments or channel menus.
  // YouTube builds the popup only after the click, and may show it without any mutation
  // the observer sees, so the popup is checked every frame for a second after the click.
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || event.target.closest(".ytt-menu-group, ytd-popup-container")) return;
    const button = event.target.closest("ytd-menu-renderer, button, [role='button']");
    if (!button) return;
    const videoMenu = onShorts()
      ? button.closest("ytd-shorts") && !button.closest("ytd-engagement-panel-section-list-renderer") && isMoreButton(button)
      : button.closest("ytd-menu-renderer")?.closest("ytd-watch-metadata, #meta-contents");
    activeMenuVideo = videoMenu ? currentId() : null;
    watchUntil = activeMenuVideo ? performance.now() + 1000 : 0;
    scheduleMenus();
  }, true);

  // Returns whether the items are in an open popup.
  function updateMenus() {
    let shown = false;
    for (const popup of document.querySelectorAll("ytd-menu-popup-renderer, ytd-popup-container yt-sheet-view-model")) {
      const existing = popup.querySelector(".ytt-menu-group");
      if (!activeMenuVideo || activeMenuVideo !== currentId()) {
        existing?.remove();
        continue;
      }
      if (!visible(popup)) continue;
      shown = true;
      if (existing) continue;
      const id = activeMenuVideo;
      const group = document.createElement("div");
      group.className = "ytt-menu-group";
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "YouTube Tools");
      group.append(
        menuButton("Скачать видео через Cobalt", "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5", () => {
          browser.runtime.sendMessage({ type: "open-cobalt" }).catch(showError);
        }),
        menuButton("Скопировать транскрипт", "M6 3h9l4 4v14H5V3h1m8 0v5h5M8 12h8M8 16h6", () => {
          getTranscript(id).catch(showError);
        })
      );
      const list = popup.querySelector("#items, tp-yt-paper-listbox, yt-list-view-model") || popup;
      if (popup.matches("yt-sheet-view-model")) matchRows(group, list);
      list.append(group);
      // The dropdown has already fixed its size for YouTube's own items; refit it to include ours.
      try {
        popup.closest("tp-yt-iron-dropdown")?.wrappedJSObject?.refit?.();
      } catch {}
    }
    return shown;
  }

  // The newer sheet menus (Shorts) have taller rows than the classic one;
  // the items copy the height, font and icon offsets of YouTube's first row.
  function matchRows(group, list) {
    const row = list.querySelector("yt-list-item-view-model");
    const icon = row?.querySelector("svg, yt-icon");
    const text = row?.querySelector("[class*='title'], [class*='Title']");
    if (!row || !icon || !text) return;
    const rowBox = row.getBoundingClientRect();
    const iconBox = icon.getBoundingClientRect();
    const textBox = text.getBoundingClientRect();
    if (!rowBox.height || !iconBox.width) return;
    const vars = {
      "--ytt-row-height": `${rowBox.height}px`,
      "--ytt-padding": `${iconBox.left - rowBox.left}px`,
      "--ytt-gap": `${textBox.left - iconBox.right}px`,
      "--ytt-font": getComputedStyle(text).font
    };
    for (const [name, value] of Object.entries(vars)) group.style.setProperty(name, value);
  }

  function scheduleMenus() {
    if (scheduled) return;
    scheduled = requestAnimationFrame(() => {
      scheduled = 0;
      if (!updateMenus() && performance.now() < watchUntil) scheduleMenus();
    });
  }

  const menuObserver = new MutationObserver(scheduleMenus);
  const observerOptions = {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ["hidden", "opened", "aria-hidden"]
  };
  menuObserver.observe(document.body, observerOptions);
  window.addEventListener("pagehide", () => {
    menuObserver.disconnect();
    cancelAnimationFrame(scheduled);
    scheduled = 0;
    operation?.abort();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      menuObserver.observe(document.body, observerOptions);
      scheduleMenus();
    }
  });

  document.addEventListener("yt-navigate-start", () => {
    activeMenuVideo = null;
    operation?.abort();
    hideToast();
    scheduleMenus();
  });
  document.addEventListener("yt-navigate-finish", () => {
    readyAt = Date.now() + 1200;
  });

  async function waitFor(read, id, signal, timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (signal.aborted || currentId() !== id) throw new DOMException("Видео изменилось", "AbortError");
      const result = read();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return null;
  }

  function transcriptPanel() {
    const panels = Array.from(document.querySelectorAll(TRANSCRIPT_PANEL));
    const modern = document.querySelector("transcript-segment-view-model")?.closest("ytd-engagement-panel-section-list-renderer");
    if (modern && !panels.includes(modern)) panels.push(modern);
    return panels.find((panel) => panel.getAttribute("visibility") === "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED" && visible(panel)) || null;
  }

  function transcriptButton() {
    const structural = document.querySelector("ytd-video-description-transcript-section-renderer button, ytd-video-description-transcript-section-renderer [role='button']");
    if (structural) return structural;
    return Array.from(document.querySelectorAll("ytd-watch-metadata button, ytd-watch-metadata [role='button'], #description button"))
      .find((button) => /show transcript|показать (?:текст|расшифровку)|расшифровка видео/i.test(button.getAttribute("aria-label") || button.textContent));
  }

  // The API answers for any video, Shorts included, without opening anything on the page.
  // When YouTube breaks it, regular videos still get the transcript from the description panel.
  async function getTranscript(id) {
    if (operation) return;
    const controller = new AbortController();
    operation = controller;
    const { signal } = controller;
    showToast("Получаю транскрипт…", 0);
    try {
      let transcript;
      try {
        transcript = await browser.runtime.sendMessage({ type: "transcript" });
      } catch (error) {
        if (onShorts()) throw error;
        transcript = await readTranscriptPanel(id, signal);
      }
      if (signal.aborted || currentId() !== id) return;
      // clipboardWrite lets the content script copy without a fresh click, even after the waits above.
      await navigator.clipboard.writeText(`${transcript.title}\n${canonicalUrl(id)}\n\n${transcript.text}\n`);
      showToast("Транскрипт скопирован в буфер обмена.");
    } catch (error) {
      showError(error);
    } finally {
      if (operation === controller) operation = null;
    }
  }

  async function readTranscriptPanel(id, signal) {
    let expandedDescription = false;
    try {
      const ready = await waitFor(() => {
        const watch = document.querySelector("ytd-watch-flexy");
        return Date.now() >= readyAt && watch?.getAttribute("video-id") === id;
      }, id, signal, 10000);
      if (!ready) throw new Error("Страница видео ещё загружается. Попробуй ещё раз через несколько секунд.");

      let panel = transcriptPanel();
      if (!panel) {
        let button = transcriptButton();
        if (!button || !visible(button)) {
          const expand = document.querySelector("ytd-watch-metadata #expand, #description-inline-expander #expand");
          if (expand && visible(expand)) {
            expand.click();
            expandedDescription = true;
          }
          button = await waitFor(transcriptButton, id, signal, 4000);
        }
        if (!button) throw new Error("YouTube не показывает транскрипт для этого видео. Возможно, субтитры недоступны.");
        button.click();
        panel = await waitFor(transcriptPanel, id, signal);
      }
      if (!panel) throw new Error("Не удалось открыть транскрипт YouTube. Попробуй открыть его в описании видео и нажать кнопку ещё раз.");

      let previousText = "";
      let unchangedSince = Date.now();
      const text = await waitFor(() => {
        const result = readSegments(panel).join("\n");
        const loading = Array.from(panel.querySelectorAll("tp-yt-paper-spinner[active], yt-spinner")).some(visible);
        if (result !== previousText) {
          previousText = result;
          unchangedSince = Date.now();
        }
        return result && !loading && Date.now() - unchangedSince >= 1000 ? result : null;
      }, id, signal, 25000);
      if (!text) throw new Error("Текст субтитров не загрузился полностью. Попробуй ещё раз.");
      const title = document.querySelector("ytd-watch-metadata h1, #title h1")?.textContent.trim() || "YouTube transcript";
      return { title, text };
    } finally {
      if (expandedDescription && currentId() === id) {
        document.querySelector("ytd-watch-metadata #collapse, #description-inline-expander #collapse")?.click();
      }
    }
  }

  // A toast in the style of YouTube's own: inverted colors follow its light and dark themes.
  // Shadow DOM keeps the look under any YouTube theme or Boost. duration 0 keeps it until replaced.
  let toastTimer = 0;
  function showToast(text, duration = 4000) {
    clearTimeout(toastTimer);
    let host = document.getElementById("ytt-toast");
    if (!host) {
      host = document.createElement("div");
      host.id = "ytt-toast";
      const shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = `
        :host { all: initial; }
        div {
          position: fixed; left: 24px; bottom: 24px; z-index: 2147483647;
          box-sizing: border-box; max-width: min(568px, calc(100vw - 48px)); padding: 14px 16px;
          border-radius: 8px;
          background: var(--yt-spec-inverted-background, #0f0f0f);
          color: var(--yt-spec-text-primary-inverse, #fff);
          font: 400 14px/20px Roboto, Arial, sans-serif;
          animation: ytt-in 150ms ease-out;
        }
        @keyframes ytt-in { from { opacity: 0; transform: translateY(8px); } }
      `;
      const box = document.createElement("div");
      box.setAttribute("role", "status");
      shadow.append(style, box);
      document.body.append(host);
    }
    host.shadowRoot.querySelector("div").textContent = text;
    if (duration) toastTimer = setTimeout(hideToast, duration);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    document.getElementById("ytt-toast")?.remove();
  }

  function showError(error) {
    if (error.name === "AbortError") return;
    showToast(error.message || "Не получилось. Попробуй обновить страницу YouTube.", 8000);
  }
})();
