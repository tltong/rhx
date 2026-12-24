import {listVisualQuestionInventory} from "../../question_module.js?v=visual-question-bank-v1";

const filters = Array.from(document.querySelectorAll("[data-filter]"));
const inventory = document.querySelector("#inventory");
const status = document.querySelector("#inventory-status");
const refresh = document.querySelector("#refresh-inventory");
const body = document.querySelector("#inventory-rows");
const summary = ["total", "unused", "unknown"];
const numberFormat = new Intl.NumberFormat();
const difficultyNames = {easy: "Easy", medium: "Medium", hard: "Hard", other: "Other"};
let rows = [];

function standardLabel({country, level, year}) {
  const grade = level.toLowerCase() === "primary" ? "Standard" : "Year";
  return `${grade} ${year} · ${country} ${level}`;
}

function updateOptions() {
  for (const filter of filters) {
    const name = filter.dataset.filter;
    const previous = filter.value;
    const values = new Set(rows.map(row => row[name]));
    filter.replaceChildren(new Option("All", ""));
    for (const value of values) {
      const label = name === "difficulty" ? difficultyNames[value] : value;
      filter.append(new Option(label, value));
    }
    if (values.has(previous)) filter.value = previous;
  }
}

function render() {
  const selected = rows.filter(row => filters.every(filter =>
    !filter.value || filter.value === row[filter.dataset.filter]
  ));
  for (const field of summary) {
    const sum = selected.reduce((total, row) => total + row[field], 0);
    document.getElementById(`${field}-count`).textContent = numberFormat.format(sum);
  }

  const result = document.createDocumentFragment();
  for (const row of selected) {
    const line = document.createElement("tr");
    const labels = [row.standard, row.subject, row.topic, row.language, difficultyNames[row.difficulty]];
    for (const label of labels) {
      const cell = line.insertCell();
      cell.dir = "auto";
      cell.textContent = label;
    }
    for (const field of summary) {
      const cell = line.insertCell();
      cell.className = "number";
      cell.textContent = numberFormat.format(row[field]);
    }
    result.append(line);
  }
  if (selected.length === 0) {
    const line = document.createElement("tr");
    const cell = line.insertCell();
    cell.colSpan = 8;
    cell.textContent = rows.length ? "No rows match these filters." : "No syllabus topics are configured.";
    result.append(line);
  }
  body.replaceChildren(result);
}

async function load() {
  refresh.disabled = true;
  inventory.hidden = true;
  status.hidden = false;
  status.textContent = "Loading question counts…";
  try {
    rows = (await listVisualQuestionInventory()).map(row => ({...row, standard: standardLabel(row)}));
    updateOptions();
    render();
    status.hidden = true;
    inventory.hidden = false;
  } catch (error) {
    console.error("Unable to load visual question inventory", error);
    status.textContent = "Question counts could not be loaded. Use Refresh counts to try again.";
  } finally {
    refresh.disabled = false;
  }
}

for (const filter of filters) filter.addEventListener("change", render);
refresh.addEventListener("click", load);
void load();
