import { spawn } from "child_process";
import net from "net";

const isWindows = process.platform === "win32";
const npmCmd = isWindows ? "npm.cmd" : "npm";

function isPortListening(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(800);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function waitForBackendHealth(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch("http://127.0.0.1:5000/api/health", {
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok || res.status === 503) {
        return true;
      }
    } catch {
      // Backend still booting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

const children = [];
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      try {
        child.kill("SIGTERM");
      } catch {
        // Ignore
      }
    }
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

async function main() {
  const backendAlreadyUp = await isPortListening(5000);

  if (!backendAlreadyUp) {
    console.log("[dev] Starting backend API server on port 5000...");
    const serverProc = spawn(npmCmd, ["--prefix", "server", "run", "dev"], {
      stdio: "inherit",
      shell: isWindows,
    });
    children.push(serverProc);

    serverProc.on("exit", (code) => {
      if (!shuttingDown && code !== 0) {
        console.error(`[dev] Backend exited unexpectedly with code ${code}`);
        shutdown(code ?? 1);
      }
    });

    const ready = await waitForBackendHealth();
    if (ready) {
      console.log("[dev] Backend is ready on http://127.0.0.1:5000");
    } else {
      console.warn("[dev] Backend took longer than 30s to respond; starting Vite anyway.");
    }
  } else {
    console.log("[dev] Backend already running on port 5000.");
  }

  const clientAlreadyUp = await isPortListening(5173);
  if (clientAlreadyUp) {
    console.log("[dev] Frontend Vite server is already running on port 5173.");
    if (children.length === 0) process.exit(0);
    return;
  }

  console.log("[dev] Starting frontend Vite server on port 5173...");
  const clientProc = spawn(npmCmd, ["--prefix", "client", "run", "dev"], {
    stdio: "inherit",
    shell: isWindows,
  });
  children.push(clientProc);

  clientProc.on("exit", (code) => {
    shutdown(code ?? 0);
  });
}

main().catch((err) => {
  console.error("[dev] Launcher failed:", err);
  shutdown(1);
});
