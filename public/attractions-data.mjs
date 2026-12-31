/** Pure helpers. Coordinates must come from explicit location permission, never a demo center. */
export function isValidCoordinate(point) {
  return !!point && typeof point.lat === 'number' && Number.isFinite(point.lat)
    && typeof point.lng === 'number' && Number.isFinite(point.lng)
    && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
}

/** Approximate great-circle distance in metres, not a walking/driving route. */
export function straightLineDistanceMeters(a, b) {
  if (!isValidCoordinate(a) || !isValidCoordinate(b)) throw new TypeError('valid_coordinates_required');
  const rad = n => n * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371008.8 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

/** Rank this data snapshot only. Caller must verify permission/freshness of origin first. */
export function nearestAttractions(records, origin, limit = 5) {
  if (!isValidCoordinate(origin)) throw new TypeError('location_required');
  if (!Array.isArray(records)) throw new TypeError('attractions_data_required');
  if (!Number.isInteger(limit) || limit < 1 || limit > 5) throw new RangeError('limit_must_be_1_to_5');
  const seen = new Set();
  return records.filter(record => {
    if (!record || !isValidCoordinate(record) || typeof record.name !== 'string' || !record.name.trim()
      || !['string', 'number'].includes(typeof record.id) || !String(record.id).trim()) return false;
    const id = String(record.id);
    if (seen.has(id)) return false;
    seen.add(id); return true;
  }).map(record => ({...record, distanceMeters: straightLineDistanceMeters(origin, record)}))
    .sort((a, b) => a.distanceMeters - b.distanceMeters || String(a.id).localeCompare(String(b.id), 'en'))
    .slice(0, limit).map((record, index) => ({...record, number: index + 1}));
}

/** Select the stable displayed list; never rerank during a spoken numbered selection. */
export function selectNumberedAttraction(results, number) {
  if (!Array.isArray(results) || !Number.isInteger(number) || number < 1 || number > 5) return null;
  return results.find(record => record?.number === number) || null;
}

export function formatStraightLineDistance(meters) {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return '距離未知';
  return meters < 1000 ? `約 ${Math.round(meters / 10) * 10} 公尺（直線）`
    : `約 ${(meters / 1000).toFixed(1)} 公里（直線）`;
}
