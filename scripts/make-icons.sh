#!/bin/sh
# Regenerates the PNG app icons from build/icons/ragnar-keyboard-smasher.svg (needs rsvg-convert).
set -eu
cd "$(dirname "$0")/../build/icons"
for n in 32 64 128 256 512; do
  rsvg-convert -w "$n" -h "$n" ragnar-keyboard-smasher.svg -o "${n}x${n}.png"
done
echo "wrote 32/64/128/256/512 px icons in build/icons"
