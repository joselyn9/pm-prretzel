# app/services/weather_cache_service.py
"""
Simple in-memory weather cache service.
Caches weather data for 10 minutes to reduce API calls.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session

# Simple in-memory cache
_weather_cache: Dict[str, Dict[str, Any]] = {}


class WeatherCacheService:
    """Simple weather caching service - stores data in memory"""
    
    def __init__(self, cache_ttl_minutes: int = 10):
        self.cache_ttl_minutes = cache_ttl_minutes
    
    def _make_cache_key(self, lat: float, lon: float) -> str:
        """Create cache key from coordinates"""
        lat_rounded = round(lat, 2)
        lon_rounded = round(lon, 2)
        return f"{lat_rounded},{lon_rounded}"
    
    def get_cached_weather(
        self, 
        db: Session,
        lat: float, 
        lon: float
    ) -> Optional[Dict[str, Any]]:
        """Get cached weather if available and fresh"""
        cache_key = self._make_cache_key(lat, lon)
        
        if cache_key not in _weather_cache:
            return None
        
        cached = _weather_cache[cache_key]
        cached_at = cached.get('cached_at')
        
        if not cached_at:
            return None
        
        # Check if still fresh
        now = datetime.now(timezone.utc)
        age = now - cached_at
        
        if age.total_seconds() > (self.cache_ttl_minutes * 60):
            del _weather_cache[cache_key]
            return None
        
        # Return without timestamp
        data = cached.copy()
        del data['cached_at']
        return data
    
    def cache_weather(
        self,
        db: Session,
        lat: float,
        lon: float,
        weather_data: Dict[str, Any]
    ) -> None:
        """Cache weather data"""
        cache_key = self._make_cache_key(lat, lon)
        data_to_cache = weather_data.copy()
        data_to_cache['cached_at'] = datetime.now(timezone.utc)
        _weather_cache[cache_key] = data_to_cache
    
    def get_cache_stats(self, db: Session) -> Dict[str, Any]:
        """Get cache statistics"""
        now = datetime.now(timezone.utc)
        fresh_count = 0
        
        for cached in _weather_cache.values():
            cached_at = cached.get('cached_at')
            if cached_at:
                age = now - cached_at
                if age.total_seconds() <= (self.cache_ttl_minutes * 60):
                    fresh_count += 1
        
        return {
            "total_entries": len(_weather_cache),
            "fresh_entries": fresh_count,
            "cache_ttl_minutes": self.cache_ttl_minutes,
        }
    
    def cleanup_expired(self, db: Session) -> int:
        """Remove expired entries"""
        now = datetime.now(timezone.utc)
        keys_to_remove = []
        
        for key, cached in _weather_cache.items():
            cached_at = cached.get('cached_at')
            if cached_at:
                age = now - cached_at
                if age.total_seconds() > (self.cache_ttl_minutes * 60):
                    keys_to_remove.append(key)
        
        for key in keys_to_remove:
            del _weather_cache[key]
        
        return len(keys_to_remove)
    
    def clear_all_cache(self, db: Session) -> int:
        """Clear all cache"""
        count = len(_weather_cache)
        _weather_cache.clear()
        return count


# Singleton
_cache_service: Optional[WeatherCacheService] = None


def get_weather_cache_service() -> WeatherCacheService:
    """Get singleton cache service instance"""
    global _cache_service
    if _cache_service is None:
        _cache_service = WeatherCacheService(cache_ttl_minutes=10)
    return _cache_service