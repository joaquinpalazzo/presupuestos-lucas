from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import uuid
import logging
import bcrypt
import jwt
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Literal

from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response, status
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, ConfigDict


# ---------------- DB ----------------
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# ---------------- Auth helpers ----------------
JWT_ALGORITHM = "HS256"


def get_jwt_secret() -> str:
    return os.environ["JWT_SECRET"]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def create_access_token(user_id: str, email: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(hours=8),
        "type": "access",
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
        "type": "refresh",
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, access: str, refresh: str) -> None:
    response.set_cookie("access_token", access, httponly=True, secure=True, samesite="none", max_age=8 * 3600, path="/")
    response.set_cookie("refresh_token", refresh, httponly=True, secure=True, samesite="none", max_age=7 * 24 * 3600, path="/")


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="No autenticado")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Token inválido")
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
        if not user:
            raise HTTPException(status_code=401, detail="Usuario no encontrado")
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Sesión expirada")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Token inválido")


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Se requieren permisos de administrador")
    return user


# ---------------- Models ----------------
class UserPublic(BaseModel):
    id: str
    email: EmailStr
    name: str
    role: Literal["admin", "user"]
    created_at: str


class LoginInput(BaseModel):
    email: EmailStr
    password: str


class RegisterInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str
    role: Literal["admin", "user"] = "user"


class ChangePasswordInput(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6)


class AdminResetPasswordInput(BaseModel):
    new_password: str = Field(min_length=6)


class ClientIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    empresa: str
    cuit: str
    direccion: str
    telefono: str
    email: Optional[str] = ""


class ClientOut(ClientIn):
    id: str
    created_at: str


class QuoteItem(BaseModel):
    description: str
    quantity: float
    unit_price: float


class DiscountInfo(BaseModel):
    percentage: float = 0
    reason: str = ""


class QuoteIn(BaseModel):
    client_id: str
    items: List[QuoteItem]
    discount: DiscountInfo = Field(default_factory=DiscountInfo)
    notes: Optional[str] = ""


class QuoteStatusUpdate(BaseModel):
    status: Literal["pendiente", "aceptado", "rechazado", "no_realizado"]


class PublicResponseInput(BaseModel):
    action: Literal["accept", "reject"]
    responder_name: Optional[str] = ""


# ---------------- Helpers ----------------
def compute_totals(items: List[dict], discount_pct: float):
    subtotal = sum(i["quantity"] * i["unit_price"] for i in items)
    discount_amount = round(subtotal * (discount_pct or 0) / 100, 2)
    total = round(subtotal - discount_amount, 2)
    return round(subtotal, 2), discount_amount, total


async def next_quote_number() -> str:
    counter = await db.counters.find_one_and_update(
        {"_id": "quote_number"},
        {"$inc": {"seq": 1}},
        upsert=True,
        return_document=True,
    )
    # After upsert with return_document=True, may return None on first insert in some drivers
    if not counter or "seq" not in counter:
        counter = await db.counters.find_one({"_id": "quote_number"})
    seq = counter["seq"] if counter else 1
    return f"PRES-{seq:04d}"


async def get_client(client_id: str):
    return await db.clients.find_one({"id": client_id}, {"_id": 0})


# ---------------- App + Router ----------------
app = FastAPI(title="LUVA Presupuestos API")
api = APIRouter(prefix="/api")


@api.get("/")
async def root():
    return {"service": "luva-quotes", "status": "ok"}


# ---- Auth endpoints ----
@api.post("/auth/login")
async def login(payload: LoginInput, response: Response):
    email = payload.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Credenciales inválidas")
    access = create_access_token(user["id"], user["email"])
    refresh = create_refresh_token(user["id"])
    set_auth_cookies(response, access, refresh)
    user.pop("_id", None)
    user.pop("password_hash", None)
    return user


@api.post("/auth/logout")
async def logout(response: Response, _: dict = Depends(get_current_user)):
    clear_auth_cookies(response)
    return {"ok": True}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user


@api.post("/auth/refresh")
async def refresh_token(request: Request, response: Response):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(status_code=401, detail="No refresh token")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Token inválido")
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
        if not user:
            raise HTTPException(status_code=401, detail="Usuario no encontrado")
        access = create_access_token(user["id"], user["email"])
        response.set_cookie("access_token", access, httponly=True, secure=True, samesite="none", max_age=8 * 3600, path="/")
        return {"ok": True}
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Token inválido")


@api.post("/auth/change-password")
async def change_password(payload: ChangePasswordInput, user: dict = Depends(get_current_user)):
    stored = await db.users.find_one({"id": user["id"]})
    if not stored or not verify_password(payload.current_password, stored["password_hash"]):
        raise HTTPException(status_code=401, detail="Contraseña actual incorrecta")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=400, detail="La nueva contraseña debe ser distinta a la actual")
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"password_hash": hash_password(payload.new_password)}},
    )
    return {"ok": True}


# ---- Users (admin) ----
@api.get("/users")
async def list_users(_: dict = Depends(require_admin)):
    users = await db.users.find({}, {"_id": 0, "password_hash": 0}).to_list(500)
    return users


@api.post("/users")
async def create_user(payload: RegisterInput, _: dict = Depends(require_admin)):
    email = payload.email.lower().strip()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Ese email ya está registrado")
    doc = {
        "id": str(uuid.uuid4()),
        "email": email,
        "name": payload.name,
        "role": payload.role,
        "password_hash": hash_password(payload.password),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(doc)
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return doc


@api.delete("/users/{user_id}")
async def delete_user(user_id: str, current: dict = Depends(require_admin)):
    if user_id == current["id"]:
        raise HTTPException(status_code=400, detail="No podés eliminar tu propio usuario")
    result = await db.users.delete_one({"id": user_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return {"ok": True}


@api.post("/users/{user_id}/reset-password")
async def admin_reset_password(user_id: str, payload: AdminResetPasswordInput, _: dict = Depends(require_admin)):
    result = await db.users.update_one(
        {"id": user_id},
        {"$set": {"password_hash": hash_password(payload.new_password)}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return {"ok": True}


# ---- Clients ----
@api.get("/clients")
async def list_clients(_: dict = Depends(get_current_user)):
    items = await db.clients.find({}, {"_id": 0}).sort("empresa", 1).to_list(1000)
    return items


@api.post("/clients")
async def create_client(payload: ClientIn, _: dict = Depends(get_current_user)):
    doc = payload.model_dump()
    doc["id"] = str(uuid.uuid4())
    doc["created_at"] = datetime.now(timezone.utc).isoformat()
    await db.clients.insert_one(doc.copy())
    doc.pop("_id", None)
    return doc


@api.put("/clients/{client_id}")
async def update_client(client_id: str, payload: ClientIn, _: dict = Depends(get_current_user)):
    update = payload.model_dump()
    result = await db.clients.update_one({"id": client_id}, {"$set": update})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Cliente no encontrado")
    return await get_client(client_id)


@api.delete("/clients/{client_id}")
async def delete_client(client_id: str, _: dict = Depends(get_current_user)):
    result = await db.clients.delete_one({"id": client_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Cliente no encontrado")
    return {"ok": True}


# ---- Quotes ----
async def hydrate_quote(q: dict):
    client = await get_client(q["client_id"])
    q["client"] = client
    return q


@api.get("/quotes")
async def list_quotes(_: dict = Depends(get_current_user)):
    quotes = await db.quotes.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    for q in quotes:
        await hydrate_quote(q)
    return quotes


@api.get("/quotes/{quote_id}")
async def get_quote(quote_id: str, _: dict = Depends(get_current_user)):
    q = await db.quotes.find_one({"id": quote_id}, {"_id": 0})
    if not q:
        raise HTTPException(status_code=404, detail="Presupuesto no encontrado")
    # Back-compat: ensure existing quotes have a public_token
    if not q.get("public_token"):
        token = str(uuid.uuid4())
        await db.quotes.update_one({"id": quote_id}, {"$set": {"public_token": token}})
        q["public_token"] = token
    await hydrate_quote(q)
    return q


@api.post("/quotes")
async def create_quote(payload: QuoteIn, user: dict = Depends(get_current_user)):
    client_doc = await get_client(payload.client_id)
    if not client_doc:
        raise HTTPException(status_code=400, detail="Cliente inválido")
    items = [i.model_dump() for i in payload.items]
    subtotal, disc_amount, total = compute_totals(items, payload.discount.percentage)
    doc = {
        "id": str(uuid.uuid4()),
        "number": await next_quote_number(),
        "public_token": str(uuid.uuid4()),
        "public_response": None,
        "client_id": payload.client_id,
        "items": items,
        "discount": payload.discount.model_dump(),
        "notes": payload.notes or "",
        "subtotal": subtotal,
        "discount_amount": disc_amount,
        "total": total,
        "status": "pendiente",
        "created_by": {"id": user["id"], "name": user["name"]},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.quotes.insert_one(doc.copy())
    doc.pop("_id", None)
    await hydrate_quote(doc)
    return doc


@api.put("/quotes/{quote_id}")
async def update_quote(quote_id: str, payload: QuoteIn, _: dict = Depends(get_current_user)):
    existing = await db.quotes.find_one({"id": quote_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Presupuesto no encontrado")
    client_doc = await get_client(payload.client_id)
    if not client_doc:
        raise HTTPException(status_code=400, detail="Cliente inválido")
    items = [i.model_dump() for i in payload.items]
    subtotal, disc_amount, total = compute_totals(items, payload.discount.percentage)
    update = {
        "client_id": payload.client_id,
        "items": items,
        "discount": payload.discount.model_dump(),
        "notes": payload.notes or "",
        "subtotal": subtotal,
        "discount_amount": disc_amount,
        "total": total,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.quotes.update_one({"id": quote_id}, {"$set": update})
    updated = await db.quotes.find_one({"id": quote_id}, {"_id": 0})
    await hydrate_quote(updated)
    return updated


@api.patch("/quotes/{quote_id}/status")
async def update_quote_status(quote_id: str, payload: QuoteStatusUpdate, _: dict = Depends(get_current_user)):
    result = await db.quotes.update_one(
        {"id": quote_id},
        {"$set": {"status": payload.status, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Presupuesto no encontrado")
    updated = await db.quotes.find_one({"id": quote_id}, {"_id": 0})
    await hydrate_quote(updated)
    return updated


@api.delete("/quotes/{quote_id}")
async def delete_quote(quote_id: str, _: dict = Depends(get_current_user)):
    result = await db.quotes.delete_one({"id": quote_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Presupuesto no encontrado")
    return {"ok": True}


@api.post("/quotes/{quote_id}/duplicate")
async def duplicate_quote(quote_id: str, user: dict = Depends(get_current_user)):
    src = await db.quotes.find_one({"id": quote_id}, {"_id": 0})
    if not src:
        raise HTTPException(status_code=404, detail="Presupuesto no encontrado")
    now = datetime.now(timezone.utc).isoformat()
    new_doc = {
        "id": str(uuid.uuid4()),
        "number": await next_quote_number(),
        "public_token": str(uuid.uuid4()),
        "public_response": None,
        "client_id": src["client_id"],
        "items": src.get("items", []),
        "discount": src.get("discount", {"percentage": 0, "reason": ""}),
        "notes": src.get("notes", ""),
        "subtotal": src.get("subtotal", 0),
        "discount_amount": src.get("discount_amount", 0),
        "total": src.get("total", 0),
        "status": "pendiente",
        "created_by": {"id": user["id"], "name": user["name"]},
        "created_at": now,
        "updated_at": now,
    }
    await db.quotes.insert_one(new_doc.copy())
    new_doc.pop("_id", None)
    await hydrate_quote(new_doc)
    return new_doc


# ---- Public (no auth) quote view + response ----
def _company_info():
    return {
        "name": os.environ.get("COMPANY_NAME", "LUVA"),
        "cuit": os.environ.get("COMPANY_CUIT", ""),
        "address": os.environ.get("COMPANY_ADDRESS", ""),
        "phone": os.environ.get("COMPANY_PHONE", ""),
        "email": os.environ.get("COMPANY_EMAIL", ""),
    }


@api.get("/public/quotes/{token}")
async def public_get_quote(token: str):
    q = await db.quotes.find_one({"public_token": token}, {"_id": 0})
    if not q:
        raise HTTPException(status_code=404, detail="Presupuesto no encontrado")
    await hydrate_quote(q)
    return {"quote": q, "company": _company_info()}


@api.post("/public/quotes/{token}/respond")
async def public_respond_quote(token: str, payload: PublicResponseInput):
    q = await db.quotes.find_one({"public_token": token}, {"_id": 0})
    if not q:
        raise HTTPException(status_code=404, detail="Presupuesto no encontrado")
    if q.get("public_response"):
        raise HTTPException(status_code=400, detail="Este presupuesto ya fue respondido")
    new_status = "aceptado" if payload.action == "accept" else "rechazado"
    response_info = {
        "action": payload.action,
        "responder_name": (payload.responder_name or "").strip(),
        "responded_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.quotes.update_one(
        {"public_token": token},
        {"$set": {
            "status": new_status,
            "public_response": response_info,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    updated = await db.quotes.find_one({"public_token": token}, {"_id": 0})
    await hydrate_quote(updated)
    return {"quote": updated, "company": _company_info()}


# ---- Company info ----
@api.get("/company")
async def get_company(_: dict = Depends(get_current_user)):
    return _company_info()


# ---------------- Startup ----------------
app.include_router(api)

_frontend_url = os.environ.get("FRONTEND_URL", "http://localhost:3000")
_cors_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", _frontend_url).split(",") if o.strip()]
if _frontend_url not in _cors_origins:
    _cors_origins.append(_frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("luva")


@app.on_event("startup")
async def on_startup():
    await db.users.create_index("email", unique=True)
    await db.clients.create_index("empresa")
    await db.quotes.create_index("number", unique=True, sparse=True)
    await db.quotes.create_index("public_token", unique=True, sparse=True)

    admin_email = os.environ.get("ADMIN_EMAIL", "admin@luva.com.ar").lower()
    admin_password = os.environ.get("ADMIN_PASSWORD", "Admin1234!")
    force_reset = os.environ.get("ADMIN_FORCE_PASSWORD_RESET", "").lower() in ("1", "true", "yes")

    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({
            "id": str(uuid.uuid4()),
            "email": admin_email,
            "name": "Administrador",
            "role": "admin",
            "password_hash": hash_password(admin_password),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        logger.info("Seed admin creado: %s", admin_email)
    elif force_reset:
        # Solo se reescribe la clave si el operador lo pide explícitamente via env
        await db.users.update_one(
            {"email": admin_email},
            {"$set": {"password_hash": hash_password(admin_password), "role": "admin"}},
        )
        logger.warning("Admin password reset forzado desde env para %s", admin_email)


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
