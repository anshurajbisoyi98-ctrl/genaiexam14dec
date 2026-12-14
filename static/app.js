// The page talks to server.py: /search shows the pages that were searched,
// /ask gets the answer, /pages/N gets the text of one page.

const PAGE_COUNT = 50;
const NOT_FOUND = "[not found]";
const EXAMPLES = [
  "What are the seven limbs (Prakritis) of a sovereign state?",
  "How many categories of envoys (Dutas) are there, and what are they called?",
  "What metaphor explains how a person of steady wisdom withdraws their senses?",
  "Which limb of the state is the treasury?",
  "In which year was the Battle of Plassey fought?",
  "Which political coalition won the 2024 Indian General Election?",
];

const $ = (id) => document.getElementById(id);
const form = $("form");
const input = $("question");
const main = document.querySelector("main");
const leaves = [];
let openPage = null;
let citedPages = [];
let scene = null; // the 3D book, when the browser can draw it

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

async function call(url, body) {
  const options = body && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}

/* ---------- The 50 leaves ---------- */

function buildLeaves() {
  for (let page = 1; page <= PAGE_COUNT; page++) {
    const leaf = make("button", "leaf");
    leaf.type = "button";
    leaf.tabIndex = page === 1 ? 0 : -1; // one tab stop, then arrow keys
    leaf.addEventListener("click", () => showPage(page));
    leaf.addEventListener("pointerenter", () => drawScale(citedPages, page));
    leaf.addEventListener("focus", () => drawScale(citedPages, page));
    leaf.addEventListener("pointerleave", () => drawScale(citedPages));
    leaf.addEventListener("blur", () => drawScale(citedPages));
    leaves.push(leaf);
    $("leaves").append(leaf);
  }
  $("leaves").addEventListener("keydown", (event) => {
    const now = leaves.indexOf(document.activeElement);
    const moves = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: PAGE_COUNT - 1 };
    const target = leaves[moves[event.key]];
    if (!target) return;
    event.preventDefault();
    focusableLeaf(target);
    target.focus();
  });
}

function focusableLeaf(target) {
  leaves.forEach((leaf) => (leaf.tabIndex = leaf === target ? 0 : -1));
}

function markLeaves(searched = [], cited = []) {
  let raised = 0;
  leaves.forEach((leaf, index) => {
    const page = index + 1;
    const isCited = cited.includes(page);
    const isSearched = searched.includes(page);
    leaf.classList.toggle("cited", isCited);
    leaf.classList.toggle("searched", isSearched && !isCited);
    leaf.style.setProperty("--delay", isSearched && !cited.length ? `${raised++ * 45}ms` : "0ms");
    const state = isCited ? ", source of the answer" : isSearched ? ", searched" : "";
    leaf.setAttribute("aria-label", `Page ${page}${state}`);
  });
  citedPages = cited;
  scene?.mark(searched, cited);
  drawScale(cited);
}

// Page numbers under the leaves. The cited page, and the page that is open or under
// the pointer, replace any number too close to them.
function drawScale(cited, pointed = openPage) {
  const special = pointed && !cited.includes(pointed) ? [...cited, pointed] : cited;
  const marks = [1, 10, 20, 30, 40, 50].filter((n) => special.every((page) => Math.abs(page - n) > 3));
  const scale = document.querySelector(".scale");
  scale.replaceChildren(
    ...[...marks, ...special].map((page) => {
      const type = cited.includes(page) ? "strong" : page === pointed ? "pointed" : "";
      const mark = make("span", type, String(page));
      mark.style.left = `${((page - 0.5) / PAGE_COUNT) * 100}%`;
      return mark;
    })
  );
}

/* ---------- Reading one page ---------- */

// The PDF text is cut into short lines. Join them back into headings, list items and paragraphs.
function toBlocks(text) {
  const blocks = [];
  for (const line of text.split("\n")) {
    const last = blocks[blocks.length - 1];
    const isHeading = line === line.toUpperCase() && /[A-Z]{3}/.test(line);
    if (isHeading) {
      const startsNew = /^(CHAPTER|BOOK|PART) /.test(line);
      if (last?.type === "heading" && !startsNew) last.text += ` ${line}`;
      else blocks.push({ type: "heading", text: line });
    } else if (/^\d+\. /.test(line)) {
      blocks.push({ type: "item", text: line });
    } else if (!last || last.type === "heading" || (last.type === "item" && /[.):]$/.test(last.text) && /^[A-Z]/.test(line))) {
      blocks.push({ type: "text", text: line });
    } else {
      last.text += ` ${line}`;
    }
  }
  return blocks;
}

async function showPage(page) {
  openPage = page;
  let content;
  let blocks = null;
  try {
    const data = await call(`/pages/${page}`);
    blocks = toBlocks(data.text);
    content = blocks.map((block) => {
      if (block.type === "heading") return make("h3", block.text.startsWith("CHAPTER") ? "chapter" : "", block.text);
      return make("p", block.type === "item" ? "item" : "", block.text);
    });
  } catch {
    content = [make("p", "", "This page could not be loaded. Check that the server is running, then choose the leaf again.")];
  }
  if (openPage !== page) return; // another page was chosen meanwhile

  $("reader-title").textContent = `Page ${page} of ${PAGE_COUNT}`;
  $("page-text").replaceChildren(...content);
  $("previous").disabled = page === 1;
  $("next").disabled = page === PAGE_COUNT;
  $("reader").hidden = false;
  main.classList.add("with-reader");
  leaves.forEach((leaf, index) => leaf.setAttribute("aria-pressed", index + 1 === page));
  focusableLeaf(leaves[page - 1]);
  drawScale(citedPages);
  if (blocks) scene?.open(page, blocks);
}

function closeReader() {
  openPage = null;
  scene?.open(null);
  $("reader").hidden = true;
  main.classList.remove("with-reader");
  leaves.forEach((leaf) => leaf.setAttribute("aria-pressed", "false"));
}

/* ---------- Asking ---------- */

// "Three types: 1. A (x), 2. B (y)" becomes an intro and a list. Other answers stay as they are.
function splitList(text) {
  const parts = text.split(/(?:^|[\s,;]+)(?:and\s+)?(\d{1,2})\.\s+/);
  const numbers = parts.filter((_, i) => i % 2 === 1).map(Number);
  const inOrder = numbers.length > 1 && numbers.every((n, i) => n === i + 1);
  if (!inOrder) return { intro: text, items: [] };
  const items = parts.filter((_, i) => i > 0 && i % 2 === 0).map((item) => item.replace(/[\s,;.]+$/, ""));
  return { intro: parts[0].trim(), items };
}

function listItem(text) {
  const item = make("li");
  const body = make("div");
  const match = text.match(/^([^(:]+?)\s*(?:\((.+)\)|:\s*(.+))$/);
  body.append(make("strong", "", match ? match[1] : text));
  if (match) body.append(make("span", "", match[2] || match[3]));
  item.append(body);
  return item;
}

function showAnswer(question, result, search) {
  const parts = [make("h2", "", question)];
  if (result.answer === NOT_FOUND) {
    const reason =
      search.similarity < search.minimum
        ? "Nothing in the 50 pages is close to this question."
        : "The closest pages were read, and none of them states the answer.";
    parts.push(make("p", "answer missing", NOT_FOUND), make("p", "explain", reason));
  } else {
    const { intro, items } = splitList(result.answer);
    if (intro) parts.push(make("p", "answer", intro));
    if (items.length) {
      const list = make("ol", "answer-list");
      list.append(...items.map(listItem));
      parts.push(list);
    }
    const sources = make("div", "sources");
    for (const source of result.sources) {
      const button = make("button", "source", `Source: ${source}`);
      button.type = "button";
      button.addEventListener("click", () => {
        showPage(pageOf(source));
        $("reader").scrollIntoView({ block: "nearest" });
      });
      sources.append(button);
    }
    parts.push(sources);
  }
  $("result").replaceChildren(...parts);
  $("result").hidden = false;
}

function showError(question) {
  const retry = make("button", "retry", "Ask again");
  retry.type = "button";
  retry.addEventListener("click", () => ask(question));
  $("result").replaceChildren(
    make("h2", "", question),
    make("p", "answer", "The answer could not be fetched"),
    make("p", "explain", "Gemini may be over its free limit, or the server may have stopped. Wait a minute and ask again."),
    retry
  );
  $("result").hidden = false;
}

const pageOf = (source) => Number(source.match(/\d+/)[0]);

async function ask(question) {
  if ($("submit").disabled) return;
  input.value = question;
  fitInput();
  document.body.classList.add("asked");
  $("submit").disabled = true;
  $("submit").textContent = "Asking";
  $("result").hidden = true;
  closeReader();
  markLeaves();
  $("status").textContent = "Searching the 50 pages…";
  const slow = setTimeout(() => {
    $("status").textContent = "Still waiting for Gemini. If its free limit is reached, this takes about 40 seconds.";
  }, 9000);

  try {
    const search = await call("/search", { question });
    markLeaves(search.pages);
    $("status").textContent = `Reading the closest pages: ${search.pages.join(", ")}`;

    const result = await call("/ask", { question });
    const cited = [...new Set(result.sources.map(pageOf))];
    markLeaves(search.pages, cited);
    showAnswer(question, result, search);
    $("status").textContent = cited.length
      ? `Searched pages ${search.pages.join(", ")}. The answer is on page ${cited.join(", ")}.`
      : `Searched pages ${search.pages.join(", ")}. The answer is not there.`;
    if (cited.length) await showPage(cited[0]);
  } catch {
    markLeaves();
    showError(question);
    $("status").textContent = "No answer this time.";
  } finally {
    clearTimeout(slow);
    scene?.rest();
    $("submit").disabled = false;
    $("submit").textContent = "Ask";
  }
}

function fitInput() {
  input.style.height = "auto";
  input.style.height = `${input.scrollHeight}px`;
}

/* ---------- Start ---------- */

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (input.value.trim()) ask(input.value.trim());
});
input.addEventListener("input", fitInput);
window.addEventListener("resize", fitInput);
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});
$("previous").addEventListener("click", () => showPage(openPage - 1));
$("next").addEventListener("click", () => showPage(openPage + 1));

for (const question of EXAMPLES) {
  const item = make("li");
  const button = make("button", "", question);
  button.type = "button";
  button.addEventListener("click", () => {
    window.scrollTo({ top: 0 });
    ask(question);
  });
  item.append(button);
  $("examples").append(item);
}

buildLeaves();
markLeaves();

// Without WebGL the flat leaves are shown instead, and everything else works the same
const showFlatLeaves = () => {
  scene = null;
  $("stage").classList.add("flat");
};
Promise.all([import("/static/scene.js"), document.fonts.load('750 58px "Anek Latin"')])
  .then(([module]) => {
    scene = module.createScene($("stage"), leaves, showFlatLeaves);
  })
  .catch(showFlatLeaves);
