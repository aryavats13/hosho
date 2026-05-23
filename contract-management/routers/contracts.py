from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from database import execute_many, execute_one, execute_query, execute_write, new_id, now
from routers.auth import get_current_user

router = APIRouter()


class ContractCreate(BaseModel):
    title: str
    type: str
    template_id: Optional[str] = None
    customer_id: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    value: Optional[float] = 0
    payment_terms: Optional[str] = None
    commission_rate: Optional[float] = 5.0
    content: Optional[str] = ""
    risk_level: Optional[str] = "low"
    assigned_sales_rep: Optional[str] = None
    assigned_account_manager: Optional[str] = None
    renewal_notice_days: Optional[int] = 30
    notes: Optional[str] = None


class ContractUpdate(BaseModel):
    title: Optional[str] = None
    type: Optional[str] = None
    customer_id: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    value: Optional[float] = None
    payment_terms: Optional[str] = None
    commission_rate: Optional[float] = None
    content: Optional[str] = None
    risk_level: Optional[str] = None
    assigned_sales_rep: Optional[str] = None
    assigned_account_manager: Optional[str] = None
    renewal_notice_days: Optional[int] = None
    notes: Optional[str] = None
    change_note: Optional[str] = None


class ApprovalAction(BaseModel):
    status: str
    notes: Optional[str] = None


class MilestoneCreate(BaseModel):
    title: str
    description: Optional[str] = None
    due_date: Optional[str] = None
    status: Optional[str] = "pending"


class RiskCreate(BaseModel):
    risk_level: str
    description: str
    mitigation: Optional[str] = None


_CONTRACT_SELECT = """
    SELECT c.*,
           cu.name  AS customer_name,
           u1.full_name AS sales_rep_name,
           u2.full_name AS account_manager_name,
           u3.full_name AS created_by_name
    FROM contracts c
    LEFT JOIN customers cu ON c.customer_id = cu.id
    LEFT JOIN users u1 ON c.assigned_sales_rep = u1.id
    LEFT JOIN users u2 ON c.assigned_account_manager = u2.id
    LEFT JOIN users u3 ON c.created_by = u3.id
"""


@router.get("")
async def list_contracts(
    status: Optional[str] = None,
    customer_id: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: dict = Depends(get_current_user),
):
    conditions = ["1=1"]
    params: list = []

    if current_user["role"] == "sales_rep":
        conditions.append("c.assigned_sales_rep = ?")
        params.append(current_user["id"])
    elif current_user["role"] == "account_manager":
        conditions.append("(c.assigned_account_manager = ? OR c.status = 'active')")
        params.append(current_user["id"])

    if status:
        conditions.append("c.status = ?")
        params.append(status)
    if customer_id:
        conditions.append("c.customer_id = ?")
        params.append(customer_id)
    if search:
        conditions.append("(c.title LIKE ? OR cu.name LIKE ?)")
        params += [f"%{search}%", f"%{search}%"]

    where = " AND ".join(conditions)
    rows = await execute_query(
        f"{_CONTRACT_SELECT} WHERE {where} ORDER BY c.updated_at DESC LIMIT ? OFFSET ?",
        *params, limit, offset,
    )
    total = await execute_one(
        f"SELECT COUNT(*) AS cnt FROM contracts c LEFT JOIN customers cu ON c.customer_id = cu.id WHERE {where}",
        *params,
    )
    return {"success": True, "data": rows, "total": total["cnt"] if total else 0}


@router.post("", status_code=201)
async def create_contract(body: ContractCreate, current_user: dict = Depends(get_current_user)):
    cid = new_id()
    content = body.content or ""
    if body.template_id and not content:
        tmpl = await execute_one("SELECT content FROM contract_templates WHERE id = ?", body.template_id)
        if tmpl:
            content = tmpl["content"]

    await execute_write(
        """INSERT INTO contracts (id,title,type,template_id,customer_id,status,start_date,end_date,value,
        payment_terms,commission_rate,content,risk_level,created_by,assigned_sales_rep,
        assigned_account_manager,version,renewal_notice_days,is_invoiced,notes,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        cid, body.title, body.type, body.template_id, body.customer_id, "draft",
        body.start_date, body.end_date, body.value, body.payment_terms, body.commission_rate,
        content, body.risk_level, current_user["id"], body.assigned_sales_rep,
        body.assigned_account_manager, 1, body.renewal_notice_days, 0, body.notes, now(), now(),
    )
    await execute_write(
        "INSERT INTO contract_versions (id,contract_id,version_num,content,changed_by,change_note,created_at) VALUES (?,?,?,?,?,?,?)",
        new_id(), cid, 1, content, current_user["id"], "Initial version", now(),
    )
    contract = await execute_one(f"{_CONTRACT_SELECT} WHERE c.id = ?", cid)
    return {"success": True, "data": contract}


@router.get("/milestones/{milestone_id}")
async def get_milestone(milestone_id: str, current_user: dict = Depends(get_current_user)):
    ms = await execute_one("SELECT * FROM milestones WHERE id = ?", milestone_id)
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found")
    return {"success": True, "data": ms}


@router.put("/milestones/{milestone_id}")
async def update_milestone(milestone_id: str, body: dict, current_user: dict = Depends(get_current_user)):
    ms = await execute_one("SELECT * FROM milestones WHERE id = ?", milestone_id)
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found")
    updates: dict = {}
    for field in ["title", "description", "due_date", "status"]:
        if field in body:
            updates[field] = body[field]
    if body.get("status") == "completed" and ms["status"] != "completed":
        updates["completed_at"] = now()
    if updates:
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        await execute_write(f"UPDATE milestones SET {set_clause} WHERE id = ?", *updates.values(), milestone_id)
    updated = await execute_one("SELECT * FROM milestones WHERE id = ?", milestone_id)
    return {"success": True, "data": updated}


@router.get("/{contract_id}")
async def get_contract(contract_id: str, current_user: dict = Depends(get_current_user)):
    contract = await execute_one(f"{_CONTRACT_SELECT} WHERE c.id = ?", contract_id)
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    return {"success": True, "data": contract}


@router.put("/{contract_id}")
async def update_contract(
    contract_id: str, body: ContractUpdate, current_user: dict = Depends(get_current_user)
):
    contract = await execute_one("SELECT * FROM contracts WHERE id = ?", contract_id)
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    if contract["status"] == "active" and current_user["role"] not in ["contract_manager", "legal"]:
        raise HTTPException(status_code=403, detail="Only managers can modify active contracts")

    updates: dict = {}
    for field in ["title", "type", "customer_id", "start_date", "end_date", "value",
                  "payment_terms", "commission_rate", "risk_level", "assigned_sales_rep",
                  "assigned_account_manager", "renewal_notice_days", "notes"]:
        val = getattr(body, field)
        if val is not None:
            updates[field] = val

    if body.content is not None and body.content != contract["content"]:
        updates["content"] = body.content
        new_ver = contract["version"] + 1
        updates["version"] = new_ver
        await execute_write(
            "INSERT INTO contract_versions (id,contract_id,version_num,content,changed_by,change_note,created_at) VALUES (?,?,?,?,?,?,?)",
            new_id(), contract_id, new_ver, body.content, current_user["id"],
            body.change_note or f"Updated to version {new_ver}", now(),
        )

    if updates:
        updates["updated_at"] = now()
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        await execute_write(f"UPDATE contracts SET {set_clause} WHERE id = ?", *updates.values(), contract_id)

    updated = await execute_one(f"{_CONTRACT_SELECT} WHERE c.id = ?", contract_id)
    return {"success": True, "data": updated}


@router.delete("/{contract_id}", status_code=204)
async def delete_contract(contract_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "contract_manager":
        raise HTTPException(status_code=403, detail="Only contract managers can delete contracts")
    contract = await execute_one("SELECT * FROM contracts WHERE id = ?", contract_id)
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    if contract["status"] == "active":
        raise HTTPException(status_code=400, detail="Cannot delete an active contract")
    await execute_write("DELETE FROM contracts WHERE id = ?", contract_id)


@router.get("/{contract_id}/versions")
async def get_versions(contract_id: str, current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        """SELECT cv.*, u.full_name AS changed_by_name
        FROM contract_versions cv
        LEFT JOIN users u ON cv.changed_by = u.id
        WHERE cv.contract_id = ? ORDER BY cv.version_num DESC""",
        contract_id,
    )
    return {"success": True, "data": rows}


@router.post("/{contract_id}/submit")
async def submit_for_approval(contract_id: str, current_user: dict = Depends(get_current_user)):
    contract = await execute_one("SELECT * FROM contracts WHERE id = ?", contract_id)
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    if contract["status"] != "draft":
        raise HTTPException(status_code=400, detail="Only draft contracts can be submitted")

    await execute_write(
        "UPDATE contracts SET status = 'pending_approval', updated_at = ? WHERE id = ?", now(), contract_id
    )
    legal_users = await execute_query("SELECT id FROM users WHERE role = 'legal'")
    for u in legal_users:
        await execute_write(
            "INSERT INTO contract_approvals (id,contract_id,approver_id,status,notes,created_at) VALUES (?,?,?,?,?,?)",
            new_id(), contract_id, u["id"], "pending", None, now(),
        )
        await execute_write(
            "INSERT INTO notifications (id,user_id,contract_id,type,message,is_read,created_at) VALUES (?,?,?,?,?,?,?)",
            new_id(), u["id"], contract_id, "approval_request",
            f"Contract '{contract['title']}' requires your legal review", 0, now(),
        )
    return {"success": True, "message": "Submitted for approval"}


@router.post("/{contract_id}/approve")
async def approve_contract(
    contract_id: str, body: ApprovalAction, current_user: dict = Depends(get_current_user)
):
    if current_user["role"] not in ["legal", "contract_manager"]:
        raise HTTPException(status_code=403, detail="Only legal or managers can approve contracts")
    contract = await execute_one("SELECT * FROM contracts WHERE id = ?", contract_id)
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")
    if body.status not in ["approved", "rejected"]:
        raise HTTPException(status_code=400, detail="Status must be 'approved' or 'rejected'")

    await execute_write(
        "UPDATE contract_approvals SET status = ?, notes = ? WHERE contract_id = ? AND approver_id = ?",
        body.status, body.notes, contract_id, current_user["id"],
    )
    new_status = "active" if body.status == "approved" else "draft"
    await execute_write(
        "UPDATE contracts SET status = ?, updated_at = ? WHERE id = ?", new_status, now(), contract_id
    )
    await execute_write(
        "INSERT INTO notifications (id,user_id,contract_id,type,message,is_read,created_at) VALUES (?,?,?,?,?,?,?)",
        new_id(), contract["created_by"], contract_id, "approval_result",
        f"Contract '{contract['title']}' has been {body.status} by legal", 0, now(),
    )
    return {"success": True, "message": f"Contract {body.status}"}


@router.post("/{contract_id}/activate")
async def activate_contract(contract_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] != "contract_manager":
        raise HTTPException(status_code=403, detail="Only contract managers can activate contracts")
    await execute_write(
        "UPDATE contracts SET status = 'active', updated_at = ? WHERE id = ?", now(), contract_id
    )
    return {"success": True, "message": "Contract activated"}


@router.post("/{contract_id}/terminate")
async def terminate_contract(contract_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["contract_manager", "legal"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    await execute_write(
        "UPDATE contracts SET status = 'terminated', updated_at = ? WHERE id = ?", now(), contract_id
    )
    return {"success": True, "message": "Contract terminated"}


@router.post("/{contract_id}/renew")
async def renew_contract(contract_id: str, current_user: dict = Depends(get_current_user)):
    contract = await execute_one("SELECT * FROM contracts WHERE id = ?", contract_id)
    if not contract:
        raise HTTPException(status_code=404, detail="Contract not found")

    new_cid = new_id()
    today = date.today()
    if contract["start_date"] and contract["end_date"]:
        orig_start = date.fromisoformat(contract["start_date"])
        orig_end = date.fromisoformat(contract["end_date"])
        duration = max((orig_end - orig_start).days, 365)
    else:
        duration = 365
    new_start = today.isoformat()
    new_end = (today + timedelta(days=duration)).isoformat()

    await execute_write(
        """INSERT INTO contracts (id,title,type,template_id,customer_id,status,start_date,end_date,value,
        payment_terms,commission_rate,content,risk_level,created_by,assigned_sales_rep,
        assigned_account_manager,version,renewal_notice_days,is_invoiced,notes,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        new_cid, f"{contract['title']} (Renewal)", contract["type"], contract["template_id"],
        contract["customer_id"], "draft", new_start, new_end, contract["value"],
        contract["payment_terms"], contract["commission_rate"], contract["content"],
        contract["risk_level"], current_user["id"], contract["assigned_sales_rep"],
        contract["assigned_account_manager"], 1, contract["renewal_notice_days"], 0,
        f"Renewal of: {contract['title']}", now(), now(),
    )
    await execute_write(
        "UPDATE contracts SET status = 'renewed', updated_at = ? WHERE id = ?", now(), contract_id
    )
    new_contract = await execute_one(f"{_CONTRACT_SELECT} WHERE c.id = ?", new_cid)
    return {"success": True, "data": new_contract, "message": "Renewal contract created as draft"}


@router.post("/{contract_id}/invoice")
async def mark_invoiced(contract_id: str, current_user: dict = Depends(get_current_user)):
    if current_user["role"] not in ["finance", "contract_manager"]:
        raise HTTPException(status_code=403, detail="Only finance team can manage invoicing")
    await execute_write(
        "UPDATE contracts SET is_invoiced = 1, updated_at = ? WHERE id = ?", now(), contract_id
    )
    return {"success": True, "message": "Contract marked as invoiced"}


# --- Milestones ---

@router.get("/{contract_id}/milestones")
async def get_milestones(contract_id: str, current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        "SELECT * FROM milestones WHERE contract_id = ? ORDER BY due_date ASC", contract_id
    )
    return {"success": True, "data": rows}


@router.post("/{contract_id}/milestones", status_code=201)
async def create_milestone(
    contract_id: str, body: MilestoneCreate, current_user: dict = Depends(get_current_user)
):
    mid = new_id()
    await execute_write(
        "INSERT INTO milestones (id,contract_id,title,description,due_date,status,completed_at,created_at) VALUES (?,?,?,?,?,?,?,?)",
        mid, contract_id, body.title, body.description, body.due_date, body.status, None, now(),
    )
    ms = await execute_one("SELECT * FROM milestones WHERE id = ?", mid)
    return {"success": True, "data": ms}


# --- Risks ---

@router.get("/{contract_id}/risks")
async def get_risks(contract_id: str, current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        """SELECT r.*, u.full_name AS assessed_by_name
        FROM risk_assessments r
        LEFT JOIN users u ON r.assessed_by = u.id
        WHERE r.contract_id = ? ORDER BY r.created_at DESC""",
        contract_id,
    )
    return {"success": True, "data": rows}


@router.post("/{contract_id}/risks", status_code=201)
async def create_risk(
    contract_id: str, body: RiskCreate, current_user: dict = Depends(get_current_user)
):
    rid = new_id()
    await execute_write(
        "INSERT INTO risk_assessments (id,contract_id,risk_level,description,mitigation,assessed_by,created_at) VALUES (?,?,?,?,?,?,?)",
        rid, contract_id, body.risk_level, body.description, body.mitigation, current_user["id"], now(),
    )
    await execute_write(
        "UPDATE contracts SET risk_level = ?, updated_at = ? WHERE id = ?",
        body.risk_level, now(), contract_id,
    )
    risk = await execute_one("SELECT * FROM risk_assessments WHERE id = ?", rid)
    return {"success": True, "data": risk}
