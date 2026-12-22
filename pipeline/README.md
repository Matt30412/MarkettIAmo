# Pipeline dei volantini

Python 3.12+. Legge i volantini dai **siti ufficiali delle catene** (mai dagli aggregatori), li trasforma in righe verificate su 3 livelli e le salva su Supabase per la revisione e pubblicazione (vedi `ARCHITETTURA.md` §5).

## Installazione

```bash
cd pipeline
python -m venv .venv && . .venv/bin/activate
pip install -e '.[dev]'
# Per il rendering PDF locale (pypdfium2 + pdfplumber):
pip install -e '.[pdf,dev]'
pytest -v
```

## Comandi CLI

```bash
# Stato delle fonti ufficiali di tutte le catene dell'area pilota
python -m pipeline connettori

# Scoperta negozi e volantini ufficiali (es. Crai entro 10 km da Monte di Procida)
python -m pipeline negozi crai
python -m pipeline scopri crai

# Estrazione multi-provider + verifica incrociata da un PDF locale
python -m pipeline estrai volantino.pdf --provider qwen-vl --verificatore glm-vl

# Avanzamento macchina a stati su Supabase (richiede SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY)
python -m pipeline tick --provider qwen-vl --verificatore glm-vl
```

## Provider di estrazione supportati

| Provider | Endpoint / Default | Chiave API (env) |
| --- | --- | --- |
| `qwen-vl` | DashScope / SiliconFlow / OpenRouter (`Qwen/Qwen2.5-VL-72B-Instruct`) | `DASHSCOPE_API_KEY`, `SILICONFLOW_API_KEY`, `OPENROUTER_API_KEY` |
| `deepseek` | SiliconFlow / DeepSeek (`deepseek-ai/DeepSeek-VL2`, `deepseek-chat`) | `DEEPSEEK_API_KEY`, `SILICONFLOW_API_KEY` |
| `glm-vl` | Zhipu AI / SiliconFlow (`zai-org/GLM-4.5V`, `glm-4v-flash`) | `ZHIPU_API_KEY`, `SILICONFLOW_API_KEY` |
| `gemini-flash` | Gemini OpenAI-compat (`gemini-2.5-flash`) | `GEMINI_API_KEY`, `GOOGLE_API_KEY` |
| `locale` | vLLM / Ollama / SGLang (`http://localhost:8000/v1`) | opzionale (`LOCAL_LLM_API_KEY`) |
| `mineru` | Adapter `opendatalab/MinerU` (JSON/Markdown o HTTP `/file_parse`) | — |

## Moduli

| Modulo | Cosa fa | Stato |
| --- | --- | --- |
| `modelli.py` | Modelli Pydantic (`RigaLetta`, `PaginaRenderizzata`, `RisultatoEstrazione`, `EsitoVerificaIncrociata`, `RigaVerificata`) | Pronto |
| `normalizza.py` | `"6 x 1,5 l"` → `9 l`, testo normalizzato per gli alias | Pronto |
| `pdf_renderer.py` | Rendering PNG pagine con `pypdfium2`, SHA-256 e testo nativo con `pdfplumber` | Pronto |
| `estrattori/` | Client OpenAI-compatible multi-provider + adapter MinerU + parser JSON resiliente | Pronto |
| `controlli.py` | Regole automatiche (prezzo unitario, sconto, date, plausibilità prezzo, formato, cross-check `testo_pdf`) | Pronto |
| `verifica.py` | Verifica a 3 livelli con secondo modello verificatore su check falliti o `confidenza < 0.85` | Pronto |
| `supabase_client.py` | Client HTTPX sincrono verso PostgREST e Storage privato `volantini` | Pronto |
| `stati.py` | Macchina a stati dei volantini | Pronto |
| `tick.py` | Un giro completo: scopre, scarica, legge, controlla. Più giri insieme non si pestano i piedi e quelli interrotti ripartono | Pronto |
| `connettori/base.py` | Regole comuni: host ufficiali, robots.txt, pause, download PDF in streaming con limite | Pronto |
| `connettori/crai.py` | Anagrafica negozi e link PDF ufficiali | Pronto (struttura verificata) |
| `connettori/pagina_ufficiale.py` | Connettore generico "pagina ufficiale con link ai PDF" + date di validità dal titolo | Pronto |
| `connettori/catene.py` | MD, Despar, Decò, Conad, DOK, Sisa, Sigma, Famila, Etè, Ennesi, Sole 365 | Da verificare con la rete: vedi `docs/connettori-area-pilota.md` |
