import { defineVitestConfig } from "@nuxt/test-utils/config";

export default defineVitestConfig({
  test: {
    environment: "nuxt",
    environmentOptions: {
      nuxt: {
        domEnvironment: "happy-dom",
      },
    },
    coverage: {
      provider: "v8",
      reporter: ["tree"],
      exclude: [
        "node_modules",
        "dist",
        ".idea",
        ".git",
        ".cache",
        "**/*.config.ts",
        "tests/**",
      ],
    },
    globals: true,
  },
});
