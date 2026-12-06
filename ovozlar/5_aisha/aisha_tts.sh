#!/usr/bin/env bash
# Aisha (aisha.group) orqali o'zbekcha ovoz yaratish.
# Ishlatish:  AISHA_API_KEY=kalitingiz bash ovozlar/aisha_tts.sh
set -euo pipefail

: "${AISHA_API_KEY:?AISHA_API_KEY o'rnatilmagan. Kalitni voicelab.uz/app dan oling.}"

MATN="Assalomu alaykum! Farhod Madad Shifo klinikasiga qo'ng'iroq qildingiz. Ish vaqtimiz kechki soat o'ngacha bo'lganligi sababli, xodimlarimiz sizga ertaga qo'ng'iroq qilishadi. Murojaatingiz uchun rahmat!"

BASE="https://back.aisha.group"
OUT="$(dirname "$0")"
mkdir -p "$OUT"

# kayfiyat:tezlik
VARIANTLAR=("Neutral:1.0" "Cheerful:1.0" "Happy:1.0" "Neutral:0.9" "Cheerful:0.9")

i=1
for v in "${VARIANTLAR[@]}"; do
  mood="${v%%:*}"; speed="${v##*:}"
  javob=$(curl -sS --request POST --url "$BASE/api/v1/tts/post/" \
    --header "X-Api-Key: $AISHA_API_KEY" \
    --header 'Accept-Language: uz' \
    --form-string "transcript=$MATN" \
    --form-string 'language=uz' \
    --form-string 'model=Gulnoza' \
    --form-string "mood=$mood" \
    --form-string "speed=$speed")
  path=$(printf '%s' "$javob" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("audio_path",""))' 2>/dev/null || true)
  if [[ -z "$path" ]]; then
    echo "XATO ($mood $speed): $javob" >&2
    i=$((i+1)); continue
  fi
  [[ "$path" == http* ]] && url="$path" || url="$BASE$path"
  fayl="$OUT/${i}_gulnoza_${mood}_tezlik${speed}.wav"
  curl -sS -o "$fayl" "$url"
  echo "tayyor: $fayl"
  i=$((i+1))
done
