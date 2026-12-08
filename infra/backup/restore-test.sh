#!/usr/bin/env bash
# Yedekten tek bir dosyayı GEÇİCİ bir klasöre çıkarır (canlı volume'a dokunmaz) ve SQLite ise açıp
# doğrular (integrity_check + tablo satır sayıları). Geri yükleme tatbikatı için.
#   restore-test.sh <volume> [dosya=dump.sqlite] [snapshot=latest]
#   ör: restore-test.sh gokturkfulser-wrapped_wrapped-data
set -euo pipefail

infra_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="${BACKUP_ENV_FILE:-$infra_dir/backup/.env}"
restic_image="restic/restic:0.18.1"
python_image="python:3.14-slim-trixie"
export MSYS_NO_PATHCONV=1

[[ $# -ge 1 ]] || { echo "Kullanım: $0 <volume> [dosya] [snapshot]" >&2; exit 2; }
volume="$1"
file="${2:-dump.sqlite}"
snapshot="${3:-latest}"
[[ "$volume" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] || { echo "HATA: geçersiz volume adı." >&2; exit 2; }
[[ "$file" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]*$ ]] || { echo "HATA: geçersiz dosya adı." >&2; exit 2; }
[[ -f "$env_file" ]] || { echo "HATA: $env_file yok (bkz. .env.example)." >&2; exit 1; }

docker_env_file="$env_file"
if command -v cygpath >/dev/null 2>&1; then
  docker_env_file="$(cygpath -m "$env_file")"
fi
local_volume="$(grep -E '^RESTIC_LOCAL_VOLUME=' "$env_file" | head -n1 | cut -d= -f2- | tr -d '"'"'"' \r' || true)"

target="$(mktemp -d "${TMPDIR:-/tmp}/restore-test.XXXXXX")"
# restic çıkardığı dosyaları root olarak yazar; deploy kullanıcısı silemez. Temizlik bu yüzden bir
# konteyner içinden yapılır (sudo gerekmez); hata/çıkış durumunda da çalışır.
cleanup() {
  local t="$target"
  if command -v cygpath >/dev/null 2>&1; then
    t="$(cygpath -m "$target")"
  fi
  docker run --rm --entrypoint rm -v "$t:/t" "$restic_image" -rf /t/volumes >/dev/null 2>&1 || true
  rm -rf "$target" 2>/dev/null || true
}
trap cleanup EXIT
mount_target="$target"
if command -v cygpath >/dev/null 2>&1; then
  mount_target="$(cygpath -m "$target")"
fi

args=(--rm --env-file "$docker_env_file" --hostname gokturkfulser-vps -v restic-cache:/root/.cache/restic)
if [[ -n "$local_volume" ]]; then
  args+=(-v "$local_volume:/repo" -e RESTIC_REPOSITORY=/repo)
fi

echo "Çıkarılıyor: /volumes/$volume/$file (snapshot '$snapshot') -> geçici klasör (canlı volume'a dokunulmaz)"
docker run "${args[@]}" -v "$mount_target:/restore" "$restic_image" \
  restore "$snapshot" --tag volumes --include "/volumes/$volume/$file" --target /restore
found="$target/volumes/$volume/$file"
[[ -s "$found" ]] || { echo "HATA: dosya yedekte yok ya da boş: $file" >&2; exit 1; }
echo "Çıkarıldı: $(stat -c %s "$found") bayt"

if [[ "$file" == *.sqlite || "$file" == *.db ]]; then
  docker run --rm -i -v "$mount_target/volumes/$volume:/r:ro" "$python_image" python -I - "$file" <<'PY'
import sqlite3
import sys

c = sqlite3.connect("file:/r/" + sys.argv[1] + "?mode=ro&immutable=1", uri=True)
print("integrity_check:", c.execute("PRAGMA integrity_check").fetchone()[0])
tablolar = c.execute("select name from sqlite_master where type='table' order by 1").fetchall()
for (t,) in tablolar:
    print(f"  {t}: {c.execute('select count(*) from ' + t).fetchone()[0]}")
PY
fi
echo "Tamam (geçici klasör silinir)."
