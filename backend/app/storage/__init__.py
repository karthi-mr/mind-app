from functools import lru_cache

from app.config import get_settings
from app.storage.base import LocalStorage, StorageBackend

__all__ = ["LocalStorage", "StorageBackend", "get_storage"]


@lru_cache
def get_storage() -> StorageBackend:
    """The configured upload storage. Tests override this dependency with a temp dir."""
    return LocalStorage(get_settings().upload_dir)
