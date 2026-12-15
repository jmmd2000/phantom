import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Packs the server package, installs it in an empty folder and starts it.
 * Exits with code 1 when the package holds the wrong files, or when the installed server doesn't answer.
 * Run `pnpm build` first.
 *
 * Usage: node scripts/checkPackage.js
 */

const SERVER_FOLDER = path.resolve(import.meta.dirname, "../apps/server");
const REQUIRED_FILES = ["package.json", "README.md", "LICENSE", "dist/index.js", "dist/dashboard-ui/index.html"];
const START_TIMEOUT = 10000;

const tempFolder = mkdtempSync(path.join(tmpdir(), "phantom-package-"));
let server = null;

try {
  const tarball = packServer(tempFolder);
  const phantom = installPackage(tarball, tempFolder);

  checkVersion(phantom);
  execFileSync(phantom, ["init"], { cwd: tempFolder, stdio: "pipe" });

  const port = await findFreePort();
  server = spawn(phantom, ["--port", String(port), "--quiet"], { cwd: tempFolder, stdio: "inherit" });

  await checkRoute(`http://127.0.0.1:${port}/health`, "application/json");
  await checkRoute(`http://127.0.0.1:${port}/_dashboard/`, "text/html");

  process.stdout.write("The packed server installs, starts and serves the dashboard.\n");
} catch (error) {
  console.error(`Package check failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  server?.kill("SIGKILL");
  rmSync(tempFolder, { recursive: true, force: true });
}

/**
 * Packs the server into the folder and checks the files in it. Returns the path of the tarball.
 */
function packServer(folder) {
  const output = execFileSync("npm", ["pack", "--json", "--pack-destination", folder], {
    cwd: SERVER_FOLDER,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [packed] = JSON.parse(output);
  const files = packed.files.map(file => file.path);

  const isAllowed = file => REQUIRED_FILES.includes(file) || file.startsWith("dist/");
  const unexpected = files.filter(file => !isAllowed(file));
  if (unexpected.length > 0) {
    throw new Error(`the package holds unexpected files: ${unexpected.join(", ")}`);
  }

  const missing = REQUIRED_FILES.filter(file => !files.includes(file));
  if (missing.length > 0) {
    throw new Error(`the package is missing files: ${missing.join(", ")}`);
  }

  return path.join(folder, packed.filename);
}

/**
 * Installs the tarball into the folder with npm. Returns the path of the installed `phantom` command.
 */
function installPackage(tarball, folder) {
  writeFileSync(path.join(folder, "package.json"), JSON.stringify({ private: true }));
  execFileSync("npm", ["install", "--no-audit", "--no-fund", tarball], { cwd: folder, stdio: "pipe" });
  return path.join(folder, "node_modules", ".bin", "phantom");
}

function checkVersion(phantom) {
  const { version } = JSON.parse(readFileSync(path.join(SERVER_FOLDER, "package.json"), "utf-8"));
  const output = execFileSync(phantom, ["--version"], { encoding: "utf-8" });

  if (!output.includes(`phantom/${version}`)) {
    throw new Error(`phantom --version printed "${output.trim()}", not version ${version}`);
  }
}

/**
 * Asks the system for a port that nothing listens on.
 */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/**
 * Requests the URL until the server answers, then checks for a 200 with the expected content type.
 * Gives up when the server exits or doesn't answer in time.
 */
async function checkRoute(url, contentType) {
  const deadline = Date.now() + START_TIMEOUT;

  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`phantom exited with code ${server.exitCode}`);
    }

    let response;
    try {
      response = await fetch(url);
    } catch {
      // fetch rejects while the server isn't listening yet.
      await new Promise(resolve => setTimeout(resolve, 200));
      continue;
    }

    const type = response.headers.get("content-type") ?? "";
    if (response.status !== 200 || !type.includes(contentType)) {
      throw new Error(`${url} answered ${response.status} with "${type}"`);
    }
    return;
  }

  throw new Error(`${url} didn't answer within ${START_TIMEOUT / 1000} seconds`);
}
