# app/services/ai_shadow_service.py
"""
AI Shadow Bot Service
Intelligently decides when the AI should respond to project messages.

Features:
- Analyzes messages to determine if AI response is needed
- Checks RAG documents for relevance
- Avoids responding to every message (not annoying)
- Only responds when it can add value
"""
from __future__ import annotations

from typing import Optional, List, Dict
from uuid import UUID

from langchain_openai import ChatOpenAI
from sqlalchemy.orm import Session

from app import models
from app.graph import ChatState, app_graph
import os
import re


# Use cheaper model for decision-making
llm_decision = ChatOpenAI(
    model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
    temperature=0.0
)


class ShadowBotDecision:
    """Result of AI Shadow bot decision"""
    def __init__(
        self,
        should_respond: bool,
        reason: str,
        confidence: float = 0.0,
    ):
        self.should_respond = should_respond
        self.reason = reason
        self.confidence = confidence


def should_ai_respond_to_message(
    db: Session,
    message: models.Message,
    project: models.Project,
    sender: models.User,
    recent_messages: List[models.Message],
) -> ShadowBotDecision:
    """
    Determine if the AI Shadow bot should respond to this message.
    
    Decision factors:
    1. Is it a direct question?
    2. Does it mention the AI or ask for help?
    3. Is it related to RAG documents?
    4. Has AI responded recently? (avoid spam)
    5. Is it a greeting or acknowledgment?
    
    Args:
        db: Database session
        message: The new message to analyze
        project: The project context
        sender: User who sent the message
        recent_messages: Last 10-20 messages for context
    
    Returns:
        ShadowBotDecision indicating if AI should respond
    """
    content = message.content.lower().strip()
    
    # -------------------------------------------------------------------
    # RULE 1: Never respond if message is empty or too short
    # -------------------------------------------------------------------
    if len(content) < 3:
        return ShadowBotDecision(
            should_respond=False,
            reason="Message too short"
        )
    
    # -------------------------------------------------------------------
    # RULE 2: Don't respond if AI just responded (avoid spam)
    # -------------------------------------------------------------------
    # Check last 3 messages
    recent_ai_responses = [
        m for m in recent_messages[-3:]
        if m.message_type == "assistant" or m.sender_id is None
    ]
    if recent_ai_responses:
        return ShadowBotDecision(
            should_respond=False,
            reason="AI responded recently"
        )
    
    # -------------------------------------------------------------------
    # RULE 3: Direct AI mentions (ALWAYS respond)
    # -------------------------------------------------------------------
    ai_mentions = [
        "@ai", "@assistant", "@bot", "hey ai", "hey bot",
        "ai,", "assistant,", "bot,", "hey shadow",
    ]
    if any(mention in content for mention in ai_mentions):
        return ShadowBotDecision(
            should_respond=True,
            reason="Direct AI mention",
            confidence=1.0
        )
    
    # -------------------------------------------------------------------
    # RULE 4: Greetings and acknowledgments (DON'T respond)
    # -------------------------------------------------------------------
    greetings = [
        "hi", "hello", "hey", "good morning", "good afternoon",
        "thanks", "thank you", "got it", "ok", "okay", "sounds good",
        "perfect", "great", "awesome", "cool", "nice", "👍", "👌",
    ]
    # If the entire message is just a greeting, don't respond
    if content in greetings or content.replace("!", "").replace(".", "") in greetings:
        return ShadowBotDecision(
            should_respond=False,
            reason="Simple greeting/acknowledgment"
        )
    
    # -------------------------------------------------------------------
    # RULE 5: Questions (LIKELY respond)
    # -------------------------------------------------------------------
    has_question_mark = "?" in message.content
    question_words = [
        "what", "when", "where", "why", "how", "who",
        "can you", "could you", "would you", "should",
        "is there", "are there", "do we", "does",
    ]
    is_question = has_question_mark or any(
        content.startswith(qw) for qw in question_words
    )
    
    if is_question:
        # Check if it's about project-related topics
        project_topics = _check_project_relevance(content, project)
        
        if project_topics:
            return ShadowBotDecision(
                should_respond=True,
                reason=f"Question about: {', '.join(project_topics)}",
                confidence=0.85
            )
    
    # -------------------------------------------------------------------
    # RULE 6: RAG document relevance (respond if very relevant)
    # -------------------------------------------------------------------
    has_rag_docs = db.query(models.ProjectDocument).filter(
        models.ProjectDocument.project_id == project.id,
        models.ProjectDocument.is_rag_enabled == True,
    ).count() > 0
    
    if has_rag_docs:
        # Check if message relates to specs, documents, plans
        doc_keywords = [
            "spec", "specification", "document", "plan", "blueprint",
            "requirement", "detail", "instruction", "procedure",
            "according to", "based on", "in the", "what does",
        ]
        if any(kw in content for kw in doc_keywords):
            return ShadowBotDecision(
                should_respond=True,
                reason="Message relates to project documents",
                confidence=0.75
            )
    
    # -------------------------------------------------------------------
    # RULE 7: Help requests (ALWAYS respond)
    # -------------------------------------------------------------------
    help_requests = [
        "help", "need help", "can someone", "anyone know",
        "not sure", "confused", "don't understand", "stuck",
    ]
    if any(req in content for req in help_requests):
        return ShadowBotDecision(
            should_respond=True,
            reason="Help request detected",
            confidence=0.9
        )
    
    # -------------------------------------------------------------------
    # RULE 8: Calculations/measurements (respond)
    # -------------------------------------------------------------------
    calc_patterns = [
        r"\d+\s*x\s*\d+",  # Dimensions
        r"\d+\s*(ft|feet|foot|in|inches)",  # Measurements
        r"\d+\s*(sqft|sq ft|square feet)",  # Area
        "calculate", "how many", "how much",
    ]
    if any(re.search(pattern, content) for pattern in calc_patterns):
        return ShadowBotDecision(
            should_respond=True,
            reason="Calculation/measurement query",
            confidence=0.8
        )
    
    # -------------------------------------------------------------------
    # RULE 9: Default - Don't respond to casual conversation
    # -------------------------------------------------------------------
    return ShadowBotDecision(
        should_respond=False,
        reason="Casual conversation (no AI input needed)"
    )


def _check_project_relevance(content: str, project: models.Project) -> List[str]:
    """
    Check if message is about project-related topics.
    Returns list of relevant topics detected.
    """
    topics = []
    
    topic_keywords = {
        "schedule": ["schedule", "timeline", "deadline", "when", "date"],
        "budget": ["budget", "cost", "price", "expense", "spend"],
        "activities": ["activity", "task", "work", "job", "phase"],
        "materials": ["material", "supply", "order", "delivery"],
        "team": ["team", "member", "who", "assigned"],
        "status": ["status", "progress", "complete", "done", "finished"],
    }
    
    for topic, keywords in topic_keywords.items():
        if any(kw in content for kw in keywords):
            topics.append(topic)
    
    return topics


async def generate_ai_response(
    db: Session,
    message: models.Message,
    project: models.Project,
    recent_messages: List[models.Message],
    user_role_key: Optional[str] = None,
) -> Optional[str]:
    """
    Generate an AI response to the message using the graph.
    
    Args:
        db: Database session
        message: The message to respond to
        project: Project context
        recent_messages: Recent message history
        user_role_key: Role of the user who sent the message
    
    Returns:
        AI response text, or None if generation failed
    """
    # Build conversation history
    chat_history: List[str] = []
    for m in recent_messages:
        if m.message_type == "user":
            sender = db.query(models.User).filter(
                models.User.id == m.sender_id
            ).first()
            sender_name = sender.full_name if sender else "User"
            chat_history.append(f"USER ({sender_name}): {m.content}")
        elif m.message_type == "assistant":
            chat_history.append(f"ASSISTANT: {m.content}")
    
    # Build ChatState
    state: ChatState = {
        "messages": chat_history,
        "projectId": str(project.id),
        "userId": str(message.sender_id) if message.sender_id else None,
        "roleKey": user_role_key,
    }
    
    try:
        # Call the graph
        result_state: ChatState = app_graph.invoke(state)
        
        # Extract latest assistant reply
        if not result_state["messages"]:
            return None
        
        last_raw = result_state["messages"][-1]
        lower = last_raw.lower()
        
        if lower.startswith("assistant:"):
            ai_text = last_raw[10:].strip()
        elif lower.startswith("user:"):
            return None
        else:
            ai_text = last_raw.strip()
        
        return ai_text
    
    except Exception as e:
        print(f"AI response generation error: {e}")
        return None


def format_shadow_bot_message(ai_response: str) -> str:
    """
    Format the AI response with a Shadow Bot signature.
    Makes it clear this is an AI-generated response.
    """
    # Add a subtle signature at the end
    return f"{ai_response}\n\n_— AI Shadow_"


# -------------------------------------------------------------------
# Example usage patterns
# -------------------------------------------------------------------

"""
Example 1 - Direct AI mention:
User: "@ai what's the schedule for this week?"
Result: should_respond=True, reason="Direct AI mention"

Example 2 - Casual chat:
User: "Thanks everyone!"
Result: should_respond=False, reason="Simple greeting/acknowledgment"

Example 3 - Question about project:
User: "When is the inspection scheduled?"
Result: should_respond=True, reason="Question about: schedule"

Example 4 - Calculation request:
User: "How many sheets do we need for 12x20?"
Result: should_respond=True, reason="Calculation/measurement query"

Example 5 - AI just responded:
User: "What about the budget?"
[AI responded 1 message ago]
Result: should_respond=False, reason="AI responded recently"

Example 6 - Document query with RAG:
User: "What does the spec say about foundation depth?"
Result: should_respond=True, reason="Message relates to project documents"

Example 7 - Help request:
User: "I'm not sure how to submit the completion form"
Result: should_respond=True, reason="Help request detected"
"""