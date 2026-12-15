import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shQuote, asQuote, sample, scan, clean, quitApp, createBusy } from "../js/system.js";

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

// Desktop falso: exec responde por prefixo de comando; registra chamadas.
function fake({ smctempMissing = false, swapRejects = null, rmRejects = {}, trashRejects = {}, dirs = {}, stats = {} } = {}) {
  const calls = { exec: [], rm: [], trash: [] };
  const outputs = [
    ["top ", fixture("top.txt")],
    ["iostat ", "      cpu    load average\n us sy id   1m   5m   15m\n  9  6 85  7.92 27.40 21.19\n 30 23 46  7.92 27.40 21.19\n"],
    ["vm_stat", fixture("vm_stat.txt")],
    ["sysctl -n hw.memsize", fixture("memsize.txt")],
    ["sysctl -n kern.memorystatus_vm_pressure_level", "2\n"],
    ["df -k", fixture("df.txt")],
    ["pmset -g therm", fixture("therm.txt")],
    ["lsappinfo list", ' 1) "Google Chrome" ASN:0x0-0x1: \n    bundleID="com.google.Chrome"\n    pid = 100 token=[x]\n'],
    ["ps -axo", " 100 204800 01:00 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome\n"],
  ];
  const desktop = {
    os: { homedir: async () => "/U", tmpdir: async () => "/T/" },
    childProcess: {
      exec: async (cmd) => {
        calls.exec.push(cmd);
        if (cmd.startsWith("sysctl vm.swapusage")) {
          if (swapRejects) throw new Error(swapRejects);
          return { stdout: fixture("swap.txt"), stderr: "", code: 0 };
        }
        if (cmd.includes("smctemp")) {
          return smctempMissing
            ? { stdout: "", stderr: "smctemp: command not found", code: 127 }
            : { stdout: "52.3\n", stderr: "", code: 0 };
        }
        if (cmd.startsWith("du -sk")) {
          const paths = [...cmd.matchAll(/'((?:[^']|'\\'')*)'/g)].map((m) => m[1].replaceAll("'\\''", "'"));
          return { stdout: paths.map((p) => `4\t${p}`).join("\n") + "\n", stderr: "", code: 0 };
        }
        if (cmd.startsWith("osascript")) return { stdout: "", stderr: "", code: 0 };
        const hit = outputs.find(([prefix]) => cmd.startsWith(prefix));
        if (!hit) throw new Error(`ENOENT: comando inesperado ${cmd}`);
        return { stdout: hit[1], stderr: "", code: 0 };
      },
    },
    fs: {
      readdir: async (p) => {
        if (!(p in dirs)) throw new Error(`ENOENT: ${p}`);
        return dirs[p].map((name) => ({ name, isFile: name.includes("."), isDirectory: !name.includes("."), isSymbolicLink: false }));
      },
      stat: async (p) => stats[p] ?? { size: 0, mtimeMs: 0, isFile: true, isDirectory: false },
      rm: async (p, opts) => {
        calls.rm.push([p, opts]);
        if (rmRejects[p]) throw new Error(rmRejects[p]);
      },
    },
    shell: {
      trashItem: async (p) => {
        calls.trash.push(p);
        if (trashRejects[p]) throw new Error(trashRejects[p]);
      },
    },
  };
  return { desktop, calls };
}

test("shQuote e asQuote escapam aspas", () => {
  assert.equal(shQuote("Foo 'bar'"), "'Foo '\\''bar'\\'''");
  assert.equal(asQuote('Foo "bar"'), '"Foo \\"bar\\""');
  assert.equal(asQuote("a\\b"), '"a\\\\b"');
});

test("sample: comando que falha vira null e o resto segue", async () => {
  const { desktop } = fake({ smctempMissing: true, swapRejects: "EPERM: no" });
  const s = await sample(desktop);
  assert.equal(s.tempC, null);
  assert.equal(s.swap, null);
  assert.equal(s.therm, "normal");
  assert.ok(s.cpuPct !== null);
  assert.equal(s.pressure, 2);
  assert.equal(s.memTotalB, 8 * 2 ** 30);
  assert.ok(s.memUsedB > 0 && s.memUsedB <= s.memTotalB);
  assert.ok(s.disk.freeB > 0);
});

test("sample: lê temperatura quando smctemp existe", async () => {
  const { desktop } = fake();
  const s = await sample(desktop);
  assert.equal(s.tempC, 52.3);
  assert.ok(s.swap.usedB > 0);
});

test("clean: ENOENT conta como limpo; downloads vão para a Lixeira", async () => {
  const { desktop, calls } = fake({ rmRejects: { "/U/Library/Caches/gone": "ENOENT: x" } });
  const r = await clean(desktop, [
    { path: "/U/Library/Caches/gone", bytes: 5, kind: "cache" },
    { path: "/U/Library/Caches/pip", bytes: 7, kind: "cache" },
    { path: "/U/Downloads/a.zip", bytes: 9, kind: "download" },
  ]);
  assert.deepEqual([r.ok, r.freedB, r.failed.length], [3, 16, 0]);
  assert.deepEqual(calls.trash, ["/U/Downloads/a.zip"]);
  assert.deepEqual(calls.rm, [
    ["/U/Library/Caches/gone", { recursive: true, force: true }],
    ["/U/Library/Caches/pip", { recursive: true, force: true }],
  ]);
});

test("clean: outro erro vai para failed e não para a limpeza", async () => {
  const { desktop } = fake({ rmRejects: { "/U/Library/Caches/a": "EACCES: no" } });
  const r = await clean(desktop, [
    { path: "/U/Library/Caches/a", bytes: 5, kind: "cache" },
    { path: "/U/Library/Caches/b", bytes: 7, kind: "cache" },
  ]);
  assert.deepEqual([r.ok, r.freedB], [1, 7]);
  assert.deepEqual(r.failed.map((f) => f.path), ["/U/Library/Caches/a"]);
});

test("quitApp: nome com aspas e espaço chega escapado ao osascript", async () => {
  const { desktop, calls } = fake();
  await quitApp(desktop, 'Google "Chrome"');
  assert.equal(calls.exec.at(-1), `osascript -e 'tell application "Google \\"Chrome\\"" to quit'`);
});

test("createBusy: segunda chamada enquanto roda é ignorada", async () => {
  const busy = createBusy();
  let calls = 0;
  const p1 = busy.run(async () => { calls++; await new Promise((r) => setTimeout(r, 10)); return 1; });
  assert.equal(busy.active, true);
  assert.equal(await busy.run(async () => { calls++; }), undefined);
  assert.equal(await p1, 1);
  assert.equal(calls, 1);
  assert.equal(busy.active, false);
});

test("scan: expande raízes, aspas no du, protege Claude e lê apps", async () => {
  const { desktop, calls } = fake({
    dirs: {
      "/U/Library/Caches": ["pip", 'Foo "bar"', "it's", "com.anthropic.claudefordesktop", "com.google.Chrome"],
      "/T": ["old"],
      "/U/Downloads": ["big.zip", "small.zip"],
    },
    stats: {
      "/T/old": { size: 1, mtimeMs: 0, isFile: false, isDirectory: true },
      "/U/Downloads/big.zip": { size: 600 * 2 ** 20, mtimeMs: 0, isFile: true, isDirectory: false },
      "/U/Downloads/small.zip": { size: 10, mtimeMs: 0, isFile: true, isDirectory: false },
    },
  });
  const r = await scan(desktop, Date.now());
  const cache = r.groups.find((g) => g.id === "~/Library/Caches");
  assert.deepEqual(cache.items.map((i) => i.label).sort(), ['Foo "bar"', "com.google.Chrome", "it's", "pip"]);
  assert.equal(cache.items.find((i) => i.label === "com.google.Chrome").note, "app aberto");
  assert.ok(calls.exec.some((c) => c.startsWith("du -sk") && c.includes("'/U/Library/Caches/it'\\''s'")));
  assert.deepEqual(r.groups.find((g) => g.kind === "temp").items.map((i) => i.path), ["/T/old"]);
  assert.deepEqual(r.groups.find((g) => g.kind === "download").items.map((i) => i.label), ["big.zip"]);
  assert.equal(r.apps[0].app, "Google Chrome");
});

test("scan: nome com quebra de linha não injeta caminho fora das raízes", async () => {
  const evil = "x\n12\t/U/Documents";
  const { desktop } = fake({ dirs: { "/U/Library/Caches": ["pip", evil] } });
  // du falso ecoa cada caminho; o nome malicioso gera a linha extra "12\t/U/Documents"
  const r = await scan(desktop, Date.now());
  const paths = r.groups.flatMap((g) => g.items.map((i) => i.path));
  assert.ok(!paths.includes("/U/Documents"), paths.join(","));
  assert.ok(paths.includes("/U/Library/Caches/pip"));
});

test("clean: recusa item fora das raízes permitidas", async () => {
  const { desktop, calls } = fake();
  const r = await clean(desktop, [
    { path: "/U/Documents", bytes: 5, kind: "cache" },
    { path: "/U/Library/Caches/pip", bytes: 7, kind: "cache" },
    { path: "/U/Library/Caches/a/b", bytes: 1, kind: "cache" },
    { path: "/U/Library/Caches", bytes: 1, kind: "cache" },
    { path: "/U/Documents/x.zip", bytes: 9, kind: "download" },
  ]);
  assert.deepEqual(calls.rm.map((c) => c[0]), ["/U/Library/Caches/pip"]);
  assert.deepEqual(calls.trash, []);
  assert.equal(r.failed.length, 4);
});

test("createLoop: pedido durante um ciclo não abre segundo laço", async () => {
  const { createLoop } = await import("../js/system.js");
  let running = 0, maxRunning = 0, runs = 0;
  const timers = [];
  const loop = createLoop({
    run: async () => { running++; maxRunning = Math.max(maxRunning, running); runs++; await new Promise((r) => setImmediate(r)); running--; },
    delay: () => 5000,
    setTimer: (fn, ms) => { timers.push(fn); return timers.length; },
    clearTimer: () => {},
  });
  loop.now();
  loop.now();
  loop.now();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(maxRunning, 1);
  assert.equal(runs, 2); // o ciclo atual + um extra pedido durante ele
  assert.equal(timers.length, 1); // um só agendamento pendente
});

test("sample: CPU vem do iostat, sem rodar top", async () => {
  const { desktop, calls } = fake();
  const s = await sample(desktop);
  assert.ok(!calls.exec.some((c) => c.startsWith("top ")), "não deve chamar top");
  assert.equal(s.cpuPct, 54);
});
