from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from database import execute_query, execute_one, execute_write, new_id, now
from routers.auth import get_current_user

router = APIRouter()


class CustomerCreate(BaseModel):
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    company: Optional[str] = None
    industry: Optional[str] = None


class CustomerUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    company: Optional[str] = None
    industry: Optional[str] = None


@router.get("")
async def list_customers(current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        """SELECT cu.*,
            COUNT(c.id) AS contract_count,
            SUM(CASE WHEN c.status = 'active' THEN 1 ELSE 0 END) AS active_contracts,
            SUM(CASE WHEN c.status = 'active' THEN c.value ELSE 0 END) AS total_active_value
        FROM customers cu
        LEFT JOIN contracts c ON c.customer_id = cu.id
        GROUP BY cu.id
        ORDER BY cu.name"""
    )
    return {"success": True, "data": rows}


@router.post("", status_code=201)
async def create_customer(body: CustomerCreate, current_user: dict = Depends(get_current_user)):
    cid = new_id()
    await execute_write(
        "INSERT INTO customers (id,name,email,phone,company,industry,created_at) VALUES (?,?,?,?,?,?,?)",
        cid, body.name, body.email, body.phone, body.company, body.industry, now(),
    )
    customer = await execute_one("SELECT * FROM customers WHERE id = ?", cid)
    return {"success": True, "data": customer}


@router.get("/{customer_id}")
async def get_customer(customer_id: str, current_user: dict = Depends(get_current_user)):
    customer = await execute_one("SELECT * FROM customers WHERE id = ?", customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    contracts = await execute_query(
        "SELECT * FROM contracts WHERE customer_id = ? ORDER BY updated_at DESC", customer_id
    )
    return {"success": True, "data": {**customer, "contracts": contracts}}


@router.put("/{customer_id}")
async def update_customer(
    customer_id: str, body: CustomerUpdate, current_user: dict = Depends(get_current_user)
):
    customer = await execute_one("SELECT * FROM customers WHERE id = ?", customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    updates: dict = {}
    for field in ["name", "email", "phone", "company", "industry"]:
        val = getattr(body, field)
        if val is not None:
            updates[field] = val
    if updates:
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        await execute_write(
            f"UPDATE customers SET {set_clause} WHERE id = ?", *updates.values(), customer_id
        )
    updated = await execute_one("SELECT * FROM customers WHERE id = ?", customer_id)
    return {"success": True, "data": updated}
