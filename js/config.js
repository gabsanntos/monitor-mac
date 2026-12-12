// Constantes do Monitor Mac. Ajuste aqui; não há tela de ajustes.

const GB = 2 ** 30;
const MB = 2 ** 20;

export const THRESHOLDS = {
  diskFreeMinB: 5 * GB,
  swapUsedMaxB: 6 * GB,
  // kern.memorystatus_vm_pressure_level: 1 normal, 2 aviso, 4 crítico
  pressureWarn: 2,
  pressureCritical: 4,
};

export const INTERVALS = {
  visibleMs: 5000,
  hiddenMs: 30000,
  alertCooldownMs: 30 * 60 * 1000,
};

// Só os filhos destas pastas são apagados, nunca a pasta em si.
export const CACHE_ROOTS = [
  { path: "~/Library/Caches", kind: "cache" },
  { path: "~/.cache", kind: "cache" },
  { path: "~/.npm/_npx", kind: "cache" },
  { path: "~/.npm/_cacache", kind: "cache" },
  { path: "~/.npm/_logs", kind: "cache" },
  { path: "~/Library/pnpm/store", kind: "cache" },
  { path: "~/Library/pnpm/package-manager-store", kind: "cache" },
  { path: "$TMPDIR", kind: "temp" },
];

export const DOWNLOADS = { path: "~/Downloads", minB: 500 * MB };

// O monitor roda dentro do Claude: os caches dele nunca entram na lista.
export const PROTECTED = [/^com\.anthropic\./, /^claude-cli-nodejs$/];

export const TMP_MIN_AGE_MS = 24 * 3600 * 1000;

export const DU_CONCURRENCY = 4;
