import aiosqlite
import bcrypt
import uuid
from datetime import datetime, timedelta, date

DB_PATH = "contract_management.db"


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def new_id() -> str:
    return str(uuid.uuid4())


def now() -> str:
    return datetime.utcnow().isoformat()


async def execute_query(sql: str, *params) -> list:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(sql, params) as cursor:
            rows = await cursor.fetchall()
            return [dict(row) for row in rows]


async def execute_one(sql: str, *params) -> dict | None:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(sql, params) as cursor:
            row = await cursor.fetchone()
            return dict(row) if row else None


async def execute_write(sql: str, *params):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(sql, params)
        await db.commit()


async def execute_many(sql: str, params_list: list):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executemany(sql, params_list)
        await db.commit()


SCHEMA = [
    """CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN (
            'contract_manager','sales_rep','legal','finance','account_manager','analyst'
        )),
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        company TEXT,
        industry TEXT,
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS contract_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        description TEXT,
        content TEXT NOT NULL DEFAULT '',
        is_approved INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL REFERENCES users(id),
        approved_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS clauses (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        content TEXT NOT NULL,
        category TEXT NOT NULL,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS contracts (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        type TEXT NOT NULL,
        template_id TEXT REFERENCES contract_templates(id),
        customer_id TEXT REFERENCES customers(id),
        status TEXT NOT NULL DEFAULT 'draft'
            CHECK(status IN ('draft','pending_approval','active','expired','terminated','renewed')),
        start_date TEXT,
        end_date TEXT,
        value REAL DEFAULT 0,
        payment_terms TEXT,
        commission_rate REAL DEFAULT 5.0,
        content TEXT NOT NULL DEFAULT '',
        risk_level TEXT DEFAULT 'low' CHECK(risk_level IN ('low','medium','high')),
        created_by TEXT NOT NULL REFERENCES users(id),
        assigned_sales_rep TEXT REFERENCES users(id),
        assigned_account_manager TEXT REFERENCES users(id),
        version INTEGER NOT NULL DEFAULT 1,
        renewal_notice_days INTEGER DEFAULT 30,
        is_invoiced INTEGER DEFAULT 0,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS contract_versions (
        id TEXT PRIMARY KEY,
        contract_id TEXT NOT NULL REFERENCES contracts(id),
        version_num INTEGER NOT NULL,
        content TEXT NOT NULL,
        changed_by TEXT NOT NULL REFERENCES users(id),
        change_note TEXT,
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS contract_approvals (
        id TEXT PRIMARY KEY,
        contract_id TEXT NOT NULL REFERENCES contracts(id),
        approver_id TEXT NOT NULL REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK(status IN ('pending','approved','rejected')),
        notes TEXT,
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS milestones (
        id TEXT PRIMARY KEY,
        contract_id TEXT NOT NULL REFERENCES contracts(id),
        title TEXT NOT NULL,
        description TEXT,
        due_date TEXT,
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK(status IN ('pending','in_progress','completed','overdue')),
        completed_at TEXT,
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS risk_assessments (
        id TEXT PRIMARY KEY,
        contract_id TEXT NOT NULL REFERENCES contracts(id),
        risk_level TEXT NOT NULL CHECK(risk_level IN ('low','medium','high','critical')),
        description TEXT NOT NULL,
        mitigation TEXT,
        assessed_by TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        contract_id TEXT REFERENCES contracts(id),
        type TEXT NOT NULL,
        message TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
    )""",
]


async def init_db():
    async with aiosqlite.connect(DB_PATH) as db:
        for stmt in SCHEMA:
            await db.execute(stmt)
        await db.commit()


async def seed_data():
    existing = await execute_one("SELECT COUNT(*) as cnt FROM users")
    if existing and existing["cnt"] > 0:
        return

    pw = hash_password("demo123")
    ts = now()
    d = date.today()

    # --- Users ---
    user_ids = {role: new_id() for role in [
        "contract_manager", "sales_rep", "legal", "finance", "account_manager", "analyst"
    ]}
    await execute_many(
        "INSERT INTO users (id,full_name,email,password_hash,role,created_at) VALUES (?,?,?,?,?,?)",
        [
            (user_ids["contract_manager"], "Alice Manager",  "manager@demo.com",  pw, "contract_manager",  ts),
            (user_ids["sales_rep"],        "Bob Sales",      "sales@demo.com",    pw, "sales_rep",         ts),
            (user_ids["legal"],            "Carol Legal",    "legal@demo.com",    pw, "legal",             ts),
            (user_ids["finance"],          "Dave Finance",   "finance@demo.com",  pw, "finance",           ts),
            (user_ids["account_manager"],  "Eve Account",    "account@demo.com",  pw, "account_manager",   ts),
            (user_ids["analyst"],          "Frank Analyst",  "analyst@demo.com",  pw, "analyst",           ts),
        ]
    )

    # --- Customers ---
    cust_ids = [new_id() for _ in range(4)]
    await execute_many(
        "INSERT INTO customers (id,name,email,phone,company,industry,created_at) VALUES (?,?,?,?,?,?,?)",
        [
            (cust_ids[0], "Acme Corporation",   "contact@acme.com",     "+1-555-0100", "Acme Corp",            "Technology",    ts),
            (cust_ids[1], "TechStart Inc",       "hello@techstart.io",   "+1-555-0200", "TechStart Inc",        "Software",      ts),
            (cust_ids[2], "Global Industries",   "info@globalind.com",   "+1-555-0300", "Global Industries Ltd","Manufacturing", ts),
            (cust_ids[3], "Local Business LLC",  "owner@localbiz.com",   "+1-555-0400", "Local Business LLC",   "Retail",        ts),
        ]
    )

    # --- Templates ---
    tmpl_ids = [new_id(), new_id(), new_id()]
    m = user_ids["contract_manager"]
    l = user_ids["legal"]
    s = user_ids["sales_rep"]
    await execute_many(
        "INSERT INTO contract_templates (id,name,type,description,content,is_approved,created_by,approved_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        [
            (tmpl_ids[0], "Standard Service Agreement", "Service",
             "General-purpose service contract template",
             "SERVICE AGREEMENT\n\nThis Service Agreement (\"Agreement\") is entered into between [COMPANY NAME] (\"Company\") and [CLIENT NAME] (\"Client\").\n\n1. SERVICES\nThe Company shall provide the services described in Schedule A attached hereto.\n\n2. PAYMENT TERMS\nClient agrees to pay the fees set forth in Schedule B within 30 days of invoice.\n\n3. TERM\nThis Agreement shall commence on [START DATE] and continue until [END DATE].\n\n4. CONFIDENTIALITY\nBoth parties agree to maintain confidentiality of all proprietary information.\n\n5. TERMINATION\nEither party may terminate this Agreement with 30 days written notice.",
             1, m, l, ts, ts),
            (tmpl_ids[1], "Non-Disclosure Agreement", "NDA",
             "Mutual NDA for protecting confidential information",
             "NON-DISCLOSURE AGREEMENT\n\nThis Non-Disclosure Agreement (\"NDA\") is made between [PARTY A] and [PARTY B].\n\n1. CONFIDENTIAL INFORMATION\nEach party may disclose Confidential Information to the other party.\n\n2. OBLIGATIONS\nEach party agrees to: (a) protect the confidentiality; (b) not disclose to third parties; (c) use only for authorized purposes.\n\n3. TERM\nThis NDA shall remain in effect for 2 years from the date of signing.\n\n4. RETURN OF INFORMATION\nUpon request, all confidential materials shall be returned or destroyed.",
             1, m, l, ts, ts),
            (tmpl_ids[2], "Software License Agreement", "License",
             "Software product licensing and usage rights",
             "SOFTWARE LICENSE AGREEMENT\n\nThis Software License Agreement grants [LICENSEE] a non-exclusive, non-transferable license.\n\n1. LICENSE GRANT\nLicensor grants Licensee a limited right to use the Software.\n\n2. RESTRICTIONS\nLicensee shall not: reverse engineer, sublicense, or transfer the Software.\n\n3. PAYMENT\nLicensee shall pay the license fees as set forth in Exhibit A.\n\n4. SUPPORT\nLicensor shall provide email support during business hours.",
             0, s, None, ts, ts),
        ]
    )

    # --- Clauses ---
    await execute_many(
        "INSERT INTO clauses (id,name,content,category,created_by,created_at) VALUES (?,?,?,?,?,?)",
        [
            (new_id(), "Force Majeure",
             "Neither party shall be liable for any failure or delay in performance due to circumstances beyond their reasonable control, including acts of God, war, terrorism, strikes, or government regulations.",
             "Liability", l, ts),
            (new_id(), "Confidentiality",
             "Both parties agree to maintain strict confidentiality of all proprietary and confidential information shared under this agreement and shall not disclose such information to any third party without prior written consent.",
             "Confidentiality", l, ts),
            (new_id(), "Limitation of Liability",
             "In no event shall either party's total cumulative liability exceed the total fees paid or payable under this agreement during the 12 months preceding the claim.",
             "Liability", l, ts),
            (new_id(), "Standard Payment Terms",
             "Payment is due within 30 days of invoice date. Late payments shall accrue interest at 1.5% per month. Client shall reimburse reasonable collection costs.",
             "Payment", m, ts),
            (new_id(), "Intellectual Property Rights",
             "All work product, deliverables, and inventions created exclusively for Client under this agreement shall be owned by Client upon full payment of all amounts due.",
             "IP", l, ts),
        ]
    )

    # --- Contracts ---
    c_ids = [new_id() for _ in range(8)]
    am = user_ids["account_manager"]
    sa = user_ids["sales_rep"]

    def dt(delta_days): return (d + timedelta(days=delta_days)).isoformat()
    def ago(delta_days): return (datetime.utcnow() - timedelta(days=delta_days)).isoformat()

    contracts = [
        (c_ids[0], "Acme Annual Service Contract",    "Service", tmpl_ids[0], cust_ids[0], "active",
         dt(-180), dt(185),  120000.0, "Monthly — $10,000/mo", 5.0,
         "Standard service agreement content for Acme Corporation.", "low",
         m, sa, am, 1, 30, 0, "Flagship customer — priority account", ts, ts),

        (c_ids[1], "TechStart Software License",       "License", tmpl_ids[2], cust_ids[1], "active",
         dt(-90),  dt(275),   45000.0, "Quarterly — $11,250/quarter", 7.0,
         "Software license agreement for TechStart platform.", "low",
         m, sa, am, 1, 30, 0, None, ts, ts),

        (c_ids[2], "Global Industries NDA",            "NDA",     tmpl_ids[1], cust_ids[2], "active",
         dt(-30),  dt(335),       0.0, "No payment — NDA only", 0.0,
         "Mutual NDA for ongoing partnership discussions.", "low",
         m, sa, None, 1, 30, 0, None, ts, ts),

        (c_ids[3], "Acme Support Contract",            "Support", tmpl_ids[0], cust_ids[0], "active",
         dt(-335), dt(20),    36000.0, "Monthly — $3,000/mo", 5.0,
         "Annual support and maintenance contract.", "medium",
         m, sa, am, 2, 30, 0, "Up for renewal — initiate discussions", ts, ts),

        (c_ids[4], "Local Business Consulting",        "Service", tmpl_ids[0], cust_ids[3], "active",
         dt(-350), dt(15),    18000.0, "Monthly — $1,500/mo", 6.0,
         "Business process consulting engagement.", "low",
         m, sa, am, 1, 30, 0, None, ts, ts),

        (c_ids[5], "TechStart Expansion Agreement",    "Service", tmpl_ids[0], cust_ids[1], "pending_approval",
         dt(30),   dt(395),  200000.0, "Annual — $200,000", 8.0,
         "Enterprise expansion — new product lines and SLA upgrade.", "high",
         m, sa, am, 1, 30, 0, "New enterprise deal — legal review required", ts, ts),

        (c_ids[6], "Global Industries Service MSA",    "MSA",     None,        cust_ids[2], "draft",
         None,     None,      75000.0, "TBD", 5.0,
         "Master Service Agreement currently in negotiation.", "medium",
         m, sa, None, 1, 30, 0, "In negotiation with client legal team", ts, ts),

        (c_ids[7], "Acme Legacy Contract 2023",        "Service", tmpl_ids[0], cust_ids[0], "expired",
         dt(-400), dt(-35),   80000.0, "Monthly — $6,667/mo", 5.0,
         "Previous service contract — now expired.", "low",
         m, sa, am, 3, 30, 1, "Expired — succeeded by new renewal", ts, ts),
    ]
    await execute_many(
        """INSERT INTO contracts (id,title,type,template_id,customer_id,status,start_date,end_date,value,
        payment_terms,commission_rate,content,risk_level,created_by,assigned_sales_rep,
        assigned_account_manager,version,renewal_notice_days,is_invoiced,notes,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        contracts
    )

    # --- Contract Versions ---
    await execute_many(
        "INSERT INTO contract_versions (id,contract_id,version_num,content,changed_by,change_note,created_at) VALUES (?,?,?,?,?,?,?)",
        [
            (new_id(), c_ids[0], 1, "Initial service agreement draft.",           m, "Initial version",              ago(180)),
            (new_id(), c_ids[3], 1, "Support contract v1 — standard terms.",      m, "Initial version",              ago(335)),
            (new_id(), c_ids[3], 2, "Support contract v2 — updated payment.",     m, "Updated payment schedule",     ago(200)),
            (new_id(), c_ids[7], 1, "Legacy contract v1.",                        m, "Initial version",              ago(400)),
            (new_id(), c_ids[7], 2, "Legacy contract v2 — rate adjustment.",      m, "Annual rate adjustment",       ago(300)),
            (new_id(), c_ids[7], 3, "Legacy contract v3 — final before expiry.",  m, "Final revision",               ago(100)),
        ]
    )

    # --- Approvals ---
    await execute_many(
        "INSERT INTO contract_approvals (id,contract_id,approver_id,status,notes,created_at) VALUES (?,?,?,?,?,?)",
        [(new_id(), c_ids[5], l, "pending", None, ts)]
    )

    # --- Milestones ---
    await execute_many(
        "INSERT INTO milestones (id,contract_id,title,description,due_date,status,completed_at,created_at) VALUES (?,?,?,?,?,?,?,?)",
        [
            (new_id(), c_ids[0], "Q1 Deliverables Review",   "Complete and review all Q1 service deliverables", dt(30),  "in_progress", None, ts),
            (new_id(), c_ids[0], "Mid-term Contract Review",  "6-month performance and scope review",            dt(5),   "pending",     None, ts),
            (new_id(), c_ids[1], "Initial Integration",       "Complete software integration and go-live",       dt(45),  "in_progress", None, ts),
            (new_id(), c_ids[1], "User Training Sessions",    "Complete all user training modules",              dt(60),  "pending",     None, ts),
            (new_id(), c_ids[4], "Final Consulting Report",   "Deliver final report and recommendations",        dt(10),  "in_progress", None, ts),
            (new_id(), c_ids[5], "Contract Kickoff Meeting",  "Initial project kickoff upon contract activation",dt(35),  "pending",     None, ts),
        ]
    )

    # --- Risk Assessments ---
    await execute_many(
        "INSERT INTO risk_assessments (id,contract_id,risk_level,description,mitigation,assessed_by,created_at) VALUES (?,?,?,?,?,?,?)",
        [
            (new_id(), c_ids[5], "high",
             "Large contract value with new, untested terms — potential payment default risk.",
             "Require 25% advance payment and bank guarantee before activation.", l, ts),
            (new_id(), c_ids[6], "medium",
             "Contract in negotiation — key terms (pricing, scope) not yet finalized.",
             "Complete legal review before any work commences. Set negotiation deadline.", l, ts),
            (new_id(), c_ids[3], "medium",
             "Contract expiring in 20 days — renewal not yet initiated.",
             "Initiate renewal discussions with client immediately. Prepare renewal proposal.", l, ts),
        ]
    )

    # --- Notifications ---
    all_uids = list(user_ids.values())
    notif_rows = []
    for uid in all_uids:
        notif_rows.append((new_id(), uid, c_ids[3], "expiry",
                           "Contract 'Acme Support Contract' expires in 20 days", 0, ts))
        notif_rows.append((new_id(), uid, c_ids[4], "expiry",
                           "Contract 'Local Business Consulting' expires in 15 days", 0, ts))

    notif_rows += [
        (new_id(), l, c_ids[5], "approval_request",
         "Contract 'TechStart Expansion Agreement' requires your legal review", 0, ts),
        (new_id(), m, c_ids[5], "status_change",
         "Contract 'TechStart Expansion Agreement' was submitted for approval", 0, ts),
        (new_id(), sa, c_ids[0], "commission",
         "Commission of $6,000 recorded for Acme Annual Service Contract", 1, ts),
        (new_id(), sa, c_ids[1], "commission",
         "Commission of $3,150 recorded for TechStart Software License", 1, ts),
    ]
    await execute_many(
        "INSERT INTO notifications (id,user_id,contract_id,type,message,is_read,created_at) VALUES (?,?,?,?,?,?,?)",
        notif_rows
    )


async def check_renewals():
    today_str = date.today().isoformat()
    future_str = (date.today() + timedelta(days=60)).isoformat()

    expiring = await execute_query(
        "SELECT * FROM contracts WHERE status = 'active' AND end_date BETWEEN ? AND ?",
        today_str, future_str
    )
    managers = await execute_query("SELECT id FROM users WHERE role = 'contract_manager'")

    for contract in expiring:
        existing = await execute_one(
            "SELECT id FROM notifications WHERE contract_id = ? AND type = 'renewal_check' LIMIT 1",
            contract["id"]
        )
        if not existing:
            days_left = (date.fromisoformat(contract["end_date"]) - date.today()).days
            msg = f"Contract '{contract['title']}' expires in {days_left} days — renewal required."
            for mgr in managers:
                await execute_write(
                    "INSERT INTO notifications (id,user_id,contract_id,type,message,is_read,created_at) VALUES (?,?,?,?,?,?,?)",
                    new_id(), mgr["id"], contract["id"], "renewal_check", msg, 0, now()
                )
