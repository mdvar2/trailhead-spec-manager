import { expect, test, vi } from "vitest";
import { logConfig } from "../src/log";
import { CONFIG } from "./helpers";

const log = vi.spyOn(console, "error").mockImplementation(() => {});
const logged = () => log.mock.lastCall[0];

test("the log says whether the deal is on, with the configuration", () => {
  logConfig(CONFIG, {});
  expect(logged()).toBe(`Deal on: ${JSON.stringify(CONFIG)}`);
  logConfig(undefined, null);
  expect(logged()).toBe("Deal off, bad configuration: undefined");
});

test("a huge configuration still fits in a run's 1 kB of logs", () => {
  logConfig({ mainGearTypes: "x".repeat(5000) }, null);
  expect(logged().length).toBeLessThan(700);
});
