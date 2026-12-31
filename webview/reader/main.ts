import "./reader.css";
import type { BlockSummary, HostToReader, PlaybackStatus } from "../../src/ui/messages";
import type { SourceToken } from "../../src/speech/types";
import type { WordTiming } from "../../src/tts/TtsProvider";
import { ELEVENLABS_ENABLED } from "../../src/features";
import { keepInside, mustStayOpen } from "./pill";
import type { ToolbarUse } from "./pill";
import { Player } from "./player";

const vscode = acquireVsCodeApi();
const doc = document.getElementById("doc") as HTMLElement;
const toolbarRoot = document.getElementById("toolbar-root") as HTMLElement;

/** How long the toolbar is left alone before it collapses. */
const COLLAPSE_AFTER_MS = 3000;
const LANGUAGE_LABELS: Record<string, string> = { csharp: "C#", xml: "XML" };
let blocks: BlockSummary[] = [];
let status: PlaybackStatus = "idle";
let activeBlockId: string | undefined;
let activeLevel: string | undefined;
let shownToken: SourceToken | undefined;

const player = new Player({ ended: onAudioEnded, error: onAudioError, word: onWord });
const copyButton = buildCopyButton();
let copyTarget: HTMLElement | undefined;
let copyResetTimer: ReturnType<typeof setTimeout> | undefined;
const toolbar = buildToolbar();
toolbarRoot.appendChild(toolbar.root);

window.addEventListener("message", onHostMessage);
doc.addEventListener("click", onDocClick);
doc.addEventListener("mouseover", onDocHover);
doc.addEventListener("mouseleave", onDocLeave);
window.addEventListener("scroll", placeCopyButton, { passive: true });
window.addEventListener("resize", placeCopyButton);
document.addEventListener("keydown", onKeyDown);
vscode.postMessage({ type: "ready" });

function onHostMessage(event: MessageEvent<HostToReader>): void {
  const message = event.data;
  switch (message.type) {
    case "render":
      blocks = message.blocks;
      doc.innerHTML = message.html;
      shownToken = undefined;
      decorateCodeBlocks();
      markActive(activeBlockId);
      return;
    case "state":
      status = message.status;
      activeBlockId = message.blockId;
      activeLevel = message.level;
      toolbar.setStatus(status, message.provider);
      markActive(status === "idle" ? undefined : activeBlockId);
      return;
    case "play":
      toolbar.setMessage("");
      player.play(message.blockId, message.audio, message.mimeType, message.timings, message.rate);
      toolbar.setRate(message.rate);
      return;
    case "preload":
      player.preload(message.blockId, message.audio, message.mimeType);
      return;
    case "player":
      if (message.action === "pause") {
        player.pause();
      } else if (message.action === "resume") {
        player.resume();
      } else {
        player.stop();
      }
      return;
    case "rate":
      player.setRate(message.rate);
      toolbar.setRate(message.rate);
      return;
    case "options":
      toolbar.setCollapse(message.collapseToolbar);
      return;
    case "error":
      toolbar.setMessage(message.message);
      return;
  }
}

function onAudioEnded(blockId: string): void {
  vscode.postMessage({ type: "ended", blockId });
}

function onAudioError(blockId: string, message: string): void {
  vscode.postMessage({ type: "playbackError", blockId, message });
}

/** Highlights the token of the code that is being spoken (E5-6). Other words have none (E1-5 was dropped). */
function onWord(blockId: string, timing: WordTiming | undefined): void {
  const token = timing?.source;
  if (token === shownToken) {
    return;
  }
  shownToken = token;
  const range = token === undefined ? undefined : findRange(blockId, token);
  if (range === undefined) {
    CSS.highlights.delete("spoken");
  } else {
    CSS.highlights.set("spoken", new Highlight(range));
  }
}

/** Where a token is on the page. Undefined when the page has something else there. */
function findRange(blockId: string, token: SourceToken): Range | undefined {
  const block = doc.querySelector('[data-block-id="' + CSS.escape(blockId) + '"]');
  if (block === null) {
    return undefined;
  }
  const isCodeBlock = block.classList.contains("code-block");
  const codes = Array.from(block.querySelectorAll("code")).filter(function isOwn(code) {
    return code.closest("[data-block-id]") === block && (code.closest("pre") !== null) === isCodeBlock;
  });
  const text = codes[token.code]?.firstChild;
  if (!(text instanceof Text) || text.data.slice(token.start, token.end) !== token.text) {
    return undefined;
  }
  const range = new Range();
  range.setStart(text, token.start);
  range.setEnd(text, token.end);
  return range;
}

function findSummary(id: string): BlockSummary | undefined {
  for (const block of blocks) {
    if (block.id === id) {
      return block;
    }
  }
  return undefined;
}

/** Replaces each code block with a header: "C# code block, 14 lines" plus level buttons. */
function decorateCodeBlocks(): void {
  const codeElements = doc.querySelectorAll("code[data-block-id]");
  for (const code of Array.from(codeElements)) {
    const id = code.getAttribute("data-block-id");
    const pre = code.parentElement;
    if (id === null || pre === null || pre.tagName !== "PRE") {
      continue;
    }
    const summary = findSummary(id);
    const wrapper = document.createElement("div");
    wrapper.className = "code-block";
    wrapper.setAttribute("data-block-id", id);
    code.removeAttribute("data-block-id");

    const header = document.createElement("div");
    header.className = "code-header";
    const label = document.createElement("span");
    const lines = summary?.lineCount ?? 0;
    const supported = summary?.language === "csharp" || summary?.language === "xml";
    const name = supported ? LANGUAGE_LABELS[summary?.language ?? ""] : (summary?.fenceInfo ?? "Untagged");
    label.textContent = name + " code block, " + lines + (lines === 1 ? " line" : " lines") + (supported ? "" : ", skipped");
    header.appendChild(label);

    if (supported) {
      for (const level of summary?.levels ?? []) {
        const button = document.createElement("button");
        const title = level.charAt(0).toUpperCase() + level.slice(1);
        button.className = "level";
        button.textContent = title;
        button.setAttribute("data-level", level);
        button.title = "Read " + title;
        button.setAttribute("aria-label", "Read " + title);
        header.appendChild(button);
      }
    } else {
      wrapper.classList.add("unsupported");
    }

    pre.replaceWith(wrapper);
    wrapper.appendChild(header);
    wrapper.appendChild(pre);
  }
}

/** Any click or key in the Reader is a user gesture: use it to unlock audio for the whole session. */
function unlockAudio(): void {
  player.unlock();
}

function onDocClick(event: MouseEvent): void {
  unlockAudio();
  const target = event.target as HTMLElement;
  if (target.closest("a") !== null) {
    event.preventDefault();
  }
  const blockElement = target.closest("[data-block-id]");
  if (blockElement === null) {
    return;
  }
  if (blockElement.classList.contains("unsupported")) {
    return;
  }
  const levelButton = target.closest("button[data-level]");
  const level = levelButton === null ? undefined : levelButton.getAttribute("data-level");
  vscode.postMessage({
    type: "clickBlock",
    blockId: blockElement.getAttribute("data-block-id"),
    level: level ?? undefined,
    forceElevenLabs: ELEVENLABS_ENABLED && event.ctrlKey,
    singleBlock: event.altKey
  });
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
    return;
  }
  unlockAudio();
  if (event.key === " ") {
    event.preventDefault();
    sendControl(status === "playing" ? "pause" : "resume");
  } else if (event.key === "ArrowRight") {
    sendControl("next");
  } else if (event.key === "ArrowLeft") {
    sendControl("previous");
  } else if (event.key === "Escape") {
    sendControl("stop");
  }
}

function sendControl(action: string): void {
  vscode.postMessage({ type: "control", action });
}

function markActive(id: string | undefined): void {
  const previous = doc.querySelectorAll(".reading");
  for (const element of Array.from(previous)) {
    element.classList.remove("reading");
  }
  const pressed = doc.querySelectorAll("button.level[aria-pressed]");
  for (const button of Array.from(pressed)) {
    button.removeAttribute("aria-pressed");
  }
  if (id === undefined) {
    return;
  }
  const element = doc.querySelector('[data-block-id="' + CSS.escape(id) + '"]');
  if (element !== null) {
    element.classList.add("reading");
    if (activeLevel !== undefined) {
      const button = element.querySelector('button.level[data-level="' + activeLevel + '"]');
      button?.setAttribute("aria-pressed", "true");
    }
    element.scrollIntoView({ block: "center", behavior: "smooth" });
  }
}

interface Toolbar {
  root: HTMLElement;
  setStatus(status: PlaybackStatus, provider: string): void;
  setMessage(text: string): void;
  setRate(rate: number): void;
  setCollapse(enabled: boolean): void;
}

/**
 * Floating, draggable, debug-style toolbar (E2-2). When idle it is clipped to its play button (E2-3). The layout
 * stays the same, so nothing moves when it expands, and the keyboard and screen readers still reach every button.
 */
function buildToolbar(): Toolbar {
  const root = document.createElement("div");
  root.className = "toolbar";
  root.setAttribute("role", "toolbar");
  root.setAttribute("aria-label", "Read Aloud controls");

  const grip = document.createElement("span");
  grip.className = "grip";
  grip.textContent = "⋮⋮";
  grip.setAttribute("aria-hidden", "true");
  root.appendChild(grip);

  const play = makeButton("▶", "Play or pause (Space)", onPlayClick);
  const stop = makeButton("■", "Stop (Escape)", onStopClick);
  const previous = makeButton("⏮", "Previous block (Left arrow)", onPreviousClick);
  const next = makeButton("⏭", "Next block (Right arrow)", onNextClick);
  root.appendChild(previous);
  root.appendChild(play);
  root.appendChild(next);
  root.appendChild(stop);

  const speed = document.createElement("select");
  speed.setAttribute("aria-label", "Speed");
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];
  for (const value of speeds) {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = value + "×";
    option.selected = value === 1;
    speed.appendChild(option);
  }
  speed.addEventListener("change", onSpeedChange);
  root.appendChild(speed);

  const voice = document.createElement("span");
  voice.className = "voice";
  voice.textContent = "Edge";
  voice.title = "Current voice. Alt+click a block to read only that block." + (ELEVENLABS_ENABLED ? " Ctrl+click reads it with ElevenLabs." : "");
  root.appendChild(voice);

  const note = document.createElement("span");
  note.className = "note";
  root.appendChild(note);

  const use: ToolbarUse = { enabled: true, status: "idle", message: "", hovered: false, keyboardFocus: false, dragging: false };
  let collapseTimer: ReturnType<typeof setTimeout> | undefined;
  let clicked = false;

  enableDrag(root, grip, onDragging);
  root.addEventListener("pointerdown", unlockAudio);
  root.addEventListener("pointerdown", onPointerDown);
  root.addEventListener("pointerenter", onPointerEnter);
  root.addEventListener("pointerleave", onPointerLeave);
  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("focusout", onFocusOut);
  root.addEventListener("keydown", expand);
  document.addEventListener("keydown", onAnyKey, true);
  new ResizeObserver(placePill).observe(root);
  updateUse({});

  function updateUse(change: Partial<ToolbarUse>): void {
    Object.assign(use, change);
    if (mustStayOpen(use)) {
      expand();
    } else {
      waitToCollapse();
    }
  }
  function expand(): void {
    root.classList.remove("collapsed");
    waitToCollapse();
  }
  function waitToCollapse(): void {
    clearTimeout(collapseTimer);
    collapseTimer = mustStayOpen(use) ? undefined : setTimeout(collapse, COLLAPSE_AFTER_MS);
  }
  function collapse(): void {
    if (isListOpen(speed)) {
      waitToCollapse();
      return;
    }
    root.classList.add("collapsed");
  }
  /** Tells the style sheet where the play button is. */
  function placePill(): void {
    const outer = root.getBoundingClientRect();
    const inner = play.getBoundingClientRect();
    root.style.setProperty("--play-top", inner.top - outer.top + "px");
    root.style.setProperty("--play-right", outer.right - inner.right + "px");
    root.style.setProperty("--play-bottom", outer.bottom - inner.bottom + "px");
    root.style.setProperty("--play-left", inner.left - outer.left + "px");
  }
  function onDragging(dragging: boolean): void {
    updateUse({ dragging });
  }
  function onPointerEnter(): void {
    updateUse({ hovered: true });
  }
  function onPointerLeave(): void {
    updateUse({ hovered: false });
  }
  /** A clicked button or list keeps the focus, but that must not keep the toolbar open. */
  function onPointerDown(): void {
    clicked = true;
    updateUse({ keyboardFocus: false });
  }
  function onAnyKey(): void {
    clicked = false;
  }
  function onFocusIn(): void {
    updateUse({ keyboardFocus: !clicked });
  }
  function onFocusOut(): void {
    updateUse({ keyboardFocus: false });
  }

  function onPlayClick(): void {
    if (status === "loading") {
      sendControl("stop");
      return;
    }
    sendControl(status === "playing" ? "pause" : "resume");
  }
  function onStopClick(): void {
    sendControl("stop");
  }
  function onPreviousClick(): void {
    sendControl("previous");
  }
  function onNextClick(): void {
    sendControl("next");
  }
  function onSpeedChange(): void {
    vscode.postMessage({ type: "setRate", rate: Number(speed.value) });
  }

  return {
    root,
    setStatus(newStatus: PlaybackStatus, provider: string): void {
      play.textContent = newStatus === "playing" || newStatus === "loading" ? "⏸" : "▶";
      voice.textContent = newStatus === "loading" ? provider + " · loading…" : provider;
      root.classList.toggle("idle", newStatus === "idle");
      updateUse({ status: newStatus });
    },
    setMessage(text: string): void {
      note.textContent = text;
      updateUse({ message: text });
    },
    setRate(rate: number): void {
      let best = speed.options[0];
      for (const option of Array.from(speed.options)) {
        if (Math.abs(Number(option.value) - rate) < Math.abs(Number(best.value) - rate)) {
          best = option;
        }
      }
      speed.value = best.value;
    },
    setCollapse(enabled: boolean): void {
      updateUse({ enabled });
    }
  };
}

/** Older versions of VS Code can't tell whether a list is open; there, one with the focus counts as open. */
function isListOpen(list: HTMLSelectElement): boolean {
  return list.matches(CSS.supports("selector(:open)") ? ":open" : ":focus");
}

function makeButton(label: string, title: string, handler: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = label;
  button.title = title;
  button.setAttribute("aria-label", title);
  button.addEventListener("click", handler);
  return button;
}

function enableDrag(root: HTMLElement, handle: HTMLElement, onDragging: (dragging: boolean) => void): void {
  let startX = 0;
  let startY = 0;
  let originLeft = 0;
  let originTop = 0;
  /** Where the user dragged it to; undefined while it is at the top center. */
  let dragged: { left: number; top: number } | undefined;

  handle.addEventListener("pointerdown", onDown);
  window.addEventListener("resize", place);
  new ResizeObserver(place).observe(root);

  function place(): void {
    if (dragged === undefined) {
      return;
    }
    const panel = document.documentElement;
    root.style.left = keepInside(dragged.left, root.offsetWidth, panel.clientWidth) + "px";
    root.style.top = keepInside(dragged.top, root.offsetHeight, panel.clientHeight) + "px";
    root.style.transform = "none";
  }

  function onDown(event: PointerEvent): void {
    const rect = root.getBoundingClientRect();
    startX = event.clientX;
    startY = event.clientY;
    originLeft = rect.left;
    originTop = rect.top;
    handle.setPointerCapture(event.pointerId);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("lostpointercapture", onUp);
    onDragging(true);
  }

  function onMove(event: PointerEvent): void {
    dragged = { left: originLeft + event.clientX - startX, top: originTop + event.clientY - startY };
    place();
  }

  function onUp(): void {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("lostpointercapture", onUp);
    onDragging(false);
  }
}

const COPY_ICON =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M4 4V2.5A1.5 1.5 0 0 1 5.5 1h7A1.5 1.5 0 0 1 14 2.5v7a1.5 1.5 0 0 1-1.5 1.5H11v1.5A1.5 1.5 0 0 1 9.5 14h-7A1.5 1.5 0 0 1 1 12.5v-7A1.5 1.5 0 0 1 2.5 4H4Zm1 0h4.5A1.5 1.5 0 0 1 11 5.5V10h1.5a.5.5 0 0 0 .5-.5v-7a.5.5 0 0 0-.5-.5h-7a.5.5 0 0 0-.5.5V4ZM2.5 5a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5h7a.5.5 0 0 0 .5-.5v-7a.5.5 0 0 0-.5-.5h-7Z"/></svg>';
const CHECK_ICON =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M13.35 4.15a.5.5 0 0 1 0 .7l-6.5 6.5a.5.5 0 0 1-.7 0l-3.5-3.5a.5.5 0 1 1 .7-.7L6.5 10.29l6.15-6.14a.5.5 0 0 1 .7 0Z"/></svg>';

/**
 * One copy button, shown at the top right of the block under the mouse.
 * It lives outside #doc, so clicking it copies without starting, stopping or moving playback.
 */
function buildCopyButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.className = "copy-block";
  button.type = "button";
  button.title = "Copy this block as Markdown";
  button.setAttribute("aria-label", "Copy this block");
  button.innerHTML = COPY_ICON;
  button.hidden = true;
  button.addEventListener("click", onCopyClick);
  button.addEventListener("mouseleave", onCopyLeave);
  document.body.appendChild(button);
  return button;
}

function onDocHover(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  const block = target.closest("[data-block-id]");
  if (block === null || !(block instanceof HTMLElement)) {
    return;
  }
  if (block !== copyTarget) {
    copyTarget = block;
    resetCopyIcon();
  }
  copyButton.hidden = false;
  placeCopyButton();
}

function onDocLeave(event: MouseEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && copyButton.contains(next)) {
    return;
  }
  hideCopyButton();
}

function onCopyLeave(event: MouseEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && doc.contains(next)) {
    return;
  }
  hideCopyButton();
}

function hideCopyButton(): void {
  copyButton.hidden = true;
  copyTarget = undefined;
}

function placeCopyButton(): void {
  if (copyTarget === undefined || copyButton.hidden) {
    return;
  }
  if (!copyTarget.isConnected) {
    hideCopyButton();
    return;
  }
  const box = copyTarget.getBoundingClientRect();
  // Code blocks: sit below the header so the level buttons stay clickable.
  const header = copyTarget.querySelector(".code-header");
  const offset = header instanceof HTMLElement ? header.offsetHeight + 4 : 4;
  copyButton.style.top = String(Math.round(window.scrollY + box.top + offset)) + "px";
  const inside = box.right - copyButton.offsetWidth - 4;
  // Table rows: next to the row when there is room, so the last cell stays readable.
  const left =
    copyTarget.tagName === "TR"
      ? Math.max(inside, Math.min(box.right, document.documentElement.clientWidth - copyButton.offsetWidth))
      : inside;
  copyButton.style.left = String(Math.round(window.scrollX + left)) + "px";
}

function onCopyClick(event: MouseEvent): void {
  event.preventDefault();
  event.stopPropagation();
  unlockAudio();
  if (copyTarget === undefined) {
    return;
  }
  const blockId = copyTarget.getAttribute("data-block-id");
  if (blockId === null) {
    return;
  }
  vscode.postMessage({ type: "copyBlock", blockId: blockId });
  copyButton.innerHTML = CHECK_ICON;
  copyButton.classList.add("copied");
  copyButton.title = "Copied";
  if (copyResetTimer !== undefined) {
    clearTimeout(copyResetTimer);
  }
  copyResetTimer = setTimeout(resetCopyIcon, 1200);
}

function resetCopyIcon(): void {
  if (copyResetTimer !== undefined) {
    clearTimeout(copyResetTimer);
    copyResetTimer = undefined;
  }
  copyButton.innerHTML = COPY_ICON;
  copyButton.classList.remove("copied");
  copyButton.title = "Copy this block as Markdown";
}
