import { describe, expect, it } from "vitest";
import {
  choicesOf,
  findDurations,
  formatClock,
  formatDuration,
  formatRange,
} from "./durations";

const minutes = (text: string) =>
  findDurations(text).map(({ min, max }) =>
    min === max ? min / 60 : [min / 60, max / 60],
  );

describe("times in a step", () => {
  it.each<[string, (number | number[])[]]>([
    // The examples of the brief.
    ["Piecz przez 30 minut.", [30]],
    ["Gotuj przez 15–20 minut.", [[15, 20]]],
    ["Odstaw na godzinę.", [60]],
    ["Piecz przez 1 godzinę i 20 minut.", [80]],
    ["Mieszaj przez 30 sekund.", [0.5]],
    ["Odstaw na pół godziny.", [30]],
    ["Piecz przez 1,5 godziny.", [90]],
    // Other ways to write numbers.
    ["Piecz ok. 45 min.", [45]],
    ["Piecz 45min w piekarniku", [45]],
    ["Gotuj 1 godz. 15 min.", [75]],
    ["Gotuj 1h 15min", [75]],
    ["Gotuj 1h20", [80]],
    ["Gotuj 1:30 h", [90]],
    ["Gotuj 1.30 h", [90]],
    ["Gotuj 2.5 h", [150]],
    ["Gotuj 1/2 godziny", [30]],
    ["Gotuj 1 1/2 godziny", [90]],
    ["Gotuj 1½ godziny", [90]],
    ["Gotuj ½ godziny", [30]],
    ["Gotuj 2 minuty i 30 sekund", [2.5]],
    ["Gotuj trzy godziny", [180]],
    ["Gotuj dwie i pół godziny", [150]],
    ["Gotuj dwadzieścia pięć minut", [25]],
    ["Gotuj półtorej godziny", [90]],
    ["Gotuj godzinę i kwadrans", [75]],
    ["Gotuj godzinę i pół.", [90]],
    ["Odstaw na kwadrans", [15]],
    ["Odstaw na trzy kwadranse", [45]],
    ["Odstaw na ćwierć godziny", [15]],
    ["Po godzinie wyjmij z lodówki.", [60]],
    ["Po 10 minutach dodaj sól.", [10]],
    ["PIECZ 30 MINUT", [30]],
    ["Piecz\u00a030\u00a0minut", [30]],
    ["Chłodź 12 godzin", [720]],
    ["Gotuj co najmniej 30 minut", [30]],
    // Ranges.
    ["Gotuj 15-20 min", [[15, 20]]],
    ["Gotuj 15 — 20 minut", [[15, 20]]],
    ["Gotuj od 15 do 20 minut", [[15, 20]]],
    ["Gotuj dwie-trzy minuty", [[2, 3]]],
    ["Gotuj 1–1,5 godziny", [[60, 90]]],
    ["Gotuj od 45 minut do 1 godziny", [[45, 60]]],
    ["Gotuj pół godziny do godziny", [[30, 60]]],
    ["Gotuj 10 lub 15 minut", [[10, 15]]],
    ["Gotuj 20–15 minut", [15]],
    // Several.
    ["Smaż 5 minut, potem duś 1 godzinę.", [5, 60]],
    ["Smaż 5 minut z jednej strony i 5 minut z drugiej.", [5]],
    ["Gotuj 5 minut i 10 minut odstaw", [5, 10]],
    ["Piecz w 180°C przez 40 minut, a potem w 160 °C 1 godz.", [40, 60]],
    ["Termoobieg 180 30 min", [30]],
    ["Piecz godzinę i 10 minut przed końcem zdejmij folię.", [60]],
  ])("%s", (text, expected) => {
    expect(minutes(text)).toEqual(expected);
  });

  it.each([
    "Rozgrzej piekarnik do 180 stopni.",
    "Piecz w 180–200 °C.",
    "Piecz w 180 st. C, grzanie góra-dół.",
    "Ustaw gaz na 5.",
    "Dodaj 30 g mąki i 2 łyżki cukru.",
    "Dodaj 1,5 szklanki mleka i 3 jajka.",
    "Dodaj minimalną ilość soli, najwyżej 2 szczypty.",
    "Pokrój na 8 sztuk po 2 cm.",
    "Dodaj 5 minimarchewek.",
    "Podaj o godzinie 15.",
    "Podaj o 15:30.",
    "Mieszaj co 10 minut.",
    "Mieszaj co 10–15 minut.",
    "Mieszaj co godzinę.",
    "Wyjmij masło godzinę przed pieczeniem.",
    "10 minut przed końcem dodaj sól.",
    "Wydłuż pieczenie o 5 minut.",
    "Licz 20 minut na każdy kilogram mięsa.",
    "Mieszaj z prędkością 100 obrotów na minutę.",
    "Odstaw na kilka minut.",
    "Odstaw na 2 dni.",
    "Odstaw na 48 godzin.",
    "Zobacz przepis na s. 15.",
    "Minutnik nie jest potrzebny.",
    "",
  ])("nothing in: %s", (text) => {
    expect(findDurations(text)).toEqual([]);
  });
});

it("offers both ends of a range and even steps between them", () => {
  const choices = (min: number, max: number) =>
    choicesOf({ min: min * 60, max: max * 60 }).map((seconds) => seconds / 60);
  expect(choices(30, 30)).toEqual([30]);
  expect(choices(15, 20)).toEqual([15, 16, 17, 18, 19, 20]);
  expect(choices(30, 40)).toEqual([30, 35, 40]);
  expect(choices(60, 90)).toEqual([60, 70, 80, 90]);
  expect(choices(45, 60)).toEqual([45, 50, 55, 60]);
  expect(choicesOf({ min: 7, max: 7200 }).at(-1)).toBe(7200);
  expect(choicesOf({ min: 7, max: 7200 }).length).toBeLessThanOrEqual(6);
});

it("writes times shortly", () => {
  expect(formatDuration(1800)).toBe("30 min");
  expect(formatDuration(4800)).toBe("1 godz. 20 min");
  expect(formatDuration(150)).toBe("2 min 30 s");
  expect(formatRange({ min: 900, max: 1200 })).toBe("15–20 min");
  expect(formatRange({ min: 3600, max: 7200 })).toBe("1–2 godz.");
  expect(formatRange({ min: 2700, max: 3600 })).toBe("45–60 min");
  expect(formatRange({ min: 5400, max: 7200 })).toBe("1 godz. 30 min – 2 godz.");
  expect(formatRange({ min: 30, max: 60 })).toBe("30–60 s");
  expect(formatClock(5_000)).toBe("0:05");
  expect(formatClock(4_001)).toBe("0:05");
  expect(formatClock(3_605_000)).toBe("1:00:05");
  expect(formatClock(-10)).toBe("0:00");
});
