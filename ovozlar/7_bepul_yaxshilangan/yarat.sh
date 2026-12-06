#!/usr/bin/env bash
# Bepul, aksentsiz (Madina) ovozni yaxshilangan holda yaratish:
#  - har bir gap alohida o'qitiladi va orasiga tabiiy pauza qo'yiladi
#  - ovoz tozalanadi: shovqin kesiladi, iliqlik va tiniqlik qo'shiladi, balandlik tekislanadi
# Ishlatish: bash ovozlar/7_bepul_yaxshilangan/yarat.sh
set -euo pipefail
cd "$(dirname "$0")"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

GAPLAR=(
  "Assalomu alaykum!"
  "Farhod Madad Shifo klinikasiga qo‘ng‘iroq qildingiz."
  "Ish vaqtimiz kechki soat o‘ngacha bo‘lganligi sababli, xodimlarimiz sizga ertaga qo‘ng‘iroq qilishadi."
  "Murojaatingiz uchun rahmat!"
)
PAUZALAR=(0.35 0.45 0.55 0)   # har bir gapdan keyingi pauza (soniya)

# Ovozni tozalash: shovqinni kesish, iliqlik, tiniqlik, yumshoq kompressor, balandlikni tekislash
TOZA="highpass=f=90,equalizer=f=250:t=q:w=1:g=2,equalizer=f=3200:t=q:w=1.2:g=2.5,equalizer=f=7500:t=q:w=2:g=-2,acompressor=threshold=-20dB:ratio=2.5:attack=10:release=150,loudnorm=I=-16:TP=-1.5:LRA=7"
# Iliq variant: yengil xona akustikasi (exo juda kam)
ILIQ="$TOZA,aecho=0.8:0.5:35|60:0.12|0.07,loudnorm=I=-16:TP=-1.5:LRA=7"

yarat() { # $1=ohang $2=tezlik $3=filtr $4=fayl
  local list="$TMP/list.txt"; : > "$list"
  for i in "${!GAPLAR[@]}"; do
    edge-tts --voice uz-UZ-MadinaNeural --pitch="$1" --rate="$2" --text "${GAPLAR[$i]}" --write-media "$TMP/g$i.mp3"
    # boshi va oxiridagi jimlikni kesib, kerakli pauzani qo'shish
    ffmpeg -v error -y -i "$TMP/g$i.mp3" -ac 1 -ar 24000 \
      -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,apad=pad_dur=${PAUZALAR[$i]}" \
      "$TMP/g$i.wav"
    echo "file '$TMP/g$i.wav'" >> "$list"
  done
  ffmpeg -v error -y -f concat -safe 0 -i "$list" -af "adelay=250,apad=pad_dur=0.4,$3" -ar 44100 -b:a 128k "$4"
  echo "tayyor: $4"
}

yarat "+0Hz"  "-5%" "$TOZA" "1_madina_tabiiy_toza.mp3"
yarat "+0Hz"  "-5%" "$ILIQ" "2_madina_tabiiy_iliq.mp3"
yarat "+20Hz" "-5%" "$TOZA" "3_madina_yoshroq_toza.mp3"
yarat "+20Hz" "-5%" "$ILIQ" "4_madina_yoshroq_iliq.mp3"
yarat "+40Hz" "-3%" "$TOZA" "5_madina_videoga_yaqinroq_toza.mp3"
