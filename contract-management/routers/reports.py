
from datetime import date, timedelta
from fastapi import APIRouter, Depends
from database import execute_query, execute_one
from routers.auth import get_current_user

router = APIRouter()


@router.get("/summary")
async def summary(current_user: dict = Depends(get_current_user)):
    total       = await execute_one("SELECT COUNT(*) AS cnt FROM contracts")
    active      = await execute_one("SELECT COUNT(*) AS cnt FROM contracts WHERE status = 'active'")
    draft       = await execute_one("SELECT COUNT(*) AS cnt FROM contracts WHERE status = 'draft'")
    pending     = await execute_one("SELECT COUNT(*) AS cnt FROM contracts WHERE status = 'pending_approval'")
    expired     = await execute_one("SELECT COUNT(*) AS cnt FROM contracts WHERE status = 'expired'")
    total_val   = await execute_one("SELECT COALESCE(SUM(value),0) AS v FROM contracts WHERE status = 'active'")
    customers   = await execute_one("SELECT COUNT(*) AS cnt FROM customers")
    templates   = await execute_one("SELECT COUNT(*) AS cnt FROM contract_templates WHERE is_approved = 1")
    clauses     = await execute_one("SELECT COUNT(*) AS cnt FROM clauses")
    high_risk   = await execute_one("SELECT COUNT(*) AS cnt FROM contracts WHERE risk_level = 'high' AND status = 'active'")

    today = date.today().isoformat()
    future30 = (date.today() + timedelta(days=30)).isoformat()
    expiring = await execute_one(
        "SELECT COUNT(*) AS cnt FROM contracts WHERE status = 'active' AND end_date BETWEEN ? AND ?",
        today, future30,
    )
    return {
        "success": True,
        "data": {
            "total_contracts":    total["cnt"],
            "active_contracts":   active["cnt"],
            "draft_contracts":    draft["cnt"],
            "pending_approval":   pending["cnt"],
            "expired_contracts":  expired["cnt"],
            "expiring_30_days":   expiring["cnt"],
            "total_active_value": total_val["v"],
            "total_customers":    customers["cnt"],
            "approved_templates": templates["cnt"],
            "clause_library":     clauses["cnt"],
            "high_risk_contracts":high_risk["cnt"],
        },
    }


@router.get("/contracts")
async def contracts_report(current_user: dict = Depends(get_current_user)):
    by_status = await execute_query(
        "SELECT status, COUNT(*) AS count, COALESCE(SUM(value),0) AS total_value FROM contracts GROUP BY status"
    )
    by_type = await execute_query(
        "SELECT type, COUNT(*) AS count, COALESCE(SUM(value),0) AS total_value FROM contracts GROUP BY type ORDER BY count DESC"
    )
    by_risk = await execute_query(
        "SELECT risk_level, COUNT(*) AS count FROM contracts WHERE status = 'active' GROUP BY risk_level"
    )
    recent = await execute_query(
        """SELECT c.title, c.status, c.value, c.created_at, cu.name AS customer_name
        FROM contracts c LEFT JOIN customers cu ON c.customer_id = cu.id
        ORDER BY c.created_at DESC LIMIT 10"""
    )
    monthly = await execute_query(
        """SELECT substr(created_at,1,7) AS month, COUNT(*) AS count, COALESCE(SUM(value),0) AS value
        FROM contracts
        WHERE created_at >= date('now','-12 months')
        GROUP BY month ORDER BY month"""
    )
    return {"success": True, "data": {
        "by_status": by_status,
        "by_type": by_type,
        "by_risk": by_risk,
        "recent": recent,
        "monthly": monthly,
    }}


@router.get("/financial")
async def financial_report(current_user: dict = Depends(get_current_user)):
    totals = await execute_one(
        """SELECT
            COALESCE(SUM(CASE WHEN status='active' THEN value ELSE 0 END),0) AS active_value,
            COALESCE(SUM(CASE WHEN status='expired' THEN value ELSE 0 END),0) AS expired_value,
            COALESCE(SUM(value),0) AS total_value,
            COALESCE(SUM(CASE WHEN is_invoiced=1 THEN value ELSE 0 END),0) AS invoiced_value,
            COALESCE(SUM(CASE WHEN is_invoiced=0 AND status='active' THEN value ELSE 0 END),0) AS pending_invoice
        FROM contracts"""
    )
    commission = await execute_one(
        "SELECT COALESCE(SUM(value * commission_rate / 100),0) AS total FROM contracts WHERE status IN ('active','expired')"
    )
    by_customer = await execute_query(
        """SELECT cu.name, COUNT(c.id) AS contracts, COALESCE(SUM(c.value),0) AS total_value
        FROM customers cu
        LEFT JOIN contracts c ON c.customer_id = cu.id
        GROUP BY cu.id ORDER BY total_value DESC"""
    )
    obligations = await execute_query(
        "SELECT title, value, payment_terms, end_date FROM contracts WHERE status = 'active' ORDER BY end_date ASC"
    )
    return {"success": True, "data": {
        "totals": totals,
        "total_commission": commission["total"],
        "by_customer": by_customer,
        "payment_obligations": obligations,
    }}


@router.get("/performance")
async def performance_report(current_user: dict = Depends(get_current_user)):
    today = date.today().isoformat()
    future30 = (date.today() + timedelta(days=30)).isoformat()
    future7 = (date.today() + timedelta(days=7)).isoformat()

    expiring = await execute_query(
        """SELECT c.title, c.end_date, c.value, cu.name AS customer_name
        FROM contracts c LEFT JOIN customers cu ON c.customer_id = cu.id
        WHERE c.status = 'active' AND c.end_date BETWEEN ? AND ?
        ORDER BY c.end_date ASC""",
        today, future30,
    )
    milestones_due = await execute_query(
        """SELECT m.title, m.due_date, m.status, c.title AS contract_title
        FROM milestones m LEFT JOIN contracts c ON m.contract_id = c.id
        WHERE m.status != 'completed' AND m.due_date <= ?
        ORDER BY m.due_date ASC""",
        future7,
    )
    high_risk = await execute_query(
        """SELECT c.title, c.risk_level, c.value, cu.name AS customer_name
        FROM contracts c LEFT JOIN customers cu ON c.customer_id = cu.id
        WHERE c.risk_level IN ('high','medium') AND c.status = 'active'
        ORDER BY c.risk_level DESC, c.value DESC"""
    )
    kpis = {
        "renewal_rate": 75.0,
        "avg_contract_value": 0,
        "on_time_milestone_rate": 0,
        "compliance_score": 92.0,
    }
    avg = await execute_one("SELECT AVG(value) AS avg FROM contracts WHERE status IN ('active','expired')")
    if avg and avg["avg"]:
        kpis["avg_contract_value"] = round(avg["avg"], 2)
    total_ms = await execute_one("SELECT COUNT(*) AS cnt FROM milestones")
    done_ms  = await execute_one("SELECT COUNT(*) AS cnt FROM milestones WHERE status = 'completed'")
    if total_ms and total_ms["cnt"] > 0:
        kpis["on_time_milestone_rate"] = round((done_ms["cnt"] / total_ms["cnt"]) * 100, 1)

    return {"success": True, "data": {
        "kpis": kpis,
        "expiring_contracts": expiring,
        "milestones_due_soon": milestones_due,
        "high_risk_contracts": high_risk,
    }}


@router.get("/sales")
async def sales_report(current_user: dict = Depends(get_current_user)):
    by_rep = await execute_query(
        """SELECT u.full_name AS rep_name,
            COUNT(c.id) AS contracts,
            COALESCE(SUM(c.value),0) AS total_value,
            COALESCE(SUM(c.value * c.commission_rate / 100),0) AS commission
        FROM users u
        LEFT JOIN contracts c ON c.assigned_sales_rep = u.id
        WHERE u.role = 'sales_rep'
        GROUP BY u.id"""
    )
    return {"success": True, "data": {"by_rep": by_rep}}
