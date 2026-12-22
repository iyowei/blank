import { describe, expect, test } from "bun:test";
import { shellQuote, validateDeployConfig } from "../scripts/deploy-rrpi.ts";

describe("deploy-rrpi env validation", () => {
  test("accepts default values and valid overrides", () => {
    const defaults = validateDeployConfig({});
    expect(defaults.originHost).toBe("rrpi");
    expect(defaults.deployDir).toBe("/home/iyowei/blank");
    expect(defaults.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

    const custom = validateDeployConfig({
      ORIGIN_HOST: "origin-01.example.com",
      DEPLOY_DIR: "/srv/apps/blank_1/",
      SITE_UPDATED_AT: "2026-12-22T10:59:16Z",
    });
    expect(custom).toEqual({
      originHost: "origin-01.example.com",
      deployDir: "/srv/apps/blank_1",
      updatedAt: "2026-12-22T10:59:16Z",
    });
  });

  test("rejects unsafe ORIGIN_HOST values", () => {
    for (const bad of [
      "rrpi; id",
      "rrpi$(whoami)",
      "rrpi`id`",
      "-oProxyCommand=id",
      "user@rrpi",
      "",
      "rrpi\nid",
    ]) {
      expect(() => validateDeployConfig({ ORIGIN_HOST: bad })).toThrow("非法 ORIGIN_HOST");
    }
  });

  test("rejects unsafe DEPLOY_DIR values", () => {
    for (const bad of [
      "relative/path",
      "/",
      "///",
      "/home/iyowei/../etc",
      "/home/iyowei/blank; id",
      "/home/iyowei/blank && whoami",
      "/home/iyowei/my blank",
      "/home/iyowei/$(id)",
      "",
    ]) {
      expect(() => validateDeployConfig({ DEPLOY_DIR: bad })).toThrow("非法 DEPLOY_DIR");
    }
  });

  test("rejects unsafe or invalid SITE_UPDATED_AT values", () => {
    for (const bad of [
      "2026-12-22T10:59:16Z; id",
      "2026-12-22T10:59:16.000Z",
      "2026-12-22 10:59:16Z",
      "2026-13-45T99:99:99Z",
      "$(date)",
      "",
    ]) {
      expect(() => validateDeployConfig({ SITE_UPDATED_AT: bad })).toThrow("非法 SITE_UPDATED_AT");
    }
  });

  test("shellQuote wraps strings in single quotes and escapes internal quotes", () => {
    expect(shellQuote("/home/iyowei/blank")).toBe("'/home/iyowei/blank'");
    expect(shellQuote("a'b'c")).toBe("'a'\\''b'\\''c'");
    expect(shellQuote("$(id); rm -rf /")).toBe("'$(id); rm -rf /'");
  });
});
