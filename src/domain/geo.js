const EARTH_RADIUS_METERS = 6_371_000;

export function haversineMeters(from, to) {
  if (![from?.latitude, from?.longitude, to?.latitude, to?.longitude].every(Number.isFinite)) return null;
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const lat1 = radians(from.latitude);
  const lat2 = radians(to.latitude);
  const deltaLat = lat2 - lat1;
  const deltaLon = radians(to.longitude - from.longitude);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimatedWalkMinutes(from, to, { routeFactor = 1.3, walkingSpeedKmh = 4.5 } = {}) {
  const meters = haversineMeters(from, to);
  if (meters === null) return null;
  const metersPerMinute = (walkingSpeedKmh * 1000) / 60;
  return Math.ceil((meters * routeFactor) / metersPerMinute);
}

export function addDistanceToRestaurants(restaurants, campus) {
  return restaurants.map((restaurant) => ({
    ...restaurant,
    distanceMeters: haversineMeters(campus, restaurant),
    walkMinutes: estimatedWalkMinutes(campus, restaurant, campus),
  }));
}
