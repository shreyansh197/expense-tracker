/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  testEnvironment: "node",
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
  testMatch: ["<rootDir>/src/__tests__/**/*.test.ts"],
  // jose v6 ships ESM only; transpile it (and only it) to CommonJS so the real
  // token / guard / password code can run under jest.
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { diagnostics: false, tsconfig: { allowJs: true, module: "commonjs", esModuleInterop: true, jsx: "react-jsx" } }],
    "node_modules/jose/.+\\.js$": ["ts-jest", { diagnostics: false, tsconfig: { allowJs: true, module: "commonjs" } }],
  },
  transformIgnorePatterns: ["/node_modules/(?!jose/)"],
};
