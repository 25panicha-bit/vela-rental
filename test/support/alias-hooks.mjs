// Resolve the project's "@/..." alias and extensionless relative imports to .ts files,
// so unit tests can import server modules directly with Node's built-in TypeScript support.
import { statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const SRC = path.resolve(fileURLToPath(new URL("../../src/", import.meta.url)));

function asTs(base) {
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), base]) {
    try {
      if (statSync(candidate).isFile()) return pathToFileURL(candidate).href;
    } catch {
      // not this one
    }
  }
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const url = asTs(path.join(SRC, specifier.slice(2)));
    if (url) return { url, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const parent = path.dirname(fileURLToPath(context.parentURL));
    if (!path.extname(specifier)) {
      const url = asTs(path.resolve(parent, specifier));
      if (url) return { url, shortCircuit: true };
    }
  }
  // next/cache, next/headers, … are CommonJS files without an exports map → add ".js" for ESM
  if (/^next\/[a-z-]+$/.test(specifier)) {
    try {
      return await next(specifier, context);
    } catch {
      return next(`${specifier}.js`, context);
    }
  }
  return next(specifier, context);
}
