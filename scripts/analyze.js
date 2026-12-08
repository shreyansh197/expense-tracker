// Bundle report: the analyzer is a webpack plugin, so this one build opts
// out of Turbopack. Everything else — dev and the real build — is Turbopack.
//
// A plain `ANALYZE=true next build` does not work in cmd or PowerShell, and
// cross-env is not a dependency here, so the variable is set in process.
const { spawnSync } = require("node:child_process");

const run = spawnSync("next", ["build", "--webpack"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, ANALYZE: "true" },
});

process.exit(run.status ?? 1);
