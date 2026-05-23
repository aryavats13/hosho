from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from database import execute_query, execute_one, execute_write, new_id, now
from routers.auth import get_current_user

router = APIRouter()


class ClauseCreate(BaseModel):
    name: str
    content: str
    category: str


class ClauseUpdate(BaseModel):
    name: Optional[str] = None
    content: Optional[str] = None
    category: Optional[str] = None


@router.get("")
async def list_clauses(current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        """SELECT c.*, u.full_name AS created_by_name
        FROM clauses c
        LEFT JOIN users u ON c.created_by = u.id
        ORDER BY c.category, c.name"""
    )
    return {"success": True, "data": rows}


@router.post("", status_code=201)
async def create_clause(body: ClauseCreate, current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["legal", "contract_manager"]:
        raise HTTPException(status_code=403, detail="Only legal team or managers can create clauses")
    cid = new_id()
    await execute_write(
        "INSERT INTO clauses (id,name,content,category,created_by,created_at) VALUES (?,?,?,?,?,?)",
        cid, body.name, body.content, body.category, current_user["id"], now(),
    )
    clause = await execute_one("SELECT * FROM clauses WHERE id = ?", cid)
    return {"success": True, "data": clause}


@router.put("/{clause_id}")
async def update_clause(
    clause_id: str, body: ClauseUpdate, current_user: dict = Depends(get_current_user)
):
    if current_user["role"] not in ["legal", "contract_manager"]:
        raise HTTPException(status_code=403, detail="Only legal team or managers can update clauses")
    clause = await execute_one("SELECT * FROM clauses WHERE id = ?", clause_id)
    if not clause:
        raise HTTPException(status_code=404, detail="Clause not found")
    updates: dict = {}
    for field in ["name", "content", "category"]:
        val = getattr(body, field)
        if val is not None:
            updates[field] = val
    if updates:
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        await execute_write(f"UPDATE clauses SET {set_clause} WHERE id = ?", *updates.values(), clause_id)
    updated = await execute_one("SELECT * FROM clauses WHERE id = ?", clause_id)
    return {"success": True, "data": updated}


@router.delete("/{clause_id}", status_code=204)
async def delete_clause(clause_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["legal", "contract_manager"]:
        raise HTTPException(status_code=403, detail="Only legal team or managers can delete clauses")
    await execute_write("DELETE FROM clauses WHERE id = ?", clause_id)
