const HALF = /(?<!\p{L})pół(?!\p{L})/gu;

/**
 * The numbers in a text, in order and in one way of writing: "1½ szklanki" and "1 1/2" both
 * give ["1", "1/2"], and "0,5" gives ["0.5"].
 */
export function numbersIn(text: string): string[] {
  const plain = text
    // A space keeps "1½" from becoming 11/2.
    .replace(/[¼-¾⅐-⅞]/g, (fraction) => ` ${fraction.normalize("NFKC")} `)
    .replace(/⁄/g, "/")
    .replace(HALF, "1/2");
  return (plain.match(/\d+\/\d+|\d+(?:[.,]\d+)?/g) ?? []).map((number) =>
    number.replace(",", "."),
  );
}

/** The entries of `list` that `other` does not have. An entry counts as often as it occurs. */
export function without(list: string[], other: string[]): string[] {
  const rest = [...other];
  return list.filter((entry) => {
    const index = rest.indexOf(entry);
    if (index >= 0) rest.splice(index, 1);
    return index < 0;
  });
}
