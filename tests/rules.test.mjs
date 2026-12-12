import { test } from "node:test";
import assert from "node:assert/strict";
import { activeAlerts, alertsToSend, alertMessage, menuTitle } from "../js/rules.js";

const GB = 2 ** 30;
const base = {
  cpuPct: 20, memUsedB: 6 * GB, memTotalB: 8 * GB,
  swap: { totalB: 6 * GB, usedB: GB }, pressure: 1,
  disk: { totalB: 228 * GB, freeB: 20 * GB }, tempC: 52.3, therm: "normal",
};

test("activeAlerts: nada ativo em estado normal", () => {
  assert.deepEqual(activeAlerts(base), []);
});

test("activeAlerts: pressão de aviso e crítica", () => {
  assert.deepEqual(activeAlerts({ ...base, pressure: 2 }), ["pressao"]);
  assert.deepEqual(activeAlerts({ ...base, pressure: 4 }), ["pressao-critica"]);
});

test("activeAlerts: disco e swap", () => {
  assert.deepEqual(activeAlerts({ ...base, disk: { totalB: 228 * GB, freeB: 4 * GB } }), ["disco"]);
  assert.deepEqual(activeAlerts({ ...base, swap: { totalB: 10 * GB, usedB: 7 * GB } }), ["swap"]);
});

test("activeAlerts: campos ausentes não disparam", () => {
  assert.deepEqual(activeAlerts({ ...base, pressure: null, disk: null, swap: null }), []);
});

test("alertsToSend: condição já ativa ao abrir avisa uma vez e respeita 30 min", () => {
  let r = alertsToSend(["pressao"], {}, 0);
  assert.deepEqual(r.send, ["pressao"]);
  r = alertsToSend(["pressao"], r.lastSent, 5000);
  assert.deepEqual(r.send, []);
  r = alertsToSend(["pressao"], r.lastSent, 30 * 60 * 1000);
  assert.deepEqual(r.send, ["pressao"]);
  r = alertsToSend([], r.lastSent, 31 * 60 * 1000);
  assert.deepEqual(Object.keys(r.lastSent), ["pressao"]);
  r = alertsToSend([], r.lastSent, 61 * 60 * 1000);
  assert.deepEqual(r.lastSent, {});
});

test("menuTitle: formatos", () => {
  assert.equal(menuTitle(base, []), "RAM 75% · 52°");
  assert.equal(menuTitle({ ...base, tempC: null }, []), "RAM 75%");
  assert.equal(menuTitle(base, ["disco"]), "⚠ RAM 75% · 52°");
  assert.equal(menuTitle({ ...base, memUsedB: null }, []), "RAM —");
  assert.ok(menuTitle(base, ["disco"]).length <= 30);
});

test("alertMessage: português e até 300 caracteres", () => {
  for (const c of ["pressao", "pressao-critica", "disco", "swap"]) {
    const msg = alertMessage(c, { ...base, disk: { totalB: 1, freeB: 4 * GB } });
    assert.ok(msg.length > 0 && msg.length <= 300, c);
  }
  assert.match(alertMessage("disco", { ...base, disk: { totalB: 1, freeB: 4 * GB } }), /4,0 GB/);
});

test("alertsToSend: alerta que oscila não repete dentro de 30 min", () => {
  let r = alertsToSend(["pressao"], {}, 0);
  r = alertsToSend([], r.lastSent, 60_000);
  r = alertsToSend(["pressao"], r.lastSent, 120_000);
  assert.deepEqual(r.send, []);
  r = alertsToSend([], r.lastSent, 31 * 60 * 1000);
  r = alertsToSend(["pressao"], r.lastSent, 32 * 60 * 1000);
  assert.deepEqual(r.send, ["pressao"]);
});
