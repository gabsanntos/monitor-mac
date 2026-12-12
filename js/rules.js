// Regras puras: alertas, título da barra de menus e candidatos da varredura.
import { THRESHOLDS, INTERVALS, PROTECTED, TMP_MIN_AGE_MS } from "./config.js";

const GB = 2 ** 30;
export const fmtGB = (b) => (b / GB).toFixed(1).replace(".", ",") + " GB";

export function activeAlerts(s) {
  const out = [];
  if (s.pressure === THRESHOLDS.pressureCritical) out.push("pressao-critica");
  else if (s.pressure === THRESHOLDS.pressureWarn) out.push("pressao");
  if (s.disk && s.disk.freeB < THRESHOLDS.diskFreeMinB) out.push("disco");
  if (s.swap && s.swap.usedB > THRESHOLDS.swapUsedMaxB) out.push("swap");
  return out;
}

export function alertsToSend(active, lastSent, now) {
  // Guarda o horário de cada aviso até o fim do intervalo, mesmo se a
  // condição sumir: um alerta que oscila não repete dentro de 30 min.
  const next = {};
  for (const [c, t] of Object.entries(lastSent)) {
    if (now - t < INTERVALS.alertCooldownMs) next[c] = t;
  }
  const send = [];
  for (const c of active) {
    if (next[c] === undefined) {
      send.push(c);
      next[c] = now;
    }
  }
  return { send, lastSent: next };
}

export function alertMessage(c, s) {
  switch (c) {
    case "pressao":
      return "Memória sob pressão: o Mac está usando swap e pode ficar lento. Feche apps que não está usando ou abra o Monitor Mac para varrer.";
    case "pressao-critica":
      return "Memória em nível crítico: apps podem travar. Salve seu trabalho e feche apps pesados agora.";
    case "disco":
      return `Disco quase cheio: só ${s.disk ? fmtGB(s.disk.freeB) : "?"} livres. Abra o Monitor Mac e rode uma varredura.`;
    case "swap":
      return `Swap alto: ${s.swap ? fmtGB(s.swap.usedB) : "?"} em uso no disco. Reiniciar o Mac libera esse espaço.`;
    default:
      return "Monitor Mac: atenção aos recursos do sistema.";
  }
}

export function menuTitle(s, active) {
  const warn = active.length ? "⚠ " : "";
  if (s.memUsedB == null || !s.memTotalB) return `${warn}RAM —`;
  const pct = Math.round((s.memUsedB / s.memTotalB) * 100);
  const temp = s.tempC == null ? "" : ` · ${Math.round(s.tempC)}°`;
  return `${warn}RAM ${pct}%${temp}`.slice(0, 30);
}

const baseName = (p) => p.replace(/\/+$/, "").split("/").at(-1);

export function isProtected(name) {
  return PROTECTED.some((re) => re.test(name));
}

export function matchesRunningApp(dirName, running) {
  const d = dirName.toLowerCase();
  return running.some(({ name, bundleId }) => {
    const b = (bundleId || "").toLowerCase();
    const n = (name || "").toLowerCase();
    if (b && (d === b || d.startsWith(b + "."))) return true;
    if (d === n) return true;
    // Pasta com o nome do fabricante: "Google" casa com com.google.Chrome
    // e com "Google Chrome". O primeiro segmento (com, org...) não conta.
    const segs = b.split(".").slice(1);
    return d.length >= 3 && (segs.includes(d) || n.split(/\s+/)[0] === d);
  });
}

const GROUP_TITLES = { cache: null, temp: "Temporários", download: "Downloads grandes" };

export function buildGroups({ du, tmpAges, downloads, running, now }) {
  const groups = [];
  for (const { root, kind, entries } of du) {
    const items = entries
      .filter((e) => e.bytes > 0 && !isProtected(baseName(e.path)))
      .filter((e) => kind !== "temp" || now - (tmpAges[e.path] ?? now) > TMP_MIN_AGE_MS)
      .map((e) => {
        const label = baseName(e.path);
        const open = kind === "cache" && matchesRunningApp(label, running);
        return { id: e.path, path: e.path, bytes: e.bytes, kind, label, checked: !open, note: open ? "app aberto" : null };
      })
      .sort((a, b) => b.bytes - a.bytes);
    if (items.length) groups.push(group(root, GROUP_TITLES[kind] ?? root, kind, items));
  }
  const dl = downloads
    .filter((e) => e.bytes > 0)
    .map((e) => ({ id: e.path, path: e.path, bytes: e.bytes, kind: "download", label: baseName(e.path), checked: false, note: null }))
    .sort((a, b) => b.bytes - a.bytes);
  if (dl.length) groups.push(group("downloads", GROUP_TITLES.download, "download", dl));
  return groups;
}

function group(id, title, kind, items) {
  return { id, title, kind, items, bytes: items.reduce((s, i) => s + i.bytes, 0) };
}
