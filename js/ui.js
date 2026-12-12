// Render do painel, da lista da varredura e da confirmação.
// Todo valor vindo de comando entra no DOM só por textContent.
import { fmtGB } from "./rules.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  for (const k of kids) n.append(k);
  return n;
};
const fmtSize = (b) => (b >= 2 ** 30 ? fmtGB(b) : `${Math.max(1, Math.round(b / 2 ** 20))} MB`);
const fmtAge = (s) => (s >= 86400 ? `${Math.floor(s / 86400)} d` : s >= 3600 ? `${Math.floor(s / 3600)} h` : `${Math.max(1, Math.floor(s / 60))} min`);
const PRESSURE = { 1: "normal", 2: "aviso", 4: "crítica" };
const ALERT_LABEL = { pressao: "Memória sob pressão", "pressao-critica": "Memória crítica", disco: "Disco quase cheio", swap: "Swap alto" };

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const ease = (t) => 1 - (1 - t) ** 4;

// Número que desliza do valor anterior até o novo.
function tween(node, to, fmt, ms = 800) {
  if (to == null) { node.textContent = "—"; node._v = null; return; }
  const from = node._v ?? to;
  node._v = to;
  if (reduced() || from === to) { node.textContent = fmt(to); return; }
  const t0 = performance.now();
  cancelAnimationFrame(node._raf);
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    node.textContent = fmt(from + (to - from) * ease(k));
    if (k < 1) node._raf = requestAnimationFrame(step);
  };
  node._raf = requestAnimationFrame(step);
}

function meter(id, frac, warn) {
  const m = $(id);
  m.classList.toggle("warn", warn);
  m.firstElementChild.style.width = `${Math.round(Math.min(1, Math.max(0, frac)) * 100)}%`;
}

export function renderSample(s, active) {
  const pct = s.memUsedB != null && s.memTotalB ? s.memUsedB / s.memTotalB : null;
  tween($("ram-pct"), pct == null ? null : pct * 100, (v) => `${Math.round(v)}%`);
  $("ram-arc").style.strokeDashoffset = String(314.16 * (1 - (pct ?? 0)));
  $("ram-ring").classList.toggle("warn", active.includes("pressao") || active.includes("pressao-critica"));
  $("ram-used").textContent = pct == null ? "indisponível" : `${fmtGB(s.memUsedB).replace(" GB", "")} / ${Math.round(s.memTotalB / 2 ** 30)} GB`;
  $("pressure").textContent = s.pressure == null ? "indisponível" : PRESSURE[s.pressure];
  if (s.cpuPct == null) $("cpu").textContent = "indisponível";
  else tween($("cpu"), s.cpuPct, (v) => `${Math.round(v)}%`);
  $("temp").textContent = s.tempC != null ? `${Math.round(s.tempC)} °C` : s.therm ? `nível ${s.therm}` : "indisponível";
  $("temp-hint").hidden = s.tempC != null;
  if (s.disk) {
    tween($("disk"), s.disk.freeB, fmtGB);
    meter("disk-meter", s.disk.freeB / s.disk.totalB, active.includes("disco"));
  } else $("disk").textContent = "—";
  if (s.swap) {
    tween($("swap"), s.swap.usedB, fmtGB);
    meter("swap-meter", s.swap.totalB ? s.swap.usedB / s.swap.totalB : 0, active.includes("swap"));
  } else $("swap").textContent = "—";
  $("alerts").replaceChildren(...active.map((a) => el("span", { className: "alert", textContent: ALERT_LABEL[a] })));
  $("updated").textContent = `atualizado ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
}

export function renderScan(groups, onChange) {
  const total = groups.reduce((s, g) => s + g.bytes, 0);
  $("scan-title").textContent = groups.length ? `${fmtSize(total)} encontrados` : "Nada para limpar";
  $("groups").replaceChildren(...groups.map((g, gi) => {
    const all = el("input", { type: "checkbox", id: `g-${g.id}`, ariaLabel: `Marcar ${g.title}` });
    const items = g.items.map((it) => {
      const box = el("input", { type: "checkbox", checked: it.checked, id: `i-${it.id}` });
      box.dataset.path = it.path;
      box._item = it;
      const label = el("label", { className: "item" }, box, el("span", { textContent: it.label }));
      if (it.note) label.append(el("span", { className: "tag", textContent: it.note }));
      label.append(el("small", { textContent: fmtSize(it.bytes) }));
      return label;
    });
    const boxes = () => items.map((l) => l.querySelector("input"));
    const sync = () => {
      const b = boxes();
      all.checked = b.every((x) => x.checked);
      all.indeterminate = !all.checked && b.some((x) => x.checked);
      onChange();
    };
    all.addEventListener("click", (e) => e.stopPropagation());
    all.addEventListener("change", () => { for (const b of boxes()) b.checked = all.checked; sync(); });
    for (const b of boxes()) b.addEventListener("change", sync);
    const summary = el("summary", {}, all, el("b", { textContent: g.title }), el("em", { textContent: `${g.items.length} · ${fmtSize(g.bytes)}` }));
    const d = el("details", {}, summary, ...items);
    d.style.setProperty("--i", gi);
    queueMicrotask(sync);
    return d;
  }));
}

export function selectedItems() {
  return [...$("groups").querySelectorAll("label.item input:checked")].map((b) => b._item);
}

export function renderConfirm(items, onConfirm, onCancel) {
  const box = $("confirm");
  const total = items.reduce((s, i) => s + i.bytes, 0);
  const dl = items.filter((i) => i.kind === "download").length;
  const list = el("ul", {}, ...items.slice(0, 50).map((i) => el("li", { textContent: `${i.label} — ${fmtSize(i.bytes)}` })));
  if (items.length > 50) list.append(el("li", { textContent: `e mais ${items.length - 50} itens` }));
  const text = `Apagar ${items.length} itens (${fmtSize(total)}). Caches e temporários são apagados de vez` +
    (dl ? `; ${dl} download(s) vão para a Lixeira.` : ".");
  const yes = el("button", { type: "button", id: "confirm-yes", className: "danger", textContent: "Confirmar limpeza" });
  const no = el("button", { type: "button", className: "ghost", id: "confirm-no", textContent: "Cancelar" });
  yes.onclick = onConfirm;
  no.onclick = onCancel;
  box.replaceChildren(el("div", { className: "glass confirm sheet" }, el("strong", { textContent: text }), list, el("div", { className: "row" }, yes, no)));
  box.hidden = false;
  box.scrollIntoView?.({ behavior: reduced() ? "auto" : "smooth", block: "nearest" });
  yes.focus({ preventScroll: true });
}

export function hideConfirm() {
  $("confirm").hidden = true;
  $("confirm").replaceChildren();
}

export function renderApps(apps, onQuit) {
  const top = apps.slice(0, 12);
  $("apps").replaceChildren(...(top.length ? top.map((a, ai) => {
    const btn = el("button", { type: "button", className: "ghost small", textContent: "Fechar" });
    btn.onclick = () => { btn.disabled = true; onQuit(a.app); };
    const row = el("div", { className: "app" },
      el("span", { textContent: a.app }),
      el("small", { textContent: `${fmtSize(a.rssB)} · aberto há ${fmtAge(a.etimeSec)}` }),
      btn);
    row.style.setProperty("--i", ai);
    return row;
  }) : [el("p", { className: "note", textContent: "Nenhum app encontrado." })]));
}
