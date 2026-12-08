import os
import tempfile

# Ayarlar app.main import edilirken okunur: testler ağ/worker kullanmaz, DB geçici klasörde.
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="wrapped-test-")
os.environ["POSTER_DIR"] = tempfile.mkdtemp(prefix="wrapped-posters-")
os.environ["WORKER_ENABLED"] = "false"
os.environ["SCRAPE_DELAY"] = "0"
os.environ["TMDB_API_KEY"] = ""

import pytest  # noqa: E402

from app import db  # noqa: E402


@pytest.fixture
def database(tmp_path):
    db.init_db(str(tmp_path))
    yield
    db.dispose()
