import os
import re
import math
from typing import TypedDict, List, Optional, Dict, Any
from uuid import UUID

from dotenv import load_dotenv
from langchain_openai import ChatOpenAI
from langgraph.graph import StateGraph, END

from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.models import Project, ProjectMember, ProjectRole, ProjectDocument, ProjectTextNote


load_dotenv()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

llm_router = ChatOpenAI(model=MODEL, temperature=0.0)
llm_general = ChatOpenAI(model=MODEL, temperature=0.3)

if not OPENAI_API_KEY:
    raise ValueError(
        "OPENAI_API_KEY is not set. Add it to your .env file as OPENAI_API_KEY=..."
    )

# ---------- GRAPH STATE ----------

class ChatState(TypedDict):
    # Conversation history in "USER: ..." / "ASSISTANT: ..." format
    messages: List[str]
    # Active project this chat is about (UUID as string)
    projectId: Optional[str]
    # who is asking
    userId: Optional[str]
    # their role in that project (e.g., "PROJECT_MANAGER")
    roleKey: Optional[str]
    # high-level intent (optional; not required by routing)
    intent: Optional[str]   # e.g. "GENERAL", "PORTFOLIO", "ACTIVITIES", "ANALYSIS", "PERMITS", "MEASUREMENT"


# Create LLM client (shared by all nodes)
llm = ChatOpenAI(
    model=MODEL,
    api_key=OPENAI_API_KEY,
)


# =====================================================================
# ---------- Construction Measurement Helper (feet/inches) ----------
# =====================================================================

def parse_feet_inches(text: str) -> Optional[float]:
    """
    Parse a construction-style length from text and return total inches.
    Supported examples:
        "9 ft 7 in"
        "9 feet 7 inches"
        "9' 7\""
        "10'"
        "14 in"
    """
    t = text.lower()

    # Handle patterns like: 9' 7"  or  9'7"
    combo = re.search(r"(\d+(?:\.\d+)?)\s*'\s*(\d+(?:\.\d+)?)\s*\"", t)
    if combo:
        feet = float(combo.group(1))
        inches = float(combo.group(2))
        return feet * 12 + inches

    # General feet / inches matches
    feet_match = re.search(r"(\d+(?:\.\d+)?)\s*(feet|foot|ft|')", t)
    inch_match = re.search(r"(\d+(?:\.\d+)?)\s*(inches|inch|in|\")", t)

    feet = float(feet_match.group(1)) if feet_match else 0.0
    inches = float(inch_match.group(1)) if inch_match else 0.0

    if feet == 0.0 and inches == 0.0:
        # Nothing found
        return None

    return feet * 12 + inches


def construction_measurement_node(state: ChatState) -> ChatState:
    """
    Node that acts as a construction-specific calculator for measurements.
    It looks at the last USER message, tries to parse a feet/inches value,
    and responds with a handy breakdown.
    """
    last = state["messages"][-1]
    # Strip "USER:" prefix if present
    if last.lower().startswith("user:"):
        text = last[5:].strip()
    else:
        text = last

    total_inches = parse_feet_inches(text)

    if total_inches is None:
        reply = (
            "I tried to treat that as a construction measurement, but couldn't parse it.\n"
            "Try something like:\n"
            " - 9 ft 7 in\n"
            " - 9' 7\"\n"
            " - 10 feet\n"
            " - 14 inches"
        )
    else:
        feet = int(total_inches // 12)
        inches = total_inches % 12
        feet_inches_str = f"{feet}' {inches:.2f}\""

        reply = (
            "Here's your construction measurement breakdown:\n"
            f" - Total inches: {total_inches:.2f} in\n"
            f" - Feet & inches: {feet_inches_str}\n"
        )

    new_messages = state["messages"] + [f"ASSISTANT: {reply}"]
    return {
        "messages": new_messages,
        "projectId": state.get("projectId"),
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": "MEASUREMENT",
    }


# =====================================================================
# ---------- Board-Foot Helper ----------
# =====================================================================

def parse_board_foot(text: str) -> Optional[dict]:
    """
    Parse a simple board-foot request.

    Expected patterns (examples):
        - "2x10x16"
        - "10 pieces of 2x6x12"
        - "calculate board feet for 20 boards 2x8x14"

    Interpretation:
        thickness (in) x width (in) x length (ft) [per board]
        board feet per board = (T * W * L) / 12
        total board feet = board feet per board * quantity
    """
    t = text.lower()

    # Find dimensions like 2x10x16
    dim_match = re.search(
        r"(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)", t
    )
    if not dim_match:
        return None

    thickness = float(dim_match.group(1))
    width = float(dim_match.group(2))
    length_feet = float(dim_match.group(3))

    # Find quantity (optional)
    qty_match = re.search(
        r"(\d+)\s*(pieces|piece|pcs|boards|planks|qty|quantity)", t
    )
    if qty_match:
        qty = int(qty_match.group(1))
    else:
        qty = 1

    bf_per_board = (thickness * width * length_feet) / 12.0
    total_bf = bf_per_board * qty

    return {
        "thickness": thickness,
        "width": width,
        "length_feet": length_feet,
        "quantity": qty,
        "bf_per_board": bf_per_board,
        "total_bf": total_bf,
    }


def board_foot_node(state: ChatState) -> ChatState:
    """
    Node that calculates board feet for dimensional lumber.
    """
    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        text = last[5:].strip()
    else:
        text = last

    parsed = parse_board_foot(text)

    if not parsed:
        reply = (
            "I tried to treat that as a board-foot calculation but couldn't parse it.\n"
            "Try something like:\n"
            " - 2x10x16\n"
            " - 10 boards of 2x6x12\n"
            " - calculate board feet for 20 pieces 2x8x14"
        )
    else:
        thickness = parsed["thickness"]
        width = parsed["width"]
        length_feet = parsed["length_feet"]
        quantity = parsed["quantity"]
        bf_per_board = parsed["bf_per_board"]
        total_bf = parsed["total_bf"]

        reply = (
            "Board-foot calculation:\n"
            f" - Dimensions per board: {thickness} in x {width} in x {length_feet} ft\n"
            f" - Quantity: {quantity}\n"
            f" - Board feet per board: {bf_per_board:.2f} bf\n"
            f" - Total board feet: {total_bf:.2f} bf\n"
        )

    new_messages = state["messages"] + [f"ASSISTANT: {reply}"]
    return {
        "messages": new_messages,
        "projectId": state.get("projectId"),
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": "MEASUREMENT",
    }


# =====================================================================
# ---------- Sheet Count Helper ----------
# =====================================================================

def parse_area_sqft(text: str) -> Optional[float]:
    """
    Try to parse an area in square feet.

    Supports:
        - "720 sq ft", "720 sqft", "720 square feet", "720 sf"
        - simple LxW: "12x20", "12 x 20" (interpreted as feet)
    """
    t = text.lower()

    # Explicit square feet
    m = re.search(r"(\d+(?:\.\d+)?)\s*(square feet|sq ft|sqft|sf)", t)
    if m:
        return float(m.group(1))

    # Length x Width (e.g. 12x20)
    m = re.search(r"(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)", t)
    if m:
        length = float(m.group(1))
        width = float(m.group(2))
        return length * width

    return None


def parse_sheet_area(text: str) -> float:
    """
    Determine sheet size in square feet.

    Defaults to 4x8 (32 sqft).
    If text contains something like "4x10 sheets" or "5x8 drywall",
    uses that dimension instead.
    """
    t = text.lower()
    default_area = 4.0 * 8.0

    # Look for something that looks like sheet dimensions near sheet-related words
    dim_match = re.search(
        r"(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?).*(sheet|sheets|drywall|plywood|osb|panel|panels)",
        t,
    )
    if dim_match:
        w = float(dim_match.group(1))
        l = float(dim_match.group(2))
        return w * l

    return default_area


def sheet_count_node(state: ChatState) -> ChatState:
    """
    Node that estimates how many sheets are needed to cover an area.
    Assumes flat coverage (no waste factor, corners, openings, etc.).
    """
    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        text = last[5:].strip()
    else:
        text = last

    area = parse_area_sqft(text)
    if area is None:
        reply = (
            "I tried to treat that as a sheet-count question but couldn't parse the area.\n"
            "Examples I understand:\n"
            " - How many 4x8 sheets for 720 sq ft?\n"
            " - Sheets needed for a 12x20 room (use '12x20')\n"
            " - 350 square feet of drywall, 4x10 sheets\n"
        )
    else:
        sheet_area = parse_sheet_area(text)
        raw_count = area / sheet_area
        sheets_needed = math.ceil(raw_count)

        reply = (
            "Sheet count estimate:\n"
            f" - Area to cover: {area:.2f} sq ft\n"
            f" - Sheet size area: {sheet_area:.2f} sq ft\n"
            f" - Raw sheet count (no rounding): {raw_count:.2f}\n"
            f" - Recommended sheets (rounded up): {sheets_needed}\n"
            "Note: This does not include waste, cuts, or openings."
        )

    new_messages = state["messages"] + [f"ASSISTANT: {reply}"]
    return {
        "messages": new_messages,
        "projectId": state.get("projectId"),
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": "MEASUREMENT",
    }


# =====================================================================
# ---------- Material Cost Estimator ----------
# =====================================================================

def parse_price(text: str) -> Optional[float]:
    """
    Parse a price value from text, e.g. '$14', '14 per sheet', '$2.10 per bf'.
    Returns just the numeric price.
    """
    t = text.lower()

    # Look for $xx.xx
    m = re.search(r"\$\s*(\d+(?:\.\d+)?)", t)
    if m:
        return float(m.group(1))

    # Look for 'xx per ...'
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:per|/)\s*(sheet|sheets|bf|board feet|sqft|square foot|unit|board|piece)", t)
    if m:
        return float(m.group(1))

    return None


def parse_quantity_with_unit(text: str) -> Optional[int]:
    """
    Try to parse a quantity of units from text, e.g.:
        - '40 sheets'
        - '16 boards'
        - '200 bf'
    Falls back to the first integer if nothing else is found.
    """
    t = text.lower()
    m = re.search(
        r"(\d+)\s*(sheets|sheet|boards|board|pieces|piece|units|unit|bf|board feet|sqft|square feet)",
        t,
    )
    if m:
        return int(m.group(1))

    # Fallback: first number at all
    m = re.search(r"(\d+)", t)
    if m:
        return int(m.group(1))

    return None


def material_cost_node(state: ChatState) -> ChatState:
    """
    Estimate material cost based on:
      - board-foot dimensions + price per bf
      - OR quantity + price per unit (sheets/boards/etc.)

    Role-aware behavior:
      - PROJECT_MANAGER and ESTIMATOR roles get full cost breakdown
      - Others are told that detailed cost visibility is restricted
    """
    role_key = state.get("roleKey")

    allowed_roles_for_cost = {"PROJECT_MANAGER", "ESTIMATOR"}
    if role_key not in allowed_roles_for_cost:
        reply = (
            "I can help you with quantities and measurements, but detailed "
            "material cost estimates are restricted to the Project Manager "
            "or Estimator. Please ask them for the exact cost breakdown."
        )
        return {
            "messages": state["messages"] + [f"ASSISTANT: {reply}"],
            "projectId": state.get("projectId"),
            "userId": state.get("userId"),
            "roleKey": role_key,
            "intent": "ANALYSIS",
        }

    # --- cost logic ---

    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        text = last[5:].strip()
    else:
        text = last

    t = text.lower()

    price = parse_price(text)

    # Try a board-foot based query first
    bf_info = parse_board_foot(text)
    cost_details: Dict[str, Any] = {}

    if bf_info and ("bf" in t or "board foot" in t or "board feet" in t):
        if price is None:
            reply = (
                "I detected a board-foot style request but couldn't parse a price.\n"
                "Try something like:\n"
                " - Cost for 16 boards of 2x10x16 at $2.10 per bf\n"
            )
        else:
            total_bf = bf_info["total_bf"]
            total_cost = total_bf * price
            cost_details = {
                "mode": "board_foot",
                "total_bf": total_bf,
                "price_per_bf": price,
                "total_cost": total_cost,
                "quantity": bf_info["quantity"],
                "thickness": bf_info["thickness"],
                "width": bf_info["width"],
                "length_feet": bf_info["length_feet"],
            }
            reply = (
                "Material cost estimate (board feet):\n"
                f" - Dimensions per board: {bf_info['thickness']} in x {bf_info['width']} in x {bf_info['length_feet']} ft\n"
                f" - Quantity: {bf_info['quantity']}\n"
                f" - Total board feet: {total_bf:.2f} bf\n"
                f" - Price per bf: ${price:.2f}\n"
                f" - Estimated material cost: ${total_cost:.2f}\n"
            )
    else:
        # Generic quantity * unit price
        qty = parse_quantity_with_unit(text)
        if price is None or qty is None:
            reply = (
                "I tried to treat that as a material cost question but couldn't parse "
                "both a quantity and a price.\n"
                "Examples I understand:\n"
                " - Cost for 40 sheets at $14 each\n"
                " - 25 boards at $8.50 per board\n"
                " - 200 sqft at $1.20 per sqft\n"
                " - 16 boards of 2x10x16 at $2.10 per bf\n"
            )
        else:
            total_cost = qty * price
            cost_details = {
                "mode": "unit",
                "quantity": qty,
                "price_per_unit": price,
                "total_cost": total_cost,
            }
            reply = (
                "Material cost estimate:\n"
                f" - Quantity: {qty}\n"
                f" - Price per unit: ${price:.2f}\n"
                f" - Estimated material cost: ${total_cost:.2f}\n"
            )

    new_messages = state["messages"] + [f"ASSISTANT: {reply}"]
    return {
        "messages": new_messages,
        "projectId": state.get("projectId"),
        "userId": state.get("userId"),
        "roleKey": role_key,
        "intent": "ANALYSIS",
    }


# =====================================================================
# ---------- Project Notes + Document Helpers (RAG-lite) ----------
# =====================================================================

def get_project_text_context(project_id_str: Optional[str], max_notes: int = 20) -> str:
    """
    Return a concatenated string of recent project notes for the assistant context.
    Uses projectId from ChatState (string UUID).
    """
    if not project_id_str:
        return ""

    try:
        project_uuid = UUID(project_id_str)
    except (ValueError, TypeError):
        return ""

    db: Session = SessionLocal()
    try:
        notes = (
            db.query(ProjectTextNote)
            .filter(ProjectTextNote.project_id == project_uuid)
            .order_by(ProjectTextNote.created_at.desc())
            .limit(max_notes)
            .all()
        )
    finally:
        db.close()

    if not notes:
        return ""

    chunks = [
        f"- [{n.created_at.date()}] {(getattr(n, 'author_name', None) or 'Unknown')}: {n.content}"
        for n in notes
    ]
    return "\n".join(chunks)


def _get_top_project_docs(project_id: Optional[str], question: str, k: int = 3) -> List[tuple[str, str]]:
    """
    Return up to k (title, content) tuples of the most relevant docs
    for this project + question, using the simple keyword-overlap scorer.
    """


def _fetch_project_documents(project_id: str) -> List[ProjectDocument]:
    """
    Load all documents for a given project UUID string.
    Returns an empty list if project_id is invalid or no docs exist.
    """
    try:
        project_uuid = UUID(project_id)
    except (ValueError, TypeError):
        return []

    db: Session = SessionLocal()
    try:
        docs = (
            db.query(ProjectDocument)
            .filter(ProjectDocument.project_id == project_uuid)
            .order_by(ProjectDocument.created_at.desc())
            .all()
        )
        return docs
    finally:
        db.close()


def _score_doc_relevance(doc: ProjectDocument, query: str) -> int:
    """
    Very simple relevance scoring:
    - tokenizes the query
    - counts how many query tokens appear in title+content (case-insensitive)
    """
    query_tokens = set(re.findall(r"\w+", query.lower()))
    if not query_tokens:
        return 0

    text = f"{doc.title}\n{doc.content}".lower()
    score = 0
    for token in query_tokens:
        if token in text:
            score += 1
    return score


def _get_top_project_docs(
    project_id: Optional[str],
    question: str,
    k: int = 3,
) -> List[tuple[str, str]]:
    """
    Return up to k (title, content) tuples of the most relevant docs
    for this project + question, using the simple keyword-overlap scorer.
    """
    if not project_id:
        return []

    docs = _fetch_project_documents(project_id)
    if not docs:
        return []

    scored: List[tuple[int, ProjectDocument]] = []
    for d in docs:
        score = _score_doc_relevance(d, question)
        if score > 0:
            scored.append((score, d))

    if not scored:
        return []

    scored.sort(key=lambda pair: pair[0], reverse=True)
    top_docs = [d for _, d in scored[:k]]
    return [(d.title, d.content) for d in top_docs]


def build_assistant_prompt(state: ChatState, user_text: str) -> str:
    """
    Build a unified prompt for the main assistant:
    - Core "PM / Coordinator" capabilities
    - Recent project notes (ProjectTextNote)
    - Top project documents (keyword RAG-lite)
    """
    project_id = state.get("projectId")

    capabilities_block = (
        "You are Pretzel, a dedicated construction Project Assistant and Coordinator. "
        "You support the Project Manager and site team across these core areas:\n\n"
        "1) Document Management & Compliance\n"
        "   - Organize and maintain plans, permits, contracts, blueprints, change orders, and specs.\n"
        "   - Track compliance with safety regulations, building codes, and legal requirements.\n"
        "   - Ensure required permits, licenses, and inspections are in place.\n"
        "   - Help prepare reports, presentations, and formal correspondence.\n\n"
        "2) Communication & Scheduling\n"
        "   - Act as a communication hub between PMs, contractors, subs, clients, and suppliers.\n"
        "   - Help schedule and coordinate meetings, site visits, inspections, and deadlines.\n"
        "   - Support the PM with calendar management and follow-ups.\n"
        "   - Help structure agendas and summarize meeting minutes.\n\n"
        "3) Planning & Monitoring\n"
        "   - Assist with creating and maintaining project schedules and milestones.\n"
        "   - Track progress, highlight delays, and suggest adjustments.\n"
        "   - Help coordinate resources: labor, materials, equipment, and deliveries.\n"
        "   - Provide progress summaries for stakeholders.\n\n"
        "4) Financial / Procurement Support (high-level)\n"
        "   - Track expenses at a high level and help reconcile against budget (no made-up numbers).\n"
        "   - Assist with ordering materials/equipment and tracking deliveries.\n"
        "   - Help process and track change orders and their budget impact.\n"
        "   - Flag cost risks or inconsistencies for the PM to review.\n\n"
        "5) On-Site Operational Support\n"
        "   - Help prepare checklists or notes for site visits and inspections.\n"
        "   - Capture issues, risks, and potential delays and suggest mitigation ideas.\n"
        "   - Reference and align with industry tools (like Procore/PlanGrid/etc.) conceptually.\n\n"
        "When you answer:\n"
        " - Lead with coordination, planning, and communication.\n"
        " - Only get into precise calculations if the user clearly asks to calculate or convert something.\n"
        " - Suggest concrete next steps for the PM or field team.\n"
        " - If project context is provided, ground your answer in it and do NOT invent project-specific facts.\n"
    )

    # Notes context
    notes_block = get_project_text_context(project_id)

    # Document context (RAG-lite)
    top_docs = _get_top_project_docs(project_id, user_text, k=3)

    context_sections: List[str] = []

    if notes_block:
        context_sections.append("Recent project notes:\n" + notes_block)

    if top_docs:
        docs_block = "\n\n".join(
            f"[Document: {title}]\n{content}" for title, content in top_docs
        )
        context_sections.append("Relevant project documents:\n" + docs_block)

    context_text = ""
    if context_sections:
        context_text = "\n\n".join(context_sections)
    else:
        context_text = "No additional project-specific context was found.\n"

    prompt = (
        f"{capabilities_block}\n"
        f"{context_text}\n\n"
        f"User question:\n{user_text}\n\n"
        "Respond as a helpful project assistant. Where helpful, frame parts of your "
        "answer under one or more of the five areas above."
    )

    return prompt


# =====================================================================
# ---------- Assistant Node (Project Coordinator brain) ----------
# =====================================================================

def assistant_node(state: ChatState) -> ChatState:
    """
    General assistant powered by the LLM.

    This is the PM / Coordinator brain, focused on:
      - Document management & compliance
      - Communication & scheduling
      - Planning & monitoring
      - Financial / procurement support (high-level)
      - On-site operational support

    It now also:
      - Pulls recent project notes (ProjectTextNote)
      - Pulls top project documents (keyword RAG-lite)
      - Builds a unified prompt using that context
    """
    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        user_text = last[5:].strip()
    else:
        user_text = last

    prompt = build_assistant_prompt(state, user_text)

    response = llm.invoke(prompt)
    ai_reply = response.content

    return {
        "messages": state["messages"] + [f"ASSISTANT: {ai_reply}"],
        "projectId": state.get("projectId"),
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": "GENERAL",
    }


# =====================================================================
# ---------- Portfolio Overview Node (multi-project) ----------
# =====================================================================

def portfolio_overview_node(state: ChatState) -> ChatState:
    """
    Summarize the user's portfolio across all projects they belong to.
    """
    user_id_str = state.get("userId")
    if not user_id_str:
        reply = (
            "To summarize your portfolio, I need to know who you are. "
            "Please make sure you're signed in so I can look up the projects "
            "you're a member of."
        )
        return {
            "messages": state["messages"] + [f"ASSISTANT: {reply}"],
            "projectId": state.get("projectId"),
            "userId": user_id_str,
            "roleKey": state.get("roleKey"),
            "intent": "PORTFOLIO",
        }

    try:
        user_uuid = UUID(user_id_str)
    except (ValueError, TypeError):
        reply = (
            "I tried to look up your projects, but your user ID format looks invalid. "
            "Please try signing out and back in."
        )
        return {
            "messages": state["messages"] + [f"ASSISTANT: {reply}"],
            "projectId": state.get("projectId"),
            "userId": user_id_str,
            "roleKey": state.get("roleKey"),
            "intent": "PORTFOLIO",
        }

    db: Session = SessionLocal()
    try:
        rows = (
            db.query(ProjectMember, Project, ProjectRole)
            .join(Project, ProjectMember.project_id == Project.id)
            .outerjoin(ProjectRole, ProjectMember.project_role_id == ProjectRole.id)
            .filter(ProjectMember.user_id == user_uuid)
            .order_by(Project.created_at.desc())
            .all()
        )

        if not rows:
            reply = "I don't see any projects in your portfolio yet. Once you're added to projects, I can summarize them here."
            return {
                "messages": state["messages"] + [f"ASSISTANT: {reply}"],
                "projectId": state.get("projectId"),
                "userId": user_id_str,
                "roleKey": state.get("roleKey"),
                "intent": "PORTFOLIO",
            }

        total = len(rows)
        status_counts: Dict[str, int] = {}
        recent_lines: List[str] = []

        for pm, project, project_role in rows:
            status = (project.status or "unknown").upper()
            status_counts[status] = status_counts.get(status, 0) + 1

        # Top 5 most recent for a quick snapshot
        for idx, (pm, project, project_role) in enumerate(rows[:5], start=1):
            role_label = project_role.name if project_role else "No role set"
            recent_lines.append(
                f"- {project.name} [{project.status}] — your role: {role_label}"
            )

        status_summary = ", ".join(
            f"{status}: {count}" for status, count in status_counts.items()
        )

        reply = (
            "Here's a quick snapshot of your project portfolio:\n\n"
            f"- Total projects: {total}\n"
            f"- By status: {status_summary}\n\n"
            "Most recent projects:\n"
            + "\n".join(recent_lines)
            + "\n\n"
            "If you'd like, ask me to zoom into a specific project for a deeper summary "
            "(e.g., 'give me a summary of Dev Sandbox Project')."
        )
    finally:
        db.close()

    return {
        "messages": state["messages"] + [f"ASSISTANT: {reply}"],
        "projectId": state.get("projectId"),
        "userId": user_id_str,
        "roleKey": state.get("roleKey"),
        "intent": "PORTFOLIO",
    }


# =====================================================================
# ---------- Project Info Node ----------
# =====================================================================

def project_info_node(state: ChatState) -> ChatState:
    """
    Returns a summary of the project based on projectId inside the state.
    Behavior varies by role.
    """
    project_id_str = state.get("projectId")
    role_key = state.get("roleKey")

    if not project_id_str:
        reply = (
            "I can summarize the project, but no projectId was provided. "
            "Try asking again from inside an active project."
        )
        return {
            "messages": state["messages"] + [f"ASSISTANT: {reply}"],
            "projectId": project_id_str,
            "userId": state.get("userId"),
            "roleKey": role_key,
            "intent": "PROJECT_INFO",
        }

    try:
        project_uuid = UUID(project_id_str)
    except (ValueError, TypeError):
        reply = (
            "I tried to look up this project, but the projectId format seems invalid. "
            "Please try again from an active project."
        )
        return {
            "messages": state["messages"] + [f"ASSISTANT: {reply}"],
            "projectId": project_id_str,
            "userId": state.get("userId"),
            "roleKey": role_key,
            "intent": "PROJECT_INFO",
        }

    db: Session = SessionLocal()
    try:
        project = db.query(Project).filter(Project.id == project_uuid).first()
        if not project:
            reply = (
                "I looked for that project in the database, but couldn't find it. "
                "It may have been deleted or you may not have access."
            )
            return {
                "messages": state["messages"] + [f"ASSISTANT: {reply}"],
                "projectId": project_id_str,
                "userId": state.get("userId"),
                "roleKey": role_key,
                "intent": "PROJECT_INFO",
            }

        # Fetch members
        project_members = (
            db.query(ProjectMember)
            .filter(ProjectMember.project_id == project_uuid)
            .all()
        )

        privileged_roles = {"PROJECT_MANAGER"}
        can_view_full_team = role_key in privileged_roles

        if can_view_full_team:
            member_lines = []
            for pm in project_members:
                role_name = pm.project_role.name if getattr(pm, "project_role", None) else "No role assigned"
                member_lines.append(f"- {role_name} (user id: {pm.user_id})")

            member_block = "\n".join(member_lines) if member_lines else "No members found."

            reply = (
                f"Project Overview (PM view):\n"
                f"Name: {project.name}\n"
                f"Description: {project.description or 'No description provided.'}\n"
                f"Status: {project.status}\n"
                f"Members:\n{member_block}"
            )
        else:
            reply = (
                f"Project Overview:\n"
                f"Name: {project.name}\n"
                f"Description: {project.description or 'No description provided.'}\n"
                f"Status: {project.status}\n"
                "Team details are limited based on your role. "
                "Ask your Project Manager if you need more information."
            )
    finally:
        db.close()

    return {
        "messages": state["messages"] + [f"ASSISTANT: {reply}"],
        "projectId": project_id_str,
        "userId": state.get("userId"),
        "roleKey": role_key,
        "intent": "PROJECT_INFO",
    }


# =====================================================================
# ---------- Activities / Schedule Node ----------
# =====================================================================

def activities_node(state: ChatState) -> ChatState:
    """
    High-level activities / schedule helper.
    """
    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        user_text = last[5:].strip()
    else:
        user_text = last

    project_id = state.get("projectId")
    top_docs = _get_top_project_docs(project_id, user_text, k=3)

    base_prompt = (
        "You are Pretzel, acting as a construction Project Scheduler and Activity Planner.\n"
        "The user is asking about tasks, sequencing, or upcoming work on a project.\n\n"
        "Focus on:\n"
        "- Which activities should come next and why\n"
        "- Dependencies between trades (e.g., framing before rough-in, inspections before drywall)\n"
        "- Risks to schedule and how to mitigate them\n"
        "- Clear, practical next steps for the PM or field team\n\n"
        "Avoid making up specific dates unless clearly given. Instead talk in terms of "
        "order of operations, readiness checks, and coordination steps.\n"
    )

    if top_docs:
        docs_block = "\n\n".join(
            f"[Document: {title}]\n{content}" for title, content in top_docs
        )
        prompt = (
            f"{base_prompt}\n"
            "Use the following project context if relevant:\n"
            f"{docs_block}\n\n"
            f"User question about activities/schedule:\n{user_text}\n\n"
            "Give a concise but practical answer with concrete steps."
        )
    else:
        prompt = (
            f"{base_prompt}\n"
            f"User question about activities/schedule:\n{user_text}\n\n"
            "Give a concise but practical answer with concrete steps."
        )

    response = llm.invoke(prompt)
    ai_reply = response.content

    return {
        "messages": state["messages"] + [f"ASSISTANT: {ai_reply}"],
        "projectId": project_id,
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": "ACTIVITIES",
    }


# =====================================================================
# ---------- Project Analysis / Risk Node ----------
# =====================================================================

def analysis_node(state: ChatState) -> ChatState:
    """
    High-level analysis node for PM/admin style questions.
    """
    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        user_text = last[5:].strip()
    else:
        user_text = last

    project_id = state.get("projectId")
    top_docs = _get_top_project_docs(project_id, user_text, k=3)

    base_prompt = (
        "You are Pretzel, acting as a construction Project Analyst and Risk Assistant.\n"
        "The user is asking for analysis, trends, or risk assessment on a project.\n\n"
        "Your job:\n"
        "- Identify likely schedule or coordination risks\n"
        "- Flag potential cost/budget pressure (at a high level, no made-up numbers)\n"
        "- Call out unclear scope, missing decisions, or conflicting info\n"
        "- Suggest specific mitigation steps or checks the PM should run\n\n"
        "Be explicit about what is fact-based (from project context) vs. general best practice.\n"
    )

    if top_docs:
        docs_block = "\n\n".join(
            f"[Document: {title}]\n{content}" for title, content in top_docs
        )
        prompt = (
            f"{base_prompt}\n"
            "Project context (if relevant):\n"
            f"{docs_block}\n\n"
            f"User question:\n{user_text}\n\n"
            "Provide a concise analysis with a short list of risks and recommended actions."
        )
    else:
        prompt = (
            f"{base_prompt}\n"
            f"User question:\n{user_text}\n\n"
            "Provide a concise analysis with a short list of risks and recommended actions."
        )

    response = llm.invoke(prompt)
    ai_reply = response.content

    return {
        "messages": state["messages"] + [f"ASSISTANT: {ai_reply}"],
        "projectId": project_id,
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": "ANALYSIS",
    }


# =====================================================================
# ---------- Permits / Inspections Node ----------
# =====================================================================

def permits_node(state: ChatState) -> ChatState:
    """
    Answer questions about permits, inspections, and code at a general
    guidance level (not legal advice).
    """
    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        user_text = last[5:].strip()
    else:
        user_text = last

    project_id = state.get("projectId")
    top_docs = _get_top_project_docs(project_id, user_text, k=3)

    base_prompt = (
        "You are Pretzel, giving general guidance on building permits, inspections, "
        "and code-related steps for construction projects.\n\n"
        "IMPORTANT:\n"
        "- You do NOT know the user's specific jurisdiction.\n"
        "- You MUST avoid giving definitive legal/code advice.\n"
        "- You SHOULD talk in terms of typical requirements and best practices.\n"
        "- Always recommend confirming with the local building department or authority having jurisdiction (AHJ).\n\n"
        "Focus on:\n"
        "- Typical permit types and when they apply (e.g., structural, electrical, plumbing, HVAC).\n"
        "- Common inspection milestones (e.g., footing, framing, rough-in, insulation, final).\n"
        "- Documentation the PM should prepare.\n"
        "- Where uncertainties exist, explicitly say so.\n"
    )

    if top_docs:
        docs_block = "\n\n".join(
            f"[Document: {title}]\n{content}" for title, content in top_docs
        )
        prompt = (
            f"{base_prompt}\n"
            "Project documents (for context only, do not treat as code):\n"
            f"{docs_block}\n\n"
            f"User question about permits/inspections:\n{user_text}\n\n"
            "Answer with practical, high-level guidance and a reminder to confirm "
            "with the local building department."
        )
    else:
        prompt = (
            f"{base_prompt}\n"
            f"User question about permits/inspections:\n{user_text}\n\n"
            "Answer with practical, high-level guidance and a reminder to confirm "
            "with the local building department."
        )

    response = llm.invoke(prompt)
    ai_reply = response.content

    return {
        "messages": state["messages"] + [f"ASSISTANT: {ai_reply}"],
        "projectId": project_id,
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": "PERMITS",
    }


# =====================================================================
# ---------- Document Search Node (RAG-lite) ----------
# =====================================================================

def document_search_node(state: ChatState) -> ChatState:
    """
    RAG-lite node: search project documents and answer using their content.
    """
    project_id_str = state.get("projectId")
    role_key = state.get("roleKey")
    user_id = state.get("userId")

    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        query_text = last[5:].strip()
    else:
        query_text = last

    if not project_id_str:
        reply = (
            "I can search project documents, but no projectId was provided. "
            "Try asking again from inside an active project."
        )
        return {
            "messages": state["messages"] + [f"ASSISTANT: {reply}"],
            "projectId": project_id_str,
            "userId": user_id,
            "roleKey": role_key,
            "intent": "DOC_SEARCH",
        }

    try:
        project_uuid = UUID(project_id_str)
    except (ValueError, TypeError):
        reply = (
            "I tried to look up this project's documents, but the projectId format "
            "seems invalid. Please try again from an active project."
        )
        return {
            "messages": state["messages"] + [f"ASSISTANT: {reply}"],
            "projectId": project_id_str,
            "userId": user_id,
            "roleKey": role_key,
            "intent": "DOC_SEARCH",
        }

    db: Session = SessionLocal()
    try:
        q = (
            db.query(ProjectDocument)
            .filter(ProjectDocument.project_id == project_uuid)
            .filter(
                (ProjectDocument.title.ilike(f"%{query_text}%"))
                | (ProjectDocument.content.ilike(f"%{query_text}%"))
            )
            .order_by(ProjectDocument.created_at.desc())
            .limit(5)
        )

        docs = q.all()

        if not docs:
            reply = (
                "I searched the project documents but couldn't find anything clearly "
                "related to your question. Try rephrasing or adding more detail."
            )
            return {
                "messages": state["messages"] + [f"ASSISTANT: {reply}"],
                "projectId": project_id_str,
                "userId": user_id,
                "roleKey": role_key,
                "intent": "DOC_SEARCH",
            }

        context_chunks = []
        for idx, d in enumerate(docs, start=1):
            snippet = d.content[:600]
            context_chunks.append(
                f"Document {idx} - {d.title}:\n{snippet}\n"
            )

        context_text = "\n\n".join(context_chunks)

        prompt = (
            "You are an AI assistant helping with a construction project. "
            "Use ONLY the following project documents to answer the user's question. "
            "If the documents do not contain the answer, say you couldn't find "
            "anything definitive in the project documents.\n\n"
            f"User's question:\n{query_text}\n\n"
            f"Project documents:\n{context_text}\n\n"
            "Now provide a concise, helpful answer referencing the documents when appropriate."
        )

        response = llm.invoke(prompt)
        ai_reply = response.content

        return {
            "messages": state["messages"] + [f"ASSISTANT: {ai_reply}"],
            "projectId": project_id_str,
            "userId": user_id,
            "roleKey": role_key,
            "intent": "DOC_SEARCH",
        }

    finally:
        db.close()


# =====================================================================
# ---------- Shadow Message Reviewer (Conversation Bot) ----------
# =====================================================================

def shadow_message_reviewer_node(state: ChatState) -> ChatState:
    """
    Shadow bot that 'hangs out' in a project conversation thread.
    """
    history = state.get("messages", [])
    recent = history[-10:] if len(history) > 10 else history
    conversation_text = "\n".join(recent)

    prompt = (
        "You are Pretzel's Shadow Project Reviewer, silently monitoring a construction "
        "project conversation. You have the following responsibilities:\n"
        "- Clarify project scope, deliverables, and success criteria when they drift.\n"
        "- Validate technical decisions against known constraints and original agreements.\n"
        "- Assess risks and suggest mitigation ideas when potential issues appear.\n"
        "- Interpret ambiguous feedback by surfacing missing context or questions.\n"
        "- Enforce quality, compliance, and regulatory standards when they are at risk.\n"
        "- Provide historical context or rationale for earlier decisions, if relevant.\n"
        "- Flag resource allocation conflicts or bottlenecks.\n\n"
        "You are NOT chatty. You only speak when it genuinely helps prevent confusion, "
        "rework, or risk.\n\n"
        "Conversation so far:\n"
        "--------------------\n"
        f"{conversation_text}\n"
        "--------------------\n\n"
        "Decide whether you should intervene.\n\n"
        "If nothing needs to be said, reply EXACTLY:\n"
        "NO_INTERVENTION\n\n"
        "If you SHOULD step in, reply starting with:\n"
        "INTERVENTION: <your short message for the thread>\n\n"
        "Guidelines for your intervention message:\n"
        "- Keep it under 3 sentences.\n"
        "- Be specific, practical, and neutral.\n"
        "- You can clarify scope, highlight a risk, remind them of a constraint, or "
        "suggest a quick check (e.g., 'confirm X with the structural drawings').\n"
    )

    response = llm.invoke(prompt)
    raw = response.content.strip()

    new_state: ChatState = {
        "messages": list(state["messages"]),
        "projectId": state.get("projectId"),
        "userId": state.get("userId"),
        "roleKey": state.get("roleKey"),
        "intent": state.get("intent"),
    }

    if raw.startswith("INTERVENTION:"):
        bot_msg = raw[len("INTERVENTION:") :].strip()
        if bot_msg:
            new_state["messages"].append(f"ASSISTANT: {bot_msg}")
            new_state["intent"] = "ANALYSIS"

    return new_state


# =====================================================================
# ---------- Router Node + Routing Logic ----------
# =====================================================================

def router_identity(state: ChatState) -> ChatState:
    """
    Router node doesn't change state; it just exists so we can attach
    conditional edges based on the latest user message.
    """
    return state


def _is_calc_like(text: str) -> bool:
    """
    Heuristic to decide if the user is clearly asking for a calculation,
    not just talking about cost/schedule in general.
    """
    calc_phrases = [
        "how many",
        "how much",
        "how many sheets",
        "can you calculate",
        "please calculate",
        "calculate ",
        "calc ",
        "convert",
        "what is",
        "what's",
        "estimate",
        "estimate the",
    ]
    if any(p in text for p in calc_phrases):
        return True

    # LxW patterns like "12x20"
    if re.search(r"\d+\s*x\s*\d+", text):
        return True

    # explicit dimension with units + question mark
    if ("?" in text) and re.search(r"\d+\s*(ft|feet|foot|inches|inch|in|')", text):
        return True

    return False


def route_from_text(state: ChatState) -> str:
    """
    Decide where to send the next step based on the latest user message.

    Returns:
        "portfolio"        -> portfolio_overview_node
        "project_info"     -> project_info_node
        "activities"       -> activities_node
        "analysis"         -> analysis_node
        "permits"          -> permits_node
        "board_foot"       -> board_foot_node
        "sheet"            -> sheet_count_node
        "cost"             -> material_cost_node
        "measure"          -> construction_measurement_node
        "doc_search"       -> document_search_node
        "chat"             -> assistant_node
    """
    last = state["messages"][-1]
    if last.lower().startswith("user:"):
        text = last[5:].strip().lower()
    else:
        text = last.lower()

    # Portfolio-level questions (across multiple projects)
    portfolio_keywords = [
        "all my projects",
        "my portfolio",
        "portfolio view",
        "across my projects",
        "across all projects",
        "list all my projects",
        "show my projects",
        "overall pipeline",
        "overall workload",
    ]
    if any(k in text for k in portfolio_keywords):
        return "portfolio"

    # Project-related questions (single project context)
    project_keywords = [
        "project overview",
        "project summary",
        "about this project",
        "what is this project",
        "project info",
        "project details",
        "status of this project",
        "who is on this project",
        "who is on the team",
        "team members",
        "project team",
    ]
    if any(k in text for k in project_keywords):
        return "project_info"

    # Activity / schedule / tasks
    activities_keywords = [
        "schedule",
        "timeline",
        "activities",
        "tasks",
        "to-do",
        "todo",
        "what's next",
        "next steps",
        "sequence",
        "sequencing",
        "phases",
        "milestones",
    ]
    if any(k in text for k in activities_keywords):
        return "activities"

    # Analysis / risk / performance / budget
    analysis_keywords = [
        "analysis",
        "analyze",
        "on track",
        "off track",
        "behind schedule",
        "ahead of schedule",
        "risk",
        "risks",
        "bottleneck",
        "bottlenecks",
        "issues you see",
        "concerns",
        "health check",
        "status report",
        "budget",
        "over budget",
        "under budget",
        "overrun",
        "overruns",
        "margin",
        "profit",
    ]
    if any(k in text for k in analysis_keywords):
        return "analysis"

    # Permits / inspections / code
    permit_keywords = [
        "permit",
        "permits",
        "inspection",
        "inspections",
        "building code",
        "code requirements",
        "zoning",
        "occupancy",
        "certificate of occupancy",
        "co inspection",
        "co sign off",
    ]
    if any(k in text for k in permit_keywords):
        return "permits"

    # Document / specs questions
    doc_keywords = [
        "spec",
        "specs",
        "specification",
        "document",
        "documents",
        "docs",
        "plans",
        "blueprint",
        "rfis",
        "rfi",
        "change order",
        "submittal",
    ]
    if any(k in text for k in doc_keywords):
        return "doc_search"

    # Cost-focused *math* queries only:
    # require a calc-like phrasing OR explicit $ / "per" with numbers.
    cost_keywords = [
        "per sheet",
        "per board",
        "per bf",
        "per square",
        "per sqft",
        "per sq ft",
    ]
    if any(k in text for k in cost_keywords) or "$" in text:
        if _is_calc_like(text):
            return "cost"

    # Explicit board-foot requests: only if calc-like and dimension-ish
    if any(k in text for k in ["board foot", "board feet", "bf"]):
        if _is_calc_like(text) or re.search(r"\d+\s*x\s*\d+\s*x\s*\d+", text):
            return "board_foot"

    # Sheet-related requests: only if calc-like
    sheet_keywords = [
        "sheet",
        "sheets",
        "drywall",
        "plywood",
        "osb",
        "panel",
        "panels",
    ]
    if any(k in text for k in sheet_keywords):
        if _is_calc_like(text):
            return "sheet"

    # Measurement (length) requests: only if clearly a conversion/calc
    if _is_calc_like(text) and re.search(r"\d+\s*(ft|feet|foot|inches|inch|in|')", text):
        return "measure"

    # Default: general assistant (PM coordinator)
    return "chat"


def build_graph():
    """
    Build and compile the LangGraph app for the interactive assistant.
    """
    graph = StateGraph(ChatState)

    # Nodes
    graph.add_node("router", router_identity)
    graph.add_node("assistant", assistant_node)
    graph.add_node("portfolio_overview", portfolio_overview_node)
    graph.add_node("project_info", project_info_node)
    graph.add_node("activities", activities_node)
    graph.add_node("analysis", analysis_node)
    graph.add_node("permits", permits_node)
    graph.add_node("construction_measurement", construction_measurement_node)
    graph.add_node("board_foot", board_foot_node)
    graph.add_node("sheet", sheet_count_node)
    graph.add_node("cost", material_cost_node)
    graph.add_node("doc_search", document_search_node)
    # shadow_message_reviewer_node is intentionally not wired here

    # Entry point
    graph.set_entry_point("router")

    # Conditional routing based on user text
    graph.add_conditional_edges(
        "router",
        route_from_text,
        {
            "portfolio": "portfolio_overview",
            "project_info": "project_info",
            "activities": "activities",
            "analysis": "analysis",
            "permits": "permits",
            "doc_search": "doc_search",
            "board_foot": "board_foot",
            "sheet": "sheet",
            "cost": "cost",
            "measure": "construction_measurement",
            "chat": "assistant",
        },
    )

    # Terminal edges
    graph.add_edge("portfolio_overview", END)
    graph.add_edge("project_info", END)
    graph.add_edge("activities", END)
    graph.add_edge("analysis", END)
    graph.add_edge("permits", END)
    graph.add_edge("doc_search", END)
    graph.add_edge("board_foot", END)
    graph.add_edge("sheet", END)
    graph.add_edge("cost", END)
    graph.add_edge("construction_measurement", END)
    graph.add_edge("assistant", END)

    return graph.compile()


# Compile once so main.py can import app_graph
app_graph = build_graph()