import { ApiError, type ApiErrorCode } from "./client";

/** The type makes sure that every error code has a Polish message. */
const MESSAGES: Record<ApiErrorCode, string> = {
  VALIDATION_FAILED: "Niektóre dane są nieprawidłowe. Sprawdź je i spróbuj ponownie.",
  BAD_REQUEST: "Coś poszło nie tak. Spróbuj ponownie.",
  DEVICE_NOT_AUTHORIZED: "To urządzenie nie ma dostępu do książki kucharskiej.",
  SETUP_LINK_INVALID: "Ten link już nie działa. Poproś o nowy link aktywacyjny.",
  GRANT_LINK_INVALID: "Ten link już nie działa. Użyj linku z najnowszej wiadomości.",
  ACCESS_REQUESTS_UNAVAILABLE:
    "Nie można jeszcze stąd poprosić o dostęp. Skontaktuj się z osobą, która opiekuje się książką.",
  EMAIL_NOT_SENT: "Nie udało się wysłać prośby. Spróbuj ponownie za chwilę.",
  FORBIDDEN: "Coś poszło nie tak. Spróbuj ponownie.",
  NOT_FOUND: "Nie znaleziono tego, czego szukasz.",
  VERSION_CONFLICT: "Ten przepis zmienił się w międzyczasie. Otwórz go jeszcze raz.",
  NAME_TAKEN: "Ta nazwa już jest zajęta. Wpisz inną.",
  PAYLOAD_TOO_LARGE: "Ten plik jest za duży. Wybierz inne zdjęcie.",
  PHOTO_UNSUPPORTED: "Tego pliku nie można dodać. Wybierz zdjęcie.",
  PHOTO_DAMAGED:
    "Nie udało się odczytać tego zdjęcia. Zrób je jeszcze raz albo wybierz inne.",
  PHOTO_DIMENSIONS_TOO_LARGE:
    "To zdjęcie jest za duże. Zrób je jeszcze raz albo wybierz inne.",
  RATE_LIMITED: "Za dużo prób naraz. Odczekaj minutę i spróbuj ponownie.",
  DATABASE_UNAVAILABLE: "Książka kucharska jest chwilowo niedostępna. Spróbuj za chwilę.",
  RECOGNITION_UNAVAILABLE:
    "Odczytywanie przepisów jest teraz niedostępne. Możesz wpisać przepis ręcznie.",
  DISH_IMAGES_UNAVAILABLE:
    "Przygotowywanie zdjęć jest teraz niedostępne. Możesz zrobić zdjęcie albo wybrać gotowe.",
  STORAGE_UNAVAILABLE: "Zdjęcia są chwilowo niedostępne. Spróbuj za chwilę.",
  BACKUP_TOO_LARGE:
    "Ten plik jest za duży, aby przywrócić go tutaj. Poproś o pomoc osobę, która opiekuje się książką.",
  BACKUP_NO_SPACE:
    "Na serwerze brakuje miejsca na ten plik. Poproś o pomoc osobę, która opiekuje się książką.",
  RESTORATION_RUNNING: "Przepisy są właśnie przywracane. Poczekaj, aż to się skończy.",
  RESTORATION_LOST: "Trzeba zacząć od początku. Wybierz plik z kopią jeszcze raz.",
  INTERNAL_ERROR: "Coś poszło nie tak. Spróbuj ponownie za chwilę.",
  NETWORK_ERROR: "Brak połączenia. Sprawdź internet i spróbuj ponownie.",
  NEEDS_CONNECTION: "Ta funkcja wymaga połączenia z internetem.",
  INVALID_RESPONSE: "Coś poszło nie tak. Spróbuj ponownie za chwilę.",
};

export function errorMessage(error: unknown): string {
  return MESSAGES[error instanceof ApiError ? error.code : "INTERNAL_ERROR"];
}
