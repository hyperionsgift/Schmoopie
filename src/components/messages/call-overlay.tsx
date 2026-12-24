'use client';

import { useEffect, useRef } from 'react';
import { useCall } from '@/context/call-context';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';

function formatTimer(totalSeconds: number) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CallOverlay() {
  const {
    status,
    mode,
    peer,
    incomingCall,
    localStream,
    remoteStream,
    isMuted,
    isCameraOff,
    isMinimized,
    durationSeconds,
    connectionNote,
    answerIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMute,
    toggleCamera,
    flipCamera,
    setMinimized,
  } = useCall();

  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  // Always bind remote audio stream so voice continues even when minimized or in audio-only mode
  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    audioEl.srcObject = remoteStream;
    if (remoteStream) {
      audioEl.play().catch(() => {});
    }
  }, [remoteStream, status, isMinimized]);

  useEffect(() => {
    const videoEl = remoteVideoRef.current;
    if (!videoEl) return;
    videoEl.srcObject = remoteStream;
    if (remoteStream) {
      videoEl.play().catch(() => {});
    }
  }, [remoteStream, status, isMinimized, mode]);

  useEffect(() => {
    const localEl = localVideoRef.current;
    if (!localEl) return;
    localEl.srcObject = localStream;
    if (localStream) {
      localEl.play().catch(() => {});
    }
  }, [localStream, status, isMinimized, isCameraOff, mode]);

  // 1. Incoming Call Ringing Screen (shown on any dashboard page)
  if (incomingCall && status === 'idle') {
    const callerInitial = (incomingCall.callerName || 'P').charAt(0).toUpperCase();
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Incoming call"
        className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 backdrop-blur-xl p-4 animate-in fade-in duration-200"
      >
        <div className="schmoopie-glass w-full max-w-sm rounded-3xl border border-primary/40 p-7 text-center shadow-2xl space-y-6">
          <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-primary/30 animate-ping" />
            <Avatar className="relative h-24 w-24 ring-4 ring-primary/60 shadow-xl">
              <AvatarImage
                src={incomingCall.callerPhotoUrl ?? undefined}
                alt={incomingCall.callerName}
              />
              <AvatarFallback className="text-2xl font-headline font-bold bg-primary/20 text-primary">
                {callerInitial}
              </AvatarFallback>
            </Avatar>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              {incomingCall.mode === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call'}
            </p>
            <h2 className="font-headline text-2xl font-bold text-foreground">
              {incomingCall.callerName}
            </h2>
            <p className="text-xs text-muted-foreground">Private Schmoopie call</p>
          </div>

          <div className="flex items-center justify-center gap-6 pt-2">
            <div className="flex flex-col items-center gap-1.5">
              <Button
                type="button"
                size="icon"
                variant="destructive"
                onClick={declineIncomingCall}
                className="h-14 w-14 rounded-full shadow-lg"
                aria-label="Decline call"
              >
                <PhoneOff className="h-6 w-6" />
              </Button>
              <span className="text-xs text-muted-foreground">Decline</span>
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <Button
                type="button"
                size="icon"
                onClick={answerIncomingCall}
                className="h-14 w-14 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg"
                aria-label="Answer call"
              >
                {incomingCall.mode === 'video' ? (
                  <Video className="h-6 w-6" />
                ) : (
                  <Phone className="h-6 w-6" />
                )}
              </Button>
              <span className="text-xs text-muted-foreground">Accept</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'idle') return null;

  const peerName = peer?.name || 'Your Partner';
  const peerInitial = peerName.charAt(0).toUpperCase();
  const hasRemoteVideo =
    mode === 'video' &&
    Boolean(remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live'));

  const statusText =
    status === 'connected'
      ? formatTimer(durationSeconds)
      : connectionNote || (status === 'ringing' ? 'Ringing...' : 'Connecting...');

  return (
    <>
      {/* Persistent audio element so voice stays active even when minimized */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {isMinimized ? (
        /* Floating Minimized Call Pill */
        <div className="fixed bottom-24 sm:bottom-6 right-4 z-[95] flex items-center gap-3 rounded-full border border-primary/40 bg-card/95 backdrop-blur-xl px-3.5 py-2 shadow-2xl">
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="flex items-center gap-2.5 text-left"
          >
            <Avatar className="h-9 w-9 ring-2 ring-emerald-500/70">
              <AvatarImage src={peer?.photoUrl ?? undefined} alt={peerName} />
              <AvatarFallback className="text-xs font-bold">{peerInitial}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 pr-1">
              <p className="text-xs font-bold truncate max-w-[120px]">{peerName}</p>
              <p className="text-[11px] font-mono text-emerald-400">{statusText}</p>
            </div>
          </button>

          <Button
            type="button"
            size="icon"
            variant={isMuted ? 'destructive' : 'secondary'}
            onClick={toggleMute}
            className="h-8 w-8 rounded-full"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            onClick={() => setMinimized(false)}
            className="h-8 w-8 rounded-full"
            title="Expand call"
          >
            <Maximize2 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="destructive"
            onClick={endCall}
            className="h-8 w-8 rounded-full"
            title="End call"
          >
            <PhoneOff className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        /* Full-Screen Active Call Modal */
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Active call"
          className="fixed inset-0 z-[95] flex flex-col bg-[#080810] text-white"
        >
          {/* Top Bar */}
          <div className="relative z-20 flex items-center justify-between px-4 sm:px-6 pt-5 pb-3 bg-gradient-to-b from-black/75 via-black/40 to-transparent">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar className="h-10 w-10 ring-2 ring-primary/60">
                <AvatarImage src={peer?.photoUrl ?? undefined} alt={peerName} />
                <AvatarFallback className="bg-primary/25 text-white font-bold">
                  {peerInitial}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="font-headline text-base font-bold truncate">{peerName}</p>
                <p className="text-xs font-mono text-white/75 flex items-center gap-1.5">
                  <span
                    className={cn(
                      'inline-block h-2 w-2 rounded-full',
                      status === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                    )}
                  />
                  {statusText}
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => setMinimized(true)}
              className="h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 text-white"
              title="Minimize call"
            >
              <Minimize2 className="h-5 w-5" />
            </Button>
          </div>

          {/* Stage: Remote Video OR Voice Avatar */}
          <div className="relative flex-1 flex items-center justify-center overflow-hidden">
            {mode === 'video' && (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={cn(
                  'absolute inset-0 h-full w-full object-cover transition-opacity duration-300',
                  hasRemoteVideo ? 'opacity-100' : 'opacity-0'
                )}
              />
            )}

            {!hasRemoteVideo && (
              <div className="relative z-10 flex flex-col items-center justify-center text-center px-6 space-y-5">
                <div className="relative flex h-32 w-32 items-center justify-center">
                  {status !== 'connected' && (
                    <span className="absolute inset-0 rounded-full bg-primary/30 animate-ping" />
                  )}
                  <Avatar className="relative h-32 w-32 ring-4 ring-primary/50 shadow-2xl">
                    <AvatarImage src={peer?.photoUrl ?? undefined} alt={peerName} />
                    <AvatarFallback className="text-4xl font-headline font-bold bg-primary/25 text-white">
                      {peerInitial}
                    </AvatarFallback>
                  </Avatar>
                </div>
                <div className="space-y-1">
                  <h2 className="font-headline text-2xl font-bold">{peerName}</h2>
                  <p className="text-sm text-white/75 font-mono">{statusText}</p>
                </div>
              </div>
            )}

            {/* Local Picture-in-Picture Camera Preview */}
            {mode === 'video' && !isCameraOff && localStream && (
              <div className="absolute bottom-5 right-4 z-20 h-40 w-28 sm:h-48 sm:w-36 overflow-hidden rounded-2xl border-2 border-white/25 bg-black shadow-2xl">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-full w-full object-cover -scale-x-100"
                />
              </div>
            )}
          </div>

          {/* Bottom Floating Controls Dock */}
          <div className="relative z-20 pb-8 pt-4 px-4 bg-gradient-to-t from-black/80 via-black/45 to-transparent flex items-center justify-center gap-4">
            <Button
              type="button"
              size="icon"
              onClick={toggleMute}
              className={cn(
                'h-14 w-14 rounded-full shadow-lg transition',
                isMuted
                  ? 'bg-white text-black hover:bg-white/90'
                  : 'bg-white/15 text-white hover:bg-white/25 backdrop-blur-md'
              )}
              title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {isMuted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </Button>

            {mode === 'video' && (
              <>
                <Button
                  type="button"
                  size="icon"
                  onClick={toggleCamera}
                  className={cn(
                    'h-14 w-14 rounded-full shadow-lg transition',
                    isCameraOff
                      ? 'bg-white text-black hover:bg-white/90'
                      : 'bg-white/15 text-white hover:bg-white/25 backdrop-blur-md'
                  )}
                  title={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                  aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                >
                  {isCameraOff ? <VideoOff className="h-6 w-6" /> : <Video className="h-6 w-6" />}
                </Button>

                <Button
                  type="button"
                  size="icon"
                  onClick={flipCamera}
                  className="h-14 w-14 rounded-full bg-white/15 text-white hover:bg-white/25 backdrop-blur-md shadow-lg"
                  title="Switch camera"
                  aria-label="Switch camera"
                >
                  <SwitchCamera className="h-6 w-6" />
                </Button>
              </>
            )}

            <Button
              type="button"
              size="icon"
              variant="destructive"
              onClick={endCall}
              className="h-14 w-14 rounded-full shadow-xl"
              title="End call"
              aria-label="End call"
            >
              <PhoneOff className="h-6 w-6" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
