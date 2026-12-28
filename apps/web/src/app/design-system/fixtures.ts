/** Invented content for the design system page. It is never part of a production build. */

/* Drawings that stand in for photographs. No real photographs belong in the repository. */
const picture = (content: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">${content}</svg>`)}`;

const soup = picture(`
  <rect width="240" height="240" fill="#c9b79c"/>
  <circle cx="120" cy="120" r="98" fill="#f6f1e6"/>
  <circle cx="120" cy="120" r="78" fill="#c8452b"/>
  <circle cx="120" cy="120" r="78" fill="none" stroke="#a93720" stroke-width="5"/>
  <path d="M84 122c8-28 52-34 62-10s-28 36-40 22 18-26 26-12" fill="none" stroke="#fbeedd" stroke-width="9" stroke-linecap="round"/>
  <g fill="#4d7a45"><ellipse cx="150" cy="154" rx="10" ry="5" transform="rotate(30 150 154)"/><ellipse cx="164" cy="146" rx="10" ry="5" transform="rotate(-35 164 146)"/><ellipse cx="86" cy="86" rx="9" ry="4" transform="rotate(-20 86 86)"/></g>
`);

const dumpling = (x: number, y: number, angle: number) => `
  <g transform="translate(${x} ${y}) rotate(${angle})">
    <path d="M-36 12a36 32 0 0 1 72 0z" fill="#f0dcae" stroke="#c9a96a" stroke-width="4" stroke-linejoin="round"/>
    <path d="M-18 6v-8M-6 4v-12M6 4v-12M18 6v-8" stroke="#c9a96a" stroke-width="3" stroke-linecap="round"/>
  </g>`;

const dumplings = picture(`
  <rect width="240" height="240" fill="#5f7566"/>
  <circle cx="120" cy="120" r="100" fill="#fbf8f0"/>
  <circle cx="120" cy="120" r="76" fill="none" stroke="#dfe6db" stroke-width="4"/>
  ${dumpling(88, 96, -18)}${dumpling(156, 100, 24)}${dumpling(92, 158, 12)}${dumpling(158, 162, -14)}
  <g fill="#8a4f2a"><circle cx="122" cy="124" r="5"/><circle cx="134" cy="134" r="4"/><circle cx="112" cy="136" r="4"/></g>
`);

export const recipes = [
  { title: "Sernik wiedeński", categories: ["Ciasta i desery"], isFavourite: true },
  { title: "Szarlotka babci", categories: ["Ciasta i desery"] },
  { title: "Zupa pomidorowa", categories: ["Zupy"], imageSrc: soup },
  {
    title: "Pierogi z kapustą i grzybami",
    categories: ["Dania główne"],
    imageSrc: dumplings,
    isFavourite: true,
  },
];

export const cheesecake = {
  ingredients: [
    "1 kg twarogu sernikowego",
    "6 jajek",
    "200 g cukru",
    "150 g miękkiego masła",
    "2 łyżki mąki ziemniaczanej",
    "garść rodzynek",
  ],
  steps: [
    "Utrzyj masło z cukrem na puszystą masę. Dodawaj po jednym żółtku i po łyżce twarogu, cały czas mieszając.",
    "Wsyp mąkę ziemniaczaną i rodzynki. Ubij białka na sztywną pianę i delikatnie wymieszaj ją z masą.",
    "Przełóż masę do formy i piecz w 170°C, aż wierzch lekko się zarumieni. Ostudź w uchylonym piekarniku.",
  ],
  tip: "Wszystkie składniki wyjmij z lodówki wcześniej, żeby miały tę samą temperaturę.",
};

export const applePieTip =
  "Najlepsze są kwaśne jabłka, na przykład szara reneta. Gdy puszczą dużo soku, posyp spód bułką tartą.";

export const categories = ["Zupy", "Dania główne", "Ciasta i desery", "Przetwory"];

export const tags = ["Wigilia", "Od babci Heleny", "Na niedzielę"];
