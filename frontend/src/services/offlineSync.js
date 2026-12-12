const QUEUE_KEY = 'aquaagent_offline_queue_v1';

export function getOfflineQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineItem(itemType, payload) {
  const queue = getOfflineQueue();
  const entry = {
    client_id: `off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    item_type: itemType,
    created_at_local: new Date().toTimeString().slice(0, 8),
    payload,
  };
  const next = [...queue, entry].slice(-100);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  return entry;
}

export function clearSyncedOfflineItems(syncedIds) {
  if (!syncedIds || syncedIds.length === 0) return;
  const set = new Set(syncedIds);
  const next = getOfflineQueue().filter((item) => !set.has(item.client_id));
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
}

export function clearAllOfflineQueue() {
  localStorage.removeItem(QUEUE_KEY);
}
