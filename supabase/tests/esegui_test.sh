#!/usr/bin/env bash
# Esegue migrazione + dati iniziali + test dei requisiti fissi su un Postgres con PostGIS.
#   - con DATABASE_URL impostata usa quel database (deve essere vuoto; es. container postgis in CI);
#   - altrimenti avvia un Postgres locale temporaneo (non come root; serve PostGIS installato).
# Uso: supabase/tests/esegui_test.sh
set -euo pipefail
QUI="$(cd "$(dirname "$0")" && pwd)"

if [[ -n "${DATABASE_URL:-}" ]]; then
  PSQL=(psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1)
else
  BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
  DIR="$(mktemp -d)"
  PORTA="${PG_PORT:-54329}"
  trap '"$BIN/pg_ctl" -D "$DIR" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
  "$BIN/initdb" -D "$DIR" -U postgres -A trust >/dev/null
  "$BIN/pg_ctl" -D "$DIR" -o "-p $PORTA -k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
  PSQL=(psql -h "$DIR" -p "$PORTA" -U postgres -d postgres -q -v ON_ERROR_STOP=1)
fi

"${PSQL[@]}" -f "$QUI/stub_supabase.sql"
for f in "$QUI"/../migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f "$QUI/../seed.sql"
"${PSQL[@]}" -f "$QUI/test_schema.sql"
"${PSQL[@]}" -f "$QUI/test_partner_e_admin.sql"
"${PSQL[@]}" -f "$QUI/test_spese_e_risparmio.sql"
"${PSQL[@]}" -f "$QUI/test_niente_carta_fedelta.sql"
"${PSQL[@]}" -f "$QUI/test_geolocalizzazione.sql"
