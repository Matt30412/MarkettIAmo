import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Prodotto } from '../lib/types';

interface ProductSelectorProps {
  prodotti: Prodotto[];
  value: number | null;
  onChange: (prodottoId: number | null) => void;
  label?: string;
  compact?: boolean;
}

export function formatProdottoLabel(p: Prodotto): string {
  return [p.marca, p.nome, p.formato].filter(Boolean).join(' · ');
}

export function ProductSelector({
  prodotti,
  value,
  onChange,
  label = 'Prodotto catalogo (prodotti)',
  compact = false,
}: ProductSelectorProps) {
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => prodotti.find((p) => p.id === value) ?? null,
    [prodotti, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return prodotti.slice(0, 40);
    return prodotti
      .filter((p) => {
        const hay = `${p.marca ?? ''} ${p.nome} ${p.formato} ${p.ean ?? ''} ${p.id}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 40);
  }, [prodotti, query]);

  return (
    <div className={compact ? 'product-selector compact' : 'product-selector'}>
      {label && <label className="field-label">{label}</label>}
      <div className="search-input-wrap">
        <Search size={14} className="search-icon" />
        <input
          type="text"
          className="input input-sm"
          placeholder="Cerca per marca, nome, formato o EAN..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="icon-clear"
            onClick={() => setQuery('')}
            aria-label="Pulisci ricerca"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <select
        className="input"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">-- Seleziona prodotto dal catalogo --</option>
        {selected && !filtered.some((p) => p.id === selected.id) && (
          <option value={selected.id}>
            #{selected.id} · {formatProdottoLabel(selected)}
          </option>
        )}
        {filtered.map((p) => (
          <option key={p.id} value={p.id}>
            #{p.id} · {formatProdottoLabel(p)}
            {p.gruppo ? ` [${p.gruppo.nome}]` : ''}
          </option>
        ))}
      </select>

      {selected && (
        <div className="selected-product-meta">
          Abbinato a <strong>#{selected.id}</strong> — {formatProdottoLabel(selected)}
          {selected.ean ? ` · EAN ${selected.ean}` : ''}
        </div>
      )}
    </div>
  );
}
