#!/usr/bin/env bash
# A private copy of the game to work in, and one safe way back, so that half-finished edits never stop anybody else.
#
#   tools/lane.sh open <name>   makes the copy and prints its folder. Work, typecheck, and test there.
#   tools/lane.sh diff <name>   lists what you changed.
#   tools/lane.sh sync <name>   brings the changes of others into your copy (a three-way merge).
#   tools/lane.sh land <name>   merges your changes into the live tree in one move. Nothing is written when a file conflicts or the result does not typecheck.
#   tools/lane.sh close <name>  removes the copy.
set -euo pipefail
live="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Called from inside a lane: go back to the live tree that it came from.
[ -f "$live/../.live" ] && live="$(cat "$live/../.live")"
lanes="${HS_LANES:-/tmp/heraldry-lanes}"
cmd="${1:-}"; name="${2:-}"
[ -n "$cmd" ] && [[ "$name" =~ ^[a-z0-9-]+$ ]] || { sed -n '2,9p' "${BASH_SOURCE[0]}"; exit 2; }
lane="$lanes/$name"
mkdir -p "$lanes"
copy() { mkdir -p "$2"; tar -C "$1" --exclude=./node_modules --exclude=./dist --exclude=./.cache --exclude=./test-results -cf - . | tar -C "$2" -xf -; }
changed() { (cd "$lane" && { diff -rq base game --exclude node_modules --exclude .cache --exclude dist --exclude '*.orig' || true; } | sed -nE 's#^Files base/(.*) and game/.* differ$#M \1#p; s#^Only in game/?([^:]*): (.*)$#A \1/\2#p; s#^Only in base/?([^:]*): (.*)$#D \1/\2#p' | sed 's#^\(.\) /#\1 #'); }
files() { changed | while read -r k f; do if [ "$k" = A ] && [ -d "$lane/game/$f" ]; then (cd "$lane/game" && find "$f" -type f | sed 's/^/A /'); else echo "$k $f"; fi; done | grep -vE ' src/gen/' || true; }
case "$cmd" in
  open)
    [ -e "$lane" ] && { echo "$lane exists already: work there, or close it first." >&2; echo "$lane/game"; exit 0; }
    mkdir -p "$lane"
    (flock 9; copy "$live" "$lane/game") 9>"$lanes/.lock"
    copy "$lane/game" "$lane/base"
    echo "$live" > "$lane/.live"
    ln -s "$live/node_modules" "$lane/game/node_modules"; ln -s "$live/.cache" "$lane/game/.cache"; ln -s "$live/../source" "$lane/source"
    ln -s "$live/../assets" "$lane/assets"; ln -s "$live/../figures" "$lane/figures"
    for d in config fonts production docs; do ln -s "$live/../$d" "$lane/$d"; done
    echo "$lane/game" ;;
  diff) files ;;
  sync|land)
    exec 9>"$lanes/.lock"; flock 9
    out="$lane/out"; rm -rf "$out"; mkdir -p "$out"; bad=0
    if [ "$cmd" = sync ]; then mine="$lane/game"; theirs="$live"; else mine="$live"; theirs="$lane/game"; fi
    list="$lane/list"
    if [ "$cmd" = land ]; then
      files > "$list"
      # Unsettled conflict markers never land, whatever the kind of file.
      marked="$(while read -r k f; do [ -z "$k" ] || [ "$k" = D ] || { grep -qE '^(<<<<<<<|>>>>>>>) (live|lane)' "$lane/game/$f" && echo "$f"; } || true; done < "$list")"
      [ -z "$marked" ] || { echo "Nothing was landed. Settle the conflict markers in:"; echo "$marked"; exit 1; }
    else
      (cd "$lane" && rm -rf now && copy "$live" now && { diff -rq base now || true; } | sed -nE 's#^Files base/(.*) and now/.* differ$#M \1#p; s#^Only in now/?([^:]*): (.*)$#A \1/\2#p; s#^Only in base/?([^:]*): (.*)$#D \1/\2#p' | sed 's#^\(.\) /#\1 #' | while read -r k f; do if [ "$k" = A ] && [ -d "now/$f" ]; then (cd now && find "$f" -type f | sed 's/^/A /'); else echo "$k $f"; fi; done) > "$list"
      theirs="$lane/now"
    fi
    while read -r k f; do
      [ -z "$k" ] && continue
      mkdir -p "$out/$(dirname "$f")"
      if [ "$k" = D ]; then if [ -f "$mine/$f" ] && ! cmp -s "$mine/$f" "$lane/base/$f"; then echo "CONFLICT: $f was deleted on one side and changed on the other"; bad=1; fi; continue; fi
      if [ ! -f "$mine/$f" ] || cmp -s "$mine/$f" "$theirs/$f"; then cp "$theirs/$f" "$out/$f"
      elif [ -f "$lane/base/$f" ] && cmp -s "$mine/$f" "$lane/base/$f"; then cp "$theirs/$f" "$out/$f"
      else
        cp "$mine/$f" "$out/$f"; b="$lane/base/$f"; [ -f "$b" ] || b=/dev/null
        if ! git merge-file -L live -L base -L lane "$out/$f" "$b" "$theirs/$f"; then echo "CONFLICT: $f"; bad=1; fi
      fi
    done < "$list"
    if [ "$cmd" = sync ]; then
      # Conflict markers are left in your copy for you to settle.
      while read -r k f; do if [ "$k" = D ]; then rm -f "$lane/game/$f"; else mkdir -p "$lane/game/$(dirname "$f")"; cp "$out/$f" "$lane/game/$f"; fi; done < "$list"
      rm -rf "$lane/base"; mv "$lane/now" "$lane/base"
      [ "$bad" = 0 ] && echo "In step with the live tree ($(wc -l < "$list") files came in)." || { echo "Settle the conflict markers in your copy, then go on."; exit 1; }
      exit 0
    fi
    [ "$bad" = 0 ] || { echo "Nothing was landed. Run: tools/lane.sh sync $name"; exit 1; }
    # Typecheck the merged result in a third copy before the live tree sees it.
    if grep -qE '\.tsx?$' "$list"; then
      try="$lane/try"; rm -rf "$try"; mkdir -p "$try"; copy "$live" "$try/game"; ln -s "$live/node_modules" "$try/game/node_modules"; ln -s "$live/.cache" "$try/game/.cache"
      (cd "$try/game" && node_modules/.bin/tsc --noEmit -p . > ../before.txt 2>&1) || true
      while read -r k f; do if [ "$k" = D ]; then rm -f "$try/game/$f"; else mkdir -p "$try/game/$(dirname "$f")"; cp "$out/$f" "$try/game/$f"; fi; done < "$list"
      (cd "$try/game" && node_modules/.bin/tsc --noEmit -p . > ../after.txt 2>&1) || true
      strip() { sed -E 's/\([0-9]+,[0-9]+\)//' "$1" | sort -u; }
      new="$(comm -13 <(strip "$try/before.txt") <(strip "$try/after.txt") || true)"
      rm -rf "$try"
      [ -z "$new" ] || { echo "Nothing was landed: these errors are new."; echo "$new" | head -20; exit 1; }
    fi
    while read -r k f; do if [ "$k" = D ]; then rm -f "$live/$f"; else mkdir -p "$live/$(dirname "$f")"; cp "$out/$f" "$live/$f.landing" && mv -f "$live/$f.landing" "$live/$f"; fi; done < "$list"
    # What has landed is the new common ground.
    while read -r k f; do if [ "$k" = D ]; then rm -f "$lane/base/$f"; else mkdir -p "$lane/base/$(dirname "$f")"; cp "$lane/game/$f" "$lane/base/$f"; fi; done < "$list"
    echo "Landed $(wc -l < "$list") files."; cat "$list" ;;
  close) rm -rf "$lane"; echo "Closed $name." ;;
  *) sed -n '2,9p' "${BASH_SOURCE[0]}"; exit 2 ;;
esac
