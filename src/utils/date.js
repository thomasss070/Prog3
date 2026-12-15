// Normaliza timestamps de Firestore, fechas y valores serializados a ISO.
export function normalizeCreatedAt(value) {
  if (!value) return new Date().toISOString();

  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }

  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString();
  }

  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}
