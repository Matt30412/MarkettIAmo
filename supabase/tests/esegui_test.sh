#!/usr/bin/env bash
# Esegue migrazione + dati iniziali + test su un Postgres locale temporaneo (serve PostGIS).
# Uso: supabase/tests/esegui_test.sh
set -euo pipefail
QUI="$(cd "$(dirname "$0")" && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DIR="$(mktemp -d)"
PORTA="${PG_PORT:-54329}"
trap '"$BIN/pg_ctl" -D "$DIR" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
"$BIN/initdb" -D "$DIR" -U postgres -A trust >/dev/null
"$BIN/pg_ctl" -D "$DIR" -o "-p $PORTA -k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
PSQL=(psql -h "$DIR" -p "$PORTA" -U postgres -d postgres -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f "$QUI/stub_supabase.sql"
for f in "$QUI"/../migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f "$QUI/../seed.sql"
"${PSQL[@]}" -f "$QUI/test_schema.sql"
