import { searchStem, searchWords } from "./search";

/*
 * Turns the natural text of an ingredient into a short name for a suggestion:
 * "1,5 kg kwaśnych jabłek (szara reneta)" becomes "Kwaśne jabłka". The recipe itself is never
 * changed. A text that these rules do not know is shown as it was written.
 */

/** Units, sizes and words of measure in front of an ingredient, as `searchWords` returns them. */
const MEASURES = new Set(
  (
    "g gr gram gramy gramow dag deko dkg kg kilo kilogram kilogramy ml l litr litra litry litrow cm " +
    "szklanka szklanke szklanki szklanek szkl lyzka lyzke lyzki lyzek lyzeczka lyzeczke lyzeczki " +
    "lyzeczek stolowa stolowe stolowych szczypta szczypte szczypty garsc garsci sztuka sztuki sztuk " +
    "szt opakowanie opakowania opak kostka kostke kostki torebka torebke torebki puszka puszke puszki " +
    "sloik sloika sloiki sloiczek butelka butelki peczek peczka peczki galazka galazki lisc liscie " +
    "listek listki zabek zabki zabkow glowka glowki laska laski plaster plastry plastrow kawalek " +
    "kawalki kropla krople kropli baldach baldachy ziarna ziarenka " +
    "pol poltorej poltora cwierc okolo ok kilka troche po duza duze duzy duzych mala male maly " +
    "malych srednia srednie sredni srednich plaska plaskie plaskich czubata czubate czubatych"
  ).split(" "),
);

/** What follows says how the ingredient is used, not what it is. */
const REMARK =
  /\s*(?:[(,;:]|\s[–-]\s|\s(?:lub|albo|ewentualnie|np)\b|\s(?:do|na)\s+(?:smaku|(?!pieczenia)\S*nia|ozdob\S*|wierzch\S*|form\S*|blach\S*)(?!\S)).*$/iu;

/** The form after an amount, and the form that names the thing: "300 g mąki" is "mąka". */
const AFTER_AMOUNT =
  "mąki mąka, cukru cukier, soli sól, masła masło, mleka mleko, wody woda, jajek jajka, " +
  "jaj jajka, śmietany śmietana, śmietanki śmietanka, twarogu twaróg, sera ser, jabłek jabłka, " +
  "gruszek gruszki, śliwek śliwki, wiśni wiśnie, czereśni czereśnie, malin maliny, " +
  "truskawek truskawki, jagód jagody, borówek borówki, porzeczek porzeczki, moreli morele, " +
  "brzoskwiń brzoskwinie, bananów banany, pomarańczy pomarańcze, cytryn cytryny, " +
  "rodzynek rodzynki, orzechów orzechy, migdałów migdały, maku mak, miodu miód, kakao kakao, " +
  "czekolady czekolada, drożdży drożdże, żelatyny żelatyna, wanilii wanilia, cynamonu cynamon, " +
  "ziemniaków ziemniaki, marchewki marchewka, marchewek marchewki, marchwi marchew, " +
  "pietruszki pietruszka, selera seler, pora por, cebuli cebula, cebul cebule, czosnku czosnek, " +
  "kapusty kapusta, buraków buraki, buraczków buraczki, ogórków ogórki, pomidorów pomidory, " +
  "papryki papryka, papryk papryki, cukinii cukinia, dyni dynia, fasoli fasola, fasolki fasolka, " +
  "grochu groch, groszku groszek, soczewicy soczewica, ciecierzycy ciecierzyca, bobu bób, " +
  "szpinaku szpinak, szczawiu szczaw, sałaty sałata, kalafiora kalafior, brokułów brokuły, " +
  "pieczarek pieczarki, grzybów grzyby, borowików borowiki, kurek kurki, koperku koperek, " +
  "kopru koper, szczypiorku szczypiorek, majeranku majeranek, tymianku tymianek, chrzanu chrzan, " +
  "pieprzu pieprz, ryżu ryż, kaszy kasza, makaronu makaron, łazanek łazanki, płatków płatki, " +
  "bułki bułka, chleba chleb, mięsa mięso, wieprzowiny wieprzowina, wołowiny wołowina, " +
  "cielęciny cielęcina, kurczaka kurczak, kaczki kaczka, indyka indyk, schabu schab, " +
  "karkówki karkówka, żeberek żeberka, łopatki łopatka, boczku boczek, szynki szynka, " +
  "kiełbasy kiełbasa, słoniny słonina, smalcu smalec, śledzi śledzie, łososia łosoś, " +
  "dorsza dorsz, karpia karp, filetów filety, rosołu rosół, bulionu bulion, wywaru wywar, " +
  "zakwasu zakwas, soku sok, oleju olej, oliwy oliwa, octu ocet, wina wino, majonezu majonez, " +
  "musztardy musztarda, jogurtu jogurt, kefiru kefir, maślanki maślanka, margaryny margaryna, " +
  "przecieru przecier, koncentratu koncentrat, kminku kminek, powideł powidła, dżemu dżem, " +
  "proszku proszek, sody soda, budyniu budyń, kruszonki kruszonka, bitej bita, żółtek żółtka, " +
  "białek białka";

const NOUNS = new Map(
  AFTER_AMOUNT.split(", ").map((pair) => {
    const [form = "", name = ""] = pair.split(" ");
    return [searchWords(form)[0] ?? "", name] as const;
  }),
);

const plain = (word: string) => searchWords(word).join(" ");

/** "Kwaśnych" beside "jabłka" becomes "kwaśne". Other words stay as they are. */
function adjectiveFor(noun: string, word: string): string {
  const isNeuter = /[oeę]$/.test(noun);
  return word
    .replace(/^pudru$/, "puder")
    .replace(/([kg])iej$/, "$1a")
    .replace(/ej$/, "a")
    .replace(/(?<=\S{2})ych$/, "e")
    .replace(/(?<=\S{2})ich$/, "ie")
    .replace(/iego$/, isNeuter ? "ie" : "i")
    .replace(/ego$/, isNeuter ? "e" : "y");
}

/** A short name for an ingredient, or null when the text holds only an amount. */
export function ingredientName(text: string): string | null {
  const words = text.normalize("NFC").trim().split(/\s+/);
  while (words[0] !== undefined) {
    const parts = searchWords(words[0]);
    // "300", "1/2", "3-4", "200g", "ok." and "½"
    const isMeasure = parts.every(
      (part) => /^\d+[a-z]{0,2}$/.test(part) || MEASURES.has(part),
    );
    if (!isMeasure) break;
    words.shift();
  }
  const name = words
    .join(" ")
    .replace(REMARK, "")
    .replace(/(\s\d+\s?%|[.\s])+$/, "")
    .toLocaleLowerCase("pl");
  if (!plain(name)) return null;

  const parts = name.split(" ");
  const at = parts.findIndex((part) => NOUNS.has(plain(part)));
  const noun = NOUNS.get(plain(parts[at] ?? ""));
  // A noun after a preposition belongs to another one: "sok z cytryny".
  const isMain = !parts.slice(0, at).some((part) => part.length <= 2);
  if (noun !== undefined && isMain) {
    parts[at] = noun;
    for (let i = 0; i < parts.length; i++) {
      if (i > at && parts[i]!.length <= 2) break;
      if (i !== at) parts[i] = adjectiveFor(noun, parts[i]!);
    }
  }
  const result = parts.join(" ");
  return result.charAt(0).toLocaleUpperCase("pl") + result.slice(1);
}

/** The same for all forms of one name, so that "Jabłka" and "Jabłko" are offered once. */
export const ingredientKey = (name: string) =>
  searchWords(name).map(searchStem).join(" ");
