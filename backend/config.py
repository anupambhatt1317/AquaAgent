import logging
import os
from pathlib import Path
from typing import List


def _load_dotenv_file(env_path: Path) -> None:
    """Safely load key=value pairs from a .env file without overriding existing env vars."""
    if not env_path.exists() or not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, val = line.partition("=")
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except OSError:
        pass


BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
_load_dotenv_file(BASE_DIR / ".env")
_load_dotenv_file(PROJECT_ROOT / ".env")


class Settings:
    APP_NAME: str = "AquaAgent 2.0"
    APP_VERSION: str = "2.1.0"
    HOST: str = os.getenv("HOST", "127.0.0.1")
    PORT: int = int(os.getenv("PORT", "8000"))
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO").upper()

    # CORS configuration (defaults to permissive local dev origins; restrict in production via CORS_ORIGINS)
    _cors_raw: str = os.getenv("CORS_ORIGINS", "*")
    CORS_ORIGINS: List[str] = (
        ["*"]
        if _cors_raw.strip() == "*"
        else [o.strip() for o in _cors_raw.split(",") if o.strip()]
    )

    # Database
    DB_PATH: str = os.getenv("DB_PATH", str(BASE_DIR / "aquaagent.db"))

    # Image upload limits & privacy
    MAX_UPLOAD_MB: int = int(os.getenv("MAX_UPLOAD_MB", "8"))
    MAX_UPLOAD_BYTES: int = MAX_UPLOAD_MB * 1024 * 1024

    # Optional External Services (never returned to clients or logged)
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    IOT_INGEST_KEY: str = os.getenv("IOT_INGEST_KEY", "").strip()

    # Sensor heartbeat timeout in seconds before flagging SENSOR_DISCONNECTED
    SENSOR_TIMEOUT_SEC: float = float(os.getenv("SENSOR_TIMEOUT_SEC", "20.0"))


settings = Settings()


def setup_logging() -> logging.Logger:
    level = getattr(logging, settings.LOG_LEVEL, logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    logger = logging.getLogger("aquaagent")
    logger.setLevel(level)
    return logger


logger = setup_logging()
