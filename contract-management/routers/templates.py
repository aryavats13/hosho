from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from database import execute_query, execute_one, execute_write, new_id, now
from routers.auth import get_current_user

router = APIRouter()


class TemplateCreate(BaseModel):
    name: str
    type: str
    description: Optional[str] = None
    content: Optional[str] = ""


class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    type: Optional[str] = None
    description: Optional[str] = None
    content: Optional[str] = None


@router.get("")
async def list_templates(current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        """SELECT t.*, u.full_name AS created_by_name, u2.full_name AS approved_by_name
        FROM contract_templates t
        LEFT JOIN users u ON t.created_by = u.id
        LEFT JOIN users u2 ON t.approved_by = u2.id
        ORDER BY t.updated_at DESC"""
    )
    return {"success": True, "data": rows}


@router.post("", status_code=201)
async def create_template(body: TemplateCreate, current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["contract_manager", "legal", "sales_rep"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    tid = new_id()
    await execute_write(
        "INSERT INTO contract_templates (id,name,type,description,content,is_approved,created_by,approved_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        tid, body.name, body.type, body.description, body.content, 0, current_user["id"], None, now(), now(),
    )
    tmpl = await execute_one("SELECT * FROM contract_templates WHERE id = ?", tid)
    return {"success": True, "data": tmpl}


@router.get("/{template_id}")
async def get_template(template_id: str, current_user: dict = Depends(get_current_user)):
    tmpl = await execute_one(
        """SELECT t.*, u.full_name AS created_by_name, u2.full_name AS approved_by_name
        FROM contract_templates t
        LEFT JOIN users u ON t.created_by = u.id
        LEFT JOIN users u2 ON t.approved_by = u2.id
        WHERE t.id = ?""",
        template_id,
    )
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    return {"success": True, "data": tmpl}


@router.put("/{template_id}")
async def update_template(
    template_id: str, body: TemplateUpdate, current_user: dict = Depends(get_current_user)
):
    tmpl = await execute_one("SELECT * FROM contract_templates WHERE id = ?", template_id)
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")

    updates: dict = {}
    for field in ["name", "type", "description", "content"]:
        val = getattr(body, field)
        if val is not None:
            updates[field] = val
    if updates:
        updates["updated_at"] = now()
        if "content" in updates:
            updates["is_approved"] = 0
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        await execute_write(
            f"UPDATE contract_templates SET {set_clause} WHERE id = ?", *updates.values(), template_id
        )
    updated = await execute_one("SELECT * FROM contract_templates WHERE id = ?", template_id)
    return {"success": True, "data": updated}


@router.delete("/{template_id}", status_code=204)
async def delete_template(template_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "contract_manager":
        raise HTTPException(status_code=403, detail="Only contract managers can delete templates")
    await execute_write("DELETE FROM contract_templates WHERE id = ?", template_id)


@router.post("/{template_id}/approve")
async def approve_template(template_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["legal", "contract_manager"]:
        raise HTTPException(status_code=403, detail="Only legal or managers can approve templates")
    tmpl = await execute_one("SELECT * FROM contract_templates WHERE id = ?", template_id)
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    await execute_write(
        "UPDATE contract_templates SET is_approved = 1, approved_by = ?, updated_at = ? WHERE id = ?",
        current_user["id"], now(), template_id,
    )
    return {"success": True, "message": "Template approved"}
