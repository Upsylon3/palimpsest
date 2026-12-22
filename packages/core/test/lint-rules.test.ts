import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

async function errors(code: string, filePath: string): Promise<number> {
  const [result] = await eslint.lintText(`${code}\n`, { filePath });
  return result!.errorCount;
}

describe("core determinism lint rules", () => {
  it("rejects every clock, random source and inexact Math call in packages/core", async () => {
    for (const code of [
      ...[
        "Math.sin(1)",
        "Math.random()",
        "Math.pow(2, 3)",
        "Math.hypot(3, 4)",
        "2 ** 0.5",
        "Date.now()",
        "performance.now()",
        "crypto.randomUUID()",
        "globalThis.Date.now()",
        "globalThis.Math.sin(1)",
        "globalThis.performance.now()",
        "globalThis.crypto.randomUUID()",
        'Reflect.get(Math, "sin")',
        'globalThis["Date"].now()',
        'Reflect.get(globalThis, "performance")',
      ].map((expr) => `export const x = ${expr};`),
      "let x = 2;\nx **= 2;\nexport { x };",
      "const { Date: D } = globalThis;\nexport const x = D.now();",
      "const { sin } = Math;\nexport const x = sin(1);",
    ]) {
      expect(await errors(code, "packages/core/src/x.ts"), code).toBeGreaterThan(0);
    }
  });

  it("allows Math.sqrt in core, and anything in the explorer and in tests", async () => {
    for (const [expr, file] of [
      ["Math.sqrt(2)", "packages/core/src/x.ts"],
      ["Math.sin(2)", "packages/explorer/src/x.ts"],
      ["Math.sin(2)", "packages/core/test/x.ts"],
    ] as const) {
      expect(await errors(`export const x = ${expr};`, file), file).toBe(0);
    }
  });
});
