"""Finds which letters of each French word make no sound, by aligning spelling and phonetics.

Usage: python3 tools/align_lexique.py Lexique383.tsv > aligned.txt
Source: Lexique 3.83 (New & Pallier), http://www.lexique.org, CC BY-SA 4.0.
Each output line is "<frequency> <word>", silent letters being written in upper case.
"""
import csv
import re
import sys
from functools import lru_cache

GRAPHEMES = {
    "a": "a", "à": "a", "â": "a a", "ä": "a", "ai": "E e °", "aî": "E e", "ay": "E e Ej ej", "au": "o O", "eau": "o", "eaux": "",
    "an": "@", "am": "@", "ean": "@", "en": "@ 5", "em": "@ 5", "ain": "5", "aim": "5", "ein": "5", "eim": "5", "eun": "1 5",
    "in": "5", "im": "5", "yn": "5", "ym": "5", "ïn": "5", "în": "5", "un": "1 5", "um": "1 5 Om", "on": "§", "om": "§", "eon": "§",
    "aon": "@", "aou": "u", "aoû": "u",
    "e": "° E e 2 9 a", "é": "e E", "è": "E e", "ê": "E e", "ë": "E e °", "ei": "E e", "eî": "E", "ey": "E e Ej", "œ": "9 2 e E",
    "eu": "2 9 y °", "eû": "2 y", "œu": "2 9", "oeu": "2 9", "ue": "9", "oe": "9 e E wa",
    "i": "i j ij", "î": "i", "ï": "i j", "y": "i j ij", "o": "o O", "ô": "o O", "ö": "o O", "oi": "wa a", "oî": "wa", "oy": "waj wa Oj", "oin": "w5",
    "ou": "u w uw", "où": "u", "oû": "u", "oo": "u O o", "u": "y 8 u w O 9 y8", "û": "y", "ü": "y", "ù": "y",
    "b": "b p", "bb": "b", "c": "k s g", "cc": "k ks", "ç": "s", "ck": "k", "ch": "S k tS", "cqu": "k", "d": "d t", "dd": "d", "f": "f v", "ff": "f",
    "g": "g Z k dZ", "gg": "g gZ", "gu": "g", "gn": "N gn nj", "ng": "G", "j": "Z dZ j", "k": "k", "kk": "k", "l": "l", "ll": "l j", "il": "j", "ill": "j ij",
    "m": "m", "mm": "m", "n": "n", "nn": "n", "ñ": "N", "p": "p", "pp": "p", "ph": "f", "q": "k", "qu": "k kw k8", "r": "R", "rr": "R",
    "s": "s z", "ss": "s", "sc": "s", "sch": "S", "sh": "S", "t": "t s", "tt": "t", "tch": "tS", "v": "v", "w": "w v", "x": "ks gz s z k", "z": "z s dz", "zz": "z dz",
}
GRAPHEMES = {key: [sound for sound in value.split() if sound] for key, value in GRAPHEMES.items()}
HARDENING_VOWELS = set("aouâôûà")
VOWELS = set("aeiouyàâäéèêëîïôöùûüœ")


def align(word: str, sounds: str) -> str | None:
    """Returns the word with silent letters in upper case, or None when no alignment exists."""

    @lru_cache(maxsize=None)
    def best(i: int, j: int) -> tuple[float, str]:
        if i == len(word):
            return (0, "") if j == len(sounds) else (99, "")
        rest = best(i + 1, j)
        cost = 0.6 if word[i] == "h" else 1.0
        if word[i] in VOWELS and word[i] != "e":
            cost = 1.6
        # Silent letters gather at the end of words.
        cost -= 0.02 * i / len(word)
        result = (rest[0] + cost, word[i].upper() + rest[1])
        if j < len(sounds):
            for length in (1, 2, 3):
                chunk = word[i : i + length]
                if len(chunk) < length:
                    break
                for sound in GRAPHEMES.get(chunk, []):
                    if sounds.startswith(sound, j):
                        follow = best(i + length, j + len(sound))
                        extra = 0.01 * (length - 1)
                        if follow[0] + extra < result[0]:
                            result = (follow[0] + extra, chunk + follow[1])
                if chunk == "ge" and sounds[j] == "Z" and word[i + 2 : i + 3] and word[i + 2] in HARDENING_VOWELS:
                    follow = best(i + 2, j + 1)
                    if follow[0] < result[0]:
                        result = (follow[0], "ge" + follow[1])
        return result

    cost, text = best(0, 0)
    return text if cost < 50 else None


def main() -> None:
    chosen: dict[str, tuple[float, str]] = {}
    totals: dict[str, float] = {}
    with open(sys.argv[1], encoding="utf-8") as file:
        for row in csv.DictReader(file, delimiter="\t", quoting=csv.QUOTE_NONE):
            word = row["ortho"].lower()
            if not re.fullmatch(r"[a-zàâäçéèêëîïôöùûüœñ]+", word):
                continue
            frequency = float(row["freqfilms2"] or 0) + float(row["freqlivres"] or 0)
            totals[word] = totals.get(word, 0) + frequency
            if word not in chosen or frequency > chosen[word][0]:
                chosen[word] = (frequency, row["phon"])
    failed = 0
    for word, (_, sounds) in chosen.items():
        aligned = align(word, sounds)
        if aligned is None:
            failed += 1
            print(f"unaligned {word} {sounds}", file=sys.stderr) if totals[word] > 20 else None
        else:
            print(f"{totals[word]:.2f} {aligned}")
    print(f"{len(chosen)} words, {failed} unaligned", file=sys.stderr)


main()
