import { useEffect, useState } from "react";

/**
 * Takes the token out of the address, and out of the browser history with it. Returns
 * undefined until the page has run in the browser, and null when the address has none.
 */
export function useTokenFromAddress(): string | null | undefined {
  const [token, setToken] = useState<string | null>();

  useEffect(() => {
    function takeToken() {
      const found = window.location.hash.slice(1);
      if (found) {
        window.history.replaceState(window.history.state, "", window.location.pathname);
      }
      setToken((previous) => found || (previous ?? null));
    }
    takeToken();
    // Opening a second link in the same tab changes only this part of the address.
    window.addEventListener("hashchange", takeToken);
    return () => window.removeEventListener("hashchange", takeToken);
  }, []);

  return token;
}
