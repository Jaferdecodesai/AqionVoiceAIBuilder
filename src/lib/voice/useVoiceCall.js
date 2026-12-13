import { useCallback, useEffect, useRef, useState } from "react";
import { STORAGE_KEYS, readStored, writeStored } from "../storage.js";
import { ACTIVE_STATES, CALL_STATE } from "./state.js";

const copy = {
  idle: "Choose a language, then start a live conversation.",
  requesting_permission: "Allow microphone access to speak with AqionVOX.",
  connecting: "Connecting to the voice service.",
  connected: "Connected. Speak naturally.",
  ending: "Ending the call.",
  processing: "Writing the call summary…",
  completed: "Call complete. The lead dashboard is updated.",
  error: "The call could not be completed.",
};

function friendlyError(error) {
  const value = String(error?.message || error || "").toLowerCase();
  if (value.includes("permission") || value.includes("notallowed") || value.includes("not allowed")) {
    return "Microphone permission is required. Enable it in your browser and try again.";
  }
  if (value.includes("not reachable") || value.includes("voice service")) {
    return "The voice service is not reachable. Start the agent and try again.";
  }
  if (value.includes("language")) return "Choose one of the supported languages in the builder.";
  return "AqionVOX could not start the call. Check that the voice service is running and the microphone is allowed.";
}

function upsertTurn(turns, speaker, text, isFinal) {
  const clean = String(text || "").trim();
  if (!clean) return turns;
  const base = turns.filter((item) => item.isFinal);
  if (!isFinal) return [...base, { id: `${speaker}-partial`, speaker, text: clean, isFinal: false }];
  const last = base[base.length - 1];
  if (last && last.speaker === speaker && last.text === clean) return base;
  return [...base, { id: `${speaker}-${base.length}`, speaker, text: clean, isFinal: true }];
}

export function useVoiceCall({ agent, clientName, tagline, facts, knowledge, arabicVariant }) {
  const [status, setStatus] = useState(CALL_STATE.idle);
  const [statusMessage, setStatusMessage] = useState(copy.idle);
  const [errorInfo, setErrorInfo] = useState(null);
  const [transcript, setTranscript] = useState(() => readStored(STORAGE_KEYS.transcript, []) || []);
  const [lead, setLead] = useState(() => readStored(STORAGE_KEYS.lead, null));
  const [elapsed, setElapsed] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [completedCall, setCompletedCall] = useState(null);
  const clientRef = useRef(null);
  const callIdRef = useRef("");
  const startedAtRef = useRef("");
  const transcriptRef = useRef([]);
  const elapsedRef = useRef(0);
  const handledRef = useRef(false);
  const statusRef = useRef(status);

  const applyState = (next, message) => {
    statusRef.current = next;
    setStatus(next);
    setStatusMessage(message || copy[next] || "");
  };

  useEffect(() => { elapsedRef.current = elapsed; }, [elapsed]);
  useEffect(() => {
    if (status !== CALL_STATE.connected) return undefined;
    const origin = Date.now() - elapsedRef.current * 1000;
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - origin) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [status]);
  useEffect(() => () => {
    try { clientRef.current?.disconnect?.(); } catch { /* closed */ }
  }, []);

  const fetchResult = useCallback(async (callId, localTranscript) => {
    applyState(CALL_STATE.processing);
    try {
      let result = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const response = await fetch("/api/calls/result", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callId }),
        });
        result = await response.json();
        if (result.ok && result.ready) break;
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      if (!result?.ok) throw new Error(result?.error || "Call analysis unavailable");
      const finalTranscript = result.ready && result.transcript?.length ? result.transcript : localTranscript;
      const summary = result.ready ? (result.summary || "") : "";
      const callRecord = {
        id: callId,
        clientName,
        language: agent?.label,
        voiceId: agent?.voiceId,
        startedAt: startedAtRef.current,
        durationSeconds: elapsedRef.current,
        summary: summary || (result.ready ? "" : "Call analysis was not ready."),
        transcript: finalTranscript,
      };
      const nextLead = result.ready && result.lead
        ? { ...result.lead, id: callId, language: agent?.label, capturedAt: new Date().toISOString(), summary }
        : null;
      writeStored(STORAGE_KEYS.calls, [callRecord, ...(readStored(STORAGE_KEYS.calls, []) || []).filter((item) => item.id !== callId)].slice(0, 100));
      if (nextLead) {
        writeStored(STORAGE_KEYS.leads, [nextLead, ...(readStored(STORAGE_KEYS.leads, []) || []).filter((item) => item.id !== callId)].slice(0, 100));
        writeStored(STORAGE_KEYS.lead, nextLead);
        setLead(nextLead);
      }
      writeStored(STORAGE_KEYS.transcript, finalTranscript);
      setTranscript(finalTranscript);
      setCompletedCall(callRecord);
      applyState(CALL_STATE.completed, result.ready ? copy.completed : "Call saved locally; the summary was not ready yet.");
    } catch (error) {
      const callRecord = {
        id: callId,
        clientName,
        language: agent?.label,
        startedAt: startedAtRef.current,
        durationSeconds: elapsedRef.current,
        summary: "Call analysis was not ready.",
        transcript: localTranscript,
      };
      writeStored(STORAGE_KEYS.calls, [callRecord, ...(readStored(STORAGE_KEYS.calls, []) || [])].slice(0, 100));
      setCompletedCall(callRecord);
      setErrorInfo({ message: error.message });
      applyState(CALL_STATE.completed, "Call saved locally; the summary was not available yet.");
    }
  }, [agent, clientName]);

  const finishCall = useCallback(() => {
    if (handledRef.current || !callIdRef.current) return;
    handledRef.current = true;
    setIsMuted(false);
    fetchResult(callIdRef.current, transcriptRef.current);
  }, [fetchResult]);

  const startCall = useCallback(async () => {
    if (ACTIVE_STATES.has(statusRef.current)) return;
    setErrorInfo(null);
    setTranscript([]);
    transcriptRef.current = [];
    setLead(null);
    setElapsed(0);
    setCompletedCall(null);
    handledRef.current = false;
    callIdRef.current = "";
    if (!agent?.language) {
      const message = "Choose a language in the builder.";
      setErrorInfo({ message });
      applyState(CALL_STATE.error, message);
      return;
    }
    applyState(CALL_STATE.requestingPermission);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      const response = await fetch("/api/voice/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: agent.language,
          arabicVariant,
          voiceId: agent.voiceId,
          client: { clientName, tagline, facts: facts || [], knowledge: String(knowledge || "").slice(0, 50000) },
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.callId) throw new Error(result.error || "The voice service did not start a session.");
      callIdRef.current = result.callId;
      startedAtRef.current = new Date().toISOString();
      const { PipecatClient, RTVIEvent } = await import("@pipecat-ai/client-js");
      const { SmallWebRTCTransport } = await import("@pipecat-ai/small-webrtc-transport");
      const pcClient = new PipecatClient({
        transport: new SmallWebRTCTransport({ iceServers: result.iceServers || [] }),
        enableMic: true,
        enableCam: false,
        callbacks: {
          onUserInput: (data) => {
            if (!data?.text || data.input_type === "backchannel") return;
            const next = upsertTurn(transcriptRef.current, "user", data.text, Boolean(data.final));
            transcriptRef.current = next;
            setTranscript(next);
          },
          onBotOutput: (data) => {
            if (!data?.text) return;
            if (data.output_type && data.output_type !== "sentence") return;
            const next = upsertTurn(transcriptRef.current, "agent", data.text, true);
            transcriptRef.current = next;
            setTranscript(next);
          },
          onBotTranscript: (data) => {
            if (!data?.text) return;
            const next = upsertTurn(transcriptRef.current, "agent", data.text, true);
            transcriptRef.current = next;
            setTranscript(next);
          },
          onDisconnected: () => {
            if (statusRef.current === CALL_STATE.connected || statusRef.current === CALL_STATE.ending) finishCall();
          },
          onError: (error) => {
            const message = friendlyError(error);
            setErrorInfo({ message });
            applyState(CALL_STATE.error, message);
          },
        },
      });
      clientRef.current = pcClient;
      pcClient.on(RTVIEvent.BotReady, () => applyState(CALL_STATE.connected));
      applyState(CALL_STATE.connecting);
      await pcClient.connect({
        webrtcRequestParams: {
          endpoint: result.signalingUrl || "/api/voice/offer",
          requestData: { callId: result.callId },
        },
        iceConfig: { iceServers: result.iceServers || [] },
      });
      if (statusRef.current === CALL_STATE.connecting) applyState(CALL_STATE.connected);
    } catch (error) {
      const message = friendlyError(error);
      setErrorInfo({ message });
      applyState(CALL_STATE.error, message);
    }
  }, [agent, arabicVariant, clientName, facts, finishCall, knowledge, tagline]);

  const endCall = useCallback(() => {
    applyState(CALL_STATE.ending);
    const client = clientRef.current;
    clientRef.current = null;
    Promise.resolve(client?.disconnect?.()).catch(() => { /* closed */ });
    window.setTimeout(finishCall, 150);
  }, [finishCall]);

  const toggleMute = useCallback(() => {
    setIsMuted((current) => {
      const next = !current;
      try { clientRef.current?.enableMic?.(!next); return next; } catch { return current; }
    });
  }, []);

  const clearTestData = useCallback(() => {
    setTranscript([]);
    setLead(null);
    setElapsed(0);
    setCompletedCall(null);
    setErrorInfo(null);
    writeStored(STORAGE_KEYS.transcript, []);
    applyState(CALL_STATE.idle);
  }, []);

  return {
    status,
    statusMessage,
    errorInfo,
    transcript,
    lead,
    elapsed,
    isMuted,
    completedCall,
    isActive: ACTIVE_STATES.has(status),
    startCall,
    endCall,
    toggleMute,
    clearTestData,
  };
}
