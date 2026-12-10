#!/usr/bin/env bash
# Prepares the model shoot-out: the same cropped drawings for every model.
#   scripts/make-model-cases.sh            -> tests/models/{haiku,sonnet,opus}/<case>/{drawing.png,meta.json}
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=tests/cases; mkdir -p $SRC
sheet() { mkdir -p "$SRC/$1"; node scripts/make-sheet.mjs --id "$2" --sketch "$3" --png "$SRC/$1/sheet.png" >/dev/null; printf '{"id":"%s","handle":"%s"}' "$2" "${4:-}" > "$SRC/$1/meta.json"; }
sheet pet       SAT-0101 pet   orbit-ola
sheet nata      SAT-0102 nata  natafan42
sheet vinyl     SAT-0103 vinyl
sheet dashboard SAT-0104 dashboard
sheet blank     SAT-0105 blank
# what people will actually upload: a tilted phone photo of just the frame (plus the 4 corner marks)
mkdir -p $SRC/photo-pet; cp $SRC/pet/meta.json $SRC/photo-pet/
python3 scripts/phone_photo.py $SRC/pet/sheet.png $SRC/photo-pet/photo.png 4 frame
for c in $SRC/*/; do
  n=$(basename $c); src=$c/sheet.png; [ -f $c/photo.png ] && src=$c/photo.png
  python3 scripts/crop.py $src $c/drawing.png >/dev/null
done
for m in haiku sonnet opus; do
  for c in pet nata vinyl dashboard photo-pet blank blank-b; do
    s=$c; [ $c = blank-b ] && s=blank
    mkdir -p tests/models/$m/$c
    cp $SRC/$s/drawing.png $SRC/$s/meta.json tests/models/$m/$c/
  done
done
echo "cases ready: $(ls -d tests/models/*/* | wc -l)"
