// Starts the mock issuer, the analytics service, the API and the web dev server together.
// Each child prints with a prefix; Ctrl+C stops all of them.
import { spawn } from "node:child_process";

const envFlags = [
  "--env-file-if-exists=.env.example",
  "--env-file-if-exists=.env"
];

const processes = [
  {
    name: "oidc",
    command: process.execPath,
    args: [...envFlags, "--import", "tsx", "apps/mock-oidc/src/server.ts"]
  },
  {
    name: "analytics",
    command: process.execPath,
    args: [...envFlags, "--import", "tsx", "apps/analytics/src/server.ts"]
  },
  {
    name: "api",
    command: process.execPath,
    args: [...envFlags, "--import", "tsx", "apps/api/src/server.ts"]
  },
  {
    name: "web",
    command: "npm",
    args: ["run", "dev", "--workspace", "@orderflow/web"]
  }
];

const children = processes.map(({ name, command, args }) => {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
  const prefix = (stream, out) =>
    stream.on("data", (chunk) => {
      for (const line of String(chunk).split("\n")) {
        if (line.trim()) out.write(`[${name}] ${line}\n`);
      }
    });
  prefix(child.stdout, process.stdout);
  prefix(child.stderr, process.stderr);
  child.on("exit", (code) => {
    process.stderr.write(`[${name}] exited with code ${code}\n`);
    stop();
  });
  return child;
});

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
