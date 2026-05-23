import asyncio
import threading
import webbrowser
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from database import init_db, seed_data, check_renewals
from routers import auth, contracts, templates, clauses, notifications, customers, reports, users as users_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    await seed_data()
    task = asyncio.create_task(_renewal_loop())
    yield
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


app = FastAPI(title="Contract Management System", version="1.0.0", lifespan=lifespan)

app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

app.include_router(auth.router,             prefix="/api/auth",          tags=["Auth"])
app.include_router(users_router.router,     prefix="/api/users",         tags=["Users"])
app.include_router(customers.router,        prefix="/api/customers",     tags=["Customers"])
app.include_router(templates.router,        prefix="/api/templates",     tags=["Templates"])
app.include_router(clauses.router,          prefix="/api/clauses",       tags=["Clauses"])
app.include_router(contracts.router,        prefix="/api/contracts",     tags=["Contracts"])
app.include_router(notifications.router,    prefix="/api/notifications", tags=["Notifications"])
app.include_router(reports.router,          prefix="/api/reports",       tags=["Reports"])

app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/{full_path:path}", include_in_schema=False)
async def spa_fallback(full_path: str = ""):
    return FileResponse("static/index.html")


async def _renewal_loop():
    while True:
        await asyncio.sleep(3600)
        try:
            await check_renewals()
        except Exception:
            pass


if __name__ == "__main__":
    import uvicorn

    def _open_browser():
        import time
        time.sleep(1.5)
        webbrowser.open("http://localhost:8000")

    threading.Thread(target=_open_browser, daemon=True).start()
    print("\n  Contract Management System — Hosho Digital")
    print("  http://localhost:8000")
    print("  Login: manager@demo.com / demo123\n")
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
