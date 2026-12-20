(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const { PRESETS, calculate, parseNumber } = globalThis.EkinvyaNpk;
  const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
  const amount = value => value > 0 && value < 0.01 ? "< 0,01" : decimal.format(value);

  // Normal links keep browser history and direct links working without a router.
  const links = [...document.querySelectorAll("nav a")];
  function showPage(focus) {
    const current = links.find(link => link.hash === location.hash) || links[0];
    for (const link of links) {
      byId(link.hash.slice(1)).hidden = current !== link;
      if (current === link) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    const title = byId(current.hash.slice(1)).querySelector("h1");
    document.title = title.textContent + " | Ekinvya";
    if (focus) title.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  const rows = byId("fertilizers");
  const area = byId("area");
  const nutrients = ["n", "p", "k"];
  const rowInput = (row, key) => row.querySelector("." + key);
  function update() {
    const fields = [...rows.children];
    const entries = fields.map((row, index) => {
      row.querySelector("legend").textContent = (index + 1) + ". gübre";
      const remove = rowInput(row, "remove");
      remove.hidden = fields.length === 1;
      remove.setAttribute("aria-label", (index + 1) + ". gübreyi kaldır");
      return {
        name: PRESETS[rowInput(row, "preset").value].name,
        q: rowInput(row, "q").value,
        n: rowInput(row, "n").value,
        p: rowInput(row, "p").value,
        k: rowInput(row, "k").value
      };
    });
    const { data, errors } = calculate(area.value, entries);
    for (const input of document.querySelectorAll('[aria-invalid="true"]')) {
      input.removeAttribute("aria-invalid");
      if (input === area) input.setAttribute("aria-describedby", "area-hint");
      else input.removeAttribute("aria-describedby");
    }
    for (const error of errors) {
      if (!error.key) continue;
      const input = error.key === "area" ? area : rowInput(fields[error.index], error.key);
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", "errors");
    }
    const warning = byId("errors");
    warning.hidden = !errors.length;
    warning.textContent = errors.map(error =>
      (error.index == null ? "" : (error.index + 1) + ". gübre · ") + error.message
    ).join(" ");
    byId("coverage").textContent = data ? amount(data.area) + " dekar için" : "İşaretli değerleri kontrol et.";
    for (const key of ["N", "P", "K"]) {
      byId("out" + key).textContent = data ? amount(data[key]) : "—";
    }
    byId("total").textContent = data ? amount(data.total) + " kg" : "—";
    byId("per-area").textContent = data ? amount(data.total / data.area) + " kg/da" : "—";
  }

  function addFertilizer(preset, quantity) {
    const row = byId("fertilizer-row").content.firstElementChild.cloneNode(true);
    const select = rowInput(row, "preset");
    PRESETS.forEach((item, index) => select.add(new Option(item.name, index)));
    select.value = String(preset);
    rowInput(row, "q").value = quantity;
    function fillRatios() {
      for (const key of nutrients) rowInput(row, key).value = PRESETS[select.value][key];
      update();
    }
    select.addEventListener("change", fillRatios);
    row.addEventListener("input", event => {
      const key = event.target.className;
      if (nutrients.includes(key) && parseNumber(event.target.value) !== PRESETS[select.value][key]) {
        select.value = "0";
      }
      if (event.target !== select) update();
    });
    rowInput(row, "remove").addEventListener("click", () => {
      const target = row.nextElementSibling || row.previousElementSibling;
      if (!target) return;
      row.remove();
      update();
      rowInput(target, "preset").focus();
    });
    rows.append(row);
    fillRatios();
    return select;
  }

  function example() {
    area.value = "20";
    rows.replaceChildren();
    addFertilizer(PRESETS.findIndex(item => item.name === "15-15-15"), "200");
  }
  byId("add").addEventListener("click", () => addFertilizer(0, "0").focus());
  byId("reset").addEventListener("click", example);
  area.addEventListener("input", update);

  // These fixtures and all user edits live only in this document.
  const samples = [
    { crop: "Buğday", area: 20, costs: [5400, 12200, 7400] },
    { crop: "Ayçiçeği", area: 34, costs: [8700, 12900, 9000] },
    { crop: "Kanola", area: 12, costs: [3200, 8400, 5200] }
  ];
  const plotButtons = [...document.querySelectorAll("button[data-field]")];
  let selected;
  function selectPlot(index) {
    selected = samples[index];
    for (const plot of document.querySelectorAll("[data-field]")) {
      const current = Number(plot.dataset.field) === index;
      if (plot.matches("button")) plot.setAttribute("aria-pressed", String(current));
      else plot.classList.toggle("active", current);
    }
    const total = selected.costs.reduce((sum, cost) => sum + cost, 0);
    byId("field-name").textContent = plotButtons[index].querySelector("b").textContent + " tarlası";
    byId("field-crop").textContent = selected.crop + " · " + amount(selected.area) + " da";
    byId("ledger").replaceChildren(...["Tohum", "Gübre", "Yakıt ve işçilik"].map((label, i) => {
      const line = document.createElement("div");
      const item = document.createElement("dt");
      const value = document.createElement("dd");
      item.textContent = label;
      value.textContent = amount(selected.costs[i]) + " ₺";
      line.append(item, value);
      return line;
    }));
    byId("field-total").textContent = amount(total) + " ₺";
    byId("field-unit").textContent = amount(total / selected.area) + " ₺/da";
  }
  document.querySelectorAll("[data-field]").forEach(plot => {
    plot.addEventListener("click", () => selectPlot(Number(plot.dataset.field)));
  });
  byId("use-area").addEventListener("click", () => {
    area.value = selected.area;
    update();
    location.hash = "npk";
  });

  example();
  selectPlot(0);
  showPage(false);
  window.addEventListener("hashchange", () => showPage(true));
})();
