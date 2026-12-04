import os
import sys

# Garante que o diretório raiz e `backend/` estejam no PYTHONPATH na Vercel
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.join(ROOT_DIR, "backend")
for path in (ROOT_DIR, BACKEND_DIR):
    if path not in sys.path:
        sys.path.insert(0, path)

from backend.main import app as fastapi_app  # noqa: E402


class StripApiPrefixMiddleware:
    """Remove o prefixo `/api` na Vercel para manter as rotas idênticas ao Docker."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            path = scope.get("path", "")
            if path.startswith("/api/"):
                scope = dict(scope, path=path[4:])
            elif path == "/api":
                scope = dict(scope, path="/")
        await self.app(scope, receive, send)


app = StripApiPrefixMiddleware(fastapi_app)
