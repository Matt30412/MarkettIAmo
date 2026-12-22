import pytest
from pydantic import ValidationError

from pipeline.modelli import RigaLetta, VolantinoScoperto

FONTE = "https://crai.it/negozi-e-volantini/6240-crai-extra-flli-scotto"


@pytest.mark.parametrize("campi", [{"url_fonte": "http://crai.it/v"}, {"url_pdf": "http://crai.it/v.pdf"}])
def test_i_link_devono_essere_https(campi):
    with pytest.raises(ValidationError):
        VolantinoScoperto(**({"catena_id": "crai", "url_fonte": FONTE} | campi))


def test_volantino_senza_pdf_ammesso():
    assert VolantinoScoperto(catena_id="crai", url_fonte=FONTE).url_pdf is None


@pytest.mark.parametrize("campi", [{"prezzo": "0"}, {"prezzo": "-1"}, {"confidenza": 1.5}, {"riquadro": [1, 2]}])
def test_riga_letta_rifiuta_valori_impossibili(campi):
    with pytest.raises(ValidationError):
        RigaLetta(**({"nome": "Pasta", "prezzo": "1.29"} | campi))
