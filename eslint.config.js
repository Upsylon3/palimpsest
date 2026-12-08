import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

// Determinism rules for packages/core/src: the same settings must give the
// same world on every machine, so anything platform-dependent is forbidden.
// Allowed: + - * / %, and Math.sqrt abs floor ceil round trunc min max sign
// fround imul clz32. Use the deterministic helpers in math/dmath.ts instead.
const FORBIDDEN_MATH = [
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "atan2",
  "sinh",
  "cosh",
  "tanh",
  "exp",
  "expm1",
  "log",
  "log1p",
  "log2",
  "log10",
  "pow",
  "hypot",
  "cbrt",
  "random",
];

const coreDeterminism = {
  "no-restricted-properties": [
    "error",
    ...FORBIDDEN_MATH.map((property) => ({
      object: "Math",
      property,
      message: `Math.${property} is not bit-identical across engines; use the helpers in math/dmath.ts or the seeded PRNG.`,
    })),
  ],
  "no-restricted-globals": [
    "error",
    { name: "Date", message: "Clocks make generation non-deterministic." },
    { name: "performance", message: "Clocks make generation non-deterministic." },
    { name: "crypto", message: "Use the seeded PRNG streams, not platform randomness." },
  ],
  "no-restricted-syntax": [
    "error",
    {
      selector: "BinaryExpression[operator='**']",
      message: "The ** operator is not bit-identical across engines; use dmath.",
    },
    {
      selector: "AssignmentExpression[operator='**=']",
      message: "The **= operator is not bit-identical across engines; use dmath.",
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/dist-e2e/**",
      "playwright-report/**",
      "test-results/**",
      "**/dist-types/**",
      "**/node_modules/**",
      "coverage/**",
      "docs/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ["packages/explorer/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ["packages/core/src/**/*.ts"],
    rules: coreDeterminism,
  },
);
