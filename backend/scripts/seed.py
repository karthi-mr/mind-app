"""Create a demo user with one sample map. Safe to run more than once."""

import asyncio

from sqlalchemy import select

from app.db import SessionLocal
from app.models import Map, Sheet, User
from app.services.security import hash_password
from app.services.sheet_defaults import blank_sheet_content

DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = "demo-password"


async def main() -> None:
    async with SessionLocal() as session:
        if await session.scalar(select(User).where(User.email == DEMO_EMAIL)):
            print(f"{DEMO_EMAIL} already exists")
            return
        user = User(
            email=DEMO_EMAIL, password_hash=hash_password(DEMO_PASSWORD), display_name="Demo"
        )
        session.add(user)
        await session.flush()
        demo = Map(user_id=user.id, title="Welcome to MindForge")
        demo.sheets.append(
            Sheet(title="Sheet 1", position=0, content=blank_sheet_content("Welcome to MindForge"))
        )
        session.add(demo)
        await session.commit()
        print(f"created {DEMO_EMAIL} / {DEMO_PASSWORD}")


if __name__ == "__main__":
    asyncio.run(main())
