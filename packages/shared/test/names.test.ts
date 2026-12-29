import { expect, it } from "vitest";
import { capitalizeName } from "../src";

it.each([
  ["sernik", "Sernik"],
  ["żurek babci Zosi", "Żurek babci Zosi"],
  ["ćwikła z CHRZANEM", "Ćwikła z CHRZANEM"],
  ["„babciny” placek", "„Babciny” placek"],
  ["Tort Orzechowy", "Tort Orzechowy"],
  ["3-minutowy omlet", "3-minutowy omlet"],
  ["[?] z jabłkami", "[?] z jabłkami"],
  ["", ""],
])("writes %j as %j", (name, expected) => {
  expect(capitalizeName(name)).toBe(expected);
});
