# app/auth_utils.py

import os
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
from passlib.context import CryptContext
from fastapi import HTTPException, status

from jose import JWTError, jwt

# 🔐 Secret & algorithm (same for encode + decode)
SECRET_KEY = (
    os.getenv("JWT_SECRET_KEY")
    or os.getenv("SECRET_KEY")
    or "dev-secret-change-me"  # only for local dev
)
ALGORITHM = "HS256"

# Token lifetime – 7 days by default for dev
ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "10080")
)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hash_password(password: str) -> str:
    """
    Hash a password safely with bcrypt, enforcing the 72-byte limit.
    Any password longer than 72 bytes is rejected with a 400 error.
    """
    if password is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password is required.",
        )

    # Ensure it's a string (in case someone passes e.g. bytes accidentally)
    if not isinstance(password, str):
        password = str(password)

    pw_bytes = password.encode("utf-8")
    print(
        f"[hash_password] raw length: {len(password)} chars, "
        f"{len(pw_bytes)} bytes"
    )

    # 🔐 Absolute safety: never let bcrypt see >72 bytes
    if len(pw_bytes) > 72:
        # You can either reject or truncate.
        # Since we already enforce 8–12 chars in /register,
        # this should normally NEVER trigger there.
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password is too long. Please use a shorter password.",
        )

    # Passlib accepts a str; we already validated length in bytes.
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: Optional[str]) -> bool:

    if hashed_password is None:
        return False
    
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception as e:
        print(f"[verify_password] Error: {e}")
        return False

def create_access_token(
    data: Dict[str, Any],
    expires_delta: Optional[timedelta] = None,
) -> str:
    """
    Create a signed JWT containing the fields in `data`.

    We EXPECT at least:
        {"sub": "<user-id-uuid-string>"}
    but this function is agnostic and just encodes what you pass.
    """
    to_encode = data.copy()
    now = datetime.now(timezone.utc)

    if expires_delta is None:
        expires_delta = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)

    expire = now + expires_delta

    # Standard JWT claims
    to_encode.update(
        {
            "iat": now,
            "exp": expire,
        }
    )

    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """
    Decode a JWT and return its payload dict, or None if invalid/expired.

    ✅ Supports multiple legacy claim names:
      - "sub"
      - "user_id"
      - "uid"

    We normalize them so that caller can always read payload["sub"].
    """
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return None

    # Try the known user-id style claims
    user_id = (
        payload.get("sub")
        or payload.get("user_id")
        or payload.get("uid")
    )

    if not user_id:
        return None

    # Normalize so downstream always uses "sub"
    payload["sub"] = str(user_id)
    return payload
