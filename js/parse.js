// Parsers puros da saída de comandos do macOS.

const round1 = (n) => Math.round(n * 10) / 10;

export function parseCpu(topOut) {
  const lines = topOut.split("\n").filter((l) => l.includes("CPU usage"));
  const last = lines.at(-1);
  const idle = last && last.match(/([\d.]+)% idle/);
  if (!idle) throw new Error("parseCpu: linha 'CPU usage' não encontrada");
  return round1(100 - Number(idle[1]));
}

// iostat -n 0 -c 2 -w 1: a última linha é a amostra do último segundo
// (a primeira é a média desde o boot). Colunas: us sy id ...
export function parseIostatCpu(out) {
  const rows = out.split("\n").map((l) => l.trim().split(/\s+/)).filter((c) => c.length >= 3 && /^\d+$/.test(c[2]));
  const last = rows.at(-1);
  if (!last) throw new Error("parseIostatCpu: formato inesperado");
  return round1(100 - Number(last[2]));
}

export function parseVmStat(out) {
  const size = out.match(/page size of (\d+) bytes/);
  if (!size) throw new Error("parseVmStat: page size ausente");
  const pageSize = Number(size[1]);
  const pages = (label) => {
    const m = out.match(new RegExp(`${label}:\\s+(\\d+)\\.`));
    return m ? Number(m[1]) * pageSize : 0;
  };
  return {
    pageSize,
    freeB: pages("Pages free"),
    activeB: pages("Pages active"),
    inactiveB: pages("Pages inactive"),
    wiredB: pages("Pages wired down"),
    compressedB: pages("Pages occupied by compressor"),
  };
}

export function parseMemSize(out) {
  const n = Number(out.trim());
  if (!Number.isFinite(n) || n <= 0) throw new Error("parseMemSize: valor inválido");
  return n;
}

export function parseSwap(out) {
  const total = out.match(/total = ([\d.]+)M/);
  const used = out.match(/used = ([\d.]+)M/);
  if (!total || !used) throw new Error("parseSwap: formato inesperado");
  return {
    totalB: Math.round(Number(total[1]) * 2 ** 20),
    usedB: Math.round(Number(used[1]) * 2 ** 20),
  };
}

export function parsePressure(out) {
  const n = Number(out.trim());
  if (n !== 1 && n !== 2 && n !== 4) throw new Error(`parsePressure: nível ${out.trim()}`);
  return n;
}

export function parseDf(out) {
  const line = out.trim().split("\n")[1];
  const cols = line ? line.trim().split(/\s+/) : [];
  const total = Number(cols[1]);
  const free = Number(cols[3]);
  if (!Number.isFinite(total) || !Number.isFinite(free)) throw new Error("parseDf: formato inesperado");
  return { totalB: total * 1024, freeB: free * 1024 };
}

export function parseSmctemp(out) {
  const m = out.trim().match(/^-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return n > 0 && n < 150 ? n : null;
}

export function parseTherm(out) {
  if (/No thermal warning level/i.test(out)) return "normal";
  const m = out.match(/thermal warning level[^\d]*(\d+)/i);
  if (!m) return "normal";
  const lvl = Number(m[1]);
  if (lvl === 0) return "normal";
  return lvl >= 2 ? "alto" : "moderado";
}

export function parseDu(out) {
  return out.split("\n").filter(Boolean).map((line) => {
    const tab = line.indexOf("\t");
    return { path: line.slice(tab + 1), bytes: Number(line.slice(0, tab)) * 1024 };
  }).filter((e) => Number.isFinite(e.bytes));
}

export function parseEtime(s) {
  const [days, rest] = s.includes("-") ? s.split("-") : ["0", s];
  const parts = rest.split(":").map(Number);
  while (parts.length < 3) parts.unshift(0);
  const [h, m, sec] = parts;
  return Number(days) * 86400 + h * 3600 + m * 60 + sec;
}

export function parsePsApps(out) {
  const groups = new Map();
  for (const line of out.split("\n")) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (!m) continue;
    const [, pid, rssKB, etime, comm] = m;
    if (comm.startsWith("/System/")) continue;
    const app = comm.match(/^(.*?\/([^/]+)\.app)(\/|$)/);
    if (!app) continue;
    const appPath = app[1];
    const g = groups.get(appPath) ?? { app: app[2], appPath, rssB: 0, pids: [], etimeSec: 0 };
    g.rssB += Number(rssKB) * 1024;
    g.pids.push(Number(pid));
    g.etimeSec = Math.max(g.etimeSec, parseEtime(etime));
    groups.set(appPath, g);
  }
  return [...groups.values()].sort((a, b) => b.rssB - a.rssB);
}

export function parseLsappinfo(out) {
  const apps = [];
  for (const block of out.split(/\n(?=\s*\d+\) ")/)) {
    const name = block.match(/^\s*\d+\) "(.*)" ASN/);
    const bundle = block.match(/bundleID="([^"]+)"/);
    const pid = block.match(/pid = (\d+)/);
    if (name && bundle && pid) apps.push({ name: name[1], bundleId: bundle[1], pid: Number(pid[1]) });
  }
  return apps;
}
