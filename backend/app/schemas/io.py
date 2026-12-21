from pydantic import BaseModel

from app.schemas.maps import MapOut


class ImportOut(BaseModel):
    map: MapOut
    # What the file had that couldn't be brought over, in plain words.
    skipped: list[str]
