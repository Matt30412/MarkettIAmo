-- Le offerte valide solo con la carta fedeltà non escono mai da pacchetto_zona.
-- Eseguito dopo gli altri test da supabase/tests/esegui_test.sh.
\set ON_ERROR_STOP on

do $$
declare
  p jsonb;
  v_id bigint;
begin
  p := public.pacchetto_zona(40.7975, 14.0495, 10);
  v_id := (p -> 'offerte' -> 0 ->> 'id')::bigint;
  if v_id is null then
    raise exception 'FALLITO: nessuna offerta nel pacchetto da usare per il test';
  end if;

  update public.offerte set solo_con_carta = true where id = v_id;
  p := public.pacchetto_zona(40.7975, 14.0495, 10);
  if exists (select 1 from jsonb_array_elements(p -> 'offerte') x where (x ->> 'id')::bigint = v_id) then
    raise exception 'FALLITO: offerta solo con carta % presente in pacchetto_zona', v_id;
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'offerte') x where (x ->> 'solo_con_carta')::boolean) then
    raise exception 'FALLITO: pacchetto_zona contiene offerte con solo_con_carta = true';
  end if;

  if exists (
    select 1 from public.offerte o, public.negozi n
    where o.id = v_id and public.offerta_valida_in_negozio(o, n)
  ) then
    raise exception 'FALLITO: offerta solo con carta % valida in un negozio (registra_spesa la accetterebbe)', v_id;
  end if;

  update public.offerte set solo_con_carta = false where id = v_id;
  if not exists (
    select 1 from public.offerte o, public.negozi n
    where o.id = v_id and public.offerta_valida_in_negozio(o, n)
  ) then
    raise exception 'FALLITO: offerta % senza carta non più valida in nessun negozio', v_id;
  end if;
  raise notice 'OK C1: offerte solo con carta fedeltà escluse da pacchetto_zona e dalle spese';
end $$;
