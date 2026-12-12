import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDu, parseEtime, parsePsApps, parseLsappinfo } from "../js/parse.js";
import { isProtected, matchesRunningApp, buildGroups } from "../js/rules.js";

test("isProtected: caches do Claude nunca entram", () => {
  assert.ok(isProtected("com.anthropic.claudefordesktop.ShipIt"));
  assert.ok(isProtected("claude-cli-nodejs"));
  assert.ok(!isProtected("Google"));
});

test("parseEtime: formatos do ps", () => {
  assert.equal(parseEtime("3-04:05:06"), 3 * 86400 + 4 * 3600 + 5 * 60 + 6);
  assert.equal(parseEtime("04:05:06"), 4 * 3600 + 5 * 60 + 6);
  assert.equal(parseEtime("05:06"), 306);
});

test("parseDu: caminho com espaço e aspas", () => {
  assert.deepEqual(parseDu('1024\t/Users/x/Library/Caches/Foo "bar"\n'), [
    { path: '/Users/x/Library/Caches/Foo "bar"', bytes: 1024 * 1024 },
  ]);
});

test("parsePsApps: agrupa helpers no app e ignora /System", () => {
  const ps = parsePsApps(
    " 100 204800 01:00 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome\n" +
    " 101 102400 02:00 /Applications/Google Chrome.app/Contents/Frameworks/x/Google Chrome Helper\n" +
    " 5 999 01:00 /System/Library/foo\n" +
    " 7 50 01:00 /usr/sbin/bar\n",
  );
  assert.deepEqual(ps, [{
    app: "Google Chrome", appPath: "/Applications/Google Chrome.app",
    rssB: 300 * 2 ** 20, pids: [100, 101], etimeSec: 120,
  }]);
});

test("parseLsappinfo: nome, bundle e pid; ignora bundle NULL", () => {
  const out =
    ' 1) "Google Chrome" ASN:0x0-0x1: \n    bundleID="com.google.Chrome"\n    pid = 100 token=[x] type="Foreground"\n' +
    ' 2) "universalaccessd" ASN:0x0-0x2: \n    bundleID=[ NULL ] \n    pid = 621 token=[x]\n';
  assert.deepEqual(parseLsappinfo(out), [{ name: "Google Chrome", bundleId: "com.google.Chrome", pid: 100 }]);
});

const running = [{ name: "Google Chrome", bundleId: "com.google.Chrome" }];

test("matchesRunningApp: bundle, prefixo e nome", () => {
  assert.ok(matchesRunningApp("com.google.Chrome", running));
  assert.ok(matchesRunningApp("com.google.chrome.helper", running));
  assert.ok(matchesRunningApp("Google Chrome", running));
  assert.ok(!matchesRunningApp("pip", running));
});

test("buildGroups: proteções, idade do temp e marcação padrão", () => {
  const groups = buildGroups({
    du: [
      { root: "~/Library/Caches", kind: "cache", entries: [
        { path: "/U/Library/Caches/com.google.Chrome", bytes: 500 },
        { path: "/U/Library/Caches/pip", bytes: 300 },
        { path: "/U/Library/Caches/com.anthropic.claudefordesktop", bytes: 900 },
        { path: "/U/Library/Caches/empty", bytes: 0 },
      ] },
      { root: "$TMPDIR", kind: "temp", entries: [
        { path: "/T/old", bytes: 10 }, { path: "/T/new", bytes: 10 },
      ] },
      { root: "~/.cache", kind: "cache", entries: [] },
    ],
    tmpAges: { "/T/old": 0, "/T/new": 25 * 3600 * 1000 - 1000 },
    downloads: [{ path: "/U/Downloads/a.zip", bytes: 600 * 2 ** 20 }],
    running,
    now: 25 * 3600 * 1000,
  });
  const cache = groups.find((g) => g.kind === "cache");
  assert.deepEqual(
    cache.items.map((i) => [i.label, i.checked, i.note]),
    [["com.google.Chrome", false, "app aberto"], ["pip", true, null]],
  );
  assert.equal(cache.bytes, 800);
  assert.deepEqual(groups.find((g) => g.kind === "temp").items.map((i) => [i.path, i.checked]), [["/T/old", true]]);
  const dl = groups.find((g) => g.kind === "download");
  assert.deepEqual([dl.items[0].checked, dl.items[0].kind], [false, "download"]);
  assert.equal(groups.filter((g) => g.title === "~/.cache").length, 0);
});

test("matchesRunningApp: pasta com nome do fabricante casa com o bundle", () => {
  assert.ok(matchesRunningApp("Google", running));
  assert.ok(matchesRunningApp("google", running));
  assert.ok(!matchesRunningApp("com", running));
  assert.ok(!matchesRunningApp("Homebrew", running));
});
