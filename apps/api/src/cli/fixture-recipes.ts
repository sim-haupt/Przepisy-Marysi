/**
 * Common dishes with invented texts, for development only. No family recipes belong here.
 * The lengths of the names differ on purpose, and one recipe has no category.
 */
export const fixtureRecipes: {
  name: string;
  categories: string[];
  ingredients: string[];
  step: string;
}[] = [
  {
    name: "Szarlotka na kruchym cieście",
    categories: ["Ciasta"],
    ingredients: ["1,5 kg kwaśnych jabłek", "300 g mąki pszennej", "200 g masła"],
    step: "Upiecz jabłka pod kruszonką.",
  },
  {
    name: "Zupa pomidorowa z lanymi kluskami",
    categories: ["Zupy"],
    ingredients: ["2 l rosołu", "500 ml przecieru pomidorowego", "2 jajka"],
    step: "Zagotuj rosół z przecierem i wlej kluski.",
  },
  {
    name: "Pierogi z kapustą i grzybami",
    categories: ["Pierogi i kluski", "Dania wegetariańskie"],
    ingredients: [
      "500 g mąki pszennej",
      "1 kg kiszonej kapusty",
      "50 g suszonych grzybów",
    ],
    step: "Ulep pierogi i ugotuj je w osolonej wodzie.",
  },
  {
    name: "Żurek na domowym zakwasie",
    categories: ["Zupy"],
    ingredients: ["500 ml zakwasu żytniego", "300 g białej kiełbasy", "2 ząbki czosnku"],
    step: "Zagotuj wywar i wlej zakwas.",
  },
  {
    name: "Sernik z rodzynkami",
    categories: ["Ciasta"],
    ingredients: ["1 kg twarogu", "6 jajek", "100 g rodzynek"],
    step: "Piecz w nagrzanym piekarniku.",
  },
  {
    name: "Ogórki małosolne",
    categories: ["Przetwory"],
    ingredients: ["2 kg ogórków gruntowych", "baldachy kopru", "3 łyżki soli"],
    step: "Zalej ogórki solanką i odstaw na trzy dni.",
  },
  {
    name: "Gołąbki w sosie pomidorowym",
    categories: ["Dania główne", "Dania mięsne"],
    ingredients: ["1 główka kapusty", "500 g mielonego mięsa", "200 g ryżu"],
    step: "Zawiń farsz w liście i uduś.",
  },
  {
    name: "Placki ziemniaczane",
    categories: ["Naleśniki i placki"],
    ingredients: ["1 kg ziemniaków", "1 cebula", "1 jajko"],
    step: "Smaż cienkie placki z obu stron.",
  },
  {
    name: "Kompot z suszonych owoców na wigilijny stół, taki jak robiło się dawniej na wsi",
    categories: ["Napoje"],
    ingredients: ["200 g suszonych śliwek", "100 g suszonych jabłek", "laska cynamonu"],
    step: "Gotuj owoce na małym ogniu.",
  },
  {
    name: "Surówka z marchewki i jabłka",
    categories: ["Sałatki i surówki"],
    ingredients: ["4 marchewki", "2 jabłka", "sok z cytryny"],
    step: "Zetrzyj i wymieszaj.",
  },
  {
    name: "Barszcz czerwony czysty",
    categories: ["Zupy"],
    ingredients: ["1 kg buraków", "1 l wywaru", "majeranek"],
    step: "Gotuj buraki, aż oddadzą kolor.",
  },
  {
    name: "Naleśniki z serem",
    categories: ["Naleśniki i placki", "Kolacje"],
    ingredients: ["2 szklanki mleka", "2 szklanki mąki", "250 g twarogu"],
    step: "Usmaż naleśniki i zawiń w nie ser.",
  },
  {
    name: "Bigos",
    categories: ["Dania jednogarnkowe", "Dania mięsne"],
    ingredients: ["1 kg kiszonej kapusty", "500 g wieprzowiny", "garść suszonych śliwek"],
    step: "Duś powoli przez dwa dni.",
  },
  {
    name: "Drożdżówki z kruszonką",
    categories: ["Pieczywo"],
    ingredients: ["500 g mąki pszennej", "30 g świeżych drożdży", "250 ml mleka"],
    step: "Uformuj bułki i posyp je kruszonką.",
  },
  {
    name: "Kotlety mielone",
    categories: ["Dania mięsne"],
    ingredients: ["500 g mielonego mięsa", "1 czerstwa bułka", "1 cebula"],
    step: "Uformuj kotlety i usmaż.",
  },
  {
    name: "Pasta jajeczna ze szczypiorkiem",
    categories: ["Śniadania"],
    ingredients: ["5 jajek", "pęczek szczypiorku", "łyżka majonezu"],
    step: "Rozgnieć jajka i wymieszaj.",
  },
  {
    name: "Kopytka",
    categories: ["Pierogi i kluski"],
    ingredients: ["1 kg ugotowanych ziemniaków", "250 g mąki", "1 jajko"],
    step: "Pokrój ciasto na kopytka i ugotuj.",
  },
  {
    name: "Konfitura z wiśni",
    categories: ["Przetwory"],
    ingredients: ["2 kg wiśni", "1 kg cukru"],
    step: "Smaż wiśnie z cukrem przez trzy dni.",
  },
  {
    name: "Makowiec zawijany",
    categories: ["Ciasta"],
    ingredients: ["500 g maku", "500 g mąki pszennej", "miód"],
    step: "Zawiń masę makową w ciasto i upiecz.",
  },
  {
    name: "Ryba po grecku",
    categories: ["Dania rybne"],
    ingredients: ["1 kg filetów z dorsza", "5 marchewek", "1 seler"],
    step: "Usmaż rybę i przykryj ją warzywami.",
  },
  {
    name: "Krupnik",
    categories: ["Zupy"],
    ingredients: ["100 g kaszy jęczmiennej", "3 ziemniaki", "suszone grzyby"],
    step: "Gotuj kaszę z warzywami do miękkości.",
  },
  {
    name: "Pierniczki",
    categories: ["Ciasteczka"],
    ingredients: ["500 g mąki pszennej", "200 g miodu", "przyprawa do piernika"],
    step: "Wykrawaj ciastka i krótko piecz.",
  },
  {
    name: "Budyń waniliowy",
    categories: ["Desery"],
    ingredients: ["500 ml mleka", "2 żółtka", "laska wanilii"],
    step: "Mieszaj na małym ogniu, aż zgęstnieje.",
  },
  {
    name: "Sos koperkowy",
    categories: ["Sosy i dipy"],
    ingredients: ["pęczek koperku", "200 ml śmietany", "łyżka masła"],
    step: "Podgrzej śmietanę z koperkiem.",
  },
  {
    name: "Łazanki z kapustą",
    categories: ["Makarony"],
    ingredients: ["300 g łazanek", "500 g kapusty", "1 cebula"],
    step: "Wymieszaj makaron z uduszoną kapustą.",
  },
  {
    name: "Chleb żytni na zakwasie",
    categories: ["Pieczywo"],
    ingredients: ["500 g mąki żytniej", "200 g zakwasu", "łyżeczka soli"],
    step: "Piecz w żeliwnym garnku.",
  },
  {
    name: "Śledzie w oleju",
    categories: ["Przekąski", "Dania rybne"],
    ingredients: ["500 g solonych śledzi", "2 cebule", "olej lniany"],
    step: "Ułóż śledzie z cebulą i zalej olejem.",
  },
  {
    name: "Fasolka po bretońsku",
    categories: ["Dania jednogarnkowe"],
    ingredients: ["500 g białej fasoli", "300 g kiełbasy", "przecier pomidorowy"],
    step: "Gotuj namoczoną fasolę do miękkości.",
  },
  {
    name: "Mizeria",
    categories: ["Sałatki i surówki"],
    ingredients: ["2 ogórki", "150 ml śmietany", "koperek"],
    step: "Pokrój ogórki i wymieszaj ze śmietaną.",
  },
  {
    name: "Kluski na parze",
    categories: [],
    ingredients: ["500 g mąki pszennej", "25 g drożdży", "szklanka mleka"],
    step: "Gotuj kluski na parze pod przykryciem.",
  },
];
