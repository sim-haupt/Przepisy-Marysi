import { expect, it } from "vitest";
import { toPhrases, toSpokenPolish } from "./spoken-polish";

it.each([
  ["500 g mąki", "500 gramów mąki"],
  ["1 g soli", "1 gram soli"],
  ["2 kg jabłek", "2 kilogramy jabłek"],
  ["12 g drożdży", "12 gramów drożdży"],
  ["22 g drożdży", "22 gramy drożdży"],
  ["1,5 kg mięsa", "półtora kilograma mięsa"],
  ["0,5 l mleka", "pół litra mleka"],
  ["1,2 kg mięsa", "1,2 kilograma mięsa"],
  ["20 dag masła", "20 dekagramów masła"],
  ["250ml wody", "250 mililitrów wody"],
  ["1/2 szklanki cukru", "pół szklanki cukru"],
  ["½ szkl. cukru", "pół szklanki cukru"],
  ["1/4 łyżeczki soli", "ćwierć łyżeczki soli"],
  ["3/4 szkl. mleka", "trzy czwarte szklanki mleka"],
  ["1 1/2 szklanki mąki", "półtorej szklanki mąki"],
  ["1½ szklanki mąki", "półtorej szklanki mąki"],
  ["2 1/2 szklanki mąki", "dwie i pół szklanki mąki"],
  ["2,5 kg ziemniaków", "2 i pół kilograma ziemniaków"],
  ["1 łyżka oleju", "jedna łyżka oleju"],
  ["2 łyż. oleju", "dwie łyżki oleju"],
  ["5 łyżek oleju", "5 łyżek oleju"],
  ["2-3 łyżki oleju", "dwie, 3 łyżki oleju"],
  ["Dodaj 1 łyż. oleju.", "Dodaj jedną łyżkę oleju."],
  ["Dodaj 1 łyżkę oleju.", "Dodaj jedną łyżkę oleju."],
  ["Zagnieć ciasto z 2 łyżek mąki.", "Zagnieć ciasto z dwóch łyżek mąki."],
  ["Piecz 1 godzinę i 20 minut", "Piecz jedną godzinę i 20 minut"],
  ["1 cebula", "jedna cebula"],
  ["2 cebule", "dwie cebule"],
  ["1 jajko", "jedno jajko"],
  ["2 jajka", "2 jajka"],
  ["2 ząbki czosnku", "2 ząbki czosnku"],
  ["1 op. cukru wanilinowego", "jedno opakowanie cukru wanilinowego"],
  ["śmietana 18%", "śmietana 18 procent"],
  ["Piecz w 180°C.", "Piecz w 180 stopni Celsjusza."],
  ["Piecz w 180 °C przez 40 min.", "Piecz w 180 stopni Celsjusza przez 40 minut."],
  ["Piecz w 180-200°C", "Piecz w 180 do 200 stopni Celsjusza"],
  ["Piecz w 180 st. C ok. 1 godz.", "Piecz w 180 stopni Celsjusza około jedną godzinę."],
  ["Piecz w 180 st. Potem ostudź.", "Piecz w 180 stopni. Potem ostudź."],
  ["Piecz 45 min w piekarniku", "Piecz 45 minut w piekarniku"],
  ["Gotuj 15–20 min. Odcedź.", "Gotuj 15 do 20 minut. Odcedź."],
  ["blacha 20x30 cm", "blacha 20 na 30 centymetrów"],
  ["masło w temp. pokojowej", "masło w temperaturze pokojowej"],
  ["Dodaj przyprawy, np. majeranek.", "Dodaj przyprawy, na przykład majeranek."],
  ["pół szkl. mleka", "pół szklanki mleka"],
  ["Upiecz ciasto wg przepisu.", "Upiecz ciasto według przepisu."],
  ["szczypta soli", "szczypta soli"],
  ["Dodaj sok z cytryny i zioła.", "Dodaj sok z cytryny i zioła."],
])("%s", (written, spoken) => {
  expect(toSpokenPolish(written)).toBe(spoken);
});

it("splits a step into phrases that a browser reads to the end", () => {
  expect(toPhrases("Ugotuj ziemniaki. Rozgnieć je! 5 min odczekaj.")).toEqual([
    "Ugotuj ziemniaki.",
    "Rozgnieć je!",
    "5 minut odczekaj.",
  ]);
  const long = `${"Dodaj mąkę i wymieszaj, ".repeat(20)}a potem odstaw.`;
  const phrases = toPhrases(long);
  expect(phrases.length).toBeGreaterThan(2);
  expect(phrases.every(({ length }) => length <= 180)).toBe(true);
  expect(phrases.join(" ")).toBe(long);
  expect(toPhrases("---\n\n")).toEqual([]);
});
