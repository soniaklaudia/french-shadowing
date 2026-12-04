# Shadowing FR · B2

Aplikacja webowa do nauki francuskiego metodą **shadowingu** — powtarzania za lektorem tekstów na poziomie B2.

## Funkcje

- **8 tekstów B2** (praca zdalna, ekologia miejska, media społecznościowe, kuchnia, AI, slow turystyka, wolontariat, sen) z tłumaczeniem PL zdanie po zdaniu.
- **Lektor** – synteza mowy w przeglądarce (Web Speech API) z wyborem francuskiego głosu i tempem 0.5×–1.3×.
- **Trzy tryby:**
  - *Echo* – lektor czyta zdanie, potem pauza na Twoje powtórzenie (długość pauzy regulowana),
  - *Shadowing* – mówisz jednocześnie z lektorem,
  - *Tylko słuchanie*.
- Podświetlanie aktualnie czytanego słowa, powtórzenia zdania (1–10), auto-przejście do kolejnego zdania.
- **Nagrywanie siebie** i porównanie „lektor → Ty”.
- **Auto-ocena** (Chrome/Edge): rozpoznawanie mowy, wynik % i zaznaczenie słów, które nie zostały rozpoznane.
- Ukrywanie tekstu FR (ćwiczenie ze słuchu), postęp „opanowanych” zdań zapisywany w przeglądarce.
- **Własne teksty** – wklej dowolny francuski tekst, zostanie podzielony na zdania.

## Uruchomienie

Wystarczy otworzyć `index.html` w przeglądarce (Chrome lub Edge zalecane — mają rozpoznawanie mowy i dobre głosy „Google français”).

Mikrofon wymaga HTTPS lub `localhost`, więc najlepiej:

```bash
python3 -m http.server 8000
```

i wejść na http://localhost:8000.

Po wypchnięciu na GitLab aplikacja publikuje się automatycznie na **GitLab Pages** (`.gitlab-ci.yml`).

## Skróty klawiszowe

| Klawisz | Akcja |
|---|---|
| Spacja | start / pauza |
| ← → | poprzednie / następne zdanie |
| L | odsłuchaj zdanie raz |
| R | nagrywanie |
| D | oznacz jako opanowane |
| Esc | stop |

## Dodawanie tekstów

Teksty są w `texts.js` — każdy ma `id`, `title`, `theme` i listę `sentences` z polami `fr` i `pl`.
