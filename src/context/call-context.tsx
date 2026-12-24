'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import { sendPartnerPushNotification } from '@/lib/notifications';
import { trackEvent } from '@/lib/analytics';

export type CallMode = 'audio' | 'video';
export type CallStatus = 'idle' | 'ringing' | 'connecting' | 'connected';

export interface CallPeerInfo {
  uid: string;
  name: string;
  photoUrl?: string | null;
}

export interface IncomingCallOffer {
  id: string;
  mode: CallMode;
  callerUid: string;
  callerName: string;
  callerPhotoUrl?: string | null;
  calleeUid: string;
  coupleId?: string | null;
  offer: RTCSessionDescriptionInit;
  createdAtMs: number;
}

interface CallContextValue {
  status: CallStatus;
  mode: CallMode;
  direction: 'outgoing' | 'incoming' | null;
  peer: CallPeerInfo | null;
  incomingCall: IncomingCallOffer | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  isMinimized: boolean;
  durationSeconds: number;
  connectionNote: string | null;
  startCall: (mode: CallMode, target: CallPeerInfo) => Promise<void>;
  answerIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleCamera: () => Promise<void>;
  flipCamera: () => Promise<void>;
  setMinimized: (minimized: boolean) => void;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

const RING_TIMEOUT_MS = 45_000;
const STALE_RING_MS = 75_000;

function getIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun.cloudflare.com:3478',
      ],
    },
  ];

  const turnUrls = (process.env.NEXT_PUBLIC_TURN_URLS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  const turnUsername = (process.env.NEXT_PUBLIC_TURN_USERNAME || '').trim();
  const turnCredential = (process.env.NEXT_PUBLIC_TURN_CREDENTIAL || '').trim();

  if (turnUrls.length > 0 && turnUsername && turnCredential) {
    servers.push({
      urls: turnUrls,
      username: turnUsername,
      credential: turnCredential,
    });
  }

  return servers;
}

function createRingtoneController() {
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const playChime = (outgoing: boolean) => {
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const notes = outgoing ? [440, 480] : [587.33, 783.99];
      notes.forEach((freq, idx) => {
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.18);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.18);
        gain.gain.exponentialRampToValueAtTime(outgoing ? 0.035 : 0.08, now + idx * 0.18 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.18 + (outgoing ? 0.45 : 0.32));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.18);
        osc.stop(now + idx * 0.18 + (outgoing ? 0.48 : 0.35));
      });
    } catch {
      // Ignore autoplay restrictions before first gesture
    }
  };

  return {
    start(outgoing: boolean) {
      this.stop();
      playChime(outgoing);
      timer = setInterval(() => playChime(outgoing), outgoing ? 3200 : 2400);
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}

function formatCallSummary(mode: CallMode, status: 'completed' | 'missed' | 'declined', secs: number) {
  const label = mode === 'video' ? 'Video call' : 'Voice call';
  if (status === 'missed') return `Missed ${label.toLowerCase()}`;
  if (status === 'declined') return `Declined ${label.toLowerCase()}`;
  if (secs < 60) return `${label} · ${Math.max(1, secs)}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return rem > 0 ? `${label} · ${mins}m ${rem}s` : `${label} · ${mins}m`;
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const { toast } = useToast();

  const [status, setStatus] = useState<CallStatus>('idle');
  const [mode, setMode] = useState<CallMode>('audio');
  const [direction, setDirection] = useState<'outgoing' | 'incoming' | null>(null);
  const [peer, setPeer] = useState<CallPeerInfo | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallOffer | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [connectionNote, setConnectionNote] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const activeCallIdRef = useRef<string | null>(null);
  const activeDirectionRef = useRef<'outgoing' | 'incoming' | null>(null);
  const activeModeRef = useRef<CallMode>('audio');
  const activePeerRef = useRef<CallPeerInfo | null>(null);
  const connectedAtRef = useRef<number | null>(null);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callUnsubRef = useRef<(() => void) | null>(null);
  const candUnsubRef = useRef<(() => void) | null>(null);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringtoneRef = useRef(createRingtoneController());
  const loggedCallIdsRef = useRef<Set<string>>(new Set());

  const logCallHistoryToChat = useCallback(
    async (
      callId: string,
      callMode: CallMode,
      outcome: 'completed' | 'missed' | 'declined',
      secs: number,
      targetPeer: CallPeerInfo | null
    ) => {
      if (!user || !targetPeer || loggedCallIdsRef.current.has(callId)) return;
      loggedCallIdsRef.current.add(callId);
      try {
        const visibleTo = Array.from(new Set([user.uid, targetPeer.uid]));
        await addDoc(collection(db, 'messages'), {
          senderUid: user.uid,
          senderName: user.name || user.email || 'Partner',
          text: formatCallSummary(callMode, outcome, secs),
          callLog: {
            callId,
            mode: callMode,
            status: outcome,
            durationSeconds: secs,
          },
          reactions: {},
          readBy: [user.uid],
          visibleTo,
          coupleId: user.coupleId || null,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('[call] failed to log call history:', err);
      }
    },
    [user]
  );

  const cleanupCallResources = useCallback(() => {
    ringtoneRef.current.stop();
    if (ringTimerRef.current) {
      clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }
    if (callUnsubRef.current) {
      callUnsubRef.current();
      callUnsubRef.current = null;
    }
    if (candUnsubRef.current) {
      candUnsubRef.current();
      candUnsubRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore close errors
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop());
      remoteStreamRef.current = null;
    }

    activeCallIdRef.current = null;
    activeDirectionRef.current = null;
    activePeerRef.current = null;
    connectedAtRef.current = null;
    pendingIceRef.current = [];

    setLocalStream(null);
    setRemoteStream(null);
    setStatus('idle');
    setDirection(null);
    setPeer(null);
    setIsMuted(false);
    setIsCameraOff(false);
    setIsMinimized(false);
    setDurationSeconds(0);
    setConnectionNote(null);
  }, []);

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore duplicate/late candidates
      }
    }
  }, []);

  const startDurationClock = useCallback(() => {
    if (durationIntervalRef.current) return;
    connectedAtRef.current = Date.now();
    setDurationSeconds(0);
    durationIntervalRef.current = setInterval(() => {
      if (connectedAtRef.current) {
        setDurationSeconds(Math.floor((Date.now() - connectedAtRef.current) / 1000));
      }
    }, 1000);
  }, []);

  const requestUserMedia = useCallback(async (callMode: CallMode): Promise<MediaStream> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Voice and video calling is not supported in this browser.');
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video:
          callMode === 'video'
            ? {
                facingMode: 'user',
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : false,
      });
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        throw new Error(
          callMode === 'video'
            ? 'Please allow camera and microphone access to place a video call.'
            : 'Please allow microphone access to place a voice call.'
        );
      }
      if (err?.name === 'NotFoundError') {
        throw new Error(
          callMode === 'video'
            ? 'No camera or microphone was found on this device.'
            : 'No microphone was found on this device.'
        );
      }
      throw err;
    }
  }, []);

  const buildPeerConnection = useCallback(
    (callId: string, role: 'caller' | 'callee', stream: MediaStream) => {
      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      const incomingMedia = new MediaStream();
      remoteStreamRef.current = incomingMedia;
      setRemoteStream(incomingMedia);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const sourceStream = event.streams[0];
        if (sourceStream) {
          sourceStream.getTracks().forEach((track) => {
            if (!incomingMedia.getTracks().some((existing) => existing.id === track.id)) {
              incomingMedia.addTrack(track);
            }
          });
        } else if (event.track) {
          if (!incomingMedia.getTracks().some((existing) => existing.id === event.track.id)) {
            incomingMedia.addTrack(event.track);
          }
        }
        // Trigger React state update with a fresh MediaStream reference containing all remote tracks
        setRemoteStream(new MediaStream(incomingMedia.getTracks()));
      };

      const candidateSubcollection = role === 'caller' ? 'callerCandidates' : 'calleeCandidates';
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        addDoc(
          collection(db, 'couple_calls', callId, candidateSubcollection),
          event.candidate.toJSON()
        ).catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          ringtoneRef.current.stop();
          setStatus('connected');
          setConnectionNote(null);
          startDurationClock();
        } else if (state === 'connecting') {
          setConnectionNote('Connecting audio & video...');
        } else if (state === 'disconnected') {
          setConnectionNote('Reconnecting...');
        } else if (state === 'failed') {
          setConnectionNote('Connection lost. Check your network and try again.');
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [startDurationClock]
  );

  // Global listener for incoming ringing calls for the signed-in user
  useEffect(() => {
    if (!user?.uid) return;
    const callsQuery = query(
      collection(db, 'couple_calls'),
      where('visibleTo', 'array-contains', user.uid)
    );

    const unsub = onSnapshot(
      callsQuery,
      (snap) => {
        const now = Date.now();
        let bestOffer: IncomingCallOffer | null = null;

        snap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.status !== 'ringing') return;
          if (data.calleeUid !== user.uid) return;
          if (!data.offer?.sdp) return;
          if (activeCallIdRef.current === docSnap.id) return;

          const createdAt = (data.createdAt as Timestamp | null)?.toMillis?.() ?? now;
          if (now - createdAt > STALE_RING_MS) return;

          if (!bestOffer || createdAt > bestOffer.createdAtMs) {
            bestOffer = {
              id: docSnap.id,
              mode: data.mode === 'video' ? 'video' : 'audio',
              callerUid: data.callerUid,
              callerName: data.callerName || 'Your Partner',
              callerPhotoUrl: data.callerPhotoUrl || null,
              calleeUid: data.calleeUid,
              coupleId: data.coupleId || null,
              offer: data.offer as RTCSessionDescriptionInit,
              createdAtMs: createdAt,
            };
          }
        });

        setIncomingCall((prev) => {
          if (activeCallIdRef.current) return null;
          if (bestOffer && (!prev || prev.id !== bestOffer.id)) {
            ringtoneRef.current.start(false);
          } else if (!bestOffer && prev) {
            ringtoneRef.current.stop();
          }
          return bestOffer;
        });
      },
      (err) => {
        console.warn('[call] incoming call listener error:', err);
      }
    );

    return () => {
      unsub();
    };
  }, [user?.uid]);

  // Clean up on unmount or sign-out
  useEffect(() => {
    return () => {
      cleanupCallResources();
    };
  }, [cleanupCallResources]);

  const startCall = useCallback(
    async (callMode: CallMode, target: CallPeerInfo) => {
      if (!user) return;
      if (activeCallIdRef.current) {
        toast({ title: 'Already in a call', description: 'End your current call first.' });
        return;
      }

      try {
        facingModeRef.current = 'user';
        const stream = await requestUserMedia(callMode);
        localStreamRef.current = stream;
        setLocalStream(stream);

        const callRef = doc(collection(db, 'couple_calls'));
        const callId = callRef.id;
        activeCallIdRef.current = callId;
        activeDirectionRef.current = 'outgoing';
        activeModeRef.current = callMode;
        activePeerRef.current = target;

        setMode(callMode);
        setDirection('outgoing');
        setPeer(target);
        setIsMuted(false);
        setIsCameraOff(callMode !== 'video');
        setIsMinimized(false);
        setStatus('ringing');
        setConnectionNote(`Calling ${target.name}...`);

        const pc = buildPeerConnection(callId, 'caller', stream);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callMode === 'video',
        });
        await pc.setLocalDescription(offer);

        await setDoc(callRef, {
          coupleId: user.coupleId || null,
          visibleTo: Array.from(new Set([user.uid, target.uid])),
          callerUid: user.uid,
          callerName: user.name || user.email || 'Your Partner',
          callerPhotoUrl: user.profilePictureUrl || null,
          calleeUid: target.uid,
          calleeName: target.name,
          calleePhotoUrl: target.photoUrl || null,
          mode: callMode,
          status: 'ringing',
          offer: {
            type: offer.type,
            sdp: offer.sdp,
          },
          createdAt: serverTimestamp(),
        });

        ringtoneRef.current.start(true);
        trackEvent('call_started', { mode: callMode });

        // Notify partner via FCM push so their phone alerts even if backgrounded
        sendPartnerPushNotification({
          title: callMode === 'video' ? '📹 Incoming Video Call' : '📞 Incoming Voice Call',
          body: `${user.name || 'Your Schmoopie'} is calling you — tap to answer`,
          href: '/dashboard/messages?call=incoming',
        }).catch(() => {});

        // Subscribe to call doc updates (answer / decline / end)
        callUnsubRef.current = onSnapshot(callRef, async (snap) => {
          const data = snap.data();
          if (!data) return;

          if (data.answer?.sdp && pcRef.current && !pcRef.current.currentRemoteDescription) {
            ringtoneRef.current.stop();
            if (ringTimerRef.current) {
              clearTimeout(ringTimerRef.current);
              ringTimerRef.current = null;
            }
            setStatus('connecting');
            setConnectionNote('Connecting...');
            try {
              await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
              await flushPendingIce(pcRef.current);
            } catch (err) {
              console.warn('[call] setRemoteDescription(answer) failed:', err);
            }
          }

          if (data.status === 'declined') {
            toast({ title: `${target.name} declined the call` });
            await logCallHistoryToChat(callId, callMode, 'declined', 0, target);
            cleanupCallResources();
          } else if (data.status === 'ended' && data.endedByUid !== user.uid) {
            const secs = connectedAtRef.current
              ? Math.floor((Date.now() - connectedAtRef.current) / 1000)
              : 0;
            toast({
              title: 'Call Ended',
              description: secs > 0 ? formatCallSummary(callMode, 'completed', secs) : undefined,
            });
            cleanupCallResources();
          }
        });

        // Listen for callee ICE candidates
        candUnsubRef.current = onSnapshot(
          collection(db, 'couple_calls', callId, 'calleeCandidates'),
          (snap) => {
            snap.docChanges().forEach((change) => {
              if (change.type !== 'added') return;
              const cand = change.doc.data() as RTCIceCandidateInit;
              const currentPc = pcRef.current;
              if (!currentPc) return;
              if (currentPc.remoteDescription) {
                currentPc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              } else {
                pendingIceRef.current.push(cand);
              }
            });
          }
        );

        // Auto-cancel unanswered ringing after 45 seconds
        ringTimerRef.current = setTimeout(async () => {
          if (activeCallIdRef.current !== callId || connectedAtRef.current) return;
          try {
            await updateDoc(callRef, {
              status: 'missed',
              endedAt: serverTimestamp(),
              endedByUid: user.uid,
            });
          } catch {
            // ignore
          }
          await logCallHistoryToChat(callId, callMode, 'missed', 0, target);
          toast({
            title: 'No Answer',
            description: `${target.name} didn't pick up.`,
          });
          cleanupCallResources();
        }, RING_TIMEOUT_MS);
      } catch (err: any) {
        cleanupCallResources();
        toast({
          variant: 'destructive',
          title: 'Could Not Start Call',
          description: err?.message || 'Please check microphone and camera permissions.',
        });
      }
    },
    [
      user,
      toast,
      requestUserMedia,
      buildPeerConnection,
      flushPendingIce,
      logCallHistoryToChat,
      cleanupCallResources,
    ]
  );

  const answerIncomingCall = useCallback(async () => {
    if (!user || !incomingCall) return;
    const offerSnap = incomingCall;
    ringtoneRef.current.stop();
    setIncomingCall(null);

    const callerPeer: CallPeerInfo = {
      uid: offerSnap.callerUid,
      name: offerSnap.callerName,
      photoUrl: offerSnap.callerPhotoUrl,
    };

    try {
      facingModeRef.current = 'user';
      const stream = await requestUserMedia(offerSnap.mode);
      localStreamRef.current = stream;
      setLocalStream(stream);

      const callId = offerSnap.id;
      const callRef = doc(db, 'couple_calls', callId);
      activeCallIdRef.current = callId;
      activeDirectionRef.current = 'incoming';
      activeModeRef.current = offerSnap.mode;
      activePeerRef.current = callerPeer;

      setMode(offerSnap.mode);
      setDirection('incoming');
      setPeer(callerPeer);
      setIsMuted(false);
      setIsCameraOff(offerSnap.mode !== 'video');
      setIsMinimized(false);
      setStatus('connecting');
      setConnectionNote('Connecting...');

      const pc = buildPeerConnection(callId, 'callee', stream);
      await pc.setRemoteDescription(new RTCSessionDescription(offerSnap.offer));
      await flushPendingIce(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await updateDoc(callRef, {
        status: 'connected',
        answeredAt: serverTimestamp(),
        answer: {
          type: answer.type,
          sdp: answer.sdp,
        },
      });

      trackEvent('call_answered', { mode: offerSnap.mode });

      // Watch for caller hangup
      callUnsubRef.current = onSnapshot(callRef, (snap) => {
        const data = snap.data();
        if (!data) return;
        if (
          (data.status === 'ended' || data.status === 'missed') &&
          data.endedByUid !== user.uid
        ) {
          const secs = connectedAtRef.current
            ? Math.floor((Date.now() - connectedAtRef.current) / 1000)
            : 0;
          toast({
            title: 'Call Ended',
            description:
              secs > 0 ? formatCallSummary(offerSnap.mode, 'completed', secs) : undefined,
          });
          cleanupCallResources();
        }
      });

      // Listen for caller ICE candidates
      candUnsubRef.current = onSnapshot(
        collection(db, 'couple_calls', callId, 'callerCandidates'),
        (snap) => {
          snap.docChanges().forEach((change) => {
            if (change.type !== 'added') return;
            const cand = change.doc.data() as RTCIceCandidateInit;
            const currentPc = pcRef.current;
            if (!currentPc) return;
            if (currentPc.remoteDescription) {
              currentPc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            } else {
              pendingIceRef.current.push(cand);
            }
          });
        }
      );
    } catch (err: any) {
      cleanupCallResources();
      toast({
        variant: 'destructive',
        title: 'Could Not Answer Call',
        description: err?.message || 'Please allow microphone and camera permissions.',
      });
    }
  }, [
    user,
    incomingCall,
    requestUserMedia,
    buildPeerConnection,
    flushPendingIce,
    toast,
    cleanupCallResources,
  ]);

  const declineIncomingCall = useCallback(async () => {
    if (!user || !incomingCall) return;
    const targetId = incomingCall.id;
    ringtoneRef.current.stop();
    setIncomingCall(null);
    try {
      await updateDoc(doc(db, 'couple_calls', targetId), {
        status: 'declined',
        endedAt: serverTimestamp(),
        endedByUid: user.uid,
      });
    } catch {
      // ignore
    }
  }, [user, incomingCall]);

  const endCall = useCallback(async () => {
    const callId = activeCallIdRef.current;
    const dir = activeDirectionRef.current;
    const callMode = activeModeRef.current;
    const currentPeer = activePeerRef.current;
    const secs = connectedAtRef.current
      ? Math.floor((Date.now() - connectedAtRef.current) / 1000)
      : 0;
    const wasConnected = Boolean(connectedAtRef.current);

    cleanupCallResources();

    if (callId && user) {
      const nextStatus = wasConnected ? 'ended' : dir === 'outgoing' ? 'missed' : 'ended';
      try {
        await updateDoc(doc(db, 'couple_calls', callId), {
          status: nextStatus,
          durationSeconds: secs,
          endedAt: serverTimestamp(),
          endedByUid: user.uid,
        });
      } catch {
        // ignore
      }

      // Log call summary bubble into chat from the side that ended (or caller on missed)
      if (wasConnected) {
        await logCallHistoryToChat(callId, callMode, 'completed', secs, currentPeer);
      } else if (dir === 'outgoing') {
        await logCallHistoryToChat(callId, callMode, 'missed', 0, currentPeer);
      }
    }
  }, [user, cleanupCallResources, logCallHistoryToChat]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) {
      toast({
        title: 'Voice-Only Call',
        description: 'Start a video call to share your camera.',
      });
      return;
    }
    const nextOff = !isCameraOff;
    videoTracks.forEach((track) => {
      track.enabled = !nextOff;
    });
    setIsCameraOff(nextOff);
  }, [isCameraOff, toast]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !pc || mode !== 'video') return;

    const nextFacing = facingModeRef.current === 'user' ? 'environment' : 'user';
    try {
      const newMedia = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const newTrack = newMedia.getVideoTracks()[0];
      if (!newTrack) return;

      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }

      stream.getVideoTracks().forEach((oldTrack) => {
        oldTrack.stop();
        stream.removeTrack(oldTrack);
      });
      stream.addTrack(newTrack);
      facingModeRef.current = nextFacing;
      setIsCameraOff(false);
      setLocalStream(new MediaStream(stream.getTracks()));
    } catch {
      toast({
        title: 'Could Not Switch Camera',
        description: 'Only one camera is available on this device.',
      });
    }
  }, [mode, toast]);

  return (
    <CallContext.Provider
      value={{
        status,
        mode,
        direction,
        peer,
        incomingCall,
        localStream,
        remoteStream,
        isMuted,
        isCameraOff,
        isMinimized,
        durationSeconds,
        connectionNote,
        startCall,
        answerIncomingCall,
        declineIncomingCall,
        endCall,
        toggleMute,
        toggleCamera,
        flipCamera,
        setMinimized: setIsMinimized,
      }}
    >
      {children}
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCall must be used inside a CallProvider');
  }
  return ctx;
}
