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

const BANNED_MATH = `/^(${FORBIDDEN_MATH.join("|")})$/`;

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
    // The same globals reached another way: through globalThis, or Math read by Reflect.
    {
      selector: `MemberExpression[object.type='MemberExpression'][object.object.name='globalThis'][object.property.name='Math'][property.name=${BANNED_MATH}]`,
      message: "globalThis.Math is still Math: use the helpers in math/dmath.ts.",
    },
    {
      selector:
        "MemberExpression[object.name='globalThis'][property.name=/^(Date|performance|crypto)$/]",
      message: "Clocks and platform randomness make generation non-deterministic.",
    },
    {
      selector: "CallExpression[callee.object.name='Reflect'][arguments.0.name='Math']",
      message: "Reading Math through Reflect skips the determinism rules; use dmath.",
    },
    {
      selector:
        "MemberExpression[computed=true][object.name='globalThis'][property.value=/^(Math|Date|performance|crypto)$/]",
      message: "Clocks, platform randomness and Math are not to be read through globalThis.",
    },
    {
      selector: "VariableDeclarator[id.type='ObjectPattern'][init.name='globalThis']",
      message: "Destructuring globalThis reaches clocks and Math around the determinism rules.",
    },
    {
      selector: "CallExpression[callee.object.name='Reflect'][arguments.0.name='globalThis']",
      message: "Reading globals through Reflect skips the determinism rules.",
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
