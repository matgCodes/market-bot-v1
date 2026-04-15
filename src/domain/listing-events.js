export function createListingEvent({
  type,
  at,
  fromStatus = null,
  toStatus = null,
  metadata = {},
}) {
  return {
    type,
    at,
    fromStatus,
    toStatus,
    metadata: sanitizeMetadata(metadata),
  };
}

export function appendListingEvent(existingEvents, nextEvent) {
  return [
    ...(Array.isArray(existingEvents) ? existingEvents : []),
    nextEvent,
  ];
}

function sanitizeMetadata(metadata) {
  return Object.fromEntries(
    Object.entries(metadata).filter(([, value]) => value !== undefined),
  );
}
