"use client";

import { useState } from "react";
import {
  enableNotifications,
  useTimerNotifications,
} from "@/lib/cooking/timer-notifications";
import { Button } from "../../ui/button";
import { FieldError } from "../../ui/field";
import { Dialog } from "../../ui/modal";

/** Switches notifications on, or explains what the device needs first. */
export function NotificationSetup() {
  const { state, isBusy, hasFailed } = useTimerNotifications();
  const [isExplaining, setIsExplaining] = useState(false);
  if (state === "on" || state === "unsupported") return null;

  return (
    <div className="-mx-3 flex flex-col items-start gap-2 *:max-w-full">
      <Button
        variant="text"
        icon="notification"
        pending={isBusy}
        onClick={() =>
          state === "off" ? void enableNotifications() : setIsExplaining(true)
        }
      >
        {isBusy ? "Włączam powiadomienia…" : "Włącz powiadomienia"}
      </Button>
      <div role="alert" className="empty:hidden">
        {hasFailed && (
          <FieldError>Nie udało się włączyć powiadomień. Spróbuj jeszcze raz.</FieldError>
        )}
      </div>
      <Dialog
        open={isExplaining}
        onClose={() => setIsExplaining(false)}
        title="Jak włączyć powiadomienia"
      >
        {state === "home-screen" ? (
          <>
            <p>
              iPhone i iPad pokazują powiadomienia tylko z książki, która ma ikonę na
              ekranie początkowym.
            </p>
            <ol className="flex list-decimal flex-col gap-2 pl-6">
              <li>Otwórz książkę w Safari.</li>
              <li>
                Naciśnij „Udostępnij” (kwadrat ze strzałką w górę). Czasem trzeba najpierw
                nacisnąć trzy kropki.
              </li>
              <li>Wybierz „Do ekranu początkowego” i naciśnij „Dodaj”.</li>
              <li>
                Otwórz książkę nową ikoną. Jeśli zapyta o dostęp, poproś o niego jeszcze
                raz.
              </li>
              <li>Uruchom minutnik i zezwól na powiadomienia.</li>
            </ol>
          </>
        ) : (
          <p>
            Powiadomienia z książki są zablokowane. Otwórz ustawienia telefonu, tabletu
            albo przeglądarki, znajdź powiadomienia i zezwól na nie dla „Przepisy Marysi”.
            Potem wróć tutaj.
          </p>
        )}
      </Dialog>
    </div>
  );
}
