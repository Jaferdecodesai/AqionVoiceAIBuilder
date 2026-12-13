export const CALL_STATE = {
  idle: "idle",
  requestingPermission: "requesting_permission",
  connecting: "connecting",
  connected: "connected",
  ending: "ending",
  processing: "processing",
  completed: "completed",
  error: "error",
};

export const ACTIVE_STATES = new Set([
  CALL_STATE.requestingPermission,
  CALL_STATE.connecting,
  CALL_STATE.connected,
  CALL_STATE.ending,
]);
