from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from database import execute_query, execute_one, execute_write, new_id, now, hash_password
from routers.auth import get_current_user

router = APIRouter()


class UserCreate(BaseModel):
    full_name: str
    email: str
    password: str
    role: str


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[str] = None


@router.get("")
async def list_users(current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        "SELECT id, full_name, email, role, created_at FROM users ORDER BY full_name"
    )
    return {"success": True, "data": rows}


@router.post("", status_code=201)
async def create_user(body: UserCreate, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "contract_manager":
        raise HTTPException(status_code=403, detail="Only contract managers can create users")
    existing = await execute_one("SELECT id FROM users WHERE email = ?", body.email.lower().strip())
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")
    uid = new_id()
    pw_hash = hash_password(body.password)
    await execute_write(
        "INSERT INTO users (id,full_name,email,password_hash,role,created_at) VALUES (?,?,?,?,?,?)",
        uid, body.full_name, body.email.lower().strip(), pw_hash, body.role, now(),
    )
    user = await execute_one(
        "SELECT id, full_name, email, role, created_at FROM users WHERE id = ?", uid
    )
    return {"success": True, "data": user}


@router.put("/{user_id}")
async def update_user(
    user_id: str, body: UserUpdate, current_user: dict = Depends(get_current_user)
):
    if current_user["role"] != "contract_manager" and current_user["id"] != user_id:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    updates: dict = {}
    if body.full_name:
        updates["full_name"] = body.full_name
    if body.role and current_user["role"] == "contract_manager":
        updates["role"] = body.role
    if updates:
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        await execute_write(f"UPDATE users SET {set_clause} WHERE id = ?", *updates.values(), user_id)
    user = await execute_one(
        "SELECT id, full_name, email, role, created_at FROM users WHERE id = ?", user_id
    )
    return {"success": True, "data": user}
