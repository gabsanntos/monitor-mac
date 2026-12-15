import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseCpu, parseVmStat, parseMemSize, parseSwap, parsePressure,
  parseDf, parseSmctemp, parseTherm,
} from "../js/parse.js";

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test("parseCpu usa a última amostra e devolve % ocupado", () => {
  assert.equal(parseCpu("CPU usage: 10.0% user, 5.0% sys, 85.0% idle\nCPU usage: 21.33% user, 22.63% sys, 56.2% idle"), 43.8);
  const real = parseCpu(fixture("top.txt"));
  assert.ok(real >= 0 && real <= 100);
});

test("parseSwap lê total e usado em bytes", () => {
  assert.deepEqual(
    parseSwap("vm.swapusage: total = 6144.00M  used = 5252.94M  free = 891.06M  (encrypted)"),
    { totalB: 6144 * 2 ** 20, usedB: Math.round(5252.94 * 2 ** 20) },
  );
});

test("parsePressure lê o nível", () => {
  assert.equal(parsePressure("2\n"), 2);
  assert.equal(parsePressure("4"), 4);
  assert.equal(parsePressure("1"), 1);
});

test("parseSmctemp lê °C ou null", () => {
  assert.equal(parseSmctemp(fixture("smctemp.txt")), 52.3);
  assert.equal(parseSmctemp(fixture("smctemp_empty.txt")), null);
  assert.equal(parseSmctemp("error"), null);
});

test("parseTherm sem aviso é normal", () => {
  assert.equal(parseTherm("Note: No thermal warning level has been recorded"), "normal");
  assert.equal(parseTherm(fixture("therm.txt")), "normal");
});

test("parseVmStat lê page size do cabeçalho", () => {
  const vm = parseVmStat(fixture("vm_stat.txt"));
  assert.equal(vm.pageSize, 16384);
  assert.ok(vm.wiredB > 0);
  assert.ok(vm.activeB > 0);
  assert.ok(vm.compressedB > 0);
  assert.equal(vm.freeB % 16384, 0);
});

test("parseDf lê total e livre", () => {
  const df = parseDf(fixture("df.txt"));
  assert.ok(df.freeB > 0 && df.freeB < df.totalB);
  assert.equal(parseDf("Filesystem 1024-blocks Used Available\n/dev/x 100 60 40 60% 1 1 1% /").freeB, 40 * 1024);
});

test("parseMemSize lê bytes", () => {
  assert.equal(parseMemSize(fixture("memsize.txt")), 8 * 2 ** 30);
});

test("parseIostatCpu usa a última linha e devolve % ocupado", async () => {
  const { parseIostatCpu } = await import("../js/parse.js");
  assert.equal(parseIostatCpu("      cpu    load average\n us sy id   1m   5m   15m\n  9  6 85  7.92 27.40 21.19\n 30 23 46  7.92 27.40 21.19\n"), 54);
  const real = parseIostatCpu(fixture("iostat.txt"));
  assert.ok(real >= 0 && real <= 100);
  assert.throws(() => parseIostatCpu("lixo"));
});
