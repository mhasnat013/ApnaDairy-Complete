from dotenv import load_dotenv

load_dotenv()

"""ApnaDairy B2C API — FastAPI app factory."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router


class UnhandledErrorMiddleware:
    """Turn an escaping exception into a JSON 500 instead of letting it
    reach Starlette's server-error handler.

    Why this exists: an exception that escapes to the server-error handler
    bypasses CORSMiddleware, so the browser reports a CORS failure instead
    of the real error. A response produced by this middleware still flows
    outward through CORSMiddleware and therefore carries CORS headers.
    Registering @app.exception_handler(Exception) does NOT achieve this:
    Starlette routes Exception handlers to the server-error handler, which
    sits outside CORS. This middleware must be added BEFORE CORSMiddleware
    below: add_middleware inserts at the front of the stack, so a
    middleware added before CORSMiddleware ends up INSIDE it in the final
    stack (CORS outermost), and responses produced here flow outward
    through CORS.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        sent = False

        async def send_wrapper(message):
            nonlocal sent
            if message["type"] == "http.response.start":
                sent = True
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            if sent:
                raise
            response = JSONResponse(
                status_code=500, content={"detail": "Internal server error."}
            )
            await response(scope, receive, send)


def create_app() -> FastAPI:
    app = FastAPI(title="ApnaDairy B2C API", version="1.0.0")
    # Order matters: the error middleware is added first so that it ends
    # up inside CORSMiddleware (see UnhandledErrorMiddleware).
    app.add_middleware(UnhandledErrorMiddleware)
    # CORS: restricted to known ApnaDairy origins (production-safe).
    # The API authenticates via Authorization: Bearer <token>, not cookies,
    # so credentials are not needed.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "https://apna-dairy-complete.vercel.app",
            "https://apnadairy-psi.vercel.app",
            "https://apna-dairy-mobile-web.vercel.app",
            "https://apnadairy-web.vercel.app",
            "https://apnadairy-mobile-web.vercel.app",
            "http://localhost:5173",
            "http://localhost:8081",
        ],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(api_router, prefix="/api/v1")

    @app.get("/health", tags=["meta"])
    def health():
        return {"status": "ok"}

    return app


app = create_app()
