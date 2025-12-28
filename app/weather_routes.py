# app/weather_routes.py
"""
Weather API routes using Open-Meteo (free, no API key needed)
- Public routes: Get weather data (no auth)
- Admin routes: Cache management (auth required)
"""
from typing import Optional
from fastapi import APIRouter, HTTPException, Depends, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel
import httpx

from app.deps import get_db, get_current_user
from app.models import User

# Try to import cache service, but make it optional
try:
    from app.services.weather_cache_service import get_weather_cache_service
    CACHE_AVAILABLE = True
except ImportError:
    CACHE_AVAILABLE = False
    print("⚠️  Weather cache service not available - running without cache")

router = APIRouter()


class WeatherResponse(BaseModel):
    """Response model matching your frontend expectations"""
    temp: float
    condition: str
    description: str
    icon: Optional[str] = None
    feels_like: Optional[float] = None
    updated_at: Optional[str] = None


def map_weather_code(code: int) -> tuple[str, str]:
    """Map Open-Meteo weather code to condition and description"""
    if code == 0:
        return ("Clear", "Clear sky")
    if code == 1:
        return ("Mostly Clear", "Mainly clear")
    if code == 2:
        return ("Partly Cloudy", "Partly cloudy")
    if code == 3:
        return ("Cloudy", "Overcast")
    if code in (45, 48):
        return ("Fog", "Fog or depositing rime fog")
    if code in (51, 53, 55):
        return ("Drizzle", "Light to heavy drizzle")
    if code in (61, 63, 65):
        return ("Rain", "Light to heavy rain")
    if code in (66, 67):
        return ("Freezing Rain", "Freezing rain")
    if code in (71, 73, 75, 77):
        return ("Snow", "Snowfall or snow grains")
    if code in (80, 81, 82):
        return ("Showers", "Rain showers")
    if code in (85, 86):
        return ("Snow Showers", "Snow showers")
    if code == 95:
        return ("Thunderstorm", "Thunderstorm")
    if code in (96, 99):
        return ("Thunderstorm", "Thunderstorm with hail")
    return ("Unknown", "Unknown conditions")


# ═══════════════════════════════════════════════════════════════
# PUBLIC ENDPOINTS - NO AUTHENTICATION REQUIRED
# ═══════════════════════════════════════════════════════════════

@router.get("/weather", response_model=WeatherResponse)
async def get_weather(
    lat: float = Query(...),
    lon: float = Query(...),
    units: str = Query("imperial"),
    db: Session = Depends(get_db),
    # NO current_user - this is PUBLIC
):
    """
    Get current weather for a location.
    
    PUBLIC endpoint - no authentication required.
    Uses Open-Meteo API (free, no API key needed).
    Weather data is cached for 10 minutes if cache service available.
    
    Args:
        lat: Latitude (-90 to 90)
        lon: Longitude (-180 to 180)
        units: 'imperial' (default) or 'metric'
    
    Returns:
        Weather data with temperature, conditions, etc.
    """
    # Validate coordinates
    if not (-90 <= lat <= 90):
        raise HTTPException(
            status_code=400,
            detail="Latitude must be between -90 and 90"
        )
    
    if not (-180 <= lon <= 180):
        raise HTTPException(
            status_code=400,
            detail="Longitude must be between -180 and 180"
        )
    
    # Check cache if available
    if CACHE_AVAILABLE:
        cache_service = get_weather_cache_service()
        cached_weather = cache_service.get_cached_weather(db, lat, lon)
        
        if cached_weather and cached_weather.get('units') == units:
            print(f"✅ Cache hit for weather at {lat}, {lon}")
            return WeatherResponse(**cached_weather)
    
    # Not in cache - fetch from Open-Meteo (free API)
    try:
        temp_unit = "fahrenheit" if units == "imperial" else "celsius"
        
        url = "https://api.open-meteo.com/v1/forecast"
        params = {
            "latitude": lat,
            "longitude": lon,
            "current_weather": "true",
            "temperature_unit": temp_unit,
        }
        
        print(f"🌤️  Fetching weather from Open-Meteo for {lat}, {lon}")
        
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, params=params)
        
        if resp.status_code != 200:
            raise HTTPException(
                status_code=resp.status_code,
                detail=f"Weather service error: {resp.text}"
            )
        
        data = resp.json()
        current = data.get("current_weather")
        
        if not current:
            raise HTTPException(
                status_code=502,
                detail="Weather data unavailable"
            )
        
        code = int(current.get("weathercode", -1))
        condition, description = map_weather_code(code)
        
        weather_data = {
            "temp": current.get("temperature"),
            "condition": condition,
            "description": description,
            "icon": None,
            "feels_like": None,
            "updated_at": current.get("time"),
            "units": units,
        }
        
        # Cache it if cache service available
        if CACHE_AVAILABLE:
            cache_service.cache_weather(db, lat, lon, weather_data)
        
        print(f"✅ Weather data fetched successfully")
        
        return WeatherResponse(**weather_data)
    
    except httpx.RequestError as e:
        raise HTTPException(
            status_code=502,
            detail=f"Weather service error: {e}"
        )
    except Exception as e:
        print(f"❌ Weather error: {type(e).__name__}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Weather service error: {str(e)}"
        )


# ═══════════════════════════════════════════════════════════════
# ADMIN ENDPOINTS - AUTHENTICATION REQUIRED (only if cache available)
# ═══════════════════════════════════════════════════════════════

if CACHE_AVAILABLE:
    @router.get("/weather/cache/stats")
    async def get_cache_stats(
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        """Get weather cache statistics (ADMIN)"""
        cache_service = get_weather_cache_service()
        stats = cache_service.get_cache_stats(db)
        
        return {
            "cache_stats": stats,
            "requested_by": current_user.email,
        }
    
    @router.post("/weather/cache/cleanup")
    async def cleanup_cache(
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        """Manually cleanup expired cache (ADMIN)"""
        cache_service = get_weather_cache_service()
        removed_count = cache_service.cleanup_expired(db)
        
        return {
            "message": f"Removed {removed_count} expired cache entries",
            "removed_count": removed_count,
            "cleaned_by": current_user.email,
        }
    
    @router.delete("/weather/cache/clear")
    async def clear_cache(
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user),
    ):
        """Clear ALL weather cache (ADMIN)"""
        cache_service = get_weather_cache_service()
        cleared_count = cache_service.clear_all_cache(db)
        
        return {
            "message": f"Cleared all {cleared_count} cache entries",
            "cleared_count": cleared_count,
            "cleared_by": current_user.email,
        }