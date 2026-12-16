import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

describe("core determinism lint rules", () => {
  it("rejects every banned call and operator in packages/core", async () => {
    for (const expr of [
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
    ]) {
      const [result] = await eslint.lintText(`export const x = ${expr};\n`, {
        filePath: "packages/core/src/x.ts",
      });
      expect(result?.messages.some((m) => m.severity === 2)).toBe(true);
    }
  });

  it("rejects the **= operator in packages/core", async () => {
    const [result] = await eslint.lintText("let x = 2;\nx **= 2;\nexport { x };\n", {
      filePath: "packages/core/src/x.ts",
    });
    expect(result?.messages.some((m) => m.severity === 2)).toBe(true);
  });

  it("rejects destructuring from globalThis in packages/core", async () => {
    const [result] = await eslint.lintText(
      "const { Date: D } = globalThis;\nexport const x = D.now();\n",
      {
        filePath: "packages/core/src/x.ts",
      },
    );
    expect(result?.messages.some((m) => m.severity === 2)).toBe(true);
  });

  it("rejects destructuring from Math in packages/core", async () => {
    const [result] = await eslint.lintText("const { sin } = Math;\nexport const x = sin(1);\n", {
      filePath: "packages/core/src/x.ts",
    });
    expect(result?.messages.some((m) => m.severity === 2)).toBe(true);
  });

  it("allows Math.sqrt in core and Math.sin in the explorer", async () => {
    const core = await eslint.lintText("export const x = Math.sqrt(2);\n", {
      filePath: "packages/core/src/x.ts",
    });
    expect(core[0]?.errorCount).toBe(0);
    const explorer = await eslint.lintText("export const x = Math.sin(2);\n", {
      filePath: "packages/explorer/src/x.ts",
    });
    expect(explorer[0]?.errorCount).toBe(0);
  });

  it("does not apply the restrictions to core tests", async () => {
    const [result] = await eslint.lintText("export const x = Math.sin(2);\n", {
      filePath: "packages/core/test/x.ts",
    });
    expect(result?.errorCount).toBe(0);
  });
});
