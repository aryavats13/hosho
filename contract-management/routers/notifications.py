from fastapi import APIRouter, Depends
from database import execute_query, execute_write, execute_one, now
from routers.auth import get_current_user

router = APIRouter()


@router.get("")
async def list_notifications(current_user: dict = Depends(get_current_user)):
    rows = await execute_query(
        """SELECT n.*, c.title AS contract_title
        FROM notifications n
        LEFT JOIN contracts c ON n.contract_id = c.id
        WHERE n.user_id = ?
        ORDER BY n.created_at DESC
        LIMIT 50""",
        current_user["id"],
    )
    unread = sum(1 for r in rows if not r["is_read"])
    return {"success": True, "data": rows, "unread": unread}


@router.put("/{notification_id}/read")
async def mark_read(notification_id: str, current_user: dict = Depends(get_current_user)):
    await execute_write(
        "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
        notification_id, current_user["id"],
    )
    return {"success": True}


@router.put("/read-all/all")
async def mark_all_read(current_user: dict = Depends(get_current_user)):
    await execute_write(
        "UPDATE notifications SET is_read = 1 WHERE user_id = ?", current_user["id"]
    )
    return {"success": True}
