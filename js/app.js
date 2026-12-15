// Boot do Monitor Mac: instalação, permissões, barra de menus, laço e alertas.
import { INTERVALS } from "./config.js";
import { activeAlerts, alertsToSend, alertMessage, menuTitle, fmtGB } from "./rules.js";
import { sample, scan, clean, quitApp, createBusy, createLoop } from "./system.js";
import { renderSample, renderScan, selectedItems, renderConfirm, hideConfirm, renderApps } from "./ui.js";

const $ = (id) => document.getElementById(id);
const PERMS = ["full-access", "menu-bar", "notifications", "overlay"];
// Sempre as mesmas opções para cada modo: opções diferentes recarregam a página.
const WINDOW_OPTS = { titleBarStyle: "hiddenInset", dragHeight: 36, vibrancy: "under-window", width: 380, height: 560 };
const WIDGET_OPTS = {
  frame: false, dragHeight: 0, vibrancy: "popover", visualEffectState: "active", alwaysOnTop: true,
  resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
  hasShadow: true, roundedCorners: true, width: 360, height: 600,
};
let widget = false;
const busy = createBusy();
let desktop = null;
let lastSent = {};
let lastSample = null;
let trayOn = false;
let notifyOn = false;

function showError(msg) {
  $("error").textContent = msg;
  $("error").hidden = !msg;
}

function gate(text, label, onClick) {
  $("gate").hidden = false;
  $("gate-text").textContent = text;
  const btn = $("gate-btn");
  btn.hidden = !label;
  if (label) {
    btn.textContent = label;
    btn.onclick = onClick;
  }
}

function drawIcon(size, template) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const u = size / 32;
  if (!template) {
    g.fillStyle = "#000";
    g.beginPath(); g.roundRect(0, 0, size, size, 7 * u); g.fill();
  }
  const ink = template ? "#000" : "#fff";
  // chip
  g.strokeStyle = ink; g.lineWidth = 2 * u;
  g.beginPath(); g.roundRect(7 * u, 7 * u, 18 * u, 18 * u, 3 * u); g.stroke();
  for (let i = 0; i < 3; i++) {
    const p = (11 + i * 5) * u;
    g.beginPath(); g.moveTo(p, 3 * u); g.lineTo(p, 7 * u); g.moveTo(p, 25 * u); g.lineTo(p, 29 * u); g.stroke();
  }
  // nível
  g.fillStyle = ink;
  g.fillRect(11 * u, 15 * u, 10 * u, 6 * u);
  return c.toDataURL("image/png");
}

async function setTray(title) {
  if (!trayOn) return;
  try {
    await desktop.tray.set({
      icon: drawIcon(36, true),
      title,
      toolTip: "Monitor Mac: clique para abrir",
      click: toggleWidget,
    });
  } catch {
    trayOn = false;
  }
}

async function tick() {
  try {
    const s = await sample(desktop);
    lastSample = s;
    const active = activeAlerts(s);
    // Painel fechado: só barra de menus e alertas, sem redesenhar a página.
    if (document.visibilityState === "visible") renderSample(s, active);
    const r = alertsToSend(active, lastSent, Date.now());
    lastSent = r.lastSent;
    if (notifyOn) for (const c of r.send) desktop.notification.show({ body: alertMessage(c, s) }).catch(() => {});
    await setTray(menuTitle(s, active));
    showError("");
  } catch (e) {
    showError(`Falha ao ler o sistema: ${e.message}`);
  }
}

const loop = createLoop({
  run: tick,
  delay: () => (document.visibilityState === "visible" ? INTERVALS.visibleMs : INTERVALS.hiddenMs),
});

function refreshButtons() {
  $("scan-btn").classList.toggle("busy", busy.active);
  $("clean-btn").classList.toggle("busy", busy.active);
  $("scan-btn").disabled = busy.active;
  $("clean-btn").disabled = busy.active || selectedItems().length === 0;
}

async function doScan() {
  $("scan-status").textContent = "Varrendo…";
  hideConfirm();
  $("clean-status").textContent = "";
  const r = await busy.run(async () => { refreshButtons(); return scan(desktop); });
  refreshButtons();
  if (!r) return;
  $("scan-status").textContent = "";
  const first = $("results").hidden;
  $("results").hidden = false;
  if (first) $("results").scrollIntoView?.({ behavior: "smooth", block: "start" });
  renderScan(r.groups, refreshButtons);
  renderApps(r.apps, onQuit);
  refreshButtons();
}

async function onQuit(name) {
  try {
    await quitApp(desktop, name);
    $("scan-status").textContent = `Pedido para fechar ${name} enviado.`;
  } catch (e) {
    $("scan-status").textContent = `Não consegui fechar ${name}: ${e.message}`;
  }
  setTimeout(() => loop.now(), 3000);
}

function askClean() {
  const items = selectedItems();
  if (!items.length || busy.active) return;
  renderConfirm(items, () => doClean(items), hideConfirm);
}

async function doClean(items) {
  hideConfirm();
  $("clean-status").textContent = "Limpando…";
  const r = await busy.run(async () => { refreshButtons(); return clean(desktop, items); });
  refreshButtons();
  if (!r) return;
  const fails = r.failed.length ? ` ${r.failed.length} item(ns) não puderam ser apagados.` : "";
  const msg = `${fmtGB(r.freedB)} liberados.${fails}`;
  await doScan();
  $("clean-status").textContent = msg;
  loop.now();
}

async function showWidget() {
  await desktop.window.show().catch(() => {});
  if (widget) await desktop.window.place({ anchor: "top_right", margin: 8 }).catch(() => {});
}

async function toggleWidget() {
  if (widget && document.visibilityState === "visible" && document.hasFocus()) {
    await desktop.window.hide().catch(() => {});
  } else {
    await showWidget();
  }
}

// Widget: some ao clicar fora ou apertar Esc, como os menus do macOS.
function bindWidgetDismiss() {
  window.addEventListener("blur", () => {
    setTimeout(() => { if (!document.hasFocus()) desktop.window.hide().catch(() => {}); }, 150);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") desktop.window.hide().catch(() => {});
  });
}

// Widget com a permissão "overlay"; sem ela, janela comum. Devolve true se a
// página vai recarregar com as novas opções.
async function applyWindowMode() {
  const overlay = await desktop.permissions.state("overlay").catch(() => "unavailable");
  const want = overlay === "granted";
  try {
    const r = await desktop.window.setOptions(want ? WIDGET_OPTS : WINDOW_OPTS);
    if (r.reloading) return true;
    widget = want && r.applied === "now";
  } catch {
    widget = false;
    if (want) {
      const r = await desktop.window.setOptions(WINDOW_OPTS).catch(() => null);
      if (r?.reloading) return true;
    }
  }
  document.documentElement.classList.toggle("widget", widget);
  if (widget) {
    await desktop.window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }).catch(() => {});
    await desktop.window.place({ anchor: "top_right", margin: 8 }).catch(() => {});
  }
  return false;
}

async function start(states) {
  if (widget) bindWidgetDismiss();
  $("gate").hidden = true;
  $("live").hidden = false;
  trayOn = states["menu-bar"] === "granted";
  notifyOn = states.notifications === "granted";
  if (!trayOn) showError("Sem permissão de barra de menus: o monitor fica só nesta janela.");
  $("scan-btn").onclick = doScan;
  $("clean-btn").onclick = askClean;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") loop.now();
  });
  loop.now();
}

async function requestPerms() {
  try {
    const states = await desktop.permissions.request(PERMS);
    if (states["full-access"] === "granted") {
      if (await applyWindowMode()) return; // recarrega já como widget
      return start(states);
    }
    if (states["full-access"] === "denied") {
      gate("Sem acesso total o monitor não consegue ler o sistema.", "Abrir permissões", () => desktop.permissions.manage().then(boot));
    } else {
      gate("O acesso total não está disponível agora. Tente de novo em instantes.", "Tentar de novo", requestPerms);
    }
  } catch (e) {
    gate(`Não consegui pedir as permissões: ${e.message}`, "Tentar de novo", requestPerms);
  }
}

async function boot() {
  const states = await desktop.permissions.state();
  // Permissão nova (overlay) ainda não pedida: um clique para virar widget.
  const pending = PERMS.some((p) => states[p] === "prompt");
  if (states["full-access"] === "granted" && !pending) return start(states);
  if (states["full-access"] === "denied") {
    return gate("O acesso total foi negado. Ele é necessário para ler CPU, RAM e disco.", "Abrir permissões", () => desktop.permissions.manage().then(boot));
  }
  gate("O monitor precisa de acesso total (ler o sistema e limpar o que você marcar), barra de menus, notificações e sobreposição (para abrir como widget no topo).", "Ativar monitor", requestPerms);
}

{
  desktop = (await window.claude?.use?.("desktop")) ?? null;
  if (!desktop?.fs) {
    const offer = async (state) => {
      if (state === "opened" || state === "cancelled") return;
      const open = state === "installed" && desktop.install.open;
      if (open || state === "available") {
        gate("Este app funciona instalado no Mac.", open ? "Abrir app" : "Instalar como app",
          () => desktop.install[open ? "open" : "request"]().then(offer, (e) => showError(e.message)));
      } else {
        gate("Este app funciona só instalado: instale pelo Claude desktop e abra pelos seus apps.");
      }
    };
    await offer(await desktop?.install?.state?.());
  } else {
    document.documentElement.classList.add("native");
    desktop.app.dock.setIcon(drawIcon(256, false)).catch(() => {});
    if (!(await applyWindowMode())) await boot();
  }
}
