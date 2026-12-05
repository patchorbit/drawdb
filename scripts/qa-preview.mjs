import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build, preview } from "vite";

if (process.argv[2] === "--build") {
  await build({
    mode: "qa",
    logLevel: "error",
    build: { reportCompressedSize: false },
  });
} else {
  const { values } = parseArgs({
    options: {
      host: { type: "string", default: "127.0.0.1" },
      port: { type: "string", default: "4173" },
      strictPort: { type: "boolean", default: false },
    },
  });
  const buildReady = Promise.withResolvers();
  await mkdir("dist", { recursive: true });
  const server = await preview({
    mode: "qa",
    preview: {
      host: values.host,
      port: Number(values.port),
      strictPort: values.strictPort,
    },
    plugins: [{
      name: "drawdb-qa-preview-readiness",
      configurePreviewServer(previewServer) {
        previewServer.middlewares.use((request, response, next) => {
          if (request.url === "/qa-ready.html") {
            response.setHeader("Content-Type", "text/html; charset=utf-8");
            response.end("<!doctype html><html lang=\"en\"><title>DrawDB QA preview</title><h1>DrawDB QA preview</h1></html>");
            return;
          }
          // Keep Vite's normal static serving behind the completed build.
          void buildReady.promise.then((built) => {
            if (built) {
              next();
            } else {
              response.statusCode = 503;
              response.end("The DrawDB preview build failed.");
            }
          });
        });
      },
    }],
  });
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--build"], {
    stdio: "inherit",
  });
  child.once("error", () => buildReady.resolve(false));
  child.once("exit", (code) => buildReady.resolve(code === 0));
  server.httpServer.once("close", () => child.kill());
}
