import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

const serverRoot = path.resolve(import.meta.dirname, "apps/server");
const httpRoot = path.resolve(import.meta.dirname, "packages/http");
const websocketRoot = path.resolve(import.meta.dirname, "packages/websocket");
const integrationTests = "tests/**/*.integration.test.ts";

const serverProject = { root: serverRoot };

const serverTest = {
  expect: { requireAssertions: true },
  environment: "node",
};

export default defineConfig({
  test: {
    reporters: ["dot"],
    projects: [
      {
        ...serverProject,
        test: {
          ...serverTest,
          name: "server-unit",
          include: ["tests/**/*.test.ts"],
          exclude: [...configDefaults.exclude, integrationTests],
        },
      },
      {
        ...serverProject,
        test: {
          ...serverTest,
          name: "server-integration",
          include: [integrationTests],
        },
      },
      {
        root: httpRoot,
        test: {
          expect: { requireAssertions: true },
          environment: "node",
          name: "http-unit",
          include: ["tests/**/*.test.ts"],
        },
      },
      {
        root: websocketRoot,
        test: {
          expect: { requireAssertions: true },
          environment: "node",
          name: "websocket-unit",
          include: ["tests/**/*.test.ts"],
        },
      },
    ],
  },
});
