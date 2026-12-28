import { runCommand } from "./fixtures";

/** The tests read the real list from the real database, which needs recipes for that. */
export default function addExampleRecipes() {
  const wereMissing = !runCommand("fixtures", "add").startsWith("Added 0 ");
  return () => {
    runCommand("fixtures", "clean");
    if (wereMissing) runCommand("fixtures", "remove");
  };
}
