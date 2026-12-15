// Camada fina sobre claude.use("desktop"). Recebe o objeto desktop por
// parâmetro para poder ser testada com um falso.
import { CACHE_ROOTS, DOWNLOADS, DU_CONCURRENCY } from "./config.js";
import {
  parseIostatCpu, parseVmStat, parseMemSize, parseSwap, parsePressure, parseDf,
  parseSmctemp, parseTherm, parseDu, parsePsApps, parseLsappinfo,
} from "./parse.js";
import { buildGroups, isProtected } from "./rules.js";

export const shQuote = (s) => `'${String(s).replaceAll("'", `'\\''`)}'`;
export const asQuote = (s) => `"${String(s).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

const SMCTEMP = "if [ -x /opt/homebrew/bin/smctemp ]; then /opt/homebrew/bin/smctemp -c; else smctemp -c; fi";

async function run(desktop, cmd, { allowFail = false } = {}) {
  const r = await desktop.childProcess.exec(cmd, { timeout: 60000 });
  if (r.code !== 0 && !allowFail) throw new Error(`exit ${r.code}: ${cmd}`);
  return r.stdout;
}

const value = (settled, parse) => {
  if (settled.status !== "fulfilled") return null;
  try { return parse(settled.value); } catch { return null; }
};

export async function sample(desktop) {
  const cmds = [
    "iostat -n 0 -c 2 -w 1",
    "vm_stat",
    "sysctl -n hw.memsize",
    "sysctl vm.swapusage",
    "sysctl -n kern.memorystatus_vm_pressure_level",
    "df -k /System/Volumes/Data",
    SMCTEMP,
    "pmset -g therm",
  ];
  const [top, vm, mem, swap, pressure, df, temp, therm] =
    await Promise.allSettled(cmds.map((c) => run(desktop, c)));
  const vmStat = value(vm, parseVmStat);
  return {
    cpuPct: value(top, parseIostatCpu),
    memUsedB: vmStat ? vmStat.activeB + vmStat.wiredB + vmStat.compressedB : null,
    memTotalB: value(mem, parseMemSize),
    swap: value(swap, parseSwap),
    pressure: value(pressure, parsePressure),
    disk: value(df, parseDf),
    tempC: value(temp, parseSmctemp),
    therm: value(therm, parseTherm),
  };
}

const join = (dir, name) => `${dir.replace(/\/+$/, "")}/${name}`;

async function listChildren(desktop, dir) {
  try {
    return (await desktop.fs.readdir(dir)).filter((e) => !isProtected(e.name));
  } catch {
    return [];
  }
}

async function duAll(desktop, paths) {
  if (!paths.length) return [];
  const size = Math.ceil(paths.length / DU_CONCURRENCY);
  const chunks = [];
  for (let i = 0; i < paths.length; i += size) chunks.push(paths.slice(i, i + size));
  const outs = await Promise.allSettled(
    chunks.map((c) => run(desktop, `du -sk ${c.map(shQuote).join(" ")}`, { allowFail: true })),
  );
  // Só aceita linhas cujo caminho é exatamente um dos pedidos: um nome com
  // quebra de linha não consegue injetar outro caminho na lista.
  const asked = new Set(paths);
  return outs.flatMap((o) => (o.status === "fulfilled" ? parseDu(o.value) : []))
    .filter((e) => asked.has(e.path));
}

async function expander(desktop) {
  const home = (await desktop.os.homedir()).replace(/\/+$/, "");
  const tmp = (await desktop.os.tmpdir()).replace(/\/+$/, "");
  return (p) => (p === "$TMPDIR" ? tmp : p.replace(/^~(?=\/|$)/, home));
}

const parentDir = (p) => p.replace(/\/+$/, "").replace(/\/[^/]*$/, "");

export async function scan(desktop, now = Date.now()) {
  const expand = await expander(desktop);

  const du = await Promise.all(CACHE_ROOTS.map(async ({ path, kind }) => {
    const dir = expand(path);
    const children = (await listChildren(desktop, dir)).map((e) => join(dir, e.name));
    return { root: path, kind, entries: await duAll(desktop, children) };
  }));

  const tmpAges = {};
  for (const e of du.find((d) => d.kind === "temp")?.entries ?? []) {
    try { tmpAges[e.path] = (await desktop.fs.stat(e.path)).mtimeMs; } catch { /* sumiu */ }
  }

  const dlDir = expand(DOWNLOADS.path);
  const downloads = [];
  for (const e of await listChildren(desktop, dlDir)) {
    if (!e.isFile) continue;
    const path = join(dlDir, e.name);
    try {
      const st = await desktop.fs.stat(path);
      if (st.size >= DOWNLOADS.minB) downloads.push({ path, bytes: st.size });
    } catch { /* sumiu */ }
  }

  const [ls, ps] = await Promise.allSettled([
    run(desktop, "lsappinfo list"),
    run(desktop, "ps -axo pid=,rss=,etime=,comm="),
  ]);
  const running = value(ls, parseLsappinfo) ?? [];
  const apps = value(ps, parsePsApps) ?? [];

  return { groups: buildGroups({ du, tmpAges, downloads, running, now }), apps };
}

export async function clean(desktop, items) {
  const expand = await expander(desktop);
  const cacheDirs = new Set(CACHE_ROOTS.map((r) => expand(r.path)));
  const downloadsDir = expand(DOWNLOADS.path);
  const result = { ok: 0, freedB: 0, failed: [] };
  for (const item of items) {
    // Defesa extra: só apaga filhos diretos das raízes conhecidas.
    const parent = parentDir(item.path);
    const allowed = item.kind === "download" ? parent === downloadsDir : cacheDirs.has(parent);
    if (!allowed || item.path.includes("\n")) {
      result.failed.push({ path: item.path, error: "EPERM: fora das pastas permitidas" });
      continue;
    }
    try {
      if (item.kind === "download") await desktop.shell.trashItem(item.path);
      else await desktop.fs.rm(item.path, { recursive: true, force: true });
      result.ok++;
      result.freedB += item.bytes;
    } catch (error) {
      if (String(error?.message).startsWith("ENOENT")) result.ok++;
      else result.failed.push({ path: item.path, error: String(error?.message ?? error) });
    }
  }
  return result;
}

export async function quitApp(desktop, appName) {
  await run(desktop, `osascript -e ${shQuote(`tell application ${asQuote(appName)} to quit`)}`);
}

export function createBusy() {
  let active = false;
  return {
    get active() { return active; },
    async run(fn) {
      if (active) return undefined;
      active = true;
      try { return await fn(); } finally { active = false; }
    },
  };
}

// Laço de amostragem com no máximo um ciclo rodando e um agendamento
// pendente. now() durante um ciclo pede uma volta extra ao terminar.
export function createLoop({ run, delay, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer = null;
  let running = false;
  let again = false;
  async function cycle() {
    timer = null;
    running = true;
    try { await run(); } catch { /* run trata os próprios erros */ }
    running = false;
    if (again) { again = false; return cycle(); }
    timer = setTimer(cycle, delay());
  }
  return {
    now() {
      if (running) { again = true; return; }
      if (timer !== null) { clearTimer(timer); timer = null; }
      cycle();
    },
  };
}
